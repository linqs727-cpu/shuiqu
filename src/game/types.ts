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
  spring: CellCoord & {
    outPorts: Port[]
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
  reservoirConnected: boolean
  flowOrder: string[]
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
