// ============================================================
// BoardManager —— 棋盘、地形、管件管理
// ============================================================
const { TERRAINS, PIPES } = require('./config')

class BoardManager {
  constructor(level) {
    this.rows = level.rows
    this.cols = level.cols
    this.level = level

    // 二维数组：terrain[r][c] = 地形类型
    this.terrain = []
    for (let r = 0; r < this.rows; r++) {
      const row = []
      for (let c = 0; c < this.cols; c++) row.push(level.defaultTerrain)
      this.terrain.push(row)
    }
    for (const [r, c, t] of level.terrainOverrides) {
      if (this.terrain[r] && this.terrain[r][c] !== undefined) this.terrain[r][c] = t
    }

    // 二维数组：pipes[r][c] = { pipeId, source, instanceId } | null
    this.pipes = []
    for (let r = 0; r < this.rows; r++) {
      const row = []
      for (let c = 0; c < this.cols; c++) row.push(null)
      this.pipes.push(row)
    }

    // 预置组件
    for (const [r, c, pipeId] of (level.preplacedPipes || [])) {
      this.pipes[r][c] = { pipeId, source: 'preplaced', instanceId: `pre_${r}_${c}` }
    }

    this._nextInstanceId = 1000
  }

  getTerrain(r, c) { return this.terrain[r] && this.terrain[r][c] }
  getPipe(r, c)   { return this.pipes[r] && this.pipes[r][c] }

  isInBounds(r, c) { return r >= 0 && r < this.rows && c >= 0 && c < this.cols }

  isPlaceable(r, c) {
    if (!this.isInBounds(r, c)) return false
    const terrain = this.getTerrain(r, c)
    if (!terrain) return false
    if (!TERRAINS[terrain].placeable) return false
    if (this.getPipe(r, c)) return false  // 已有组件
    return true
  }

  countIrrigable() {
    // 最终可灌溉格数（普通田地 + 已清除石块）
    let n = 0
    for (let r = 0; r < this.rows; r++)
      for (let c = 0; c < this.cols; c++) {
        const t = this.getTerrain(r, c)
        if (t && TERRAINS[t].counts) n++
      }
    return n
  }

  place(r, c, pipeId, source = 'hand') {
    if (!this.isPlaceable(r, c)) return null
    const info = {
      pipeId, source,
      instanceId: `${source}_${this._nextInstanceId++}`,
    }
    this.pipes[r][c] = info
    return info
  }

  remove(r, c) {
    const p = this.getPipe(r, c)
    if (p && p.source !== 'preplaced') {
      this.pipes[r][c] = null
      return p
    }
    return null
  }

  /** 清除石块（炸药/阿石技能） */
  clearRock(r, c) {
    if (this.getTerrain(r, c) === 'rock') {
      this.terrain[r][c] = 'farmland'
      return true
    }
    return false
  }

  getPipeMask(r, c) {
    const p = this.getPipe(r, c)
    return p ? PIPES[p.pipeId].mask : 0
  }
}

module.exports = BoardManager
