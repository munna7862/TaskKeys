// TK-13: prove the built package works from its public entry and ships only what it should.
// Run after `npm run build`. Never publishes.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
assert.equal(pkg.private, true, 'package stays private until the owner decides to publish')
assert.match(pkg.version, /^\d+\.\d+\.\d+$/)
assert.notEqual(pkg.version, '0.0.0')

// The public entry resolves through "exports" exactly as a consumer would import it.
const api = await import('taskkeys')
for (const name of ['runJourney', 'prepareJourney', 'classify', 'buildReport', 'renderJson', 'renderMarkdown']) {
  assert.equal(typeof api[name], 'function', `taskkeys exports ${name}`)
}
const schema = await import('taskkeys/schema', { with: { type: 'json' } })
assert.equal(schema.default.title, 'TaskKeys journey contract v0.1')

// The built runner finds its bundled schema and validates a real example contract.
const example = JSON.parse(readFileSync(new URL('../contracts/examples/submit.json', import.meta.url), 'utf8'))
const prepared = api.prepareJourney(example, { rootDir: process.cwd(), tokens: { answer: 'Synthetic' } })
assert.equal(prepared.ok, true)

// Tarball contents: the build, the schema and the docs only.
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'
const [pack] = JSON.parse(execFileSync(npm, ['pack', '--dry-run', '--json', '--ignore-scripts'], { encoding: 'utf8' }))
const files: string[] = pack.files.map((f: { path: string }) => f.path).sort()
for (const required of ['dist/index.mjs', 'dist/index.d.mts', 'dist/package.json', 'contracts/journey.schema.json', 'package.json', 'README.md', 'LICENSE']) {
  assert.ok(files.includes(required), `tarball includes ${required}`)
}
const allowed = /^(dist\/.+\.(mjs|js|d\.mts|d\.ts)|dist\/package\.json|contracts\/journey\.schema\.json|package\.json|README\.md|LICENSE)$/
const unexpected = files.filter(f => !allowed.test(f))
assert.deepEqual(unexpected, [], 'tarball holds nothing outside the allow-list')
console.log(`package check: ${pack.name}@${pack.version}, ${files.length} files, ${pack.size} bytes packed`)
