// ============================================================
// Session —— 局内状态机、真实背包事务、金币商店与关卡筹备
// 状态：READY / BUILDING(首关教学 PLACE_GUIDE→UNDO_GUIDE→FREE_PLAY) /
//       FLOWING / REPAIR(应急救援) / RESULT / SHOP / PREPARE / LEVEL_SELECT
// 规则依据：《水渠大作战》最新版开发说明（2026-12-20）+ HTML Demo 第 20 版
// 纯逻辑，不依赖渲染与平台 API，可脱离微信运行单元测试
// ============================================================
const {
  ROLES, ITEMS, LEVELS, DEFAULT_LEVEL_INDEX, NAMES, DIRS, TERRAINS,
  FREE_DISCARDS, PIPES, PIPE_BY_MASK, ECONOMY, TUTORIAL, rotateMask, MASKS,
  RUNTIME, createRuntimeConfig, RANK_MOCK, HOME_STORY, REPAIR_CONFIG,
} = require('../config')

function saveKeyForMode(mode) {
  return mode === 'production' ? 'shuiqu_battle_save_v3' : 'shuiqu_battle_save_v3_demo'
}
function legacySaveKeyForMode(mode) {
  return mode === 'production' ? 'shuiqu_battle_save_v2' : 'shuiqu_battle_save_v2_demo'
}
// 每日重置使用中国时区（UTC+8）
function chinaDay(now) {
  const d = new Date((now == null ? Date.now() : now) + 8 * 3600 * 1000)
  return d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate()
}
const { buildLevel } = require('./levelFactory')
const {
  simulateWater, key, pos, inside, sourceEntries, landCount, isPlaceableTerrain,
} = require('./water')
const { computeScore } = require('./score')

const MAP_REVISION = 2

const PHASES = {
  READY: 'READY',
  BUILDING: 'BUILDING',
  FLOWING: 'FLOWING',
  REPAIR: 'REPAIR',
  RESULT: 'RESULT',
  SHOP: 'SHOP',
  PREPARE: 'PREPARE',
  LEVEL_SELECT: 'LEVEL_SELECT',
}

// ---------------- 存档进度模型（schemaVersion 2） ----------------

function defaultDaily() {
  return { adDay: 0, exposures: 0, revive: 0, supply: 0, freeTime: 0, freeCross: 0 }
}

function defaultMeta() {
  return {
    schemaVersion: 3,
    gold: ECONOMY.initialGold,
    bagCapacity: ECONOMY.initialBagCapacity,
    bagSlots: new Array(ECONOMY.initialBagCapacity).fill(null),
    firstClearRewardedLevelIds: [],
    claimedGiftIds: [],
    unlockedLevelIndex: 0,
    bestResults: {},
    lastIndex: 0,
    lastRole: 0,
    testFunded: false,
    checkpoint: null,
    // v3 新增
    daily: defaultDaily(),
    lastFullscreen: 0,
    lastInterstitial: 0,
    gamesSinceInterstitial: 0,
    failStreak: 0,
    soundEnabled: true,
    reduceMotion: false,
    introSeen: false,
    // v2 地图修订：十关重构；旧 2-10 关成绩归档，不与新地图排行比较
    mapRevision: MAP_REVISION,
    legacyBestResults: {},
  }
}

function normalizeMeta(raw) {
  const base = defaultMeta()
  if (!raw || typeof raw !== 'object') return base
  // 兼容 v2 → v3 迁移；其他版本丢弃
  if (raw.schemaVersion !== 2 && raw.schemaVersion !== 3) return base
  const cap = Math.max(
    ECONOMY.initialBagCapacity,
    Math.min(ECONOMY.maxBagCapacity, Math.floor(Number(raw.bagCapacity) || base.bagCapacity))
  )
  const validItem = id => ITEMS.some(it => it.id === id)
  const bagSlots = []
  for (let i = 0; i < cap; i++) {
    const v = Array.isArray(raw.bagSlots) ? raw.bagSlots[i] : null
    bagSlots.push(validItem(v) ? v : null)
  }
  const unlockedLevelIndex = Math.max(
    0,
    Math.min(LEVELS.length - 1, Math.floor(Number(raw.unlockedLevelIndex) || 0))
  )
  const levelIds = LEVELS.map(l => l.id)
  const rewards = Array.isArray(raw.firstClearRewardedLevelIds)
    ? [...new Set(raw.firstClearRewardedLevelIds.filter(id => levelIds.includes(id)))]
    : []
  const giftIds = ECONOMY.gifts.map(g => g.id)
  const gifted = Array.isArray(raw.claimedGiftIds)
    ? [...new Set(raw.claimedGiftIds.filter(id => giftIds.includes(id)))]
    : []
  const normalizeBest = (src) => {
    const out = {}
    if (!src || typeof src !== 'object') return out
    for (const k of Object.keys(src)) {
      const v = src[k]
      if (!v || typeof v !== 'object') continue
      let standard = null
      if (v.standard && typeof v.standard === 'object') {
        standard = {
          score: Math.max(0, Math.floor(Number(v.standard.score) || 0)),
          time: Math.max(0, Math.ceil(Number(v.standard.time) || 0)),
          stars: Math.max(0, Math.min(3, Math.floor(Number(v.standard.stars) || 0))),
          revives: Math.max(0, Math.floor(Number(v.standard.revives) || 0)),
        }
      }
      out[k] = {
        stars: Math.max(0, Math.min(3, Math.floor(Number(v.stars) || 0))),
        score: Math.max(0, Math.floor(Number(v.score) || 0)),
        standard,
      }
    }
    return out
  }
  const bestResults = normalizeBest(raw.bestResults)
  const legacyBestResults = normalizeBest(raw.legacyBestResults)
  const rawRevision = Math.max(0, Math.floor(Number(raw.mapRevision) || 1))
  const migratedFromMapRevision = rawRevision < MAP_REVISION
  if (migratedFromMapRevision) {
    // 旧地图（三关）第 2-10 关成绩归档，仅保留第 1 关同图成绩
    for (const k of Object.keys(bestResults)) {
      if (k !== '1') {
        if (!legacyBestResults[k]) legacyBestResults[k] = bestResults[k]
        delete bestResults[k]
      }
    }
  }
  const lastIndex = Math.min(unlockedLevelIndex, Math.max(0, Math.floor(Number(raw.lastIndex) || 0)))
  const lastRole = ROLES[raw.lastRole] ? Math.floor(Number(raw.lastRole)) : 0
  let checkpoint = raw.checkpoint && typeof raw.checkpoint === 'object' && raw.checkpoint.result
    ? raw.checkpoint
    : null
  // 旧地图检查点不兼容：仅保留第 1 关（地图未变）
  if (migratedFromMapRevision && checkpoint) {
    if (checkpoint.index === 0 && (checkpoint.mapRevision == null || checkpoint.mapRevision === MAP_REVISION)) {
      checkpoint = { ...checkpoint, mapRevision: MAP_REVISION }
    } else {
      checkpoint = null
    }
  }
  const rd = raw.daily && typeof raw.daily === 'object' ? raw.daily : {}
  const daily = {
    adDay: Math.max(0, Math.floor(Number(rd.adDay) || 0)),
    exposures: Math.max(0, Math.floor(Number(rd.exposures) || 0)),
    revive: Math.max(0, Math.floor(Number(rd.revive) || 0)),
    supply: Math.max(0, Math.floor(Number(rd.supply) || 0)),
    freeTime: Math.max(0, Math.floor(Number(rd.freeTime) || 0)),
    freeCross: Math.max(0, Math.floor(Number(rd.freeCross) || 0)),
  }
  return {
    schemaVersion: 3,
    gold: Math.max(0, Math.floor(Number(raw.gold) || 0)),
    bagCapacity: cap,
    bagSlots,
    firstClearRewardedLevelIds: rewards,
    claimedGiftIds: gifted,
    unlockedLevelIndex,
    bestResults,
    lastIndex,
    lastRole,
    testFunded: typeof raw.testFunded === 'boolean'
      ? (RUNTIME.features.testFund ? raw.testFunded : false)
      : false,
    checkpoint,
    daily,
    lastFullscreen: Math.max(0, Number(raw.lastFullscreen) || 0),
    lastInterstitial: Math.max(0, Number(raw.lastInterstitial) || 0),
    gamesSinceInterstitial: Math.max(0, Math.floor(Number(raw.gamesSinceInterstitial) || 0)),
    failStreak: Math.max(0, Math.floor(Number(raw.failStreak) || 0)),
    soundEnabled: raw.soundEnabled !== false,
    reduceMotion: !!raw.reduceMotion,
    introSeen: raw.introSeen != null ? !!raw.introSeen : unlockedLevelIndex > 0,
    mapRevision: MAP_REVISION,
    legacyBestResults,
  }
}

function bagCountOf(bag) {
  if (!Array.isArray(bag)) return 0
  let c = 0
  for (const id of bag) if (id) c++
  return c
}

class Session {
  constructor(options = {}) {
    this.meta = options.meta ? normalizeMeta(options.meta) : defaultMeta()
    this.onChange = options.onChange || null
    // 随机源：默认 Math.random；测试可注入确定性 RNG（推车 / 关卡队列）
    this.random = typeof options.random === 'function' ? options.random : null
    this.runtime = options.runtime || RUNTIME
    this.now = typeof options.now === 'function' ? options.now : (() => Date.now())
    this.state = null
    this.prep = null
    this.shopCtx = null
    this.shopNotice = ''
    // v3：村庄首页 / 弹窗上下文 / 排行榜 / 广告与每日奖励状态
    this.homeActive = this.runtime.home.initialScreen !== 'game'
    this.homeMessage = ''
    this.bagMessage = ''
    this.homeSupplyMessage = ''
    this.settingsMessage = ''
    this.resultMessage = ''
    this.supplyMessage = ''
    this.rewardMessage = ''
    this.adMessage = ''
    this.helpReturn = null
    this.adCtx = null
    this.supplyChoice = null
    this.supplySlots = []
    this.rewardReplace = null
    this.rankFrom = 'home'
    this.rankTab = 'progress'
    this.rankLevel = 1
    this.events = []
    this._lastClockSecond = null
  }

  _changed() {
    if (typeof this.onChange === 'function') this.onChange(this.meta)
  }

  _emit(type, payload) {
    this.events.push({ type, ...(payload || {}) })
  }

  // 取出并清空待播放音效事件（UI / 音频管理器消费，逻辑测试可断言）
  drainEvents() {
    const out = this.events
    this.events = []
    return out
  }

  _rand() { return this.random || Math.random }

  itemPrice(id) {
    const p = this.runtime.prices && this.runtime.prices[id]
    if (p != null) return p
    const it = this.itemById(id)
    return it ? it.price : 0
  }

  // 每日数据（中国时区）：跨天时重置广告/复活/补给/免费补给计数
  ensureDaily() {
    const day = chinaDay(this.now())
    const d = this.meta.daily || defaultDaily()
    if (d.adDay !== day) {
      d.adDay = day
      d.exposures = 0
      d.revive = 0
      d.supply = 0
      d.freeTime = 0
      d.freeCross = 0
      this.meta.daily = d
      this._changed()
    }
    return d
  }

