import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

const source=readFileSync(new URL('../rates.js',import.meta.url),'utf8')
const {createPriceWatch,timeBand}=runInNewContext(source+'\n;({createPriceWatch,timeBand})')
const at=(hour,day='2026-12-28')=>Date.parse(day+'T'+hour+':00:00+08:00')

test('alerts on each Beijing tariff transition once, including a delayed tick',()=>{
  const poll=createPriceWatch()
  for (const [hour,peak,jitter] of [['09',true,0],['12',false,275],['14',true,1300],['18',false,0]]) {
    const edge=at(hour)
    assert.equal(poll(edge-500,true),null)
    const result=poll(edge+jitter,true)
    assert.equal(result.peak,peak)
    assert.deepEqual(result,timeBand(edge))
    assert.equal(poll(edge+jitter,true),null)
    assert.equal(poll(edge+jitter+1000,true),null)
  }
})

test('initial, disabled, re-enabled and invalid samples never trigger an alert',()=>{
  const poll=createPriceWatch(), edge=at('09')
  assert.equal(poll(edge-3000,true),null)
  assert.equal(poll(edge-1000,false),null)
  assert.equal(poll(edge,true),null)
  assert.equal(poll(edge+1000,false),null)
  assert.equal(poll(at('12')-1000,true),null)
  assert.equal(poll(NaN,true),null)
  assert.equal(poll(at('12'),true),null)
  assert.equal(createPriceWatch()(edge,true),null)
})

test('rewinding the clock cannot replay an alert, but the next one still works',()=>{
  const poll=createPriceWatch(), edge=at('09')
  assert.equal(poll(edge-1000,true),null)
  assert.equal(poll(edge,true).peak,true)
  assert.equal(poll(edge-2000,true),null)
  assert.equal(poll(edge+500,true),null)
  assert.equal(poll(at('12')-1000,true),null)
  assert.equal(poll(at('12'),true).peak,false)
})

test('sleep or a multi-boundary jump re-arms the clock without a stale alert',()=>{
  const poll=createPriceWatch()
  assert.equal(poll(at('09')-1000,true),null)
  assert.equal(poll(at('09')+60000,true),null)
  assert.equal(poll(at('18')+1000,true),null)
  const next=at('09','2026-12-29')
  assert.equal(poll(next-1000,true),null)
  assert.equal(poll(next,true).peak,true)
})

test('weekends, statutory holidays and the estimated calendar use the same clock as the wallet',()=>{
  const poll=createPriceWatch()
  for (const day of ['2026-12-26','2027-01-01','2027-02-09']) {
    assert.equal(poll(at('09',day)-1000,true),null)
    assert.equal(poll(at('09',day),true),null)
  }
  const edge=at('09','2028-01-04')
  assert.equal(poll(edge-1000,true),null)
  assert.equal(poll(edge,true).known,false)
})
