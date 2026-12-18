// ============================================================
// Renderer —— Canvas 2D 像素风渲染
// 设计宽度 750px（逻辑像素），运行时按屏幕等比缩放
// ============================================================
const { PIPES } = require('./config')

const DESIGN_W = 750
const DESIGN_H = 1334

class Renderer {
  constructor(canvas) {
    this.canvas = canvas
    this.ctx = canvas.getContext('2d')
    this.ctx.imageSmoothingEnabled = false

    // 逻辑尺寸
    this.W = DESIGN_W
    this.H = DESIGN_H

    // 绘制区域（棋盘）
    this.layout = null
  }

  /** 计算布局：按棋盘行列自适应格子大小 */
  computeLayout(rows, cols) {
    const ctx = this.ctx
    const W = this.W

    // 顶部 HUD 约 140px，底部手牌+按钮约 200px
    const topBarH = 130
    const bottomH = 230
    const sidePad = 30

    const availH = this.H - topBarH - bottomH - 140  // 场景留空
    const availW = W - sidePad * 2

    // 格子大小
    const tile = Math.floor(Math.min(availW / (cols + 0.4), availH / rows))
    const boardW = tile * cols
    const boardH = tile * rows

    // 水池区域（棋盘左侧）
    const springSize = Math.floor(tile * 1.2)

    const springX = sidePad
    const springY = topBarH + Math.floor((availH - boardH) / 2) + Math.floor(boardH / 2) - Math.floor(springSize / 2)

    const boardX = springX + springSize + 20
    const boardY = topBarH + Math.floor((availH - boardH) / 2)

    this.layout = {
      topBarH, bottomH, sidePad,
      tile, boardW, boardH, boardX, boardY,
      springSize, springX, springY,
      rows, cols,
    }
  }

  // ================= 主绘制 =================

  draw(state) {
    const ctx = this.ctx
    const L = this.layout

    ctx.clearRect(0, 0, this.W, this.H)

    this._drawScene()          // 天空+云+草地（背景）
    this._drawTopBar(state)    // HUD
    this._drawSpring(state)    // 左侧水池
    this._drawBoard(state)     // 棋盘 + 管件
    this._drawHandAndButtons(state)  // 底部手牌 + 按钮

    // 结算弹窗
    if (state.phase === 'RESULT') this._drawResultModal(state)
  }

  // ================= 场景背景 =================

  _drawScene() {
    const ctx = this.ctx
    const W = this.W, H = this.H

    // 天空渐变
    const sky = ctx.createLinearGradient(0, 0, 0, H * 0.4)
    sky.addColorStop(0, '#7ec8ea')
    sky.addColorStop(1, '#c6edf8')
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, W, H * 0.4)

    // 云（像素块）
    this._drawCloud(100, 80, 1)
    this._drawCloud(480, 140, 1.3)
    this._drawCloud(620, 100, 0.8)

    // 远山
    ctx.fillStyle = '#a8d2e6'
    for (let x = 0; x < W; x += 120) {
      this._drawTriangle(ctx, x, H * 0.42, x + 90, H * 0.32, x + 180, H * 0.42)
    }

    // 草地渐变
    const ground = ctx.createLinearGradient(0, H * 0.4, 0, H)
    ground.addColorStop(0, '#84c25a')
    ground.addColorStop(1, '#5d9a3a')
    ctx.fillStyle = ground
    ctx.fillRect(0, H * 0.4, W, H * 0.6)