  adsAvailable() {
    if (!this.runtime.features.mockAds) return false
    const d = this.ensureDaily()
    return d.exposures < this.runtime.ads.dailyFullScreenExposureLimit
  }

  adQuotaText() {
    const d = this.ensureDaily()
    return '今日全屏广告 ' + d.exposures + ' / ' + this.runtime.ads.dailyFullScreenExposureLimit +
      ' · 复活 ' + d.revive + ' / ' + this.runtime.ads.revivesDaily
  }

  tutorialDone() {
    return this.meta.firstClearRewardedLevelIds.includes(1) || this.meta.unlockedLevelIndex > 0
  }

  nextHomeIndex() {
    for (let i = 0; i < LEVELS.length; i++) {
      if (!this.meta.firstClearRewardedLevelIds.includes(LEVELS[i].id)) return i
    }
    return null
  }

  // 大厅可操作条件：已结算并提交（不含等待复活）或位于村庄且已完成教学
  lobbyAllowed() {
    const s = this.state
    const endedOk = !!(s && s.ended && s.result && s.result.committed && !s.awaitingRevive)
    const homeOk = !!(this.homeActive && this.tutorialDone())
    return endedOk || homeOk
  }

  pendingGifts() {
    return ECONOMY.gifts
      .filter(g => this.isItemUnlocked(g.id) && !this.meta.claimedGiftIds.includes(g.id))
      .map(g => g.id)
  }

  freeKey(id) { return id === 'time' ? 'freeTime' : 'freeCross' }

  // 每日免费补给剩余可领取种类数（村庄水井显示）
  freeDailyCount() {
    const d = this.ensureDaily()
    let c = 0
    for (const id of ['time', 'cross']) {
      if (this.isItemUnlocked(id) && (d[this.freeKey(id)] || 0) < 1) c++
    }
    return c
  }

  freeEligible(id) {
    if (!['time', 'cross'].includes(id)) return false
    if (!this.lobbyAllowed() || !this.isItemUnlocked(id)) return false
    if (!this.adsAvailable()) return false
    const d = this.ensureDaily()
    return (d[this.freeKey(id)] || 0) < 1
  }

  // ---------------- 真实库存奖励计划（先校验、后广告、最后原子发放） ----------------

  bagCount(bag) { return bagCountOf(bag) }

  freeSlot() { return this.meta.bagSlots.indexOf(null) }

  replacementNeed(n) {
    return Math.max(0, n - (this.meta.bagCapacity - bagCountOf(this.meta.bagSlots)))
  }

  validReplacementSlots(n, slots) {
    const need = this.replacementNeed(n)
    return Array.isArray(slots) && slots.length === need &&
      new Set(slots).size === slots.length &&
      slots.every(i => Number.isInteger(i) && i >= 0 && i < this.meta.bagCapacity && !!this.meta.bagSlots[i])
  }

  createRewardPlan(id, n, slots = []) {
    if (!this.itemById(id) || !Number.isInteger(n) || n < 1) return null
    if (!this.validReplacementSlots(n, slots)) return null
    return {
      id, n,
      slots: [...slots],
      before: [...this.meta.bagSlots],
      capacity: this.meta.bagCapacity,
    }
  }

  rewardPlanValid(plan) {
    const m = this.meta
    return !!plan &&
      m.bagCapacity === plan.capacity &&
      m.bagSlots.length === plan.before.length &&
      m.bagSlots.every((id, i) => id === plan.before[i]) &&
      this.validReplacementSlots(plan.n, plan.slots)
  }

  grantPlannedReward(plan) {
    if (!this.rewardPlanValid(plan)) return false
    const bag = [...this.meta.bagSlots]
    for (const i of plan.slots) bag[i] = null
    let left = plan.n
    for (let i = 0; i < bag.length && left > 0; i++) {
      if (!bag[i]) { bag[i] = plan.id; left-- }
    }
    if (left > 0) return false
    this.meta.bagSlots = bag
    if (this.state) this.state.bag = bag.slice(0, this.meta.bagCapacity)
    return true
  }

  rewardPlanNotice(plan) {
    if (!plan) return ''
    const it = this.itemById(plan.id)
    const name = it ? it.name : plan.id
    const removed = plan.slots.map(i => this.itemById(plan.before[i])).filter(Boolean).map(it2 => it2.name)
    return name + ' ×' + plan.n + (removed.length ? '，替换移除：' + removed.join('、') + '（旧道具不返还金币）' : '')
  }

  // ---------------- 进度 / 解锁 / 背包查询 ----------------

  highestUnlockedLevelNumber() { return this.meta.unlockedLevelIndex + 1 }

  isLevelUnlocked(index) {
    return index >= 0 && index < LEVELS.length && index <= this.meta.unlockedLevelIndex
  }

  isRoleUnlocked(roleIndex) {
    const r = ROLES[roleIndex]
    if (!r) return false
    const need = r.unlockFromLevel == null ? 1 : r.unlockFromLevel
    return need <= this.highestUnlockedLevelNumber()
  }

  isItemUnlocked(itemId) {
    const it = this.itemById(itemId)
    if (!it || it.unlockFromLevel == null) return false
    return it.unlockFromLevel <= this.highestUnlockedLevelNumber()
  }

  itemById(id) { return ITEMS.find(it => it.id === id) }

  bestOfLevel(index) {
    const def = LEVELS[index]
    if (!def) return null
    return this.meta.bestResults[String(def.id)] || null
  }

  _giftNames(ids) {
    return ids.map(id => {
      const it = this.itemById(id)
      return it ? it.name : id
    }).join('、')
  }

  // 领取一次性赠礼：满仓时保留待领取资格（不超仓、不重复）
  claimGifts() {
    const got = []
    for (const id of this.pendingGifts()) {
      const slot = this.freeSlot()
      if (slot < 0) break
      this.meta.bagSlots[slot] = id
      this.meta.claimedGiftIds.push(id)
      got.push(id)
    }
    if (got.length) {
      this._emit('gift')
      this._changed()
    }
    return got
  }

  // ---------------- 开局 / 重试 / 恢复 ----------------

  _newPiece(s, mask) {
    s.pieceSeq = (s.pieceSeq || 0) + 1
    return { instanceId: 'p' + (s.index + 1) + '-' + s.pieceSeq, mask }
  }

  _beginLevel(index, roleIndex, options = {}) {
    const level = buildLevel(index, this.random ? { random: this.random } : undefined)
    const roleIdx = index === 0 ? 0 : roleIndex
    const role = ROLES[roleIdx] || ROLES[0]

    // 连续失败保护：非教学关且连续最终失败 ≥ 阈值时，隔一个石块移除一个
    const assisted = !options.restoring && index > 0 &&
      this.meta.failStreak >= this.runtime.protection.consecutiveFinalFailedAttempts
    const terrain = { ...level.terrain }
    if (assisted) {
      const rocks = []
      for (const [r, c, t] of LEVELS[index].blocks) if (t === 'rock') rocks.push(r + ',' + c)
      for (let i = 0; i < rocks.length; i += 2) delete terrain[rocks[i]]
    }
    const land = landCount(level, terrain)
    const base = Math.round(30 + land * 1.5)

    if (!options.restoring) {
      this.claimGifts()
      this._emit('start')
    }

    this.homeActive = false
    this.overlay = null
    this.adCtx = null
    this.supplyChoice = null
    this.supplySlots = []
    this.rewardReplace = null
    this.resultMessage = ''
    this.adMessage = ''
    this._lastClockSecond = null

    const pipes = {}
    for (const k of Object.keys(level.initialPipes)) {
      pipes[k] = {
        ...level.initialPipes[k],
        pipeId: (PIPE_BY_MASK[level.initialPipes[k].mask] || {}).id,
      }
    }
    const queue = level.initialQueue.map((mask, i) => ({
      instanceId: 'p' + (index + 1) + '-' + (i + 1),
      mask,
    }))
    const bag = this.meta.bagSlots.slice(0, this.meta.bagCapacity)

    this.prep = null
    this.shopCtx = null
    this.shopNotice = ''

    this.state = {
      index,
      role: roleIdx,
      level,
      phase: PHASES.READY,
      terrain,
      pipes,
      assisted,
      revives: 0,
      reviveAdded: 0,
      awaitingRevive: false,
      queue,
      pieceSeq: queue.length,
      // 首关教学：0=PLACE_GUIDE 1=UNDO_GUIDE 2=FREE_PLAY
      tutorialRoute: index === 0 ? (level.tutorialRoute || []).slice() : [],
      tutorialStep: index === 0 ? 0 : 2,
      undoHintShown: false,
      started: false,
      ended: false,
      flowing: false,
      remaining: base,
      base,
      elapsed: 0,
      discards: level.freeDiscards || FREE_DISCARDS,
      discardUsed: 0,
      // 真实背包事务：局内快照 currentBag / 局前 immutable inventoryAtStart
      bag,
      bagCapacity: this.meta.bagCapacity,
      inventoryAtStart: bag.slice(),
      used: {},
      itemCross: 0,
      penalty: 0,
      crossPlacedNonSkill: false,
      skillUsed: false,
      skillUseCount: 0,
      stash: null,
      stashCycle: false,
      mode: null,
      moveFrom: null,
      last: null,
      lastUndoFx: null,
      hint: null,
      result: null,
      wet: new Set(),
      speech: index === 0 ? TUTORIAL.enterSpeech
        : (assisted
          ? '连续失败保护已开启：移除部分障碍，本局挑战自动达成，不计入单关榜。'
          : role.enter + ' 点选空格开始铺渠。'),
      overlay: null,
      flowStart: 0,
      flowDuration: 0,
      flowMaxDepth: 0,
      sim: null,
      repair: null,
    }

    this.meta.lastIndex = index
    this.meta.lastRole = roleIdx
    if (!options.restoring) this.meta.checkpoint = null
    this._changed()
    return this.state
  }

  startTutorial() {
    return this._beginLevel(0, 0, {})
  }

  /**
   * 开局入口：第 1 关固定阿石教学；其余关卡要求已解锁且角色可用。
   * 背包全部自动携带（复制真实库存为局内快照），不再逐个选择道具。
   */
  startLevel(index = DEFAULT_LEVEL_INDEX, roleIndex = 0, options = {}) {
    if (index === 0) return this.startTutorial()
    if (index < 0 || index >= LEVELS.length) return null
    if (!this.isLevelUnlocked(index)) return null
    if (!ROLES[roleIndex] || !this.isRoleUnlocked(roleIndex)) return null
    return this._beginLevel(index, roleIndex, { restoring: !!options.restoring })
  }

  retry() {
    const s = this.state
    if (!s || !s.ended || !s.result || !s.result.committed) return null
    return this._beginLevel(s.index, s.role, {})
  }

