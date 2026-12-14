import {test,expect} from '@playwright/test'
import {readFileSync} from 'node:fs'
import {runJourney} from '../../src/runner/run.mts'
import {classify} from '../../src/result/classify.ts'
import {renderJson,renderMarkdown} from '../../src/report/render.ts'
import type {Journey} from '../../src/runner/contract.mts'
const load=(name:string):Journey=>JSON.parse(readFileSync(new URL(`../../contracts/examples/${name}.json`,import.meta.url),'utf8'))
test('TK-05 real keyboard results redact synthetic input and private provenance in JSON and Markdown',async({browser})=>{
 const secret='tk_planted_report_8c21'
 const comparisonKey='private_comparison_9f45'
 const completeContext=await browser.newContext({serviceWorkers:'block'})
 const brokenContext=await browser.newContext({serviceWorkers:'block'})
 try{
  const ok=await runJourney(completeContext,load('submit'),{rootDir:process.cwd(),tokens:{answer:secret},comparisonKey})
  const brokenContract=load('recovery')
  if(brokenContract.start.kind!=='local-fixture')throw new Error('fixture')
  brokenContract.start.variant='skipped-correction'
  const bad=await runJourney(brokenContext,brokenContract,{rootDir:process.cwd(),tokens:{answer:secret},comparisonKey})
  const entries=[{declared:ok.declared,result:classify(ok.observation,ok.declared)},{declared:bad.declared,result:classify(bad.observation,bad.declared)}]
  expect(entries[0].result.status).toBe('completed')
  expect(entries[1].result.status).toBe('review')
  const json=renderJson(entries), md=renderMarkdown(entries)
  for(const output of [json,md]){
   for(const forbidden of [secret,comparisonKey,'file://','runId','comparisonKey','Which topic would you like to study?']){
    expect(output.includes(forbidden),'report contains private data').toBe(false)
   }
  }
  expect(JSON.parse(json).counts).toEqual({completed:1,review:1,blocker:0,inconclusive:0})
  expect(md.includes('focus_mismatch')).toBe(true)
 }finally{await completeContext.close();await brokenContext.close()}
})
