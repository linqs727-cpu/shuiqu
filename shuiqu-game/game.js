// ============================================================
// 《水渠大作战》 微信小游戏入口
// game.js + game.json + project.config.json 构成小游戏工程
// ============================================================

const { LEVELS, PIPES, TERRAINS } = require('./src/config')
const BoardManager = require('./src/board')
const HandManager = require('./src/hand')
const TimerManager = require('./src/timer')
const { simulateWater } = require('./src/water')
const { computeScore, finalizeThreeStars } = require('./src/score')
const { Renderer, DESIGN_W, DESIGN_H } = require('./src/render')

// ========= 1. Canvas 设置 =========
const canvas = wx.createCanvas()
const ctx = canvas.getContext('2d')
ctx.imageSmoothingEnabled = false

// 获取窗口尺寸，按竖屏设计等比缩放
const info = wx.getSystemInfoSync()
const screenW = info.windowWidth
const screenH = info.windowHeight

// 设置 Canvas 实际像素
canvas.width = screenW * info.pixelRatio
canvas.height = screenH * info.pixelRatio

// 缩放：把 design 坐标系映射到屏幕
const scaleX = canvas.width / DESIGN_W
const scaleY = canvas.height / DESIGN_H
const scale = Math.min(scaleX, scaleY)
const offsetX = (canvas.width - DESIGN_W * scale) / 2
const offsetY = (canvas.height - DESIGN_H * scale) / 2

ctx.setTransform(scale, 0, 0, scale, offsetX, offsetY)

// ========= 2. 游戏状态 =========
let state = null

function newGame(levelIndex = 0) {
  const level = LEVELS[levelIndex]
  const board = new BoardManager(level)
  const hand = new HandManager(level.queue, level.freeDiscards)
  const timer = new TimerManager(level.timer.baseSeconds)
  timer.start()

  state = {
    phase: 'BUILDING',     // BUILDING | FLOWING | RESULT
    level, board, hand, timer,
    baseTime: level.timer.baseSeconds,

    // 撤销：只记最近一次普通铺设
    lastPlacement: null,   // { r, c, pipeId }

    // 水流模拟结果
    waterResult: null,
    waterPhase: 0,
    flowingStartTs: 0,
    flowingAnimMs: 2500,

    // 拖拽
    drag: null,            // { active, startX, startY, r, c }

    // 结算
    result: null,

    // 挑战记录
    discardUsedDuringLevel: 0,
    itemCrossUsed: false,
    skillUsed: false,
    penalty: 0,

    // 消息气泡
    message: '',
    messageUntil: 0,
  }

  renderer.computeLayout(level.rows, level.cols)
  showMsg('点选空格开始铺渠～')
}

// ========= 3. 渲染器 =========
const renderer = new Renderer(canvas)

// ========= 4. 输入：触摸坐标 =========
function screenToDesign(clientX, clientY) {
  return {
    x: (clientX * info.pixelRatio - offsetX) / scale,
    y: (clientY * info.pixelRatio - offsetY) / scale,
  }
}

function hitTestTile(dx, dy) {
  const L = renderer.layout
  if (!L) return null
  const boardX = L.boardX, boardY = L.boardY
  if (dx < boardX || dy < boardY) return null
  if (dx >= boardX + L.boardW || dy >= boardY + L.boardH) return null
  const c = Math.floor((dx - boardX) / L.tile)
  const r = Math.floor((dy - boardY) / L.tile)
  if (r < 0 || r >= L.rows || c < 0 || c >= L.cols) return null
  return { r, c }
}

function hitTestButton(dx, dy) {
  const W = DESIGN_W
  const L = renderer.layout
  const baseY = DESIGN_H - L.bottomH + 10
  const btnY = baseY + 100
  const btnH = 50

  // 放水
  if (dx >= W - 250 && dx <= W - 20 && dy >= btnY && dy <= btnY + btnH) return 'WATER'
  // 弃件
  if (dx >= W - 370 && dx <= W - 270 && dy >= btnY && dy <= btnY + btnH) return 'DISCARD'
  // 撤销
  if (dx >= W - 460 && dx <= W - 380 && dy >= btnY && dy <= btnY + btnH) return 'UNDO'

  // 结算弹窗按钮
  if (state.phase === 'RESULT' && state.resultModalRect) {
    const rect = state.resultModalRect
    if (dx >= rect.x && dx <= rect.x + rect.w && dy >= rect.y && dy <= rect.y + rect.h) return 'RESTART'
  }
  return null
}

// ========= 5. 触摸事件 =========
wx.onTouchStart(e => {
  if (!state) return
  const t = e.touches[0]
  const d = screenToDesign(t.clientX, t.clientY)

  // 结算弹窗
  if (state.phase === 'RESULT') {
    const btn = hitTestButton(d.x, d.y)
    if (btn === 'RESTART') newGame(0)
    return
  }

  if (state.phase !== 'BUILDING') return

  // 按钮优先
  const btn = hitTestButton(d.x, d.y)
  if (btn) {
    handleButton(btn)
    return
  }

  // 棋盘格子
  const tile = hitTestTile(d.x, d.y)
  if (tile) {
    handleTileTap(tile.r, tile.c)
  }
})

wx.onTouchMove(e => {
  // 首版只支持点击放置，不做拖拽（简化）
})

// ========= 6. 业务处理 =========
function handleButton(btn) {
  if (!state || state.phase !== 'BUILDING') return
  switch (btn) {
    case 'UNDO':    doUndo(); break
    case 'DISCARD': doDiscard(); break
    case 'WATER':   doFlow();   break
  }
}

