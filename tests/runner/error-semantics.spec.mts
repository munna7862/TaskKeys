import { test, expect } from '@playwright/test'
import { mkdtempSync,writeFileSync,rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runJourney } from '../../src/runner/run.mts'
import type { Journey } from '../../src/runner/contract.mts'
import { classify } from '../../src/result/classify.ts'

const required='City is required'
const fixture=(fieldAttributes:string,description:string,live:string)=>`<!doctype html><title>Synthetic validation</title>
  <button onclick="document.getElementById('messages').hidden=false">Validate</button>
  <label>City<input ${fieldAttributes}></label><section id="messages" hidden>${description}${live}</section>`
const defaultField='aria-invalid="true" aria-describedby="city-error"'
const defaultDesc='<span id="city-error">City is required</span>'
const defaultLive='<div role="status">Unrelated sale</div><div role="status">City is required</div>'
const contract=(role='status'):Journey=>({version:'0.1',id:'validation',start:{kind:'local-fixture',path:'validation.html'},timeoutMs:6000,
  checkpoints:{validate:{role:'button',name:'Validate'},city:{role:'textbox',name:'City'},message:{role}},
  steps:[
    {id:'tab',kind:'press',key:'Tab',expectFocus:'validate',timeoutMs:700},
    {id:'validate',kind:'press',key:'Enter',expectFocus:'validate',timeoutMs:700,assertions:[
      {kind:'invalid-field',checkpoint:'city',text:required},{kind:'live-text',checkpoint:'message',text:required}
    ]}
  ],outcome:{checkpoint:'message',text:required,match:'live-text',timeoutMs:700}})
