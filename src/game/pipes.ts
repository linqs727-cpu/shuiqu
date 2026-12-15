import { PipeId, Port } from './types'

export const PIPE_CONFIG: Record<PipeId, { name: string; ports: Port[] }> = {
  P01: { name: '横管', ports: ['E', 'W'] },
  P02: { name: '竖管', ports: ['N', 'S'] },
  P03: { name: '十字管', ports: ['N', 'E', 'S', 'W'] },
  P04: { name: 'T 缺北', ports: ['E', 'S', 'W'] },
  P05: { name: 'T 缺南', ports: ['N', 'E', 'W'] },
  P06: { name: 'T 缺西', ports: ['N', 'S', 'E'] },
  P07: { name: 'T 缺东', ports: ['N', 'S', 'W'] },
  P08: { name: '左上弯', ports: ['N', 'W'] },
  P09: { name: '左下弯', ports: ['S', 'W'] },
  P10: { name: '右上弯', ports: ['N', 'E'] },
  P11: { name: '右下弯', ports: ['S', 'E'] }
}

export const OPPOSITE_PORT: Record<Port, Port> = {
  N: 'S',
  E: 'W',
  S: 'N',
  W: 'E'
}

export const PORT_OFFSET: Record<Port, { row: number; col: number }> = {
  N: { row: -1, col: 0 },
  E: { row: 0, col: 1 },
  S: { row: 1, col: 0 },
  W: { row: 0, col: -1 }
}
