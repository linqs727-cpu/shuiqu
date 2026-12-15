import { CellCoord, LevelData, TerrainCell } from './types'

export const cellKey = (row: number, col: number) => `${row},${col}`

export const isInside = (level: LevelData, row: number, col: number) =>
  row >= 0 && row < level.rows && col >= 0 && col < level.cols

export function getTerrainCell(level: LevelData, row: number, col: number): TerrainCell {
  const configured = level.terrain.find(cell => cell.row === row && cell.col === col)
  return configured || {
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