async function run(context:Parameters<typeof runJourney>[0],html:string,d=contract()){
  const dir=mkdtempSync(join(tmpdir(),'tk-semantics-'))
  try {writeFileSync(join(dir,'validation.html'),html);return await runJourney(context,d,{rootDir:dir,tokens:{}})}
  finally{rmSync(dir,{recursive:true,force:true})}
}
test('TK-12 invalid field association and exact live text pass despite unrelated notification',async({context})=>{
  const r=await run(context,fixture(defaultField,defaultDesc,defaultLive))
  expect(r.observation.steps.map(s=>s.result)).toEqual(['passed','passed'])
  expect(r.observation.outcome).toBe('seen')
  expect(JSON.stringify(r)).not.toContain(required)
  expect(JSON.stringify(classify(r.observation,r.declared))).not.toContain('Unrelated sale')
})
test('TK-12 missing invalid flag, broken/unlinked/hidden/duplicate descriptions are review',async({context})=>{
  for(const [attrs,desc] of [
    ['aria-describedby="city-error"',defaultDesc],['aria-invalid="false" aria-describedby="city-error"',defaultDesc],
    ['aria-invalid="true"',defaultDesc],['aria-invalid="true" aria-describedby="missing"',defaultDesc],
    [defaultField,'<span id="city-error" hidden>City is required</span>'],
    [defaultField,'<span aria-hidden="true" id="city-error">City is required</span>'],
    [defaultField,defaultDesc+defaultDesc],
    [defaultField,'<span id="city-error">Another error</span><span>City is required</span>'],
  ]){
    const r=await run(context,fixture(attrs,desc,defaultLive))
    expect(r.observation.steps.at(-1)).toMatchObject({result:'assertion_mismatch',assertionIndex:1,expected:'city'})
    expect(classify(r.observation,r.declared)).toMatchObject({status:'review',reason:'assertion_mismatch'})
  }
})
test('TK-12 explicit alert or generic live-region semantics can match visible exact message',async({context})=>{
  for(const [role,markup] of [
    ['alert','<div role="alert">City is required</div>'],
    ['live-region','<div aria-live="polite">Unrelated</div><div aria-live="assertive"> City   is required </div>'],
  ]){
    const r=await run(context,fixture(defaultField,defaultDesc,markup),contract(role))
    expect(r.observation.outcome).toBe('seen')
  }
})
test('TK-12 no hidden, off, substring or non-live text can satisfy live assertion',async({context})=>{
  for(const [role,markup] of [
    ['status','<div role="status">City is required for shipping</div>'],
    ['status','<div role="status" aria-live="off">City is required</div>'],
    ['status','<div role="status" aria-hidden="true">City is required</div>'],
    ['status','<div role="status" style="display:none">City is required</div>'],
    ['live-region','<span>City is required</span>'],
    ['live-region','<span aria-live="polite" hidden>City is required</span>'],
  ]){
    const r=await run(context,fixture(defaultField,defaultDesc,markup),contract(role))
    expect(r.observation.steps.at(-1)).toMatchObject({result:'assertion_mismatch',assertionIndex:2,expected:'message'})
    expect(r.observation.outcome).toBe('not_reached')
  }
})
test('TK-12 positive final live outcome alone still requires exact visible text, not first region',async({context})=>{
  const d=contract();d.steps[1].assertions=[{kind:'invalid-field',checkpoint:'city',text:required}]
  const good=await run(context,fixture(defaultField,defaultDesc,defaultLive),d)
  expect(good.observation.outcome).toBe('seen')
  const bad=await run(context,fixture(defaultField,defaultDesc,'<div role="status">Unrelated sale</div>'),d)
  expect(bad.observation.outcome).toBe('missing')
  expect(classify(bad.observation,bad.declared)).toMatchObject({status:'review',reason:'outcome_missing'})
  const bounded=await run(context,fixture(defaultField,defaultDesc,defaultLive+'<div role="status">Random</div>'.repeat(128)),d)
  expect(bounded.observation.outcome).toBe('timeout')
})
test('TK-12 generic live marker is never considered in observed focus identity',async({context})=>{
  const d=contract('live-region');d.steps[0].expectFocus='city'
  const r=await run(context,fixture(defaultField,defaultDesc,'<div aria-live="polite">City is required</div>'),d)
  expect(r.observation.steps[0]).toMatchObject({result:'focus_mismatch',observed:'validate'})
})
test('TK-15 aria-errormessage on an invalid field is an accepted error link, under the same rules',async({context})=>{
  const good=await run(context,fixture('aria-invalid="true" aria-errormessage="city-error"',defaultDesc,defaultLive))
  expect(good.observation.steps.map(s=>s.result)).toEqual(['passed','passed'])
  for(const [attrs,desc] of [
    ['aria-errormessage="city-error"',defaultDesc],
    ['aria-invalid="false" aria-errormessage="city-error"',defaultDesc],
    ['aria-invalid="true" aria-errormessage="missing"',defaultDesc],
    ['aria-invalid="true" aria-errormessage="city-error"','<span id="city-error" hidden>City is required</span>'],
    ['aria-invalid="true" aria-errormessage="city-error"',defaultDesc+defaultDesc],
  ]){
    const r=await run(context,fixture(attrs,desc,defaultLive))
    expect(r.observation.steps.at(-1),attrs).toMatchObject({result:'assertion_mismatch',assertionIndex:1,expected:'city'})
  }
})
test('TK-15 aria-live values match regardless of letter case; off in any case stays excluded',async({context})=>{
  const good=await run(context,fixture(defaultField,defaultDesc,'<div aria-live="Assertive">City is required</div>'),contract('live-region'))
  expect(good.observation.outcome).toBe('seen')
  const off=await run(context,fixture(defaultField,defaultDesc,'<div role="status" aria-live="OFF">City is required</div>'),contract('status'))
  expect(off.observation.steps.at(-1)).toMatchObject({result:'assertion_mismatch',assertionIndex:2,expected:'message'})
})

