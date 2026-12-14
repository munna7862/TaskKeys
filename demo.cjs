// Chromium proof on the bundled form only. Requires Playwright, separate from rule.test.mjs.
const {chromium} = require('playwright')
const assert = require('node:assert/strict')
const {pathToFileURL} = require('node:url')
const {join} = require('node:path')
const fixture = pathToFileURL(join(__dirname,'demo.html')).href
async function journey(page, fixed, mouse) {
  await page.goto('about:blank')
  await page.goto(fixture+(fixed?'?fixed':'?broken'))
  const focus = () => page.evaluate(()=>document.activeElement.id)
  const key = k => page.keyboard.press(k)
  if (mouse) {
    await page.getByRole('button',{name:'Submit'}).click()
    await page.getByRole('button',{name:'Correct answer'}).click()
    await page.getByLabel('Which topic would you like to study?').fill('Space')
    await page.getByRole('button',{name:'Submit'}).click()
  } else {
    await key('Tab')
    assert.equal(await focus(),'topic')
    await key('Tab')
    assert.equal(await focus(),'send')
    await key('Enter')
    assert.equal(await page.getByRole('dialog').isVisible(),true)
    if ((await focus())!=='correct') await key('Tab')
    if (!fixed) {
      assert.equal(await focus(),'background_link')
      assert.equal(await page.getByRole('status').isVisible(),false)
      return 'blocked'
    }
    assert.equal(await focus(),'correct')
    await key('Enter')
    assert.equal(await focus(),'topic')
    await page.keyboard.type('Space')
    await key('Tab')
    assert.equal(await focus(),'send')
    await key('Enter')
  }
  assert.equal(await page.getByRole('status').isVisible(),true)
  assert.equal(await focus(),'done')
  return 'completed'
}
async function run(){
  const config = process.env.CHROMIUM_PATH ? {executablePath:process.env.CHROMIUM_PATH} : {}
  const browser = await chromium.launch(config)
  try{
    console.log('Chromium',browser.version())
    const page = await browser.newPage()
    page.setDefaultTimeout(4000)
    for(const fixed of [false,true]){
      for(const mouse of [true,false]){
        const repeats = fixed && !mouse ? 30 : 1
        const expected = fixed || mouse ? 'completed' : 'blocked'
        for(let i=0;i<repeats;i++) assert.equal(await journey(page,fixed,mouse),expected)
        console.log(fixed?'Repaired':'Broken',mouse?'mouse':'keyboard',expected,repeats+' of '+repeats)
      }
    }
  } finally {await browser.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1})