  /**
   * 刷新/重启恢复：回到村庄首页；若存在已结算检查点则还原结算现场（不弹结果），
   * 不会重新发金币或重复扣道具。未结算的局内消耗不写入持久库存。
   * 返回是否还原了检查点。
   */
  restoreProgress() {
    const m = this.meta
    const idx = Math.max(0, Math.min(LEVELS.length - 1, m.lastIndex || 0))
    let roleIdx = idx === 0 ? 0 : m.lastRole
    if (!ROLES[roleIdx] || (idx > 0 && !this.isRoleUnlocked(roleIdx))) roleIdx = 0
    const s = this._beginLevel(idx, roleIdx, { restoring: true })
    const cp = m.checkpoint
    let restored = false
    if (cp && cp.index === idx && cp.result && cp.pipes && cp.terrain) {
      const pipes = {}
      for (const k of Object.keys(cp.pipes)) pipes[k] = { ...cp.pipes[k] }
      s.pipes = pipes
      s.terrain = { ...cp.terrain }
      s.elapsed = cp.elapsed || 0
      s.remaining = cp.remaining || 0
      s.base = cp.base != null ? cp.base : s.base
      s.revives = cp.revives || 0
      s.reviveAdded = cp.reviveAdded || 0
      s.assisted = !!cp.assisted
      s.ended = true
      s.started = true
      s.tutorialStep = 2
      s.awaitingRevive = false
      s.wet = new Set(cp.wet || [])
      s.result = { ...cp.result, sim: null }
      if (s.result.supplyClaimed == null) s.result.supplyClaimed = false
      s.bag = m.bagSlots.slice(0, m.bagCapacity)
      if (Array.isArray(cp.queue) && cp.queue.length) {
        s.queue = cp.queue.map(p => ({ instanceId: p.instanceId, mask: p.mask }))
        s.pieceSeq = s.queue.length + 10000
      }
      s.last = null
      s.phase = PHASES.RESULT
      s.flowing = false
      s.speech = s.result.passed ? '本关已通关，可继续补给和筹备。' : '本局消耗的道具已恢复，可重试或补给。'
      restored = true
    } else if (cp) {
      m.checkpoint = null
      this._changed()
    }
    // 新版本初始页为村庄（Demo17）；未领取的教学赠礼在真正进入教学时发放
    this.homeActive = true
    s.overlay = null
    this.adCtx = null
    this.rewardReplace = null
    this.prep = null
    this.shopCtx = null
    return restored
  }

  // ---------------- 村庄首页 / 开场剧情 / 设置 ----------------

  enterHome(from = 'home') {
    this.homeActive = true
    this.prep = null
    this.shopCtx = null
    this.adCtx = null
    this.rewardReplace = null
    if (this.state) this.state.overlay = null
    return true
  }

  homeSummary() {
    const m = this.meta
    const cleared = m.firstClearRewardedLevelIds.length
    const stars = Object.values(m.bestResults).reduce((sum, v) => sum + (v.stars || 0), 0)
    const next = this.nextHomeIndex()
    const free = this.freeDailyCount()
    return {
      cleared,
      total: LEVELS.length,
      stars,
      maxStars: LEVELS.length * 3,
      bar: Math.round(cleared / LEVELS.length * 100),
      next,
      freeCount: free,
      profileRole: ROLES[m.lastRole] ? m.lastRole : 0,
      taught: this.tutorialDone(),
      introSeen: !!m.introSeen,
      gold: m.gold,
      bagCount: bagCountOf(m.bagSlots),
      capacity: m.bagCapacity,
      hasLastResult: !!(this.state && this.state.result && this.state.result.committed),
      message: this.homeMessage,
      startLabel: next === null ? '选择复耕关卡' : (!this.tutorialDone() ? (m.introSeen ? '继续教学' : '开始游戏') : '继续闯关'),
    }
  }

  beginFirstVisit() {
    if (!this.homeActive || this.tutorialDone() || !this.state) return false
    if (this.meta.introSeen) {
      this.startTutorial()
      return true
    }
    this.state.overlay = 'intro'
    this.homeMessage = ''
    return true
  }

  introConfirm() {
    const s = this.state
    if (!this.homeActive || !s || s.overlay !== 'intro') return false
    this.meta.introSeen = true
    this._changed()
    this.startTutorial()
    return true
  }

  homeContinue() {
    if (!this.homeActive) return false
    if (!this.tutorialDone()) return this.beginFirstVisit()
    const next = this.nextHomeIndex()
    if (next === null) return this.openLevels()
    if (next === 0) { this.startTutorial(); return true }
    return this.openShop(next, 'home')
  }

  _homeLocked() {
    this.homeMessage = '先跟阿石修好第一段水渠，完成教学后解锁。'
  }

  homeTapLevels() {
    if (!this.tutorialDone()) return this.beginFirstVisit()
    return this.openLevels()
  }

  homeTapShop() {
    if (!this.tutorialDone()) { this._homeLocked(); return false }
    return this.openShop(this.nextHomeIndex(), 'home')
  }

  homeTapBag() {
    if (!this.tutorialDone()) { this._homeLocked(); return false }
    this.bagMessage = ''
    this.state.overlay = 'bag'
    return true
  }

  homeTapRank() {
    if (!this.tutorialDone()) { this._homeLocked(); return false }
    return this.openRank('home')
  }

  homeTapWell() {
    if (!this.tutorialDone()) { this._homeLocked(); return false }
    this.homeSupplyMessage = ''
    this.state.overlay = 'homeSupply'
    return true
  }

  homeTapSettings() {
    if (!this.homeActive) return false
    this.settingsMessage = ''
    this.state.overlay = 'settings'
    return true
  }

  homeTapLastResult() {
    const s = this.state
    if (!s || !s.result || !s.result.committed) return false
    s.overlay = 'result'
    s.phase = PHASES.RESULT
    return true
  }

  settingsToggleSound() {
    this.meta.soundEnabled = !this.meta.soundEnabled
    this._changed()
    if (this.meta.soundEnabled) this._emit('select')
    return this.meta.soundEnabled
  }

  settingsToggleMotion() {
    this.meta.reduceMotion = !this.meta.reduceMotion
    this._changed()
    return this.meta.reduceMotion
  }

  settingsOpenHelp() {
    if (!this.state || this.state.overlay !== 'settings') return false
    this.helpReturn = 'settings'
    this.state.overlay = 'help'
    return true
  }

  closeHelp() {
    if (!this.state) return false
    if (this.helpReturn === 'settings') {
      this.helpReturn = null
      this.state.overlay = 'settings'
      return true
    }
    this.helpReturn = null
    this.state.overlay = null
    return true
  }

  settingsHome() {
    this.settingsMessage = ''
    return this.enterHome('settings')
  }

  // 仓库页
  homeBagDetails() {
    const ids = [...new Set(this.meta.bagSlots.filter(Boolean))]
    return ids.map(id => {
      const it = this.itemById(id)
      return {
        id,
        name: it ? it.name : id,
        desc: it ? it.desc : '',
        count: this.meta.bagSlots.filter(x => x === id).length,
        price: this.itemPrice(id),
      }
    })
  }

  bagHome() { return this.enterHome('bag') }

  bagShop() {
    this.bagMessage = ''
    return this.openShop(this.nextHomeIndex(), 'home')
  }

  homeSupplyHome() { return this.enterHome('homeSupply') }

  // ---------------- 关卡筹备（单页：角色 + 真实背包） ----------------

  beginPreparation(index) {
    const s = this.state
    if (!s || !this.lobbyAllowed()) return false
    if (index <= 0 || index >= LEVELS.length || !this.isLevelUnlocked(index)) return false
    let role = 0
    if (s && this.isRoleUnlocked(s.role)) role = s.role
    else role = Math.max(0, ROLES.findIndex((r, i) => this.isRoleUnlocked(i)))
    if (role < 0) role = 0
    this.prep = { targetIndex: index, role, error: '' }
    this.shopCtx = null
    s.overlay = 'prep'
    s.phase = PHASES.PREPARE
    return true
  }

  prepSelectRole(roleIndex) {
    if (!this.prep) return false
    if (!ROLES[roleIndex] || !this.isRoleUnlocked(roleIndex)) {
      this.prep.error = '该角色尚未解锁'
      return false
    }
    this.prep.role = roleIndex
    this.prep.error = ''
    return true
  }

  prepConfirm() {
    if (!this.prep) return false
    const p = this.prep
    if (!this.isLevelUnlocked(p.targetIndex)) { p.error = '关卡尚未解锁'; return false }
    if (!ROLES[p.role] || !this.isRoleUnlocked(p.role)) { p.error = '该角色尚未解锁'; return false }
    const idx = p.targetIndex
    const role = p.role
    this._beginLevel(idx, role, {})
    return true
  }

  // 筹备 → 返回商店（保留角色草稿，不退款、不消耗）
  cancelPrep() {
    if (!this.prep) return false
    return this.openShop(this.prep.targetIndex, 'prepare')
  }

  // ---------------- 村庄杂货铺（SHOP） ----------------

  // ---------------- 村庄杂货铺（SHOP） ----------------

  openShop(targetIndex = null, from = 'result') {
    const s = this.state
    if (!s || !this.lobbyAllowed()) return false
    this.shopCtx = { target: targetIndex == null ? null : targetIndex, from: from || 'result' }
    if (this.shopCtx.from !== 'prepare') this.prep = null
    s.overlay = 'shop'
    s.phase = PHASES.SHOP
    this.shopNotice = ''
    const got = this.claimGifts()
    if (got.length) this.shopNotice = '教学赠礼：' + this._giftNames(got) + '已放入背包。'
    return true
  }

  shopBuy(itemId) {
    const s = this.state
    if (!s || s.overlay !== 'shop' || !this.shopCtx) return false
    const it = this.itemById(itemId)
    const m = this.meta
    if (!it || !this.isItemUnlocked(itemId)) {
      this.shopNotice = '道具尚未解锁。'
      return false
    }
    const slot = this.freeSlot()
    if (slot < 0) {
      this.shopNotice = '背包已满，请先在关卡中使用道具。'
      return false
    }
    const price = this.itemPrice(itemId)
    if (m.gold < price) {
      this.shopNotice = '金币不足。'
      return false
    }
    m.gold -= price
    m.bagSlots[slot] = itemId
    if (this.state) this.state.bag = m.bagSlots.slice(0, m.bagCapacity)
    this._emit('coin')
    this._changed()
    this.shopNotice = '已购买 ' + it.name + ' ×1。'
    return true
  }

  shopExpand() {
    const s = this.state
    if (!s || s.overlay !== 'shop' || !this.shopCtx) return false
    const m = this.meta
    const cost = ECONOMY.expandPrices[m.bagCapacity]
    if (!cost) {
      this.shopNotice = '背包已达 ' + ECONOMY.maxBagCapacity + ' 格上限。'
      return false
    }
    if (m.gold < cost) {
      this.shopNotice = '金币不足，无法扩容。'
      return false
    }
    m.gold -= cost
    m.bagCapacity += 1
    m.bagSlots.push(null)
    s.bagCapacity = m.bagCapacity
    s.bag = m.bagSlots.slice(0, m.bagCapacity)
    this._emit('coin')
    this._changed()
    const got = this.claimGifts()
    this.shopNotice = '扩容成功！' + (got.length ? ('教学赠礼：' + this._giftNames(got) + '已入包。') : '')
    return true
  }

