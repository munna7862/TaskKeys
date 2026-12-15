import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { prepareJourney } from '../../src/runner/contract.mts'

const example=()=>JSON.parse(readFileSync(new URL('../../contracts/examples/submit.json',import.meta.url),'utf8'))
const options={rootDir:process.cwd(),tokens:{answer:'Synthetic'}}
test('TK-12 field and definite live text assertion/outcome accepted',()=>{
  const d=example();d.checkpoints.announcement={role:'live-region'}
  d.steps[0].assertions=[{kind:'invalid-field',checkpoint:'topic_field',text:'Required'},{kind:'live-text',checkpoint:'announcement',text:'Required'}]
  d.outcome={checkpoint:'announcement',text:'Required',timeoutMs:500,match:'live-text'}
  assert.equal(prepareJourney(d,options).ok,true)
  for(const role of ['status','alert']){
    d.checkpoints.announcement={role}
    assert.equal(prepareJourney(d,options).ok,true)
  }
})
test('TK-12 incompatible roles/selector/name/ordinal/sentinel references rejected',()=>{
  for(const target of [{role:'button'},{role:'status',name:'Named'},{role:'status',ordinal:{index:0,count:2}},{role:'live-region',name:'Named'},{role:'live-region',ordinal:{index:0,count:1}}]){
    const d=example();d.checkpoints.announcement=target
    d.outcome={checkpoint:'announcement',text:'Required',timeoutMs:500,match:'live-text'}
    assert.equal(prepareJourney(d,options).ok,false)
  }
  const d=example();d.checkpoints.announcement={role:'live-region'}
  d.steps[0].expectFocus='announcement'
  assert.equal(prepareJourney(d,options).ok,false)
  const a=example();a.checkpoints.announcement={role:'live-region'}
  a.steps[0].assertions=[{kind:'visible',checkpoint:'announcement'}]
  assert.equal(prepareJourney(a,options).ok,false)
  const o=example();o.checkpoints.announcement={role:'live-region'}
  o.outcome={checkpoint:'announcement',text:'Required',timeoutMs:500}
  assert.equal(prepareJourney(o,options).ok,false)
  const f=example();f.checkpoints.announcement={role:'status'}
  f.steps[0].assertions=[{kind:'invalid-field',checkpoint:'announcement',text:'Required'}]
  assert.equal(prepareJourney(f,options).ok,false)
  const raw=example();raw.steps[0].assertions=[{kind:'invalid-field',checkpoint:'topic_field',text:'Required',selector:'#private'}]
  assert.equal(prepareJourney(raw,options).ok,false)
})
