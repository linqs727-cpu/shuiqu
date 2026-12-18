import { CellCoord, LevelData, TerrainCell } from './types'

export const cellKey = (row: number, col: number) => `${row},${col}`

/** 判断是否在棋盘范围内（不含棋盘外的水池） */
export const isInside = (level: LevelData, row: number, col: number) =>
  row >= 0 && row < level.rows && col >= 0 && col < level.cols

export function getTerrainCell(level: LevelData, row: number, col: number): TerrainCell {
  const configured = level.terrain.find(cell => cell.row === row && cell.col === col)
  if (configured) return configured
  // spring 现在在棋盘外，棋盘内没有 spring terrain，返回默认 farmland
  return {
    row,
    col,
    type: 'farmland',
    placeable: true,
    irrigable: true
  }
}

export function getIrrigableTotal(level: LevelData) {
  let total = 0
  for (let row = 0; row < level.rows; row += 1) {
    for (let col = 0; col < level.cols; col += 1) {
      if (getTerrainCell(level, row, col).irrigable) total += 1
    }
  }
  return total
}

export const sameCell = (a: CellCoord, b: CellCoord) => a.row === b.row && a.col === b.col

/** 水池出水口指向的棋盘内格子坐标 */
export function getSpringOutletCell(level: LevelData): CellCoord | null {
  const port = level.spring.outPorts[0]
  if (!port) return null
  const offset = { N: { row: -1, col: 0 }, E: { row: 0, col: 1 }, S: { row: 1, col: 0 }, W: { row: 0, col: -1 } }[port]
  const row = level.spring.row + offset.row
  const col = level.spring.col + offset.col
  if (!isInside(level, row, col)) return null
  return { row, col }
}
