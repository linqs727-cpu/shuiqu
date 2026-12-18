// ============================================================
// HandManager —— 手牌队列（当前 + 后三件预览）
// ============================================================

class HandManager {
  constructor(queue, freeDiscards = 2) {
    this.queue = [...queue]
    this.freeDiscards = freeDiscards
    this.discardUsed = 0
  }

  get current()   { return this.queue[0] || null }
  get preview()   { return this.queue.slice(1, 4) }  // 后三件
  get canDiscard() { return this.discardUsed < this.freeDiscards }

  /** 成功放置后消耗当前材料 */
  consume() {
    this.queue.shift()
  }

  /** 撤销时把材料放回队首 */
  unshift(pipeId) {
    this.queue.unshift(pipeId)
  }

  /** 弃件：丢弃当前材料（返回是否成功消耗次数） */
  discard() {
    if (!this.canDiscard || this.queue.length === 0) return false
    this.queue.shift()
    this.discardUsed++
    return true
  }
}

module.exports = HandManager
