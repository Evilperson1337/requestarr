// Labels use Title Case with small words in lowercase: "Report an Issue", "Open in Plex".
// This fails on a small word capitalized in the middle of a phrase, in any string, template
// or JSX text under web/src. Verb particles stay capitalized ("Sign In", "Set Up"), and so
// does the A of a letter range, so those phrases are removed before matching.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseSync, Visitor } from 'vite'

const src = fileURLToPath(new URL('../src', import.meta.url))
const exceptions = /\b(Sign|Signs|Signed|Log|Logged) (In|On)\b|\bOpt In\b|\bA to Z\b/g
// Mid-phrase means after a word, or after an interpolated value that left only a space before it.
// The word may end its chunk: in "Open in {source}" the text node stops at the space. A chunk
// that starts with the word counts only before another capital, so "<b>…</b> The rest" passes.
const words = '(A|An|And|The|Or|Of|To|In|On|For|By|At|From|With|As|But|Nor)'
const smallWord = new RegExp(`(?<=\\p{L}[\\p{L}’'-]*,? )${words}(?= $| [\\p{L}\\d“"])|^ ${words}(?= $| [\\p{Lu}\\d])`, 'u')

const files = dir => readdirSync(dir).flatMap(name => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? files(path) : /\.tsx?$/.test(name) ? [path] : []
})

const bad = files(src).flatMap(path => {
    const source = readFileSync(path, 'utf8')
    const { program, errors } = parseSync(path, source)
    if (errors.length) throw new Error(`${relative(src, path)}: ${errors[0].message}`)
    const found = []
    const check = (text, start) => {
        const phrase = text.replace(/\s+/g, ' ')
        if (smallWord.test(phrase.replace(exceptions, 'x'))) found.push(`${relative(src, path)}:${source.slice(0, start).split('\n').length}: ${phrase.trim()}`)
    }
    new Visitor({
        Literal: node => { if (typeof node.value === 'string') check(node.value, node.start) },
        TemplateElement: node => check(node.value.raw, node.start),
        JSXText: node => check(node.value, node.start),
    }).visit(program)
    return found
})

if (bad.length) {
    console.error(`labels: lowercase the small word (a, an, the, and, or, of, to, in, on, for, by, at, from, with, as):\n${bad.join('\n')}`)
    process.exit(1)
}
console.log('ok: no label capitalizes a small word')
