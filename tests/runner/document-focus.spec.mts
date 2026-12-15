import { test, expect } from '@playwright/test'
import { createServer } from 'node:http'
import { once } from 'node:events'
import type { Journey } from '../../src/runner/contract.mts'
import { runJourney } from '../../src/runner/run.mts'
import { classify } from '../../src/result/classify.ts'

const end='<button>Confirm</button><div role="status">Checkout opened</div>'
const render = (script:string) => `<!doctype html><title>Synthetic checkout</title><button id="open">Checkout</button><script>document.getElementById('open').onclick=()=>{${script}}</script>`
async function withApp(script:string, callback:(url:string,hits:()=>number)=>Promise<void>){
  let hits=0
  const server=createServer((req,res)=>{
    res.setHeader('content-type','text/html')
    if(req.url==='/cart') res.end(render(script))
    else {hits++;res.end(end)}
  })
  server.listen(0,'127.0.0.1');await once(server,'listening')
  const addr=server.address();if(!addr||typeof addr==='string') throw Error('server')
  try {await callback(`http://127.0.0.1:${addr.port}`,()=>hits)}
  finally {await new Promise<void>(resolve=>{server.close(()=>resolve());server.closeAllConnections()})}
}
const journey=(url:string):Journey=>({version:'0.1',id:'checkout',start:{kind:'owned-app',url:url+'/cart'},timeoutMs:6000,
  checkpoints:{checkout:{role:'button',name:'Checkout'},confirm:{role:'button',name:'Confirm'},result:{role:'status'}},
  steps:[
    {id:'tab',kind:'press',key:'Tab',expectFocus:'checkout',timeoutMs:600},
    {id:'route',kind:'press',key:'Enter',expectFocus:'@document',expectPath:'/checkout',timeoutMs:900},
    {id:'continue',kind:'press',key:'Tab',expectFocus:'confirm',timeoutMs:600},
  ],outcome:{checkpoint:'result',text:'Checkout opened',timeoutMs:600}})
const options=(url:string)=>({rootDir:process.cwd(),tokens:{},allowedOrigins:[url]})
const replace=`document.body.innerHTML=${JSON.stringify(end)}`
const transition=`history.pushState({},'', '/checkout');${replace}`
test('TK-11 explicit SPA route and document focus pass, following steps use new path',async({context})=>{
  await withApp(transition,async(url,hits)=>{
    const r=await runJourney(context,journey(url),options(url))
    expect(r.observation.steps.map(s=>s.result)).toEqual(['passed','passed','passed'])
    expect(r.observation.outcome).toBe('seen')
    expect(hits()).toBe(0)
    expect(JSON.stringify(r)).not.toContain('/checkout')
  })
})
test('TK-11 delayed route cannot pass even if body focus already reset until path reached',async({context})=>{
  await withApp(`${replace};setTimeout(()=>history.pushState({},'', '/checkout'),180)`,async(url)=>{
    const r=await runJourney(context,journey(url),options(url))
    expect(r.observation.steps.map(s=>s.result)).toEqual(['passed','passed','passed'])
    expect(r.observation.steps[1].elapsedMs).toBeGreaterThanOrEqual(160)
    expect(r.observation.outcome).toBe('seen')
  })
})
test('TK-11 same-path document reset must be explicit, otherwise real focus loss is review',async({context})=>{
  await withApp(replace,async(url)=>{
    const d=journey(url);const step=d.steps[1];if(step.kind!=='press')throw Error('fixture');delete step.expectPath
    const good=await runJourney(context,d,options(url));expect(good.observation.outcome).toBe('seen')
    step.expectFocus='checkout'
    const bad=await runJourney(context,d,options(url));expect(classify(bad.observation,bad.declared)).toMatchObject({status:'review',reason:'focus_mismatch',observed:'no_focus'})
  })
})
test('TK-11 missing route stays inconclusive; undeclared or extra path transitions stop',async({context})=>{
  await withApp(replace,async(url)=>{
    const r=await runJourney(context,journey(url),options(url))
    expect(r.observation.steps[1].result).toBe('timeout');expect(r.observation.outcome).toBe('not_reached')
  })
  for(const script of [`history.pushState({},'', '/other');${replace}`,`history.pushState({},'', '/checkout');history.pushState({},'', '/other');${replace}`,`history.pushState({},'', '/checkout?unexpected=1');${replace}`,`history.pushState({},'', '/checkout');history.back();${replace}`]){
    await withApp(script,async(url)=>{
      const r=await runJourney(context,journey(url),options(url))
      expect(r.observation.steps.some(s=>s.result==='navigated')).toBe(true);expect(r.observation.outcome).toBe('not_reached')
    })
  }
  await withApp(transition,async(url)=>{
    const d=journey(url);const step=d.steps[1];if(step.kind!=='press')throw Error('fixture');delete step.expectPath
    const r=await runJourney(context,d,options(url));expect(r.observation.steps[1].result).toBe('navigated')
  })
})
test('TK-11 full navigation to declared path is blocked, not accepted as SPA',async({context})=>{
  await withApp("location.assign('/checkout')",async(url,hits)=>{
    const r=await runJourney(context,journey(url),options(url))
    expect(r.observation.steps[1].result).toBe('navigated');expect(r.observation.outcome).toBe('not_reached');expect(hits()).toBe(0)
  })
})
test('TK-11 focus on an element is not document focus; explicit named route focus also works',async({context})=>{
  await withApp(`${transition};document.querySelector('button').focus()`,async(url)=>{
    const d=journey(url)
    const r=await runJourney(context,d,options(url))
    expect(r.observation.steps[1]).toMatchObject({result:'focus_mismatch',observed:'confirm'})
    d.steps[1].expectFocus='confirm';d.steps.pop()
    expect((await runJourney(context,d,options(url))).observation.outcome).toBe('seen')
  })
})

test('TK-11 a lost document focus indicator is never a passing document checkpoint',async({context})=>{
  // Model the browser losing window focus with a deterministic fixture input.
  await withApp(`${transition};document.hasFocus=()=>false`,async(url)=>{
    const r=await runJourney(context,journey(url),options(url))
    expect(r.observation.steps[1].result).toBe('timeout')
    expect(r.observation.outcome).toBe('not_reached')
  })
})
test('TK-11 same pathname at a different allowed origin is not a permitted transition',async({context})=>{
  let hits=0
  const other=createServer((_req,res)=>{hits++;res.end(end)})
  other.listen(0,'127.0.0.1');await once(other,'listening')
  const address=other.address();if(!address||typeof address==='string') throw Error('server')
  const external=`http://127.0.0.1:${address.port}`
  try {
    await withApp(`location.assign(${JSON.stringify(external+'/checkout')})`,async(url)=>{
      const r=await runJourney(context,journey(url),{...options(url),allowedOrigins:[url,external]})
      expect(r.observation.steps[1].result).toBe('navigated')
      expect(r.observation.outcome).toBe('not_reached')
      expect(hits).toBe(0)
    })
  }finally{await new Promise<void>(resolve=>{other.close(()=>resolve());other.closeAllConnections()})}
})
