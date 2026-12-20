// ============================================================
// 《水渠大作战》 微信小游戏入口（原生 Canvas 2D）
// Demo17 增量：村庄首页 / 开场剧情 / 复活续建 / 每日补给 / 排行榜 / 音效
// ============================================================
const { PIPES, NAMES, HOME_CONFIG } = require('./src/config')
const { Session } = require('./src/game/session')
const { loadMeta, saveMeta } = require('./src/game/save')
const { loadAll } = require('./src/render/assets')
const { GameRenderer } = require('./src/render/gameRenderer')
const { SoundManager } = require('./src/audio')

// ========= 1. Canvas 与屏幕信息 =========
const canvas = wx.createCanvas()
let sysInfo = typeof wx.getSystemInfoSync === 'function' ? wx.getSystemInfoSync() : {
  windowWidth: 390, windowHeight: 845, pixelRatio: 1,
}

const initialMeta = loadMeta()
const session = new Session({ meta: initialMeta, onChange: (m) => saveMeta(m) })
let renderer = null
let audio = null
let ready = false
let hidden = false
let lastNow = Date.now()
let drag = null
let audioEnabledCache = session.meta.soundEnabled

function getSafeTop() {
  if (sysInfo && sysInfo.safeArea && typeof sysInfo.safeArea.top === 'number') return sysInfo.safeArea.top
  return 0
}

function applyResize() {
  if (!renderer) return
  renderer.resize(sysInfo.windowWidth, sysInfo.windowHeight, sysInfo.pixelRatio || 1, getSafeTop())
}

function flushSound() {
  if (!audio) return
  if (audioEnabledCache !== session.meta.soundEnabled) {
    audioEnabledCache = session.meta.soundEnabled
    audio.setEnabled(audioEnabledCache)
  }
  audio.handleEvents(session.drainEvents())
}

function click() {
  if (audio) audio.play('click')
}

// ========= 2. 触摸 / 鼠标输入 =========
function stepClock(now) {
  let dt = (now - lastNow) / 1000
  lastNow = now
  if (dt < 0) dt = 0
  if (dt > 0.5) dt = 0.5
  if (ready && session.state && !hidden) {
    // 真实时间推进到此刻：倒计时归零自动放水（含点击发生于两帧之间的到期瞬间）
    if (session.advance(dt)) session.beginFlow(now)
    session.updateFlow(now)
    flushSound()
  }
}

function onTouchStart(clientX, clientY) {
  if (!ready || !renderer) return
  stepClock(Date.now())
  const s = session.state
  if (!s) return
  const p = renderer.toLogical(clientX, clientY)
  const hit = renderer.findHit(p.x, p.y)

  if (s.overlay) {
    if (hit) handleHit(hit)
    flushSound()
    return
  }
  if (!hit) return

  // 从当前材料槽起手：支持拖动到田格（维修中禁用）
  if (hit.id === 'currentSlot') {
    if (!s.ended && !s.flowing && !s.repair && s.queue.length) {
      drag = { startX: clientX, startY: clientY, moved: false }
    }
    return
  }
  handleHit(hit)
  flushSound()
}

function onTouchMove(clientX, clientY) {
  if (!ready || !renderer || !drag) return
  const s = session.state
  if (!s) return
  if (Math.abs(clientX - drag.startX) + Math.abs(clientY - drag.startY) > 6) drag.moved = true
  if (drag.moved && s.queue && s.queue.length) {
    const p = renderer.toLogical(clientX, clientY)
    renderer.ghost = { x: p.x, y: p.y, mask: s.queue[0].mask }
  }
}

function onTouchEnd(clientX, clientY) {
  if (!ready || !renderer || !drag) return
  const s = session.state
  const d = drag
  drag = null
  renderer.ghost = null
  if (!s) return
  if (d.moved) {
    const p = renderer.toLogical(clientX, clientY)
    const hit = renderer.findHit(p.x, p.y)
    if (hit && hit.id.indexOf('cell:') === 0) {
      session.clearMode()
      // 拖拽到已占格视为非法放置，不触发撤回
      session.operate(hit.id.slice(5), true)
    } else {
      session._emit('invalid')
      session.say('拖到田格内才会消耗当前材料。')
    }
  } else {
    session.clearMode()
    if (s.tutorialStep === 1) {
      session.say('阿石：试试再次点击黄色 ↶ 标记的水渠。')
    } else if (s.queue[0] && PIPES[s.queue[0].mask]) {
      session.say('当前：' + NAMES[s.queue[0].mask] + '。点击田格或拖动材料。')
    }
  }
  flushSound()
}

