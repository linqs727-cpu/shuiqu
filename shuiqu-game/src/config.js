// ============================================================
// 《水渠大作战》 核心配置 —— 11 种管道 / 地形 / 关卡 / 角色 / 道具
// 端口 bit mask：N=1, E=2, S=4, W=8
// ============================================================

const DIRS = [
  { name: 'N', dr: -1, dc: 0, bit: 1, opp: 4 },
  { name: 'E', dr: 0,  dc: 1, bit: 2, opp: 8 },
  { name: 'S', dr: 1,  dc: 0, bit: 4, opp: 1 },
  { name: 'W', dr: 0,  dc: -1, bit: 8, opp: 2 },
]

// 11 种固定方向组件（禁止旋转）
const PIPES = {
  P01: { id: 'P01', name: '横渠',       ports: ['E','W'],    mask: 10 },
  P02: { id: 'P02', name: '竖渠',       ports: ['N','S'],    mask: 5  },
  P03: { id: 'P03', name: '十字渠',     ports: ['N','E','S','W'], mask: 15 },
  P04: { id: 'P04', name: 'T 缺北',     ports: ['E','S','W'], mask: 14 },
  P05: { id: 'P05', name: 'T 缺南',     ports: ['N','E','W'], mask: 11 },
  P06: { id: 'P06', name: 'T 缺西',     ports: ['N','E','S'], mask: 7  },
  P07: { id: 'P07', name: 'T 缺东',     ports: ['N','S','W'], mask: 13 },
  P08: { id: 'P08', name: '左上弯',     ports: ['N','W'],    mask: 9  },
  P09: { id: 'P09', name: '左下弯',     ports: ['S','W'],    mask: 12 },
  P10: { id: 'P10', name: '右上弯',     ports: ['N','E'],    mask: 3  },
  P11: { id: 'P11', name: '右下弯',     ports: ['S','E'],    mask: 6  },
}

const PIPE_IDS = Object.keys(PIPES)

// 地形配置：可铺设 / 是否计入灌溉分母
const TERRAINS = {
  farmland: { placeable: true,  counts: true },
  tree:     { placeable: false, counts: false },
  house:    { placeable: false, counts: false },
  fence:    { placeable: false, counts: false },
  rock:     { placeable: false, counts: false },
  // 以下首版不启用
  spring:          { placeable: false, counts: false },
  dryFarmland:     { placeable: true,  counts: true },
  highGround:      { placeable: false, counts: false },
}

// 角色配置
const ROLES = [
  {
    id: 'ashi',   name: '阿石', profession: '爆破手',
    enter: '这石头碍事，看我的！',
    skill: '爆破', skillCount: 1,
    success: '砰——清喽！',
  },
  {
    id: 'ashi',   name: '阿十', profession: '水管匠',
    enter: '管接头我最在行！',
    skill: '十字', skillCount: 1,
    success: '四岔口，给您接上嘞！',
  },
  {
    id: 'ashi',   name: '阿实', profession: '搬运工',
    enter: '管子搁哪儿，您说个地儿。',
    skill: '改道', skillCount: 1,
    success: '挪过去嘞，稳当！',
  },
  {
    id: 'ashi',   name: '阿市', profession: '仓管员',
    enter: '先收起来，留着后头准能用上！',
    skill: '囤积', skillCount: 1,
    success: '这根我先替你收着。',
  },
]

// 道具配置（首版 Demo 暂定）
const ITEMS = [
  { id: 'bomb',   name: '炸药',   penalty: 80 },
  { id: 'time',   name: '沙漏',   penalty: 30 },
  { id: 'hammer', name: '锤子',   penalty: 30 },
  { id: 'cart',   name: '推车',   penalty: 30 },
  { id: 'wrench', name: '扳手',   penalty: 30 },
  { id: 'cross',  name: '十字水管', penalty: 50 },
]

// 关卡 1：人工可验证 4×4，标准解 16/16
const LEVELS = [
  {
    id: 'test_001',
    chapter: 1,
    title: '初到田埂',
    rows: 4,
    cols: 4,
    defaultTerrain: 'farmland',
    terrainOverrides: [],  // [[row,col,terrainType]]
    sourceEntry: {
      side: 'W',     // 水池在西边
      entryRow: 0,   // 入口行
      entryCol: 0,   // 入口列（必为 0 因为是西边）
      requiredPort: 'W',
    },
    preplacedPipes: [],
    // 由标准解生成的 16 管队列 + 补充到 40 管
    queue: [
      'P01','P01','P01','P09',   // row0: 横3 + 左下弯
      'P08','P01','P01','P11',   // row1: 左上弯 + 横2 + 右下弯
      'P10','P01','P01','P09',   // row2: 右上弯 + 横2 + 左下弯
      'P08','P01','P01','P01',   // row3: 左上弯 + 横3
      // 补充（让玩家有冗余选择）
      'P02','P02','P03','P04','P05','P06','P07','P10',
      'P01','P01','P08','P11','P02','P03','P01','P09',
      'P01','P10','P01','P08','P01','P01','P01','P01',
    ],
    freeDiscards: 2,
    timer: {
      baseSeconds: 54,
      threeStarSeconds: 37.8,
      speedRunSeconds: 21.6,
    },
    targets: {
      passRate: 0.6,
      thanksRate: 0.8,
      threeStarRate: 0.9,
    },
    challenge: { type: 'noDiscard', label: '不用弃件' },
    standardSolution: [
      [0,0,'P01'],[0,1,'P01'],[0,2,'P01'],[0,3,'P09'],
      [1,0,'P11'],[1,1,'P01'],[1,2,'P01'],[1,3,'P08'],
      [2,0,'P10'],[2,1,'P01'],[2,2,'P01'],[2,3,'P09'],
      [3,0,'P01'],[3,1,'P01'],[3,2,'P01'],[3,3,'P08'],
    ],
  },
]

module.exports = {
  DIRS, PIPES, PIPE_IDS, TERRAINS, ROLES, ITEMS, LEVELS,
}
