import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const source = readFileSync(new URL('../frame-rate.js', import.meta.url), 'utf8')
const { normalizeFrameRate, createFramePacer } = runInNewContext(
  source + '\n;({ normalizeFrameRate, createFramePacer })', {}, { filename: 'frame-rate.js' }
)
const rates = [30, 60, 120, 'screen']

test('keeps supported rates and defaults to 60', () => {
  for (const rate of rates) assert.equal(normalizeFrameRate(rate), rate)
  for (const bad of [undefined, null, 0, -1, 75, Infinity, NaN, 'invalid']) {
    assert.equal(normalizeFrameRate(bad), 60)
  }
})

// Sample a half-open interval. Add jitter to timestamps, not to their period,
// so every run has the same refresh rate and the same sequence of callbacks.
function checkRate(pacer, hz, expected, { start = 0, jitter = 0, cap } = {}) {
  const seconds = 10
  let draws = 0
  for (let i = 0; i < hz * seconds; i++) {
    const ms = start + i * 1000 / hz + jitter * Math.sin(i * 1.7)
    if (pacer.due(ms, cap)) draws++
  }
  assert.ok(Math.abs(draws - expected * seconds) <= 2,
    `${hz} Hz, jitter ${jitter} ms: expected ${expected} fps, got ${draws / seconds}`)
}

for (const hz of [10, 30, 60, 75, 90, 120, 144, 165, 240]) {
  test(`average delivery at ${hz} Hz, including jitter and the 20 fps mini cap`, () => {
    for (const rate of rates) {
      const expected = rate === 'screen' ? hz : Math.min(rate, hz)
      for (const jitter of [0, 0.25]) checkRate(createFramePacer(rate), hz, expected, { jitter })
      checkRate(createFramePacer(rate), hz, Math.min(20, hz), { cap: 20, jitter: 0.25 })
    }
  })
}

test('removing the mini cap restores the default target', () => {
  const pacer = createFramePacer()
  checkRate(pacer, 120, 20, { cap: 20 })
  checkRate(pacer, 120, 60, { start: 10000 })
})

test('zero is a valid first timestamp and changing rate or resetting draws immediately', () => {
  const pacer = createFramePacer(30)
  assert.equal(pacer.due(0), true)
  assert.equal(pacer.due(4), false)
  pacer.set(60)
  assert.equal(pacer.due(8), true)
  assert.equal(pacer.due(12), false)
  pacer.reset()
  assert.equal(pacer.due(16), true)
  checkRate(pacer, 144, 60, { start: 23 })
  pacer.set('screen')
  checkRate(pacer, 144, 144, { start: 10023 })
  pacer.set(30)
  checkRate(pacer, 144, 30, { start: 20023 })
})

test('resuming after a long gap draws once without a catch-up burst', () => {
  const pacer = createFramePacer(30)
  checkRate(pacer, 240, 30)
  const resume = 70019
  assert.equal(pacer.due(resume), true)
  for (let i = 1; i <= 3; i++) assert.equal(pacer.due(resume + i * 1000 / 240), false)
  checkRate(pacer, 240, 30, { start: resume + 4 * 1000 / 240 })
})

test('distinguishes actual draws from host callbacks and resets samples on change', () => {
  const clock = createFramePacer(60)
  for (let i = 0; i <= 144; ++i) {
    const stamp = i * 1000 / 144
    if (clock.due(stamp)) clock.sample(stamp, true)
  }
  assert.equal(clock.stats.windowFps, 144)
  assert.equal(clock.stats.fps, 60)
  assert.equal(clock.stats.walk, 60)
  assert.equal(clock.stats.history.length, 1)
  clock.set(30)
  assert.equal(clock.stats.fps + clock.stats.windowFps + clock.stats.walk, 0)
  assert.equal(clock.stats.history.length, 0)
})

test('Android: a delayed callback does not move the next vsync deadline', () => {
  const clock = createFramePacer(60)
  let draws = 0
  for (let i=0;i<600;i++) {
    if (i%10===4) continue
    if (clock.due(i*1000/60+(i%10===5?4:0))) draws++
  }
  assert.equal(draws,540)
})

test('rolling average counts drawn frames only, clears on pause or rate change', () => {
  const clock = createFramePacer(60)
  for(let i=0;i<=1000;i++) {
    if(clock.due(10*i))clock.sample(10*i)
  }
  assert.equal(clock.stats.average,60)
  clock.set(30)
  assert.equal(clock.stats.average,0)
  for(let i=0;i<=1000;i++) {
    if(clock.due(10*i))clock.sample(10*i)
  }
  assert.equal(clock.stats.average,30)
  clock.due(13500)
  assert.equal(clock.stats.average,0)
})
