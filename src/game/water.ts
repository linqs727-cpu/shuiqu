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

  level.spring.outPorts.forEach(port => {
    const offset = PORT_OFFSET[port]
    const row = level.spring.row + offset.row
    const col = level.spring.col + offset.col
    const neighbor = pipes[cellKey(row, col)]
    if (neighbor && PIPE_CONFIG[neighbor.pipeId].ports.includes(OPPOSITE_PORT[port])) {
      enqueue(cellKey(row, col))
    } else {
      addLeak(level.spring.row, level.spring.col, port)
    }
  })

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

      if (!isInside(level, row, col)) {
        addLeak(pipe.row, pipe.col, port)
        return
      }

      const neighborTerrain = getTerrainCell(level, row, col)
      if (neighborTerrain.type === 'reservoir') {
        reservoirConnected = true
        return
      }

      if (sameCell(level.spring, { row, col })) {
        if (!level.spring.outPorts.includes(OPPOSITE_PORT[port])) {
          addLeak(pipe.row, pipe.col, port)
        }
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
    flowOrder
  }
}
