// ============================================================
// WaterSimulator —— BFS 水流模拟（纯函数，无副作用）
// ============================================================
const { DIRS, PIPES, TERRAINS } = require('./config')

/**
 * 模拟水流动。
 * @param {BoardManager} board
 * @param {object} sourceEntry  { side, entryRow, entryCol, requiredPort }
 * @returns {{ visited:Set, depth:Map, irrigated:number, totalIrrigable:number, rate:number }}
 */
function simulateWater(board, sourceEntry) {
  const visited = new Set()
  const depth = new Map()
  const queue = []

  // 水源入口格必须存在管件且具备 requiredPort
  const { entryRow, entryCol, requiredPort } = sourceEntry
  const startPipe = board.getPipe(entryRow, entryCol)
  if (!startPipe) return makeResult(visited, depth, board)

  const startMask = PIPES[startPipe.pipeId].mask
  const portBit = portToBit(requiredPort)
  if (!(startMask & portBit)) return makeResult(visited, depth, board)

  // 入口格连通
  const startKey = key(entryRow, entryCol)
  visited.add(startKey)
  depth.set(startKey, 0)
  queue.push([entryRow, entryCol])

  // BFS
  for (let i = 0; i < queue.length; i++) {
    const [r, c] = queue[i]
    const p = board.getPipe(r, c)
    if (!p) continue
    const mask = PIPES[p.pipeId].mask

    for (const dir of DIRS) {
      if (!(mask & dir.bit)) continue                    // 本格没这个口
      const nr = r + dir.dr, nc = c + dir.dc
      if (!board.isInBounds(nr, nc)) continue
      const neighbor = board.getPipe(nr, nc)
      if (!neighbor) continue
      const nMask = PIPES[neighbor.pipeId].mask
      if (!(nMask & dir.opp)) continue                   // 邻居对向口不存在

      const nk = key(nr, nc)
      if (visited.has(nk)) continue
      visited.add(nk)
      depth.set(nk, (depth.get(key(r, c)) || 0) + 1)
      queue.push([nr, nc])
    }
  }

  return makeResult(visited, depth, board)
}

function makeResult(visited, depth, board) {
  const total = board.countIrrigable()
  let irrigated = 0
  for (const k of visited) {
    const [r, c] = k.split(',').map(Number)
    const t = board.getTerrain(r, c)
    if (t && TERRAINS[t].counts) irrigated++
  }
  const rate = total === 0 ? 0 : irrigated / total
  return { visited, depth, irrigated, total, rate }
}

function portToBit(port) {
  switch (port) {
    case 'N': return 1
    case 'E': return 2
    case 'S': return 4
    case 'W': return 8
    default:  return 0
  }
}

function key(r, c) { return r + ',' + c }

module.exports = { simulateWater }
