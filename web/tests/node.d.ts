// The few Node APIs the contract check uses; the web project has no Node types.
declare module 'node:fs' {
    export function readFileSync(path: URL, encoding: 'utf8'): string
    export function appendFileSync(path: string, data: string): void
}
declare const process: { env: Record<string, string | undefined> }
