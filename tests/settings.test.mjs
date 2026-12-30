import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const source = readFileSync(new URL('../widget.js', import.meta.url), 'utf8')
const helpers = source.slice(source.indexOf('function actionSet('), source.indexOf('function startFish('))
const { actionSet, quickList, assignQuick, sideButtons, fitChat } = runInNewContext(
  helpers + '\n;({actionSet, quickList, assignQuick, sideButtons, fitChat})', {}, {filename:'widget.js'})

test('side buttons recover missing keys, deduplicate and keep settings visible', () => {
  const original=['wallet','magic','collapse','more']
  for(const saved of [null,{},[],{order:'wallet',hidden:42}]){
    assert.deepEqual([...sideButtons(saved).order],original)
    assert.deepEqual([...sideButtons(saved).hidden],[])
  }
  const saved={order:['collapse','missing','collapse','more'],hidden:['missing','magic','more','magic','collapse']}
  assert.deepEqual([...sideButtons(saved).order],['collapse','more','wallet','magic'])
  assert.deepEqual([...sideButtons(saved).hidden],['magic','collapse'])
  assert.deepEqual([...sideButtons({hidden:original}).hidden],original.slice(0,3))
})

for (const [view,count] of [['2d',9], ['3d',15], ['static',8]]) {
  test(view+' shortcuts can assign every supported action to every slot without duplicates', () => {
    const actions = actionSet(view)
    assert.equal(new Set(actions).size, count)
    const original = [...quickList(view)]
    const saved = {[view]:[...original]}
    for (const act of actions) {
      for (let i = 0; i < 6; i++) {
        const draft = quickList(view,saved)
        assignQuick(draft,i,act)
        assert.equal(draft[i], act)
        assert.equal(new Set(draft).size, 6)
        if (original.includes(act)) assert.equal(draft[original.indexOf(act)],original[i])
        assert.deepEqual(saved[view], original)
        assert.deepEqual([...quickList(view,{[view]:draft})], [...draft])
      }
    }
  })
}

test('modes have separate defaults and stale or malformed settings recover', () => {
  const saved = {'3d':['cry','cry','missing',null,'glasses'],'2d':['walk','poke'],static:{}}
  assert.deepEqual([...quickList('3d',saved)], ['cry','glasses','pat','happy','tilt','dance'])
  assert.deepEqual([...quickList('2d',saved)], ['poke','pat','happy','tilt','dance','stretch'])
  assert.deepEqual([...quickList('static',saved)], [...quickList('static',null)])
  assert.deepEqual([...quickList('3d')].slice(-2),['sit','walk'])
})

test('speech moves beside the pet in landscape before reducing the chosen scale', () => {
  const wide = fitChat(1.6,290,90,18,80,0,620,224)
  assert.equal(wide.side,true)
  assert.equal(wide.scale,1.6)
  const portrait = fitChat(1.2,190,100,20,0,200,260,620)
  assert.equal(portrait.below,true)
  assert.equal(portrait.scale,1.2)
  const top = fitChat(1.2,190,100,20,144,200,360,620)
  assert.equal(top.side || top.below,false)
})

test('speech stays within the best available gap including the connecting dot', () => {
  for(const desired of [0,.01,.55,.82,1,1.6]) {
    for(const above of [0,59,210,510]) for(const below of [0,55,250]) for(const side of [40,99,560]) {
      const result=fitChat(desired,285,125,24,above,below,side,165)
      const capacity=result.side ? Math.min(side/309,165/125) : (result.below?below:above)/149
      assert.ok(result.scale<=capacity && result.scale<=desired)
      assert.equal(result.scale, Math.min(desired,Math.max(above/149,below/149,Math.min(side/309,165/125))))
    }
  }
})
