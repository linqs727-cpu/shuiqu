// ============================================================
// WaterSimulator —— 多水源 BFS 水流模拟（纯函数，无副作用）
// 规则（最新版 §4.3/§5）：
// - 主水池位于网格外，支持 N/E/S/W 四向入口，出口端口匹配才进水；
// - 泉眼为棋盘内独立水源，四向供水且本格计入已灌溉，受保护不可铺；
// - void/tree/house/rock/high 不可穿越，dry 可铺可灌；
// - 开放端口仅停止该方向传播；环路 visited 去重；无漏水点；
// - 奖励池不参与 BFS：bonusRow 最右格已通水且带 E 端口即连通。
// ============================================================
const { DIRS, TERRAINS } = require('../config')

function key(r, c) { return r + ',' + c }
function pos(k) { const a = String(k).split(','); return [Number(a[0]), Number(a[1])] }

function dims(level) {
  const rows = level.rows != null ? level.rows : level.n
  const cols = level.cols != null ? level.cols : level.n
  return { rows, cols }
}

function inside(level, r, c) {
  const { rows, cols } = dims(level)
  return r >= 0 && c >= 0 && r < rows && c < cols
}

function sourceEntries(level) {
  if (Array.isArray(level.sources) && level.sources.length) {
    return level.sources.map(s => ({
      side: s.side,
      row: s.row != null ? s.row : s.entryRow,
      col: s.col != null ? s.col : s.entryCol,
    }))
  }
  if (level.source && level.source.side) {
    return [{
      side: level.source.side,
      row: level.source.row != null ? level.source.row : level.sourceRow,
      col: level.source.col != null ? level.source.col : 0,
    }]
  }
  if (level.sourceEntry) {
    return [{
      side: level.sourceEntry.side || 'W',
      row: level.sourceEntry.entryRow,
      col: level.sourceEntry.entryCol != null ? level.sourceEntry.entryCol : 0,
    }]
  }
  return [{ side: 'W', row: level.sourceRow || 0, col: 0 }]
}

function sourceBit(side) {
  const d = DIRS.find(x => x.name === side)
  return d ? d.bit : 0
}

// 可铺设：普通农田（terrain 无键）与干裂田
function isPlaceableTerrain(t) {
  return !t || t === 'farmland' || t === 'dry'
}

// 计入灌溉分母并可被统计为已灌溉：普通农田、干裂田、泉眼
function isIrrigableTerrain(t) {
  return !t || t === 'farmland' || t === 'dry' || t === 'spring'
}

// 水流不可进入的阻挡地形（泉眼通过独立 seed 供水，不作为管道邻格进入）
function isBlockedForFlow(t) {
  return !!t && t !== 'dry'
}

// 当前可灌溉格数（分母）：总格数 - 阻挡格（不含泉眼）
function landCount(level, terrain) {
  const { rows, cols } = dims(level)
  let total = rows * cols
  for (const k of Object.keys(terrain || {})) {
    const t = terrain[k]
    if (t && t !== 'dry' && t !== 'spring' && t !== 'farmland') total--
  }
  return Math.max(0, total)
}

/**
 * @param {object} state { level, pipes: { 'r,c': { mask, source } }, terrain: { 'r,c': type } }
 * @returns {{ visited: Set<string>, depth: Object<string, number>, irrigated: number,
 *             total: number, rate: number, bonusConnected: boolean, bonusTarget: string|null }}
 */
function simulateWater(state) {
  const level = state.level
  const pipes = state.pipes || {}
  const terrain = state.terrain || {}
  const { rows, cols } = dims(level)

  const visited = new Set()
  const depth = {}
  const queue = []
  const seed = (k, d) => {
    if (visited.has(k)) return
    visited.add(k)
    depth[k] = d
    queue.push(k)
  }

  // 1) 外部主水池：入口格存在匹配朝向端口才进水
  for (const src of sourceEntries(level)) {
    if (!inside(level, src.row, src.col)) continue
    const k = key(src.row, src.col)
    if (terrain[k] === 'void') continue
    const p = pipes[k]
    if (p && (p.mask & sourceBit(src.side))) seed(k, 0)
  }

  // 2) 泉眼：独立水源，四向供水，本格也进入 visited
  for (const k of Object.keys(terrain)) {
    if (terrain[k] === 'spring') {
      const [r, c] = pos(k)
      if (inside(level, r, c)) seed(k, 0)
    }
  }

  // 3) BFS 洪泛：相邻组件接口互相匹配才连通
  for (let i = 0; i < queue.length; i++) {
    const k = queue[i]
    const [r, c] = pos(k)
    const p = pipes[k]
    const ports = terrain[k] === 'spring' ? 15 : (p ? p.mask : 0)
    for (const d of DIRS) {
      if (!(ports & d.bit)) continue
      const nr = r + d.dr, nc = c + d.dc
      if (nr < 0 || nc < 0 || nr >= rows || nc >= cols) continue
      const nk = key(nr, nc)
      if (isBlockedForFlow(terrain[nk])) continue
      const np = pipes[nk]
      if (!np || !(np.mask & d.opp)) continue
      if (visited.has(nk)) continue
      seed(nk, depth[k] + 1)
    }
  }

  let irrigated = 0
  for (const k of visited) {
    if (isIrrigableTerrain(terrain[k])) irrigated++
  }
  const total = landCount(level, terrain)
  const rate = total === 0 ? 0 : irrigated / total
  const bonusTarget = level.bonusRow != null ? key(level.bonusRow, cols - 1) : null
  const bonusConnected = !!(bonusTarget && visited.has(bonusTarget) &&
    pipes[bonusTarget] && (pipes[bonusTarget].mask & 2))

  return { visited, depth, irrigated, total, rate, bonusConnected, bonusTarget }
}

module.exports = {
  simulateWater, key, pos, inside, dims, sourceEntries, sourceBit,
  isPlaceableTerrain, isIrrigableTerrain, isBlockedForFlow, landCount, TERRAINS,
}