    // 草地纹理（随机小草块）
    ctx.fillStyle = '#4d8a2c'
    for (let i = 0; i < 30; i++) {
      const x = (i * 97) % W
      const y = H * 0.42 + ((i * 53) % Math.floor(H * 0.55))
      ctx.fillRect(x, y, 6, 4)
    }
  }

  _drawCloud(x, y, scale) {
    const ctx = this.ctx
    ctx.fillStyle = '#ffffff'
    const blocks = [[0,4],[4,0],[8,0],[12,4],[2,8],[6,8],[10,8]]
    for (const [bx, by] of blocks) {
      ctx.fillRect(x + bx * 4 * scale, y + by * 4 * scale, 4 * scale, 4 * scale)
    }
  }

  _drawTriangle(ctx, x1, y1, x2, y2, x3, y3) {
    ctx.beginPath()
    ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.closePath()
    ctx.fill()
  }

  // ================= 顶部 HUD =================

  _drawTopBar(state) {
    const ctx = this.ctx
    const L = this.layout
    const W = this.W
    const y = 20
    const barH = L.topBarH - 30

    // 木牌底色
    ctx.fillStyle = '#c99545'
    ctx.fillRect(20, y, W - 40, barH)
    ctx.fillStyle = '#e7bb6d'
    ctx.fillRect(20, y, W - 40, 10)
    ctx.fillRect(20, y, 6, barH)
    ctx.fillRect(W - 26, y, 6, barH)
    ctx.fillStyle = '#6b3f18'
    ctx.fillRect(20, y + barH - 6, W - 40, 6)

    // 倒计时
    const timerText = formatTime(state.timer ? Math.max(0, state.timer.remaining) : state.baseTime)
    const isUrgent = state.timer && state.timer.remaining <= 10 && state.phase === 'BUILDING'
    ctx.fillStyle = '#4a2810'
    ctx.font = 'bold 32px monospace'
    ctx.textBaseline = 'middle'
    const timerY = y + barH / 2
    ctx.fillText('⏱', 40, timerY)
    ctx.fillStyle = isUrgent ? '#d24532' : '#4a2810'
    ctx.font = 'bold 36px monospace'
    ctx.fillText(timerText, 70, timerY)

    // 角色头像
    const ax = 260
    ctx.fillStyle = '#fef3d0'
    roundRect(ctx, ax, y + 15, 60, 60, 8); ctx.fill()
    ctx.fillStyle = '#4a2810'
    ctx.font = '38px serif'
    ctx.fillText('👨‍🌾', ax + 10, timerY)

    // 技能槽
    this._drawIconBox(W - 220, y + 15, 80, 60, '⭐', '技能')
    this._drawIconBox(W - 120, y + 15, 80, 60, '🎒', '道具')
  }

  _drawIconBox(x, y, w, h, icon, label) {
    const ctx = this.ctx
    ctx.fillStyle = '#fef3d0'
    roundRect(ctx, x, y, w, h, 6); ctx.fill()
    ctx.strokeStyle = '#8a5a26'; ctx.lineWidth = 2
    roundRect(ctx, x, y, w, h, 6); ctx.stroke()
    ctx.fillStyle = '#4a2810'
    ctx.font = '30px serif'; ctx.textBaseline = 'middle'
    ctx.fillText(icon, x + w / 2 - 15, y + h / 2 - 8)
    ctx.font = 'bold 18px sans-serif'
    ctx.fillText(label, x + w / 2 - 12, y + h - 12)
  }

  // ================= 左侧水池 =================

  _drawSpring(state) {
    const ctx = this.ctx
    const L = this.layout
    const size = L.springSize

    const sx = L.springX
    const sy = L.springY

    // 石框（9 块）
    ctx.fillStyle = '#8a8a8a'
    for (let dy = 0; dy < 3; dy++) for (let dx = 0; dx < 3; dx++) {
      const px = sx + dx * (size / 3)
      const py = sy + dy * (size / 3)
      if (dx === 1 && dy === 1) continue  // 中间是水面
      ctx.fillStyle = (dx === 0 || dy === 0 || dx === 2 || dy === 2) ? '#8a8a8a' : '#a0a0a0'
      ctx.fillRect(px, py, size / 3 - 2, size / 3 - 2)
    }
    ctx.strokeStyle = '#4a4a4a'; ctx.lineWidth = 2
    ctx.strokeRect(sx, sy, size, size)

    // 水面
    const waterX = sx + size / 3 + 1
    const waterY = sy + size / 3 + 1
    const waterSize = size / 3 - 4
    const water = ctx.createLinearGradient(0, waterY, 0, waterY + waterSize)
    water.addColorStop(0, '#6bc8f5')
    water.addColorStop(1, '#2a88c2')
    ctx.fillStyle = water
    ctx.fillRect(waterX, waterY, waterSize, waterSize)

    // 出水口
    const outR = state.level.sourceEntry.entryRow
    const entryTileY = L.boardY + outR * L.tile + L.tile / 2
    ctx.fillStyle = '#3a9bd1'
    ctx.fillRect(sx + size, entryTileY - 8, 12, 16)
    ctx.fillStyle = '#1a5b8a'
    ctx.fillRect(sx + size + 10, entryTileY - 8, 4, 16)
  }

  // ================= 棋盘 =================

  _drawBoard(state) {
    const ctx = this.ctx
    const L = this.layout
    const boardX = L.boardX, boardY = L.boardY
    const tile = L.tile
    const rows = L.rows, cols = L.cols

    // 栅栏外框（背景板）
    ctx.fillStyle = '#b8823f'
    roundRect(ctx, boardX - 16, boardY - 16, L.boardW + 32, L.boardH + 32, 12); ctx.fill()
    ctx.strokeStyle = '#6b3f18'; ctx.lineWidth = 4
    roundRect(ctx, boardX - 16, boardY - 16, L.boardW + 32, L.boardH + 32, 12); ctx.stroke()

    // 栅栏柱
    ctx.fillStyle = '#a8702a'
    const postsPerSide = Math.min(rows, cols) + 2
    for (let i = 0; i <= postsPerSide; i++) {
      const pct = i / postsPerSide
      // 上边和下边
      const px = boardX - 8 + pct * (L.boardW + 16)
      ctx.fillRect(px - 3, boardY - 22, 6, 12)
      ctx.fillRect(px - 3, boardY + L.boardH + 10, 6, 12)
      // 左边和右边
      const py = boardY - 8 + pct * (L.boardH + 16)
      ctx.fillRect(boardX - 22, py - 3, 12, 6)
      ctx.fillRect(boardX + L.boardH + 10, py - 3, 12, 6)
    }

    // 格子
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = boardX + c * tile
        const y = boardY + r * tile
        this._drawCell(state, r, c, x, y, tile)
      }
    }
  }

  _drawCell(state, r, c, x, y, tile) {
    const ctx = this.ctx
    const L = this.layout
    const terrain = state.board.getTerrain(r, c)
    const pipe = state.board.getPipe(r, c)

    // 底：泥土
    ctx.fillStyle = '#a07446'
    ctx.fillRect(x, y, tile, tile)
    // 泥土纹理
    ctx.fillStyle = '#8b5e30'
    const seed = (r * 37 + c * 71) % 7
    ctx.fillRect(x + seed * 2, y + seed * 3, 3, 3)
    ctx.fillRect(x + (seed + 5) * 2 % (tile - 4), y + (seed + 3) * 2 % (tile - 4), 2, 2)

    // 水流到达 → 绿色湿润
    const key = r + ',' + c
    const hasWater = state.waterResult && state.waterResult.visited.has(key)
    if (hasWater && pipe) {
      ctx.fillStyle = 'rgba(100, 200, 100, 0.35)'
      ctx.fillRect(x, y, tile, tile)
    }

    // 地形覆盖
    if (terrain !== 'farmland') {
      this._drawTerrain(terrain, x, y, tile)
    }

    // 管道
    if (pipe) {
      const mask = PIPES[pipe.pipeId].mask
      const wet = hasWater
      this.drawPipe(ctx, mask, x + 2, y + 2, tile - 4, wet, state.waterPhase || 0, pipe.source === 'preplaced')
    }

    // 拖拽高亮
    if (state.drag && state.drag.r === r && state.drag.c === c && !pipe && state.board.isPlaceable(r, c)) {
      ctx.strokeStyle = '#fff5c0'
      ctx.lineWidth = 3
      ctx.setLineDash([4, 4])
      ctx.strokeRect(x + 2, y + 2, tile - 4, tile - 4)
      ctx.setLineDash([])
    }
  }

  _drawTerrain(type, x, y, tile) {
    const ctx = this.ctx
    const cx = x + tile / 2, cy = y + tile / 2
    const s = tile * 0.7

    switch (type) {
      case 'rock':
        ctx.fillStyle = '#888'
        roundRect(ctx, cx - s / 2, cy - s / 2, s, s, 6); ctx.fill()
        ctx.fillStyle = '#aaa'
        ctx.fillRect(cx - s / 2 + 4, cy - s / 2 + 4, 6, 4)
        ctx.fillStyle = '#555'
        ctx.fillRect(cx + s / 2 - 10, cy + s / 2 - 8, 6, 4)
        break
      case 'tree':
        ctx.fillStyle = '#4a2c12'
        ctx.fillRect(cx - 3, cy + 4, 6, s / 3)
        ctx.fillStyle = '#2d6a1f'
        ctx.beginPath(); ctx.arc(cx, cy - s / 6, s / 2, 0, Math.PI * 2); ctx.fill()
        ctx.fillStyle = '#4d8a2c'
        ctx.beginPath(); ctx.arc(cx - 4, cy - s / 4, s / 3.5, 0, Math.PI * 2); ctx.fill()
        break
      case 'house':
        ctx.fillStyle = '#c46b3a'
        ctx.fillRect(cx - s / 2, cy, s, s / 2)
        ctx.fillStyle = '#8a3a1a'
        ctx.beginPath()
        ctx.moveTo(cx - s / 2 - 4, cy); ctx.lineTo(cx, cy - s / 2); ctx.lineTo(cx + s / 2 + 4, cy)
        ctx.closePath(); ctx.fill()
        ctx.fillStyle = '#4a2810'
        ctx.fillRect(cx - 4, cy + s / 4, 8, s / 4)
        break
    }
  }

  /**
   * 纯像素绘制管道（从 HTML Demo drawPipe 移植，适配 Canvas API）
   */
  drawPipe(ctx, mask, x, y, s, wet = false, phase = 0, preplaced = false) {
    const cx = x + Math.floor(s / 2)
    const cy = y + Math.floor(s / 2)
    const width = Math.max(4, Math.floor(s / 5))
    const inner = Math.max(2, Math.floor(s / 7))

    // 管道底色（泥/木质）
    const bodyColor = preplaced ? '#8a6030' : '#6b4a20'
    const topColor  = preplaced ? '#b08040' : '#8a6030'

    const piece = (w, color) => {
      // 中心方块
      ctx.fillStyle = color
      ctx.fillRect(cx - Math.floor(w / 2), cy - Math.floor(w / 2), w, w)
      // 四个端口方向
      if (mask & 1) ctx.fillRect(cx - Math.floor(w / 2), y, w, cy - y + 1)           // N
      if (mask & 2) ctx.fillRect(cx, cy - Math.floor(w / 2), x + s - cx, w)          // E
      if (mask & 4) ctx.fillRect(cx - Math.floor(w / 2), cy, w, y + s - cy)          // S
      if (mask & 8) ctx.fillRect(x, cy - Math.floor(w / 2), cx - x + 1, w)            // W
    }

    piece(width, bodyColor)

    // 高光
    piece(inner, topColor)

    if (wet) {
      // 通水：蓝色水流
      const flowColor1 = '#6bc8f5'
      const flowColor2 = '#a8e2fa'
      piece(Math.max(2, inner - 2), flowColor1)

      // 流动动画：小白块
      const t = phase % Math.max(1, Math.floor(s / 2))
      ctx.fillStyle = flowColor2
      if (mask & 1) ctx.fillRect(cx - 1, Math.max(y, cy - inner - t), 2, 4)
      if (mask & 2) ctx.fillRect(Math.min(x + s - 4, cx + t), cy - 1, 4, 2)
      if (mask & 4) ctx.fillRect(cx - 1, Math.min(y + s - 4, cy + t), 2, 4)
      if (mask & 8) ctx.fillRect(Math.max(x, cx - inner - t), cy - 1, 4, 2)
    }
  }

  // ================= 底部手牌 + 按钮 =================

  _drawHandAndButtons(state) {
    const ctx = this.ctx
    const W = this.W
    const L = this.layout
    const baseY = this.H - L.bottomH + 10

    // 木牌背景
    ctx.fillStyle = '#b8823f'
    roundRect(ctx, 20, baseY, W - 40, L.bottomH - 30, 12); ctx.fill()
    ctx.strokeStyle = '#6b3f18'; ctx.lineWidth = 3
    roundRect(ctx, 20, baseY, W - 40, L.bottomH - 30, 12); ctx.stroke()

    // 四个材料槽
    const slotsY = baseY + 15
    const slotSize = 90
    const slotGap = 10
    const slotStartX = 40

    for (let i = 0; i < 4; i++) {
      const sx = slotStartX + i * (slotSize + slotGap)
      const sy = slotsY

      const isCurrent = i === 0
      ctx.fillStyle = isCurrent ? '#ffeb8a' : '#fef3d0'
      roundRect(ctx, sx, sy, slotSize, slotSize, 10); ctx.fill()
      ctx.strokeStyle = isCurrent ? '#a86210' : '#8a5a26'
      ctx.lineWidth = isCurrent ? 4 : 2
      roundRect(ctx, sx, sy, slotSize, slotSize, 10); ctx.stroke()

      const pipeId = i === 0 ? (state.hand.current) : (state.hand.preview[i - 1])
      if (pipeId) {
        const mask = PIPES[pipeId].mask
        this.drawPipe(ctx, mask, sx + 10, sy + 10, slotSize - 20, false, 0, false)
      } else {
        ctx.fillStyle = '#a88a5c'
        ctx.font = 'bold 20px sans-serif'
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
        ctx.fillText('空', sx + slotSize / 2, sy + slotSize / 2)
        ctx.textAlign = 'left'
      }
    }

    // 按钮区
    const btnY = slotsY + 100
    const btnH = 50

    // 撤销
    this._drawButton(W - 460, btnY, 80, btnH, '↶', '撤销', state.canUndo, false)
    // 弃件（显示次数）
    const discText = state.hand.discardUsed >= state.hand.freeDiscards
      ? '弃件'
      : `弃×${state.hand.freeDiscards - state.hand.discardUsed}`
    this._drawButton(W - 370, btnY, 100, btnH, '🗑', discText, state.hand.canDiscard, false)
    // 放水（大按钮）
    this._drawWaterButton(W - 250, btnY, 230, btnH, '💧 放水', state.phase === 'BUILDING')
  }

  _drawButton(x, y, w, h, icon, label, enabled, ghost) {
    const ctx = this.ctx
    ctx.fillStyle = enabled ? '#e7c585' : 'rgba(231,197,133,0.5)'
    roundRect(ctx, x, y, w, h, 8); ctx.fill()
    ctx.strokeStyle = '#6b3f18'; ctx.lineWidth = 2
    roundRect(ctx, x, y, w, h, 8); ctx.stroke()

    ctx.fillStyle = enabled ? '#4a2810' : 'rgba(74,40,16,0.4)'
    ctx.textBaseline = 'middle'
    ctx.font = '24px sans-serif'
    ctx.fillText(icon, x + 10, y + h / 2)
    ctx.font = 'bold 22px sans-serif'
    ctx.fillText(label, x + 40, y + h / 2)
  }

  _drawWaterButton(x, y, w, h, label, enabled) {
    const ctx = this.ctx
    const g = ctx.createLinearGradient(0, y, 0, y + h)
    if (enabled) {
      g.addColorStop(0, '#7ed7ff'); g.addColorStop(0.5, '#3aa0e0'); g.addColorStop(1, '#1d6ea3')
    } else {
      g.addColorStop(0, '#aaa'); g.addColorStop(1, '#666')
    }
    ctx.fillStyle = g
    roundRect(ctx, x, y, w, h, 12); ctx.fill()
    ctx.strokeStyle = '#164f7a'; ctx.lineWidth = 3
    roundRect(ctx, x, y, w, h, 12); ctx.stroke()

    ctx.fillStyle = '#fff'
    ctx.font = 'bold 26px sans-serif'
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    ctx.fillText(label, x + w / 2, y + h / 2)
    ctx.textAlign = 'left'
  }

  // ================= 结算弹窗 =================

  _drawResultModal(state) {
    const ctx = this.ctx
    const W = this.W, H = this.H
    const R = state.result

    // 遮罩
    ctx.fillStyle = 'rgba(22,48,30,0.78)'
    ctx.fillRect(0, 0, W, H)

    // 卡片
    const cardW = 560, cardH = 620
    const cx = (W - cardW) / 2
    const cy = (H - cardH) / 2

    ctx.fillStyle = '#f2dba0'
    roundRect(ctx, cx, cy, cardW, cardH, 16); ctx.fill()
    ctx.strokeStyle = '#8a5a26'; ctx.lineWidth = 4
    roundRect(ctx, cx, cy, cardW, cardH, 16); ctx.stroke()

    // 标题
    const pass = R.rate >= state.level.targets.passRate
    ctx.fillStyle = '#4a2810'
    ctx.textAlign = 'center'
    ctx.font = 'bold 44px sans-serif'
    ctx.fillText(pass ? '🎉 通水啦！' : '😢 差一点…', cx + cardW / 2, cy + 70)

    // 星级
    ctx.font = '56px sans-serif'
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i < R.stars ? '#ffc32e' : '#ddcdab'
      ctx.fillText('★', cx + cardW / 2 - 100 + i * 100, cy + 150)
    }

    // 数据
    ctx.font = 'bold 26px sans-serif'
    ctx.fillStyle = '#1576c9'
    ctx.fillText(`${Math.round(R.rate * 100)}% 灌溉率`, cx + cardW / 2, cy + 230)
    ctx.fillStyle = '#7a5c34'
    ctx.font = '22px sans-serif'
    ctx.fillText(`${R.irrigated}/${R.total} 格已灌溉`, cx + cardW / 2, cy + 270)
    ctx.fillText(`用时 ${Math.round(R.elapsed)} 秒`, cx + cardW / 2, cy + 310)

    // 积分分项
    ctx.font = 'bold 28px sans-serif'
    ctx.fillStyle = '#4a2810'
    ctx.fillText(`总分 ${R.totalScore}`, cx + cardW / 2, cy + 370)
    ctx.font = '20px sans-serif'
    ctx.fillStyle = '#7a5c34'
    ctx.fillText(`灌溉分 ${R.irrigateScore}  时间分 ${R.timeScore}  速通分 ${R.speedScore}`, cx + cardW / 2, cy + 410)

    // 挑战
    if (state.level.challenge) {
      ctx.fillStyle = R.challengePassed ? '#2d8a4a' : '#d24532'
      ctx.font = 'bold 22px sans-serif'
      const chalLabel = state.level.challenge.label
      const chalResult = R.challengePassed ? '✓ 达成' : '✗ 未达成'
      ctx.fillText(`挑战「${chalLabel}」${chalResult}`, cx + cardW / 2, cy + 460)
    }

    // 按钮
    ctx.fillStyle = '#3aa0e0'
    roundRect(ctx, cx + 40, cy + 500, cardW - 80, 70, 10); ctx.fill()
    ctx.fillStyle = '#fff'
    ctx.font = 'bold 28px sans-serif'
    ctx.fillText('再来一局', cx + cardW / 2, cy + 545)

    ctx.textAlign = 'left'

    // 点击区域（由 engine.input 处理）
    state.resultModalRect = { x: cx + 40, y: cy + 500, w: cardW - 80, h: 70 }
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + w - r, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + r)
  ctx.lineTo(x + w, y + h - r)
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  ctx.lineTo(x + r, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - r)
  ctx.lineTo(x, y + r)
  ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
}

function formatTime(sec) {
  sec = Math.max(0, Math.floor(sec))
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${m}:${s.toString().padStart(2, '0')}`
}

module.exports = { Renderer, DESIGN_W, DESIGN_H, formatTime }
