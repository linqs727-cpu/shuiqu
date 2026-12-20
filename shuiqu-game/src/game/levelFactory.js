// ============================================================
// LevelFactory —— 关卡运行时数据（最新版 §11：十关固定地图 + 固定标准解队列）
// - terrain 由 shape 字符与 blocks 生成：void/dry/spring/rock/high/tree/house
// - 初始队列 = standardOrder 去除预置件后的标准解顺序 + 随机尾部补充件
// - 标准解不使用技能、道具、复活即可 100% 覆盖
// ============================================================
const {
  DIRS, LEVELS, MASKS, FREE_DISCARDS, TARGETS, PIPES, PIPE_BY_MASK,
} = require('../config')
const { landCount } = require('./water')

const SHAPE_TERRAIN = {
  '.': 'void',
  d: 'dry',
  s: 'spring',
  r: 'rock',
  '#': 'high',
  t: 'tree',
  h: 'house',
}

function key(r, c) { return r + ',' + c }

// 确定性伪随机（LCG）
function rng(seed) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 4294967296
  }
}

// 由 level 配置生成 terrain（仅记录非普通农田格）
function terrainFromLevel(def) {
  const terrain = {}
  const n = def.n
  if (Array.isArray(def.shape)) {
    for (let r = 0; r < def.shape.length; r++) {
      const row = def.shape[r]
      for (let c = 0; c < row.length; c++) {
        const t = SHAPE_TERRAIN[row[c]]
        if (t) terrain[key(r, c)] = t
      }
    }
  }
  if (Array.isArray(def.blocks)) {
    for (const [r, c, t] of def.blocks) {
      if (!t || t === 'farmland') delete terrain[key(r, c)]
      else terrain[key(r, c)] = t
    }
  }
  // 防止 shape 行长度不足
  for (const k of Object.keys(terrain)) {
    const [r, c] = k.split(',').map(Number)
    if (r < 0 || c < 0 || r >= n || c >= n) delete terrain[k]
  }
  return terrain
}

// 兼容旧调用：优先返回配置的固定标准解（有 standardSolution/standardOrder 时）
function solution(level, terrain) {
  const t = terrain || {}
  if (level && level.standardSolution && Array.isArray(level.standardOrder)) {
    const nodes = new Map()
    const order = []
    const seen = new Set()
    for (const k of level.standardOrder) {
      const mask = level.standardSolution[k]
      if (mask == null) continue
      const [r, c] = k.split(',').map(Number)
      if (r < 0 || c < 0 || r >= level.n || c >= level.n) continue
      if (t[k] && t[k] !== 'dry') continue
      if (seen.has(k)) continue
      seen.add(k)
      nodes.set(k, mask)
      order.push(k)
    }
    return { nodes, order }
  }
  return snakeSolution(level, t)
}

// 旧版蛇形生成（仅作为缺失标准解时的兜底，不用于十关配置）
function snakeSolution(level, terrain) {
  const t = terrain || {}
  const visited = new Set()
  const nodes = new Map()
  const order = []
  function visit(r, c, fromBit) {
    const k = key(r, c)
    visited.add(k)
    nodes.set(k, fromBit)
    order.push(k)
    for (const d of [DIRS[1], DIRS[2], DIRS[3], DIRS[0]]) {
      const nr = r + d.dr, nc = c + d.dc, nk = key(nr, nc)
      if (nr < 0 || nc < 0 || nr >= level.n || nc >= level.n || t[nk] || visited.has(nk)) continue
      nodes.set(k, nodes.get(k) | d.bit)
      visit(nr, nc, d.opp)
    }
  }
  if (level.source && level.source.side) {
    const { side, row, col } = level.source
    const bit = { N: 1, E: 2, S: 4, W: 8 }[side] || 8
    visit(row, col, bit)
  } else {
    visit(level.sourceRow || 0, 0, 8)
  }
  for (const k of order) {
    const m = nodes.get(k)
    if ((m & (m - 1)) === 0) {
      const [r, c] = k.split(',').map(Number)
      const choices = DIRS.filter(d => !(m & d.bit))
      const d = choices.find(d =>
        r + d.dr < 0 || c + d.dc < 0 || r + d.dr >= level.n || c + d.dc >= level.n
      ) || choices[0]
      nodes.set(k, m | d.bit)
    }
  }
  return { nodes, order }
}

function shuffle(arr, random) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    const t = arr[i]
    arr[i] = arr[j]
    arr[j] = t
  }
  return arr
}

function buildLevel(index, options) {
  const def = LEVELS[index]
  if (!def) throw new Error('未知关卡: ' + index)
  const rand = (options && typeof options.random === 'function') ? options.random : Math.random

  const terrain = terrainFromLevel(def)

  // 预置件：直接读取配置（十关与 Demo 一致）
  const pipes = {}
  if (def.pipes && typeof def.pipes === 'object') {
    for (const k of Object.keys(def.pipes)) {
      const p = def.pipes[k]
      pipes[k] = {
        mask: p.mask,
        source: p.source || 'pre',
        pipeId: (PIPE_BY_MASK[p.mask] || {}).id,
      }
    }
  } else if (Array.isArray(def.blocks) && def.blocks.length === 0 && def.pre > 0) {
    // 兜底：无 pipes 配置时取标准解前 pre 格
    const sol = solution(def, terrain)
    for (const k of sol.order.slice(0, def.pre)) {
      const mask = sol.nodes.get(k)
      pipes[k] = { mask, source: 'pre', pipeId: (PIPE_BY_MASK[mask] || {}).id }
    }
  }

  // 队列：固定标准解顺序（去除预置件占用格） + 随机尾部
  const sol = solution(def, terrain)
  const preKeys = new Set(Object.keys(pipes))
  const queue = []
  for (const k of sol.order) {
    if (preKeys.has(k)) continue
    queue.push(sol.nodes.get(k))
  }
  // 若配置了 firstHand 且队列为空/不一致，以标准解为准；标准解队列至少覆盖全部可铺格
  const tailCount = (options && options.tailCount) || 120
  for (let i = 0; i < tailCount; i++) {
    queue.push(MASKS[Math.floor(rand() * MASKS.length)])
  }

  const irrigableCells = landCount(def, terrain)
  const base = Math.round(30 + irrigableCells * 1.5)

  const source = def.source || { side: 'W', row: def.sourceRow || 0, col: 0 }
  return {
    ...def,
    index,
    rows: def.n,
    cols: def.n,
    source,
    sourceRow: source.row,
    sourceEntry: {
      side: source.side,
      entryRow: source.row,
      entryCol: source.col,
      requiredPort: source.side,
    },
    terrain,
    initialPipes: pipes,
    initialQueue: queue.slice(),
    tutorialRoute: index === 0 ? sol.order.filter(k => !preKeys.has(k)) : [],
    irrigableCells,
    land: irrigableCells,
    base,
    freeDiscards: FREE_DISCARDS,
    targets: { ...TARGETS },
  }
}

function pipeIdOfMask(mask) {
  const p = PIPE_BY_MASK[mask] || PIPES[mask]
  return p ? p.id : null
}

module.exports = {
  key, rng, shuffle, solution, snakeSolution, terrainFromLevel, buildLevel, pipeIdOfMask,
}
