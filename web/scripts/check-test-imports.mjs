// Browser tests import test and expect from tests/contract.ts, which checks every fake API
// response against api/openapi.yaml. A test that imports @playwright/test directly skips
// that check and its mocks can drift from the real server unnoticed.
import { readdirSync, readFileSync } from 'node:fs'

const offenders = readdirSync('tests')
    .filter(name => /\.ts$/.test(name) && name !== 'contract.ts')
    .filter(name => /from '@playwright\/test'|import\('@playwright\/test'\)/.test(readFileSync(`tests/${name}`, 'utf8')))
if (offenders.length) {
    console.error(`These browser tests import @playwright/test; import from './contract' instead so their mocks are checked against api/openapi.yaml:\n${offenders.map(name => `  tests/${name}`).join('\n')}`)
    process.exit(1)
}
console.log('ok: browser tests import from ./contract')
