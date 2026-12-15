import type { PipeId } from '../game/types'

import farmland from './terrain/farmland.png'
import wet from './terrain/wet.png'
import irrigated from './terrain/irrigated.png'
import rock from './terrain/rock.png'
import roots from './terrain/roots.png'
import reservoir from './terrain/reservoir.png'
import spring from './terrain/spring.png'
import wasteland from './terrain/wasteland.png'

import P01 from './pipes/P01.png'
import P02 from './pipes/P02.png'
import P03 from './pipes/P03.png'
import P04 from './pipes/P04.png'
import P05 from './pipes/P05.png'
import P06 from './pipes/P06.png'
import P07 from './pipes/P07.png'
import P08 from './pipes/P08.png'
import P09 from './pipes/P09.png'
import P10 from './pipes/P10.png'
import P11 from './pipes/P11.png'

import P01_1 from './water/P01_1.png'
import P01_2 from './water/P01_2.png'
import P01_3 from './water/P01_3.png'
import P01_4 from './water/P01_4.png'
import P02_1 from './water/P02_1.png'
import P02_2 from './water/P02_2.png'
import P02_3 from './water/P02_3.png'
import P02_4 from './water/P02_4.png'
import P03_1 from './water/P03_1.png'
import P03_2 from './water/P03_2.png'
import P03_3 from './water/P03_3.png'
import P03_4 from './water/P03_4.png'
import P04_1 from './water/P04_1.png'
import P04_2 from './water/P04_2.png'
import P04_3 from './water/P04_3.png'
import P04_4 from './water/P04_4.png'
import P05_1 from './water/P05_1.png'
import P05_2 from './water/P05_2.png'
import P05_3 from './water/P05_3.png'
import P05_4 from './water/P05_4.png'
import P06_1 from './water/P06_1.png'
import P06_2 from './water/P06_2.png'
import P06_3 from './water/P06_3.png'
import P06_4 from './water/P06_4.png'
import P07_1 from './water/P07_1.png'
import P07_2 from './water/P07_2.png'
import P07_3 from './water/P07_3.png'
import P07_4 from './water/P07_4.png'
import P08_1 from './water/P08_1.png'
import P08_2 from './water/P08_2.png'
import P08_3 from './water/P08_3.png'
import P08_4 from './water/P08_4.png'
import P09_1 from './water/P09_1.png'
import P09_2 from './water/P09_2.png'
import P09_3 from './water/P09_3.png'
import P09_4 from './water/P09_4.png'
import P10_1 from './water/P10_1.png'
import P10_2 from './water/P10_2.png'
import P10_3 from './water/P10_3.png'
import P10_4 from './water/P10_4.png'
import P11_1 from './water/P11_1.png'
import P11_2 from './water/P11_2.png'
import P11_3 from './water/P11_3.png'
import P11_4 from './water/P11_4.png'

import availableHighlight from './highlights/available.png'
import conflictHighlight from './highlights/conflict.png'
import matchHighlight from './highlights/match.png'
import selectedHighlight from './highlights/selected.png'

export const TERRAIN_IMAGES = {
  farmland,
  wet,
  irrigated,
  rock,
  roots,
  reservoir,
  spring,
  wasteland
}

export const PIPE_IMAGES: Record<PipeId, string> = {
  P01, P02, P03, P04, P05, P06, P07, P08, P09, P10, P11
}

export const WATER_FRAMES: Record<PipeId, string[]> = {
  P01: [P01_1, P01_2, P01_3, P01_4],
  P02: [P02_1, P02_2, P02_3, P02_4],
  P03: [P03_1, P03_2, P03_3, P03_4],
  P04: [P04_1, P04_2, P04_3, P04_4],
  P05: [P05_1, P05_2, P05_3, P05_4],
  P06: [P06_1, P06_2, P06_3, P06_4],
  P07: [P07_1, P07_2, P07_3, P07_4],
  P08: [P08_1, P08_2, P08_3, P08_4],
  P09: [P09_1, P09_2, P09_3, P09_4],
  P10: [P10_1, P10_2, P10_3, P10_4],
  P11: [P11_1, P11_2, P11_3, P11_4]
}

export const HIGHLIGHT_IMAGES = {
  available: availableHighlight,
  conflict: conflictHighlight,
  match: matchHighlight,
  selected: selectedHighlight
}
