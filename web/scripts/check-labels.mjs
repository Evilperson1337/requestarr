// Labels use Title Case with small words in lowercase: "Report an Issue", "Open in Plex".
// This fails on a small word capitalized in the middle of a phrase, in any string, template
// or JSX text under web/src. Verb particles stay capitalized ("Sign In", "Set Up"), and so
// does the A of a letter range, so those phrases are removed before matching.
// It also fails on a button label with a lowercase main word ("Change role").
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseSync, Visitor } from 'vite'

const src = fileURLToPath(new URL('../src', import.meta.url))
const exceptions = /\b(Sign|Signs|Signed|Log|Logged) (In|On)\b|\bOpt In\b|\bTurn (On|Off)\b|\bA to Z\b/g
// Mid-phrase means after a word, or after an interpolated value that left only a space before it.
// The word may end its chunk: in "Open in {source}" the text node stops at the space. A chunk
// that starts with the word counts only before another capital, so "<b>…</b> The rest" passes.
const words = '(A|An|And|The|Or|Of|To|In|On|For|By|At|From|With|As|But|Nor)'
const smallWord = new RegExp(`(?<=\\p{L}[\\p{L}’'-]*,? )${words}(?= $| [\\p{L}\\d“"])|^ ${words}(?= $| [\\p{Lu}\\d])`, 'u')

const minor = new Set(words.slice(1, -1).toLowerCase().split('|'))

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
    // Button text, looking through conditions and child elements. Hidden and secondary text is skipped.
    const buttonText = node => {
        if (!node) return []
        if (Array.isArray(node)) return node.flatMap(buttonText)
        if (node.type === 'JSXText') return [node.value]
        if (node.type === 'Literal') return typeof node.value === 'string' ? [node.value] : []
        if (node.type === 'TemplateLiteral') return node.quasis.map(quasi => quasi.value.raw)
        if (node.type === 'JSXExpressionContainer') return buttonText(node.expression)
        if (node.type === 'ConditionalExpression') return buttonText([node.consequent, node.alternate])
        if (node.type === 'LogicalExpression') return buttonText(node.right)
        if (node.type !== 'JSXElement') return []
        const { name, attributes } = node.openingElement
        const hidden = name.name === 'small' || attributes.some(attribute => ['sr-only', 'fieldHelp'].includes(attribute.value?.value))
        return hidden ? [] : buttonText(node.children)
    }
    const checkButton = node => {
        const { name, attributes } = node.openingElement
        const className = attributes.find(attribute => attribute.name?.name === 'className')
        if (name.name !== 'Button' && name.name !== 'summary' && !(className && /\bbutton\b|Toggle/.test(source.slice(className.start, className.end)))) return
        for (const text of buttonText(node.children)) {
            const phrase = text.replace(/\s+/g, ' ').trim()
            const lower = phrase !== 'Administrator sign-in' && phrase.split(' ').some((word, i) => /^\p{Ll}/u.test(word) && (i === 0 || !minor.has(word.replace(/\P{L}/gu, ''))))
            // A chunk that follows a value may start mid-phrase ("{count} more"), so only phrases are judged.
            if (lower && phrase.includes(' ')) found.push(`${relative(src, path)}:${source.slice(0, node.start).split('\n').length}: button "${phrase}"`)
        }
    }
    new Visitor({
        JSXElement: checkButton,
        Literal: node => { if (typeof node.value === 'string') check(node.value, node.start) },
        TemplateElement: node => check(node.value.raw, node.start),
        JSXText: node => check(node.value, node.start),
    }).visit(program)
    return found
})

if (bad.length) {
    console.error(`labels: use Title Case with small words (a, an, the, and, or, of, to, in, on, for, by, at, from, with, as) in lowercase:\n${bad.join('\n')}`)
    process.exit(1)
}
console.log('ok: labels are in Title Case')
