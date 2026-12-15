import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { prepareJourney } from '../../src/runner/contract.mts'

const example = () => JSON.parse(readFileSync(new URL('../../contracts/examples/submit.json', import.meta.url), 'utf8'))
const options = {rootDir:process.cwd(), tokens:{answer:'Synthetic example'}}
test('TK-10 explicit ordinal snapshots a valid bounded index and count', () => {
  const input=example()
  input.checkpoints.topic_field.ordinal={index:2,count:8}
  const r=prepareJourney(input,options)
  assert.ok(r.ok)
  input.checkpoints.topic_field.ordinal.index=0
  assert.equal(r.value.journey.checkpoints.topic_field.ordinal?.index,2)
})
test('TK-10 malformed, over-budget or impossible ordinal is rejected before navigation', () => {
  for(const ordinal of [
    {index:0}, {count:8}, {index:-1,count:8}, {index:8,count:8}, {index:0,count:0},
    {index:0,count:129}, {index:0.5,count:8}, {index:'0',count:8}, {index:0,count:8,selector:'#private'}, null,
  ]){
    const input=example()
    input.checkpoints.topic_field.ordinal=ordinal
    assert.deepEqual(prepareJourney(input,options),{ok:false,reason:'invalid_contract'})
  }
})