function onTouchCancel() {
  drag = null
  if (renderer) renderer.ghost = null
}

function handleHit(hit) {
  const s = session.state
  if (!s) return
  const id = hit.id

  if (id === 'modalPanel') return
  if (id === 'overlayBg' || id === 'closeModal') { click(); session.dismissOverlay(); return }

  // ---------- 村庄首页 ----------
  if (id === 'homeContinue') { click(); session.homeContinue(); return }
  if (id === 'homeShop') { click(); session.homeTapShop(); return }
  if (id === 'homeBag') { click(); session.homeTapBag(); return }
  if (id === 'homeFields') { click(); session.homeTapLevels(); return }
  if (id === 'homeRank') { click(); session.homeTapRank(); return }
  if (id === 'homeWell') { click(); session.homeTapWell(); return }
  if (id === 'homeSettings') { click(); session.homeTapSettings(); return }
  if (id === 'homeLastResult') { click(); session.homeTapLastResult(); return }
  if (id === 'homeTerrain') { click(); session.homeTapLevels(); return }
  if (id === 'introConfirm') { click(); session.introConfirm(); return }

  // ---------- 设置 / 仓库 / 免费补给页 ----------
  if (id === 'settingsSound') { session.settingsToggleSound(); return }
  if (id === 'settingsMotion') { click(); session.settingsToggleMotion(); return }
  if (id === 'settingsHelp') { click(); session.settingsOpenHelp(); return }
  if (id === 'settingsHome') { click(); session.settingsHome(); return }
  if (id === 'help') { click(); session.openHelp(); return }
  if (id === 'helpOK') { click(); session.closeHelp(); return }
  if (id === 'bagHome') { click(); session.bagHome(); return }
  if (id === 'bagShop') { click(); session.bagShop(); return }
  if (id === 'homeSupplyHome') { click(); session.homeSupplyHome(); return }

  // ---------- 每日免费补给 / 赠礼领取 ----------
  if (id.indexOf('dailyFree:') === 0) { click(); session.openRewardReplace('free', id.slice(10)); return }
  if (id.indexOf('giftClaim:') === 0) { click(); session.openRewardReplace('gift', id.slice(10)); return }
  if (id.indexOf('rewardSlot:') === 0) { click(); session.rewardReplaceToggleSlot(Number(id.slice(11))); return }
  if (id === 'rewardReplaceConfirm') { click(); session.rewardReplaceConfirm(); return }
  if (id === 'rewardReplaceCancel') { click(); session.rewardReplaceCancel(); return }

  // ---------- 模拟广告弹窗 ----------
  if (id === 'adComplete') { click(); session.mockAdFinish('complete'); return }
  if (id === 'adCancel') { click(); session.mockAdFinish('cancel'); return }
  if (id === 'adError') { click(); session.mockAdFinish('error'); return }

  // ---------- 应急救援 / 维修 / 补给 ----------
  if (id === 'reviveAd') { click(); session.reviveAdStart(); return }
  if (id === 'reviveAbandon') { click(); session.abandonRevive(); return }
  if (id.indexOf('repairMask:') === 0) { session.repairChooseMask(Number(id.slice(11))); return }
  if (id === 'repairConfirm') { click(); session.repairConfirm(); return }
  if (id === 'repairFinish') { click(); session.repairFinish(); return }
  if (id === 'failedSupply') { click(); session.openSupply(); return }
  if (id.indexOf('supplyChoice:') === 0) { click(); session.supplySelect(id.slice(13)); return }
  if (id.indexOf('supplySlot:') === 0) { click(); session.supplyToggleSlot(Number(id.slice(11))); return }
  if (id === 'supplyConfirm') { click(); session.supplyConfirm(); return }
  if (id === 'supplyCancel') { click(); session.supplyBack(); return }

  // ---------- 排行榜 ----------
  if (id.indexOf('rankTab:') === 0) { click(); session.setRankTab(id.slice(8)); return }
  if (id.indexOf('rankLevel:') === 0) { click(); session.setRankLevel(Number(id.slice(10))); return }
  if (id === 'rankBack') { click(); session.rankBack(); return }

  // ---------- 关卡内操作 ----------
  if (id === 'stage') { click(); session.openLevels(); return }
  if (id === 'skill') { session.skill(); return }
  if (id.indexOf('bag:') === 0) { session.item(Number(id.slice(4))); return }
  if (id === 'discard') { session.discard(); return }
  if (id === 'flow') {
    if (s.ended) { click(); session.showResult() }
    else session.beginFlow(Date.now())
    return
  }
  if (id.indexOf('cell:') === 0) { session.operate(id.slice(5)); return }

  // ---------- 关卡筹备（单页：角色 + 真实背包） ----------
  if (id.indexOf('prepRole:') === 0) { click(); session.prepSelectRole(Number(id.slice(9))); return }
  if (id === 'prepCancel') { click(); session.cancelPrep(); return }
  if (id === 'prepStart') { click(); session.prepConfirm(); return }

  // ---------- 商店 ----------
  if (id.indexOf('shopBuy:') === 0) { click(); session.shopBuy(id.slice(8)); return }
  if (id === 'shopExpand') { click(); session.shopExpand(); return }
  if (id === 'shopTestFund') { click(); session.shopTestFund(); return }
  if (id === 'shopCancel') { click(); session.shopCancel(); return }
  if (id === 'shopContinue') { click(); session.shopContinue(); return }
  if (id === 'shopRank') { click(); session.openRank('shop'); return }

  // ---------- 选关 / 结算 ----------
  if (id.indexOf('pickLevel:') === 0) { click(); session.pickLevel(Number(id.slice(10))); return }
  if (id === 'levelsHome') { click(); session.levelsHome(); return }
  if (id === 'levelsRank') { click(); session.levelsOpenRank(); return }
  if (id === 'restart' || id === 'retry') { click(); session.retry(); return }
  if (id === 'next' || id === 'resultNext') { click(); session.resultNext(); return }
  if (id === 'resultHome') { click(); session.enterHome('result'); return }
  if (id === 'done') { click(); session.levelsDone(); return }
}

