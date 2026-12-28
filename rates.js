// https://api-docs.deepseek.com/zh-cn/quick_start/pricing/
// 国务院办公厅 2026、2027 年节假日通知，周末调班仍属谷价。
const holidays = [
  [20260101,20260103],[20260215,20260223],[20260404,20260406],[20260501,20260505],
  [20260619,20260621],[20260925,20260927],[20261001,20261007],
  [20270101,20270103],[20270205,20270213],[20270403,20270405],[20270501,20270505],
  [20270609,20270609],[20270915,20270915],[20271001,20271007]
]
// CNY per million tokens. Columns: cached input, uncached input, output.
const tariffs = [
  ['Flash', ['0.02','1','4'], ['0.04','2','8']],
  ['Pro', ['0.15','4.5','13.5'], ['0.30','9','27']]
]
function timeBand(now=Date.now()) {
  const hour=3600000, day=24*hour, shifted=now+8*hour
  const midnight = Math.floor(shifted/day)*day
  for (let i=0;i<16;i++) {
    const d=new Date(midnight+i*day), stamp=Number(d.toISOString().slice(0,10).replaceAll('-',''))
    if (d.getUTCDay()%6===0 || holidays.some(([a,b])=>stamp>=a && stamp<=b)) continue
    for (const [from,to] of [[9,12],[14,18]]) {
      const begin=d.getTime()+(from-8)*hour, end=d.getTime()+(to-8)*hour
      if (end<=now) continue
      const peak=now>=begin
      const next=peak?end:begin
      return {peak,next,known:next< Date.UTC(2027,11,31,16)}
    }
  }
}
