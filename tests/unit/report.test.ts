import test from 'node:test'
import assert from 'node:assert/strict'
import { buildReport, renderJson, renderMarkdown } from '../../src/report/render.ts'
import type { DeclaredJourney } from '../../src/result/types.ts'
const declared:DeclaredJourney={id:'recovery',stepIds:['reach_topic','submit_valid'],checkpointIds:['topic_field','confirmation']}
const entry=(result:unknown)=>({declared,result})
const completed=()=>({journeyId:'recovery',status:'completed',elapsedMs:42})
const review=()=>({journeyId:'recovery',status:'review',reason:'focus_mismatch',step:'reach_topic',observed:'no_focus',elapsedMs:51})
test('report counts each status and renders exact safe fields',()=>{
 const input=[entry(completed()),entry(review()),entry({...review(),status:'blocker'}),entry({journeyId:'recovery',status:'inconclusive',reason:'setup_timeout',elapsedMs:12})]
 const r=buildReport(input)
 assert.deepEqual(r.counts,{completed:1,review:1,blocker:1,inconclusive:1})
 assert.deepEqual(JSON.parse(renderJson(input)),r)
 assert.match(renderMarkdown(input),/\| recovery \| review \| focus_mismatch \| reach_topic \| no_focus \| 51 \|/)
 assert.match(renderMarkdown(input),/Not a WCAG conformance claim/)
})
test('unknown payload fields including planted secret do not appear in either report',()=>{
 const secret='tk_report_secret_b3a6'
 const input=[entry({...review(),runId:secret,comparisonKey:secret,rawUrl:'https://example.invalid/'+secret,stack:secret,body:secret,text:secret})]
 for(const out of [renderJson(input),renderMarkdown(input)]){
  assert.ok(!out.includes(secret))
  assert.ok(!out.includes('runId'))
  assert.ok(!out.includes('comparisonKey'))
 }
})
test('unknown IDs, malicious status or reason, and bogus observed target are fail-closed',()=>{
 for(const bad of [
  {...review(),journeyId:'secret_unknown'},
  {...review(),step:'unknown_step'},
  {...review(),observed:'secret_target'},
  {...review(),reason:'<script>bad</script>'},
  {...review(),status:'passed'},
  {...review(),elapsedMs:Number.POSITIVE_INFINITY},
  {...review(),elapsedMs:1.5},
  {...review(),status:'blocker',observed:'undeclared'},
  {...completed(),reason:'focus_mismatch'},
  {...review(),reason:'setup_timeout'},
  {...review(),status:'inconclusive',observed:'topic_field'},
 ]){
  assert.deepEqual(buildReport([entry(bad)]).runs,[{journeyId:'unknown_journey',status:'inconclusive',reason:'invalid_observation',elapsedMs:0}])
 }
})
test('reserved, duplicate or non-ASCII declaration IDs are not emitted',()=>{
 for(const d of [
  {...declared,id:'unknown_journey'},
  {...declared,id:'name|unsafe'},
  {...declared,stepIds:['reach_topic','reach_topic']},
  {...declared,checkpointIds:['no_focus']},
 ]){
  assert.equal(buildReport([{declared:d,result:completed()}]).runs[0].journeyId,'unknown_journey')
 }
})
test('getters are not executed and inherited payload fields are not trusted',()=>{
 let ran=false
 const result={...completed()}
 Object.defineProperty(result,'status',{get(){ran=true;return 'completed'}})
 assert.equal(buildReport([entry(result)]).runs[0].status,'inconclusive')
 assert.equal(ran,false)
 assert.equal(buildReport([entry(Object.create(completed()))]).runs[0].status,'inconclusive')
})
test('empty report is not passing and output is bounded',()=>{
 assert.deepEqual(buildReport([]).counts,{completed:0,review:0,blocker:0,inconclusive:0})
 assert.match(renderMarkdown([]),/no passing result is implied/)
 assert.throws(()=>buildReport(Array.from({length:1001},()=>entry(completed()))),/Invalid report entry count/)
})
test('report inputs are not mutated',()=>{
 const result=Object.freeze(review()),d=Object.freeze({...declared,stepIds:Object.freeze([...declared.stepIds])})
 const inputs=Object.freeze([{declared:d,result}])
 assert.equal(buildReport(inputs).runs[0].status,'review')
 assert.equal(result.observed,'no_focus')
})

test('fixed invalid-contract classifier result keeps its safe reason',()=>{
 const result={journeyId:'unknown_journey',status:'inconclusive',reason:'invalid_contract',elapsedMs:0,raw:'PLANTED_SECRET'}
 const r=buildReport([{declared:{id:'unknown_journey',stepIds:[],checkpointIds:[]},result}])
 assert.deepEqual(r.runs,[{journeyId:'unknown_journey',status:'inconclusive',reason:'invalid_contract',elapsedMs:0}])
})