  shopTestFund() {
    const s = this.state
    if (!s || s.overlay !== 'shop' || !this.shopCtx) return false
    const tf = this.runtime.testFund
    if (!this.runtime.features.testFund || !tf || !tf.enabled) return false
    const m = this.meta
    if (m.testFunded) {
      this.shopNotice = '测试金已领取。'
      return false
    }
    m.gold += tf.amount
    m.testFunded = true
    this._emit('coin')
    this._changed()
    this.shopNotice = '已领取一次性 Demo 测试金 ' + tf.amount + '（正式版移除）。'
    return true
  }

  shopCancel() {
    const s = this.state
    if (!s || s.overlay !== 'shop' || !this.shopCtx) return false
    const ctx = this.shopCtx
    this.shopCtx = null
    if (ctx.from === 'prepare' && this.prep) {
      s.overlay = 'prep'
      s.phase = PHASES.PREPARE
      return true
    }
    if (ctx.from === 'home') return this.enterHome('shop')
    this.showResult()
    return true
  }

  shopContinue() {
    const s = this.state
    if (!s || s.overlay !== 'shop' || !this.shopCtx) return false
    const ctx = this.shopCtx
    this.shopCtx = null
    if (ctx.from === 'prepare' && this.prep) {
      s.overlay = 'prep'
      s.phase = PHASES.PREPARE
      return true
    }
    if (ctx.target === null) {
      return this.openLevels()
    }
    if (ctx.target === 0) {
      this.startTutorial()
      return true
    }
    if (ctx.target === s.index && s.result && s.result.committed && !s.result.passed) {
      return !!this.retry()
    }
    const ok = this.beginPreparation(ctx.target)
    if (!ok) {
      if (this.homeActive) this.enterHome('shop')
      else this.showResult()
    }
    return ok
  }

  // ---------------- 关卡选择 / 结算弹窗 ----------------

  openLevels() {
    const s = this.state
    if (!s || !this.lobbyAllowed()) return false
    // 仅允许从村庄/结算/自身，或商店「继续」后进入选关；其他弹窗中不可绕过
    if (s.overlay && s.overlay !== 'result' && s.overlay !== 'levels' &&
      !(s.overlay === 'shop' && !this.shopCtx)) return false
    s.overlay = 'levels'
    s.phase = PHASES.LEVEL_SELECT
    return true
  }

  pickLevel(index) {
    const s = this.state
    if (!s || s.overlay !== 'levels') return false
    if (!this.isLevelUnlocked(index)) return false
    if (index === 0) {
      this.startTutorial()
      return true
    }
    return this.openShop(index, this.homeActive ? 'home' : 'result')
  }

  levelsHome() {
    if (!this.state || !this.homeActive) return false
    return this.enterHome('levels')
  }

  levelsOpenRank() {
    if (!this.state || this.state.overlay !== 'levels' || !this.tutorialDone()) return false
    return this.openRank('levels')
  }

  levelsDone() {
    const s = this.state
    if (!s || s.overlay !== 'levels') return false
    if (this.homeActive) return this.enterHome('levels')
    return this.showResult()
  }

  showResult() {
    const s = this.state
    if (!s || !s.result) return false
    if (s.awaitingRevive) {
      s.overlay = 'revive'
      return true
    }
    s.overlay = 'result'
    s.phase = PHASES.RESULT
    return true
  }

  // 结算「下一关 / 商店·选关」：按配置判断插屏（当前 3 关不会触发）
  resultNext() {
    const s = this.state
    if (!s || !s.result || !s.result.passed) return false
    const target = s.index >= LEVELS.length - 1 ? null : s.index + 1
    const inter = this.runtime.ads.interstitial
    const now = this.now()
    const canInter = this.runtime.features.mockAds &&
      LEVELS[s.index].id > inter.startAfterLevel &&
      !(inter.suppressedInProtection && s.assisted) &&
      this.meta.gamesSinceInterstitial >= inter.minFinalResultsSinceLast &&
      now - this.meta.lastInterstitial >= inter.cooldownMs &&
      this.adsAvailable()
    if (canInter) {
      return this._openMockAd('interstitial', { target }, 'result', '插屏广告', '进入下一关')
    }
    if (target === null) return this.openLevels()
    return this.openShop(target, 'result')
  }

  openHelp() {
    const s = this.state
    if (!s || s.flowing) return false
    if (this.homeActive && s.overlay === 'settings') {
      this.helpReturn = 'settings'
    } else if (this.helpReturn !== 'settings') {
      this.helpReturn = null
    }
    s.overlay = 'help'
    return true
  }

  dismissOverlay() {
    const s = this.state
    if (!s || !s.overlay) return false
    switch (s.overlay) {
      case 'shop': return this.shopCancel()
      case 'prep': return this.cancelPrep()
      case 'help': return this.closeHelp()
      case 'levels': return this.levelsDone()
      case 'rank': return this.rankBack()
      case 'settings': return this.settingsHome()
      case 'bag': return this.bagHome()
      case 'homeSupply': return this.homeSupplyHome()
      case 'reward-replace': return this.rewardReplaceCancel()
      case 'supply': return this.supplyBack()
      case 'revive': return false
      case 'intro': return false
      case 'ad': return false
      default:
        s.overlay = null
        return true
    }
  }

  // ---------------- 复活、模拟广告与续建补给 ----------------

  reviveEligible() {
    const s = this.state
    if (!s || !s.awaitingRevive) return false
    if (s.revives >= this.runtime.ads.revivesPerAttempt) return false
    const d = this.ensureDaily()
    if (d.revive >= this.runtime.ads.revivesDaily) return false
    return this.adsAvailable()
  }

  reviveSeconds() {
    const s = this.state
    const cfg = this.runtime.ads.reviveAddedSeconds
    const base = s ? s.base : 54
    return Math.max(cfg.min, Math.round(base * cfg.ratio))
  }

  reviveAdStart() {
    if (!this.reviveEligible()) return false
    return this._openMockAd(
      'revive', {}, 'revive', '应急救援',
      '保留布局并补充 ' + this.reviveSeconds() + ' 秒；进入应急维修，2 次免费替换自铺水渠；复活后本局最高两星。'
    )
  }

  abandonRevive() { return this.finalizeFailure() }

  finalizeFailure() {
    const s = this.state
    if (!s || !s.awaitingRevive) return false
    s.awaitingRevive = false
    s.repair = null
    this._commitSettlement()
    s.overlay = 'result'
    s.phase = PHASES.RESULT
    return true
  }

  supplyEligible() {
    const s = this.state
    if (!s || !s.result || !s.result.committed || s.result.passed) return false
    if (s.revives < this.runtime.ads.revivesPerAttempt) return false
    if (s.result.supplyClaimed) return false
    const d = this.ensureDaily()
    if (d.supply >= this.runtime.ads.supplyAfterTwoRevives.daily) return false
    return this.adsAvailable()
  }

  openSupply() {
    const s = this.state
    if (!s || !this.supplyEligible()) return false
    this.supplyChoice = null
    this.supplySlots = []
    this.supplyMessage = ''
    s.overlay = 'supply'
    return true
  }

  supplySelect(id) {
    const s = this.state
    if (!s || s.overlay !== 'supply') return false
    if (!this.runtime.ads.supplyAfterTwoRevives.choose.some(c => c.id === id)) return false
    this.supplyChoice = id
    return true
  }

  supplyToggleSlot(index) {
    const s = this.state
    if (!s || s.overlay !== 'supply') return false
    const need = this.replacementNeed(2)
    if (need <= 0) return false
    if (!Number.isInteger(index) || index < 0 || index >= this.meta.bagCapacity || !this.meta.bagSlots[index]) return false
    const i = this.supplySlots.indexOf(index)
    if (i >= 0) this.supplySlots.splice(i, 1)
    else if (this.supplySlots.length < need) this.supplySlots.push(index)
    return true
  }

  supplyConfirm() {
    const s = this.state
    if (!s || s.overlay !== 'supply' || !this.supplyEligible()) return false
    if (!this.supplyChoice) {
      this.supplyMessage = '请先选择一种补给。'
      return false
    }
    const cfg = this.runtime.ads.supplyAfterTwoRevives.choose.find(c => c.id === this.supplyChoice)
    if (!cfg) return false
    if (!this.validReplacementSlots(cfg.n, this.supplySlots)) {
      this.supplyMessage = '请选择 ' + this.replacementNeed(cfg.n) + ' 件现有道具替换。'
      return false
    }
    const plan = this.createRewardPlan(cfg.id, cfg.n, this.supplySlots)
    if (!plan) return false
    return this._openMockAd('supply', { plan, id: cfg.id, n: cfg.n }, 'supply', '道具补给', this.rewardPlanNotice(plan))
  }

  supplyBack() {
    const s = this.state
    if (!s || s.overlay !== 'supply') return false
    this.supplySlots = []
    this.supplyChoice = null
    s.overlay = 'result'
    s.phase = PHASES.RESULT
    return true
  }

  // ---------------- 每日免费补给与礼物领取（空位直领 / 满仓选槽替换） ----------------

  openRewardReplace(kind, id, origin) {
    const s = this.state
    if (!s) return false
    if (kind === 'gift') {
      if (!this.pendingGifts().includes(id)) return false
    } else if (kind === 'free') {
      if (!this.freeEligible(id)) return false
    } else return false
    const from = origin || s.overlay || (this.homeActive ? 'home' : 'result')
    const need = this.replacementNeed(1)
    this.rewardMessage = ''
    if (need > 0) {
      this.rewardReplace = { kind, id, origin: from, slots: [] }
      s.overlay = 'reward-replace'
      return true
    }
    if (kind === 'gift') return this._grantGiftDirect(id, from)
    return this._startFreeAd(id, [], from)
  }

  _grantGiftDirect(id, origin) {
    const s = this.state
    const plan = this.createRewardPlan(id, 1, [])
    if (!plan || !this.rewardPlanValid(plan)) return false
    if (!this.grantPlannedReward(plan)) return false
    this.meta.claimedGiftIds.push(id)
    this.rewardReplace = null
    s.overlay = origin
    this._setOverlayMessage(origin, '已领取赠礼：' + this.itemById(id).name + ' ×1。')
    this._emit('gift')
    this._changed()
    return true
  }

  _startFreeAd(id, slots, origin) {
    const plan = this.createRewardPlan(id, 1, slots)
    if (!plan) return false
    this.rewardReplace = { kind: 'free', id, origin, slots: [...slots] }
    return this._openMockAd('free', { plan, id, origin, slots: [...slots] }, origin, '每日免费补给', this.rewardPlanNotice(plan))
  }

  rewardReplaceToggleSlot(index) {
    const s = this.state
    const rr = this.rewardReplace
    if (!s || s.overlay !== 'reward-replace' || !rr) return false
    if (this.replacementNeed(1) <= 0) return false
    if (!Number.isInteger(index) || index < 0 || index >= this.meta.bagCapacity || !this.meta.bagSlots[index]) return false
    const i = rr.slots.indexOf(index)
    if (i >= 0) rr.slots.splice(i, 1)
    else { rr.slots = [index] }
    return true
  }

