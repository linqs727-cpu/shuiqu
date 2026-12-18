// ============================================================
// TimerManager —— 倒计时（真实经过时间，不依赖帧率）
// ============================================================

class TimerManager {
  constructor(seconds) {
    this.baseSeconds = seconds
    this.remaining = seconds
    this.running = false
    this._lastTs = 0
  }

  start() {
    this.running = true
    this._lastTs = Date.now()
  }

  pause() {
    this.running = false
  }

  /** 每帧调用，返回剩余秒数；归零返回 0 且自动 stop */
  tick() {
    if (!this.running) return this.remaining
    const now = Date.now()
    const delta = (now - this._lastTs) / 1000
    this._lastTs = now
    this.remaining -= delta
    if (this.remaining <= 0) {
      this.remaining = 0
      this.running = false
    }
    return this.remaining
  }

  addSeconds(n) { this.remaining += n }

  get elapsed() { return this.baseSeconds - this.remaining }
}

module.exports = TimerManager