if (wx.onTouchStart) wx.onTouchStart(e => {
  const t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0])
  if (t) onTouchStart(t.clientX, t.clientY)
})
if (wx.onTouchMove) wx.onTouchMove(e => {
  const t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0])
  if (t) onTouchMove(t.clientX, t.clientY)
})
if (wx.onTouchEnd) wx.onTouchEnd(e => {
  const t = (e.changedTouches && e.changedTouches[0]) || (e.touches && e.touches[0])
  if (t) onTouchEnd(t.clientX, t.clientY)
  else onTouchCancel()
})
if (wx.onTouchCancel) wx.onTouchCancel(() => onTouchCancel())

if (wx.onHide) wx.onHide(() => {
  hidden = true
  if (audio) audio.stopWaterLoop()
  try { saveMeta(session.meta) } catch (e) { /* ignore */ }
})
if (wx.onShow) wx.onShow(() => { hidden = false; lastNow = Date.now() })
if (wx.onWindowResize) wx.onWindowResize(res => {
  sysInfo = { ...sysInfo, windowWidth: res.windowWidth || sysInfo.windowWidth, windowHeight: res.windowHeight || sysInfo.windowHeight }
  applyResize()
})

// ========= 3. 主循环 =========
function loop() {
  const now = Date.now()
  stepClock(now)
  if (ready && session.state) renderer.draw(session, now)
  requestAnimationFrame(loop)
}

// ========= 4. 启动与资源加载 =========
function init() {
  renderer = new GameRenderer(canvas, {})
  applyResize()

  const ctx = canvas.getContext('2d')
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.fillStyle = '#243c2d'
  ctx.fillRect(0, 0, canvas.width, canvas.height)

  loadAll(
    (loaded, total) => {
      const k = renderer.pixelRatio * renderer.scale
      ctx.setTransform(k, 0, 0, k, renderer.pixelRatio * renderer.offsetX, 0)
      ctx.fillStyle = '#243c2d'
      ctx.fillRect(0, 0, 390, renderer.totalH)
      ctx.fillStyle = '#fff1cf'
      ctx.font = 'bold 16px sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('水渠大作战 · 加载素材 ' + Math.floor(loaded / total * 100) + '%', 195, renderer.totalH / 2)
    },
    (images) => {
      renderer.images = images
      // 新版本初始页为村庄；刷新恢复最近关卡/结算检查点（不弹窗、不重复发奖）
      session.restoreProgress()
      audio = new SoundManager({ enabled: session.meta.soundEnabled })
      audioEnabledCache = session.meta.soundEnabled
      session.drainEvents()
      ready = true
      lastNow = Date.now()
      console.log('[水渠大作战] 素材加载完成，共 ' + Object.keys(images).length + ' 项资源')
      console.log('[水渠大作战] 模式:', session.runtime.buildMode, '屏幕:', sysInfo.windowWidth, sysInfo.windowHeight, 'dpr:', sysInfo.pixelRatio)
      console.log('[水渠大作战] 首页热点:', Object.keys(HOME_CONFIG.hotspots).join(','))
    }
  )
}

init()
requestAnimationFrame(loop)
