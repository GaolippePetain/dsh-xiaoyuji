function createReminders(storage) {
  const interval = 30 * 60 * 1000
  const local = new Map()
  let current = null
  const time = t => Number.isSafeInteger(t) && t >= 0
  const normal = () => ({low:false, show:false, level:0})

  // 每次先读共享状态，让已打开的其他页面也能看到提醒和稍后操作。
  function read(key) {
    if (storage) {
      let raw
      try { raw = storage.getItem(key) } catch { storage = null }
      if (raw) {
        try {
          const slot = JSON.parse(raw)
          if (time(slot.at) && time(slot.until) && Number.isInteger(slot.level) &&
              slot.level >= 0 && slot.level <= 3) return slot
        } catch { /* 损坏的记录由下次有效更新覆盖 */ }
      }
    }
    return (!storage && local.get(key)) || {at:-1, until:0, level:0}
  }

  function save(key, at, until, level) {
    const slot = {at, until, level}
    local.set(key, slot)
    if (storage) {
      try { storage.setItem(key, JSON.stringify(slot)) } catch { storage = null }
    }
  }

  function update(data, cfg, now = Date.now(), canShow = true) {
    current = null
    const threshold = cfg?.threshold === undefined ? 5 : cfg.threshold
    if (data?.ok !== true || data.currency !== 'CNY' || !Number.isFinite(data.total) ||
        !Number.isFinite(threshold) || threshold < 0 || !time(data.at) || !time(now) ||
        data.at > now || now - data.at > 120000 || typeof data.walletId !== 'string' ||
        !/^[0-9a-f]{20}$/.test(data.walletId)) return normal()

    const key = 'xiaoyu.reminder.v1.' + data.walletId
    const slot = read(key)
    // 恢复后保留采样时间，防止另一页的旧响应把已恢复的余额判成低额。
    if (data.at < slot.at) return normal()
    if (data.total > threshold) {
      if (slot.at !== data.at || slot.level) save(key, data.at, 0, 0)
      return normal()
    }
    if (cfg?.alertOn !== true) return normal()
    const level = data.total <= 0 ? 3 : data.total <= 1 ? 2 : 1
    // level 记录真正显示过的级别，隐藏时不占用提醒机会。
    const show = Boolean(canShow) && (level > slot.level || now >= slot.until)
    if (show) save(key, data.at, now + interval, level)
    else if (slot.at !== data.at) save(key, data.at, slot.until, slot.level)
    current = {key, level}
    return {low:true, show, level}
  }

  function snooze(now = Date.now()) {
    if (!current || !time(now)) return
    const slot = read(current.key)
    if (!slot.level || slot.level > current.level || now < slot.at) return
    save(current.key, slot.at, Math.max(slot.until, now + interval), current.level)
  }

  return {update, snooze}
}
