// Main pet and inline portraits use the same clock. Motion preferences
// control gestures and effects, never the rendering cadence.
function normalizeFrameRate(value) {
  return value === 'screen' || value === 30 || value === 120 ? value : 60
}

function createFramePacer(value) {
  let target = normalizeFrameRate(value)
  let next, last, start, callbacks, frames, walkStart, steps
  const recent = []
  const stats = { backend: '', fps: 0, windowFps: 0, walk: 0, history: [], average: 0 }
  function reset() {
    next = last = start = walkStart = null
    callbacks = frames = steps = stats.fps = stats.windowFps = 0
    recent.length = stats.average = 0
  }
  function set(value) {
    target = normalizeFrameRate(value)
    stats.walk = stats.history.length = 0
    reset()
  }
  function due(ms, cap = Infinity) {
    if (last !== null && (ms < last || ms - last > 1000)) reset()
    last = ms
    callbacks++
    const hz = target === 'screen' ? cap : Math.min(target, cap)
    if (hz === Infinity) return true
    const interval = 1000 / hz
    // Keep fractional time on 75/90/144 Hz displays. Start fresh after
    // a stall instead of replaying missed frames. Allow for rAF rounding.
    // Android WebView can deliver a late frame followed by an on-time
    // callback. Skip expired deadlines without shifting the entire clock.
    const slack = Math.min(2, interval * .12)
    if (next === null) next = ms
    if (ms < next - slack) return false
    next += Math.max(1, Math.floor((ms - next + slack) / interval) + 1) * interval
    return true
  }
  // Count only actual canvas draws. rAF is the host's available cadence,
  // which may be lower than the physical display's refresh rate.
  function sample(ms, walking = false) {
    if (start === null) {
      start = ms
      callbacks = frames = 0
    } else {
      frames++
      const elapsed = ms - start
      if (elapsed >= 1000) {
        stats.fps = Math.round(1000 * frames / elapsed)
        stats.windowFps = Math.round(1000 * callbacks / elapsed)
        recent.push([frames,elapsed])
        if (recent.length > 10) recent.shift()
        if (recent.length === 10) {
          const count = recent.reduce((sum,v)=>sum+v[0],0)
          const span = recent.reduce((sum,v)=>sum+v[1],0)
          stats.average = Math.round(count * 10000 / span) / 10
        }
        start = ms
        callbacks = frames = 0
      }
    }
    if (!walking) { walkStart = null; return }
    if (walkStart === null) { walkStart = ms; steps = 0; return }
    steps++
    if (ms - walkStart >= 1000) {
      stats.walk = Math.round(1000 * steps / (ms - walkStart))
      stats.history.push(stats.walk)
      if (stats.history.length > 12) stats.history.shift()
      walkStart = ms
      steps = 0
    }
  }
  reset()
  return { due, sample, reset, set, stats }
}
