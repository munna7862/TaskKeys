import { test, expect } from '@playwright/test'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runJourney } from '../../src/runner/run.mts'
import type { Journey } from '../../src/runner/contract.mts'

const options = {tokens:{},comparisonKey:'ordinal_synthetic'}
const fixture = (count:number) => '<!doctype html><title>Synthetic catalog</title>' +
  Array.from({length:count},(_,i)=>`<button onclick="document.getElementById('result').textContent='Added item ${i+1}'">Add to Cart</button>`).join('')+
  '<div id="result" role="status">Not added</div>'
const checkpoint=(index:number,count=8)=>({role:'button',name:'Add to Cart',ordinal:{index,count}})
function contract():Journey {
  return {version:'0.1',id:'catalog',start:{kind:'local-fixture',path:'catalog.html'},timeoutMs:6000,
    checkpoints:{first:checkpoint(0),second:checkpoint(1),third:checkpoint(2),result:{role:'status'}},
    steps:[
      {id:'first',kind:'press',key:'Tab',expectFocus:'first',timeoutMs:600},
      {id:'second',kind:'press',key:'Tab',expectFocus:'second',timeoutMs:600},
      {id:'third',kind:'press',key:'Tab',expectFocus:'third',timeoutMs:600},
      {id:'add',kind:'press',key:'Enter',expectFocus:'third',timeoutMs:600,
        assertions:[{kind:'visible',checkpoint:'first'}]},
    ],outcome:{checkpoint:'result',text:'Added item 3',timeoutMs:600}}
}
test('TK-10 eight same-name buttons are distinct and only keyboard selects the third',async({context})=>{
  const root=mkdtempSync(join(tmpdir(),'tk-ordinal-'))
  try {
    writeFileSync(join(root,'catalog.html'),fixture(8))
    const r=await runJourney(context,contract(),{...options,rootDir:root})
    expect(r.observation.steps.map(s=>s.result)).toEqual(['passed','passed','passed','passed'])
    expect(r.observation.outcome).toBe('seen')
    expect(JSON.stringify(r)).not.toContain('Add to Cart')
    expect(context.pages()).toHaveLength(0)
  } finally {rmSync(root,{recursive:true,force:true})}
})
test('TK-10 changed cardinality is inconclusive; no implicit ordinal, no passed focus',async({context})=>{
  const root=mkdtempSync(join(tmpdir(),'tk-ordinal-'))
  try {
    for(const count of [7,9]){
      writeFileSync(join(root,'catalog.html'),fixture(count))
      const r=await runJourney(context,contract(),{...options,rootDir:root})
      expect(r.observation.steps).toHaveLength(1)
      expect(r.observation.steps[0].result).toBe('ambiguous')
      expect(r.observation.outcome).toBe('not_reached')
    }
    writeFileSync(join(root,'catalog.html'),fixture(8))
    const d=contract(); delete d.checkpoints.first.ordinal
    const r=await runJourney(context,d,{...options,rootDir:root})
    expect(r.observation.steps[0].result).toBe('ambiguous')
  } finally {rmSync(root,{recursive:true,force:true})}
})
test('TK-10 wrong ordinal reports only the actual declared focused checkpoint',async({context})=>{
  const root=mkdtempSync(join(tmpdir(),'tk-ordinal-'))
  try {
    writeFileSync(join(root,'catalog.html'),fixture(8))
    const d=contract(); d.steps[0].expectFocus='second'
    const r=await runJourney(context,d,{...options,rootDir:root})
    expect(r.observation.steps[0]).toMatchObject({result:'focus_mismatch',observed:'first'})
    expect(r.observation.outcome).toBe('not_reached')
  } finally {rmSync(root,{recursive:true,force:true})}
})
test('TK-10 ordinal outcome and assertion use the same cardinality guard',async({context})=>{
  const root=mkdtempSync(join(tmpdir(),'tk-ordinal-'))
  try {
    writeFileSync(join(root,'catalog.html'),fixture(8)+'<div role="status">Unrelated status</div>')
    const d=contract()
    d.checkpoints.result.ordinal={index:0,count:2}
    const good=await runJourney(context,d,{...options,rootDir:root})
    expect(good.observation.outcome).toBe('seen')
    d.steps[3].assertions=[{kind:'visible-text',checkpoint:'result',text:'Added item 3'}]
    const checked=await runJourney(context,d,{...options,rootDir:root})
    expect(checked.observation.outcome).toBe('seen')
    d.checkpoints.result.ordinal.count=3
    const bad=await runJourney(context,d,{...options,rootDir:root})
    expect(bad.observation.steps.at(-1)?.result).toBe('ambiguous')
    expect(bad.observation.outcome).toBe('not_reached')
    d.steps[3].assertions=[]
    const badFinal=await runJourney(context,d,{...options,rootDir:root})
    expect(badFinal.observation.outcome).not.toBe('seen')
  } finally {rmSync(root,{recursive:true,force:true})}
})

test('TK-10 transient Processing label recovers cardinality and reveals actual focus loss',async({context})=>{
  const root=mkdtempSync(join(tmpdir(),'tk-ordinal-'))
  try {
    const html=fixture(8)+`<script>
      const third=document.querySelectorAll('button')[2]
      third.onclick=()=>{third.textContent='Processing…';third.blur();
        setTimeout(()=>{third.textContent='Add to Cart';document.getElementById('result').textContent='Added item 3'},150)}
    </script>`
    writeFileSync(join(root,'catalog.html'),html)
    const r=await runJourney(context,contract(),{...options,rootDir:root})
    expect(r.observation.steps.at(-1)).toMatchObject({id:'add',result:'focus_mismatch',observed:'no_focus'})
    expect(r.observation.outcome).toBe('not_reached')
  } finally {rmSync(root,{recursive:true,force:true})}
})

test('TK-10 transient group cardinality can recover for focus, assertion and outcome',async({context})=>{
  const root=mkdtempSync(join(tmpdir(),'tk-ordinal-'))
  try {
    const html=fixture(8)+`<script>
      const third=document.querySelectorAll('button')[2]
      third.onclick=()=>{
        third.textContent='Processing…';
        setTimeout(()=>{third.textContent='Add to Cart';},120);
        setTimeout(()=>{const other=document.createElement('div');other.setAttribute('role','status');
          other.textContent='Unrelated status';document.body.append(other);
          document.getElementById('result').textContent='Added item 3';},270);
      }
    </script>`
    writeFileSync(join(root,'catalog.html'),html)
    const d=contract();d.checkpoints.result.ordinal={index:0,count:2}
    d.steps[3].assertions=[{kind:'visible-text',checkpoint:'result',text:'Added item 3'}]
    const withAssertion=await runJourney(context,d,{...options,rootDir:root})
    expect(withAssertion.observation.steps.at(-1)?.result).toBe('passed')
    expect(withAssertion.observation.outcome).toBe('seen')
    d.steps[3].assertions=[]
    const withOutcome=await runJourney(context,d,{...options,rootDir:root})
    expect(withOutcome.observation.outcome).toBe('seen')
  } finally {rmSync(root,{recursive:true,force:true})}
})
