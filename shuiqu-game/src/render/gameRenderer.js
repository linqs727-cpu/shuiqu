// ============================================================
// GameRenderer —— 全部界面 Canvas 2D 绘制（390 宽竖屏基准）
// 布局/配色/字号严格对照 layout_reference.json 与 demo_original_css.css
// 素材全部来自素材包 PNG（nearest-neighbor，不插值模糊）
// ============================================================
const {
  PIPES, PIPE_BY_MASK, ROLES, ITEMS, LEVELS, NAMES, ECONOMY, TERRAINS,
  REPAIR_CONFIG, MASKS, rotateMask, HOME_CONFIG, HOME_STORY,
} = require('../config')
const ui = require('./uiKit')
const { createScenePainter, sceneGeometry } = require('./scenePainter')
const { createVillageRenderer } = require('./village_renderer')

const DESIGN_W = 390
const COLORS = {
  forest: '#243c2d', deep: '#182e22', grass: '#798948', paper: '#f5e2b6',
  cream: '#fff1cf', ink: '#4a3526', gold: '#e8bd62', wood: '#81502e', muted: '#947858',
}

function pad2(n) { return String(n).padStart(2, '0') }

class GameRenderer {
  constructor(canvas, images) {
    this.canvas = canvas
    this.ctx = canvas.getContext('2d')
    this.ctx.imageSmoothingEnabled = false
    this.images = images
    this.hits = []
    this.ghost = null
    this.scale = 1
    this.offsetX = 0
    this.pixelRatio = 1
    this.totalH = 845
    this.safeTop = 0
    this.layout = null
    this.scenePainter = null
    this.baseCanvas = null
    this.sceneBaseKey = ''
    this.villageCanvas = null
    this.villageKey = ''
    this.villageRenderer = null
  }

  createOffscreen(w, h) {
    let c
    if (typeof wx !== 'undefined' && wx.createCanvas) c = wx.createCanvas()
    else if (typeof document !== 'undefined') c = document.createElement('canvas')
    else return null
    c.width = w
    c.height = h
    return c
  }

  resize(screenW, screenH, pixelRatio, safeTopCss) {
    this.pixelRatio = pixelRatio || 1
    const sc = Math.min(screenW / DESIGN_W, screenH / 647)
    this.scale = sc
    this.offsetX = Math.max(0, (screenW - DESIGN_W * sc) / 2)
    this.totalH = screenH / sc
    this.safeTop = (safeTopCss || 0) / sc
    this.canvas.width = Math.round(screenW * this.pixelRatio)
    this.canvas.height = Math.round(screenH * this.pixelRatio)
  }

  toLogical(clientX, clientY) {
    return {
      x: (clientX - this.offsetX) / this.scale,
      y: clientY / this.scale,
    }
  }

  addHit(id, x, y, w, h) {
    this.hits.push({ id, x, y, w, h })
  }

  findHit(lx, ly) {
    for (let i = this.hits.length - 1; i >= 0; i--) {
      const h = this.hits[i]
      if (lx >= h.x && lx <= h.x + h.w && ly >= h.y && ly <= h.y + h.h) return h
    }
    return null
  }

  computeLayout(state) {
    const safeTop = this.safeTop
    const totalH = this.totalH
    const HUD_H = 132
    const DIALOG_H = 39
    // 应急救援维修时底部切换为独立维修面板（6列×2行形状 + 确认/完成）
    const DOCK_H = state.repair ? 170 : 80
    const dockY = totalH - DOCK_H
    const dialogueY = dockY - DIALOG_H
    const sceneY = safeTop + HUD_H
    const sceneH = Math.max(260, dialogueY - sceneY)

    const n = state.level.n
    const baseH = Math.max(264, Math.min(450, Math.round(sceneH * 260 / 390)))
    const geo = sceneGeometry(state.level, baseH)
    const Hsc = geo.height
    const tile = geo.tileSize
    const boardW = geo.boardWidth
    const boardX = geo.boardX
    const boardY = geo.boardY

    return {
      W: DESIGN_W, H: totalH, safeTop,
      hud: { x: 0, y: safeTop, w: 390, h: HUD_H },
      scene: {
        x: 0, y: sceneY, w: 390, h: sceneH,
        logicalW: 260, logicalH: Hsc,
        scaleX: 390 / 260, scaleY: sceneH / Hsc,
        n, tile, boardW, boardX, boardY, geo,
      },
      dialogue: { x: 0, y: dialogueY, w: 390, h: DIALOG_H },
      dock: { x: 0, y: dockY, w: 390, h: DOCK_H },
    }
  }

  // ====================== 主绘制 ======================
  draw(session, now) {
    const ctx = this.ctx
    const s = session.state
    if (!s) return
    this.hits = []

    const L = this.layout = this.computeLayout(s)

    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.imageSmoothingEnabled = false
    ctx.globalAlpha = 1
    ctx.fillStyle = '#253c2c'
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height)

    const k = this.pixelRatio * this.scale
    ctx.setTransform(k, 0, 0, k, this.pixelRatio * this.offsetX, 0)

    if (session.homeActive) {
      this.drawHome(ctx, session, L, now)
      if (s.overlay) this.drawOverlay(ctx, session, L, now)
      return
    }

    this.drawHud(ctx, s, L, now)
    this.drawScene(ctx, session, L, now)
    this.drawDialogue(ctx, s, L)
    if (s.repair) this.drawRepairDock(ctx, session, L, now)
    else this.drawDock(ctx, s, L)
    // 设置「减少动效」时关闭撤回飞回等装饰动效（规则与水流结果不变）
    if (!session.meta.reduceMotion) this.drawUndoFx(ctx, s, L, now)

