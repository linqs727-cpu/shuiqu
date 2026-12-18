import { cellKey, getTerrainCell, isInside, sameCell } from './board'
import { OPPOSITE_PORT, PIPE_CONFIG, PORT_OFFSET } from './pipes'
import { LeakPoint, LevelData, PlacedPipe, WaterResult } from './types'

export function simulateWater(level: LevelData, pipes: Record<string, PlacedPipe>): WaterResult {
  const visited = new Set<string>()
  const irrigated = new Set<string>()
  const leaks: LeakPoint[] = []
  const leakKeys = new Set<string>()
  const flowOrder: string[] = []
  const queue: string[] = []
  let reservoirConnected = false
  let startConnected = false

  const addLeak = (row: number, col: number, port: LeakPoint['port']) => {
    const key = `${cellKey(row, col)}#${port}`
    if (!leakKeys.has(key)) {
      leakKeys.add(key)
      leaks.push({ row, col, port })
    }
  }

  const enqueue = (key: string) => {
    if (!visited.has(key) && !queue.includes(key)) queue.push(key)
  }

  // 从水池出水口方向启动——关键变化：spring 可以在棋盘外
  level.spring.outPorts.forEach(port => {
    const offset = PORT_OFFSET[port]
    const row = level.spring.row + offset.row
    const col = level.spring.col + offset.col

    if (!isInside(level, row, col)) {
      // 出水口指向棋盘外（不可能）
      addLeak(level.spring.row, level.spring.col, port)
      return
    }

    const neighbor = pipes[cellKey(row, col)]
    if (neighbor && PIPE_CONFIG[neighbor.pipeId].ports.includes(OPPOSITE_PORT[port])) {
      // 起点连通！
      startConnected = true
      enqueue(cellKey(row, col))
    } else {
      addLeak(level.spring.row, level.spring.col, port)
    }
  })

  // BFS 遍历：水流沿管道方向扩展，覆盖能到达的所有田地
  while (queue.length > 0) {
    const key = queue.shift()!
    if (visited.has(key)) continue

    const pipe = pipes[key]
    if (!pipe) continue
    visited.add(key)
    flowOrder.push(key)

    const terrain = getTerrainCell(level, pipe.row, pipe.col)
    if (terrain.irrigable) irrigated.add(key)

    PIPE_CONFIG[pipe.pipeId].ports.forEach(port => {
      const offset = PORT_OFFSET[port]
      const row = pipe.row + offset.row
      const col = pipe.col + offset.col

      // 边界外（非 spring 方向）：算作漏水
      if (!isInside(level, row, col)) {
        addLeak(pipe.row, pipe.col, port)
        return
      }

      // 碰到 spring（如果 spring 仍在棋盘内的场景，兼容旧逻辑）
      if (sameCell(level.spring, { row, col })) {
        if (!level.spring.outPorts.includes(OPPOSITE_PORT[port])) {
          addLeak(pipe.row, pipe.col, port)
        }
        return
      }

      const neighborTerrain = getTerrainCell(level, row, col)
      if (neighborTerrain.type === 'reservoir') {
        reservoirConnected = true
        return
      }

      const neighbor = pipes[cellKey(row, col)]
      if (neighbor && PIPE_CONFIG[neighbor.pipeId].ports.includes(OPPOSITE_PORT[port])) {
        enqueue(cellKey(row, col))
      } else {
        addLeak(pipe.row, pipe.col, port)
      }
    })
  }

  return {
    visitedPipes: Array.from(visited),
    irrigatedCells: Array.from(irrigated),
    leaks,
    reservoirConnected,
    flowOrder,
    startConnected
  }
}
