// TK-07: three independent methods on synthetic cases. Axe scans state; it does not run the task.
import {test,expect,type Browser,type Page} from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import {runJourney} from '../../src/runner/run.mts'
import {classify} from '../../src/result/classify.ts'
import type {Journey} from '../../src/runner/contract.mts'

const TOKEN='Synthetic comparison token'
const TAGS=['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']
const CASES=[
 {route:'recovery',variant:'skipped-correction',step:'submit_empty',target:'submit_button'},
 {route:'recovery',variant:'escaped-dialog',step:'submit_empty',target:'submit_button'},
 {route:'cancel',variant:'no-focus-restore',step:'keep_answer',target:'no_focus'},
 {route:'submit',variant:'missing-confirmation',step:'submit_valid',target:'no_focus'},
 {route:'cancel',variant:'cancel-clears-answer',step:'submit_valid',target:'correct_button'},
 {route:'submit',variant:'unnamed-topic-field',step:'reach_topic',target:'undeclared'},
] as const
type RouteId='submit'|'recovery'|'cancel'
const example=(route:RouteId,variant:string):Journey=>{
 const j=JSON.parse(readFileSync(new URL(`../../contracts/examples/${route}.json`,import.meta.url),'utf8')) as Journey
 if(j.start.kind!=='local-fixture')throw new Error('fixture expected')
 j.start.variant=variant
 return j
}

const field=(page:Page)=>page.getByRole('textbox',{name:'Which topic would you like to study?',exact:true})
const clear=(page:Page)=>page.getByRole('button',{name:'Clear answer',exact:true})
const submit=(page:Page)=>page.getByRole('button',{name:'Submit',exact:true})
const correct=(page:Page)=>page.getByRole('button',{name:'Correct answer',exact:true})
const keep=(page:Page)=>page.getByRole('button',{name:'Keep my answer',exact:true})
const done=(page:Page)=>page.getByRole('heading',{name:'Practice application received.',exact:true})

/** Handwritten Playwright test: separate from the contract runner; same user route and positive outcome. */
async function plain(page:Page,route:RouteId):Promise<{completed:boolean;step?:string;observed?:string}>{
 let step='reach_topic'
 const press=async(id:string,key:string,expected:ReturnType<typeof field>)=>{
  step=id
  await page.keyboard.press(key)
  await expect(expected).toBeFocused({timeout:1500})
 }
 const typeAnswer=async(id:string)=>{
  step=id
  await expect(field(page)).toBeFocused({timeout:1500})
  await page.keyboard.type(TOKEN)
 }
 try{
  await press('reach_topic','Tab',field(page))
  if(route!=='recovery') await typeAnswer('enter_answer')
  await press('reach_clear','Tab',clear(page))
  if(route==='cancel'){
   await press('open_clear_dialog','Enter',keep(page))
   await press('keep_answer','Enter',clear(page))
  }
  await press('reach_submit','Tab',submit(page))
  if(route==='recovery'){
   await press('submit_empty','Enter',correct(page))
   await press('correct_empty','Enter',field(page))
   await typeAnswer('enter_answer')
   await press('reach_clear_again','Tab',clear(page))
   await press('reach_submit_again','Tab',submit(page))
  }
  await press('submit_valid','Enter',done(page))
  await expect(done(page)).toBeVisible({timeout:1500})
  await expect(done(page)).toHaveText('Practice application received.',{timeout:1500})
  return {completed:true}
 }catch{
  // Verify that the independent script actually stopped with an observed
  // focus difference, rather than treating an arbitrary exception as detection.
  if(page.isClosed())throw new Error('comparison page closed')
  const active=await page.evaluate(()=>document.activeElement===document.body || document.activeElement===document.documentElement || !document.activeElement)
  let observed='undeclared'
  if(active)observed='no_focus'
  else{
   const candidates=[['topic_field',field(page)],['clear_button',clear(page)],['submit_button',submit(page)],['correct_button',correct(page)],['keep_button',keep(page)],['confirmation',done(page)]] as const
   for(const [id,target] of candidates) if(await target.and(page.locator(':focus')).count()===1){observed=id;break}
  }
  return {completed:false,step,observed}
 }
}

async function scan(page:Page):Promise<string[]>{
 const result=await new AxeBuilder({page}).withTags(TAGS).analyze()
 // Keep only safe rule identifiers for comparison. No node HTML, names or text.
 return [...new Set(result.violations.map(v=>v.id).filter(s=>/^[a-z0-9-]{1,80}$/.test(s)))].sort()
}
async function taskRun(browser:Browser,route:RouteId,variant:string){
 const ctx=await browser.newContext({serviceWorkers:'block'})
 try{
  const run=await runJourney(ctx,example(route,variant),{rootDir:process.cwd(),tokens:{answer:TOKEN}})
  return classify(run.observation,run.declared)
 }finally{await ctx.close()}
}

for(const row of CASES){
 test(`TK-07 compare ${row.variant}`,async({browser},info)=>{
  const ctx=await browser.newContext({serviceWorkers:'block'})
  let before:string[]=[]
  let after:string[]=[]
  let plainResult:{completed:boolean;step?:string;observed?:string}={completed:false}
  try{
   const page=await ctx.newPage()
   const url=pathToFileURL(resolve('fixtures/application-form.html'))
   url.searchParams.set('variant',row.variant)
   await page.goto(url.href)
   await expect(page.locator('html')).toHaveAttribute('data-variant',row.variant)
   before=await scan(page)
   plainResult=await plain(page,row.route)
   after=await scan(page)
  }finally{await ctx.close()}
  const task=await taskRun(browser,row.route,row.variant)
  expect(plainResult).toMatchObject({completed:false,step:row.step,observed:row.target})
  expect(task).toMatchObject({status:'review',reason:'focus_mismatch',step:row.step,observed:row.target})
  if(row.variant==='unnamed-topic-field')expect(before).toContain('label')
  info.annotations.push({type:'comparison', description:JSON.stringify({variant:row.variant,plain:plainResult.completed?'completed':'caught',taskKeys:task.status,axeInitial:before,axeAtStop:after})})
 })
}

for(const route of ['submit','recovery','cancel'] as const){
 test(`TK-07 repaired ${route}: ten fresh clean runs, no false findings`,async({browser},info)=>{
  test.setTimeout(120_000)
  let completed=0
  for(let i=0;i<10;i++){
   const result=await taskRun(browser,route,'repaired')
   expect(result.status).toBe('completed')
   completed++
  }
  // Handwritten baseline control in a separate context, plus axe initial state.
  const ctx=await browser.newContext({serviceWorkers:'block'})
  try{
   const page=await ctx.newPage()
   const url=pathToFileURL(resolve('fixtures/application-form.html'))
   url.searchParams.set('variant','repaired')
   await page.goto(url.href)
   const initial=await scan(page)
   expect(await plain(page,route)).toEqual({completed:true})
   const final=await scan(page)
   info.annotations.push({type:'comparison-control',description:JSON.stringify({route,cleanRuns:completed,axeInitial:initial,axeAtStop:final})})
  }finally{await ctx.close()}
 })
}
