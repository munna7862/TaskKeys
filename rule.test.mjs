import test from 'node:test'
import assert from 'node:assert/strict'
import {classify} from './rule.mjs'
const steps = ['open','correct','submit']
test('confirmation with all checkpoints',()=>assert.equal(classify(steps,steps,{confirmed:true}).status,'completed'))
test('first repeated mismatch',()=>assert.deepEqual(classify(steps,['open','backdrop','submit'],{reproduced:true}),{status:'blocker',step:2}))
test('a missing final state needs review',()=>assert.equal(classify(steps,steps).status,'review'))
test('timeout is inconclusive',()=>assert.equal(classify(steps,[],{timeout:true}).status,'inconclusive'))
test('do not echo observed text',()=>assert.ok(!JSON.stringify(classify(steps,['secret-value'])).includes('secret-value')))
test('empty run cannot pass',()=>assert.equal(classify([],[],{confirmed:true}).status,'inconclusive'))