  rewardReplaceConfirm() {
    const s = this.state
    const rr = this.rewardReplace
    if (!s || s.overlay !== 'reward-replace' || !rr) return false
    const need = this.replacementNeed(1)
    if (need > 0 && !this.validReplacementSlots(1, rr.slots)) {
      this.rewardMessage = '请选择 1 件现有道具替换。'
      return false
    }
    if (rr.kind === 'gift') {
      if (!this.pendingGifts().includes(rr.id)) return false
      const plan = this.createRewardPlan(rr.id, 1, need > 0 ? rr.slots : [])
      if (!plan || !this.grantPlannedReward(plan)) return false
      this.meta.claimedGiftIds.push(rr.id)
      this.rewardReplace = null
      s.overlay = rr.origin
      this._setOverlayMessage(rr.origin, '已领取赠礼：' + this.itemById(rr.id).name + ' ×1。')
      this._emit('gift')
      this._changed()
      return true
    }
    if (!this.freeEligible(rr.id)) {
      this.rewardMessage = '今日已领取或条件已变化。'
      return false
    }
    return this._startFreeAd(rr.id, need > 0 ? rr.slots : [], rr.origin)
  }

  rewardReplaceCancel() {
    const s = this.state
    const rr = this.rewardReplace
    if (!s || !rr) return false
    const origin = rr.origin
    this.rewardReplace = null
    s.overlay = origin
    return true
  }

  // ---------------- 排行榜（本地成绩 + 仅 Demo 模拟对手） ----------------

  openRank(from = 'home') {
    const s = this.state
    if (!s || !this.lobbyAllowed() || !this.tutorialDone()) return false
    this.rankFrom = from || 'home'
    this.rankTab = 'progress'
    this.rankLevel = 1
    this.ensureDaily()
    s.overlay = 'rank'
    return true
  }

  setRankTab(tab) {
    const s = this.state
    if (!s || s.overlay !== 'rank') return false
    if (tab !== 'progress' && tab !== 'single') return false
    this.rankTab = tab
    return true
  }

  setRankLevel(levelId) {
    const s = this.state
    if (!s || s.overlay !== 'rank') return false
    if (!LEVELS.some(l => l.id === levelId)) return false
    this.rankTab = 'single'
    this.rankLevel = levelId
    return true
  }

  rankProgressRows() {
    const all = Object.values(this.meta.bestResults)
    const me = {
      name: '我', me: true,
      clear: this.meta.firstClearRewardedLevelIds.length,
      stars: all.reduce((sum, v) => sum + (v.stars || 0), 0),
      score: all.reduce((sum, v) => sum + (v.score || 0), 0),
    }
    const mock = this.runtime.features.mockRank ? RANK_MOCK.map(r => ({ ...r })) : []
    const rows = [...mock, me].sort((a, b) =>
      (b.clear - a.clear) || (b.stars - a.stars) || (b.score - a.score))
    return rows.map((r, i) => ({ ...r, rank: i + 1 }))
  }

  rankSingleRows(levelId) {
    const lv = levelId == null ? this.rankLevel : levelId
    const rec = this.meta.bestResults[String(lv)]
    const best = rec && rec.standard ? rec.standard : null
    let ranks = []
    if (this.runtime.features.mockRank) {
      ranks = RANK_MOCK.filter(r => r.clear >= lv).map((r, i) => ({
        ...r,
        me: false,
        score: r.score - (lv - 1) * 20,
        time: r.time + (lv - 1) * 9,
        revives: i === 1 ? 1 : 0,
      }))
    }
    if (best) ranks.push({ name: '我', me: true, ...best })
    ranks.sort((a, b) => (b.score - a.score) || (a.time - b.time))
    const rows = ranks.map((r, i) => ({ ...r, rank: i + 1 }))
    return { rows, best }
  }

  rankBack() {
    const s = this.state
    if (!s || s.overlay !== 'rank') return false
    if (this.rankFrom === 'levels') { s.overlay = 'levels'; return true }
    if (this.rankFrom === 'shop') { s.overlay = 'shop'; return true }
    return this.enterHome('rank')
  }

  // ---------------- 模拟广告（仅 Demo；正式构建无模拟入口） ----------------

  _setOverlayMessage(overlay, msg) {
    switch (overlay) {
      case 'shop': this.shopNotice = msg; break
      case 'bag': this.bagMessage = msg; break
      case 'homeSupply': this.homeSupplyMessage = msg; break
      case 'home': this.homeMessage = msg; break
      case 'reward-replace': this.rewardMessage = msg; break
      case 'result': this.resultMessage = msg; break
      case 'supply': this.supplyMessage = msg; break
      case 'settings': this.settingsMessage = msg; break
      default: break
    }
  }

  _openMockAd(kind, payload, backOverlay, title, reward) {
    const s = this.state
    if (!s || !this.runtime.features.mockAds || this.adCtx) return false
    if (!this.adsAvailable()) return false
    if (kind === 'revive' && !this.reviveEligible()) return false
    if (kind === 'supply' && !this.supplyEligible()) return false
    this.adCtx = { kind, payload: payload || {}, backOverlay, title, reward }
    this.adMessage = ''
    s.overlay = 'ad'
    return true
  }

  _adEligibleNow(kind, payload) {
    if (kind === 'revive') return this.reviveEligible()
    if (kind === 'supply') return this.supplyEligible()
    if (kind === 'free') {
      if (!this.lobbyAllowed() || !this.isItemUnlocked(payload.id)) return false
      if (!['time', 'cross'].includes(payload.id)) return false
      if ((this.ensureDaily()[this.freeKey(payload.id)] || 0) >= 1) return false
      return this.rewardPlanValid(payload.plan)
    }
    if (kind === 'interstitial') return true
    return false
  }

  _restoreAfterAd(ctx, msg) {
    const s = this.state
    if (!s) return
    if (ctx.kind === 'revive') {
      this.adMessage = msg
      s.overlay = 'revive'
    } else if (ctx.kind === 'supply') {
      this.supplyMessage = msg
      s.overlay = 'supply'
    } else if (ctx.kind === 'free') {
      const p = ctx.payload
      if (p.slots && p.slots.length > 0 && this.rewardReplace) {
        this.rewardMessage = msg
        s.overlay = 'reward-replace'
      } else {
        this.rewardReplace = null
        s.overlay = p.origin
        this._setOverlayMessage(p.origin, msg)
      }
    } else {
      s.overlay = ctx.backOverlay || 'result'
      if (ctx.kind === 'interstitial') this._proceedInterstitial(ctx.payload)
    }
  }

  _proceedInterstitial(payload) {
    const target = payload.target
    if (target === null || target == null) return this.openLevels()
    return this.openShop(target, 'result')
  }

  /**
   * 模拟广告结算：
   * - error：不计次、不发奖，回到来源弹窗并提示
   * - 条件变化/次数耗尽：不计次，回到来源
   * - cancel/complete：计入全屏曝光次数与 lastFullscreen（Demo 规则）；仅 complete 发奖
   */
  mockAdFinish(status) {
    const s = this.state
    const ctx = this.adCtx
    if (!s || s.overlay !== 'ad' || !ctx) return false
    if (status === 'error') {
      this.adCtx = null
      this._emit('invalid')
      this._restoreAfterAd(ctx, '广告加载失败，请稍后重试。')
      return false
    }
    if (!this.adsAvailable() || !this._adEligibleNow(ctx.kind, ctx.payload)) {
      this.adCtx = null
      this._restoreAfterAd(ctx, '当前奖励条件已变化，请稍后重试。')
      return false
    }
    const d = this.ensureDaily()
    d.exposures++
    this.meta.lastFullscreen = this.now()

    if (ctx.kind === 'interstitial') {
      this.meta.lastInterstitial = this.meta.lastFullscreen
      this.meta.gamesSinceInterstitial = 0
      this.adCtx = null
      this._changed()
      this._proceedInterstitial(ctx.payload)
      return true
    }

    if (status !== 'complete') {
      this.adCtx = null
      this._changed()
      if (ctx.kind === 'free' && ctx.payload.slots && ctx.payload.slots.length > 0 && this.rewardReplace) {
        s.overlay = 'reward-replace'
        this.rewardMessage = '已关闭广告，未发放奖励。'
      } else {
        this._restoreAfterAd(ctx, '已关闭广告，未发放奖励。')
      }
      return false
    }

    if (ctx.kind === 'revive') {
      const extra = this.reviveSeconds()
      d.revive++
      s.revives++
      s.reviveAdded += extra
      s.remaining += extra
      s.ended = false
      s.awaitingRevive = false
      s.started = true
      s.tutorialStep = 2
      s.result = null
      s.hint = null
      s.last = null
      s.overlay = null
      s.flowing = false
      s.phase = PHASES.REPAIR
      this.clearMode()
      // 保留布局、地形、手牌队列、弃件、道具、技能、扣分、用时；仅重置普通撤回资格
      s.repair = {
        left: REPAIR_CONFIG.replacesPerRevive,
        selected: null,
        mask: null,
        hints: [],
      }
      const sim = simulateWater({ level: s.level, pipes: s.pipes, terrain: s.terrain })
      s.sim = sim
      s.wet = new Set(sim.visited)
      s.repair.hints = this.findRepairHints()
      this.adCtx = null
      this._lastClockSecond = null
      this.say('应急救援！黄色闪烁是建议维修位置，点击任一自铺水渠，选择新形状。倒计时已暂停。')
      this._emit('revive')
      this._changed()
      return true
    }

    if (ctx.kind === 'supply') {
      const plan = ctx.payload.plan
      if (!this.rewardPlanValid(plan)) {
        this.adCtx = null
        this._restoreAfterAd(ctx, '当前奖励条件已变化，请稍后重试。')
        return false
      }
      d.supply++
      if (!this.grantPlannedReward(plan)) {
        this.adCtx = null
        this._restoreAfterAd(ctx, '当前奖励条件已变化，请稍后重试。')
        return false
      }
      s.result.supplyClaimed = true
      if (this.meta.checkpoint && this.meta.checkpoint.result) {
        this.meta.checkpoint.result.supplyClaimed = true
      }
      s.bag = this.meta.bagSlots.slice(0, this.meta.bagCapacity)
      this.supplyChoice = null
      this.supplySlots = []
      this.adCtx = null
      this.resultMessage = '补给已放入背包，可点击重试。'
      s.overlay = 'result'
      s.phase = PHASES.RESULT
      this._emit('gift')
      this._changed()
      return true
    }

    if (ctx.kind === 'free') {
      const payload = ctx.payload
      const plan = payload.plan
      if (!this.rewardPlanValid(plan)) {
        this.adCtx = null
        this._restoreAfterAd(ctx, '当前奖励条件已变化，请稍后重试。')
        return false
      }
      if (!this.grantPlannedReward(plan)) {
        this.adCtx = null
        this._restoreAfterAd(ctx, '当前奖励条件已变化，请稍后重试。')
        return false
      }
      d[this.freeKey(payload.id)] = 1
      s.bag = this.meta.bagSlots.slice(0, this.meta.bagCapacity)
      this.rewardReplace = null
      this.adCtx = null
      s.overlay = payload.origin
      this._setOverlayMessage(payload.origin, '已领取每日免费补给：' + this.itemById(payload.id).name + ' ×1。')
      this._emit('gift')
      this._changed()
      return true
    }

    this.adCtx = null
    this._changed()
    this._restoreAfterAd(ctx, '已关闭广告，未发放奖励。')
    return false
  }

