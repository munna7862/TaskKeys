import { test, expect } from '@playwright/test'
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer, type Server, type RequestListener } from 'node:http'
import { once } from 'node:events'
import { runJourney } from '../../src/runner/run.mts'
import type { Journey } from '../../src/runner/contract.mts'

const example = (route: string): Journey =>
  JSON.parse(readFileSync(new URL(`../../contracts/examples/${route}.json`,import.meta.url),'utf8'))
const options = { rootDir:process.cwd(), tokens:{answer:'Synthetic example'}, comparisonKey:'test_context' }
for(const route of ['submit','recovery','cancel']){
  test(`TK-03 ${route} completes through real keyboard path and positive outcome`,async({context})=>{
    const result=await runJourney(context,example(route),options)
    expect(result.observation.setup).toBe('ok')
    expect(result.observation.steps.map(s=>s.result)).toEqual(example(route).steps.map(()=> 'passed'))
    expect(result.observation.outcome).toBe('seen')
    expect(result.observation.runId).toBeTruthy()
    expect(context.pages()).toHaveLength(0)
    expect(JSON.stringify(result)).not.toContain('Synthetic example')
  })
}
for(const [route,variant,step,observed] of [
  ['recovery','skipped-correction','submit_empty','submit_button'],
  ['recovery','escaped-dialog','submit_empty','submit_button'],
  ['cancel','no-focus-restore','keep_answer','no_focus'],
  ['submit','missing-confirmation','submit_valid','no_focus'],
]){
  test(`TK-03 seeded ${variant} stops at first mismatch`,async({context})=>{
    const d=example(route); if(d.start.kind!=='local-fixture')throw Error()
    d.start.variant=variant
    const r=await runJourney(context,d,options)
    expect(r.observation.setup).toBe('ok')
    expect(r.observation.steps.at(-1)).toMatchObject({id:step,result:'focus_mismatch',observed})
    expect(r.observation.outcome).toBe('not_reached')
    expect(context.pages()).toHaveLength(0)
  })
}
test('TK-03 final text mismatch despite all passed focus steps is never seen',async({context})=>{
  const d=example('submit');d.outcome.text='Some other confirmation'
  const r=await runJourney(context,d,options)
  expect(r.observation.steps.every(s=>s.result==='passed')).toBe(true)
  expect(r.observation.outcome).toBe('missing')
})
test('TK-03 malformed contract or missing input leaves context untouched',async({context})=>{
  const bad=example('submit');bad.steps[0].expectFocus='bad_ref'
  const invalid=await runJourney(context,bad,options)
  expect(invalid.observation).toMatchObject({contract:'invalid',setup:'not_started',steps:[],outcome:'not_reached'})
  const missing=await runJourney(context,example('submit'),{...options,tokens:{}})
  expect(missing.observation).toMatchObject({journeyId:'submit',contract:'missing_token',setup:'not_started',steps:[],outcome:'not_reached'})
  expect(context.pages()).toHaveLength(0)
})
test('TK-03 cannot type before focus, even for a real editable target',async({context})=>{
  const d=example('submit')
  d.steps=d.steps.slice(1)
  const r=await runJourney(context,d,options)
  expect(r.observation.steps).toHaveLength(1)
  expect(r.observation.steps[0]).toMatchObject({id:'enter_answer',result:'focus_mismatch',observed:'no_focus'})
  expect(r.observation.outcome).toBe('not_reached')
})
async function localServer(handler: RequestListener): Promise<{server:Server;url:string}> {
  const server=createServer(handler);server.listen(0,'127.0.0.1');await once(server,'listening')
  const address=server.address();if(typeof address!=='object'||!address)throw Error('server')
  return {server,url:`http://127.0.0.1:${address.port}`}
}
const closeServer=async(server:Server)=>new Promise<void>(resolve=>{server.close(()=>resolve());server.closeAllConnections()})
test('TK-03 setup deadline expires without asserting a keyboard barrier',async({context})=>{
  const {server,url}=await localServer((_req,res)=>{const timer=setTimeout(()=>{res.end('<h1>late</h1>')},750);res.on('close',()=>clearTimeout(timer))})
  try{
    const d=example('submit');d.start={kind:'owned-app',url};d.timeoutMs=200
    const r=await runJourney(context,d,{...options,allowedOrigins:[url]})
    expect(r.observation.setup).toBe('timeout')
    expect(r.observation.steps).toHaveLength(0)
    expect(r.observation.outcome).toBe('not_reached')
  }finally{await closeServer(server)}
})
test('TK-03 synthetic local fixture blocks an external HTTP resource',async({context})=>{
  let requests=0
  const {server,url}=await localServer((_req,res)=>{requests++;res.end('unexpected')})
  const root=mkdtempSync(join(tmpdir(),'tk-offline-'))
  try{
    writeFileSync(join(root,'fixture.html'),`<!doctype html><title>Synthetic</title><img src="${url}/unapproved"><button>Submit</button>`)
    const d=example('submit');d.start={kind:'local-fixture',path:'fixture.html'}
    const r=await runJourney(context,d,{...options,rootDir:root})
    expect(requests).toBe(0)
    // Subresources may begin after setup. Either setup stops, or the guard
    // records a navigation block on the first step without executing the task.
    expect(r.observation.steps.length).toBeLessThanOrEqual(1)
    if(r.observation.steps.length) expect(r.observation.steps[0].result).toBe('navigated')
    else expect(r.observation.setup).not.toBe('ok')
    expect(r.observation.outcome).toBe('not_reached')
  }finally{rmSync(root,{recursive:true,force:true});await closeServer(server)}
})
test('TK-03 permitted owned loopback app runs the same journey',async({context})=>{
  const body=readFileSync(new URL('../../fixtures/application-form.html',import.meta.url),'utf8')
  const {server,url}=await localServer((_req,res)=>{res.setHeader('content-type','text/html; charset=utf-8');res.end(body)})
  try{
    const d=example('submit');d.start={kind:'owned-app',url:`${url}/form?variant=repaired`}
    const r=await runJourney(context,d,{...options,allowedOrigins:[url]})
    expect(r.observation.setup).toBe('ok');expect(r.observation.outcome).toBe('seen')
    expect(context.pages()).toHaveLength(0)
  }finally{await closeServer(server)}
})
test('TK-03 ambiguous checkpoint is inconclusive, never a passing focus',async({context})=>{
  const root=mkdtempSync(join(tmpdir(),'tk-ambiguous-'))
  try{
    writeFileSync(join(root,'fixture.html'),'<!doctype html><title>Synthetic</title><label for="a">Which topic would you like to study?</label><input id="a"><label for="b">Which topic would you like to study?</label><input id="b">')
    const d=example('submit');d.start={kind:'local-fixture',path:'fixture.html'}
    const r=await runJourney(context,d,{...options,rootDir:root})
    expect(r.observation.steps).toHaveLength(1)
    expect(r.observation.steps[0]).toMatchObject({id:'reach_topic',result:'ambiguous'})
    expect(r.observation.outcome).toBe('not_reached')
  }finally{rmSync(root,{recursive:true,force:true})}
})
test('TK-03 synthetic local fixture blocks WebSocket handshakes',async({context})=>{
  let upgrades=0
  const {server,url}=await localServer((_req,res)=>res.end('unexpected'))
  server.on('upgrade',(_req,socket)=>{upgrades++;socket.destroy()})
  const root=mkdtempSync(join(tmpdir(),'tk-ws-'))
  try{
    writeFileSync(join(root,'fixture.html'),`<!doctype html><title>Synthetic</title><button>Go</button><script>new WebSocket("${url.replace('http:','ws:')}/unapproved")</script>`)
    const d=example('submit');d.start={kind:'local-fixture',path:'fixture.html'}
    const r=await runJourney(context,d,{...options,rootDir:root})
    expect(upgrades).toBe(0);expect(r.observation.outcome).toBe('not_reached')
  }finally{rmSync(root,{recursive:true,force:true});await closeServer(server)}
})
