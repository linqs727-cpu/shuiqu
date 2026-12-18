export type Port = 'N' | 'E' | 'S' | 'W'

export type PipeId =
  | 'P01' | 'P02' | 'P03' | 'P04' | 'P05' | 'P06'
  | 'P07' | 'P08' | 'P09' | 'P10' | 'P11'

export type TerrainType =
  | 'farmland' | 'dry_farmland' | 'rock' | 'farmhouse'
  | 'fence' | 'spring' | 'reservoir' | 'high_ground' | 'ditch'

export interface CellCoord {
  row: number
  col: number
}

export interface TerrainCell extends CellCoord {
  type: TerrainType
  placeable: boolean
  irrigable: boolean
}

export interface PlacedPipe extends CellCoord {
  pipeId: PipeId
  source: 'player' | 'preplaced' | 'skill' | 'item'
}

export interface LevelData {
  levelId: string
  chapter: number
  levelNumber: number
  title: string
  description: string
  rows: number
  cols: number
  coordinateBase: 0
  irrigationMode: 'pipe_cell'
  time: {
    baseSeconds: number
    threeStarSeconds: number
    speedRunSeconds: number
  }
  targets: {
    passIrrigationRate: number
    thanksIrrigationRate: number
    threeStarIrrigationRate: number
  }
  challenge: {
    type: 'zero_leak'
    label: string
  }
  /** 水池/水源位置，可以在棋盘边界之外（row/col 可为负或 == rows/cols） */
  spring: {
    row: number
    col: number
    outPorts: Port[]
    /** 水池视觉位置相对棋盘的布局：top/left/right/bottom */
    side: 'top' | 'left' | 'right' | 'bottom'
  }
  terrain: TerrainCell[]
  preplacedPipes: PlacedPipe[]
  initialQueue: PipeId[]
  standardSolution: PlacedPipe[]
  notes: string[]
}

export interface LeakPoint extends CellCoord {
  port: Port
}

export interface WaterResult {
  visitedPipes: string[]
  irrigatedCells: string[]
  leaks: LeakPoint[]
  /** 是否形成"从水池起点连通到至少一条管道"——新规则只要求起点连通 */
  reservoirConnected: boolean
  flowOrder: string[]
  /** 起点连通的管道（用于判断有效供水链路） */
  startConnected: boolean
}

export interface ScoreResult {
  success: boolean
  stars: number
  irrigationRate: number
  total: number
  irrigationScore: number
  timeScore: number
  constructionScore: number
  speedScore: number
  challengePassed: boolean
}

/** 单步撤销操作记录 */
export interface UndoRecord {
  row: number
  col: number
  pipeId: PipeId
}