  // ---------------- 局内查询 ----------------

  role() { return ROLES[this.state.role] }

  say(text) { if (this.state) this.state.speech = text }

  touchStart() {
    const s = this.state
    if (s && !s.started) {
      s.started = true
      s.phase = PHASES.BUILDING
    }
  }

  canPlace(k) {
    const s = this.state
    return isPlaceableTerrain(s.terrain[k]) && !s.pipes[k]
  }

  selfPipe(p) {
    return !!p && p.source !== 'pre'
  }

  repairActive() {
    const s = this.state
    return !!(s && s.repair && s.phase === PHASES.REPAIR)
  }

  eligibleMode(k) {
    const s = this.state
    if (!s.mode) return false
    const { id } = s.mode
    const p = s.pipes[k]
    const t = s.terrain[k]
    if (id === 'ten') return this.canPlace(k)
    if (id === 'bomb' || id === 'shi') return t === 'rock' || !!p
    if (id === 'hammer') return this.selfPipe(p)
    if (id === 'rotate') return this.selfPipe(p) && rotateMask(p.mask) !== p.mask
    if (id === 'real') return s.moveFrom ? this.canPlace(k) : this.selfPipe(p)
    return false
  }

  clearMode() {
    const s = this.state
    if (!s) return
    s.mode = null
    s.moveFrom = null
  }

  // 完成一次有效操作后的统一收尾：结束教学（除非 keepTutorial）、清模式、更新指南针提示
  settleAction(message, keepTutorial = false, hint = null) {
    const s = this.state
    if (!s) return
    if (!keepTutorial) this.finishTutorial()
    s.hint = hint || null
    this.clearMode()
    if (message) this.say(message)
  }

  finishTutorial() {
    const s = this.state
    if (s && s.tutorialStep < 2) s.tutorialStep = 2
  }

  // ---------------- 普通放置 / 撤回 / 弃件 ----------------

  canUndo(k) {
    const s = this.state
    if (!s || s.repair) return false
    const p = s.pipes[k]
    return !!(s.last && s.last.k === k && p && p.source === 'hand' &&
      p.mask === s.last.mask && p.instanceId === s.last.instanceId)
  }

  operate(k, viaDrag = false) {
    const s = this.state
    if (!s || s.ended || s.flowing || s.overlay) return
    // 维修阶段：点击棋盘仅用于选择自铺水渠，不进行普通操作
    if (s.repair || s.phase === PHASES.REPAIR) { this.repairSelect(k); return }
    if (s.mode) { this.doMode(k); return }

    const t = s.terrain[k]
    if (t && !isPlaceableTerrain(t)) {
      this._emit('invalid')
      const hints = {
        rock: '石块挡住了水渠，可以使用炸药或阿石技能。',
        spring: '泉眼是独立水源，受保护，不能铺设或移动。',
        high: '高地土坎无法铺设，需要绕行。',
        void: '这里是非农田区域，不能铺设。',
        tree: '这里是树木，不能铺设。',
        house: '这里是房屋，不能铺设。',
      }
      this.say(hints[t] || '这里是固定地形，不能铺设。')
      return
    }
    if (s.pipes[k]) {
      if (!viaDrag && this.canUndo(k)) {
        this.undo(k)
        return
      }
      let msg
      if (viaDrag) msg = '材料只能拖到空田格，撤回请再次点击带黄色标记的水渠。'
      else if (s.pipes[k].source === 'pre') msg = '这是村民预埋的老水渠，不能撤回。'
      else msg = '只能撤回最后铺下且带有黄色标记的水渠。'
      this._emit('invalid')
      this.say(msg)
      return
    }
    if (!s.queue.length) {
      this._emit('invalid')
      this.say('没有可用材料。')
      return
    }

    this.touchStart()
    const piece = s.queue.shift()
    this._emit('place')
    s.pipes[k] = {
      mask: piece.mask,
      pipeId: (PIPE_BY_MASK[piece.mask] || {}).id,
      source: 'hand',
      instanceId: piece.instanceId,
    }
    if (piece.mask === 15) s.crossPlacedNonSkill = true
    s.last = { k, mask: piece.mask, instanceId: piece.instanceId }

    if (s.tutorialStep === 0) {
      s.tutorialStep = 1
      this.settleAction(TUTORIAL.placeSpeech, true)
      return
    }
    const remind = s.index === 1 && !s.undoHintShown
    s.undoHintShown = true
    this.settleAction('已铺设' + NAMES[piece.mask] + '。' +
      (remind ? TUTORIAL.level2Reminder : '继续连接水渠接口。'))
  }

  // 撤回：只认最近一次普通铺设，同一实例回到当前材料位
  undo(k) {
    const s = this.state
    if (!s || s.ended || s.flowing || s.overlay || s.mode || s.repair) return false
    if (k === undefined) {
      if (!s.last) return false
      k = s.last.k
    }
    if (!this.canUndo(k)) return false
    const { mask, instanceId } = s.last
    const teaching = s.tutorialStep === 1
    delete s.pipes[k]
    s.queue.unshift({ instanceId, mask })
    s.last = null
    s.lastUndoFx = { key: k, mask, at: this.now() }
    this._emit('undo')
    this.settleAction(teaching ? TUTORIAL.doneSpeech : TUTORIAL.undoOkSpeech)
    return true
  }

  discard() {
    const s = this.state
    if (!s || !s.discards || s.ended || s.flowing || s.overlay || s.repair) return false
    if (!s.queue.length) return false
    this.touchStart()
    s.queue.shift()
    s.discards--
    s.discardUsed++
    s.last = null
    this._emit('discard')
    this.settleAction('已弃掉当前材料，后续材料自动补入。')
    return true
  }

  // ---------------- 应急救援维修（REPAIR）与智能推荐 ----------------

  _simulateWithPipes(pipes) {
    const s = this.state
    return simulateWater({ level: s.level, pipes, terrain: s.terrain })
  }

  // 维修前沿：当前已连通网络的开放邻格、以及当前手牌可直接接入的邻格
  _repairFrontier(sim, pipesArg) {
    const s = this.state
    const pipes = pipesArg || s.pipes
    const cells = new Set()
    const playable = new Set()
    const curMask = s.queue && s.queue[0] ? s.queue[0].mask : 0
    for (const k of sim.visited) {
      const [r, c] = pos(k)
      const t = s.terrain[k]
      const p = pipes[k]
      const ports = t === 'spring' ? 15 : (p ? p.mask : 0)
      for (const d of DIRS) {
        if (!(ports & d.bit)) continue
        const nr = r + d.dr, nc = c + d.dc
        if (!inside(s.level, nr, nc)) continue
        const nk = key(nr, nc)
        if (!this.canPlace(nk)) continue
        cells.add(nk)
        if (curMask & d.opp) playable.add(nk)
      }
    }
    return { cells, playable }
  }

  // 比较一个自铺件替换为指定 mask 的收益：不修改真实棋盘（浅拷贝 pipes）
  compareRepair(k, mask, baseline, oldFront) {
    const s = this.state
    if (!s || !s.repair) return null
    const p = s.pipes[k]
    if (!this.selfPipe(p) || !MASKS.includes(mask) || p.mask === mask) return null
    const baseSim = baseline || this._simulateWithPipes(s.pipes)
    const baseFront = oldFront || this._repairFrontier(baseSim)
    const pipes = { ...s.pipes, [k]: { ...p, mask } }
    const next = this._simulateWithPipes(pipes)
    const front = this._repairFrontier(next, pipes)

    const gain = next.visited.size - baseSim.visited.size
    let added = 0
    for (const x of front.cells) if (!baseFront.cells.has(x)) added++
    const openDelta = front.cells.size - baseFront.cells.size
    const fitDelta = front.playable.size - baseFront.playable.size
    const bonus = Number(next.bonusConnected) - Number(baseSim.bonusConnected)
    let lost = 0
    for (const x of baseSim.visited) if (!next.visited.has(x)) lost++

    const w = REPAIR_CONFIG.scoreWeights
    const score = gain * w.gain + openDelta * w.open + fitDelta * w.fit +
      added * w.added + bonus * w.bonus - lost * w.lost
    return { k, mask, gain, added, openDelta, fitDelta, bonus, lost, score }
  }

  // 当前选中位置与预览形状的预计收益（用于维修面板反馈与确认按钮）
  previewRepair() {
    const s = this.state
    const r = s && s.repair
    if (!r || !r.selected || r.mask == null) return null
    return this.compareRepair(r.selected, r.mask)
  }

  // 智能维修推荐：每个自铺件枚举 11 种固定形状，优先不损失现有灌溉且有正向收益的 Top3
  findRepairHints() {
    const s = this.state
    if (!s) return []
    const baseline = this._simulateWithPipes(s.pipes)
    const oldFront = this._repairFrontier(baseline)
    const rank = []
    for (const k of Object.keys(s.pipes)) {
      if (!this.selfPipe(s.pipes[k])) continue
      let best = null
      for (const mask of MASKS) {
        const x = this.compareRepair(k, mask, baseline, oldFront)
        if (x && !x.lost &&
          (x.gain > 0 || x.added > 0 || x.fitDelta > 0 || x.bonus > 0) &&
          x.score > 0 && (!best || x.score > best.score)) {
          best = x
        }
      }
      if (best) rank.push(best)
    }
    rank.sort((a, b) => (b.score - a.score) || a.k.localeCompare(b.k))
    return rank.slice(0, REPAIR_CONFIG.maxHints)
  }

  repairSelect(k) {
    const s = this.state
    const r = s && s.repair
    if (!r || s.phase !== PHASES.REPAIR) return false
    if (r.left <= 0) {
      this._emit('invalid')
      this.say('免费维修次数已用完，可点击「完成维修」继续铺设。')
      return false
    }
    const p = s.pipes[k]
    const t = s.terrain[k]
    if (!p || !this.selfPipe(p)) {
      this._emit('invalid')
      let msg = '请点击已经铺设的水渠，空格和固定地形不可维修。'
      if (p && p.source === 'pre') msg = '这是预置水渠，不能维修替换。'
      else if (t === 'spring') msg = '泉眼是独立水源，受保护，不能维修。'
      else if (t === 'high') msg = '高地土坎受保护，不能维修。'
      else if (t === 'void') msg = '非农田区域不可铺设或维修。'
      else if (t === 'rock' || t === 'tree' || t === 'house') msg = '固定地形不可维修。'
      this.say(msg)
      return false
    }
    r.selected = k
    r.mask = null
    this._emit('select')
    this.say('选好了！点击下方的新管件，预览形状后确认替换。')
    return true
  }

  repairChooseMask(mask) {
    const s = this.state
    const r = s && s.repair
    if (!r || s.phase !== PHASES.REPAIR || r.left <= 0) return false
    const p = s.pipes[r.selected]
    if (!p || !this.selfPipe(p) || !MASKS.includes(mask) || p.mask === mask) return false
    r.mask = mask
    this._emit('select')
    this._changed()
    return true
  }

