import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { prepareJourney } from '../../src/runner/contract.mts'

const example=()=>JSON.parse(readFileSync(new URL('../../contracts/examples/submit.json',import.meta.url),'utf8'))
const options={rootDir:process.cwd(),tokens:{answer:'Synthetic'},allowedOrigins:['http://127.0.0.1:1234']}
const owned=()=>{const d=example();d.start={kind:'owned-app',url:'http://127.0.0.1:1234/cart'};return d}
test('TK-11 document sentinel is press-only; not a declared checkpoint, assertion or outcome',()=>{
  const d=example();d.steps[0].expectFocus='@document'
  assert.equal(prepareJourney(d,options).ok,true)
  const input=example();const typing=input.steps.find((s:{kind:string})=>s.kind==='type');typing.expectFocus='@document'
  assert.equal(prepareJourney(input,options).ok,false)
  const a=example();a.steps[0].assertions=[{kind:'visible',checkpoint:'@document'}]
  assert.equal(prepareJourney(a,options).ok,false)
  const o=example();o.outcome.checkpoint='@document'
  assert.equal(prepareJourney(o,options).ok,false)
})
test('TK-11 explicit SPA path is a canonical different owned-app press path only',()=>{
  const d=owned();d.steps[0].expectPath='/checkout';d.steps[0].expectFocus='@document'
  assert.equal(prepareJourney(d,options).ok,true)
  for(const path of ['/cart','//other/app','https://other/app','/checkout?secret=1','/checkout#x','/a/../checkout','/%2e%2e/checkout','/a//b','/a\\b','/checkout\n',null,'']){
    const bad=owned();bad.steps[0].expectPath=path
    assert.equal(prepareJourney(bad,options).ok,false,String(path))
  }
  const local=example();local.steps[0].expectPath='/checkout';
  assert.equal(prepareJourney(local,options).ok,false)
  const typed=owned();typed.steps.find((s:{kind:string})=>s.kind==='type').expectPath='/checkout';
  assert.equal(prepareJourney(typed,options).ok,false)
  const repeated=owned();repeated.steps[0].expectPath='/checkout';repeated.steps[1].expectPath='/checkout'
  assert.equal(prepareJourney(repeated,options).ok,false)
})