    if (s.overlay) this.drawOverlay(ctx, session, L, now)
    if (this.ghost && this.ghost.mask) this.drawGhost(ctx, this.ghost)
  }

  // ====================== 村庄首页（Demo17） ======================
  ensureVillage(irrigated) {
    const key = irrigated ? 'irr' : 'dry'
    if (this.villageKey === key && this.villageCanvas) return this.villageCanvas
    if (!this.villageCanvas) this.villageCanvas = this.createOffscreen(320, 500)
    if (!this.villageCanvas) return null
    const vctx = this.villageCanvas.getContext('2d')
    vctx.setTransform(1, 0, 0, 1, 0, 0)
    vctx.imageSmoothingEnabled = false
    vctx.clearRect(0, 0, 320, 500)
    if (!this.villageRenderer) {
      this.villageRenderer = createVillageRenderer(this.images)
    }
    this.villageRenderer.paintVillage(vctx, irrigated)
    this.villageKey = key
    return this.villageCanvas
  }

  // 横排文字逐字绘制（支持字距与多层像素阴影）
  drawSpacedText(ctx, text, x, y, opts = {}) {
    const size = opts.size || 16
    const spacing = opts.letterSpacing || 0
    const weight = opts.weight || 900
    ctx.save()
    ctx.font = weight + ' ' + size + 'px "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif'
    ctx.textBaseline = opts.baseline || 'middle'
    ctx.textAlign = 'left'
    const chars = Array.from(text)
    let total = 0
    const widths = []
    for (const ch of chars) {
      const w = ctx.measureText(ch).width
      widths.push(w)
      total += w
    }
    total += spacing * Math.max(0, chars.length - 1)
    let startX = x
    if (opts.align === 'center') startX = x - total / 2
    else if (opts.align === 'right') startX = x - total
    const passes = opts.shadows && opts.shadows.length ? opts.shadows : []
    for (const ps of passes) {
      ctx.fillStyle = ps.color
      let px = startX + (ps.x || 0)
      for (let i = 0; i < chars.length; i++) {
        ctx.fillText(chars[i], px, y + (ps.y || 0))
        px += widths[i] + spacing
      }
    }
    if (opts.fill !== false) {
      ctx.fillStyle = opts.color || '#fff0c4'
      let px = startX
      for (let i = 0; i < chars.length; i++) {
        ctx.fillText(chars[i], px, y)
        px += widths[i] + spacing
      }
    }
    ctx.restore()
    return total
  }

  // 村庄热点标签：羊皮纸小按钮（普通 / 排行 / 水井 / 未解锁），可带锁或数量徽标
  drawHomeHotspot(ctx, id, rect, text, opts = {}) {
    this.addHit(id, rect.x, rect.y, rect.w, rect.h)
    const imgs = this.images
    const styles = {
      normal: { bg: '#e4c28a', border: '#795332', hi: '#f7dda7', lo: '#bc945b', shadow: '#4b4f32', color: '#543720', ts: '#f5dfb0', badgeBg: '#cba877', badgeBorder: '#a98553', badgeColor: '#705330' },
      rank: { bg: '#e8ca87', border: '#956a35', hi: '#f9e1aa', lo: '#c6a05d', shadow: '#4b4f32', color: '#543720', ts: '#f5dfb0', badgeBg: '#cba877', badgeBorder: '#a98553', badgeColor: '#705330' },
      well: { bg: '#e2d2a5', border: '#866a40', hi: '#f4e6bd', lo: '#bda679', shadow: '#4b4f32', color: '#543720', ts: '#f5dfb0', badgeBg: '#547648', badgeBorder: '#41663a', badgeColor: '#fff1ce' },
      locked: { bg: '#ccb78b', border: '#897747', hi: '#e8d6a5', lo: '#ac9870', shadow: '#4b4f32', color: '#6f6040', ts: null, badgeBg: null, badgeBorder: null, badgeColor: '#6f6040' },
    }
    const st = styles[opts.style] || styles.normal
    ctx.save()
    ctx.font = '900 12px "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif'
    const textW = ctx.measureText(text).width
    let badgeText = opts.badgeText || ''
    let badgeW = 0
    let badgeIsLock = false
    if (badgeText === 'lock') {
      badgeIsLock = true
      badgeW = 9
    } else if (badgeText) {
      ctx.font = '700 10px "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif'
      badgeW = Math.ceil(ctx.measureText(badgeText).width) + 6
    }
    const innerW = Math.ceil(textW) + (badgeW ? 4 + badgeW : 0)
    const boxW = Math.max(70, innerW + 16)
    const boxH = 28
    const cx = Math.round(rect.x + rect.w / 2)
    let boxX = Math.round(cx - boxW / 2)
    if (opts.screenW) boxX = Math.max(6, Math.min(opts.screenW - boxW - 6, boxX))
    const boxY = Math.round(rect.y + rect.h - boxH)

    // 投影 + 外框 + 内底色 + 上沿高光 / 下沿暗边（还原原型像素按钮）
    ctx.fillStyle = st.shadow
    ctx.fillRect(boxX, boxY + 2, boxW, boxH)
    ctx.fillStyle = st.border
    ctx.fillRect(boxX, boxY, boxW, boxH)
    ctx.fillStyle = st.bg
    ctx.fillRect(boxX + 2, boxY + 2, boxW - 4, boxH - 4)
    ctx.fillStyle = st.hi
    ctx.fillRect(boxX + 2, boxY + 2, boxW - 4, 2)
    ctx.fillStyle = st.lo
    ctx.fillRect(boxX + 2, boxY + boxH - 4, boxW - 4, 2)

    const left = cx - innerW / 2
    const midY = boxY + boxH / 2
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'left'
    ctx.font = '900 12px "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif'
    if (st.ts) {
      ctx.fillStyle = st.ts
      ctx.fillText(text, Math.round(left) + 1, midY + 1)
    }
    ctx.fillStyle = st.color
    ctx.fillText(text, Math.round(left), midY)

    const badgeX = Math.round(left + textW + 4)
    if (badgeIsLock) {
      this.drawLockIcon(ctx, badgeX, Math.round(midY - 5.5), st.badgeColor)
    } else if (badgeText) {
      ctx.font = '700 10px "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif'
      const bh = 14
      const by = Math.round(midY - bh / 2)
      if (st.badgeBg) {
        ctx.fillStyle = st.badgeBorder
        ctx.fillRect(badgeX, by, badgeW, bh)
        ctx.fillStyle = st.badgeBg
        ctx.fillRect(badgeX + 1, by + 1, badgeW - 2, bh - 2)
      }
      ctx.fillStyle = st.badgeColor
      ctx.textAlign = 'center'
      ctx.fillText(badgeText, badgeX + badgeW / 2, midY + 0.5)
    }
    ctx.restore()
  }

  // 原型底部主按钮：绿色浮雕像素按钮（▶ 标签 → 箭头）
  drawHomeStartButton(ctx, x, y, w, h, label, hitId) {
    const imgs = this.images
    ctx.save()
    ctx.fillStyle = '#442f22'
    ctx.fillRect(x, y + 2, w, h)
    ctx.fillStyle = '#334d31'
    ctx.fillRect(x, y, w, h)
    ctx.fillStyle = '#5c7f4e'
    ctx.fillRect(x + 2, y + 2, w - 4, h - 4)
    ctx.fillStyle = '#a0ad72'
    ctx.fillRect(x + 2, y + 2, w - 4, 2)
    ctx.fillStyle = '#385c3a'
    ctx.fillRect(x + 2, y + h - 5, w - 4, 3)

    const midY = y + h / 2
    // 先量文字宽度（字距 2）
    const size = 20, spacing = 2
    ctx.font = '900 ' + size + 'px "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif'
    const chars = Array.from(label)
    let labelW = 0
    for (const ch of chars) labelW += ctx.measureText(ch).width
    labelW += spacing * Math.max(0, chars.length - 1)
    const iconSize = 17
    const gapIcon = 5
    const groupW = iconSize + gapIcon + labelW
    const gx = Math.round(x + w / 2 - groupW / 2)
    if (imgs.icon_play) {
      ui.drawContain(ctx, imgs.icon_play, gx, Math.round(midY - iconSize / 2), iconSize, iconSize)
    } else {
      ctx.fillStyle = '#fff0c8'
      ctx.beginPath()
      ctx.moveTo(gx + 2, midY - 6)
      ctx.lineTo(gx + 12, midY)
      ctx.lineTo(gx + 2, midY + 6)
      ctx.closePath()
      ctx.fill()
    }
    this.drawSpacedText(ctx, label, gx + iconSize + gapIcon, midY, {
      size, weight: 900, letterSpacing: spacing, color: '#fff0c8',
      shadows: [{ x: 1, y: 2, color: '#3b5233' }],
    })
    if (imgs.icon_next) {
      ui.drawContain(ctx, imgs.icon_next, x + w - 14 - 18, Math.round(midY - 9), 18, 18)
    } else {
      this.drawSpacedText(ctx, '›', x + w - 13, midY - 2, {
        size: 25, weight: 900, align: 'right', color: '#ead5a1',
        shadows: [{ x: 1, y: 2, color: '#3b5233' }],
      })
    }
    ctx.restore()
    this.addHit(hitId, x, y, w, h + 2)
  }

  // ====================== 村庄首页（还原原型布局与按钮/顶部样式） ======================
  drawHome(ctx, session, L, now) {
    const imgs = this.images
    const W = L.W, H = L.H
    const safeTop = L.safeTop || 0
    const summary = session.homeSummary()
    const taught = summary.taught
    const freeCount = session.adsAvailable() ? summary.freeCount : 0
    const showWell = taught && freeCount > 0

    // 1. 村庄地图全屏铺满（cover，保持 320×500 比例居中裁切）
    ctx.fillStyle = '#627b46'
    ctx.fillRect(0, 0, W, H)
    const mapScale = Math.max(W / 320, H / 500)
    const mapW = 320 * mapScale
    const mapH = 500 * mapScale
    const offX = (W - mapW) / 2
    const offY = (H - mapH) / 2
    const vc = this.ensureVillage(summary.cleared > 0)
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, 0, W, H)
    ctx.clip()
    ctx.imageSmoothingEnabled = false
    if (vc) {
      ctx.drawImage(vc, 0, 0, 320, 500, offX, offY, mapW, mapH)
    } else {
      ui.drawCover(ctx, summary.cleared > 0 ? imgs.village_irrigated : imgs.village_dry, offX, offY, mapW, mapH, 0.1)
    }
    ctx.restore()

    // 2. 渐变暗角（顶部与底部）
    const vg = ctx.createLinearGradient(0, 0, 0, H)
    vg.addColorStop(0, 'rgba(23,47,34,0.376)')
    vg.addColorStop(0.17, 'rgba(41,59,33,0.157)')
    vg.addColorStop(0.25, 'rgba(0,0,0,0)')
    vg.addColorStop(0.70, 'rgba(0,0,0,0)')
    vg.addColorStop(0.85, 'rgba(38,61,35,0.188)')
    vg.addColorStop(1, 'rgba(22,44,36,0.439)')
    ctx.fillStyle = vg
    ctx.fillRect(0, 0, W, H)

    // 3. 热点（百分比映射到地图实际显示区域）
    const hs = HOME_CONFIG.hotspots
    const rectOf = (cfg) => ({
      x: offX + cfg.x * mapW,
      y: offY + cfg.y * mapH,
      w: cfg.w * mapW,
      h: cfg.h * mapH,
    })
    this.drawHomeHotspot(ctx, 'homeShop', rectOf(hs.shop), '杂货铺', {
      style: taught ? 'normal' : 'locked',
      badgeText: taught ? '' : 'lock',
      screenW: W,
    })
    this.drawHomeHotspot(ctx, 'homeBag', rectOf(hs.bag), '仓库', {
      style: taught ? 'normal' : 'locked',
      badgeText: taught ? (summary.bagCount + '/' + summary.capacity) : 'lock',
      screenW: W,
    })
    this.drawHomeHotspot(ctx, 'homeFields', rectOf(hs.fields), '农田关卡', { style: 'normal', screenW: W })
    this.drawHomeHotspot(ctx, 'homeRank', rectOf(hs.rank), '排行榜', {
      style: taught ? 'rank' : 'locked',
      badgeText: taught ? '' : 'lock',
      screenW: W,
    })
    if (showWell) {
      this.drawHomeHotspot(ctx, 'homeWell', rectOf(hs.well), '免费补给', {
        style: 'well', badgeText: String(freeCount), screenW: W,
      })
    }

    // 4. 顶部透明栏：头像 + 称号 + 第 1 章 / 金币 / 设置
    const hx = Math.round(W * 0.03)
    const hy = Math.round(safeTop + H * 0.017)
    const face = Math.round(Math.min(40, W * 0.103))
    const role = ROLES[summary.profileRole] || ROLES[0]
    const pic = imgs[role.pic] || imgs.char_shi
    // 头像投影与边框
    ctx.fillStyle = '#273b25'
    ctx.fillRect(hx, hy + 2, face, face)
    ctx.fillStyle = '#b5a16f'
    ctx.fillRect(hx, hy, face, face)
    ctx.save()
    ctx.beginPath()
    ctx.rect(hx + 2, hy + 2, face - 4, face - 4)
    ctx.clip()
    ui.drawCover(ctx, pic, hx + 2, hy + 2, face - 4, face - 4, 0.15)
    ctx.restore()
    ctx.strokeStyle = '#eed3a2'
    ctx.lineWidth = 2
    ctx.strokeRect(hx + 1, hy + 1, face - 2, face - 2)

    const tx = hx + face + 5
    const midHeader = hy + face / 2
    this.drawSpacedText(ctx, '水渠建造者', tx, Math.round(midHeader - 8), {
      size: 12.5, weight: 900, color: '#f1e2bd',
      shadows: [{ x: 1, y: 1, color: '#253720' }, { x: 0, y: 1, color: '#253720' }],
    })
    this.drawSpacedText(ctx, '第 1 章', tx, Math.round(midHeader + 8), {
      size: 10, weight: 700, color: '#e2d9b3',
      shadows: [{ x: 1, y: 1, color: '#253720' }, { x: 0, y: 1, color: '#253720' }],
    })

    // 右上：设置按钮 + 金币牌
    const setSize = 40
    const setX = Math.round(W - W * 0.03 - setSize)
    const setY = hy
    ctx.fillStyle = '#32452c'
    ctx.fillRect(setX, setY + 2, setSize, setSize)
    ctx.fillStyle = '#597047'
    ctx.fillRect(setX, setY, setSize, setSize)
    ctx.fillStyle = '#a4ad70'
    ctx.fillRect(setX + 2, setY + 2, setSize - 4, 2)
    ctx.strokeStyle = '#3a4c2c'
    ctx.lineWidth = 2
    ctx.strokeRect(setX + 1, setY + 1, setSize - 2, setSize - 2)
    if (imgs.icon_gear) {
      ui.drawContain(ctx, imgs.icon_gear, setX + 8, setY + 8, 24, 24)
    } else {
      this.drawSpacedText(ctx, '⚙', setX + setSize / 2, setY + setSize / 2, {
        size: 22, align: 'center', color: '#f2deb0',
      })
    }
    this.addHit('homeSettings', setX, setY, setSize, setSize)

    const goldText = String(summary.gold)
    ctx.save()
    ctx.font = '900 17px "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif'
    const numberW = ctx.measureText(goldText).width
    ctx.restore()
    const coinSize = 17
    const goldW = Math.max(62, Math.ceil(9 + coinSize + 5 + numberW + 9 + 4))
    const goldH = 38
    const goldX = setX - 6 - goldW
    const goldY = hy + 1
    ctx.fillStyle = '#37462d'
    ctx.fillRect(goldX, goldY + 2, goldW, goldH)
    ctx.fillStyle = 'rgba(38,57,39,0.91)'
    ctx.fillRect(goldX, goldY, goldW, goldH)
    ctx.strokeStyle = '#9f9b62'
    ctx.lineWidth = 2
    ctx.strokeRect(goldX + 1, goldY + 1, goldW - 2, goldH - 2)
    if (imgs.icon_coin) ui.drawContain(ctx, imgs.icon_coin, goldX + 9, goldY + (goldH - coinSize) / 2, coinSize, coinSize)
    ctx.save()
    ctx.font = '900 17px "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif'
    ctx.fillStyle = '#f4d38f'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.fillText(goldText, goldX + 9 + coinSize + 5, goldY + goldH / 2 + 1)
    ctx.restore()

    // 5. 居中大标题与「村庄农田」副标题
    const titleSize = Math.max(29, Math.min(43, W * 0.09))
    const titleTop = Math.max(hy + face + 12, Math.round(safeTop + H * 0.103))
    const titleMidY = titleTop + titleSize * 0.56
    this.drawSpacedText(ctx, '水渠大作战', W / 2, titleMidY, {
      size: titleSize, weight: 900, letterSpacing: 4, align: 'center',
      color: '#fff0c4',
      shadows: [
        { x: 0, y: 5, color: '#343d28' },
        { x: 0, y: 3, color: '#72502f' },
        { x: 2, y: 2, color: '#59402c' },
        { x: -1, y: 1, color: '#59402c' },
      ],
    })
    const subText = '村庄农田'
    const subY = Math.round(titleTop + titleSize * 1.12 + 8)
    ctx.save()
    ctx.font = '700 10px "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif'
    const subW = ctx.measureText(subText).width
    ctx.fillStyle = 'rgba(0,0,0,0)'
    ctx.restore()
    this.drawSpacedText(ctx, subText, W / 2, subY, {
      size: 10, weight: 700, align: 'center', color: '#f1e0b3',
      shadows: [{ x: 1, y: 1, color: '#34452a' }],
    })
    const lineY = Math.round(subY + 1)
    const lineGap = 7
    const lineW = 22
    ctx.fillStyle = '#e3bd76'
    ctx.fillRect(Math.round(W / 2 - subW / 2 - lineGap - lineW), lineY, lineW, 1)
    ctx.fillRect(Math.round(W / 2 + subW / 2 + lineGap), lineY, lineW, 1)

    // 6. 底部木牌任务面板
    const px = Math.round(W * 0.10)
    const pw = Math.round(W * 0.80)
    const panelH = 114
    const py = H - Math.round(H * 0.03) - panelH
    // 两侧木销
    ctx.fillStyle = '#bc945b'
    ctx.fillRect(px - 6, py + 8, 3, panelH - 16)
    ctx.fillRect(px + pw + 3, py + 8, 3, panelH - 16)
    ctx.fillStyle = '#8d683e'
    ctx.fillRect(px - 4, py + 8, 1, panelH - 16)
    ctx.fillRect(px + pw + 4, py + 8, 1, panelH - 16)
    // 底部投影 + 外框 + 内底 + 木纹内描边
    ctx.fillStyle = '#465039'
    ctx.fillRect(px, py + 3, pw, panelH)
    ctx.fillStyle = '#503a29'
    ctx.fillRect(px, py, pw, panelH)
    ctx.fillStyle = '#715033'
    ctx.fillRect(px + 3, py + 3, pw - 6, panelH - 6)
    ctx.fillStyle = '#ab8553'
    ctx.fillRect(px + 3, py + 3, pw - 6, 2)
    ctx.fillStyle = '#4e3829'
    ctx.fillRect(px + 3, py + panelH - 5, pw - 6, 2)

    const cx = px + 13
    const cw = pw - 26
    let cy = py + 3 + 8

    // 轨道行：下一关名称 / 星级
    const next = summary.next
    const nextDef = next !== null && next !== undefined ? LEVELS[next] : null
    const railLeft = nextDef ? ('第 ' + pad2(nextDef.id) + ' 关 · ' + nextDef.name) : '章节已完成'
    this.drawSpacedText(ctx, railLeft, cx, cy + 9, {
      size: 13, weight: 900, color: '#f7e2b5', maxWidth: cw - 60,
    })
    this.drawSpacedText(ctx, '★ ' + summary.stars + '/' + summary.maxStars, cx + cw, cy + 9, {
      size: 12, weight: 900, align: 'right', color: '#f5d38a',
    })
    cy += 18
    ctx.fillStyle = '#a38256'
    ctx.fillRect(cx, cy + 1, cw, 1)
    cy += 6

    // 进度行：0 / 3 关 + 进度条 + 上局结算 / 地形预览
    const rowMid = cy + 8
    const progLabel = summary.cleared + ' / ' + summary.total + ' 关'
    this.drawSpacedText(ctx, progLabel, cx, rowMid, { size: 10, weight: 700, color: '#ead4a7' })
    ctx.save()
    ctx.font = '700 10px "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif'
    const progLabelW = ctx.measureText(progLabel).width
    ctx.restore()

    const chipText = summary.hasLastResult ? '上局结算' : '地形预览'
    const chipId = summary.hasLastResult ? 'homeLastResult' : 'homeTerrain'
    ctx.save()
    ctx.font = '700 10px "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif'
    const chipTextW = ctx.measureText(chipText).width
    ctx.restore()
    const chipW = Math.max(42, Math.ceil(chipTextW) + 10)
    const chipH = 15
    const chipX = cx + cw - chipW
    const chipY = Math.round(rowMid - chipH / 2)
    if (summary.hasLastResult) {
      ctx.fillStyle = '#896641'
      ctx.fillRect(chipX, chipY, chipW, chipH)
      this.drawSpacedText(ctx, chipText, chipX + chipW / 2, rowMid, {
        size: 10, weight: 700, align: 'center', color: '#f5deb0',
      })
      ctx.fillStyle = '#f5deb0'
      ctx.fillRect(Math.round(chipX + (chipW - chipTextW) / 2), Math.round(rowMid + 5), Math.round(chipTextW), 1)
    } else {
      ctx.fillStyle = '#5a402c'
      ctx.fillRect(chipX, chipY, chipW, chipH)
      ctx.strokeStyle = '#a38256'
      ctx.lineWidth = 1
      ctx.strokeRect(chipX + 0.5, chipY + 0.5, chipW - 1, chipH - 1)
      this.drawSpacedText(ctx, chipText, chipX + chipW / 2, rowMid, {
        size: 9.5, weight: 700, align: 'center', color: '#f0d9ac',
      })
    }
    this.addHit(chipId, chipX, chipY, chipW, chipH)

    const barX = Math.round(cx + progLabelW + 5)
    const barRight = chipX - 5
    const barW = Math.max(12, barRight - barX)
    const barH = 9
    const barY = Math.round(rowMid - barH / 2)
    ctx.fillStyle = '#ad8956'
    ctx.fillRect(barX, barY, barW, barH)
    ctx.fillStyle = '#503d2c'
    ctx.fillRect(barX + 1, barY + 1, barW - 2, barH - 2)
    ctx.fillStyle = '#422e24'
    ctx.fillRect(barX + 1, barY + 1, barW - 2, 1)
    if (summary.bar > 0) {
      const fw = Math.max(1, Math.round((barW - 2) * Math.min(100, summary.bar) / 100))
      ctx.fillStyle = '#9db76a'
      ctx.fillRect(barX + 1, barY + 1, fw, barH - 2)
      ctx.fillStyle = '#c1d08d'
      ctx.fillRect(barX + 1, barY + 1, fw, 1)
    }
    cy += 16 + 6

    // 主按钮：开始游戏 / 继续闯关（绿色浮雕 + 播放图标 + 右箭头）
    this.drawHomeStartButton(ctx, cx, cy, cw, 43, summary.startLabel, 'homeContinue')

    // 提示消息（面板上方浮现）
    if (summary.message) {
      const msgLines = ui.wrapLines(ctx, summary.message, pw - 16, 11, false).slice(0, 2)
      const boxH = msgLines.length * 15 + 10
      const boxY = py - 4 - boxH
      ctx.fillStyle = 'rgba(66,92,60,0.85)'
      ctx.fillRect(px, boxY, pw, boxH)
      ctx.save()
      ctx.font = '700 11px "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif'
      ctx.fillStyle = '#f2e6bb'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      for (let i = 0; i < msgLines.length; i++) {
        ctx.fillText(msgLines[i], px + pw / 2, boxY + 5 + 7.5 + i * 15)
      }
      ctx.restore()
    }
  }

  // ====================== 顶部 HUD ======================
  drawHud(ctx, s, L, now) {
    const imgs = this.images
    const y0 = L.hud.y
    const role = ROLES[s.role]
    const topY = y0 + 8

    ui.drawSkin(ctx, imgs, 'hud_background', 0, y0)

    // ---- 角色面板 [7,8,135,59]（只读：不提供局内换人入口） ----
    ui.drawSkin(ctx, imgs, 'role_panel', 7, topY)

    const px = 27.5, py = topY + 5.5
    ctx.fillStyle = '#b1976e'
    ctx.fillRect(px, py, 40, 48)
    ui.drawCover(ctx, imgs[role.pic], px + 2, py + 2, 36, 44, 0.18)
    ctx.strokeStyle = '#c7ab76'
    ctx.lineWidth = 2
    ctx.strokeRect(px + 1, py + 1, 38, 46)

    const tx = px + 46
    ui.drawText(ctx, role.name, tx, topY + 20, { size: 13, bold: true, color: COLORS.cream })
    ui.drawText(ctx, role.job, tx, topY + 36, { size: 9, color: '#d1c59a' })

    // ---- 倒计时 [147,8,108,59] ----
    ui.drawSkin(ctx, imgs, 'timer_panel', 147, topY)
    const cxT = 147 + 108 / 2
    const repairMode = !!s.repair
    if (repairMode) {
      ctx.save()
      ctx.fillStyle = 'rgba(37,60,43,0.38)'
      ctx.fillRect(150, topY + 3, 102, 50)
      ctx.strokeStyle = '#d4b574'
      ctx.lineWidth = 1
      ctx.strokeRect(150.5, topY + 3.5, 101, 49)
      ctx.restore()
    }
    ui.drawSpacedText(ctx, repairMode ? '维修 · 计时暂停' : '剩余时间', cxT, topY + 13, {
      size: repairMode ? 8.5 : 10, color: repairMode ? '#f6d780' : '#d9d6a7',
    }, repairMode ? 1 : 2)
    const timeText = (() => {
      const t = Math.max(0, Math.ceil(s.remaining))
      return pad2(Math.floor(t / 60)) + ':' + pad2(t % 60)
    })()
    const urgent = s.remaining <= 15 && !s.ended && !s.flowing && !repairMode
    ui.drawText(ctx, timeText, cxT, topY + 35, {
      size: 27, bold: true, color: urgent ? '#ffc176' : '#fff0b9', align: 'center',
      shadow: { x: 2, y: 2, color: '#111e14' },
    })

    // ---- 技能面板 [260,8,123,59] ----
    const isMarket = role.id === 'market'
    const skillActive = !!(s.mode && s.mode.kind === 'skill')
    const skillUsed = s.skillUsed && !(isMarket && s.stash != null)
    const skillSkin = skillActive ? 'skill_panel_active' : (skillUsed ? 'skill_panel_used' : 'skill_panel')
    ui.drawSkin(ctx, imgs, skillSkin, 260, topY)
    if (!repairMode) this.addHit('skill', 260, topY, 123, 59)

    ui.drawContain(ctx, imgs[role.icon], 279, topY + 12.5, 34, 34)
    const skillName = role.skill
    const skillCount = isMarket
      ? (s.stash != null ? '点击取回' : ((s.stashCycle || s.skillUsed) ? '已使用' : '剩余 1 次'))
      : (s.skillUsed ? '已使用' : '剩余 1 次')
    ui.drawText(ctx, skillName, 319, topY + 21, { size: 13, bold: true, color: COLORS.cream })
    ui.drawText(ctx, skillCount, 319, topY + 36, { size: 9, color: '#d1c59a' })

    // 阿市独立暂存槽：仅该角色显示（空槽“可暂存” / 存入显示组件与“取回” / 取回后“已使用”）
    if (isMarket) {
      const bx = 260 + 123 - 3 - 23
      const by = topY + 59 - 2 - 23
      ui.drawSkin(ctx, imgs, 'stash_preview_slot', bx, by)
      if (s.stash != null) {
        const pid = PIPES[s.stash.mask] ? PIPES[s.stash.mask].id : null
        if (pid) ui.drawContain(ctx, imgs['hand_' + pid], bx + 3, by + 3, 17, 17)
      } else {
        const label = (s.stashCycle || s.skillUsed) ? '已使用' : '可暂存'
        ui.drawText(ctx, label, bx + 11.5, by + 11.5, {
          size: 6, bold: true, color: '#624322', align: 'center', maxWidth: 21,
        })
      }
    }

    // ---- 道具栏 [y=73, 高 49] ----
    const rowY = y0 + 73
    ui.drawText(ctx, '道', 13, rowY + 15, { size: 10, color: '#cfc9a4', align: 'center' })
    ui.drawText(ctx, '具', 13, rowY + 28, { size: 10, color: '#cfc9a4', align: 'center' })

    // 真实背包 6 槽：前 bagCapacity 格可用（空位/道具），其后为未扩容锁位
    const itemsX = 23
    const itemsW = 360
    const gap = 3
    const slotW = (itemsW - gap * 5) / 6
    const capacity = s.bagCapacity != null ? s.bagCapacity : ECONOMY.initialBagCapacity
    for (let i = 0; i < ECONOMY.maxBagCapacity; i++) {
      const sx = itemsX + i * (slotW + gap)
      const sy = rowY
      const locked = i >= capacity
      const id = locked ? null : (s.bag ? s.bag[i] : null)
      const item = id ? ITEMS.find(it => it.id === id) : null
      const active = !!(s.mode && s.mode.kind === 'item' && s.mode.slot === i)
      const usedLimit = !!(item && item.once && s.used && s.used[item.id] > 0)
      const disabled = locked || !item || usedLimit || s.ended || s.flowing || repairMode
      const skin = active ? 'item_slot_active' : (disabled ? 'item_slot_disabled' : 'item_slot')
      ui.drawSkin(ctx, imgs, skin, sx, sy, { w: slotW, h: 49 })

      const icx = sx + slotW / 2
      if (locked) {
        this.drawLockIcon(ctx, icx - 4.5, sy + 14, '#b8ac8c')
        ui.drawText(ctx, '未扩容', icx, sy + 40.5, { size: 8, color: '#c9bd9a', align: 'center', maxWidth: slotW - 2 })
      } else if (!item) {
        ui.drawText(ctx, '+', icx, sy + 21, { size: 20, bold: true, color: '#8d8062', align: 'center' })
        ui.drawText(ctx, '空位', icx, sy + 40.5, { size: 9, color: '#d4c7a2', align: 'center' })
      } else {
        ui.drawContain(ctx, imgs[item.icon], icx - 16, sy + 4, 32, 31)
        if (usedLimit) {
          ctx.save()
          ctx.globalAlpha = 0.35
          ctx.fillStyle = '#243c2d'
          ctx.fillRect(sx + 2, sy + 2, slotW - 4, 34)
          ctx.restore()
        }
        ui.drawText(ctx, item.name, icx, sy + 40.5, {
          size: item.name.length > 3 ? 8 : 9, color: '#f6deb0', align: 'center', maxWidth: slotW - 2,
        })
        if (usedLimit) {
          const qx = sx + slotW - 1 - 14
          const qy = sy + 1
          ui.drawSkin(ctx, imgs, 'quantity_badge', qx, qy)
          ui.drawText(ctx, '限用', qx + 7, qy + 8, {
            size: 7, bold: true, color: '#44301f', align: 'center', maxWidth: 13,
          })
        }
      }

      if (item && !locked && !usedLimit && !s.ended && !s.flowing && !repairMode) {
        this.addHit('bag:' + i, sx, sy, slotW, 49)
      }
    }
  }

  // ====================== 场景 ======================
  ensureSceneBase(s, Hsc) {
    const cacheKey = s.index + ':' + Hsc
    if (this.sceneBaseKey === cacheKey && this.baseCanvas) return
    if (!this.baseCanvas) {
      this.baseCanvas = this.createOffscreen(260, Hsc)
      if (!this.baseCanvas) return
      this.scenePainter = createScenePainter({ baseCanvas: this.baseCanvas, imageMap: this.images })
    }
    if (!this.scenePainter) return
    this.scenePainter.prepareBase(s, Hsc)
    this.sceneBaseKey = cacheKey
  }

  drawScene(ctx, session, L, now) {
    const s = session.state
    const imgs = this.images
    const S = L.scene
    const n = S.n, tile = S.tile, boardX = S.boardX, boardY = S.boardY

    ctx.save()
    ctx.beginPath()
    ctx.rect(S.x, S.y, S.w, S.h)
    ctx.clip()
    ctx.translate(0, S.y)
    ctx.save()
    ctx.scale(S.scaleX, S.scaleY)

    // 1) 第20版十关差异化场景：底图按关卡/高度缓存；动态田格、管件、水流、地形预览
    this.ensureSceneBase(s, S.logicalH)
    if (this.scenePainter) this.scenePainter.paint(ctx, s, now)

    // 2) 技能十字金色标识（叠加在动态管件之上）
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const k = r + ',' + c
        const p = s.pipes[k]
        if (!p || p.source !== 'skill') continue
        const x = boardX + c * tile
        const y = boardY + r * tile
        ctx.save()
        ctx.strokeStyle = '#ffd76a'
        ctx.lineWidth = Math.max(1.5, tile / 16)
        ctx.strokeRect(x + 1.5, y + 1.5, tile - 3, tile - 3)
        const fs = Math.max(5, Math.round(tile / 5))
        ctx.fillStyle = 'rgba(103,69,44,0.92)'
        ctx.fillRect(x + 1, y + 1, fs * 2 + 2, fs + 3)
        ui.drawText(ctx, '技能', x + 2, y + 1 + (fs + 3) / 2, { size: fs, bold: true, color: '#ffe8a3' })
        ctx.restore()
      }
    }

    // 3) 撤回标记 / 指南针提示 / 教学高亮（进行中且未进入目标模式/维修模式）
    const inRepair = !!s.repair
    const inPlay = !s.mode && !s.ended && !s.flowing && !s.overlay && !inRepair
    if (inPlay && s.last && session.canUndo(s.last.k)) {
      const parts = s.last.k.split(',')
      const lx = boardX + Number(parts[1]) * tile
      const ly = boardY + Number(parts[0]) * tile
      // 只认最后放置的一件：细黄色四角；首关撤回教学额外显示会闪动的 ↶
      let cornerAlpha = 1
      if (s.tutorialStep === 1) {
        cornerAlpha = 0.75 + 0.25 * Math.sin((now || 0) / 160)
      }
      this.drawCornerMarks(ctx, lx, ly, tile, '#ffe066', cornerAlpha)
      if (s.tutorialStep === 1) {
        const sz = Math.max(10, Math.min(16, Math.round(tile * 0.42)))
        const pulse = 0.55 + 0.45 * (0.5 + 0.5 * Math.sin((now || 0) / 160))
        ctx.save()
        ctx.globalAlpha = pulse
        ui.drawContain(ctx, imgs.icon_teaching_undo, lx + tile - sz - 1, ly + 1, sz, sz)
        ctx.restore()
      }
    }
    if (inPlay && s.hint) {
      const parts = String(s.hint).split(',')
      const hx = boardX + Number(parts[1]) * tile
      const hy = boardY + Number(parts[0]) * tile
      const pulse = 0.5 + 0.5 * (0.5 + 0.5 * Math.sin((now || 0) / 190))
      ctx.save()
      ctx.fillStyle = 'rgba(99,224,207,' + (0.10 + 0.10 * pulse).toFixed(3) + ')'
      ctx.fillRect(hx + 1, hy + 1, tile - 2, tile - 2)
      ctx.restore()
      this.drawCornerMarks(ctx, hx, hy, tile, '#63e0cf', 0.65 + 0.35 * pulse)
    }

    // 4.4) 应急救援维修叠层：可修复件描边 / 推荐位置黄框 / 选中位置青框
    if (inRepair && !s.overlay) {
      const rep = s.repair
      const pulse = 0.5 + 0.5 * (0.5 + 0.5 * Math.sin((now || 0) / 210))
      // 可维修的自铺件：细金线提示（预置件不标记）
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          const k = r + ',' + c
          const p = s.pipes[k]
          if (!p || !session.selfPipe(p)) continue
          const x = boardX + c * tile
          const y = boardY + r * tile
          ctx.save()
          ctx.strokeStyle = 'rgba(213,190,117,0.55)'
          ctx.lineWidth = 1
          ctx.strokeRect(x + 1.5, y + 1.5, tile - 3, tile - 3)
          ctx.restore()
        }
      }
      // 推荐位置：黄色闪烁粗框（最多 3 处）
      if (rep.left > 0 && Array.isArray(rep.hints)) {
        for (const hint of rep.hints) {
          const parts = String(hint.k).split(',')
          const hx = boardX + Number(parts[1]) * tile
          const hy = boardY + Number(parts[0]) * tile
          ctx.save()
          ctx.globalAlpha = 0.55 + 0.45 * pulse
          ctx.strokeStyle = '#ffe28a'
          ctx.lineWidth = Math.max(2, tile * 0.12)
          ctx.strokeRect(hx + 2, hy + 2, tile - 4, tile - 4)
          ctx.restore()
          this.drawCornerMarks(ctx, hx, hy, tile, '#fff5a6', 0.7 + 0.3 * pulse)
        }
      }
      // 选中自铺件：青蓝色高亮（预览形状由场景绘制器按 repair.mask 显示）
      if (rep.selected) {
        const parts = String(rep.selected).split(',')
        const sx = boardX + Number(parts[1]) * tile
        const sy2 = boardY + Number(parts[0]) * tile
        ctx.save()
        ctx.strokeStyle = '#9fe9ed'
        ctx.lineWidth = Math.max(2, tile * 0.12)
        ctx.strokeRect(sx + 2, sy2 + 2, tile - 4, tile - 4)
        ctx.restore()
        this.drawCornerMarks(ctx, sx, sy2, tile, '#9fe9ed', 1)
      }
    }

    // 4.5) 目标高亮（技能 / 道具选择模式）；爆破类保护物置灰且无效
    if (s.mode && !s.overlay) {
      const blast = s.mode.id === 'bomb' || s.mode.id === 'shi'
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          const k = r + ',' + c
          const x = boardX + c * tile
          const y = boardY + r * tile
          const prot = s.terrain[k] && TERRAINS[s.terrain[k]] && TERRAINS[s.terrain[k]].protected
          if (blast && prot && s.terrain[k] !== 'void') {
            ctx.save()
            ctx.fillStyle = 'rgba(38,48,34,0.42)'
            ctx.fillRect(x, y, tile, tile)
            ctx.strokeStyle = '#b7654b'
            ctx.lineWidth = Math.max(2, tile / 14)
            const m = tile * 0.32
            ctx.beginPath()
            ctx.moveTo(x + m, y + m); ctx.lineTo(x + tile - m, y + tile - m)
            ctx.moveTo(x + tile - m, y + m); ctx.lineTo(x + m, y + tile - m)
            ctx.stroke()
            ctx.restore()
          } else if (s.moveFrom === k) {
            ui.drawImg(ctx, imgs.ui_tile_selected_overlay, x - 2, y - 2, tile + 4, tile + 4)
          } else if (session.eligibleMode(k)) {
            ui.drawImg(ctx, imgs.ui_tile_target_overlay, x - 2, y - 2, tile + 4, tile + 4)
          }
        }
      }
    }

    // 4.6) 第 1 关教学：沿标准解闪烁提示下一个待铺田格（UNDO_GUIDE 时暂停）
    if (s.index === 0 && s.tutorialStep !== 1 && inPlay && s.tutorialRoute) {
      const guideKey = s.tutorialRoute.find(k => !s.pipes[k] && (!s.terrain[k] || s.terrain[k] === 'dry'))
      if (guideKey) {
        const parts = guideKey.split(',')
        const gx = boardX + Number(parts[1]) * tile
        const gy = boardY + Number(parts[0]) * tile
        const pulse = 0.5 + 0.5 * (0.5 + 0.5 * Math.sin((now || 0) / 190))
        ctx.save()
        ctx.globalAlpha = 0.5 + 0.5 * pulse
        ctx.strokeStyle = '#ffe6a0'
        ctx.lineWidth = Math.max(2, tile / 18)
        ctx.strokeRect(gx + 1.5, gy + 1.5, tile - 3, tile - 3)
        ctx.globalAlpha = 0.45 + 0.45 * pulse
        ctx.strokeStyle = '#ffefb5'
        ctx.lineWidth = 1
        const inset = tile >= 40 ? 5 : 4
        ctx.setLineDash(tile >= 40 ? [5, 3] : [3, 2])
        ctx.strokeRect(gx + inset, gy + inset, tile - inset * 2, tile - inset * 2)
        ctx.restore()
      }
    }

    // 结束逻辑缩放（内层 save）与裁剪/Y 位移（外层 save），回到屏幕逻辑坐标
    ctx.restore()
    ctx.restore()

    // 场景按钮（屏幕逻辑坐标）：紧贴道具栏下方，场景左上角 / 右上角
    const sy = S.y + 8
    ui.drawSkin(ctx, imgs, 'level_tag', 8, sy)
    // 与最新 Demo 一致：关卡选择只在结算后开放（标签出现 ▾）
    if (s.ended) this.addHit('stage', 8, sy, 125, 28)
    const stageMain = '第 ' + pad2(s.level.id) + ' 关'
    ui.drawText(ctx, stageMain, 16, sy + 14, {
      size: 11, bold: true, color: '#49331e', shadow: { x: 0, y: 1, color: '#fff3cd' },
    })
    const wMain = ui.measureText(ctx, stageMain, 11, true)
    const subText = s.level.name + (s.index === 0 ? ' · 教学' : '') + (s.ended ? ' ▾' : '')
    const subX = 16 + wMain + 5
    const subMaxW = 8 + 125 - 4 - subX
    let subSize = 10
    while (subSize > 7 && ui.measureText(ctx, subText, subSize, false) > subMaxW) subSize--
    ui.drawText(ctx, subText, subX, sy + 14, {
      size: subSize, color: '#93623d', shadow: { x: 0, y: 1, color: '#fff3cd' }, maxWidth: subMaxW,
    })

    ui.drawSkin(ctx, imgs, 'help_button', 355, sy)
    this.addHit('help', 355, sy, 27, 27)
    ui.drawText(ctx, '?', 355 + 13.5, sy + 13, { size: 16, bold: true, color: '#49331e', align: 'center' })

    // 棋盘格点击区：非农田 void 不响应点击
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (s.terrain[r + ',' + c] === 'void') continue
        const lx = S.x + (boardX + c * tile) * S.scaleX
        const ly = S.y + (boardY + r * tile) * S.scaleY
        this.addHit('cell:' + r + ',' + c, lx, ly, tile * S.scaleX, tile * S.scaleY)
      }
    }
  }

  // 细四角标记（撤回黄色 / 指南针蓝绿色 / 改向预览蓝色），不遮住管口
  drawCornerMarks(ctx, x, y, tile, color, alpha = 1) {
    const inset = Math.max(1.5, tile * 0.07)
    const len = Math.max(5, tile * 0.26)
    const lw = Math.max(1.5, tile / 16)
    ctx.save()
    ctx.globalAlpha *= alpha
    ctx.strokeStyle = color
    ctx.lineWidth = lw
    ctx.lineCap = 'square'
    ctx.beginPath()
    const x0 = x + inset, y0 = y + inset
    const x1 = x + tile - inset, y1 = y + tile - inset
    ctx.moveTo(x0, y0 + len); ctx.lineTo(x0, y0); ctx.lineTo(x0 + len, y0)
    ctx.moveTo(x1 - len, y0); ctx.lineTo(x1, y0); ctx.lineTo(x1, y0 + len)
    ctx.moveTo(x1, y1 - len); ctx.lineTo(x1, y1); ctx.lineTo(x1 - len, y1)
    ctx.moveTo(x0 + len, y1); ctx.lineTo(x0, y1); ctx.lineTo(x0, y1 - len)
    ctx.stroke()
    ctx.restore()
  }

  // 撤回动效：管件约 260ms 弹起飞回当前材料槽，槽位短暂高亮（纯表现层，不影响逻辑）
  drawUndoFx(ctx, s, L, now) {
    const fx = s.lastUndoFx
    if (!fx) return
    const tnow = now || Date.now()
    const age = tnow - fx.at
    if (age < 0 || age > 380) return
    const S = L.scene
    const parts = String(fx.key).split(',')
    const r = Number(parts[0]), c = Number(parts[1])
    const info = PIPES[fx.mask] || PIPE_BY_MASK[fx.mask]
    if (!info) return
    const size = S.tile * S.scaleX
    const fromX = S.x + (S.boardX + c * S.tile) * S.scaleX
    const fromY = S.y + (S.boardY + r * S.tile) * S.scaleY
    const dockY = L.dock.y
    const toX = 5 + 66 / 2 - size / 2
    const toY = dockY + 7 + 59 / 2 - size / 2
    const t = Math.min(1, age / 260)
    const ease = 1 - Math.pow(1 - t, 2)
    const px = fromX + (toX - fromX) * ease
    const py = fromY + (toY - fromY) * ease - Math.sin(Math.PI * t) * 14
    const img = this.images['hand_' + info.id]
    ctx.save()
    if (age > 260) ctx.globalAlpha = Math.max(0, 1 - (age - 260) / 120)
    ui.drawImg(ctx, img, px, py, size, size)
    ctx.restore()
    if (age < 360) {
      ctx.save()
      ctx.globalAlpha = 0.3 + 0.5 * (1 - age / 360)
      ctx.strokeStyle = '#ffe066'
      ctx.lineWidth = 2.5
      ctx.strokeRect(3, dockY + 5, 70, 63)
      ctx.restore()
    }
  }

  // ====================== 对话框 ======================
  drawDialogue(ctx, s, L) {
    const imgs = this.images
    const D = L.dialogue
    const y = D.y
    const role = ROLES[s.role]
    ui.drawSkin(ctx, imgs, 'dialogue_background', 0, y)

    const ax = 8, ay = y + 8
    ui.drawSkin(ctx, imgs, 'speech_avatar_frame', ax, ay)
    ui.drawCover(ctx, imgs[role.pic], ax + 1, ay + 1, 22, 21, 0.15)

    const tx = 8 + 24 + 7
    const maxW = 390 - tx - 10
    let size = 11
    while (size > 8 && ui.measureText(ctx, s.speech, size, true) > maxW) size--
    ui.drawText(ctx, s.speech, tx, y + 19.5, { size, bold: true, color: '#543c27' })
  }

  // ====================== 底部手牌与按钮 ======================
  drawDock(ctx, s, L) {
    const imgs = this.images
    const D = L.dock
    const y = D.y
    ui.drawSkin(ctx, imgs, 'dock_background', 0, y)

    // 当前材料槽 [5,7,66,59]
    ui.drawSkin(ctx, imgs, 'hand_current', 5, y + 7)
    this.addHit('currentSlot', 5, y + 7, 66, 59)
    const curPiece = s.queue[0]
    const curMask = curPiece ? curPiece.mask : null
    if (curMask && PIPES[curMask]) {
      ui.drawImg(ctx, imgs['hand_' + PIPES[curMask].id], 5 + (66 - 37) / 2, y + 7 + 14, 37, 37)
    }
    ui.drawText(ctx, '当前材料', 5 + 33, y + 7 + 51, {
      size: 10, bold: true, color: '#624322', align: 'center',
    })

    // 后续三件预览
    const previewRects = [[74, 18, 53, 48], [130, 18, 53, 48], [186, 18, 53, 48]]
    ui.drawText(ctx, '后续', 74 + 53 / 2, y + 18 - 5, {
      size: 8, bold: true, color: '#3b2e1f', align: 'center',
    })
    for (let j = 0; j < 3; j++) {
      const [sx, sy, sw, sh] = previewRects[j]
      ui.drawSkin(ctx, imgs, 'hand_preview', sx, y + sy)
      const nextPiece = s.queue[j + 1]
      const mask = nextPiece ? nextPiece.mask : null
      if (mask && PIPES[mask]) {
        ui.drawContain(ctx, imgs['hand_' + PIPES[mask].id], sx + (sw - 30) / 2, y + sy + 4, 30, 30)
      }
      ui.drawText(ctx, String(j + 1), sx + sw / 2, y + sy + sh - 7, {
        size: 9, bold: true, color: '#74563a', align: 'center',
      })
    }
    this.addHit('handPreview', 74, y + 18, 165, 48)

    // 弃件（放大，填补原撤销按钮区域）[243,10,67,60]
    const discardX = 243, discardY = y + 10, discardW = 67, discardH = 60
    const discardDisabled = !s.discards || s.ended || s.flowing
    ui.drawSkin(ctx, imgs, discardDisabled ? 'button_discard_disabled' : 'button_discard', discardX, discardY, {
      w: discardW, h: discardH,
    })
    ui.drawContain(ctx, imgs.icon_discard, discardX + (discardW - 28) / 2, discardY + 8, 28, 28)
    const disLabel = '弃件'
    const disNum = String(s.discards)
    const w1 = ui.measureText(ctx, disLabel, 12, true)
    const w2 = ui.measureText(ctx, disNum, 10, true)
    const totalW = w1 + 2 + w2
    const lx = discardX + discardW / 2 - totalW / 2
    ui.drawText(ctx, disLabel, lx, discardY + 46, { size: 12, bold: true, color: '#53371f' })
    ui.drawText(ctx, disNum, lx + w1 + 2, discardY + 46, { size: 10, bold: true, color: '#61452b' })
    this.addHit('discard', discardX, discardY, discardW, discardH)

    // 放水 / 结算（放大）[314,10,71,60]
    const flowX = 314, flowY = y + 10, flowW = 71, flowH = 60
    ui.drawSkin(ctx, imgs, s.flowing ? 'button_water_disabled' : 'button_water', flowX, flowY, {
      w: flowW, h: flowH,
    })
    ui.drawContain(ctx, imgs.icon_water, flowX + (flowW - 24) / 2, flowY + 8, 24, 28)
    const flowLabel = s.ended ? '结算' : (s.flowing ? '引水中' : '放水')
    ui.drawText(ctx, flowLabel, flowX + flowW / 2, flowY + 46, {
      size: 12, bold: true, color: s.flowing ? '#b9d2cc' : '#fff7d7', align: 'center',
    })
    this.addHit('flow', flowX, flowY, flowW, flowH)
  }

  // 应急救援维修面板：临时替换手牌/操作栏；6 列 × 2 行共 11 种固定朝向组件
  drawRepairDock(ctx, session, L, now) {
    const s = session.state
    const rep = s.repair
    if (!rep) return
    const imgs = this.images
    const y = L.dock.y
    const p = rep.selected ? s.pipes[rep.selected] : null
    const valid = rep.left > 0 && !!(p && session.selfPipe(p))
    const hintForCell = rep.selected
      ? (rep.hints || []).find(h => h.k === rep.selected)
      : null
    const hasSelf = Object.keys(s.pipes).some(k => session.selfPipe(s.pipes[k]))

    // 底板
    ctx.fillStyle = '#1a301f'
    ctx.fillRect(0, y, 390, 170)
    ctx.fillStyle = '#3a5136'
    ctx.fillRect(0, y + 2, 390, 166)
    ctx.fillStyle = '#819157'
    ctx.fillRect(0, y, 390, 2)
    ctx.fillStyle = '#a2a76b'
    ctx.fillRect(0, y + 2, 390, 1)
    ctx.fillStyle = '#2b402d'
    ctx.fillRect(8, y + 4, 374, 16)

    // 标题与剩余次数
    ui.drawText(ctx, '应急救援 · 应急维修', 12, y + 12, {
      size: 12.5, bold: true, color: '#ffe1a1',
    })
    ui.drawText(ctx, '剩余替换 ' + rep.left + ' / ' + REPAIR_CONFIG.replacesPerRevive, 378, y + 12, {
      size: 11, bold: true, color: '#ffe788', align: 'right',
    })

    // 操作说明
    let instruction
    if (rep.left <= 0) instruction = '免费维修次数已用完，点击「完成维修」继续铺设。'
    else if (!hasSelf) instruction = '还没有自铺水渠，可直接点击「完成维修」继续铺设。'
    else if (valid) instruction = '已选「' + (NAMES[p.mask] || '') + '」，选择下方新形状预览后确认替换。'
    else if ((rep.hints || []).length) instruction = '黄框为建议维修位置，也可点击其他自铺水渠更换形状。'
    else instruction = '点击任一自铺水渠，再选择下方新形状替换。'
    ui.drawText(ctx, instruction, 10, y + 29, {
      size: 10, color: '#e9ddba', maxWidth: 370,
    })

    // 11 种固定形状（6 列 × 2 行）
    const gap = 4
    const cellW = (390 - 16 - gap * 5) / 6
    const cellH = 27
    const gridY = y + 39
    for (let i = 0; i < MASKS.length; i++) {
      const mask = MASKS[i]
      const info = PIPES[mask]
      const col = i % 6
      const row = Math.floor(i / 6)
      const x = 8 + col * (cellW + gap)
      const cy = gridY + row * (cellH + gap)
      const disabled = !valid || p.mask === mask
      const picked = valid && rep.mask === mask
      const recommended = valid && hintForCell && hintForCell.mask === mask

      ctx.save()
      if (disabled) ctx.globalAlpha = 0.46
      ctx.fillStyle = picked ? '#dfbe76' : '#b38b57'
      ctx.fillRect(x, cy, cellW, cellH)
      ctx.lineWidth = picked ? 2 : 1.5
      ctx.strokeStyle = picked ? '#ffe89b' : '#70502e'
      ctx.strokeRect(x + 0.75, cy + 0.75, cellW - 1.5, cellH - 1.5)
      ctx.fillStyle = picked ? '#f9e5b2' : '#e9c78a'
      ctx.fillRect(x + 2, cy + 2, cellW - 4, 1)
      if (info) ui.drawImg(ctx, imgs['hand_' + info.id], x + 3, cy + 4, 19, 19)
      ui.drawText(ctx, REPAIR_CONFIG.shortNames[mask] || '', x + 21, cy + cellH / 2, {
        size: 9, bold: true, color: '#513722', maxWidth: cellW - 23,
      })
      if (recommended) {
        ctx.fillStyle = '#52774a'
        ctx.fillRect(x + cellW - 13, cy + 1, 12, 11)
        ctx.strokeStyle = '#365331'
        ctx.lineWidth = 1
        ctx.strokeRect(x + cellW - 12.5, cy + 1.5, 11, 10)
        ui.drawText(ctx, '荐', x + cellW - 7, cy + 6.5, {
          size: 7, bold: true, color: '#fff1b7', align: 'center',
        })
      }
      ctx.restore()
      if (!disabled) this.addHit('repairMask:' + mask, x, cy, cellW, cellH)
    }

    // 选中形状的预计收益反馈
    const cand = valid && rep.mask != null ? session.previewRepair() : null
    let fb = '仅替换现有管件，不消耗手牌、道具或技能。'
    let fbColor = '#c9c39f'
    if (cand) {
      if (cand.gain > 0) fb = '预计新连通 +' + cand.gain + ' 格'
      else if (cand.gain < 0) fb = '注意：会减少 ' + (-cand.gain) + ' 格已连通田地'
      else if (cand.added > 0) fb = '可打开 ' + cand.added + ' 个新延伸位置'
      else fb = '已选新形状，确认后生效'
      if (cand.bonus > 0) fb += ' · 连通奖励池'
      if (cand.lost > 0) fb += ' · 损失 ' + cand.lost + ' 格已连通'
      fbColor = (cand.gain < 0 || cand.lost > 0) ? '#ffb08a' : '#f0d68e'
    } else if (valid) {
      fb = '选择下方新形状预览收益，按「确认替换」才生效。'
    }
    ui.drawText(ctx, fb, 10, y + 107, { size: 10, color: fbColor, maxWidth: 372 })

    // 完成维修 / 确认替换
    const finishW = 140
    const confirmW = 390 - 8 - 8 - finishW - 6
    this.drawModalButton(ctx, 'repairFinish', '完成维修', 8, y + 118, finishW, 40, {
      secondary: true, size: 12,
    })
    if (cand) {
      const short = REPAIR_CONFIG.shortNames[cand.mask] || ''
      this.drawModalButton(ctx, 'repairConfirm', '确认替换 · ' + short, 8 + finishW + 6, y + 118, confirmW, 40, {
        size: 12, icon: 'icon_check',
      })
    } else {
      this.drawModalButton(ctx, 'repairNeed',
        !valid ? (rep.left <= 0 ? '本次维修次数已用完' : '请先选择自铺水渠') : '请选择下方新形状',
        8 + finishW + 6, y + 118, confirmW, 40, { disabled: true, size: 11.5 })
    }
  }

  drawGhost(ctx, ghost) {
    const g = ghost
    const info = PIPES[g.mask]
    if (!info) return
    const img = this.images['hand_' + info.id]
    if (!img) return
    ctx.save()
    ctx.globalAlpha = 0.92
    ctx.fillStyle = 'rgba(0,0,0,0.25)'
    ctx.fillRect(g.x - 25, g.y - 23, 54, 54)
    ui.drawImg(ctx, img, g.x - 27, g.y - 27, 54, 54)
    ctx.restore()
  }

  // ====================== 弹窗 ======================
  drawPaperPanel(ctx, x, y, w, h) {
    ctx.fillStyle = 'rgba(0,0,0,0.35)'
    ctx.fillRect(x + 2, y + 8, w, h)
    ctx.fillStyle = '#b68e50'
    ctx.fillRect(x - 2, y - 2, w + 4, h + 4)
    ctx.fillStyle = '#67452c'
    ctx.fillRect(x, y, w, h)
    ctx.fillStyle = '#f0dcb1'
    ctx.fillRect(x + 4, y + 4, w - 8, h - 8)
    ctx.strokeStyle = '#fff0c4'
    ctx.lineWidth = 2
    ctx.strokeRect(x + 6, y + 6, w - 12, h - 12)
  }

  drawModalHead(ctx, title, x, y, contentW) {
    ui.drawText(ctx, title, x, y + 14.5, { size: 21, bold: true, color: '#493323' })
    const cx = x + contentW - 29
    ui.drawSkin(ctx, this.images, 'modal_close', cx, y)
    ui.drawText(ctx, '×', cx + 14.5, y + 13.5, { size: 20, bold: true, color: '#614123', align: 'center' })
    this.addHit('closeModal', cx, y, 29, 29)
    return y + 29 + 12
  }

  drawParagraph(ctx, lines, x, y, size, lineH, color) {
    for (let i = 0; i < lines.length; i++) {
      ui.drawText(ctx, lines[i], x, y + lineH * i + lineH / 2, { size, color })
    }
    return y + lines.length * lineH
  }

  drawOverlay(ctx, session, L, now) {
    const s = session.state
    const type = s.overlay
    const ctx2 = ctx
    ctx2.save()
    ctx2.fillStyle = 'rgba(18,36,24,0.87)'
    ctx2.fillRect(0, 0, L.W, L.H)
    ctx2.restore()
    this.addHit('overlayBg', 0, 0, L.W, L.H)

    if (type === 'prep') this.drawPrepModal(ctx, session, L)
    else if (type === 'levels') this.drawLevelsModal(ctx, session, L)
    else if (type === 'help') this.drawHelpModal(ctx, session, L)
    else if (type === 'result') this.drawResultModal(ctx, session, L)
    else if (type === 'shop') this.drawShopModal(ctx, session, L)
    else if (type === 'intro') this.drawIntroModal(ctx, session, L)
    else if (type === 'settings') this.drawSettingsModal(ctx, session, L)
    else if (type === 'bag') this.drawBagModal(ctx, session, L)
    else if (type === 'homeSupply') this.drawHomeSupplyModal(ctx, session, L)
    else if (type === 'rank') this.drawRankModal(ctx, session, L)
    else if (type === 'revive') this.drawReviveModal(ctx, session, L)
    else if (type === 'supply') this.drawSupplyModal(ctx, session, L)
    else if (type === 'reward-replace') this.drawRewardReplaceModal(ctx, session, L)
    else if (type === 'ad') this.drawAdModal(ctx, session, L)
    if (session.homeActive) {
      // 村庄页面弹窗不拦截背景关闭的仅限剧情/广告/复活
    }
  }

  // 纸面小按钮（新弹窗复用现有皮肤与像素图标）
  drawModalButton(ctx, id, label, x, y, w, h, opts = {}) {
    const imgs = this.images
    const skin = opts.disabled ? 'modal_secondary' : (opts.secondary ? 'modal_secondary' : 'modal_primary')
    ui.drawSkin(ctx, imgs, skin, x, y, { w, h })
    if (opts.icon && imgs[opts.icon]) {
      ui.drawContain(ctx, imgs[opts.icon], x + 8, y + (h - 20) / 2, 20, 20)
    }
    ui.drawText(ctx, label, x + w / 2 + (opts.icon ? 6 : 0), y + h / 2, {
      size: opts.size || 12.5, bold: true,
      color: opts.disabled ? '#9a8164' : (opts.secondary ? '#56371f' : '#fff1d1'),
      align: 'center',
    })
    if (!opts.disabled) this.addHit(id, x, y, w, h)
    return y + h
  }

  // 选槽替换网格：need 件，选中槽高亮；点击命中 hitPrefix + i
  drawSelectableBag(ctx, session, x, y, w, selected, hitPrefix, slotH = 50) {
    const imgs = this.images
    const m = session.meta
    const cap = m.bagCapacity
    const gap = 4
    const slotW = (w - gap * (ECONOMY.maxBagCapacity - 1)) / ECONOMY.maxBagCapacity
    for (let i = 0; i < ECONOMY.maxBagCapacity; i++) {
      const sx = x + i * (slotW + gap)
      const locked = i >= cap
      const id = locked ? null : m.bagSlots[i]
      const item = id ? session.itemById(id) : null
      const sel = selected.includes(i)
      ctx.fillStyle = sel ? '#d7e3b4' : (locked ? '#e6dcc4' : '#f6e7c3')
      ctx.fillRect(sx, y, slotW, slotH)
      ctx.lineWidth = sel ? 2.5 : 1.5
      ctx.strokeStyle = sel ? '#b34a35' : (locked ? '#cbbd9d' : '#b69363')
      ctx.strokeRect(sx + 1, y + 1, slotW - 2, slotH - 2)
      const icx = sx + slotW / 2
      if (locked) {
        this.drawLockIcon(ctx, icx - 4.5, y + slotH / 2 - 7, '#9c8a6d')
      } else if (!item) {
        ui.drawText(ctx, '空', icx, y + slotH / 2, { size: 10, color: '#a08f70', align: 'center' })
      } else {
        ui.drawContain(ctx, imgs[item.icon], icx - 14, y + 4, 28, 24)
        ui.drawText(ctx, item.name, icx, y + slotH - 9, {
          size: item.name.length > 3 ? 7.5 : 9, bold: true, color: sel ? '#8f3522' : '#5f4429',
          align: 'center', maxWidth: slotW - 2,
        })
        if (sel) {
          ui.drawText(ctx, '移除', sx + slotW - 3, y + 9, { size: 7, bold: true, color: '#a33c28', align: 'right' })
        }
        this.addHit(hitPrefix + i, sx, y, slotW, slotH)
      }
    }
    return slotH
  }

  // 公共背包槽位网格：真实槽位（空位 / 道具 / 未扩容锁位 / 单局限用）
  // 返回槽高，供商店与筹备弹窗排版复用
  drawBagGrid(ctx, session, x, y, w, opts = {}) {
    const imgs = this.images
    const m = session.meta
    const s = session.state
    const cap = m.bagCapacity
    const slots = (s && !s.ended && s.bag ? s.bag : m.bagSlots)
    const gap = 4
    const slotW = (w - gap * (ECONOMY.maxBagCapacity - 1)) / ECONOMY.maxBagCapacity
    const slotH = opts.slotH || 54
    for (let i = 0; i < ECONOMY.maxBagCapacity; i++) {
      const sx = x + i * (slotW + gap)
      const locked = i >= cap
      const id = locked ? null : slots[i]
      const item = id ? session.itemById(id) : null
      const active = !!(s && s.mode && s.mode.kind === 'item' && s.mode.slot === i)
      const used = !!(s && item && item.once && s.used && s.used[item.id] > 0)
      // 弹窗纸面风格槽位（明亮底 + 像素描边），与 HUD 深色道具栏区分
      ctx.fillStyle = locked ? '#e6dcc4' : (active ? '#dce5bd' : (used ? '#e1d8c2' : '#f6e7c3'))
      ctx.fillRect(sx, y, slotW, slotH)
      ctx.lineWidth = active ? 2 : 1.5
      ctx.strokeStyle = active ? '#53794c' : (locked ? '#cbbd9d' : '#b69363')
      ctx.strokeRect(sx + 0.75, y + 0.75, slotW - 1.5, slotH - 1.5)
      if (active) {
        ctx.strokeStyle = '#e8bd62'
        ctx.lineWidth = 1
        ctx.strokeRect(sx + 3, y + 3, slotW - 6, slotH - 6)
      }
      const icx = sx + slotW / 2
      if (locked) {
        this.drawLockIcon(ctx, icx - 4.5, y + slotH / 2 - 9, '#9c8a6d')
        ui.drawText(ctx, '未扩容', icx, y + slotH - 10, { size: 8, color: '#8f7d60', align: 'center', maxWidth: slotW - 2 })
      } else if (!item) {
        ui.drawText(ctx, '+', icx, y + slotH / 2 - 4, { size: 18, bold: true, color: '#a08f70', align: 'center' })
        ui.drawText(ctx, '空位', icx, y + slotH - 10, { size: 8, color: '#968465', align: 'center' })
      } else {
        ui.drawContain(ctx, imgs[item.icon], icx - 15, y + 5, 30, 26)
        ui.drawText(ctx, item.name, icx, y + slotH - 10, {
          size: item.name.length > 3 ? 8 : 9.5, bold: true, color: '#5f4429', align: 'center', maxWidth: slotW - 2,
        })
        if (used) {
          ctx.save()
          ctx.globalAlpha = 0.4
          ctx.fillStyle = '#dfd3b8'
          ctx.fillRect(sx + 2, y + 2, slotW - 4, slotH - 4)
          ctx.restore()
        }
        if (item.once) {
          ui.drawText(ctx, used ? '限用' : '限1次', sx + slotW - 3, y + 9, {
            size: 7, bold: true, color: used ? '#9a5a3a' : '#8a6949', align: 'right',
          })
        }
      }
    }
    return slotH
  }

  // 金币小图标（复用像素风，不新增美术）
  drawCoin(ctx, x, y, r = 7) {
    ctx.save()
    ctx.fillStyle = '#7a531f'
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = '#f3cf5c'
    ctx.beginPath(); ctx.arc(x, y, r - 1.6, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = '#fff0a8'
    ctx.fillRect(x - r * 0.32, y - r * 0.45, r * 0.28, r * 0.9)
    ctx.restore()
  }

  modalMetrics(L, contentH) {
    const W = Math.min(L.W - 36, 460)
    const x = (L.W - W) / 2
    const panelH = contentH + 44
    const y = Math.max(10, Math.min((L.H - panelH) / 2, L.H - panelH - 10))
    return { W, x, y, panelH, pad: 22, contentW: W - 44 }
  }

  drawLockIcon(ctx, x, y, color) {
    ctx.save()
    ctx.strokeStyle = color
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.arc(x + 4.5, y + 4, 3, Math.PI, 0)
    ctx.stroke()
    ctx.fillStyle = color
    ctx.fillRect(x, y + 4, 9, 7)
    ctx.restore()
  }

  drawClippedText(ctx, text, x, y, maxW, opts) {
    const size = opts && opts.size != null ? opts.size : 12
    const bold = !!(opts && opts.bold)
    if (ui.measureText(ctx, text, size, bold) <= maxW) {
      ui.drawText(ctx, text, x, y, opts)
      return
    }
    let s = String(text)
    while (s.length > 1 && ui.measureText(ctx, s + '…', size, bold) > maxW) s = s.slice(0, -1)
    ui.drawText(ctx, s + '…', x, y, opts)
  }

  // 关卡筹备弹窗（单页）：选择角色 + 只读真实背包 + 金币，不再分步选道具
  drawPrepModal(ctx, session, L) {
    const p = session.prep
    if (!p) return
    const target = LEVELS[p.targetIndex]
    const imgs = this.images
    const m = session.meta
    const scratch = this.modalMetrics(L, 0)
    const contentW = scratch.contentW
    const title = '第 ' + pad2(target.id) + ' 关 · 筹备'

    const roleCardW = (contentW - 5 * 3) / 4
    const roleCardH = 98
    const roleImgH = 56
    const skillBarH = 44
    const subtitleH = 16
    const sectionH = 18
    const bagH = 54
    const walletH = 24
    const hintH = 14
    const errorH = p.error ? 16 : 0
    const btnH = 40
    const contentH = 41 + subtitleH + sectionH + roleCardH + 6 + skillBarH + 8 + sectionH +
      bagH + 6 + walletH + 2 + hintH + errorH + 4 + btnH

    const M = this.modalMetrics(L, contentH)
    this.drawPaperPanel(ctx, M.x, M.y, M.W, M.panelH)
    this.addHit('modalPanel', M.x, M.y, M.W, M.panelH)

    const cx = M.x + M.pad
    let cy = M.y + M.pad
    cy = this.drawModalHead(ctx, title, cx, cy, contentW)

    // 关卡信息
    ui.drawText(ctx, target.name + ' · ' + target.n + ' × ' + target.n + ' 田地', cx, cy + 7, {
      size: 10, color: '#8a6949',
    })
    cy += subtitleH

    // ---- 选择角色 ----
    ui.drawText(ctx, '选择角色', cx, cy + 9, { size: 13, bold: true, color: '#523b27' })
    ui.drawText(ctx, '开局后不可更换', cx + contentW, cy + 9, { size: 10, color: '#836748', align: 'right' })
    cy += sectionH

    for (let i = 0; i < ROLES.length; i++) {
      const r = ROLES[i]
      const unlocked = session.isRoleUnlocked(i)
      const sel = p.role === i && unlocked
      const cardX = cx + i * (roleCardW + 5)
      const cardY = cy
      ctx.fillStyle = sel ? '#dce5bd' : '#f8e6bf'
      ctx.fillRect(cardX, cardY, roleCardW, roleCardH)
      ctx.lineWidth = 2
      ctx.strokeStyle = sel ? '#67834e' : '#b69363'
      ctx.strokeRect(cardX + 1, cardY + 1, roleCardW - 2, roleCardH - 2)
      if (sel) {
        ctx.strokeStyle = '#e8bd62'
        ctx.lineWidth = 1
        ctx.strokeRect(cardX + 3.5, cardY + 3.5, roleCardW - 7, roleCardH - 7)
      }
      const ix = cardX + 4, iy = cardY + 4, iw = roleCardW - 8, ih = roleImgH
      const grad = ctx.createLinearGradient(0, iy, 0, iy + ih)
      grad.addColorStop(0, '#b8a174')
      grad.addColorStop(1, '#d6b984')
      ctx.fillStyle = grad
      ctx.fillRect(ix, iy, iw, ih)
      ctx.save()
      if (!unlocked) ctx.globalAlpha *= 0.4
      ui.drawCover(ctx, imgs[r.pic], ix, iy, iw, ih, 0.19)
      ctx.restore()
      ui.drawText(ctx, r.name, cardX + roleCardW / 2, iy + ih + 11, {
        size: 12, bold: true, color: unlocked ? '#44311f' : '#8a755c', align: 'center',
      })
      ui.drawText(ctx, r.job, cardX + roleCardW / 2, iy + ih + 24, {
        size: 9, color: unlocked ? '#70563d' : '#8a755c', align: 'center',
      })
      if (!unlocked) {
        this.drawLockIcon(ctx, cardX + roleCardW - 15, cardY + 5, '#8a755c')
      } else if (sel) {
        ctx.fillStyle = '#426b48'
        ctx.fillRect(cardX + roleCardW - 16, cardY + 4, 12, 12)
        ctx.strokeStyle = '#f8e6bf'
        ctx.lineWidth = 1
        ctx.strokeRect(cardX + roleCardW - 15.5, cardY + 4.5, 11, 11)
        ui.drawText(ctx, '✓', cardX + roleCardW - 10, cardY + 10.5, {
          size: 9, bold: true, color: '#fff1d1', align: 'center',
        })
      }
      this.addHit('prepRole:' + i, cardX, cardY, roleCardW, roleCardH)
    }
    cy += roleCardH + 6

    // 技能说明条（随所选角色切换）
    const selectedRole = ROLES[p.role] || ROLES[0]
    ctx.fillStyle = '#e3d4a6'
    ctx.fillRect(cx, cy, contentW, skillBarH)
    ctx.strokeStyle = '#b49765'
    ctx.lineWidth = 1
    ctx.strokeRect(cx + 0.5, cy + 0.5, contentW - 1, skillBarH - 1)
    ui.drawContain(ctx, imgs[selectedRole.icon], cx + 8, cy + (skillBarH - 28) / 2, 28, 28)
    const skillTx = cx + 8 + 28 + 8
    const skillW = contentW - (skillTx - cx) - 8
    ui.drawText(ctx, selectedRole.name + ' · ' + selectedRole.skill, skillTx, cy + 13, {
      size: 11, bold: true, color: '#486546',
    })
    const skillLines = ui.wrapLines(ctx, selectedRole.desc, skillW, 9, false).slice(0, 2)
    this.drawParagraph(ctx, skillLines, skillTx, cy + 21, 9, 11.5, '#6b5239')
    cy += skillBarH + 8

    // ---- 真实背包（只读，全部自动携带） ----
    ui.drawText(ctx, '本关背包', cx, cy + 9, { size: 13, bold: true, color: '#523b27' })
    ui.drawText(ctx, session.bagCount(m.bagSlots) + ' / ' + m.bagCapacity + ' 格', cx + contentW, cy + 9, {
      size: 10, bold: true, color: '#496747', align: 'right',
    })
    cy += sectionH
    this.drawBagGrid(ctx, session, cx, cy, contentW, { slotH: bagH })
    cy += bagH + 6

    // 金币钱包
    ctx.fillStyle = '#efe0b8'
    ctx.fillRect(cx, cy, contentW, walletH - 2)
    ctx.strokeStyle = '#c2a06a'
    ctx.lineWidth = 1
    ctx.strokeRect(cx + 0.5, cy + 0.5, contentW - 1, walletH - 3)
    this.drawCoin(ctx, cx + 12, cy + 11, 7)
    ui.drawText(ctx, '剩余金币', cx + 24, cy + 11, { size: 10, color: '#785a3c' })
    ui.drawText(ctx, String(m.gold) + ' 金币', cx + contentW - 8, cy + 11, {
      size: 12, bold: true, color: '#8a5f1e', align: 'right',
    })
    cy += walletH + 2

    ui.drawText(ctx, '背包即库存，全部自动携带；筹备期间不计时。', cx, cy + 8, { size: 9, color: '#876b49' })
    cy += hintH

    if (p.error) {
      ui.drawText(ctx, p.error, cx, cy + 8, { size: 10, bold: true, color: '#a54a2a' })
      cy += errorH
    }
    cy += 4

    const bw = (contentW - 8) / 2
    ui.drawSkin(ctx, imgs, 'modal_secondary', cx, cy, { w: bw, h: btnH })
    ui.drawText(ctx, '返回商店', cx + bw / 2, cy + btnH / 2, {
      size: 13, bold: true, color: '#56371f', align: 'center',
    })
    this.addHit('prepCancel', cx, cy, bw, btnH)

    ui.drawSkin(ctx, imgs, 'modal_primary', cx + bw + 8, cy, { w: bw, h: btnH })
    ui.drawText(ctx, '开始本关', cx + bw + 8 + bw / 2, cy + btnH / 2, {
      size: 13, bold: true, color: '#fff1d1', align: 'center',
    })
    this.addHit('prepStart', cx + bw + 8, cy, bw, btnH)
  }

  // 村庄杂货铺：真实背包、金币、扩容、七种道具、每日免费补给、赠礼与 Demo 测试金
  drawShopModal(ctx, session, L) {
    const s = session.state
    const shop = session.shopCtx
    if (!s || !shop) return
    const imgs = this.images
    const m = session.meta
    const rt = session.runtime
    const scratch = this.modalMetrics(L, 0)
    const contentW = scratch.contentW
    const adsEnabled = !!rt.features.mockAds
    const taught = session.tutorialDone()
    const pending = session.pendingGifts()

    const headH = 39
    const walletH = 24
    const sectionH = 16
    const bagH = 44
    const expandH = 32
    const freeH = (adsEnabled && taught) ? 38 : 0
    const giftH = (taught && pending.length > 0) ? 34 : 0
    const cardGap = 5
    const cardH = 68
    const cols = 2
    const rows = Math.ceil(ITEMS.length / cols)
    const goodsH = rows * cardH + (rows - 1) * cardGap
    const noticeLines = ui.wrapLines(
      ctx,
      session.shopNotice || '购买后立即写入真实背包；满仓需先使用道具或扩容。',
      contentW, 9, false
    ).slice(0, 2)
    const noticeLH = 11.5
    const noticeH = noticeLines.length * noticeLH + 2
    const tf = rt.testFund
    const testEnabled = !!(rt.features.testFund && tf && tf.enabled)
    const testH = testEnabled ? 26 : 0
    const btnH = 38
    const contentH = headH + walletH + 4 + sectionH + bagH + 4 + expandH + 4 + sectionH +
      freeH + giftH + goodsH + 6 + noticeH + (testEnabled ? testH + 2 : 0) + 4 + btnH

    const M = this.modalMetrics(L, contentH)
    this.drawPaperPanel(ctx, M.x, M.y, M.W, M.panelH)
    this.addHit('modalPanel', M.x, M.y, M.W, M.panelH)

    const cx = M.x + M.pad
    let cy = M.y + M.pad
    cy = this.drawModalHead(ctx, '村庄杂货铺', cx, cy, contentW)

    // 金币钱包
    ctx.fillStyle = '#efe0b8'
    ctx.fillRect(cx, cy, contentW, walletH - 4)
    ctx.strokeStyle = '#c2a06a'
    ctx.lineWidth = 1
    ctx.strokeRect(cx + 0.5, cy + 0.5, contentW - 1, walletH - 5)
    this.drawCoin(ctx, cx + 12, cy + 10, 6.5)
    ui.drawText(ctx, '金币钱包', cx + 23, cy + 10, { size: 10, color: '#785a3c' })
    ui.drawText(ctx, String(m.gold) + ' 金币', cx + contentW - 8, cy + 10, {
      size: 12.5, bold: true, color: '#8a5f1e', align: 'right',
    })
    cy += walletH + 4

    // 我的背包
    ui.drawText(ctx, '我的背包', cx, cy + 8, { size: 12.5, bold: true, color: '#523b27' })
    ui.drawText(ctx, session.bagCount(m.bagSlots) + ' / ' + m.bagCapacity + ' 格', cx + contentW, cy + 8, {
      size: 10, bold: true, color: '#496747', align: 'right',
    })
    cy += sectionH
    this.drawBagGrid(ctx, session, cx, cy, contentW, { slotH: bagH })
    cy += bagH + 4

    // 背包扩容
    ctx.fillStyle = '#efe0b8'
    ctx.fillRect(cx, cy, contentW, expandH - 4)
    ctx.strokeStyle = '#c2a06a'
    ctx.lineWidth = 1
    ctx.strokeRect(cx + 0.5, cy + 0.5, contentW - 1, expandH - 5)
    ui.drawText(ctx, '背包扩容（上限 ' + ECONOMY.maxBagCapacity + ' 格）', cx + 8, cy + 13, {
      size: 10.5, bold: true, color: '#523b27',
    })
    const expandCost = ECONOMY.expandPrices[m.bagCapacity]
    const exBtnW = 88, exBtnH = 22
    const exBtnX = cx + contentW - exBtnW - 6
    const exBtnY = cy + (expandH - 4 - exBtnH) / 2
    if (expandCost) {
      const canExpand = m.gold >= expandCost
      ui.drawSkin(ctx, imgs, canExpand ? 'modal_primary' : 'modal_secondary', exBtnX, exBtnY, { w: exBtnW, h: exBtnH })
      ui.drawText(ctx, expandCost + ' 金币 扩容', exBtnX + exBtnW / 2, exBtnY + exBtnH / 2, {
        size: 9.5, bold: true, color: canExpand ? '#fff1d1' : '#9a8164', align: 'center',
      })
      this.addHit('shopExpand', exBtnX, exBtnY, exBtnW, exBtnH)
    } else {
      ui.drawText(ctx, '已达上限', exBtnX + exBtnW, cy + 13, {
        size: 9.5, bold: true, color: '#8a755c', align: 'right',
      })
    }
    cy += expandH + 4

    // 补给货架标题 + 排行榜入口
    ui.drawText(ctx, '补给货架', cx, cy + 8, { size: 12.5, bold: true, color: '#523b27' })
    if (taught) {
      ui.drawText(ctx, '排行榜 ›', cx + contentW, cy + 8, {
        size: 10.5, bold: true, color: '#5d7a3c', align: 'right',
      })
      this.addHit('shopRank', cx + contentW - 62, cy - 4, 66, 24)
    }
    cy += sectionH

    // 每日免费补给（仅 Demo 模拟广告开启时显示）
    if (freeH > 0) {
      const d = session.ensureDaily()
      const fw = (contentW - 6) / 2
      const ids = ['time', 'cross']
      for (let i = 0; i < ids.length; i++) {
        const id = ids[i]
        const it = session.itemById(id)
        const fx = cx + i * (fw + 6)
        const claimed = (d[session.freeKey(id)] || 0) >= 1
        const unlocked = session.isItemUnlocked(id)
        const can = session.freeEligible(id)
        ctx.fillStyle = can ? '#e3ecc9' : '#e9dcc0'
        ctx.fillRect(fx, cy, fw, freeH - 5)
        ctx.strokeStyle = can ? '#6b8b54' : '#bda983'
        ctx.lineWidth = 1.5
        ctx.strokeRect(fx + 0.75, cy + 0.75, fw - 1.5, freeH - 6.5)
        ctx.save()
        if (!unlocked || claimed) ctx.globalAlpha *= 0.55
        ui.drawContain(ctx, imgs[it.icon], fx + 5, cy + 4, 20, 20)
        ctx.restore()
        ui.drawText(ctx, it.name, fx + 29, cy + 10, { size: 10.5, bold: true, color: '#4d3a25' })
        let sub = '看广告免费领'
        if (claimed) sub = '今日已领取'
        else if (!unlocked) sub = '未解锁'
        else if (!can && !session.adsAvailable()) sub = '今日广告已达上限'
        ui.drawText(ctx, sub, fx + 29, cy + 24, {
          size: 8.5, bold: can, color: can ? '#4d7038' : '#8a755c',
        })
        if (can) this.addHit('dailyFree:' + id, fx, cy, fw, freeH - 5)
      }
      cy += freeH
    }

    // 待领取教学赠礼
    if (giftH > 0) {
      const gw = (contentW - 6) / 2
      ui.drawText(ctx, '赠礼', cx, cy + 14, { size: 10, bold: true, color: '#8a5a32' })
      const startX = cx + 34
      const availW = contentW - 34
      const each = (availW - (pending.length - 1) * 5) / pending.length
      for (let i = 0; i < pending.length; i++) {
        const id = pending[i]
        const it = session.itemById(id)
        const gx = startX + i * (each + 5)
        ctx.fillStyle = '#f3e2b8'
        ctx.fillRect(gx, cy + 2, each, giftH - 8)
        ctx.strokeStyle = '#b69363'
        ctx.lineWidth = 1
        ctx.strokeRect(gx + 0.5, cy + 2.5, each - 1, giftH - 9)
        ctx.save()
        if (m.bagCapacity - session.bagCount(m.bagSlots) <= 0) ctx.globalAlpha *= 1
        ctx.restore()
        ui.drawContain(ctx, imgs[it.icon], gx + 4, cy + 5, 18, 18)
        ui.drawText(ctx, it.name + ' 领取', gx + 25, cy + 14, { size: 9.5, bold: true, color: '#6d4a2a' })
        this.addHit('giftClaim:' + id, gx, cy + 2, each, giftH - 8)
      }
      cy += giftH
    }

    const cardW = (contentW - cardGap) / 2
    const full = session.freeSlot() < 0
    for (let i = 0; i < ITEMS.length; i++) {
      const it = ITEMS[i]
      const price = session.itemPrice(it.id)
      const col = i % cols
      const row = Math.floor(i / cols)
      const cardX = cx + col * (cardW + cardGap)
      const cardY = cy + row * (cardH + cardGap)
      const unlocked = session.isItemUnlocked(it.id)
      const afford = m.gold >= price
      const buyable = unlocked && !full && afford

      ctx.fillStyle = unlocked ? '#f8e6bf' : '#dfd3b8'
      ctx.fillRect(cardX, cardY, cardW, cardH)
      ctx.lineWidth = 1.8
      ctx.strokeStyle = unlocked ? '#b69363' : '#b9aa91'
      ctx.strokeRect(cardX + 1, cardY + 1, cardW - 2, cardH - 2)

      ctx.save()
      if (!unlocked) ctx.globalAlpha *= 0.55
      ui.drawContain(ctx, imgs[it.icon], cardX + 6, cardY + 6, 26, 24)
      ctx.restore()
      ui.drawText(ctx, it.name, cardX + 36, cardY + 13, {
        size: 10.5, bold: true, color: unlocked ? '#44311f' : '#8a755c',
      })
      if (it.once && unlocked) {
        ui.drawText(ctx, '单局限1次', cardX + cardW - 6, cardY + 12, {
          size: 7, bold: true, color: '#9a6a3c', align: 'right',
        })
      }
      this.drawClippedText(ctx, it.desc, cardX + 36, cardY + 26, cardW - 42, {
        size: 8, color: unlocked ? '#795d40' : '#9a8164',
      })

      const barX = cardX + 6, barY = cardY + cardH - 24, barW = cardW - 12, barH = 19
      ctx.fillStyle = buyable ? '#53794c' : '#ded0af'
      ctx.fillRect(barX, barY, barW, barH)
      ctx.strokeStyle = buyable ? '#3d5c3a' : '#c2b08c'
      ctx.lineWidth = 1
      ctx.strokeRect(barX + 0.5, barY + 0.5, barW - 1, barH - 1)
      let label
      if (!unlocked) label = '第 ' + it.unlockFromLevel + ' 关解锁'
      else if (full) label = '背包已满'
      else if (!afford) label = '金币不足 · ' + price
      else label = '购买 · ' + price + ' 金币'
      if (unlocked && !full) this.drawCoin(ctx, barX + 11, barY + barH / 2, 5)
      ui.drawText(ctx, label, barX + (unlocked && !full ? barW / 2 + 5 : barW / 2), barY + barH / 2, {
        size: 9, bold: true, color: buyable ? '#fff7d7' : '#816a4d', align: 'center',
      })
      if (!unlocked) this.drawLockIcon(ctx, cardX + cardW - 16, cardY + 5, '#8a755c')
      this.addHit('shopBuy:' + it.id, cardX, cardY, cardW, cardH)
    }
    cy += goodsH + 6

    // 操作提示
    const noticeTop = cy
    this.drawParagraph(ctx, noticeLines, cx, cy, 9, noticeLH, session.shopNotice ? '#8a5a32' : '#876b49')
    cy = noticeTop + noticeH

    // Demo 测试金（配置开关；正式构建不显示且存档隔离）
    if (testEnabled) {
      ui.drawText(ctx, '测试金仅 Demo 体验，正式版无此入口。', cx, cy + 11, {
        size: 8, color: '#8a755c', maxWidth: contentW - 104,
      })
      const tfW = 96, tfH = 22
      const tfX = cx + contentW - tfW, tfY = cy
      const funded = m.testFunded
      ui.drawSkin(ctx, imgs, funded ? 'modal_secondary' : 'modal_primary', tfX, tfY, { w: tfW, h: tfH })
      ui.drawText(ctx, funded ? '测试金已领取' : ('领取测试金 +' + tf.amount), tfX + tfW / 2, tfY + tfH / 2, {
        size: 9, bold: true, color: funded ? '#9a8164' : '#fff1d1', align: 'center',
      })
      if (!funded) this.addHit('shopTestFund', tfX, tfY, tfW, tfH)
      cy += testH + 2
    }
    cy += 4

    // 底部按钮：左=返回，右=继续
    const bw = (contentW - 8) / 2
    const cancelLabel = shop.from === 'prepare' ? '返回筹备' : (shop.from === 'home' ? '返回村庄' : '返回结算')
    let continueLabel = '下一关筹备'
    if (shop.from === 'prepare') continueLabel = '返回筹备'
    else if (shop.target === null) continueLabel = '选择关卡'
    else if (shop.target === s.index && s.result && s.result.committed && !s.result.passed) continueLabel = '补给后重试'
    else if (shop.from === 'home') continueLabel = '前往第 ' + (shop.target + 1) + ' 关'

    ui.drawSkin(ctx, imgs, 'modal_secondary', cx, cy, { w: bw, h: btnH })
    ui.drawText(ctx, cancelLabel, cx + bw / 2, cy + btnH / 2, {
      size: 12.5, bold: true, color: '#56371f', align: 'center',
    })
    this.addHit('shopCancel', cx, cy, bw, btnH)

    ui.drawSkin(ctx, imgs, 'modal_primary', cx + bw + 8, cy, { w: bw, h: btnH })
    ui.drawText(ctx, continueLabel, cx + bw + 8 + bw / 2, cy + btnH / 2, {
      size: 12.5, bold: true, color: '#fff1d1', align: 'center',
    })
    this.addHit('shopContinue', cx + bw + 8, cy, bw, btnH)
  }

  drawLevelsModal(ctx, session, L) {
    const s = session.state
    const imgs = this.images
    const scratch = this.modalMetrics(L, 0)
    const contentW = scratch.contentW
    const taught = session.tutorialDone()
    const para = '第一章「重建青禾村」共 10 关，各有独立田地结构、水源、地形与场景。完成第 1 关教学后解锁后续；除第 1 关教学外，进入关卡前需先到杂货铺补给并筹备角色（开局后锁定）。'
    const paraLines = ui.wrapLines(ctx, para, contentW, 10.5, false).slice(0, 3)
    const pLH = 10.5 * 1.55
    const paraBlockH = paraLines.length * pLH + 10
    const cols = 2, gapX = 6, gapY = 6
    const cardW = (contentW - gapX) / 2
    const cardH = 64
    const rows = Math.ceil(LEVELS.length / cols)
    const listH = rows * cardH + (rows - 1) * gapY
    const footerH = 40
    const contentH = 39 + 8 + paraBlockH + listH + 12 + footerH
    const M = this.modalMetrics(L, contentH)
    this.drawPaperPanel(ctx, M.x, M.y, M.W, M.panelH)
    this.addHit('modalPanel', M.x, M.y, M.W, M.panelH)

    const cx = M.x + M.pad
    let cy = M.y + M.pad
    cy = this.drawModalHead(ctx, '选择关卡 · 第一章', cx, cy, contentW)
    cy += 4
    cy = this.drawParagraph(ctx, paraLines, cx, cy, 10.5, pLH, '#68503a')
    cy += 6

    for (let i = 0; i < LEVELS.length; i++) {
      const lv = LEVELS[i]
      const col = i % cols
      const row = Math.floor(i / cols)
      const cardX = cx + col * (cardW + gapX)
      const cardY = cy + row * (cardH + gapY)
      const unlocked = session.isLevelUnlocked(i)
      const sel = s.index === i && unlocked
      const best = session.bestOfLevel(i)
      const diff = Math.max(1, Math.min(5, lv.difficulty || 1))
      ui.drawSkin(ctx, imgs, sel ? 'level_card_selected' : 'level_card', cardX, cardY, {
        w: cardW, h: cardH, alpha: unlocked ? 1 : 0.55,
      })
      ui.drawText(ctx, '第 ' + pad2(lv.id) + ' 关 · ' + lv.name, cardX + 10, cardY + 15, {
        size: 12, bold: true, color: sel ? '#fff3d4' : (unlocked ? '#533822' : '#8a755c'),
        maxWidth: cardW - 18,
      })
      ui.drawText(ctx, lv.n + '×' + lv.n + ' · ' + lv.land + '格 · 难度' + '★'.repeat(diff), cardX + 10, cardY + 31, {
        size: 8.5, bold: true, color: sel ? '#f2e7b8' : (unlocked ? '#7b5a36' : '#9a8164'),
        maxWidth: cardW - 18,
      })
      ui.drawText(ctx, unlocked
        ? ((i === 0 ? '教学 · ' : '') + (lv.theme || lv.challenge))
        : '未解锁 · 通关上一关后解锁', cardX + 10, cardY + 47, {
        size: 8.5, color: sel ? '#e6e2c0' : (unlocked ? '#8a6949' : '#9a8164'),
        maxWidth: cardW - 42,
      })
      if (!unlocked) {
        this.drawLockIcon(ctx, cardX + cardW - 20, cardY + 45, '#8a755c')
      } else {
        const starText = best && best.stars > 0 ? '★'.repeat(best.stars) : '›'
        ui.drawText(ctx, starText, cardX + cardW - 9, cardY + 49, {
          size: 10, bold: true, color: best && best.stars > 0 ? (sel ? '#ffe28a' : '#b8893b') : (sel ? '#fff3d4' : '#533822'),
          align: 'right',
        })
      }
      this.addHit('pickLevel:' + i, cardX, cardY, cardW, cardH)
    }
    cy += listH + 12

    const backLabel = session.homeActive ? '返回村庄' : '返回结算'
    if (taught) {
      const bw = (contentW - 8) / 2
      this.drawModalButton(ctx, 'done', backLabel, cx, cy, bw, footerH, { secondary: true })
      this.drawModalButton(ctx, 'levelsRank', '排行榜', cx + bw + 8, cy, bw, footerH, { icon: 'icon_trophy' })
    } else {
      this.drawModalButton(ctx, 'done', backLabel, cx, cy, contentW, footerH, { secondary: true })
    }
  }

  drawHelpModal(ctx, session, L) {
    const s = session.state
    const scratch = this.modalMetrics(L, 0)
    const contentW = scratch.contentW
    const pSize = 11, pLH = 11 * 1.55, pMargin = 4
    const liSize = 10.5, liLH = 10.5 * 1.5

    const p1 = ui.wrapLines(ctx, '目标：修渠引水覆盖至少 60% 田地即可通关。水池在田外不必连回；树、房屋、未清石块不能铺设且不计入分母。', contentW, pSize, false)
    const liTexts = [
      '第 1 关是阿石撤回教学：沿闪烁田格铺设；首次铺下后计时暂缓，该件出现黄色四角与 ↶，再点它收回材料后恢复计时。只有最后放下的一件能撤回，没有独立撤销按钮。',
      '十关地形：农田与干裂田可铺（干裂田通水变绿）；泉眼是独立水源且计入灌溉；树、房屋、石块、土坎与非农田不可铺，非农田不计入分母；石块可炸清，泉眼、土坎、房屋受保护。主水池可位于网格四向，奖励蓄水池连通最右端带东口的水渠 +80 分。',
      '点击空田格或拖动当前材料铺设，后续三件只预览且方向固定；两段管口对接才连通，分支与环路自动计算；拖到已占格不会触发撤回。',
      '真实背包 4~6 格，每件道具独立占格、不叠加、全部自动携带；成功通关才提交消耗，失败或放弃复活后全部恢复；单局限用道具用后变灰。局内不能更换角色。',
      '沙漏+15秒；炸药清石/渠−80分；十字渠插当前位−50分；回收锤收回当前位；改向器预览转90°；指南针高亮可接通位置；推车随机换前4件。',
      '失败可看广告发起「应急救援」：补时（基础50%、至少10秒）并进入维修，计时暂停；2 次免费替换自铺水渠（11 种固定朝向，不耗手牌/道具/技能），黄框为智能推荐位置，确认后才改盘，完成后未用次数失效；复活后本局最高两星，每局最多2次、每日4次。用满2次后可领一次失败补给，满仓需替换。',
      '连续最终失败3次后，下一关开启保护：隔个移除石块、挑战自动达成，不计入单关榜。首次通关金币=积分÷150（每关仅一次）；每日水井可领免费补给，教学赠礼在仓库/水井领取。',
      '村庄建筑：商店补给、仓库查看、农田选关（十关）、排行榜、水井免费补给；设置可开关音效与减少动效。失败不扣道具、不发金币、不解锁。',
    ]
    const liLines = liTexts.map(t => ui.wrapLines(ctx, t, contentW - 17, liSize, false))
    const credits = '参数集中在 config.js；Demo 含模拟广告、模拟对手与测试金，正式构建忽略测试金并关闭模拟入口、使用独立存档。'
    const credLines = ui.wrapLines(ctx, credits, contentW, 9.5, false)

    let bodyH = p1.length * pLH + pMargin * 2
    for (const ls of liLines) bodyH += ls.length * liLH + 7
    bodyH += 6 + 14 + credLines.length * 13.5
    const contentH = 39 + 8 + bodyH + 12 + 40
    const M = this.modalMetrics(L, contentH)
    this.drawPaperPanel(ctx, M.x, M.y, M.W, M.panelH)
    this.addHit('modalPanel', M.x, M.y, M.W, M.panelH)

    const cx = M.x + M.pad
    let cy = M.y + M.pad
    cy = this.drawModalHead(ctx, '如何修渠', cx, cy, contentW)

    cy += pMargin
    cy = this.drawParagraph(ctx, p1, cx, cy, pSize, pLH, '#68503a')
    cy += pMargin
    for (const ls of liLines) {
      cy += 3
      ui.drawText(ctx, '•', cx + 4, cy + liLH / 2, { size: liSize, color: '#68503a', align: 'center' })
      cy = this.drawParagraph(ctx, ls, cx + 17, cy, liSize, liLH, '#68503a')
      cy += 4
    }
    cy += pMargin
    ctx.strokeStyle = '#bc9c69'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(cx, cy + 5)
    ctx.lineTo(cx + contentW, cy + 5)
    ctx.stroke()
    cy += 10
    cy = this.drawParagraph(ctx, credLines, cx, cy, 9.5, 13.5, '#8f7656')
    cy += 12
    this.drawModalButton(ctx, 'helpOK', session.helpReturn === 'settings' ? '返回设置' : '明白了', cx, cy, contentW, 40)
  }

  drawResultModal(ctx, session, L) {
    const s = session.state
    const a = s.result
    if (!a) return
    const imgs = this.images
    const role = ROLES[s.role]
    const m = session.meta
    const rt = session.runtime
    const scratch = this.modalMetrics(L, 0)
    const contentW = scratch.contentW
    const pSize = 11, pLH = 11 * 1.5, pMargin = 4

    const title = a.passed ? '灌溉完成' : '继续加油'
    const starSize = 42
    const starGap = 8
    const starsH = starSize + 4
    const tags = []
    if (a.revived) tags.push('应急救援 ×' + a.revives + '（+' + a.reviveAdded + '秒）· 本局最高两星')
    if (a.bonusConnected) tags.push('奖励蓄水池已连通 · 积分 +80')
    if (a.assisted) tags.push('连续失败保护 · 挑战自动达成 · 不计入单关榜')
    const tagLines = []
    for (const t of tags) {
      for (const ls of ui.wrapLines(ctx, t, contentW, 9.5, true)) tagLines.push(ls)
    }
    const tagLH = 13
    const tagsH = tagLines.length ? tagLines.length * tagLH + 2 : 0
    const bigH = 50
    const smallH = 16
    const meterH = 11 + 14

    let msgText = a.passed
      ? role.success + ' 本关金币奖励' + (a.firstClear ? '已发放。' : '已领取。')
      : role.fail + ' 达到 60% 才能通关。'
    if (session.resultMessage) msgText += ' ' + session.resultMessage
    const msgLines = ui.wrapLines(ctx, msgText, contentW, pSize, false)
    const msgH = msgLines.length * pLH + pMargin * 2

    let rewardText
    if (a.passed) {
      rewardText = a.firstClear
        ? '首次通关金币：+' + a.gold + ' 金币（积分 ' + a.points + ' ÷ ' + ECONOMY.goldPerPoints + ' 取整）'
        : '本关金币奖励已领取（每关仅首次通关发放一次）。'
      if (a.revived) rewardText += ' 应急救援 +' + a.reviveAdded + ' 秒。'
    } else {
      rewardText = a.usedCount > 0
        ? '失败不发放金币；本次消耗的 ' + a.usedCount + ' 件道具已全部恢复。'
        : '失败不发放金币；本次未消耗道具。'
    }
    const rewardLines = ui.wrapLines(ctx, rewardText, contentW, 10, false)
    const rewardLH = 14
    const rewardH = rewardLines.length * rewardLH + 4

    const walletH = 22
    const isLast = s.index >= LEVELS.length - 1
    let note
    if (a.passed) {
      note = isLast
        ? '第一章「重建青禾村」十关已全部完成；可返回村庄复耕刷分，首通金币不会重复发放。'
        : '可进入杂货铺补给并筹备下一关；每关首通金币仅发放一次。'
    } else if (a.revives >= rt.ads.revivesPerAttempt && !a.supplyClaimed) {
      note = '已用满 2 次复活：可领取一次失败补给（十字×2 或 炸药×2），每日 2 次；满仓需替换。'
    } else if (a.revives >= rt.ads.revivesPerAttempt) {
      note = '本局失败补给已领取；重试会恢复本关地图与库存，可再次挑战。'
    } else if (a.revives > 0) {
      note = '重试会恢复本关地图，库存回到开局状态；本局还可复活 ' + Math.max(0, rt.ads.revivesPerAttempt - a.revives) + ' 次。'
    } else {
      note = s.index > 0
        ? '重试会恢复本关地图，库存回到开局状态；连续最终失败 3 次后下一关开启保护。'
        : '达到 60% 才能解锁村庄与下一关；重试不额外扣库存。'
    }
    const noteLines = ui.wrapLines(ctx, note, contentW, 10, false).slice(0, 3)
    const noteLH = 14
    const noteH = noteLines.length * noteLH + pMargin * 2

    const supplyEligible = !a.passed && session.supplyEligible()
    const supplyUsedUp = !a.passed && !supplyEligible && a.revives >= rt.ads.revivesPerAttempt &&
      !a.supplyClaimed && session.tutorialDone()
    const supplyH = supplyUsedUp ? 18 : 0
    const statCardH = 44
    const statH = statCardH * 2 + 5
    const btnH = 40
    // 失败且无补给时右下按钮即「返回村庄」，不再重复显示底部文字链接
    const homeLinkH = (a.passed || supplyEligible) ? 18 : 0

    const bodyH = starsH + tagsH + bigH + smallH + meterH + msgH + 4 + statH + 6 + rewardH + 2 +
      walletH + 2 + noteH + (supplyH ? supplyH + 6 : 0) + 8 + btnH + homeLinkH
    const contentH = 39 + 8 + bodyH
    const M = this.modalMetrics(L, contentH)
    this.drawPaperPanel(ctx, M.x, M.y, M.W, M.panelH)
    this.addHit('modalPanel', M.x, M.y, M.W, M.panelH)

    const cx = M.x + M.pad
    let cy = M.y + M.pad
    cy = this.drawModalHead(ctx, title, cx, cy, contentW)

    const totalStarW = starSize * 3 + starGap * 2
    const sx0 = cx + (contentW - totalStarW) / 2
    for (let i = 0; i < 3; i++) {
      const img = i < a.stars ? imgs.icon_star_earned : imgs.icon_star_empty
      ui.drawImg(ctx, img, sx0 + i * (starSize + starGap), cy, starSize, starSize)
    }
    cy += starsH
    if (tagLines.length) {
      cy = this.drawParagraph(ctx, tagLines, cx, cy, 9.5, tagLH, a.assisted ? '#8a5a32' : '#7a5a86')
      cy += 2
    }

    const rateText = Math.round(a.rate * 100) + '%'
    ui.drawText(ctx, rateText, cx + contentW / 2, cy + bigH / 2, {
      size: 45, bold: true, color: '#41684a', align: 'center',
    })
    cy += bigH
    ui.drawText(ctx, '实际灌溉率 · ' + a.cnt + ' / ' + a.total + ' 格', cx + contentW / 2, cy + smallH / 2, {
      size: 11.5, color: '#856848', align: 'center',
    })
    cy += smallH

    cy += 6
    ui.drawSkin(ctx, imgs, 'result_meter', cx, cy, { w: contentW, h: 11 })
    const fillW = Math.round((contentW - 4) * Math.min(1, Math.max(0, a.rate)))
    if (fillW > 0) ui.drawImg(ctx, imgs.ui_result_meter_fill, cx + 2, cy + 2, fillW, 7)
    cy += meterH

    cy += pMargin
    cy = this.drawParagraph(ctx, msgLines, cx, cy, pSize, pLH, '#68503a')
    cy += pMargin + 4

    const cardW = (contentW - 6) / 2
    const cards = [
      { x: cx, y: cy, w: cardW, label: '本关积分', value: String(a.points) },
      { x: cx + cardW + 6, y: cy, w: cardW, label: '本关金币', value: (a.gold > 0 ? '+' : '') + a.gold },
      { x: cx, y: cy + statCardH + 5, w: cardW, label: '实际用时', value: Math.ceil(s.elapsed) + ' 秒' },
      {
        x: cx + cardW + 6, y: cy + statCardH + 5, w: cardW,
        label: '挑战 · ' + s.level.challenge, value: a.assisted ? '保护达成' : (a.challenge ? '达成' : '未达成'),
      },
    ]
    for (const c of cards) {
      ui.drawSkin(ctx, imgs, 'result_stat_card', c.x, c.y, { w: c.w, h: statCardH })
      ui.drawText(ctx, c.label, c.x + 8, c.y + 13, { size: 9.5, color: '#785a3c', maxWidth: c.w - 12 })
      ui.drawText(ctx, c.value, c.x + 8, c.y + 31, {
        size: 17, bold: true, color: c.label === '本关金币' && a.gold > 0 ? '#8a5f1e' : '#543a26',
      })
    }
    cy += statH + 6

    cy = this.drawParagraph(ctx, rewardLines, cx, cy, 10, rewardLH, a.passed && a.gold > 0 ? '#7d5a20' : '#68503a')
    cy += 2

    ctx.fillStyle = '#efe0b8'
    ctx.fillRect(cx, cy, contentW, walletH - 3)
    ctx.strokeStyle = '#c2a06a'
    ctx.lineWidth = 1
    ctx.strokeRect(cx + 0.5, cy + 0.5, contentW - 1, walletH - 4)
    this.drawCoin(ctx, cx + 11, cy + 10, 6)
    ui.drawText(ctx, '累计金币', cx + 22, cy + 10, { size: 10, color: '#785a3c' })
    ui.drawText(ctx, String(m.gold) + ' 金币', cx + contentW - 8, cy + 10, {
      size: 11.5, bold: true, color: '#8a5f1e', align: 'right',
    })
    cy += walletH + 2

    cy += pMargin
    cy = this.drawParagraph(ctx, noteLines, cx, cy, 10, noteLH, '#68503a')
    cy += pMargin

    // 失败补给用尽/不可用时的提示（可领取时在右下按钮直接进入补给弹窗）
    if (supplyUsedUp) {
      const txt = session.runtime.features.mockAds ? '今日失败补给已领取完 / 广告次数已用完。' : '失败补给需接入广告后开放。'
      ui.drawText(ctx, txt, cx + contentW / 2, cy + 8, { size: 9, color: '#8a755c', align: 'center' })
      cy += supplyH + 6
    }
    cy += 6

    const bw = (contentW - 8) / 2
    this.drawModalButton(ctx, 'retry', '重试本关', cx, cy, bw, btnH, { secondary: true, icon: 'icon_retry' })
    if (a.passed) {
      const nextLabel = isLast ? '商店 / 选关' : '下一关'
      this.drawModalButton(ctx, 'resultNext', nextLabel, cx + bw + 8, cy, bw, btnH, { icon: 'icon_next' })
    } else if (supplyEligible) {
      this.drawModalButton(ctx, 'failedSupply', '领取失败补给', cx + bw + 8, cy, bw, btnH, { icon: 'icon_gift', size: 11.5 })
    } else {
      this.drawModalButton(ctx, 'resultHome', '返回村庄', cx + bw + 8, cy, bw, btnH, { icon: 'icon_home' })
    }
    cy += btnH

    // 返回村庄入口（仅技能/补给分行时显示，避免与右下按钮重复）
    if (homeLinkH > 0) {
      ui.drawText(ctx, '返回村庄', cx + contentW / 2, cy + homeLinkH / 2, {
        size: 10, bold: true, color: '#5d7a3c', align: 'center',
      })
      this.addHit('resultHome', cx + contentW / 2 - 38, cy, 76, homeLinkH)
    }
  }

  // ====================== 村庄 / 设置 / 仓库 / 排行榜 / 广告等新弹窗 ======================
  drawIntroModal(ctx, session, L) {
    const imgs = this.images
    const scratch = this.modalMetrics(L, 0)
    const contentW = scratch.contentW
    const avatarW = 78
    const textX = 86
    const textW = contentW - textX
    const lineGroups = HOME_STORY.lines.map(t => ui.wrapLines(ctx, t, textW, 11, false))
    let totalLines = 0
    for (const g of lineGroups) totalLines += g.length
    const textH = totalLines * 16 + (lineGroups.length - 1) * 6
    const bodyH = Math.max(96, textH)
    const contentH = 39 + 6 + bodyH + 14 + 40
    const M = this.modalMetrics(L, contentH)
    this.drawPaperPanel(ctx, M.x, M.y, M.W, M.panelH)
    this.addHit('modalPanel', M.x, M.y, M.W, M.panelH)
    const cx = M.x + M.pad
    let cy = M.y + M.pad
    ui.drawText(ctx, '开场故事', cx, cy + 12, { size: 19, bold: true, color: '#493323' })
    ui.drawText(ctx, '长按水渠 · 引水入田', cx + contentW, cy + 12, { size: 9.5, color: '#8a6949', align: 'right' })
    cy += 39 + 6

    ctx.fillStyle = '#d9c08d'
    ctx.fillRect(cx, cy, avatarW, 92)
    ctx.strokeStyle = '#b68e50'
    ctx.lineWidth = 2
    ctx.strokeRect(cx + 1, cy + 1, avatarW - 2, 90)
    ctx.save()
    ctx.beginPath()
    ctx.rect(cx + 2, cy + 2, avatarW - 4, 88)
    ctx.clip()
    ui.drawCover(ctx, imgs[HOME_STORY.avatarAsset || 'char_shi'], cx + 2, cy + 2, avatarW - 4, 88, 0.15)
    ctx.restore()

    let ty = cy
    for (let gi = 0; gi < lineGroups.length; gi++) {
      ty = this.drawParagraph(ctx, lineGroups[gi], cx + textX, ty, 11, 16, '#68503a')
      ty += 6
    }
    ui.drawText(ctx, HOME_STORY.title, cx + avatarW / 2, cy + 92 + 10, {
      size: 10, bold: true, color: '#6b4a2c', align: 'center',
    })
    cy += bodyH + 14
    this.drawModalButton(ctx, 'introConfirm', HOME_STORY.startLabel, cx, cy, contentW, 40, { icon: 'icon_play' })
  }

  drawSettingsModal(ctx, session, L) {
    const imgs = this.images
    const m = session.meta
    const scratch = this.modalMetrics(L, 0)
    const contentW = scratch.contentW
    const rowH = 42, gap = 8
    const msgLines = session.settingsMessage ? ui.wrapLines(ctx, session.settingsMessage, contentW, 10, false) : []
    const msgH = msgLines.length ? msgLines.length * 14 + 4 : 0
    const contentH = 39 + 8 + rowH * 4 + gap * 3 + msgH + 6
    const M = this.modalMetrics(L, contentH)
    this.drawPaperPanel(ctx, M.x, M.y, M.W, M.panelH)
    this.addHit('modalPanel', M.x, M.y, M.W, M.panelH)
    const cx = M.x + M.pad
    let cy = M.y + M.pad
    cy = this.drawModalHead(ctx, '设置', cx, cy, contentW)
    cy += 8

    const rows = [
      {
        id: 'settingsSound', icon: m.soundEnabled ? 'icon_sound_on' : 'icon_sound_off',
        label: '游戏音效', value: m.soundEnabled ? '开启' : '关闭', on: m.soundEnabled,
      },
      {
        id: 'settingsMotion', icon: 'icon_motion',
        label: '减少动效', value: m.reduceMotion ? '开启' : '关闭', on: m.reduceMotion,
      },
      { id: 'settingsHelp', icon: 'icon_book', label: '玩法说明', value: '查看 ›' },
      { id: 'settingsHome', icon: 'icon_home', label: '返回村庄', value: '›' },
    ]
    for (const r of rows) {
      ctx.fillStyle = '#f1e2bd'
      ctx.fillRect(cx, cy, contentW, rowH)
      ctx.strokeStyle = '#b69363'
      ctx.lineWidth = 1.5
      ctx.strokeRect(cx + 1, cy + 1, contentW - 2, rowH - 2)
      ui.drawContain(ctx, imgs[r.icon], cx + 10, cy + (rowH - 24) / 2, 24, 24)
      ui.drawText(ctx, r.label, cx + 44, cy + rowH / 2, { size: 12.5, bold: true, color: '#523b27' })
      if (r.on != null) {
        const sw = 42, sh = 22, sx = cx + contentW - sw - 10, sy = cy + (rowH - sh) / 2
        ctx.fillStyle = r.on ? '#5f8a55' : '#b8a98b'
        ctx.fillRect(sx, sy, sw, sh)
        ctx.fillStyle = r.on ? '#fff1cf' : '#efe2c3'
        ctx.fillRect(r.on ? sx + sw - 19 : sx + 3, sy + 3, 16, sh - 6)
      } else {
        ui.drawText(ctx, r.value, cx + contentW - 12, cy + rowH / 2, {
          size: 11, bold: true, color: '#5d7a3c', align: 'right',
        })
      }
      this.addHit(r.id, cx, cy, contentW, rowH)
      cy += rowH + gap
    }
    cy -= gap
    if (msgLines.length) {
      cy += 4
      this.drawParagraph(ctx, msgLines, cx, cy, 10, 14, '#8a5a32')
    }
  }

  drawBagModal(ctx, session, L) {
    const imgs = this.images
    const m = session.meta
    const scratch = this.modalMetrics(L, 0)
    const contentW = scratch.contentW
    const details = session.homeBagDetails()
    const pending = session.pendingGifts()
    const rowH = 46
    const detailH = details.length ? details.length * 24 : 24
    const giftH = pending.length ? 34 : 0
    const msgLines = session.bagMessage ? ui.wrapLines(ctx, session.bagMessage, contentW, 10, false).slice(0, 2) : []
    const msgH = msgLines.length ? msgLines.length * 14 + 2 : 0
    const contentH = 39 + 8 + 16 + rowH + 8 + 16 + detailH + giftH + msgH + 8 + 38
    const M = this.modalMetrics(L, contentH)
    this.drawPaperPanel(ctx, M.x, M.y, M.W, M.panelH)
    this.addHit('modalPanel', M.x, M.y, M.W, M.panelH)
    const cx = M.x + M.pad
    let cy = M.y + M.pad
    cy = this.drawModalHead(ctx, '我的仓库', cx, cy, contentW)

    ui.drawText(ctx, '背包（' + session.bagCount(m.bagSlots) + ' / ' + m.bagCapacity + ' 格）', cx, cy + 8, {
      size: 12, bold: true, color: '#523b27',
    })
    ui.drawText(ctx, '金币 ' + m.gold, cx + contentW, cy + 8, { size: 10.5, bold: true, color: '#8a5f1e', align: 'right' })
    cy += 16
    this.drawBagGrid(ctx, session, cx, cy, contentW, { slotH: rowH })
    cy += rowH + 8

    ui.drawText(ctx, '持有道具', cx, cy + 8, { size: 12, bold: true, color: '#523b27' })
    cy += 16
    if (!details.length) {
      ui.drawText(ctx, '背包还是空的，去杂货铺购买或到水井领取每日免费补给吧。', cx + 4, cy + 12, {
        size: 10, color: '#876b49',
      })
      cy += 24
    } else {
      for (const d of details) {
        const it = session.itemById(d.id)
        ui.drawContain(ctx, imgs[it.icon], cx + 2, cy + 2, 20, 20)
        ui.drawText(ctx, d.name + ' ×' + d.count, cx + 27, cy + 12, { size: 10.5, bold: true, color: '#523b27' })
        this.drawClippedText(ctx, d.desc, cx + 118, cy + 12, contentW - 120, { size: 9.5, color: '#795d40' })
        cy += 24
      }
    }
    if (giftH > 0) {
      ui.drawText(ctx, '待领赠礼', cx, cy + 14, { size: 10.5, bold: true, color: '#8a5a32' })
      let gx = cx + 64
      for (const id of pending) {
        const it = session.itemById(id)
        const w = 100
        ctx.fillStyle = '#f3e2b8'
        ctx.fillRect(gx, cy + 2, w, giftH - 8)
        ctx.strokeStyle = '#b69363'
        ctx.lineWidth = 1
        ctx.strokeRect(gx + 0.5, cy + 2.5, w - 1, giftH - 9)
        ui.drawContain(ctx, imgs[it.icon], gx + 5, cy + 6, 18, 18)
        ui.drawText(ctx, it.name + ' 领取', gx + 27, cy + 15, { size: 10, bold: true, color: '#6d4a2a' })
        this.addHit('giftClaim:' + id, gx, cy + 2, w, giftH - 8)
        gx += w + 6
      }
      cy += giftH
    }
    if (msgLines.length) {
      cy += 2
      cy = this.drawParagraph(ctx, msgLines, cx, cy, 10, 14, '#8a5a32')
    }
    cy += 6
    const bw = (contentW - 8) / 2
    this.drawModalButton(ctx, 'bagHome', '返回村庄', cx, cy, bw, 38, { secondary: true, icon: 'icon_home' })
    this.drawModalButton(ctx, 'bagShop', '去杂货铺', cx + bw + 8, cy, bw, 38, { icon: 'icon_shop' })
  }

  drawHomeSupplyModal(ctx, session, L) {
    const imgs = this.images
    const m = session.meta
    const rt = session.runtime
    const scratch = this.modalMetrics(L, 0)
    const contentW = scratch.contentW
    const adsEnabled = !!rt.features.mockAds
    const pending = session.pendingGifts()
    const bagH = 46
    const giftH = pending.length ? 34 : 0
    const freeH = adsEnabled ? 72 : 24
    const msgLines = session.homeSupplyMessage ? ui.wrapLines(ctx, session.homeSupplyMessage, contentW, 10, false).slice(0, 2) : []
    const msgH = msgLines.length ? msgLines.length * 14 + 2 : 0
    const contentH = 39 + 8 + 16 + bagH + 8 + giftH + freeH + msgH + 8 + 38
    const M = this.modalMetrics(L, contentH)
    this.drawPaperPanel(ctx, M.x, M.y, M.W, M.panelH)
    this.addHit('modalPanel', M.x, M.y, M.W, M.panelH)
    const cx = M.x + M.pad
    let cy = M.y + M.pad
    cy = this.drawModalHead(ctx, '村口水井', cx, cy, contentW)

    ui.drawText(ctx, '我的背包 ' + session.bagCount(m.bagSlots) + ' / ' + m.bagCapacity + ' 格', cx, cy + 8, {
      size: 10.5, bold: true, color: '#523b27',
    })
    ui.drawText(ctx, adsEnabled ? session.adQuotaText() : '广告未接入', cx + contentW, cy + 8, {
      size: 9, color: '#836748', align: 'right',
    })
    cy += 16
    this.drawBagGrid(ctx, session, cx, cy, contentW, { slotH: bagH })
    cy += bagH + 8

    if (giftH > 0) {
      ui.drawText(ctx, '赠礼', cx, cy + 14, { size: 10.5, bold: true, color: '#8a5a32' })
      let gx = cx + 34
      for (const id of pending) {
        const it = session.itemById(id)
        const w = Math.max(96, (contentW - 34 - (pending.length - 1) * 5) / pending.length)
        ctx.fillStyle = '#f3e2b8'
        ctx.fillRect(gx, cy + 2, w, giftH - 8)
        ctx.strokeStyle = '#b69363'
        ctx.lineWidth = 1
        ctx.strokeRect(gx + 0.5, cy + 2.5, w - 1, giftH - 9)
        ui.drawContain(ctx, imgs[it.icon], gx + 5, cy + 6, 18, 18)
        ui.drawText(ctx, it.name + ' 领取', gx + 27, cy + 15, { size: 10, bold: true, color: '#6d4a2a' })
        this.addHit('giftClaim:' + id, gx, cy + 2, w, giftH - 8)
        gx += w + 5
      }
      cy += giftH
    }

    if (adsEnabled) {
      const d = session.ensureDaily()
      const fw = (contentW - 6) / 2
      const ids = ['time', 'cross']
      for (let i = 0; i < ids.length; i++) {
        const id = ids[i]
        const it = session.itemById(id)
        const fx = cx + i * (fw + 6)
        const claimed = (d[session.freeKey(id)] || 0) >= 1
        const unlocked = session.isItemUnlocked(id)
        const can = session.freeEligible(id)
        ctx.fillStyle = can ? '#e3ecc9' : '#e9dcc0'
        ctx.fillRect(fx, cy, fw, freeH - 6)
        ctx.strokeStyle = can ? '#6b8b54' : '#bda983'
        ctx.lineWidth = 1.5
        ctx.strokeRect(fx + 0.75, cy + 0.75, fw - 1.5, freeH - 7.5)
        ctx.save()
        if (!unlocked || claimed) ctx.globalAlpha *= 0.55
        ui.drawContain(ctx, imgs[it.icon], fx + 8, cy + 8, 30, 30)
        ctx.restore()
        ui.drawText(ctx, it.name + ' ×1', fx + 44, cy + 16, { size: 11.5, bold: true, color: '#4d3a25' })
        ui.drawText(ctx, '每日免费', fx + 44, cy + 30, { size: 9, color: '#7a6240' })
        const bw = fw - 16, bh = 20, bx = fx + 8, by = cy + freeH - 6 - bh - 5
        let label = '看广告领取'
        if (claimed) label = '今日已领取'
        else if (!unlocked) label = '通关第 ' + it.unlockFromLevel + ' 关解锁'
        else if (!can && !session.adsAvailable()) label = '今日广告已达上限'
        ctx.fillStyle = can ? '#53794c' : '#ded0af'
        ctx.fillRect(bx, by, bw, bh)
        ui.drawText(ctx, label, bx + bw / 2, by + bh / 2, {
          size: 9.5, bold: true, color: can ? '#fff7d7' : '#816a4d', align: 'center',
        })
        if (can) this.addHit('dailyFree:' + id, fx, cy, fw, freeH - 6)
      }
      cy += freeH
    } else {
      ui.drawText(ctx, '每日免费补给需接入广告后开放。', cx + 4, cy + 12, { size: 10, color: '#876b49' })
      cy += freeH
    }

    if (msgLines.length) {
      cy += 2
      cy = this.drawParagraph(ctx, msgLines, cx, cy, 10, 14, '#8a5a32')
    }
    cy += 6
    this.drawModalButton(ctx, 'homeSupplyHome', '返回村庄', cx, cy, contentW, 38, { secondary: true, icon: 'icon_home' })
  }

  drawRankModal(ctx, session, L) {
    const imgs = this.images
    const scratch = this.modalMetrics(L, 0)
    const contentW = scratch.contentW
    const tab = session.rankTab
    const isSingle = tab === 'single'
    const mock = !!session.runtime.features.mockRank
    const rowH = 27
    const gridCols = 5
    const gridGap = 4
    const gridBtnW = (contentW - gridGap * (gridCols - 1)) / gridCols
    const gridBtnH = 24
    const gridRows = Math.ceil(LEVELS.length / gridCols)
    const gridH = gridRows * gridBtnH + (gridRows - 1) * gridGap
    const levelRowH = isSingle ? gridH + 8 : 0
    const rows = isSingle ? session.rankSingleRows().rows : session.rankProgressRows()
    const empty = isSingle && rows.length === 0
    const listH = Math.max(rowH, rows.length * rowH) + (empty ? 26 : 0)
    const mockLines = mock
      ? ['Demo 演示：排行榜含模拟对手数据；正式构建仅展示本机标准成绩。']
      : ['正式配置：仅展示本机标准成绩。']
    if (isSingle) mockLines.push('连续失败保护关卡的通过成绩不计入单关榜；复活成绩最高两星。')
    const noteLines = []
    for (const t of mockLines) for (const ls of ui.wrapLines(ctx, t, contentW, 9, false)) noteLines.push(ls)
    const noteH = noteLines.length * 12.5 + 4
    const contentH = 39 + 8 + 30 + levelRowH + 18 + listH + noteH + 8 + 38
    const M = this.modalMetrics(L, contentH)
    this.drawPaperPanel(ctx, M.x, M.y, M.W, M.panelH)
    this.addHit('modalPanel', M.x, M.y, M.W, M.panelH)
    const cx = M.x + M.pad
    let cy = M.y + M.pad
    cy = this.drawModalHead(ctx, '排行榜', cx, cy, contentW)
    cy += 8

    // 页签
    const tw = (contentW - 8) / 2
    const tabs = [
      { id: 'progress', label: '通关进度榜', active: !isSingle },
      { id: 'single', label: '单关标准榜', active: isSingle },
    ]
    for (let i = 0; i < tabs.length; i++) {
      const tx = cx + i * (tw + 8)
      const t = tabs[i]
      ui.drawSkin(ctx, imgs, t.active ? 'modal_primary' : 'modal_secondary', tx, cy, { w: tw, h: 28 })
      ui.drawText(ctx, t.label, tx + tw / 2, cy + 14, {
        size: 11.5, bold: true, color: t.active ? '#fff1d1' : '#56371f', align: 'center',
      })
      this.addHit('rankTab:' + t.id, tx, cy, tw, 28)
    }
    cy += 30

    if (isSingle) {
      // 关卡选择：10 关分两行（5 列 × 2 行）
      const n = LEVELS.length
      for (let i = 0; i < n; i++) {
        const lv = LEVELS[i]
        const active = session.rankLevel === lv.id
        const col = i % gridCols
        const row = Math.floor(i / gridCols)
        const rx = cx + col * (gridBtnW + gridGap)
        const ry = cy + row * (gridBtnH + gridGap)
        ctx.fillStyle = active ? '#5f8a55' : '#e6d6b2'
        ctx.fillRect(rx, ry, gridBtnW, gridBtnH)
        ctx.strokeStyle = active ? '#3d5c3a' : '#b69363'
        ctx.lineWidth = 1
        ctx.strokeRect(rx + 0.5, ry + 0.5, gridBtnW - 1, gridBtnH - 1)
        ui.drawText(ctx, '第' + lv.id + '关', rx + gridBtnW / 2, ry + gridBtnH / 2, {
          size: 10, bold: true, color: active ? '#fff1d1' : '#5f4429', align: 'center',
        })
        this.addHit('rankLevel:' + lv.id, rx, ry, gridBtnW, gridBtnH)
      }
      cy += levelRowH
    }

    // 表头
    ctx.fillStyle = '#e3d4a6'
    ctx.fillRect(cx, cy, contentW, 17)
    if (isSingle) {
      ui.drawText(ctx, '名次', cx + 10, cy + 9, { size: 9, color: '#6b5239' })
      ui.drawText(ctx, '玩家', cx + 44, cy + 9, { size: 9, color: '#6b5239' })
      ui.drawText(ctx, '激活/复活', cx + contentW - 108, cy + 9, { size: 9, color: '#6b5239', align: 'center' })
      ui.drawText(ctx, '积分', cx + contentW - 48, cy + 9, { size: 9, color: '#6b5239', align: 'right' })
      ui.drawText(ctx, '用时', cx + contentW - 8, cy + 9, { size: 9, color: '#6b5239', align: 'right' })
    } else {
      ui.drawText(ctx, '名次', cx + 10, cy + 9, { size: 9, color: '#6b5239' })
      ui.drawText(ctx, '玩家', cx + 44, cy + 9, { size: 9, color: '#6b5239' })
      ui.drawText(ctx, '通关', cx + contentW - 116, cy + 9, { size: 9, color: '#6b5239', align: 'center' })
      ui.drawText(ctx, '星级', cx + contentW - 66, cy + 9, { size: 9, color: '#6b5239', align: 'center' })
      ui.drawText(ctx, '总积分', cx + contentW - 8, cy + 9, { size: 9, color: '#6b5239', align: 'right' })
    }
    cy += 18

    if (empty) {
      ctx.fillStyle = '#f1e2bd'
      ctx.fillRect(cx, cy, contentW, 26)
      ui.drawText(ctx, '尚无标准成绩', cx + contentW / 2, cy + 13, { size: 10, color: '#8a755c', align: 'center' })
      cy += 26
    }
    for (const r of rows) {
      if (r.me) {
        ctx.fillStyle = '#dce5bd'
        ctx.fillRect(cx, cy, contentW, rowH - 1)
      } else if (r.rank % 2 === 0) {
        ctx.fillStyle = '#f1e2bd'
        ctx.fillRect(cx, cy, contentW, rowH - 1)
      }
      const medalColor = r.rank === 1 ? '#b8862e' : (r.rank === 2 ? '#7a7f86' : (r.rank === 3 ? '#a5653a' : '#6b5239'))
      ui.drawText(ctx, String(r.rank), cx + 14, cy + rowH / 2, {
        size: 11, bold: true, color: medalColor, align: 'center',
      })
      ui.drawText(ctx, r.name + (r.me ? '（本机）' : ''), cx + 44, cy + rowH / 2, {
        size: 10.5, bold: !!r.me, color: r.me ? '#3e5c3c' : '#523b27', maxWidth: 96,
      })
      if (isSingle) {
        ui.drawText(ctx, r.revives > 0 ? '复活×' + r.revives : '无', cx + contentW - 108, cy + rowH / 2, {
          size: 9.5, color: r.revives > 0 ? '#8a5a32' : '#7a6a4d', align: 'center',
        })
        ui.drawText(ctx, String(r.score), cx + contentW - 48, cy + rowH / 2, {
          size: 10.5, bold: true, color: '#523b27', align: 'right',
        })
        ui.drawText(ctx, r.time + '秒', cx + contentW - 8, cy + rowH / 2, {
          size: 10, color: '#6b5239', align: 'right',
        })
      } else {
        ui.drawText(ctx, r.clear + '/' + LEVELS.length, cx + contentW - 116, cy + rowH / 2, {
          size: 10, color: '#523b27', align: 'center',
        })
        ui.drawText(ctx, String(r.stars), cx + contentW - 66, cy + rowH / 2, {
          size: 10, bold: true, color: '#a5772a', align: 'center',
        })
        ui.drawText(ctx, String(r.score), cx + contentW - 8, cy + rowH / 2, {
          size: 10.5, bold: true, color: '#523b27', align: 'right',
        })
      }
      cy += rowH
    }
    cy += 4
    cy = this.drawParagraph(ctx, noteLines, cx, cy, 9, 12.5, '#8f7656')
    cy += 8
    this.drawModalButton(ctx, 'rankBack', '返回', cx, cy, contentW, 38, { secondary: true, icon: 'icon_back' })
  }

  drawReviveModal(ctx, session, L) {
    const s = session.state
    const imgs = this.images
    const scratch = this.modalMetrics(L, 0)
    const contentW = scratch.contentW
    const eligible = session.reviveEligible()
    const addSec = session.reviveSeconds()
    const rt = session.runtime
    const a = s.result || {}
    const pct = Math.round((a.rate || 0) * 100)
    const cnt = a.cnt != null ? a.cnt : 0
    const total = a.total != null ? a.total : 0
    const daily = session.ensureDaily()
    const intro = ui.wrapLines(
      ctx,
      '已铺好的 ' + Object.keys(s.pipes).length + ' 段水渠仍保留。观看广告可发起应急救援：立即补充 ' + addSec +
      ' 秒，进入应急维修，获得 2 次免费替换自铺水渠的机会；维修期间倒计时暂停，完成后继续施工。',
      contentW, 10.5, false
    )
    const bulletTexts = [
      '保留布局、手牌队列、弃件、角色技能、剩余道具与扣分。',
      '只能替换自铺组件（11 种固定朝向），不消耗手牌、背包道具或技能。',
      '维修完成后未使用的维修次数失效；复活后本局最高两星。',
    ]
    const bulletGroups = bulletTexts.map(t => ui.wrapLines(ctx, t, contentW - 11, 9.5, false))
    let bulletLines = 0
    for (const g of bulletGroups) bulletLines += g.length
    const msgLines = session.adMessage ? ui.wrapLines(ctx, session.adMessage, contentW, 10, true) : []
    const introH = intro.length * 16 + 4
    const bulletsH = bulletLines * 14 + bulletGroups.length * 2 + 2
    const msgH = msgLines.length ? msgLines.length * 14 + 6 : 0
    const contentH = 39 + 6 + 48 + introH + bulletsH + 16 + msgH + 8 + 40 + 6 + 36
    const M = this.modalMetrics(L, contentH)
    this.drawPaperPanel(ctx, M.x, M.y, M.W, M.panelH)
    this.addHit('modalPanel', M.x, M.y, M.W, M.panelH)
    const cx = M.x + M.pad
    let cy = M.y + M.pad

    ui.drawText(ctx, '灌溉未完成 · 应急救援', cx, cy + 13, { size: 18, bold: true, color: '#493323' })
    cy += 39 + 6

    // 实际灌溉率与通关目标
    ctx.fillStyle = '#efe0b8'
    ctx.fillRect(cx, cy, contentW, 46)
    ctx.strokeStyle = '#c2a06a'
    ctx.lineWidth = 1
    ctx.strokeRect(cx + 0.5, cy + 0.5, contentW - 1, 45)
    ui.drawContain(ctx, imgs.icon_heart, cx + 8, cy + 6, 34, 34)
    ui.drawText(ctx, pct + '%', cx + 52, cy + 23, {
      size: 25, bold: true, color: pct >= 60 ? '#41684a' : '#9c5430',
    })
    ui.drawText(ctx, '实际灌溉 ' + cnt + ' / ' + total + ' 格', cx + 122, cy + 15, {
      size: 10.5, bold: true, color: '#5f4731',
    })
    ui.drawText(ctx, '通关目标 ≥ 60% · 复活最高两星', cx + 122, cy + 31, {
      size: 9.5, color: '#836748', maxWidth: contentW - 128,
    })
    cy += 48 + 4

    cy = this.drawParagraph(ctx, intro, cx, cy, 10.5, 16, '#68503a')
    for (const g of bulletGroups) {
      ui.drawText(ctx, '•', cx + 5, cy + 7, { size: 10, color: '#41684a', align: 'center' })
      cy = this.drawParagraph(ctx, g, cx + 12, cy, 9.5, 14, '#68503a')
      cy += 2
    }
    cy += 2
    ui.drawText(ctx, '本局复活 ' + (s.revives || 0) + ' / ' + rt.ads.revivesPerAttempt +
      ' · 每日 ' + daily.revive + ' / ' + rt.ads.revivesDaily, cx, cy + 8, {
      size: 9.5, color: '#836748',
    })
    if (rt.features.mockAds) {
      ui.drawText(ctx, session.adQuotaText(), cx + contentW, cy + 8, {
        size: 9, color: '#836748', align: 'right', maxWidth: contentW * 0.55,
      })
    }
    cy += 16
    if (msgLines.length) {
      cy = this.drawParagraph(ctx, msgLines, cx, cy, 10, 14, '#a54a2a')
      cy += 6
    }
    cy += 8
    if (eligible) {
      this.drawModalButton(ctx, 'reviveAd', '看广告 · 应急救援（+' + addSec + '秒）', cx, cy, contentW, 40, {
        icon: 'icon_video', size: 11.5,
      })
      cy += 46
    } else {
      ui.drawText(ctx, '当前无法继续复活，请进入结算。', cx + contentW / 2, cy + 12, {
        size: 10, bold: true, color: '#8a5a32', align: 'center',
      })
      cy += 24
    }
    this.drawModalButton(ctx, 'reviveAbandon', eligible ? '不复活，查看结算' : '查看结算', cx, cy, contentW, 36, {
      secondary: true, size: 11.5,
    })
  }

  drawSupplyModal(ctx, session, L) {
    const imgs = this.images
    const s = session.state
    const rt = session.runtime
    const scratch = this.modalMetrics(L, 0)
    const contentW = scratch.contentW
    const need = session.replacementNeed(2)
    const msgLines = session.supplyMessage ? ui.wrapLines(ctx, session.supplyMessage, contentW, 10, true) : []
    const msgH = msgLines.length ? msgLines.length * 14 + 4 : 0
    const subLines = ui.wrapLines(ctx, '本局已用满 2 次复活：可从以下补给中二选一（每次结算 1 次，每日 ' +
      rt.ads.supplyAfterTwoRevives.daily + ' 次）。满仓时必须选择现有道具替换，旧道具不返还金币。', contentW, 10.5, false)
    const contentH = 39 + 6 + subLines.length * 15 + 8 + 66 + 10 +
      (need > 0 ? 18 + 46 + 4 : 16) + msgH + 6 + 40
    const M = this.modalMetrics(L, contentH)
    this.drawPaperPanel(ctx, M.x, M.y, M.W, M.panelH)
    this.addHit('modalPanel', M.x, M.y, M.W, M.panelH)
    const cx = M.x + M.pad
    let cy = M.y + M.pad
    cy = this.drawModalHead(ctx, '失败补给（二选一）', cx, cy, contentW)
    cy += 2
    cy = this.drawParagraph(ctx, subLines, cx, cy, 10.5, 15, '#68503a')
    cy += 4

    const choices = rt.ads.supplyAfterTwoRevives.choose
    const cw = (contentW - 8) / 2
    for (let i = 0; i < choices.length; i++) {
      const c = choices[i]
      const it = session.itemById(c.id)
      const sel = session.supplyChoice === c.id
      const x = cx + i * (cw + 8)
      ctx.fillStyle = sel ? '#dce5bd' : '#f6e7c3'
      ctx.fillRect(x, cy, cw, 64)
      ctx.lineWidth = sel ? 2.5 : 1.5
      ctx.strokeStyle = sel ? '#53794c' : '#b69363'
      ctx.strokeRect(x + 1, cy + 1, cw - 2, 62)
      ui.drawContain(ctx, imgs[it.icon], x + 9, cy + 8, 32, 30)
      ui.drawText(ctx, it.name + ' ×' + c.n, x + 48, cy + 18, { size: 12, bold: true, color: '#4d3a25' })
      this.drawClippedText(ctx, it.desc, x + 48, cy + 34, cw - 54, { size: 8.5, color: '#795d40' })
      ui.drawText(ctx, sel ? '已选择' : '点击选择', x + 48, cy + 51, {
        size: 9.5, bold: true, color: sel ? '#3e6b42' : '#8a6949',
      })
      this.addHit('supplyChoice:' + c.id, x, cy, cw, 64)
    }
    cy += 64 + 10

    if (need > 0) {
      ui.drawText(ctx, '背包空位不足，请选择 ' + need + ' 件现有道具替换（已选 ' + session.supplySlots.length + ' / ' + need + '）', cx, cy + 8, {
        size: 9.5, bold: true, color: '#8a5a32',
      })
      cy += 18
      this.drawSelectableBag(ctx, session, cx, cy, contentW, session.supplySlots, 'supplySlot:', 46)
      cy += 46 + 4
    } else {
      ui.drawText(ctx, '背包空位充足，直接领取 2 件。', cx, cy + 8, { size: 10, color: '#4d7038' })
      cy += 16
    }
    if (msgLines.length) cy = this.drawParagraph(ctx, msgLines, cx, cy, 10, 14, '#a54a2a')
    cy += 6

    const ready = !!session.supplyChoice && session.validReplacementSlots(2, session.supplySlots)
    const bw = (contentW - 8) / 2
    this.drawModalButton(ctx, 'supplyCancel', '暂不领取', cx, cy, bw, 40, { secondary: true })
    if (ready) {
      this.drawModalButton(ctx, 'supplyConfirm', '看广告领取', cx + bw + 8, cy, bw, 40, { icon: 'icon_video', size: 12 })
    } else {
      const label = !session.supplyChoice ? '请先选择补给' : '请选择替换道具'
      this.drawModalButton(ctx, 'supplyNeed', label, cx + bw + 8, cy, bw, 40, { disabled: true, size: 10.5 })
    }
  }

  drawRewardReplaceModal(ctx, session, L) {
    const imgs = this.images
    const rr = session.rewardReplace
    if (!rr) return
    const it = session.itemById(rr.id)
    const scratch = this.modalMetrics(L, 0)
    const contentW = scratch.contentW
    const msgLines = session.rewardMessage ? ui.wrapLines(ctx, session.rewardMessage, contentW, 10, true) : []
    const msgH = msgLines.length ? msgLines.length * 14 + 4 : 0
    const subLines = ui.wrapLines(ctx,
      '背包已满：领取 ' + it.name + ' ×1 需要移除 1 件现有道具（旧道具不返还金币）。请点击下方要替换的槽位：',
      contentW, 10.5, false)
    const contentH = 39 + 6 + subLines.length * 15 + 8 + 46 + msgH + 8 + 38
    const M = this.modalMetrics(L, contentH)
    this.drawPaperPanel(ctx, M.x, M.y, M.W, M.panelH)
    this.addHit('modalPanel', M.x, M.y, M.W, M.panelH)
    const cx = M.x + M.pad
    let cy = M.y + M.pad
    cy = this.drawModalHead(ctx, rr.kind === 'gift' ? '领取赠礼 · 满仓替换' : '每日免费补给 · 满仓替换', cx, cy, contentW)
    cy += 2
    cy = this.drawParagraph(ctx, subLines, cx, cy, 10.5, 15, '#68503a')
    cy += 4
    this.drawSelectableBag(ctx, session, cx, cy, contentW, rr.slots, 'rewardSlot:', 46)
    cy += 46 + 4
    if (msgLines.length) cy = this.drawParagraph(ctx, msgLines, cx, cy, 10, 14, '#a54a2a')
    cy += 6
    const ready = session.validReplacementSlots(1, rr.slots)
    const bw = (contentW - 8) / 2
    this.drawModalButton(ctx, 'rewardReplaceCancel', '暂不领取', cx, cy, bw, 38, { secondary: true })
    if (ready) {
      this.drawModalButton(ctx, 'rewardReplaceConfirm', rr.kind === 'gift' ? '替换并领取' : '看广告领取',
        cx + bw + 8, cy, bw, 38, rr.kind === 'free' ? { icon: 'icon_video', size: 12 } : {})
    } else {
      this.drawModalButton(ctx, 'rewardNeed', '请选择 1 件替换', cx + bw + 8, cy, bw, 38, { disabled: true, size: 10.5 })
    }
  }

  drawAdModal(ctx, session, L) {
    const imgs = this.images
    const ad = session.adCtx
    if (!ad) return
    const scratch = this.modalMetrics(L, 0)
    const contentW = scratch.contentW
    const rewardLines = ui.wrapLines(ctx, ad.reward || '', contentW - 20, 11, true)
    const noteLines = ui.wrapLines(ctx,
      'Demo 测试配置：模拟广告不会真实播放。中途关闭会计入全屏曝光但不发奖；加载失败不计曝光、不发奖。正式构建不包含模拟广告入口。',
      contentW, 9.5, false)
    const contentH = 39 + 8 + 46 + 18 + rewardLines.length * 15 + 8 + noteLines.length * 13 + 8 + 14 + 8 + 3 * 38 + 2 * 6
    const M = this.modalMetrics(L, contentH)
    this.drawPaperPanel(ctx, M.x, M.y, M.W, M.panelH)
    this.addHit('modalPanel', M.x, M.y, M.W, M.panelH)
    const cx = M.x + M.pad
    let cy = M.y + M.pad
    cy = this.drawModalHead(ctx, '模拟广告 · 仅 Demo', cx, cy, contentW)
    cy += 6
    ctx.fillStyle = '#2f4636'
    ctx.fillRect(cx, cy, contentW, 46)
    ui.drawContain(ctx, imgs.icon_video, cx + 10, cy + 10, 26, 26)
    ui.drawText(ctx, ad.title || '激励视频', cx + 46, cy + 15, { size: 12, bold: true, color: '#fff1cf' })
    ui.drawText(ctx, '模拟广告位 · 不产生真实请求', cx + 46, cy + 31, { size: 9, color: '#cfc9a4' })
    cy += 46 + 8
    ui.drawText(ctx, '奖励说明', cx, cy + 8, { size: 12, bold: true, color: '#523b27' })
    cy += 18
    cy = this.drawParagraph(ctx, rewardLines, cx, cy, 11, 15, '#68503a')
    cy += 6
    ctx.fillStyle = '#f1e2bd'
    ctx.fillRect(cx, cy, contentW, noteLines.length * 13 + 8)
    cy = this.drawParagraph(ctx, noteLines, cx + 6, cy + 4, 9.5, 13, '#8a5a32')
    cy += 10
    ui.drawText(ctx, session.adQuotaText(), cx, cy + 6, { size: 9.5, color: '#7a6240' })
    cy += 14 + 8
    this.drawModalButton(ctx, 'adComplete', '模拟观看完成（发放奖励）', cx, cy, contentW, 38, { icon: 'icon_check' })
    cy += 38 + 6
    this.drawModalButton(ctx, 'adCancel', '模拟中途关闭（不发奖）', cx, cy, contentW, 38, { secondary: true })
    cy += 38 + 6
    this.drawModalButton(ctx, 'adError', '模拟加载失败（不计曝光）', cx, cy, contentW, 38, { secondary: true })
  }

}

module.exports = { GameRenderer, DESIGN_W, COLORS }