  repairConfirm() {
    const s = this.state
    const r = s && s.repair
    if (!r || s.phase !== PHASES.REPAIR || r.left <= 0) return false
    const k = r.selected
    const p = s.pipes[k]
    const mask = r.mask
    if (!p || !this.selfPipe(p) || !MASKS.includes(mask) || p.mask === mask) return false
    // 确认后才真正改 mask；保留组件来源、实例与所有使用记录
    p.mask = mask
    p.pipeId = (PIPE_BY_MASK[mask] || {}).id
    r.left--
    r.selected = null
    r.mask = null
    s.last = null
    const sim = this._simulateWithPipes(s.pipes)
    s.sim = sim
    s.wet = new Set(sim.visited)
    r.hints = r.left > 0 ? this.findRepairHints() : []
    this._emit('turn')
    this.say(r.left > 0
      ? '维修成功！还可替换 ' + r.left + ' 件。可以继续修理，也可以直接续建。'
      : '两次维修已使用。点击「完成维修，继续铺设」恢复计时。')
    this._changed()
    return true
  }

  repairFinish() {
    const s = this.state
    const r = s && s.repair
    if (!r || s.phase !== PHASES.REPAIR) return false
    s.repair = null
    s.wet = new Set()
    s.last = null
    s.hint = null
    this.clearMode()
    s.phase = PHASES.BUILDING
    s.ended = false
    s.flowing = false
    s.overlay = null
    this._lastClockSecond = null
    this._emit('select')
    this.say('继续修渠！倒计时已恢复。本局最高两星。')
    this._changed()
    return true
  }

  // ---------------- 角色技能 ----------------

  selectMode(kind, id, slot = null) {
    const s = this.state
    if (!s || s.ended || s.flowing || s.overlay || s.repair) return
    if (s.mode && s.mode.id === id && s.mode.kind === kind && s.mode.slot === slot) {
      this.clearMode()
      this._emit('select')
      this.say(s.tutorialStep === 1
        ? '阿石：再点一下带黄色 ↶ 标记的水渠，就能收回。'
        : '已取消，继续铺渠。')
      return
    }
    s.mode = { kind, id, slot }
    s.moveFrom = null
    this._emit('select')
    const instructions = {
      shi: '选择石块或水渠进行爆破（树木、房屋不可炸）。',
      ten: '点击空田格放置技能十字管。',
      real: '选择自铺水渠，再选择目标空格。',
      bomb: '选择石块或水渠。树木、房屋、水源与水池不可炸。',
      hammer: '选择任意自铺水渠，回收至当前材料位。',
      rotate: '选择自铺水渠预览顺时针改向，再点该格确认。',
    }
    this.say((instructions[id] || '请选择有效目标。') + ' 再点图标可取消。')
  }

  skill() {
    const s = this.state
    if (!s || s.ended || s.flowing || s.overlay || s.repair) return
    const r = this.role()
    if (r.id === 'market') {
      if (s.stash) {
        this.touchStart()
        s.queue.unshift(s.stash)
        s.stash = null
        s.skillUsed = true
        s.stashCycle = true
        s.last = null
        s.skillUseCount++
        this._emit('undo')
        this.settleAction('取回暂存材料，原当前材料顺延。')
        return
      }
      if (s.stashCycle || s.skillUsed) return
      if (!s.queue.length) return
      this.touchStart()
      s.stash = s.queue.shift()
      s.stashCycle = true
      s.last = null
      s.skillUseCount++
      this._emit('select')
      this.settleAction('这根我先替你收着。再次点击可取回。')
      return
    }
    if (!s.skillUsed) {
      this.selectMode('skill', r.id, null)
    }
  }

  // 消耗模式对应道具/技能次数
  consumeMode() {
    const s = this.state
    const m = s.mode
    if (!m) return false
    if (m.kind === 'skill') {
      s.skillUsed = true
      s.skillUseCount++
      s.last = null
      this.touchStart()
      this._emit(m.id === 'shi' ? 'bomb' : (m.id === 'ten' ? 'cross' : 'turn'))
      return true
    }
    return this._consumeItem(m.slot, m.id)
  }

  doMode(k) {
    const s = this.state
    const m = s.mode
    if (!m) return
    const { id, kind, slot } = m
    const p = s.pipes[k]
    const t = s.terrain[k]

    if (kind === 'item' && !this._canUseItem(slot, id)) {
      this.clearMode()
      return
    }
    if (!this.eligibleMode(k)) {
      let msg = '请选择高亮的有效目标。'
      const protectedTerrain = t && TERRAINS[t] && TERRAINS[t].protected
      if (t === 'high' && (id === 'shi' || id === 'bomb')) {
        msg = '高地土坎太结实，爆破不了。'
      } else if (t === 'spring' && (id === 'shi' || id === 'bomb')) {
        msg = '泉眼是水源，不能炸。'
      } else if (protectedTerrain && (id === 'shi' || id === 'bomb')) {
        msg = '这是人家的东西，不能炸。'
      } else if (p && p.source === 'pre' && (id === 'real' || id === 'hammer' || id === 'rotate')) {
        msg = '预置水渠不能移动、回收或改向。'
      } else if (id === 'rotate' && p && p.mask === 15) {
        msg = '十字渠旋转后没有变化，不消耗道具。'
      }
      this._emit('invalid')
      this.say(msg)
      return
    }

    if (id === 'real') {
      if (!s.moveFrom) {
        s.moveFrom = k
        this._emit('select')
        this.say('选中这段水渠，再点击一个空田格。')
        return
      }
      const old = s.moveFrom
      if (!this.consumeMode()) return
      const moved = s.pipes[old]
      delete s.pipes[old]
      s.pipes[k] = moved
      this.settleAction(this.role().use)
      return
    }

    if (id === 'rotate') {
      if (s.moveFrom !== k) {
        s.moveFrom = k
        this._emit('turn')
        this.say('已预览顺时针旋转 90°，再次点击此格确认；再点道具可取消。')
        return
      }
      if (!this.consumeMode()) return
      p.mask = rotateMask(p.mask)
      p.pipeId = (PIPE_BY_MASK[p.mask] || {}).id
      this.settleAction('水渠已改向，背包中的改向器已消耗。')
      return
    }

    if (id === 'hammer') {
      if (!this.consumeMode()) return
      let instanceId = p.instanceId
      if (!instanceId) {
        s.pieceSeq = (s.pieceSeq || 0) + 1
        instanceId = 'p' + (s.index + 1) + '-' + s.pieceSeq
      }
      const mask = p.mask
      delete s.pipes[k]
      s.queue.unshift({ instanceId, mask })
      this._emit('undo')
      this.settleAction('回收成功！原水渠已回到当前材料位。')
      return
    }

    if (id === 'shi' || id === 'bomb') {
      if (!this.consumeMode()) return
      if (t === 'rock') delete s.terrain[k]
      else delete s.pipes[k]
      this.settleAction(kind === 'skill' ? this.role().use : '爆破成功，环境分 −80。')
      return
    }

    if (id === 'ten') {
      if (!this.consumeMode()) return
      s.pipes[k] = { mask: 15, pipeId: 'P03', source: 'skill' }
      this.settleAction(this.role().use)
      return
    }
  }

  // ---------------- 挑战词条（新十关） ----------------