// TK-18: Playwright's CSS locators pierce open shadow roots, but DOM closest()
// does not follow a host or a slot into the composed tree.
const ancestryAttributes=['aria-hidden="TRUE"','inert'] as const
function shadowMessage(attrs:string, semantic:string) {
  return `<div id="live-host" ${attrs}></div>
    <script>document.getElementById('live-host').attachShadow({mode:'open'}).innerHTML=
      '<div ${semantic} aria-hidden="false">City is required</div>'</script>`
}
function slottedMessage(attrs:string, markup:string) {
  return `<div id="slot-host">${markup}</div>
    <script>document.getElementById('slot-host').attachShadow({mode:'open'}).innerHTML=
      '<div ${attrs}><slot></slot></div>'</script>`
}
test('TK-18 a live region may match through a visible shadow host, never an excluded host',async({context})=>{
  for(const [role,semantic] of [
    ['live-region','aria-live="polite"'],['status','role="status"'],
  ]){
    const d=contract(role)
    const good=await run(context,fixture(defaultField,defaultDesc,shadowMessage('',semantic)),d)
    expect(good.observation.outcome).toBe('seen')
    for(const attrs of ancestryAttributes){
      const r=await run(context,fixture(defaultField,defaultDesc,shadowMessage(attrs,semantic)),d)
      expect(r.observation.steps.at(-1),role+' '+attrs).toMatchObject({result:'assertion_mismatch',assertionIndex:2,expected:'message'})
      expect(classify(r.observation,r.declared)).toMatchObject({status:'review',reason:'assertion_mismatch'})
      expect(JSON.stringify(r)).not.toContain(required)
    }
  }
})
test('TK-18 assigned slots participate in live-region ancestry',async({context})=>{
  const markup='<div aria-live="polite" aria-hidden="false">City is required</div>'
  const d=contract('live-region')
  const good=await run(context,fixture(defaultField,defaultDesc,slottedMessage('',markup)),d)
  expect(good.observation.outcome).toBe('seen')
  for(const attrs of ancestryAttributes){
    const r=await run(context,fixture(defaultField,defaultDesc,slottedMessage(attrs,markup)),d)
    expect(r.observation.steps.at(-1),attrs).toMatchObject({result:'assertion_mismatch',assertionIndex:2,expected:'message'})
    expect(r.observation.outcome).toBe('not_reached')
  }
})
test('TK-18 slotted error descriptions must satisfy the same excluded-ancestry check',async({context})=>{
  const markup='<span id="city-error" aria-hidden="false">City is required</span>'
  for(const association of ['aria-describedby','aria-errormessage']){
    const field=`aria-invalid="true" ${association}="city-error"`
    const good=await run(context,fixture(field,slottedMessage('',markup),defaultLive))
    expect(good.observation.outcome).toBe('seen')
    for(const attrs of ancestryAttributes){
      const r=await run(context,fixture(field,slottedMessage(attrs,markup),defaultLive))
      expect(r.observation.steps.at(-1),association+' '+attrs).toMatchObject({result:'assertion_mismatch',assertionIndex:1,expected:'city'})
      expect(classify(r.observation,r.declared)).toMatchObject({status:'review',reason:'assertion_mismatch'})
      expect(JSON.stringify(r)).not.toContain(required)
    }
  }
})
test('TK-18 final live outcome alone must not report a completion from excluded composed ancestry',async({context})=>{
  const d=contract('live-region')
  d.steps[1].assertions=[{kind:'invalid-field',checkpoint:'city',text:required}]
  const good=await run(context,fixture(defaultField,defaultDesc,shadowMessage('','aria-live="polite"')),d)
  expect(good.observation.outcome).toBe('seen')
  for(const attrs of ancestryAttributes){
    const r=await run(context,fixture(defaultField,defaultDesc,shadowMessage(attrs,'aria-live="polite"')),d)
    expect(r.observation.steps.map(s=>s.result)).toEqual(['passed','passed'])
    expect(r.observation.outcome,attrs).toBe('missing')
    expect(classify(r.observation,r.declared)).toMatchObject({status:'review',reason:'outcome_missing'})
    expect(JSON.stringify(r)).not.toContain(required)
  }
})
