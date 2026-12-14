// TK-08 clean-copy smoke: the guide tells a partner to copy src/ and the schema
// into their repository. Check that a fresh copy in an unrelated folder loads
// and validates the copyable journey with no other TaskKeys files present.
import { strict as assert } from 'node:assert'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { test } from 'node:test'

test('a fresh vendor copy of src/ and the schema loads and validates the pilot journey', async () => {
  const root = mkdtempSync(join(tmpdir(), 'tk-partner-'))
  try {
    const vendor = join(root, 'vendor', 'taskkeys')
    mkdirSync(join(vendor, 'contracts'), { recursive: true })
    cpSync('src', join(vendor, 'src'), { recursive: true })
    cpSync('contracts/journey.schema.json', join(vendor, 'contracts', 'journey.schema.json'))
    // The partner installs ajv and ajv-formats; here we reuse this repo's copies.
    symlinkSync(resolve('node_modules'), join(root, 'node_modules'), 'dir')

    const contract = await import(pathToFileURL(join(vendor, 'src', 'runner', 'contract.mts')).href)
    const classifier = await import(pathToFileURL(join(vendor, 'src', 'result', 'classify.ts')).href)
    const report = await import(pathToFileURL(join(vendor, 'src', 'report', 'render.ts')).href)
    const journey = JSON.parse(readFileSync('docs/pilot/journey.json', 'utf8'))
    const prepared = contract.prepareJourney(journey, {
      rootDir: root,
      allowedOrigins: ['http://127.0.0.1:4173'],
      tokens: { answer: 'Synthetic pilot answer' },
    })
    assert.ok(prepared.ok)
    assert.equal(typeof classifier.classify, 'function')
    assert.equal(typeof report.renderMarkdown, 'function')
    // The runner module itself also loads from the copy.
    const runner = await import(pathToFileURL(join(vendor, 'src', 'runner', 'run.mts')).href)
    assert.equal(typeof runner.runJourney, 'function')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