  zoneCoverage(zone, sim) {
    const s = this.state
    if (!s || !zone || !Array.isArray(zone.rect)) return 0
    const [r0, c0, r1, c1] = zone.rect
    let total = 0
    let wet = 0
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const k = key(r, c)
        const t = s.terrain[k]
        if (t && t !== 'dry' && t !== 'spring') continue
        total++
        if (sim.visited.has(k)) wet++
      }
    }
    return total ? wet / total : 0
  }

  hasRealBranch(sim) {
    const s = this.state
    if (!s || !sim) return false
    const sources = sourceEntries(s.level)
    for (const k of sim.visited) {
      const p = s.pipes[k]
      if (!p) continue
      const [r, c] = pos(k)
      let degree = 0
      for (const d of DIRS) {
        if (!(p.mask & d.bit)) continue
        const nr = r + d.dr, nc = c + d.dc
        const nk = key(nr, nc)
        if (sim.visited.has(nk) &&
          (s.terrain[nk] === 'spring' || (s.pipes[nk] && (s.pipes[nk].mask & d.opp)))) {
          degree++
        } else if (sources.some(src => src.row === r && src.col === c && src.side === d.name)) {
          degree++
        }
      }
      if (degree >= 3) return true
    }
    return false
  }

  // ---------------- 七种道具（真实背包） ----------------

  _canUseItem(slot, id) {
    const s = this.state
    if (!s || !Array.isArray(s.bag)) return false
    if (s.bag[slot] !== id) return false
    const it = this.itemById(id)
    if (!it) return false
    if (it.once && (s.used[id] || 0) > 0) return false
    return true
  }

  _consumeItem(slot, id) {
    const s = this.state
    if (!this._canUseItem(slot, id)) return false
    const it = this.itemById(id)
    s.bag[slot] = null
    s.used[id] = (s.used[id] || 0) + 1
    s.penalty += it.cost || 0
    if (id === 'cross') s.itemCross++
    if (id !== 'time') s.last = null
    this.touchStart()
    return true
  }

  // 指南针推荐：枚举当前材料合法落点，用同一 BFS 判断能否真实接通水源
  suggestPlacement() {
    const s = this.state
    if (!s || !s.queue.length) return null
    const mask = s.queue[0].mask
    const current = simulateWater({ level: s.level, pipes: s.pipes, terrain: s.terrain })
    const before = current.visited.size
    const n = s.level.rows != null ? s.level.rows : s.level.n
    const cols = s.level.cols != null ? s.level.cols : n
    let best = null
    let bestScore = -Infinity
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < cols; c++) {
        const k = r + ',' + c
        if (!this.canPlace(k)) continue
        s.pipes[k] = { mask, source: 'hand' }
        const next = simulateWater({ level: s.level, pipes: s.pipes, terrain: s.terrain })
        delete s.pipes[k]
        if (!next.visited.has(k) || next.visited.size <= before) continue
        let exits = 0
        for (const d of DIRS) {
          if (!(mask & d.bit)) continue
          const nr = r + d.dr, nc = c + d.dc
          if (nr < 0 || nc < 0 || nr >= n || nc >= cols) continue
          if (this.canPlace(nr + ',' + nc)) exits++
        }
        const score = (next.visited.size - before) * 100 + exits * 5 +
          (s.tutorialRoute.indexOf(k) >= 0 ? 1 : 0)
        if (score > bestScore) {
          bestScore = score
          best = k
        }
      }
    }
    return best
  }

  item(slot) {
    const s = this.state
    if (!s || s.ended || s.flowing || s.overlay || s.repair) return false
    if (slot == null || !Array.isArray(s.bag)) return false
    const id = s.bag[slot]
    if (!id) return false
    const it = this.itemById(id)
    if (!it || !this._canUseItem(slot, id)) return false
    if (s.remaining <= 0) return false

    if (it.id === 'time') {
      if (!this._consumeItem(slot, id)) return false
      s.remaining += it.effectSeconds != null ? it.effectSeconds : 15
      this._emit('time')
      this.settleAction('沙漏已使用，本关时间增加 15 秒。')
      return true
    }
    if (it.id === 'cross') {
      if (!this._consumeItem(slot, id)) return false
      s.queue.unshift(this._newPiece(s, 15))
      this._emit('cross')
      this.settleAction('十字水渠已加入当前材料位；原队列后移。−50 分。')
      return true
    }
    if (it.id === 'cart') {
      if (!this._consumeItem(slot, id)) return false
      const rand = this._rand()
      const fresh = []
      for (let i = 0; i < 4; i++) {
        fresh.push(this._newPiece(s, MASKS[Math.floor(rand() * MASKS.length)]))
      }
      s.queue.splice(0, 4, ...fresh)
      this._emit('shuffle')
      this.settleAction('推车已随机替换当前与后续 3 件材料。')
      return true
    }
    if (it.id === 'compass') {
      const k = this.suggestPlacement()
      if (!k) {
        this.clearMode()
        this._emit('invalid')
        this.say('当前材料没有可直接接通水源的推荐位置，未消耗指南针。')
        return false
      }
      if (!this._consumeItem(slot, id)) return false
      this._emit('hint')
      this.settleAction('指南针：蓝绿色高亮处可接通水源。请铺下当前材料。', false, k)
      return true
    }
    this.selectMode('item', it.id, slot)
    return true
  }

  // ---------------- 挑战词条 ----------------

  challengePassed(simArg) {
    const s = this.state
    if (!s) return false
    // 连续失败保护关：挑战自动达成
    if (s.assisted) return true
    const type = s.level.challengeType
    let sim = simArg
    const needSim = type === 'zones' || type === 'branch' || type === 'dryAll' ||
      type === 'bonus' || type === 'connectBonusReservoir'
    if (needSim && !sim) {
      sim = simulateWater({ level: s.level, pipes: s.pipes, terrain: s.terrain })
    }
    switch (type) {
      case 'zones':
        return Array.isArray(s.level.zones) && s.level.zones.length > 0 &&
          s.level.zones.every(z => this.zoneCoverage(z, sim) >= 0.8)
      case 'branch':
        return this.hasRealBranch(sim)
      case 'dryAll':
        return Object.keys(s.terrain).filter(k => s.terrain[k] === 'dry')
          .every(k => sim.visited.has(k))
      case 'bonus':
      case 'connectBonusReservoir':
        return !!(sim && sim.bonusConnected)
      case 'noDiscard':
        return s.discardUsed === 0
      case 'noCross':
      case 'noCrossItem':
        return s.itemCross === 0
      case 'noNonSkillCross':
        return !s.crossPlacedNonSkill
      case 'noBomb':
        return !(s.used && s.used.bomb > 0)
      case 'noSkill':
        return s.skillUseCount === 0
      case 'maxPipeCount': {
        const limit = s.level.challengeValue
        let count = 0
        for (const k of Object.keys(s.pipes)) {
          if (s.level.challengeIncludePreplaced === false && s.pipes[k].source === 'pre') continue
          count++
        }
        return limit == null ? true : count <= limit
      }
      default:
        return true
    }
  }

  // ---------------- 放水、结算与库存事务 ----------------

  beginFlow(now) {
    const s = this.state
    if (!s || s.flowing) return
    if (s.repair || s.phase === PHASES.REPAIR) return
    if (s.ended) { this.showResult(); return }
    if (s.overlay) return
    if (s.flowing) return

    this.clearMode()
    s.started = true
    s.phase = PHASES.FLOWING
    s.flowing = true
    s.last = null
    s.hint = null
    s.tutorialStep = 2

    const sim = simulateWater({ level: s.level, pipes: s.pipes, terrain: s.terrain })
    const challengeOk = this.challengePassed(sim)
    const score = computeScore({
      rate: sim.rate,
      elapsed: s.elapsed,
      base: s.base,
      penalty: s.penalty,
      challengePassed: challengeOk,
      bonusConnected: sim.bonusConnected,
      targets: s.level.targets,
    })
    // 应急救援复活后本局最高两星
    if ((s.revives || 0) > 0 && score.stars > this.runtime.ads.reviveMaxStars) {
      score.stars = Math.min(score.stars, this.runtime.ads.reviveMaxStars)
    }

    s.result = {
      ...score,
      total: sim.total,
      cnt: sim.irrigated,
      rate: sim.rate,
      challenge: challengeOk,
      bonusConnected: sim.bonusConnected,
      gold: 0,
      firstClear: false,
      usedCount: 0,
      committed: false,
      revives: s.revives || 0,
      reviveAdded: s.reviveAdded || 0,
      revived: (s.revives || 0) > 0,
      assisted: !!s.assisted,
      supplyClaimed: false,
      base: s.base,
      sim,
    }
    s.sim = sim
    s.wet = new Set()
    s.speech = '正在引水……只沿真正连通的水渠流动。'

    let maxDepth = 0
    for (const k of Object.keys(sim.depth)) maxDepth = Math.max(maxDepth, sim.depth[k])
    s.flowMaxDepth = maxDepth
    s.flowStart = now
    s.flowDuration = Math.min(2700, Math.max(800, (maxDepth + 1) * 100))
    this._emit('flowStart', { duration: s.flowDuration })
  }

  updateFlow(now) {
    const s = this.state
    if (!s || !s.flowing) return false
    const frac = Math.min(1, (now - s.flowStart) / s.flowDuration)
    const limit = Math.floor(frac * (s.flowMaxDepth + 1))
    const { visited, depth } = s.sim
    for (const k of visited) {
      if (depth[k] <= limit) s.wet.add(k)
    }
    if (frac < 1) return false

    s.flowing = false
    s.ended = true
    s.phase = PHASES.RESULT
    s.wet = new Set(visited)
    s.speech = s.result.passed ? this.role().success : this.role().fail
    // 先停 water_loop 水流循环，再播放胜利/失败结算音效
    this._emit('stopWater')
    this._emit(s.result.passed ? ('win_' + s.result.stars) : 'fail')

    if (!s.result.passed) {
      // 失败先判定复活：可用则先弹复活，不提交库存/金币/连胜计数
      s.awaitingRevive = true
      if (!this.reviveEligible()) s.awaitingRevive = false
      if (s.awaitingRevive) {
        s.overlay = 'revive'
        this.adMessage = ''
        return true
      }
    }
    s.awaitingRevive = false
    this._commitSettlement()
    s.overlay = 'result'
    return true
  }

  // 一次性结算提交：首通金币、背包成功提交/失败恢复、解锁、连续失败、榜单记录、检查点
  _commitSettlement() {
    const s = this.state
    const a = s && s.result
    if (!a || a.committed) return
    const m = this.meta
    const consumed = Math.max(0, bagCountOf(s.inventoryAtStart) - bagCountOf(s.bag))
    const first = a.passed && !m.firstClearRewardedLevelIds.includes(s.level.id)
    a.gold = first ? Math.floor(a.points / ECONOMY.goldPerPoints) : 0
    a.firstClear = first
    a.usedCount = consumed
    a.revives = s.revives || 0
    a.reviveAdded = s.reviveAdded || 0
    a.revived = (s.revives || 0) > 0
    a.assisted = !!s.assisted
    a.supplyClaimed = !!a.supplyClaimed
    a.base = s.base
    s.stash = null

    if (a.passed) {
      // 成功：以本局 currentBag 正式提交库存
      m.bagSlots = s.bag.slice(0, m.bagCapacity)
      if (first) {
        m.gold += a.gold
        m.firstClearRewardedLevelIds.push(s.level.id)
      }
      const next = Math.min(LEVELS.length - 1, s.index + 1)
      if (next > m.unlockedLevelIndex) m.unlockedLevelIndex = next
      const key = String(s.level.id)
      const prev = m.bestResults[key] || { stars: 0, score: 0, standard: null }
      let standard = prev.standard || null
      const cur = {
        score: a.points,
        time: Math.ceil(s.elapsed),
        stars: a.stars,
        revives: s.revives || 0,
      }
      // 保护模式通关不进入单关榜；复活成绩正常参与榜单
      if (!s.assisted && (!standard || cur.score > standard.score ||
        (cur.score === standard.score && cur.time < standard.time))) {
        standard = cur
      }
      m.bestResults[key] = {
        stars: Math.max(prev.stars || 0, a.stars),
        score: Math.max(prev.score || 0, a.points),
        standard,
      }
      m.failStreak = 0
    } else {
      // 最终失败：恢复局前库存，本局消耗全部回滚，不发金币、不解锁
      s.bag = m.bagSlots.slice(0, m.bagCapacity)
      s.used = {}
      m.failStreak = (m.failStreak || 0) + 1
    }
    m.gamesSinceInterstitial = (m.gamesSinceInterstitial || 0) + 1
    a.committed = true

    const pipes = {}
    for (const k of Object.keys(s.pipes)) pipes[k] = { ...s.pipes[k] }
    const resultForSave = {}
    for (const k of Object.keys(a)) if (k !== 'sim') resultForSave[k] = a[k]
    m.lastIndex = s.index
    m.lastRole = s.role
    m.checkpoint = {
      index: s.index,
      mapRevision: MAP_REVISION,
      result: resultForSave,
      terrain: { ...s.terrain },
      pipes,
      wet: [...s.wet],
      queue: s.queue.map(p => ({ instanceId: p.instanceId, mask: p.mask })),
      elapsed: s.elapsed,
      remaining: s.remaining,
      base: s.base,
      revives: s.revives || 0,
      reviveAdded: s.reviveAdded || 0,
      assisted: !!s.assisted,
    }
    if (a.firstClear && a.gold > 0) this._emit('coin')
    this._changed()
  }

  // 计时：首次有效操作后启动；首关撤回教学 UNDO_GUIDE 期间暂缓；弹窗/后台暂停
  // 返回 true 表示倒计时归零（由调用方触发 beginFlow）
  advance(dt) {
    const s = this.state
    if (!s || !s.started || s.ended || s.flowing || s.overlay) return false
    if (s.repair || s.phase === PHASES.REPAIR) return false
    if (s.tutorialStep === 1) return false
    if (dt <= 0) return s.remaining <= 0
    const step = Math.min(dt, s.remaining)
    s.elapsed += step
    s.remaining = Math.max(0, s.remaining - step)
    // 最后 5 秒每秒提示音（配置 lastSecondBeeps）
    if (s.remaining > 0 && s.remaining <= 5) {
      const sec = Math.ceil(s.remaining)
      if (this._lastClockSecond !== sec) {
        this._lastClockSecond = sec
        this._emit('clock')
      }
    } else if (s.remaining > 5) {
      this._lastClockSecond = null
    }
    return s.remaining <= 0
  }

  displayTime() {
    const s = this.state
    const t = Math.max(0, Math.ceil(s ? s.remaining : 0))
    return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0')
  }
}

module.exports = {
  Session, LEVELS, PHASES, defaultMeta, normalizeMeta,
  saveKeyForMode, legacySaveKeyForMode, chinaDay, defaultDaily,
}