function handleTileTap(r, c) {
  // 放置当前材料
  if (!state.hand.current) { showMsg('手牌用完了，试试放水'); return }

  const pipe = state.board.place(r, c, state.hand.current, 'hand')
  if (!pipe) {
    // 检查为什么不行
    if (state.board.getPipe(r, c)) showMsg('这里已有组件')
    else showMsg('这里不能铺水渠')
    return
  }

  // 记录撤销（只记最近一次普通铺设）
  state.lastPlacement = { r, c, pipeId: pipe.pipeId }
  state.hand.consume()

  // 倒计时首次启动
  if (!state.timer.running) state.timer.start()
}

function doUndo() {
  if (!state.lastPlacement) { showMsg('没东西可撤销了'); return }
  const { r, c, pipeId } = state.lastPlacement
  const removed = state.board.remove(r, c)
  if (!removed || removed.pipeId !== pipeId) {
    // 被操作改变了（如被爆破等），失效
    state.lastPlacement = null
    showMsg('撤销已失效')
    return
  }
  state.hand.unshift(pipeId)
  state.lastPlacement = null
  showMsg('已撤销，材料回到当前位')
}

function doDiscard() {
  if (state.hand.discardUsed >= state.hand.freeDiscards) { showMsg('免费弃件用完了'); return }
  if (!state.hand.current) { showMsg('没东西可弃'); return }
  state.hand.discard()
  state.discardUsedDuringLevel++
  showMsg('弃掉了一件')
}

function doFlow() {
  if (state.phase !== 'BUILDING') return

  state.phase = 'FLOWING'
  state.waterResult = simulateWater(state.board, state.level.sourceEntry)
  state.flowingStartTs = Date.now()

  // 动画结束后结算
  setTimeout(() => {
    finalizeFlow()
  }, state.flowingAnimMs)
}

function finalizeFlow() {
  const elapsed = state.timer.baseSeconds - state.timer.remaining
  const R = state.waterResult

  // 挑战判定
  let challengePassed = true
  if (state.level.challenge) {
    switch (state.level.challenge.type) {
      case 'noDiscard':   challengePassed = state.discardUsedDuringLevel === 0; break
      case 'noCrossItem': challengePassed = !state.itemCrossUsed; break
      case 'noSkill':     challengePassed = !state.skillUsed; break
    }
  }

  let score = computeScore({
    irrigated: R.irrigated,
    total: R.total,
    elapsed,
    timer: state.level.timer,
    targets: state.level.targets,
    penalty: state.penalty,
  })
  score = finalizeThreeStars(score, challengePassed)

  state.phase = 'RESULT'
  state.result = { ...score, challengePassed }
}

// ========= 7. 主循环 =========
function loop() {
  // 倒计时
  if (state && state.phase === 'BUILDING') {
    state.timer.tick()
    if (state.timer.remaining <= 0) {
      doFlow()  // 超时自动放水
    }
  }

  // 水流动画相位
  if (state && state.phase === 'FLOWING') {
    state.waterPhase++
  }

  // 绘制
  if (state) {
    renderer.draw(state)

    // 消息气泡
    if (state.message && Date.now() < state.messageUntil) {
      drawMessage(state.message)
    }
  }

  requestAnimationFrame(loop)
}

function drawMessage(msg) {
  const ctx = renderer.ctx
  const W = DESIGN_W
  ctx.font = 'bold 24px sans-serif'
  ctx.textAlign = 'center'
  const textW = ctx.measureText(msg).width
  const bw = textW + 40
  const bx = (W - bw) / 2
  const by = DESIGN_H - renderer.layout.bottomH - 60

  ctx.fillStyle = 'rgba(0,0,0,0.7)'
  roundRectF(ctx, bx, by, bw, 40, 8); ctx.fill()
  ctx.fillStyle = '#fff'
  ctx.fillText(msg, W / 2, by + 28)
  ctx.textAlign = 'left'
}

function roundRectF(ctx, x, y, w, h, r) {
  ctx.beginPath()
  ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + r)
  ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r)
  ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
}

function showMsg(text) {
  state.message = text
  state.messageUntil = Date.now() + 2000
}

// ========= 8. 启动 =========
console.log('[水渠大作战] 启动…')
console.log('[水渠大作战] 屏幕:', screenW, screenH, 'dpr:', info.pixelRatio)
newGame(0)
loop()

// ========= 9. 自动化测试（Node.js 兼容） =========
function _test() {
  // 运行时只在非微信环境下跑
  if (typeof wx !== 'undefined') return
  const level = LEVELS[0]
  const board = new BoardManager(level)

  // 按标准解放置
  for (const [r, c, pipeId] of level.standardSolution) {
    if (!board.place(r, c, pipeId, 'test')) {
      console.warn('放置失败', r, c, pipeId)
    }
  }

  // 水流模拟
  const result = simulateWater(board, level.sourceEntry)
  console.log(`灌溉 ${result.irrigated}/${result.total} = ${(result.rate * 100).toFixed(1)}%`)
  console.log('visited:', result.visited.size, '格')

  if (result.irrigated === 16 && result.total === 16 && result.rate === 1) {
    console.log('✅ 测试通过：16/16 灌溉，末端开放合法')
  } else {
    console.log('❌ 测试失败')
  }
}

if (typeof wx === 'undefined' && process.argv[2] === '--test') {
  _test()
  process.exit(0)
}
