import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { createServer, type Server, type RequestListener } from 'node:http'
import { once } from 'node:events'
import { runJourney, webSocketOrigin } from '../../src/runner/run.mts'
import type { Journey } from '../../src/runner/contract.mts'

// TK-09: opt-in tolerance for third-party subresources and same-origin WebSockets.
const form = readFileSync(new URL('../../fixtures/application-form.html', import.meta.url), 'utf8')
const example = (): Journey => JSON.parse(readFileSync(new URL('../../contracts/examples/submit.json', import.meta.url), 'utf8'))
const options = { rootDir: process.cwd(), tokens: { answer: 'Synthetic example' } }

async function localServer(handler: RequestListener): Promise<{ server: Server; url: string }> {
  const server = createServer(handler); server.listen(0, '127.0.0.1'); await once(server, 'listening')
  const address = server.address(); if (typeof address !== 'object' || !address) throw Error('server')
  return { server, url: `http://127.0.0.1:${address.port}` }
}
const closeServer = async (server: Server) => new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections() })
// Inject markup at the end of the synthetic form.
const page = (extra: string) => form.replace('</html>', `${extra}</html>`)

async function withApp(extra: (external: string, app: string) => string, body: (ctx: { app: string; external: string; externalHits: () => number; upgrades: () => number }) => Promise<void>) {
  let externalHits = 0
  let upgrades = 0
  const ext = await localServer((_req, res) => { externalHits++; res.end('') })
  ext.server.on('upgrade', (_req, socket) => { upgrades++; socket.destroy() })
  let markup = ''
  let extUrl = ''
  const app = await localServer((req, res) => {
    // Same-origin path that redirects a subresource off-origin.
    if (req.url === '/redirected') { res.statusCode = 302; res.setHeader('location', `${extUrl}/after-redirect`); res.end(); return }
    res.setHeader('content-type', 'text/html; charset=utf-8'); res.end(markup)
  })
  extUrl = ext.url
  app.server.on('upgrade', (_req, socket) => { upgrades++; socket.destroy() })
  markup = page(extra(ext.url, app.url))
  try { await body({ app: app.url, external: ext.url, externalHits: () => externalHits, upgrades: () => upgrades }) }
  finally { await closeServer(app.server); await closeServer(ext.server) }
}
const journeyAt = (url: string) => { const d = example(); d.start = { kind: 'owned-app', url: `${url}/form?variant=repaired` }; return d }

test('TK-09 default still fails closed on an external font', async ({ context }) => {
  await withApp(ext => `<link rel="stylesheet" href="${ext}/font.css">`, async ({ app, externalHits }) => {
    const r = await runJourney(context, journeyAt(app), { ...options, allowedOrigins: [app] })
    expect(externalHits()).toBe(0)
    expect(r.observation.outcome).toBe('not_reached')
  })
})

test('TK-09 ignore aborts external subresources and completes the journey', async ({ context }) => {
  await withApp(ext => `<link rel="stylesheet" href="${ext}/font.css"><img alt="" src="${ext}/cover.jpg"><script>fetch("${ext}/beacon").catch(()=>{})</script>`, async ({ app, externalHits }) => {
    const r = await runJourney(context, journeyAt(app), { ...options, allowedOrigins: [app], externalSubresources: 'ignore' })
    expect(externalHits()).toBe(0)
    expect(r.observation.setup).toBe('ok')
    expect(r.observation.steps.every(s => s.result === 'passed')).toBe(true)
    expect(r.observation.outcome).toBe('seen')
    expect(context.pages()).toHaveLength(0)
  })
})

test('TK-09 ignore never tolerates an off-origin frame', async ({ context }) => {
  await withApp(ext => `<iframe title="x" src="${ext}/frame"></iframe>`, async ({ app, externalHits }) => {
    const r = await runJourney(context, journeyAt(app), { ...options, allowedOrigins: [app], externalSubresources: 'ignore' })
    expect(externalHits()).toBe(0)
    expect(r.observation.outcome).toBe('not_reached')
  })
})

test('TK-09 default fails closed on a same-origin WebSocket', async ({ context }) => {
  await withApp((_ext, app) => `<script>new WebSocket("${app.replace('http:', 'ws:')}/live")</script>`, async ({ app, upgrades }) => {
    const r = await runJourney(context, journeyAt(app), { ...options, allowedOrigins: [app] })
    expect(upgrades()).toBe(0)
    expect(r.observation.outcome).toBe('not_reached')
  })
})

test('TK-09 allowed-origins lets a same-origin WebSocket through and completes', async ({ context }) => {
  await withApp((_ext, app) => `<script>new WebSocket("${app.replace('http:', 'ws:')}/live")</script>`, async ({ app, upgrades }) => {
    const r = await runJourney(context, journeyAt(app), { ...options, allowedOrigins: [app], webSockets: 'allowed-origins' })
    expect(upgrades()).toBeGreaterThanOrEqual(1)
    expect(r.observation.steps.every(s => s.result === 'passed')).toBe(true)
    expect(r.observation.outcome).toBe('seen')
  })
})

test('TK-09 allowed-origins still fails closed on an off-origin WebSocket', async ({ context }) => {
  await withApp(ext => `<script>new WebSocket("${ext.replace('http:', 'ws:')}/live")</script>`, async ({ app, upgrades }) => {
    const r = await runJourney(context, journeyAt(app), { ...options, allowedOrigins: [app], webSockets: 'allowed-origins', externalSubresources: 'ignore' })
    expect(upgrades()).toBe(0)
    expect(r.observation.outcome).toBe('not_reached')
  })
})

test('TK-09 ignore never tolerates a same-origin subresource redirected off-origin', async ({ context }) => {
  await withApp(() => `<img alt="" src="/redirected">`, async ({ app }) => {
    const r = await runJourney(context, journeyAt(app), { ...options, allowedOrigins: [app], externalSubresources: 'ignore' })
    // Routes don't intercept redirects, so the hop may already have been sent.
    // What TaskKeys guarantees is that the run never reports a completion over it.
    expect(r.observation.outcome).toBe('not_reached')
    // Either setup stops, or the guard records the block on the first step.
    expect(r.observation.steps.length).toBeLessThanOrEqual(1)
    if (r.observation.steps.length) expect(r.observation.steps[0].result).toBe('navigated')
    else expect(r.observation.setup).not.toBe('ok')
  })
})

test('TK-09 webSocketOrigin maps only ws and wss', () => {
  expect(webSocketOrigin('ws://127.0.0.1:4000/socket.io/?x=1')).toBe('http://127.0.0.1:4000')
  expect(webSocketOrigin('wss://example.test/live')).toBe('https://example.test')
  expect(webSocketOrigin('http://example.test/')).toBeUndefined()
  expect(webSocketOrigin('ws://user:pw@example.test/')).toBeUndefined()
  expect(webSocketOrigin('not a url')).toBeUndefined()
})
