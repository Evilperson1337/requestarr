import { appendFileSync, readFileSync } from 'node:fs'
import { test as base, type Request, type Route } from '@playwright/test'
import { Ajv2020, type ValidateFunction } from 'ajv/dist/2020.js'
import { parse } from 'yaml'

export * from '@playwright/test'

// Every fake API response a test serves is checked against api/openapi.yaml, so a
// mock that drifts from the real contract fails the test that serves it.
// A test that serves a hostile body on purpose says so with a breaks-contract
// annotation. OPENAPI_GUARD_REPORT=<file> appends the mismatches to that file instead of failing.

type Operation = { method: string; pattern: RegExp; params: number; pointer: string; responses: Record<string, { content?: Record<string, unknown> }> }

const contract = parse(readFileSync(new URL('../../api/openapi.yaml', import.meta.url), 'utf8'))
const ajv = new Ajv2020({ strict: false, allErrors: true, validateFormats: false })
ajv.addSchema(contract, 'openapi')

const pointerPart = (part: string) => encodeURIComponent(part.replace(/~/g, '~0').replace(/\//g, '~1'))
const operations: Operation[] = Object.entries(contract.paths as Record<string, Record<string, { responses?: Operation['responses'] }>>)
    .flatMap(([path, item]) => Object.entries(item).filter(([method]) => ['get', 'put', 'post', 'patch', 'delete'].includes(method)).map(([method, op]) => ({
        method: method.toUpperCase(),
        pattern: new RegExp(`^/api/v1${path.replace(/\{[^}]+\}/g, '[^/]+')}$`),
        params: (path.match(/\{/g) ?? []).length,
        pointer: `openapi#/paths/${pointerPart(path)}/${method}/responses`,
        responses: op.responses ?? {},
    })))
    .sort((a, b) => a.params - b.params)

const compiled = new Map<string, ValidateFunction>()
function validator(ref: string) {
    let fn = compiled.get(ref)
    if (!fn) { fn = ajv.compile({ $ref: ref }); compiled.set(ref, fn) }
    return fn
}

function problemsOf(validate: ValidateFunction, body: unknown): string {
    if (validate(body)) return ''
    const errors = (validate.errors ?? []).filter(e => e.keyword !== 'oneOf' && e.keyword !== 'anyOf').map(e => `${e.instancePath || '/'} ${e.message}${e.keyword === 'additionalProperties' ? ` (${(e.params as { additionalProperty: string }).additionalProperty})` : ''}`)
    return [...new Set(errors)].join('; ')
}

// The mismatch for one fake response, or '' when it fits the contract. Every 4xx and
// 5xx body has the one Error shape, whether or not the operation lists that status.
// A documented status whose entry names no body leaves the body unchecked.
function check(method: string, pathname: string, status: number, body: unknown): string {
    const op = operations.find(o => o.method === method && o.pattern.test(pathname))
    if (!op) return `${method} ${pathname}: no such operation in api/openapi.yaml`
    if (status >= 400) {
        const problem = body === undefined ? '' : problemsOf(validator('openapi#/components/schemas/Error'), body)
        return problem && `${method} ${pathname} ${status}: ${problem}`
    }
    const key = String(status) in op.responses ? String(status) : 'default' in op.responses ? 'default' : ''
    if (!key) return `${method} ${pathname}: status ${status} is not documented`
    if (body === undefined || !op.responses[key].content?.['application/json']) return ''
    const problem = problemsOf(validator(`${op.pointer}/${pointerPart(key)}/content/${pointerPart('application/json')}/schema`), body)
    return problem && `${method} ${pathname} ${status}: ${problem}`
}

function guarded(route: Route, request: Request, problems: string[]): Route {
    const { pathname } = new URL(request.url())
    if (!pathname.startsWith('/api/v1/')) return route
    return new Proxy(route, {
        get(target, prop) {
            if (prop !== 'fulfill') { const value = Reflect.get(target, prop); return typeof value === 'function' ? value.bind(target) : value }
            return (options: Parameters<Route['fulfill']>[0] = {}) => {
                const body = options.json !== undefined ? options.json : typeof options.body === 'string' && /json/.test(options.contentType ?? '') ? JSON.parse(options.body) : undefined
                const problem = check(request.method(), pathname, options.status ?? 200, body)
                if (problem && !problems.includes(problem)) problems.push(problem)
                return target.fulfill(options)
            }
        },
    })
}

export const test = base.extend({
    page: async ({ page }, use, testInfo) => {
        const problems: string[] = []
        const route = page.route.bind(page)
        page.route = ((url: Parameters<typeof page.route>[0], handler: (route: Route, request: Request) => unknown, options?: Parameters<typeof page.route>[2]) =>
            route(url, (r, request) => handler(guarded(r, request, problems), request), options)) as typeof page.route
        await use(page)
        if (problems.length === 0 || testInfo.annotations.some(a => a.type === 'breaks-contract')) return
        const report = process.env.OPENAPI_GUARD_REPORT
        if (report) { for (const p of problems) appendFileSync(report, `${testInfo.file.split('/').pop()}\t${p}\n`); return }
        throw new Error(`Fake API responses do not match api/openapi.yaml:\n${problems.join('\n')}`)
    },
})
