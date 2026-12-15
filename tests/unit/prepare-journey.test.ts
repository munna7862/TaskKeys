import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { prepareJourney } from '../../src/runner/contract.mts'
const fixture = () => JSON.parse(readFileSync(join(process.cwd(),'contracts/examples/submit.json'), 'utf8'))
const options = () => ({ rootDir: process.cwd(), tokens: { answer: 'Synthetic example' } })
test('local contract resolves fixture within root and captures private validated tokens', () => {
  const input = fixture()
  const result = prepareJourney(input, options())
  assert.ok(result.ok)
  assert.equal(result.value.url.searchParams.get('variant'), 'repaired')
  assert.equal(result.value.tokenValues.get('answer'), 'Synthetic example')
  input.steps[0].expectFocus = 'bad'
  assert.equal(result.value.journey.steps[0].expectFocus, 'topic_field')
})
test('duplicate step IDs and unknown step/assertion/outcome refs reject before navigation', () => {
  for (const mutate of [
    (d: ReturnType<typeof fixture>) => { d.steps[1].id = d.steps[0].id },
    (d: ReturnType<typeof fixture>) => { d.steps[0].expectFocus = 'not_here' },
    (d: ReturnType<typeof fixture>) => { d.steps[0].assertions = [{ kind:'visible',checkpoint:'not_here' }] },
    (d: ReturnType<typeof fixture>) => { d.outcome.checkpoint = 'not_here' },
  ]) {
    const input = fixture(); mutate(input)
    assert.deepEqual(prepareJourney(input, options()), {ok:false,reason:'invalid_contract'})
  }
})
test('missing, inherited, oversize and control-character tokens reject without echo', () => {
  for (const tokens of [{}, Object.create({answer:'inherited'}), {answer:'x'.repeat(4097)}, {answer:'a\nb'}, {answer:'a\t'}]) {
    const result=prepareJourney(fixture(),{...options(),tokens});assert.equal(result.ok,false);if(!result.ok){assert.equal(result.reason,'missing_token');assert.equal(result.declared?.id,'submit')}
  }
})
test('JSON getters and cycles are invalid without evaluating getter', () => {
  const input = fixture()
  let getterRan = false
  Object.defineProperty(input,'id',{get(){getterRan=true;return 'submit'},enumerable:true})
  assert.deepEqual(prepareJourney(input,options()),{ok:false,reason:'invalid_contract'})
  assert.equal(getterRan,false)
  const cycle=fixture();cycle.start=cycle
  assert.deepEqual(prepareJourney(cycle,options()),{ok:false,reason:'invalid_contract'})
})
test('local fixture symlink cannot target outside root or non-HTML file', () => {
  const root=mkdtempSync(join(tmpdir(),'tk-root-'))
  const other=mkdtempSync(join(tmpdir(),'tk-other-'))
  try{
    writeFileSync(join(other,'outside.html'),'synthetic')
    symlinkSync(join(other,'outside.html'),join(root,'outside.html'))
    writeFileSync(join(root,'not_html.txt'),'synthetic')
    symlinkSync(join(root,'not_html.txt'),join(root,'inside.html'))
    for(const path of ['outside.html','inside.html']){
      const d=fixture();d.start={kind:'local-fixture',path}
      assert.deepEqual(prepareJourney(d,{...options(),rootDir:root}),{ok:false,reason:'invalid_contract'})
    }
  }finally{rmSync(root,{recursive:true,force:true});rmSync(other,{recursive:true,force:true})}
})
test('owned app requires a canonical explicit origin and no credentials', () => {
  const input=fixture();input.start={kind:'owned-app',url:'http://127.0.0.1:9000/form'}
  assert.deepEqual(prepareJourney(input,options()),{ok:false,reason:'invalid_contract'})
  const valid=prepareJourney(input,{...options(),allowedOrigins:['http://127.0.0.1:9000']})
  assert.ok(valid.ok);assert.equal(valid.value.url.origin,'http://127.0.0.1:9000')
  assert.deepEqual(prepareJourney(input,{...options(),allowedOrigins:['http://127.0.0.1:9000/path']}),{ok:false,reason:'invalid_contract'})
  input.start.url='http://synthetic:secret@127.0.0.1:9000/form'
  assert.deepEqual(prepareJourney(input,{...options(),allowedOrigins:['http://127.0.0.1:9000']}),{ok:false,reason:'invalid_contract'})
})
test('TK-09 external subresource and WebSocket policies default to fail and reject unknown values', () => {
  const input=fixture();input.start={kind:'owned-app',url:'http://127.0.0.1:9000/form'}
  const base={...options(),allowedOrigins:['http://127.0.0.1:9000']}
  const plain=prepareJourney(input,base)
  assert.ok(plain.ok);assert.equal(plain.value.externalSubresources,'fail');assert.equal(plain.value.webSockets,'fail')
  const relaxed=prepareJourney(input,{...base,externalSubresources:'ignore',webSockets:'allowed-origins'})
  assert.ok(relaxed.ok);assert.equal(relaxed.value.externalSubresources,'ignore');assert.equal(relaxed.value.webSockets,'allowed-origins')
  for(const bad of [{externalSubresources:'allow'},{webSockets:'all'},{webSockets:true},{externalSubresources:null},{webSockets:null}]){
    assert.deepEqual(prepareJourney(input,{...base,...bad} as never),{ok:false,reason:'invalid_contract'})
  }
})
test('TK-09 relaxations are refused for local fixtures', () => {
  for(const relax of [{externalSubresources:'ignore'},{webSockets:'allowed-origins'}]){
    assert.deepEqual(prepareJourney(fixture(),{...options(),...relax} as never),{ok:false,reason:'invalid_contract'})
  }
  assert.ok(prepareJourney(fixture(),{...options(),externalSubresources:'fail',webSockets:'fail'}).ok)
})
