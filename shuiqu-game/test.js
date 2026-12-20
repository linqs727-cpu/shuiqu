// ============================================================
// 《水渠大作战》纯逻辑单元测试（Node 直接运行：node test.js）
// 覆盖最新版开发说明 §14 验收清单：
// 首关撤回教学 / 最后一件撤回 / 七种道具 / 真实背包事务 / 金币结算 /
// 商店与筹备流程 / 存档与检查点 / 挑战与角色技能 / 评分与水流
// ============================================================
const {
  Session, defaultMeta, normalizeMeta, PHASES,
  saveKeyForMode, legacySaveKeyForMode, chinaDay, defaultDaily,
} = require('./src/game/session')
const {
  loadMeta, saveMeta, memoryStorage, SAVE_KEY, TEST_SAVE_KEY,
  LEGACY_SAVE_KEY, LEGACY_TEST_SAVE_KEY, activeSaveKey, legacySaveKey,
} = require('./src/game/save')
const {
  LEVELS, ITEMS, ROLES, ECONOMY, TUTORIAL, TARGETS, FREE_DISCARDS,
  MASKS, rotateMask, PIPE_BY_MASK, PIPES,
  RUNTIME, createRuntimeConfig, RANK_MOCK, HOME_CONFIG, HOME_STORY, AUDIO_CONFIG,
  ITEM_PRICES, ADS_CONFIG, PROTECTION_CONFIG, REPAIR_CONFIG,
} = require('./src/config')
const { SoundManager } = require('./src/audio')
const fs = require('fs')
const path = require('path')
const { buildLevel, solution } = require('./src/game/levelFactory')
const {
  simulateWater, landCount, key, sourceEntries, isPlaceableTerrain,
} = require('./src/game/water')
const { computeScore } = require('./src/game/score')

let passed = 0
let failed = 0
function test(name, fn) {
  try {
    fn()
    passed++
    console.log('  ✓ ' + name)
  } catch (e) {
    failed++
    console.log('  ✗ ' + name)
    const stack = e && e.stack ? String(e.stack).split('\n').slice(0, 4).join(' | ') : ''
    console.log('    ' + (e && e.message ? e.message : e) + (process.env.TEST_STACK ? ('\n    ' + stack) : ''))
  }
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg || '断言失败')
}
assert.ok = (v, msg) => { if (!v) throw new Error(msg || '断言失败') }
assert.notStrictEqual = (a, b, msg) => {
  if (a === b) throw new Error((msg || '不应相等') + '：' + JSON.stringify(a))
}
assert.strictEqual = (a, b, msg) => {
  if (a !== b) throw new Error((msg || '值不相等') + '：期望 ' + JSON.stringify(b) + '，实际 ' + JSON.stringify(a))
}
assert.deepStrictEqual = (a, b, msg) => {
  if (JSON.stringify(a) !== JSON.stringify(b)) {
    throw new Error((msg || '结构不相等') + '：期望 ' + JSON.stringify(b) + '，实际 ' + JSON.stringify(a))
  }
}
function clone(o) { return JSON.parse(JSON.stringify(o)) }

function makeMeta(opts = {}) {
  const m = defaultMeta()
  m.unlockedLevelIndex = opts.unlocked != null ? opts.unlocked : 2
  m.gold = opts.gold != null ? opts.gold : 0
  m.claimedGiftIds = opts.claimedGifts != null ? opts.claimedGifts : ['time', 'bomb']
  m.firstClearRewardedLevelIds = opts.rewards || []
  m.bagCapacity = opts.capacity || ECONOMY.initialBagCapacity
  m.bagSlots = new Array(m.bagCapacity).fill(null)
  const bag = opts.bag || []
  for (let i = 0; i < bag.length && i < m.bagCapacity; i++) m.bagSlots[i] = bag[i]
  if (opts.testFunded) m.testFunded = true
  if (opts.lastIndex != null) m.lastIndex = opts.lastIndex
  if (opts.lastRole != null) m.lastRole = opts.lastRole
  if (opts.introSeen != null) m.introSeen = !!opts.introSeen
  if (opts.failStreak != null) m.failStreak = opts.failStreak
  if (opts.bestResults) m.bestResults = clone(opts.bestResults)
  if (opts.daily) m.daily = { ...m.daily, ...opts.daily }
  return m
}

function mkSession(opts = {}) {
  const meta = opts.meta || makeMeta(opts)
  const changes = []
  const session = new Session({
    meta,
    random: opts.random,
    runtime: opts.runtime,
    now: opts.now,
    onChange: m => changes.push(clone(m)),
  })
  session.changes = changes
  return session
}

// 用标准解填满棋盘（用于结算 / 金币 / 商店等逻辑测试）
function fillSolution(session) {
  const s = session.state
  const def = LEVELS[s.index]
  const sol = solution(def, s.terrain)
  for (const k of Object.keys(s.pipes)) {
    if (s.pipes[k].source !== 'pre') delete s.pipes[k]
  }
  for (const k of sol.order) {
    if (s.pipes[k]) continue
    const mask = sol.nodes.get(k)
    s.pipes[k] = {
      mask,
      pipeId: (PIPE_BY_MASK[mask] || {}).id,
      source: 'hand',
      instanceId: 'sol-' + k,
    }
  }
  s.started = true
}

function finishFlow(session, now = 5000) {
  const s = session.state
  session.beginFlow(now)
  return session.updateFlow(now + s.flowDuration + 20)
}

// 失败流程：若弹出复活则放弃复活完成最终提交（v17 默认 Demo 广告可用）
function finishFailure(session, now = 3000) {
  const s = session.state
  session.beginFlow(now)
  session.updateFlow(now + s.flowDuration + 20)
  if (s.awaitingRevive) session.finalizeFailure()
  return s
}

function startAndPass(session, index = 1, role = 0, now = 5000) {
  const s = session.startLevel(index, role)
  assert(s, '开局失败')
  fillSolution(session)
  finishFlow(session, now)
  return s
}

// 构造一个已结算结果现场（不改金币/背包/解锁），供商店与筹备逻辑测试使用
function forceEnded(session, index = 1, passed = false) {
  const s = session.startLevel(index, 0)
  if (!s) throw new Error('无法开始关卡')
  s.started = true
  s.ended = true
  s.phase = PHASES.RESULT
  s.result = {
    passed, stars: passed ? 1 : 0, points: passed ? 300 : 0,
    total: 1, cnt: passed ? 1 : 0, rate: passed ? 1 : 0,
    challenge: false, gold: 0, firstClear: false, usedCount: 0, committed: true, sim: null,
  }
  s.overlay = 'result'
  return s
}

function bagOf(session) { return session.state.bag.slice() }
function findSlot(session, id) { return session.state.bag.indexOf(id) }

console.log('== 1. 配置与关卡参数 ==')

test('七种道具：名称/价格/扣分/解锁/单局限次与最新 Demo 一致', () => {
  assert.strictEqual(ITEMS.length, 7)
  const by = {}
  for (const it of ITEMS) by[it.id] = it
  assert.strictEqual(by.time.price, 12); assert.strictEqual(by.time.cost, 0); assert.strictEqual(by.time.unlockFromLevel, 1); assert.strictEqual(by.time.once, false)
  assert.strictEqual(by.bomb.price, 18); assert.strictEqual(by.bomb.cost, 80); assert.strictEqual(by.bomb.unlockFromLevel, 2)
  assert.strictEqual(by.cross.price, 24); assert.strictEqual(by.cross.cost, 50); assert.strictEqual(by.cross.unlockFromLevel, 2)
  assert.strictEqual(by.hammer.price, 30); assert.strictEqual(by.hammer.once, true); assert.strictEqual(by.hammer.unlockFromLevel, 3)
  assert.strictEqual(by.rotate.price, 42); assert.strictEqual(by.rotate.once, true); assert.strictEqual(by.rotate.unlockFromLevel, 3)
  assert.strictEqual(by.compass.price, 36); assert.strictEqual(by.compass.once, true); assert.strictEqual(by.compass.unlockFromLevel, 3)
  assert.strictEqual(by.cart.price, 60); assert.strictEqual(by.cart.once, true); assert.strictEqual(by.cart.unlockFromLevel, 3)
  assert(!by.wrench, '旧扳手道具已移除')
})

test('经济配置：初始 0 金币 / 4 格背包 / 容量 6 / 扩容 40、60 / 金币公式 150 / 赠礼 time+bomb', () => {
  assert.strictEqual(ECONOMY.initialGold, 0)
  assert.strictEqual(ECONOMY.initialBagCapacity, 4)
  assert.strictEqual(ECONOMY.maxBagCapacity, 6)
  assert.strictEqual(ECONOMY.expandPrices[4], 40)
  assert.strictEqual(ECONOMY.expandPrices[5], 60)
  assert.strictEqual(ECONOMY.goldPerPoints, 150)
  assert.deepStrictEqual(ECONOMY.gifts.map(g => g.id), ['time', 'bomb'])
  assert.strictEqual(ECONOMY.gifts[1].unlockFromLevel, 2)
})

test('第一章十关配置与最新版 Demo 一致；基准时间 = round(30 + 初始可灌溉格×1.5)', () => {
  assert.strictEqual(LEVELS.length, 10)
  assert.deepStrictEqual(LEVELS.map(l => l.name), [
    '初到田埂', '村口菜园', '屋后良田', '山间小径', '林中三亩地',
    '久旱逢甘霖', '山泉之畔', '石墙梯田', '湖畔水乡', '青禾丰年',
  ])
  assert.deepStrictEqual(LEVELS.map(l => l.n), [4, 6, 6, 7, 7, 7, 7, 8, 8, 9])
  assert.deepStrictEqual(LEVELS.map(l => l.source.side), ['W', 'E', 'N', 'W', 'S', 'E', 'W', 'S', 'N', 'W'])
  assert.deepStrictEqual(LEVELS.map(l => l.challengeType), [
    'noDiscard', 'noDiscard', 'noCross', 'zones', 'branch',
    'dryAll', 'zones', 'noCross', 'bonus', 'bonus',
  ])
  assert.deepStrictEqual(LEVELS.map(l => l.biome), [
    'village', 'garden', 'courtyard', 'gorge', 'forest',
    'drought', 'creek', 'terrace', 'lake', 'harvest',
  ])
  const lands = [16, 18, 26, 31, 32, 29, 36, 52, 48, 62]
  for (let i = 0; i < 10; i++) {
    const b = buildLevel(i)
    assert.strictEqual(b.irrigableCells, lands[i], '第 ' + (i + 1) + ' 关可灌溉格')
    assert.strictEqual(b.base, Math.round(30 + lands[i] * 1.5), '第 ' + (i + 1) + ' 关基准时间')
  }
  assert.strictEqual(FREE_DISCARDS, 2)
})

test('默认存档 v3：0 金币、4 格空背包、仅第 1 关解锁、无首通奖励/赠礼、村庄与每日字段', () => {
  const m = defaultMeta()
  assert.strictEqual(m.schemaVersion, 3)
  assert.strictEqual(m.gold, 0)
  assert.strictEqual(m.bagCapacity, 4)
  assert.deepStrictEqual(m.bagSlots, [null, null, null, null])
  assert.strictEqual(m.unlockedLevelIndex, 0)
  assert.deepStrictEqual(m.firstClearRewardedLevelIds, [])
  assert.deepStrictEqual(m.claimedGiftIds, [])
  assert.deepStrictEqual(m.daily, defaultDaily())
  assert.strictEqual(m.lastFullscreen, 0)
  assert.strictEqual(m.lastInterstitial, 0)
  assert.strictEqual(m.gamesSinceInterstitial, 0)
  assert.strictEqual(m.failStreak, 0)
  assert.strictEqual(m.soundEnabled, true)
  assert.strictEqual(m.reduceMotion, false)
  assert.strictEqual(m.introSeen, false)
})

test('旋转函数：四种普通弯/直管顺时针 90°，十字不变', () => {
  assert.strictEqual(rotateMask(10), 5)
  assert.strictEqual(rotateMask(5), 10)
  assert.strictEqual(rotateMask(3), 6)
  assert.strictEqual(rotateMask(6), 12)
  assert.strictEqual(rotateMask(12), 9)
  assert.strictEqual(rotateMask(9), 3)
  assert.strictEqual(rotateMask(15), 15)
})

console.log('== 2. 首关撤回教学与最后一件撤回 ==')

test('新玩家进入第 1 关教学：固定阿石、0 金币、一次性沙漏赠礼入包', () => {
  const meta = defaultMeta()
  const session = new Session({ meta })
  const s = session.startTutorial()
  assert.strictEqual(s.index, 0)
  assert.strictEqual(s.role, 0)
  assert.strictEqual(ROLES[s.role].id, 'shi')
  assert.strictEqual(s.tutorialStep, 0)
  assert.strictEqual(s.overlay, null)
  assert.strictEqual(s.speech, TUTORIAL.enterSpeech)
  assert.strictEqual(session.meta.gold, 0)
  assert.deepStrictEqual(bagOf(session), ['time', null, null, null])
  assert.deepStrictEqual(session.meta.claimedGiftIds, ['time'])
  assert.strictEqual(s.tutorialRoute.length, 15)
  // 重开教学不重复赠礼
  session.retry()
  assert.strictEqual(session.bagCount(session.meta.bagSlots), 1)
  assert.deepStrictEqual(session.meta.claimedGiftIds, ['time'])
})

test('全新存档启动 restoreProgress：进入村庄首页，不自动领赠礼；进入教学时才发沙漏且不重复', () => {
  const session = new Session({ meta: defaultMeta() })
  const cp = session.restoreProgress()
  assert.strictEqual(cp, false)
  const s = session.state
  assert.strictEqual(session.homeActive, true)
  assert.strictEqual(s.overlay, null)
  assert.strictEqual(s.index, 0)
  assert.strictEqual(s.tutorialStep, 0)
  assert.strictEqual(session.tutorialDone(), false)
  assert.deepStrictEqual(bagOf(session), [null, null, null, null])
  assert.deepStrictEqual(session.meta.claimedGiftIds, [])
  // 点击开始 → 首次剧情 → 确认后进入教学并领取沙漏
  assert.strictEqual(session.homeContinue(), true)
  assert.strictEqual(s.overlay, 'intro')
  assert.strictEqual(session.introConfirm(), true)
  assert.strictEqual(session.homeActive, false)
  assert.strictEqual(session.meta.introSeen, true)
  const st = session.state
  assert.strictEqual(st.index, 0)
  assert.strictEqual(st.tutorialStep, 0)
  assert.deepStrictEqual(bagOf(session), ['time', null, null, null])
  assert.deepStrictEqual(session.meta.claimedGiftIds, ['time'])
  // 通关后刷新（已领取）不重复发放
  fillSolution(session); finishFlow(session, 9000)
  assert.strictEqual(session.tutorialDone(), true)
  const beforeBag = clone(session.meta.bagSlots)
  const session2 = new Session({ meta: clone(session.meta) })
  const cp2 = session2.restoreProgress()
  assert.strictEqual(cp2, true)
  assert.strictEqual(session2.homeActive, true)
  assert.strictEqual(session2.state.overlay, null, '恢复后不自动弹出结算')
  assert.strictEqual(session2.tutorialDone(), true)
  assert.deepStrictEqual(clone(session2.meta.bagSlots), beforeBag)
  assert.deepStrictEqual(session2.meta.claimedGiftIds, ['time'])
})

test('教学队列严格按标准解顺序发放；沿提示逐格铺设可 100% 三星过关', () => {
  const session = mkSession({ meta: defaultMeta() })
  const s = session.startTutorial()
  fillSolution(session)
  // 验证队列前 15 件与提示路径所需端口一一对应
  for (let i = 0; i < s.tutorialRoute.length; i++) {
    const k = s.tutorialRoute[i]
    assert.strictEqual(s.queue[i].mask, s.pipes[k].mask, '第 ' + i + ' 件应对应路径格 ' + k)
  }
  assert(s.queue.length >= 15 + 100)
  finishFlow(session, 9000)
  const a = s.result
  assert.strictEqual(a.rate, 1)
  assert.strictEqual(a.cnt, a.total)
  assert.strictEqual(a.passed, true)
  assert.strictEqual(a.stars, 3)
  assert.strictEqual(a.challenge, true)
})

test('教学 PLACE_GUIDE→UNDO_GUIDE：首次铺设后计时暂停，该件获得黄色四角与 ↶ 状态', () => {
  const session = mkSession({ meta: defaultMeta() })
  const s = session.startTutorial()
  const k = s.tutorialRoute[0]
  const beforeMask = s.queue[0].mask
  const beforeId = s.queue[0].instanceId
  session.operate(k)
  assert.strictEqual(s.tutorialStep, 1)
  assert.strictEqual(s.pipes[k].mask, beforeMask)
  assert.strictEqual(s.last.k, k)
  assert.strictEqual(s.last.instanceId, beforeId)
  assert.strictEqual(s.speech, TUTORIAL.placeSpeech)
  assert.strictEqual(s.started, true)
  // 撤回教学暂停计时（含倒计时）
  const r0 = s.remaining, e0 = s.elapsed
  assert.strictEqual(session.advance(10), false)
  assert.strictEqual(s.remaining, r0)
  assert.strictEqual(s.elapsed, e0)
})

test('教学 UNDO_GUIDE：再次点击最后一件收回材料→结束教学并恢复计时', () => {
  const session = mkSession({ meta: defaultMeta() })
  const s = session.startTutorial()
  const k = s.tutorialRoute[0]
  const id0 = s.queue[0].instanceId
  session.operate(k)
  const rem = s.remaining
  session.advance(5)
  assert.strictEqual(s.remaining, rem)
  // 二次点击同一件 → 撤回
  session.operate(k)
  assert.strictEqual(s.pipes[k], undefined)
  assert.strictEqual(s.queue[0].instanceId, id0, '撤销恢复同一实例到当前槽')
  assert.strictEqual(s.tutorialStep, 2)
  assert.strictEqual(s.last, null)
  assert.strictEqual(s.speech, TUTORIAL.doneSpeech)
  assert.ok(s.lastUndoFx && s.lastUndoFx.key === k)
  // 计时恢复
  session.advance(2)
  assert.ok(s.remaining < rem, '撤回教学结束后计时应恢复')
  assert.ok(s.elapsed > 0)
  // 再次铺设不进入撤回教学
  session.operate(k)
  assert.strictEqual(s.tutorialStep, 2)
})

test('教学中直接铺设另一格 / 弃件 / 使用道具均跳过撤回教学并恢复计时', () => {
  // 1) 铺另一格跳过
  let session = mkSession({ meta: defaultMeta() })
  let s = session.startTutorial()
  session.operate(s.tutorialRoute[0])
  session.operate(s.tutorialRoute[1])
  assert.strictEqual(s.tutorialStep, 2)
  const rem = s.remaining
  session.advance(2)
  assert.ok(s.remaining < rem)
  assert.ok(s.pipes[s.tutorialRoute[0]])

  // 2) 弃件跳过
  session = mkSession({ meta: defaultMeta() })
  s = session.startTutorial()
  session.operate(s.tutorialRoute[0])
  session.discard()
  assert.strictEqual(s.tutorialStep, 2)
  assert.strictEqual(s.discards, FREE_DISCARDS - 1)

  // 3) 使用沙漏跳过并增加 15 秒
  session = mkSession({ meta: defaultMeta() })
  s = session.startTutorial()
  session.operate(s.tutorialRoute[0])
  const rem2 = s.remaining
  session.item(0)
  assert.strictEqual(s.tutorialStep, 2)
  assert.strictEqual(s.remaining, rem2 + 15)
  assert.strictEqual(s.bag[0], null)
})

test('第 2 关首次普通铺设只提醒一次撤回标记；第 3 关不提醒', () => {
  const session = mkSession({ unlocked: 2 })
  const s = session.startLevel(1, 0)
  session.operate('3,3')
  assert.ok(s.speech.indexOf(TUTORIAL.level2Reminder) >= 0, '第2关首次铺设应提醒')
  session.operate('3,4')
  assert.strictEqual(s.speech.indexOf(TUTORIAL.level2Reminder), -1, '仅提醒一次')
  const s3 = mkSession({ unlocked: 2 }).startLevel(2, 0)
  assert(s3.speech.indexOf('黄色四角') < 0)
})

test('点击非最后放置件 / 预置件 / 拖拽到已占格都不会撤回', () => {
  const session = mkSession({ unlocked: 2 })
  const s = session.startLevel(1, 0)
  // 找到预置格与两个空格
  const preKey = Object.keys(s.pipes)[0]
  session.operate('3,3')
  const idA = s.pipes['3,3'].instanceId
  session.operate('3,4')
  const idB = s.pipes['3,4'].instanceId
  // 点较早的已铺格
  session.operate('3,3')
  assert.strictEqual(s.pipes['3,3'].instanceId, idA)
  assert.strictEqual(s.pipes['3,4'].instanceId, idB)
  assert.strictEqual(s.last.k, '3,4')
  // 拖拽到已占的最后一件格 → 不撤回
  session.operate('3,4', true)
  assert.strictEqual(s.pipes['3,4'].instanceId, idB)
  assert.ok(s.speech.indexOf('材料只能拖到空田格') >= 0)
  // 预置件不可撤回
  session.operate(preKey)
  assert.ok(s.pipes[preKey].source === 'pre')
  assert.ok(s.speech.indexOf('预埋') >= 0)
  // 再次点击最后一件 → 撤回
  session.operate('3,4')
  assert.strictEqual(s.pipes['3,4'], undefined)
  assert.strictEqual(s.queue[0].instanceId, idB)
  assert.strictEqual(s.last, null)
  assert.strictEqual(s.tutorialStep, 2)
})

test('普通道具/技能放置件不能二次点击撤回；last 在弃件/使用道具后失效', () => {
  const session = mkSession({ unlocked: 2, bag: ['time', 'bomb', 'hammer'] })
  const s = session.startLevel(1, 0)
  session.operate('3,3')
  assert.strictEqual(s.last.k, '3,3')
  // 使用沙漏不清空 last
  session.item(findSlot(session, 'time'))
  assert.strictEqual(s.last.k, '3,3')
  assert.ok(session.canUndo('3,3'))
  // 弃件清空 last
  session.discard()
  assert.strictEqual(s.last, null)
  session.operate('3,3')
  assert.ok(s.pipes['3,3'])

  // 阿十技能十字：不可撤回
  const sess2 = mkSession({ unlocked: 2 })
  const s2 = sess2.startLevel(1, 1)
  sess2.skill()
  sess2.operate('3,3')
  assert.strictEqual(s2.pipes['3,3'].source, 'skill')
  assert.strictEqual(s2.last, null)
  sess2.operate('3,3')
  assert.ok(s2.pipes['3,3'])
  assert.ok(s2.speech.indexOf('只能撤回最后铺下') >= 0)
})

console.log('== 3. 真实背包、解锁与七种道具 ==')

test('道具按最高已解锁关卡开放，重玩旧关不回锁；角色第 2 关起全部可选', () => {
  const fresh = mkSession({ unlocked: 0 })
  assert.strictEqual(fresh.isItemUnlocked('time'), true)
  assert.strictEqual(fresh.isItemUnlocked('bomb'), false)
  assert.strictEqual(fresh.isItemUnlocked('cross'), false)
  assert.strictEqual(fresh.isItemUnlocked('hammer'), false)
  assert.strictEqual(fresh.isRoleUnlocked(1), false)

  const lv2 = mkSession({ unlocked: 1 })
  assert.strictEqual(lv2.isItemUnlocked('bomb'), true)
  assert.strictEqual(lv2.isItemUnlocked('cross'), true)
  assert.strictEqual(lv2.isItemUnlocked('hammer'), false)
  assert.strictEqual(lv2.isRoleUnlocked(3), true)

  const lv3 = mkSession({ unlocked: 2 })
  for (const it of ITEMS) assert.strictEqual(lv3.isItemUnlocked(it.id), true)
})

test('真实背包全部自动携带；局内消耗不提前写存档，成功通关才提交', () => {
  const session = mkSession({ unlocked: 2, bag: ['time', 'bomb', 'hammer', 'cart'] })
  const s = session.startLevel(1, 0)
  assert.deepStrictEqual(bagOf(session), ['time', 'bomb', 'hammer', 'cart'])
  assert.strictEqual(s.bagCapacity, 4)
  session.item(0)
  assert.strictEqual(s.bag[0], null)
  assert.strictEqual(session.meta.bagSlots[0], 'time', '结算前存档仍是局前库存')
  fillSolution(session)
  finishFlow(session)
  assert.strictEqual(s.result.passed, true)
  assert.deepStrictEqual(session.meta.bagSlots, [null, 'bomb', 'hammer', 'cart'])
})

test('沙漏：剩余时间 +15，消耗真实槽位，不清空最后放置标记', () => {
  const session = mkSession({ unlocked: 2, bag: ['time', 'time', null, null] })
  const s = session.startLevel(1, 0)
  const rem = s.remaining
  session.operate('3,3')
  session.item(0)
  assert.strictEqual(s.remaining, rem + 15)
  assert.strictEqual(s.bag[0], null)
  assert.strictEqual(s.bag[1], 'time')
  assert.strictEqual(s.last.k, '3,3')
  // 两张沙漏都可用（非单局限用）
  session.item(1)
  assert.strictEqual(s.bag[1], null)
  assert.strictEqual(s.used.time, 2)
  // 空槽点击无效
  session.item(0)
  assert.strictEqual(s.used.time, 2)
})

test('炸药：只能选石块或水渠，可炸预置件；树木/泉眼/土坎受保护无效且不消耗；清石后分母+1', () => {
  const session = mkSession({ unlocked: 9, bag: ['bomb', 'hammer'] })
  const s = session.startLevel(9, 0)
  const beforeTotal = simulateWater({ level: s.level, pipes: s.pipes, terrain: s.terrain }).total
  assert.strictEqual(beforeTotal, 62)
  const bombSlot = findSlot(session, 'bomb')
  session.item(bombSlot)
  assert.strictEqual(s.mode.id, 'bomb')
  // 保护地形无效
  session.operate('0,4') // tree
  assert.strictEqual(s.terrain['0,4'], 'tree')
  assert.ok(s.mode, '目标无效时保持模式不消耗')
  assert.ok(s.speech.indexOf('不能炸') >= 0)
  session.operate('1,8') // spring
  assert.strictEqual(s.terrain['1,8'], 'spring')
  assert.ok(s.speech.indexOf('泉眼') >= 0)
  session.operate('1,3') // high
  assert.strictEqual(s.terrain['1,3'], 'high')
  assert.ok(s.speech.indexOf('爆破不了') >= 0)
  assert.strictEqual(s.bag[bombSlot], 'bomb', '无效目标不消耗炸药')
  // 炸石块
  session.operate('6,0')
  assert.strictEqual(s.terrain['6,0'], undefined)
  assert.strictEqual(s.bag[bombSlot], null)
  assert.strictEqual(s.used.bomb, 1)
  assert.strictEqual(s.penalty, 80)
  assert.strictEqual(s.mode, null)
  const afterTotal = simulateWater({ level: s.level, pipes: s.pipes, terrain: s.terrain }).total
  assert.strictEqual(afterTotal, beforeTotal + 1)
})

test('炸药：可炸预置件；用完后库存只影响该槽；结算扣 80 分并写入已使用记录', () => {
  const session = mkSession({ unlocked: 2, bag: ['bomb', null, null, null] })
  const s = session.startLevel(1, 0)
  const preKey = Object.keys(s.pipes).find(k => s.pipes[k].source === 'pre')
  session.item(0)
  session.operate(preKey)
  assert.strictEqual(s.pipes[preKey], undefined)
  assert.strictEqual(s.bag[0], null)
  fillSolution(session)
  finishFlow(session)
  assert.strictEqual(s.result.passed, true)
  const basePoints = computeScore({ rate: 1, elapsed: s.elapsed, base: s.base, penalty: 0, challengePassed: true }).points
  assert.strictEqual(s.result.points, basePoints - 80)
})

test('十字水渠：插入当前材料位并扣 50 分，插入即计次；第 3 关不用十字道具挑战失败', () => {
  const session = mkSession({ unlocked: 2, bag: ['cross', null, null, null] })
  const s = session.startLevel(2, 0)
  const len = s.queue.length
  const oldCur = s.queue[0]
  session.item(0)
  assert.strictEqual(s.queue.length, len + 1)
  assert.strictEqual(s.queue[0].mask, 15)
  assert.strictEqual(s.queue[1], oldCur)
  assert.strictEqual(s.penalty, 50)
  assert.strictEqual(s.itemCross, 1)
  assert.strictEqual(s.bag[0], null)
  assert.strictEqual(s.used.cross, 1)
  assert.strictEqual(session.challengePassed(), false, '插入当前槽便计次')
  // 放上后标记普通十字
  const k = '3,3'
  session.operate(k)
  assert.strictEqual(s.pipes[k].mask, 15)
  assert.strictEqual(s.pipes[k].source, 'hand')
  assert.strictEqual(s.crossPlacedNonSkill, true)
})

test('回收锤：选择任意自铺件回收至当前材料位，保留原实例、不复制，单局限用；预置件不可回收', () => {
  const session = mkSession({ unlocked: 2, bag: ['hammer', 'hammer', null, null] })
  const s = session.startLevel(1, 0)
  session.operate('3,3')
  const idA = s.pipes['3,3'].instanceId
  const maskA = s.pipes['3,3'].mask
  session.operate('3,4')
  const idB = s.pipes['3,4'].instanceId
  // 回收较早的 3,3
  session.item(0)
  assert.strictEqual(s.mode.id, 'hammer')
  session.operate('3,3')
  assert.strictEqual(s.pipes['3,3'], undefined)
  assert.strictEqual(s.pipes['3,4'].instanceId, idB)
  assert.strictEqual(s.queue[0].instanceId, idA, '原实例回到当前材料位')
  assert.strictEqual(s.queue[0].mask, maskA)
  assert.strictEqual(s.bag[0], null)
  assert.strictEqual(s.used.hammer, 1)
  // 限用：另一张回收锤也变灰不可用
  assert.strictEqual(session._canUseItem(1, 'hammer'), false)
  session.item(1)
  assert.strictEqual(s.mode, null)
  // 预置件不可回收
  const sess2 = mkSession({ unlocked: 2, bag: ['hammer', null, null, null] })
  const st2 = sess2.startLevel(1, 0)
  const preKey = Object.keys(st2.pipes).find(k => st2.pipes[k].source === 'pre')
  sess2.item(0)
  sess2.operate(preKey)
  assert.ok(st2.pipes[preKey], '预置件不可回收')
  assert.strictEqual(st2.used.hammer, undefined)
  assert.ok(st2.speech.indexOf('预置水渠') >= 0)
})

test('回收锤：回收阿十技能十字不恢复技能次数、不复制实例', () => {
  const session = mkSession({ unlocked: 2, bag: ['hammer', null, null, null] })
  const s = session.startLevel(1, 1)
  session.skill()
  session.operate('3,3')
  assert.strictEqual(s.pipes['3,3'].source, 'skill')
  assert.strictEqual(s.skillUsed, true)
  const idBefore = s.pipes['3,3'].instanceId
  session.item(0)
  session.operate('3,3')
  assert.strictEqual(s.pipes['3,3'], undefined)
  assert.strictEqual(s.queue[0].mask, 15)
  if (idBefore) assert.strictEqual(s.queue[0].instanceId, idBefore)
  assert.strictEqual(s.skillUsed, true, '技能次数不恢复')
  assert.strictEqual(Object.keys(s.pipes).filter(k => s.pipes[k].source === 'skill').length, 0)
})

test('改向器：首次点击只预览不改数据，再次点击确认旋转 90° 并消耗；十字/预置件无效不消耗', () => {
  const session = mkSession({ unlocked: 2, bag: ['rotate', null, null, null] })
  const s = session.startLevel(1, 0)
  // 找一个非十字 mask 的当前件确保可旋转
  s.queue[0] = { instanceId: 'rot-test', mask: 10 } // 横渠 E+S
  session.operate('3,3')
  session.item(0)
  assert.strictEqual(s.mode.id, 'rotate')
  // 第一次点击：仅预览
  session.operate('3,3')
  assert.strictEqual(s.pipes['3,3'].mask, 10, '预览阶段不得修改真实 mask')
  assert.strictEqual(s.bag[0], 'rotate', '预览不得消耗道具')
  assert.strictEqual(s.moveFrom, '3,3')
  assert.strictEqual(s.used.rotate, undefined)
  // 第二次点击确认
  session.operate('3,3')
  assert.strictEqual(s.pipes['3,3'].mask, rotateMask(10))
  assert.strictEqual(s.bag[0], null)
  assert.strictEqual(s.used.rotate, 1)
  assert.strictEqual(s.mode, null)
  // 限用
  assert.strictEqual(session._canUseItem(0, 'rotate'), false)

  // 十字无效
  const sess2 = mkSession({ unlocked: 2, bag: ['rotate', null, null, null] })
  const st2 = sess2.startLevel(1, 0)
  st2.queue[0] = { instanceId: 'cross-test', mask: 15 }
  sess2.operate('3,3')
  sess2.item(0)
  sess2.operate('3,3')
  assert.ok(st2.mode, '十字预览无效，保持模式')
  assert.ok(st2.speech.indexOf('十字渠') >= 0)
  assert.strictEqual(st2.used.rotate, undefined)
  // 预置件无效
  const preKey = Object.keys(st2.pipes).find(k => st2.pipes[k].source === 'pre')
  const preMask = st2.pipes[preKey].mask
  sess2.operate(preKey)
  assert.strictEqual(st2.pipes[preKey].mask, preMask)
  assert.strictEqual(st2.bag[0], 'rotate')
})

test('指南针：高亮真实可接通水源的位置，消耗并显示提示；下一次有效操作后提示消失', () => {
  const session = mkSession({ unlocked: 2, bag: ['compass', null, null, null] })
  const s = session.startLevel(1, 0)
  s.queue[0] = { instanceId: 'comp-test', mask: 10 } // 横渠
  const before = simulateWater({ level: s.level, pipes: s.pipes, terrain: s.terrain }).visited.size
  session.item(0)
  assert.ok(s.hint, '应给出推荐落点')
  const ok = s.hint
  assert.strictEqual(s.penalty, 0)
  assert.strictEqual(s.bag[0], null)
  assert.strictEqual(s.used.compass, 1)
  // 推荐落点确实可接通水源
  const [rr, cc] = ok.split(',').map(Number)
  s.pipes[ok] = { mask: 10, source: 'hand' }
  const after = simulateWater({ level: s.level, pipes: s.pipes, terrain: s.terrain })
  assert(after.visited.has(ok) && after.visited.size > before)
  delete s.pipes[ok]
  // 下一次有效操作清提示（如铺设）
  session.operate(ok)
  assert.strictEqual(s.hint, null)
  // 限用
  assert.strictEqual(session._canUseItem(0, 'compass'), false)
})

test('推车：随机替换当前及后续共 4 件，第 5 件起不变；单局限用', () => {
  let seed = 7
  const rng = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 }
  const session = mkSession({ unlocked: 2, bag: ['cart', 'cart', null, null], random: rng })
  const s = session.startLevel(1, 0)
  const len = s.queue.length
  const oldIds = s.queue.slice(0, 5).map(p => p.instanceId)
  const fifth = s.queue[4]
  // 覆盖前四件为固定旧值，确保能看到替换
  for (let i = 0; i < 4; i++) s.queue[i] = { instanceId: 'old' + i, mask: 10 }
  session.item(0)
  assert.strictEqual(s.queue.length, len)
  assert.strictEqual(s.queue[4], fifth, '第 5 件起保持原对象')
  for (let i = 0; i < 4; i++) {
    assert(s.queue[i].instanceId !== 'old' + i, '前四件应换成新实例')
    assert(MASKS.includes(s.queue[i].mask))
  }
  assert.strictEqual(s.used.cart, 1)
  assert.strictEqual(s.bag[0], null)
  assert.strictEqual(session._canUseItem(1, 'cart'), false)
})

test('道具模式切换：点击已激活道具取消；选择道具后点空格无效；无道具格不响应', () => {
  const session = mkSession({ unlocked: 2, bag: ['hammer', 'bomb', null, null] })
  const s = session.startLevel(1, 0)
  session.item(0)
  assert.strictEqual(s.mode.id, 'hammer')
  session.item(0) // 再次点击取消
  assert.strictEqual(s.mode, null)
  session.item(0)
  session.item(1) // 切换道具
  assert.strictEqual(s.mode.id, 'bomb')
  session.operate('3,3') // 空格不是炸药有效目标
  assert.strictEqual(s.mode.id, 'bomb')
  assert.strictEqual(s.used.bomb, undefined)
  session.item(2) // 空槽
  assert.strictEqual(s.mode.id, 'bomb')
})

console.log('== 4. 金币结算、商店、筹备与关卡流程 ==')

test('首通金币 = floor(积分/150) 仅发放一次；重复通关/重试不再发金币且解锁进度不回退', () => {
  const meta = makeMeta({ unlocked: 0, claimedGifts: ['time'] })
  const session = new Session({ meta })
  const s = startAndPass(session, 0, 0, 4000)
  assert.strictEqual(s.result.passed, true)
  assert.strictEqual(s.result.stars, 3)
  const expectGold = Math.floor(s.result.points / 150)
  assert.strictEqual(s.result.firstClear, true)
  assert.strictEqual(s.result.gold, expectGold)
  assert.strictEqual(session.meta.gold, expectGold)
  assert.deepStrictEqual(session.meta.firstClearRewardedLevelIds, [1])
  assert.strictEqual(session.meta.unlockedLevelIndex, 1)
  const goldAfter = session.meta.gold

  // 重试并再次通关：不再发金币
  session.retry()
  fillSolution(session)
  finishFlow(session, 6000)
  assert.strictEqual(session.state.result.passed, true)
  assert.strictEqual(session.state.result.firstClear, false)
  assert.strictEqual(session.state.result.gold, 0)
  assert.strictEqual(session.meta.gold, goldAfter)
  assert.deepStrictEqual(session.meta.firstClearRewardedLevelIds, [1])
})

test('失败不扣道具、不发金币、不解锁，并恢复本次全部消耗；重试为原背包', () => {
  const meta = makeMeta({ unlocked: 0, claimedGifts: ['time'], bag: ['time', null, null, null] })
  const session = new Session({ meta })
  const s = session.startLevel(0, 0)
  s.started = true
  session.item(0)
  assert.strictEqual(s.bag[0], null)
  // 不铺任何管子直接放水 → 失败（Demo 广告可用时先弹复活，此处放弃复活）
  finishFailure(session, 3000)
  assert.strictEqual(s.result.passed, false)
  assert.strictEqual(s.result.stars, 0)
  assert.strictEqual(s.result.gold, 0)
  assert.strictEqual(s.result.usedCount, 1)
  assert.strictEqual(session.meta.gold, 0)
  assert.strictEqual(session.meta.unlockedLevelIndex, 0)
  assert.deepStrictEqual(bagOf(session), ['time', null, null, null], '失败恢复局前背包')
  assert.deepStrictEqual(session.meta.bagSlots, ['time', null, null, null])
  // 重试：背包原样、沙漏可用
  session.retry()
  assert.deepStrictEqual(bagOf(session), ['time', null, null, null])
  assert.strictEqual(session.state.used.time, undefined)
})

test('未结算刷新（新 Session 恢复同存档）：局内消耗不入库、恢复本关重新开始', () => {
  const meta = makeMeta({ unlocked: 1, bag: ['time', null, null, null], lastIndex: 1, lastRole: 0 })
  const s1 = new Session({ meta })
  s1.restoreProgress()
  s1.item(0)
  s1.operate('3,3')
  assert.strictEqual(s1.state.bag[0], null)
  // 模拟刷新：读取原存档（未被中断的局内消耗写入）
  const storage = memoryStorage()
  saveMeta(s1.meta, storage)
  const meta2 = loadMeta(storage)
  assert.deepStrictEqual(meta2.bagSlots, ['time', null, null, null])
  const s2 = new Session({ meta: meta2 })
  const restoredCp = s2.restoreProgress()
  assert.strictEqual(restoredCp, false, '未结算不生成检查点')
  assert.strictEqual(s2.state.index, 1)
  assert.deepStrictEqual(bagOf(s2), ['time', null, null, null])
  assert.strictEqual(s2.state.ended, false)
})

test('已结算刷新：检查点恢复结算现场/结果弹窗，不重复发金币、不重复扣道具', () => {
  const storage = memoryStorage()
  const meta = makeMeta({ unlocked: 1, bag: ['time', null, null, null] })
  const session = new Session({ meta, onChange: m => saveMeta(m, storage) })
  const s = session.startLevel(1, 0)
  session.item(0)
  fillSolution(session)
  finishFlow(session, 4000)
  const gold = session.meta.gold
  assert.strictEqual(s.result.passed, true)
  assert.ok(gold > 0)
  assert.strictEqual(s.overlay, 'result')

  // 刷新：回到村庄（不自动弹结算），检查点仍在，可点「上次结算」查看
  const meta2 = loadMeta(storage)
  const s2 = new Session({ meta: meta2 })
  const hasCp = s2.restoreProgress()
  assert.strictEqual(hasCp, true)
  assert.strictEqual(s2.homeActive, true)
  assert.strictEqual(s2.state.ended, true)
  assert.strictEqual(s2.state.overlay, null, '恢复后不自动弹出结果')
  assert.strictEqual(s2.state.result.passed, true)
  assert.strictEqual(s2.homeSummary().hasLastResult, true)
  assert.strictEqual(s2.homeTapLastResult(), true)
  assert.strictEqual(s2.state.overlay, 'result')
  assert.strictEqual(s2.state.result.points, s.result.points)
  assert.strictEqual(s2.state.result.gold, s.result.gold)
  assert.strictEqual(s2.meta.gold, gold, '恢复检查点不得再发一次金币')
  assert.deepStrictEqual(s2.meta.bagSlots, [null, null, null, null], '已提交的背包消耗保持')
  assert.strictEqual(s2.state.bag[0], null)
  assert.strictEqual(s2.state.wet.size > 0, true)
})

test('赠礼：沙漏在首关教学发放一次；第 2 关解锁后炸药一次性入包；满仓保留待领取', () => {
  // 首关通过 → 解锁第 2 关 → 商店领取炸药赠礼
  const meta = makeMeta({ unlocked: 0, claimedGifts: ['time'], bag: ['time', null, null, null] })
  const session = new Session({ meta })
  startAndPass(session, 0, 0, 3000)
  assert.strictEqual(session.meta.unlockedLevelIndex, 1)
  assert.strictEqual(session.openShop(1, 'result'), true)
  assert.deepStrictEqual(session.meta.bagSlots, ['time', 'bomb', null, null])
  assert.deepStrictEqual(session.meta.claimedGiftIds.sort(), ['bomb', 'time'])
  assert.ok(session.shopNotice.indexOf('炸药') >= 0)
  // 再次打开不重复
  session.shopCancel()
  session.openShop(1, 'result')
  assert.strictEqual(session.bagCount(session.meta.bagSlots), 2)

  // 满仓：解锁第 2 关后赠礼保留，扩容后自动补入
  const full = mkSession({
    unlocked: 1, gold: 100, claimedGifts: ['time'],
    bag: ['time', 'hammer', 'rotate', 'cart'],
  })
  forceEnded(full, 1)
  assert.strictEqual(full.openShop(1, 'result'), true)
  assert.strictEqual(full.pendingGifts().includes('bomb'), true)
  assert.strictEqual(full.meta.gold, 100, '满仓不得超发赠礼')
  assert.strictEqual(full.shopExpand(), true)
  assert.strictEqual(full.meta.bagCapacity, 5)
  assert.strictEqual(full.meta.bagSlots.includes('bomb'), true)
  assert.deepStrictEqual(full.meta.claimedGiftIds.sort(), ['bomb', 'time'])
  assert.strictEqual(full.meta.gold, 60)
})

test('商店：购买立即扣金币写真实背包；未解锁/金币不足/满仓均不可购买且不改库存金币', () => {
  const session = mkSession({ unlocked: 1, gold: 30, bag: ['time', 'time', 'time', 'time'] })
  forceEnded(session, 1)
  assert.strictEqual(session.openShop(1, 'result'), true)
  // 满仓
  assert.strictEqual(session.shopBuy('bomb'), false)
  assert.strictEqual(session.meta.gold, 30)
  assert.ok(session.shopNotice.indexOf('已满') >= 0)
  // 未解锁（第 3 关道具）
  assert.strictEqual(session.shopBuy('hammer'), false)
  assert.ok(session.shopNotice.indexOf('未解锁') >= 0)
  // 金币不足无法扩容
  assert.strictEqual(session.shopExpand(), false)
  assert.strictEqual(session.meta.gold, 30)
  assert.strictEqual(session.meta.bagCapacity, 4)

  // 金币充足但满仓 → 先扩容再买
  const s2 = mkSession({ unlocked: 1, gold: 50, bag: ['time', 'time', 'time', 'time'] })
  forceEnded(s2, 1)
  s2.openShop(1, 'result')
  assert.strictEqual(s2.shopBuy('bomb'), false)
  assert.strictEqual(s2.shopExpand(), true)
  assert.strictEqual(s2.meta.gold, 10)
  assert.strictEqual(s2.meta.bagCapacity, 5)
  assert.strictEqual(s2.shopBuy('bomb'), false, '金币不足')
  assert.ok(s2.shopNotice.indexOf('金币不足') >= 0)
  assert.strictEqual(s2.meta.bagSlots[4], null)
  // 补金币后购买
  s2.meta.gold = 40
  assert.strictEqual(s2.shopBuy('bomb'), true)
  assert.strictEqual(s2.meta.gold, 22)
  assert.strictEqual(s2.meta.bagSlots[4], 'bomb')
})

test('商店扩容：4→5 收 40、5→6 收 60，6 格后封顶不可再扩', () => {
  const session = mkSession({ unlocked: 2, gold: 200 })
  forceEnded(session, 2)
  assert.strictEqual(session.openShop(2, 'result'), true)
  assert.strictEqual(session.shopExpand(), true)
  assert.strictEqual(session.meta.bagCapacity, 5)
  assert.strictEqual(session.meta.gold, 160)
  assert.strictEqual(session.shopExpand(), true)
  assert.strictEqual(session.meta.bagCapacity, 6)
  assert.strictEqual(session.meta.gold, 100)
  assert.strictEqual(session.meta.bagSlots.length, 6)
  assert.strictEqual(session.shopExpand(), false)
  assert.strictEqual(session.meta.gold, 100)
  assert.ok(session.shopNotice.indexOf('上限') >= 0)
})

test('Demo 测试金 +500 仅可领取一次；正式 runtime 无测试金入口且价格使用正式表', () => {
  const session = mkSession({ unlocked: 1, gold: 0 })
  forceEnded(session, 1)
  assert.strictEqual(session.runtime.buildMode, 'demo')
  assert.strictEqual(session.openShop(1, 'result'), true)
  assert.strictEqual(session.shopTestFund(), true)
  assert.strictEqual(session.meta.gold, 500)
  assert.strictEqual(session.meta.testFunded, true)
  assert.strictEqual(session.shopTestFund(), false)
  assert.strictEqual(session.meta.gold, 500)

  const prod = createRuntimeConfig('production')
  assert.strictEqual(prod.features.testFund, false)
  assert.strictEqual(prod.testFund.enabled, false)
  const s2 = mkSession({ unlocked: 1, gold: 10, runtime: prod })
  forceEnded(s2, 1)
  s2.openShop(1, 'result')
  assert.strictEqual(s2.shopTestFund(), false)
  assert.strictEqual(s2.meta.gold, 10)
  assert.strictEqual(s2.itemPrice('time'), 40)
  assert.strictEqual(session.itemPrice('time'), 12)
})

test('商店→筹备→开始：角色草稿往返保留；筹备只读背包金币、不耗时、不改库存', () => {
  const meta = makeMeta({ unlocked: 1, gold: 50, bag: ['time', 'bomb', null, null], lastIndex: 0 })
  const session = new Session({ meta })
  startAndPass(session, 0, 0, 3000) // 通关第1关 → unlocked 2
  const beforeBag = clone(session.meta.bagSlots)
  const beforeGold = session.meta.gold
  assert.strictEqual(session.openShop(1, 'result'), true)
  assert.strictEqual(session.state.overlay, 'shop')
  assert.strictEqual(session.shopContinue(), true)
  assert.strictEqual(session.state.overlay, 'prep')
  assert.strictEqual(session.state.phase, PHASES.PREPARE)
  assert.strictEqual(session.prep.targetIndex, 1)
  // 选择角色（第 2 关起四位均可选）
  assert.strictEqual(session.prepSelectRole(2), true)
  assert.strictEqual(session.prep.role, 2)
  // 返回商店保留草稿
  assert.strictEqual(session.cancelPrep(), true)
  assert.strictEqual(session.state.overlay, 'shop')
  assert.strictEqual(session.prep.role, 2)
  // 商店 → 返回筹备
  assert.strictEqual(session.shopCancel(), true)
  assert.strictEqual(session.state.overlay, 'prep')
  assert.strictEqual(session.prep.role, 2)
  // 筹备期间不计时、不改金币/背包
  assert.strictEqual(session.advance(5), false)
  assert.deepStrictEqual(clone(session.meta.bagSlots), beforeBag)
  assert.strictEqual(session.meta.gold, beforeGold)
  // 开始本关：锁定角色，快照真实背包
  assert.strictEqual(session.prepConfirm(), true)
  const s = session.state
  assert.strictEqual(s.index, 1)
  assert.strictEqual(s.role, 2)
  assert.strictEqual(s.overlay, null)
  assert.deepStrictEqual(s.bag, beforeBag)
  assert.strictEqual(s.phase, PHASES.READY)
  assert.strictEqual(session.prep, null)
})

test('筹备不可绕过：未结算/未解锁关卡/未解锁角色均失败，且不修改库存或进度', () => {
  // 直接开局未解锁关卡
  const session = mkSession({ unlocked: 0 })
  assert.strictEqual(session.startLevel(1, 0), null)
  assert.strictEqual(session.beginPreparation(1), false)
  assert.strictEqual(session.state, null)
  // 关卡已解锁但角色未解锁（构造解锁 1 但角色需求 2 的特殊配置）
  const meta = makeMeta({ unlocked: 1 })
  const s2 = new Session({ meta })
  const saved = ROLES[1].unlockFromLevel
  try {
    ROLES[1].unlockFromLevel = 99
    s2.startLevel(0, 0)
    fillSolution(s2)
    finishFlow(s2)
    assert.strictEqual(s2.openShop(1, 'result'), true)
    assert.strictEqual(s2.shopContinue(), true)
    assert.strictEqual(s2.prepSelectRole(1), false)
    assert.strictEqual(s2.prep.role, 0)
    assert.strictEqual(s2.prepConfirm(), true)
    assert.strictEqual(s2.state.role, 0)
  } finally {
    ROLES[1].unlockFromLevel = saved
  }
})

test('失败后仍可从结算进入商店并「补给后重试」；沿用原角色、已购道具与原库存', () => {
  const session = mkSession({ unlocked: 2, gold: 30, bag: ['time', null, null, null] })
  const s = session.startLevel(1, 0)
  // 清空所有管道制造失败（不影响已解锁进度）
  s.pipes = {}
  finishFailure(session, 3000)
  assert.strictEqual(s.result.passed, false)
  assert.strictEqual(session.meta.unlockedLevelIndex, 2)
  // 进入商店补给
  assert.strictEqual(session.openShop(1, 'result'), true)
  assert.strictEqual(session.shopCtx.target, 1)
  // 买炸药（30 金币 → 12），背包有空位
  assert.strictEqual(session.shopBuy('bomb'), true)
  assert.strictEqual(session.meta.gold, 12)
  // 补给后重试：沿用原角色、已购道具、原库存
  assert.strictEqual(session.shopContinue(), true)
  assert.strictEqual(session.state.index, 1)
  assert.strictEqual(session.state.role, 0)
  assert.deepStrictEqual(bagOf(session), ['time', 'bomb', null, null])
  assert.strictEqual(session.state.ended, false)
  assert.strictEqual(session.meta.gold, 12)
})

test('结算「下一关」：商店 → 下一关筹备；末关通过 → 商店 → 选择关卡', () => {
  const session = mkSession({ unlocked: 0, claimedGifts: ['time'], bag: [null, null, null, null] })
  startAndPass(session, 0, 0, 3000)
  assert.strictEqual(session.openShop(1, 'result'), true)
  assert.strictEqual(session.shopContinue(), true)
  assert.strictEqual(session.state.overlay, 'prep')
  assert.strictEqual(session.prep.targetIndex, 1)
  session.prepConfirm()
  fillSolution(session)
  finishFlow(session, 3000)
  assert.strictEqual(session.state.index, 1)
  assert.strictEqual(session.meta.unlockedLevelIndex, 2)
  // 第 2 关通过 → 商店 → 第 3 关筹备 → 通过（末关）
  assert.strictEqual(session.openShop(2, 'result'), true)
  assert.strictEqual(session.shopContinue(), true)
  session.prepConfirm()
  assert.strictEqual(session.state.index, 2)
  fillSolution(session)
  finishFlow(session, 3000)
  assert.strictEqual(session.state.result.passed, true)
  // 末关 → 商店目标 null → 选择关卡
  assert.strictEqual(session.openShop(null, 'result'), true)
  assert.strictEqual(session.shopCtx.target, null)
  assert.strictEqual(session.shopContinue(), true)
  assert.strictEqual(session.state.overlay, 'levels')
})

test('关卡选择：仅结算后可开；选中第 1 关直接重开教学；选后续关先进入商店；未解锁关不可选', () => {
  const session = mkSession({ unlocked: 0, claimedGifts: ['time'] })
  assert.strictEqual(session.openLevels(), false, '局内不可开选关')
  startAndPass(session, 0, 0, 3000) // unlocked 1
  assert.strictEqual(session.openLevels(), true)
  assert.strictEqual(session.state.overlay, 'levels')
  assert.strictEqual(session.pickLevel(2), false, '未解锁关卡不可选')
  assert.strictEqual(session.pickLevel(1), true)
  assert.strictEqual(session.state.overlay, 'shop')
  assert.strictEqual(session.shopCtx.target, 1)
  // 返回结算
  assert.strictEqual(session.shopCancel(), true)
  assert.strictEqual(session.state.overlay, 'result')
  // 选择第 1 关
  session.openLevels()
  assert.strictEqual(session.pickLevel(0), true)
  assert.strictEqual(session.state.index, 0)
  assert.strictEqual(session.state.tutorialStep, 0)
  // 在非教学关打开选关选第 1 关 → 直接开始教学
  const again = mkSession({ unlocked: 2, claimedGifts: ['time', 'bomb'] })
  startAndPass(again, 1, 0, 3000)
  assert.strictEqual(again.openLevels(), true)
  assert.strictEqual(again.pickLevel(0), true)
  assert.strictEqual(again.state.index, 0)
  assert.strictEqual(again.state.tutorialStep, 0)
  assert.strictEqual(again.state.overlay, null)
})

console.log('== 5. 存档 schema v2 与归一化 ==')

test('旧版 v1/损坏存档不载入：归一化回默认 0 金币 4 格空背包', () => {
  assert.deepStrictEqual(normalizeMeta({ schemaVersion: 1, gold: 999, maxUnlockedLevel: 3 }), defaultMeta())
  assert.deepStrictEqual(normalizeMeta(null), defaultMeta())
  assert.deepStrictEqual(normalizeMeta('bad'), defaultMeta())
})

test('normalizeMeta 纠正非法值：容量夹在 4..6、槽位非法道具变空、负数金币归零、关卡索引夹取', () => {
  const raw = {
    schemaVersion: 2, gold: -50, bagCapacity: 99,
    bagSlots: ['time', 'not_item', 'bomb', null, 'hammer', 'rotate', 'cart'],
    unlockedLevelIndex: 99,
    firstClearRewardedLevelIds: [1, 1, 999],
    claimedGiftIds: ['time', 'time', 'bad'],
    lastIndex: 99, lastRole: 99,
  }
  const m = normalizeMeta(raw)
  assert.strictEqual(m.gold, 0)
  assert.strictEqual(m.bagCapacity, 6)
  assert.strictEqual(m.bagSlots.length, 6)
  assert.deepStrictEqual(m.bagSlots, ['time', null, 'bomb', null, 'hammer', 'rotate'])
  assert.strictEqual(m.unlockedLevelIndex, LEVELS.length - 1)
  assert.deepStrictEqual(m.firstClearRewardedLevelIds, [1])
  assert.deepStrictEqual(m.claimedGiftIds, ['time'])
  assert.strictEqual(m.lastIndex, LEVELS.length - 1)
  assert.strictEqual(m.lastRole, 0)
  assert.strictEqual(m.mapRevision, 2)
})

test('存档存取：memoryStorage 往返一致（含金币/背包/检查点/测试金标记）', () => {
  const storage = memoryStorage()
  const meta = makeMeta({ unlocked: 2, gold: 123, bag: ['time', 'compass', null, null], testFunded: true })
  saveMeta(meta, storage)
  const loaded = loadMeta(storage)
  assert.strictEqual(loaded.gold, 123)
  assert.strictEqual(loaded.bagCapacity, 4)
  assert.deepStrictEqual(loaded.bagSlots, ['time', 'compass', null, null])
  assert.strictEqual(loaded.testFunded, true)
  assert.strictEqual(loaded.unlockedLevelIndex, 2)
})

test('Demo 测试存档与正式存档键隔离（v3 新键 + v2 迁移键）', () => {
  assert.strictEqual(saveKeyForMode('demo'), TEST_SAVE_KEY)
  assert.strictEqual(saveKeyForMode('production'), SAVE_KEY)
  assert.strictEqual(legacySaveKeyForMode('demo'), LEGACY_TEST_SAVE_KEY)
  assert.strictEqual(legacySaveKeyForMode('production'), LEGACY_SAVE_KEY)
  assert.notStrictEqual(TEST_SAVE_KEY, SAVE_KEY)
  assert.strictEqual(activeSaveKey(), TEST_SAVE_KEY, '默认构建为 Demo')
  assert.strictEqual(legacySaveKey(), LEGACY_TEST_SAVE_KEY)
  assert.strictEqual(SAVE_KEY, 'shuiqu_battle_save_v3')
  assert.strictEqual(TEST_SAVE_KEY, 'shuiqu_battle_save_v3_demo')
  // 正式模式只读正式 v2 迁移键，不串读 Demo 存档
  const st = memoryStorage()
  st.set(TEST_SAVE_KEY, Object.assign(defaultMeta(), { gold: 777, schemaVersion: 2 }))
  assert.strictEqual(loadMeta(st, null, 'production').gold, 0)
  const legacy = Object.assign(defaultMeta(), { gold: 88, schemaVersion: 2 })
  delete legacy.schemaVersion
  legacy.schemaVersion = 2
  st.set(LEGACY_SAVE_KEY, legacy)
  assert.strictEqual(loadMeta(st, null, 'production').gold, 88)
})

console.log('== 6. 角色技能、挑战与撤销规则保留 ==')

test('阿实改道：搬自铺件到空格，消耗技能次数且可移动较早管道；预置件不可搬', () => {
  const session = mkSession({ unlocked: 2 })
  const s = session.startLevel(1, 2) // 阿实
  session.operate('3,3')
  const id = s.pipes['3,3'].instanceId
  session.skill()
  assert.strictEqual(s.mode.id, 'real')
  session.operate('3,3') // 选中源管
  assert.strictEqual(s.moveFrom, '3,3')
  // 目标已占格无效
  session.operate('3,4') // 空格 ok actually move executes; skip
  // 上面已移动成功
  assert.strictEqual(s.pipes['3,4'].instanceId, id)
  assert.strictEqual(s.pipes['3,3'], undefined)
  assert.strictEqual(s.skillUsed, true)
  assert.strictEqual(s.skillUseCount, 1)
  // 技能已用不可再选
  session.skill()
  assert.strictEqual(s.mode, null)
  // 预置件不可搬
  const sess2 = mkSession({ unlocked: 2 })
  const st2 = sess2.startLevel(1, 2)
  const preKey = Object.keys(st2.pipes).find(k => st2.pipes[k].source === 'pre')
  sess2.skill()
  sess2.operate(preKey)
  assert.ok(st2.pipes[preKey])
  assert.ok(st2.speech.indexOf('预置水渠') >= 0)
})

test('阿市囤积：存入/取回保留实例，取回后可继续使用；放水时暂存件销毁', () => {
  const session = mkSession({ unlocked: 2 })
  const s = session.startLevel(1, 3) // 阿市
  const first = s.queue[0]
  session.skill()
  assert.strictEqual(s.stash.instanceId, first.instanceId)
  assert.notStrictEqual(s.queue[0].instanceId, first.instanceId)
  session.skill()
  assert.strictEqual(s.queue[0].instanceId, first.instanceId)
  assert.strictEqual(s.stash, null)
  assert.strictEqual(s.skillUsed, true)
  // 再次使用不可再选
  session.skill()
  assert.strictEqual(s.mode, null)
  // 暂存后放水：暂存销毁
  const sess2 = mkSession({ unlocked: 2 })
  const st2 = sess2.startLevel(1, 3)
  sess2.skill()
  assert.ok(st2.stash)
  fillSolution(sess2)
  sess2.beginFlow(1000)
  assert.ok(st2.stash, '放水进行中暂存件仍在结算前有效')
  sess2.updateFlow(1000 + st2.flowDuration + 20)
  assert.strictEqual(st2.stash, null, '放水结束时暂存件销毁')
})

test('阿十技能十字：免费放置、金色技能标识来源，不计十字道具挑战扣分', () => {
  const session = mkSession({ unlocked: 2 })
  const s = session.startLevel(1, 1)
  session.skill()
  assert.strictEqual(s.mode.id, 'ten')
  session.operate('3,3')
  assert.strictEqual(s.pipes['3,3'].mask, 15)
  assert.strictEqual(s.pipes['3,3'].source, 'skill')
  assert.strictEqual(s.skillUsed, true)
  assert.strictEqual(s.penalty, 0)
  assert.strictEqual(s.itemCross, 0, '技能十字不计道具十字')
  fillSolution(session)
  finishFlow(session)
  assert.strictEqual(s.result.challenge, true, '第2关挑战为不弃件，技能不影响')
})

test('挑战判定：不用弃件 / 不用十字道具；失败与撤销不回滚已用道具记录', () => {
  // 不用弃件
  const s1 = mkSession({ unlocked: 2 })
  let st = s1.startLevel(1, 0)
  s1.discard()
  assert.strictEqual(s1.challengePassed(), false)
  fillSolution(s1); finishFlow(s1)
  assert.strictEqual(s1.state.result.challenge, false)
  assert.strictEqual(s1.state.result.stars, 2, '100% 且用时<70% 但挑战失败 → 二星')

  // 不用十字道具（第 3 关）
  const s3 = mkSession({ unlocked: 2, bag: ['cross', null, null, null] })
  st = s3.startLevel(2, 0)
  s3.item(0)
  assert.strictEqual(st.itemCross, 1)
  fillSolution(s3); finishFlow(s3)
  assert.strictEqual(s3.state.result.challenge, false)
  // 撤销不抹掉已使用记录
  const s4 = mkSession({ unlocked: 2, bag: ['cross', null, null, null] })
  const st4 = s4.startLevel(2, 0)
  s4.item(0)
  s4.operate('3,3')
  assert.ok(st4.pipes['3,3'], '十字应成功放置')
  s4.operate('3,3') // 二次点击撤回
  assert.strictEqual(st4.pipes['3,3'], undefined)
  assert.strictEqual(st4.itemCross, 1)
  assert.strictEqual(s4.challengePassed(), false)
})

test('提示与非法操作不改变状态：地形不可铺、无材料、已结束/放水/弹窗期间操作无效', () => {
  const session = mkSession({ unlocked: 2 })
  const s = session.startLevel(1, 0)
  session.operate('0,5') // 村口菜园的非农田 void
  assert.ok(s.speech.indexOf('非农田') >= 0)
  assert.strictEqual(s.started, false, '无效点击不开始计时')
  assert.strictEqual(s.phase, PHASES.READY)
  // 进入帮助弹窗后操作无效
  assert.strictEqual(session.openHelp(), true)
  session.operate('3,3')
  assert.strictEqual(s.pipes['3,3'], undefined)
  s.overlay = null
  // 正常开始
  session.operate('3,3')
  assert.strictEqual(s.phase, PHASES.BUILDING)
  // 弹窗期间 advance 暂停
  const rem = s.remaining
  const el = s.elapsed
  session.openHelp()
  assert.strictEqual(session.advance(10), false)
  assert.strictEqual(s.remaining, rem)
  assert.strictEqual(s.elapsed, el)
  // 关闭帮助后放水；放水后操作无效
  session.dismissOverlay()
  session.beginFlow(1000)
  assert.strictEqual(s.phase, PHASES.FLOWING)
  assert.strictEqual(session.advance(5), false)
  // 倒计时归零由 advance 返回 true 触发
})

console.log('== 7. 评分、水流与倒计时 ==')

test('评分：100% 零用时无扣分得 920；三星需 ≥90%、用时 ≤70% 基准且挑战达成', () => {
  const full = computeScore({ rate: 1, elapsed: 0, base: 100, penalty: 0, challengePassed: true })
  assert.strictEqual(full.passed, true)
  assert.strictEqual(full.stars, 3)
  assert.strictEqual(full.points, 920)
  const slow = computeScore({ rate: 0.95, elapsed: 80, base: 100, penalty: 0, challengePassed: true })
  assert.strictEqual(slow.stars, 2)
  const challengeFail = computeScore({ rate: 1, elapsed: 10, base: 100, penalty: 0, challengePassed: false })
  assert.strictEqual(challengeFail.stars, 2)
  const fail = computeScore({ rate: 0.59, elapsed: 10, base: 100, penalty: 0, challengePassed: true })
  assert.strictEqual(fail.passed, false)
  assert.strictEqual(fail.stars, 0)
  const bomb = computeScore({ rate: 1, elapsed: 0, base: 100, penalty: 80, challengePassed: true })
  assert.strictEqual(bomb.points, 840)
})

test('水流：清石后分母按当前可灌溉田格重算；无水源入口时 0%', () => {
  const lv = buildLevel(2) // 屋后良田：L 形田地 + 石块(4,2)
  const terrain = { ...lv.terrain }
  const sol = solution(LEVELS[2], terrain)
  const pipes = {}
  for (const k of sol.order) pipes[k] = { mask: sol.nodes.get(k), source: 'hand' }
  const a = simulateWater({ level: lv, pipes, terrain })
  assert.strictEqual(a.total, 26)
  assert.strictEqual(a.rate, 1)
  delete terrain['4,2'] // 清石，但该格无管件
  const b = simulateWater({ level: lv, pipes, terrain })
  assert.strictEqual(b.total, 27)
  assert.strictEqual(b.rate, 26 / 27)
  const c = simulateWater({ level: lv, pipes: {}, terrain: lv.terrain })
  assert.strictEqual(c.rate, 0)
})

test('倒计时：首次有效操作才启动；归零 advance 返回 true 并触发自动放水', () => {
  const session = mkSession({ unlocked: 2 })
  const s = session.startLevel(1, 0)
  assert.strictEqual(session.advance(5), false)
  assert.strictEqual(s.remaining, s.base)
  session.operate('3,3')
  assert.strictEqual(s.started, true)
  assert.strictEqual(session.advance(1.5), false)
  assert.ok(Math.abs(s.elapsed - 1.5) < 1e-9)
  assert.strictEqual(session.advance(999), true)
  assert.strictEqual(s.remaining, 0)
  // 调用方按约定触发放水
  session.beginFlow(1000)
  assert.strictEqual(s.flowing, true)
  assert.strictEqual(s.phase, PHASES.FLOWING)
})

test('自动放水：水流动画完成后锁定、结算并弹出结果', () => {
  const session = mkSession({ unlocked: 2 })
  const s = session.startLevel(1, 0)
  fillSolution(session)
  session.beginFlow(1000)
  assert.strictEqual(s.ended, false)
  assert.strictEqual(session.updateFlow(1000 + Math.floor(s.flowDuration / 2)), false)
  assert.strictEqual(s.ended, false)
  assert(s.wet.size > 0)
  const done = session.updateFlow(1000 + s.flowDuration + 10)
  assert.strictEqual(done, true)
  assert.strictEqual(s.ended, true)
  assert.strictEqual(s.flowing, false)
  assert.strictEqual(s.overlay, 'result')
  assert(s.wet.size > 0)
})

test('固定地图：标准解队列前缀固定、随机尾部补充；不同随机源尾部不同且仍可 100% 通关', () => {
  let seed = 1
  const rngA = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 }
  let seed2 = 999
  const rngB = () => { seed2 = (seed2 * 1664525 + 1013904223) >>> 0; return seed2 / 4294967296 }
  const sa = mkSession({ unlocked: 2, random: rngA })
  const sb = mkSession({ unlocked: 2, random: rngB })
  const a = sa.startLevel(1, 0)
  const b = sb.startLevel(1, 0)
  const def = LEVELS[1]
  const sol = solution(def, a.terrain)
  const need = []
  for (const k of sol.order.slice(def.pre)) need.push(sol.nodes.get(k))
  const prefixA = a.queue.slice(0, need.length).map(p => p.mask)
  const prefixB = b.queue.slice(0, need.length).map(p => p.mask)
  assert.deepStrictEqual(prefixA, need, '标准解前缀按固定顺序发放')
  assert.deepStrictEqual(prefixB, need, '不同随机源的标准解前缀一致')
  const tailA = a.queue.slice(need.length, need.length + 24).map(p => p.mask).join(',')
  const tailB = b.queue.slice(need.length, need.length + 24).map(p => p.mask).join(',')
  assert.notStrictEqual(tailA, tailB, '随机尾部应由随机源生成不同顺序')
  assert(a.queue.length >= 100)
  // 固定标准解仍可 100% 三星通关
  fillSolution(sa); finishFlow(sa)
  assert.strictEqual(sa.state.result.passed, true)
  assert.strictEqual(sa.state.result.rate, 1)
  const a2 = sa.retry()
  assert(a2 && a2.queue.length >= 100)
  assert.deepStrictEqual(a2.queue.slice(0, need.length).map(p => p.mask), need)
  const tailA2 = a2.queue.slice(need.length, need.length + 24).map(p => p.mask).join(',')
  assert.notStrictEqual(tailA2, tailA, '重试的随机尾部重新生成')
})

console.log('== 8. Demo17 新规则：村庄 / 广告 / 复活 / 补给 / 保护 / 榜单 / 音效 / 配置隔离 ==')

test('运行时配置：Demo 与正式模式隔离（价格/模拟广告/模拟榜单/测试金/存档键）', () => {
  const demo = createRuntimeConfig('demo')
  const prod = createRuntimeConfig('production')
  assert.strictEqual(demo.isDemo, true)
  assert.strictEqual(demo.features.mockAds, true)
  assert.strictEqual(demo.features.mockRank, true)
  assert.strictEqual(demo.features.testFund, true)
  assert.strictEqual(demo.prices.time, 12)
  assert.strictEqual(demo.ads.mode, 'MOCK')
  assert.strictEqual(prod.isDemo, false)
  assert.strictEqual(prod.features.mockAds, false)
  assert.strictEqual(prod.features.mockRank, false)
  assert.strictEqual(prod.features.testFund, false)
  assert.deepStrictEqual(prod.prices, ITEM_PRICES.production)
  assert.strictEqual(prod.prices.time, 40)
  assert.strictEqual(prod.prices.bomb, 60)
  assert.strictEqual(prod.prices.cross, 90)
  assert.strictEqual(prod.prices.hammer, 120)
  assert.strictEqual(prod.prices.compass, 130)
  assert.strictEqual(prod.prices.rotate, 150)
  assert.strictEqual(prod.prices.cart, 200)
  assert.strictEqual(prod.ads.mode, 'REAL_UNIMPLEMENTED')
  assert.strictEqual(prod.testFund.amount, 0)
  assert.deepStrictEqual(prod.sourceSaveKeys, { current: SAVE_KEY, legacy: LEGACY_SAVE_KEY })
  assert.deepStrictEqual(demo.sourceSaveKeys, { current: TEST_SAVE_KEY, legacy: LEGACY_TEST_SAVE_KEY })
  assert.strictEqual(RUNTIME.buildMode, 'demo')
  assert.strictEqual(ADS_CONFIG.dailyFullScreenExposureLimit, 12)
  assert.strictEqual(ADS_CONFIG.revivesPerAttempt, 2)
  assert.strictEqual(ADS_CONFIG.revivesDaily, 4)
  assert.strictEqual(ADS_CONFIG.reviveMaxStars, 2)
  assert.deepStrictEqual(ADS_CONFIG.reviveAddedSeconds, { ratio: 0.5, min: 10 })
  assert.strictEqual(PROTECTION_CONFIG.consecutiveFinalFailedAttempts, 3)
  // 正式 runtime 下广告能力整体关闭
  const sess = mkSession({ unlocked: 2, runtime: prod })
  forceEnded(sess, 1)
  assert.strictEqual(sess.adsAvailable(), false)
  assert.strictEqual(sess.freeEligible('time'), false)
  assert.strictEqual(sess.reviveEligible(), false)
  assert.strictEqual(sess.supplyEligible(), false)
  assert.strictEqual(sess.runtime.rank.mockOpponents, false)
})

test('存档 v3：v2 迁移、未知版本丢弃、每日数据与新字段归一化、旧 v2 键回退读取', () => {
  const v2 = {
    schemaVersion: 2, gold: 30, bagCapacity: 4, bagSlots: ['time', null, null, null],
    unlockedLevelIndex: 1, firstClearRewardedLevelIds: [1], claimedGiftIds: ['time'],
    bestResults: { 1: { stars: 2, score: 500 } },
  }
  const m = normalizeMeta(v2)
  assert.strictEqual(m.schemaVersion, 3)
  assert.strictEqual(m.introSeen, true, '已解锁第 2 关的旧档视为已看过开场')
  assert.strictEqual(m.soundEnabled, true)
  assert.deepStrictEqual(m.daily, defaultDaily())
  assert.strictEqual(m.bestResults['1'].standard, null)
  assert.deepStrictEqual(normalizeMeta({ schemaVersion: 1, gold: 1 }), defaultMeta())
  assert.deepStrictEqual(normalizeMeta({ schemaVersion: 4, gold: 1 }), defaultMeta())

  const bad = normalizeMeta({
    schemaVersion: 3, gold: 5, bagCapacity: 4, bagSlots: [null, null, null, null],
    daily: { adDay: -1, exposures: -3, revive: 'x', supply: 2.9, freeTime: 1, freeCross: 0 },
    lastFullscreen: -5, gamesSinceInterstitial: -2, failStreak: -1,
    soundEnabled: false, reduceMotion: true, introSeen: 0,
    bestResults: { 1: { stars: 9, score: -2, standard: { score: 100, time: 3.2, stars: 9, revives: -1 } } },
  })
  assert.strictEqual(bad.daily.adDay, 0)
  assert.strictEqual(bad.daily.exposures, 0)
  assert.strictEqual(bad.daily.revive, 0)
  assert.strictEqual(bad.daily.supply, 2)
  assert.strictEqual(bad.lastFullscreen, 0)
  assert.strictEqual(bad.gamesSinceInterstitial, 0)
  assert.strictEqual(bad.failStreak, 0)
  assert.strictEqual(bad.soundEnabled, false)
  assert.strictEqual(bad.reduceMotion, true)
  assert.strictEqual(bad.introSeen, false)
  assert.strictEqual(bad.bestResults['1'].stars, 3)
  assert.strictEqual(bad.bestResults['1'].score, 0)
  assert.deepStrictEqual(bad.bestResults['1'].standard, { score: 100, time: 4, stars: 3, revives: 0 })

  const storage = memoryStorage()
  const legacy = Object.assign(defaultMeta(), { schemaVersion: 2, gold: 66 })
  storage.set(LEGACY_TEST_SAVE_KEY, legacy)
  assert.strictEqual(loadMeta(storage).gold, 66, '无 v3 时回退同模式 v2')
  const newMeta = makeMeta({ unlocked: 2, gold: 99 })
  newMeta.daily = { adDay: 20261220, exposures: 3, revive: 1, supply: 1, freeTime: 1, freeCross: 0 }
  newMeta.failStreak = 2
  newMeta.introSeen = true
  newMeta.bestResults = { 1: { stars: 3, score: 920, standard: { score: 920, time: 5, stars: 3, revives: 0 } } }
  saveMeta(newMeta, storage)
  const loaded = loadMeta(storage)
  assert.deepStrictEqual(loaded.daily, newMeta.daily)
  assert.strictEqual(loaded.failStreak, 2)
  assert.deepStrictEqual(loaded.bestResults['1'].standard, { score: 920, time: 5, stars: 3, revives: 0 })
})

test('村庄首页：初始进入村庄、未教学锁定功能、开场剧情、建筑入口与返回', () => {
  const session = new Session({ meta: defaultMeta() })
  session.restoreProgress()
  assert.strictEqual(session.homeActive, true)
  assert.strictEqual(session.state.overlay, null)
  const sum = session.homeSummary()
  assert.strictEqual(sum.taught, false)
  assert.strictEqual(sum.cleared, 0)
  assert.strictEqual(sum.next, 0)
  assert.strictEqual(sum.startLabel, '开始游戏')
  assert.strictEqual(session.homeTapShop(), false)
  assert.ok(session.homeMessage.indexOf('教学') >= 0)
  assert.strictEqual(session.homeTapBag(), false)
  assert.strictEqual(session.homeTapRank(), false)
  assert.strictEqual(session.homeTapWell(), false)
  assert.strictEqual(session.openShop(null, 'home'), false)
  assert.strictEqual(session.beginPreparation(1), false)
  // 点击农田/开始 → 首次剧情
  assert.strictEqual(session.homeTapLevels(), true)
  assert.strictEqual(session.state.overlay, 'intro')
  assert.strictEqual(session.dismissOverlay(), false, '开场剧情不可点背景跳过')
  assert.strictEqual(session.state.overlay, 'intro')
  assert.strictEqual(HOME_STORY.lines.length, 3)
  assert.strictEqual(session.introConfirm(), true)
  assert.strictEqual(session.meta.introSeen, true)
  assert.strictEqual(session.homeActive, false)
  assert.strictEqual(session.state.index, 0)
  // 通过教学后回到村庄可进入各建筑
  fillSolution(session); finishFlow(session, 9000)
  assert.strictEqual(session.state.result.passed, true)
  assert.strictEqual(session.enterHome('result'), true)
  assert.strictEqual(session.homeActive, true)
  assert.strictEqual(session.state.overlay, null)
  assert.strictEqual(session.homeSummary().taught, true)
  assert.strictEqual(session.homeSummary().cleared, 1)
  assert.strictEqual(session.homeTapShop(), true)
  assert.strictEqual(session.state.overlay, 'shop')
  assert.strictEqual(session.shopCtx.from, 'home')
  assert.strictEqual(session.shopCtx.target, 1)
  assert.strictEqual(session.shopCancel(), true)
  assert.strictEqual(session.homeActive, true)
  assert.strictEqual(session.state.overlay, null)
  assert.strictEqual(session.homeTapBag(), true)
  assert.strictEqual(session.state.overlay, 'bag')
  assert.strictEqual(session.bagHome(), true)
  assert.strictEqual(session.homeTapWell(), true)
  assert.strictEqual(session.state.overlay, 'homeSupply')
  assert.strictEqual(session.homeSupplyHome(), true)
  assert.strictEqual(session.homeTapRank(), true)
  assert.strictEqual(session.state.overlay, 'rank')
  assert.strictEqual(session.rankBack(), true)
  assert.strictEqual(session.homeActive, true)
  assert.strictEqual(session.homeTapLevels(), true)
  assert.strictEqual(session.state.overlay, 'levels')
  assert.strictEqual(session.levelsDone(), true)
  assert.strictEqual(session.state.overlay, null)
  assert.strictEqual(session.homeActive, true)
  assert.strictEqual(session.homeTapLastResult(), true)
  assert.strictEqual(session.state.overlay, 'result')
  session.dismissOverlay()
  assert.strictEqual(session.state.overlay, null)
  assert.strictEqual(session.homeActive, true)
})

test('开场剧情只看一次；设置：音效/减少动效开关、帮助返回设置、回村庄', () => {
  const meta = makeMeta({ unlocked: 1, introSeen: true })
  const session = mkSession({ meta })
  session.restoreProgress()
  assert.strictEqual(session.homeActive, true)
  assert.strictEqual(session.meta.introSeen, true)
  assert.strictEqual(session.homeContinue(), true)
  assert.strictEqual(session.state.overlay, null, '已看过剧情则直接进入教学')
  assert.strictEqual(session.state.index, 0)

  const s2 = mkSession({ unlocked: 2, introSeen: true })
  s2.restoreProgress()
  assert.strictEqual(s2.homeTapSettings(), true)
  assert.strictEqual(s2.state.overlay, 'settings')
  s2.drainEvents()
  assert.strictEqual(s2.settingsToggleSound(), false)
  assert.strictEqual(s2.meta.soundEnabled, false)
  assert.strictEqual(s2.drainEvents().length, 0, '关闭音效不播放提示音')
  assert.strictEqual(s2.settingsToggleSound(), true)
  assert.strictEqual(s2.drainEvents().filter(e => e.type === 'select').length, 1)
  assert.strictEqual(s2.settingsToggleMotion(), true)
  assert.strictEqual(s2.meta.reduceMotion, true)
  assert.strictEqual(s2.settingsOpenHelp(), true)
  assert.strictEqual(s2.state.overlay, 'help')
  assert.strictEqual(s2.closeHelp(), true)
  assert.strictEqual(s2.state.overlay, 'settings', '帮助返回设置')
  assert.strictEqual(s2.closeHelp(), true)
  assert.strictEqual(s2.state.overlay, null)
  assert.strictEqual(s2.homeTapSettings(), true)
  assert.strictEqual(s2.settingsHome(), true)
  assert.strictEqual(s2.homeActive, true)
  assert.strictEqual(s2.state.overlay, null)
})

test('每日重置按中国时区（UTC+8）跨天清零；未跨天不重置', () => {
  assert.strictEqual(chinaDay(Date.parse('2026-12-20T15:59:59Z')), 20261220)
  assert.strictEqual(chinaDay(Date.parse('2026-12-20T16:00:00Z')), 20261221)
  let now = Date.parse('2026-12-20T03:00:00Z')
  const meta = makeMeta({ unlocked: 2, introSeen: true })
  meta.daily = { adDay: 20261220, exposures: 12, revive: 4, supply: 2, freeTime: 1, freeCross: 1 }
  const session = mkSession({ meta, now: () => now })
  session.restoreProgress()
  assert.strictEqual(session.adsAvailable(), false)
  assert.strictEqual(session.freeDailyCount(), 0)
  now = Date.parse('2026-12-20T16:00:30Z')
  assert.strictEqual(session.ensureDaily().adDay, 20261221)
  assert.strictEqual(session.meta.daily.exposures, 0)
  assert.strictEqual(session.meta.daily.revive, 0)
  assert.strictEqual(session.meta.daily.supply, 0)
  assert.strictEqual(session.meta.daily.freeTime, 0)
  assert.strictEqual(session.meta.daily.freeCross, 0)
  assert.strictEqual(session.adsAvailable(), true)
  assert.strictEqual(session.freeDailyCount(), 2)
})

test('每日免费补给：仅大厅/有广告/已解锁；error 不计次，cancel 计曝光不发奖，complete 入包且每日限 1 次', () => {
  const session = mkSession({ unlocked: 2, bag: [null, null, null, null] })
  forceEnded(session, 1)
  assert.strictEqual(session.openShop(1, 'result'), true)
  assert.strictEqual(session.freeEligible('time'), true)
  assert.strictEqual(session.freeEligible('cross'), true)
  assert.strictEqual(session.freeEligible('bomb'), false, '仅沙漏与十字渠有每日免费')
  assert.strictEqual(session.openRewardReplace('free', 'time', 'shop'), true)
  assert.strictEqual(session.state.overlay, 'ad')
  assert.strictEqual(session.adCtx.kind, 'free')
  assert.deepStrictEqual(session.meta.bagSlots, [null, null, null, null], '广告完成前不得发奖')
  // 加载失败：不计曝光不发奖
  assert.strictEqual(session.mockAdFinish('error'), false)
  assert.strictEqual(session.meta.daily.exposures, 0)
  assert.strictEqual(session.meta.daily.freeTime, 0)
  assert.strictEqual(session.state.overlay, 'shop')
  assert.ok(session.shopNotice.indexOf('广告加载失败') >= 0)
  // 中途关闭：计曝光、记录时间戳，不发奖
  session.openRewardReplace('free', 'time', 'shop')
  assert.strictEqual(session.mockAdFinish('cancel'), false)
  assert.strictEqual(session.meta.daily.exposures, 1)
  assert.ok(session.meta.lastFullscreen > 0)
  assert.strictEqual(session.meta.daily.freeTime, 0)
  assert.strictEqual(session.state.overlay, 'shop')
  assert.strictEqual(session.freeEligible('time'), true)
  // 完成：发奖入包并记录每日已领
  session.openRewardReplace('free', 'time', 'shop')
  assert.strictEqual(session.mockAdFinish('complete'), true)
  assert.strictEqual(session.meta.daily.exposures, 2)
  assert.strictEqual(session.meta.daily.freeTime, 1)
  assert.deepStrictEqual(session.meta.bagSlots, ['time', null, null, null])
  assert.strictEqual(session.freeEligible('time'), false)
  assert.strictEqual(session.openRewardReplace('free', 'time', 'shop'), false)
  assert.strictEqual(session.state.overlay, 'shop')
  // 十字渠同理
  assert.strictEqual(session.openRewardReplace('free', 'cross', 'shop'), true)
  assert.strictEqual(session.mockAdFinish('complete'), true)
  assert.strictEqual(session.meta.daily.freeCross, 1)
  assert.strictEqual(session.freeDailyCount(), 0)
  // 局内不可领取
  const inGame = mkSession({ unlocked: 2 })
  inGame.startLevel(1, 0)
  assert.strictEqual(inGame.freeEligible('time'), false)
  // 广告总曝光上限
  session.meta.daily.exposures = ADS_CONFIG.dailyFullScreenExposureLimit
  assert.strictEqual(session.adsAvailable(), false)
  assert.strictEqual(session.freeEligible('cross'), false)
})

test('奖励替换计划：快照校验、精确替换槽位、满仓原子发放、旧道具不返还金币', () => {
  const session = mkSession({ unlocked: 2, claimedGifts: ['time'], bag: ['time', 'hammer', 'rotate', 'cart'] })
  forceEnded(session, 1)
  assert.strictEqual(session.replacementNeed(1), 1)
  assert.strictEqual(session.validReplacementSlots(1, [0]), true)
  assert.strictEqual(session.validReplacementSlots(1, [0, 1]), false)
  assert.strictEqual(session.validReplacementSlots(1, [9]), false)
  assert.strictEqual(session.validReplacementSlots(1, [4]), false)
  const plan = session.createRewardPlan('bomb', 1, [1])
  assert.ok(plan)
  assert.ok(session.rewardPlanNotice(plan).indexOf('旧道具不返还金币') >= 0)
  // 背包变化后旧计划失效
  const stale = session.createRewardPlan('bomb', 1, [1])
  session.meta.bagSlots[0] = null
  assert.strictEqual(session.rewardPlanValid(stale), false)
  assert.strictEqual(session.grantPlannedReward(stale), false)
  session.meta.bagSlots[0] = 'time'
  // 赠礼满仓：打开替换面板 → 必须选 1 槽 → 确认入包
  assert.strictEqual(session.openRewardReplace('gift', 'bomb', 'shop'), true)
  assert.strictEqual(session.state.overlay, 'reward-replace')
  assert.strictEqual(session.rewardReplace.slots.length, 0)
  assert.strictEqual(session.rewardReplaceConfirm(), false)
  assert.ok(session.rewardMessage.indexOf('请选择 1 件') >= 0)
  assert.strictEqual(session.rewardReplaceToggleSlot(-1), false)
  assert.strictEqual(session.rewardReplaceToggleSlot(1), true)
  assert.deepStrictEqual(session.rewardReplace.slots, [1])
  assert.strictEqual(session.rewardReplaceToggleSlot(2), true)
  assert.deepStrictEqual(session.rewardReplace.slots, [2], '只能保留 1 个替换槽')
  assert.strictEqual(session.rewardReplaceToggleSlot(2), true)
  assert.deepStrictEqual(session.rewardReplace.slots, [])
  assert.strictEqual(session.rewardReplaceToggleSlot(1), true)
  assert.strictEqual(session.rewardReplaceConfirm(), true)
  assert.strictEqual(session.state.overlay, 'shop')
  assert.deepStrictEqual(session.meta.bagSlots, ['time', 'bomb', 'rotate', 'cart'])
  assert.strictEqual(session.meta.claimedGiftIds.includes('bomb'), true)
  assert.strictEqual(session.meta.gold, 0, '旧道具不返还金币')
  assert.strictEqual(session.pendingGifts().length, 0)
  // 取消替换不改库存
  const s2 = mkSession({ unlocked: 2, claimedGifts: ['time'], bag: ['time', 'hammer', 'rotate', 'cart'] })
  forceEnded(s2, 1)
  s2.openRewardReplace('gift', 'bomb', 'shop')
  s2.rewardReplaceToggleSlot(0)
  assert.strictEqual(s2.rewardReplaceCancel(), true)
  assert.strictEqual(s2.state.overlay, 'shop')
  assert.deepStrictEqual(s2.meta.bagSlots, ['time', 'hammer', 'rotate', 'cart'])
  assert.strictEqual(s2.meta.claimedGiftIds.includes('bomb'), false)
  // 有空位直接领取（先还原一个待领赠礼，避免 startLevel 自动发放干扰）
  const s3 = mkSession({ unlocked: 2, claimedGifts: ['time'], bag: [null, null, null, null] })
  forceEnded(s3, 1)
  s3.meta.claimedGiftIds = ['time']
  s3.meta.bagSlots = [null, null, null, null]
  s3.state.bag = [null, null, null, null]
  assert.deepStrictEqual(s3.pendingGifts(), ['bomb'])
  assert.strictEqual(s3.openRewardReplace('gift', 'bomb', 'shop'), true)
  assert.strictEqual(s3.state.overlay, 'shop')
  assert.deepStrictEqual(s3.meta.bagSlots, ['bomb', null, null, null])
  assert.ok(s3.shopNotice.indexOf('赠礼') >= 0)
})

test('每日免费补给满仓替换：选择槽位 → 广告取消保留选择 → 失败保留 → 完成后替换入包', () => {
  const session = mkSession({ unlocked: 2, bag: ['time', 'hammer', 'rotate', 'cart'] })
  forceEnded(session, 1)
  session.openShop(1, 'result')
  assert.strictEqual(session.openRewardReplace('free', 'time', 'shop'), true)
  assert.strictEqual(session.state.overlay, 'reward-replace')
  assert.strictEqual(session.rewardReplace.kind, 'free')
  session.rewardReplaceToggleSlot(2)
  assert.strictEqual(session.rewardReplaceConfirm(), true)
  assert.strictEqual(session.state.overlay, 'ad')
  assert.strictEqual(session.adCtx.kind, 'free')
  // 中途关闭：回到替换面板并保留选择
  assert.strictEqual(session.mockAdFinish('cancel'), false)
  assert.strictEqual(session.state.overlay, 'reward-replace')
  assert.deepStrictEqual(session.rewardReplace.slots, [2])
  assert.ok(session.rewardMessage.indexOf('未发放奖励') >= 0)
  assert.strictEqual(session.meta.daily.exposures, 1)
  // 加载失败：不计次，回到替换面板
  assert.strictEqual(session.rewardReplaceConfirm(), true)
  assert.strictEqual(session.mockAdFinish('error'), false)
  assert.strictEqual(session.state.overlay, 'reward-replace')
  assert.strictEqual(session.meta.daily.exposures, 1)
  assert.ok(session.rewardMessage.indexOf('广告加载失败') >= 0)
  // 完成：替换入包
  assert.strictEqual(session.rewardReplaceConfirm(), true)
  assert.strictEqual(session.mockAdFinish('complete'), true)
  assert.strictEqual(session.state.overlay, 'shop')
  assert.deepStrictEqual(session.meta.bagSlots, ['time', 'hammer', 'time', 'cart'])
  assert.strictEqual(session.meta.daily.freeTime, 1)
  assert.strictEqual(session.meta.daily.exposures, 2)
  assert.strictEqual(session.rewardReplace, null)
  assert.strictEqual(session.meta.gold, 0)
})

test('失败复活：先判复活不提交；广告 error/cancel 不发奖；完成保留布局加时并限次；放弃才最终失败', () => {
  let now = 100000
  const session = mkSession({ unlocked: 2, bag: ['time', 'bomb', null, null], now: () => now })
  const s = session.startLevel(1, 0)
  const baseBag = clone(s.bag)
  const pipe = { '3,3': { mask: 3, pipeId: 'P01', source: 'hand', instanceId: 'rev-1' } }
  s.pipes = pipe
  s.remaining = 20
  s.elapsed = 5
  session.beginFlow(now)
  session.updateFlow(now + s.flowDuration + 20)
  assert.strictEqual(s.result.passed, false)
  assert.strictEqual(s.awaitingRevive, true)
  assert.strictEqual(s.overlay, 'revive')
  assert.strictEqual(s.ended, true)
  assert.strictEqual(s.result.committed, false)
  assert.strictEqual(session.meta.failStreak, 0, '等待复活不计入连续失败')
  assert.strictEqual(session.meta.bagSlots[0], 'time')
  assert.strictEqual(session.retry(), null, '等待复活期间不可绕过重试')
  assert.strictEqual(session.openLevels(), false)
  assert.strictEqual(session.beginPreparation(1), false)
  assert.strictEqual(session.dismissOverlay(), false)
  // 广告加载失败
  assert.strictEqual(session.reviveAdStart(), true)
  assert.strictEqual(session.state.overlay, 'ad')
  assert.strictEqual(session.adCtx.kind, 'revive')
  const extra = Math.max(10, Math.round(s.base * 0.5))
  assert.strictEqual(session.reviveSeconds(), extra)
  assert.strictEqual(session.mockAdFinish('error'), false)
  assert.strictEqual(session.state.overlay, 'revive')
  assert.strictEqual(session.meta.daily.exposures, 0)
  assert.strictEqual(session.meta.daily.revive, 0)
  assert.strictEqual(s.awaitingRevive, true)
  assert.ok(session.adMessage.indexOf('广告加载失败') >= 0)
  // 中途关闭
  session.reviveAdStart()
  assert.strictEqual(session.mockAdFinish('cancel'), false)
  assert.strictEqual(session.state.overlay, 'revive')
  assert.strictEqual(session.meta.daily.exposures, 1)
  assert.strictEqual(session.meta.daily.revive, 0)
  assert.strictEqual(s.revives, 0)
  // 完成复活：保留布局/队列，增加时间，回到铺渠
  session.drainEvents()
  session.reviveAdStart()
  assert.strictEqual(session.mockAdFinish('complete'), true)
  assert.strictEqual(s.overlay, null)
  assert.strictEqual(s.awaitingRevive, false)
  assert.strictEqual(s.ended, false)
  assert.strictEqual(s.revives, 1)
  assert.strictEqual(s.reviveAdded, extra)
  assert.strictEqual(s.remaining, 20 + extra)
  assert.strictEqual(s.result, null)
  assert.strictEqual(s.phase, PHASES.REPAIR, '应急救援补时后进入独立维修阶段')
  assert(s.repair && s.repair.left === 2, '获得 2 次免费替换机会')
  assert.deepStrictEqual(s.pipes, pipe, '布局保留')
  assert.deepStrictEqual(clone(s.bag), baseBag, '背包消耗未恢复')
  assert.strictEqual(session.meta.daily.revive, 1)
  assert.strictEqual(session.meta.daily.exposures, 2)
  assert.strictEqual(session.homeActive, false)
  assert.ok(session.drainEvents().some(e => e.type === 'revive'))
  // 维修阶段计时暂停、普通操作与放水被冻结
  const remRepair = s.remaining
  assert.strictEqual(session.advance(5), false)
  assert.strictEqual(s.remaining, remRepair)
  assert.strictEqual(session.beginFlow(now), undefined)
  assert.strictEqual(s.phase, PHASES.REPAIR)
  // 完成维修后回到铺渠，未使用次数失效
  assert.strictEqual(session.repairFinish(), true)
  assert.strictEqual(s.phase, PHASES.BUILDING)
  assert.strictEqual(s.repair, null)
  assert.strictEqual(s.ended, false)
  assert.ok(session.advance(1) === false && s.elapsed > 5, '完成后恢复计时')
  // 第二次复活
  s.pipes = {}
  session.beginFlow(now)
  session.updateFlow(now + s.flowDuration + 20)
  assert.strictEqual(s.awaitingRevive, true)
  session.reviveAdStart()
  assert.strictEqual(session.mockAdFinish('complete'), true)
  assert.strictEqual(s.revives, 2)
  assert.strictEqual(s.phase, PHASES.REPAIR)
  assert.strictEqual(s.repair.left, 2, '第二次复活重新获得 2 次，不累加')
  assert.strictEqual(session.meta.daily.revive, 2)
  assert.strictEqual(session.repairFinish(), true)
  // 第三次失败：不可再复活，直接最终提交
  s.pipes = {}
  session.beginFlow(now)
  session.updateFlow(now + s.flowDuration + 20)
  assert.strictEqual(s.awaitingRevive, false)
  assert.strictEqual(s.result.committed, true)
  assert.strictEqual(s.overlay, 'result')
  assert.strictEqual(s.result.revives, 2)
  assert.strictEqual(s.result.revived, true)
  assert.strictEqual(s.result.reviveAdded, extra * 2)
  assert.strictEqual(session.meta.failStreak, 1)
  assert.strictEqual(session.reviveEligible(), false)
  assert.strictEqual(session.supplyEligible(), true)
  assert.strictEqual(session.retry().index, 1, '最终提交后可重试')
  // 放弃复活路径
  const s2 = mkSession({ unlocked: 2 })
  const st = s2.startLevel(1, 0)
  st.pipes = {}
  s2.beginFlow(now)
  s2.updateFlow(now + st.flowDuration + 20)
  assert.strictEqual(st.awaitingRevive, true)
  assert.strictEqual(s2.abandonRevive(), true)
  assert.strictEqual(st.awaitingRevive, false)
  assert.strictEqual(st.result.committed, true)
  assert.strictEqual(st.overlay, 'result')
  assert.strictEqual(s2.meta.failStreak, 1)
})

test('复活后通关：金币与解锁正常，本局最高两星，单关标准榜记录 revives', () => {
  const session = mkSession({ unlocked: 2, bag: ['time', null, null, null] })
  const s = session.startLevel(1, 0)
  s.pipes = {}
  session.beginFlow(1000)
  session.updateFlow(1000 + s.flowDuration + 20)
  session.reviveAdStart()
  session.mockAdFinish('complete')
  assert.strictEqual(s.revives, 1)
  assert.strictEqual(s.phase, PHASES.REPAIR)
  assert.strictEqual(session.repairFinish(), true)
  fillSolution(session)
  session.beginFlow(2000)
  session.updateFlow(2000 + s.flowDuration + 20)
  assert.strictEqual(s.result.passed, true)
  assert.strictEqual(s.result.revived, true)
  assert.strictEqual(s.result.revives, 1)
  assert.ok(s.result.stars <= 2, '复活后最高两星')
  assert.strictEqual(s.result.firstClear, true)
  assert.ok(s.result.gold > 0)
  const rec = session.meta.bestResults[String(LEVELS[1].id)]
  assert.ok(rec.standard)
  assert.strictEqual(rec.standard.revives, 1)
  assert.ok(rec.standard.stars <= 2)
  const rows = session.rankSingleRows(LEVELS[1].id).rows
  assert.ok(rows.some(r => r.me && r.revives === 1))
})

test('失败补给：用满 2 次复活后可二选一（十字×2/炸药×2）；验证、取消、失败、满仓替换、每日限次与持久化', () => {
  const session = mkSession({
    unlocked: 2, claimedGifts: ['time', 'bomb'],
    bag: ['time', 'hammer', 'rotate', 'cart'],
  })
  const s = session.startLevel(1, 0)
  s.revives = 2
  s.reviveAdded = 27
  s.pipes = {}
  session.beginFlow(1000)
  session.updateFlow(1000 + s.flowDuration + 20)
  assert.strictEqual(s.result.committed, true)
  assert.strictEqual(s.result.passed, false)
  assert.strictEqual(s.result.revived, true)
  assert.strictEqual(session.supplyEligible(), true)
  assert.strictEqual(session.openSupply(), true)
  assert.strictEqual(s.overlay, 'supply')
  assert.strictEqual(session.supplyConfirm(), false, '未选补给不可确认')
  assert.ok(session.supplyMessage.indexOf('选择一种补给') >= 0)
  assert.strictEqual(session.supplySelect('time'), false, '只能选十字或炸药')
  assert.strictEqual(session.supplySelect('cross'), true)
  assert.strictEqual(session.supplySelect('bomb'), true)
  assert.strictEqual(session.supplySelect('cross'), true)
  assert.strictEqual(session.replacementNeed(2), 2)
  assert.strictEqual(session.supplyConfirm(), false, '满仓必须选 2 个替换槽')
  assert.strictEqual(session.supplyToggleSlot(0), true)
  assert.strictEqual(session.supplyConfirm(), false)
  assert.strictEqual(session.supplyToggleSlot(1), true)
  assert.strictEqual(session.supplyConfirm(), true)
  assert.strictEqual(s.overlay, 'ad')
  assert.strictEqual(session.adCtx.kind, 'supply')
  assert.ok(session.adCtx.reward.indexOf('十字水渠 ×2') >= 0)
  assert.ok(session.adCtx.reward.indexOf('旧道具不返还金币') >= 0)
  // 中途关闭
  assert.strictEqual(session.mockAdFinish('cancel'), false)
  assert.strictEqual(s.overlay, 'supply')
  assert.strictEqual(session.meta.daily.supply, 0)
  assert.strictEqual(s.result.supplyClaimed, false)
  assert.ok(session.supplyMessage.indexOf('未发放奖励') >= 0)
  assert.strictEqual(session.meta.daily.exposures, 1)
  assert.deepStrictEqual(clone(session.meta.bagSlots), ['time', 'hammer', 'rotate', 'cart'])
  // 加载失败
  assert.strictEqual(session.supplyConfirm(), true)
  assert.strictEqual(session.mockAdFinish('error'), false)
  assert.strictEqual(s.overlay, 'supply')
  assert.strictEqual(session.meta.daily.exposures, 1)
  assert.strictEqual(session.meta.daily.supply, 0)
  // 完成：替换槽位 0/1 为十字 ×2
  assert.strictEqual(session.supplyConfirm(), true)
  assert.strictEqual(session.mockAdFinish('complete'), true)
  assert.strictEqual(s.overlay, 'result')
  assert.strictEqual(session.meta.daily.supply, 1)
  assert.strictEqual(session.meta.daily.exposures, 2)
  assert.strictEqual(s.result.supplyClaimed, true)
  assert.deepStrictEqual(session.meta.bagSlots, ['cross', 'cross', 'rotate', 'cart'])
  assert.deepStrictEqual(s.bag, ['cross', 'cross', 'rotate', 'cart'])
  assert.strictEqual(session.meta.gold, 0)
  assert.ok(session.resultMessage.indexOf('补给') >= 0)
  // 同一结果不可重复领取；检查点记录已领取
  assert.strictEqual(session.supplyEligible(), false)
  assert.strictEqual(session.openSupply(), false)
  assert.strictEqual(session.meta.checkpoint.result.supplyClaimed, true)
  assert.strictEqual(session.dismissOverlay(), true)
  const restored = new Session({ meta: clone(session.meta) })
  assert.strictEqual(restored.restoreProgress(), true)
  assert.strictEqual(restored.state.result.supplyClaimed, true)
  assert.strictEqual(restored.supplyEligible(), false)
  // 每日上限 2 次
  const s3 = mkSession({ unlocked: 2, bag: [null, null, null, null] })
  s3.meta.daily = { adDay: chinaDay(1000), exposures: 0, revive: 0, supply: 2, freeTime: 0, freeCross: 0 }
  s3.now = () => 1000
  const st3 = s3.startLevel(1, 0)
  st3.revives = 2
  st3.pipes = {}
  s3.beginFlow(1000)
  s3.updateFlow(1000 + st3.flowDuration + 20)
  assert.strictEqual(st3.result.committed, true)
  assert.strictEqual(s3.supplyEligible(), false, '每日 2 次失败补给已用完')
})

test('连续失败保护：连续最终失败 3 次后下一关隔个移除石块、挑战自动达成、基准重算；通关清零', () => {
  const meta = makeMeta({ unlocked: 2, failStreak: 3, claimedGifts: ['time', 'bomb'] })
  const session = mkSession({ meta })
  const s = session.startLevel(2, 0)
  assert.strictEqual(s.assisted, true)
  assert.ok(s.speech.indexOf('连续失败保护') >= 0)
  const rocks = LEVELS[2].blocks.filter(b => b[2] === 'rock').map(b => b[0] + ',' + b[1])
  assert.deepStrictEqual(rocks, ['4,2'], '屋后良田含 1 块石块')
  assert.strictEqual(s.terrain['4,2'], undefined, '偶数位石块移除')
  const land = require('./src/game/water').landCount(s.level, s.terrain)
  assert.strictEqual(land, 27, '移除石块后可灌溉格 +1')
  assert.strictEqual(s.base, Math.round(30 + land * 1.5))
  session.discard()
  assert.strictEqual(session.challengePassed(), true, '保护模式挑战自动达成')
  fillSolution(session)
  session.beginFlow(3000)
  session.updateFlow(3000 + s.flowDuration + 20)
  assert.strictEqual(s.result.passed, true)
  assert.strictEqual(s.result.assisted, true)
  assert.strictEqual(s.result.challenge, true)
  assert.strictEqual(session.meta.failStreak, 0, '通关清零')
  const rec = session.meta.bestResults[String(LEVELS[2].id)]
  assert.ok(rec.stars >= 3)
  assert.strictEqual(rec.standard, null, '保护模式通关不计入单关标准榜')
  assert.strictEqual(session.rankSingleRows(LEVELS[2].id).rows.some(r => r.me), false)
  // 教学关不触发保护
  const tut = mkSession({ unlocked: 2, failStreak: 5, introSeen: true })
  const ts = tut.startTutorial()
  assert.strictEqual(ts.assisted, false)
  // 保护只影响下一次开局：通关后重新开始不再保护
  const sNext = session.retry()
  assert.strictEqual(sNext.assisted, false)
})

test('连续失败只在最终提交累加：等待复活/放弃/通关；不累计中途失败', () => {
  const session = mkSession({ unlocked: 2 })
  const s = session.startLevel(1, 0)
  s.pipes = {}
  session.beginFlow(1000)
  session.updateFlow(1000 + s.flowDuration + 20)
  assert.strictEqual(s.awaitingRevive, true)
  assert.strictEqual(session.meta.failStreak, 0)
  session.abandonRevive()
  assert.strictEqual(session.meta.failStreak, 1)
  session.retry()
  fillSolution(session)
  finishFlow(session, 2000)
  assert.strictEqual(session.state.result.passed, true)
  assert.strictEqual(session.meta.failStreak, 0)
})

test('排行榜：进度榜与单关榜排序、Demo 模拟对手/正式仅本机、筛选与积分用时换算', () => {
  const meta = makeMeta({
    unlocked: 2, claimedGifts: ['time', 'bomb'],
    rewards: [1, 2], introSeen: true,
    bestResults: {
      1: { stars: 3, score: 920, standard: { score: 920, time: 2, stars: 3, revives: 0 } },
      2: { stars: 2, score: 700, standard: null },
      3: { stars: 1, score: 400, standard: { score: 400, time: 50, stars: 1, revives: 2 } },
    },
  })
  const session = mkSession({ meta })
  session.restoreProgress()
  assert.strictEqual(session.openRank('home'), true)
  const prog = session.rankProgressRows()
  assert.strictEqual(prog.length, RANK_MOCK.length + 1)
  assert.strictEqual(prog[0].name, '青禾')
  assert.strictEqual(prog[1].name, '南山')
  assert.strictEqual(prog[2].me, true)
  assert.strictEqual(prog[2].clear, 2)
  assert.strictEqual(prog[2].stars, 6)
  assert.strictEqual(prog[2].score, 2020)
  assert.strictEqual(prog[2].rank, 3)
  assert.strictEqual(prog[3].name, '麦芽')
  // 单关榜第 2 关：模拟对手 clear>=2，积分扣 (id-1)*20、用时加 (id-1)*9，第二名带复活
  assert.strictEqual(session.setRankLevel(2), true)
  assert.strictEqual(session.rankTab, 'single')
  const l2 = session.rankSingleRows()
  assert.deepStrictEqual(l2.rows.map(r => r.name), ['青禾', '南山', '麦芽'])
  assert.deepStrictEqual(l2.rows.map(r => r.score), [890, 840, 760])
  assert.deepStrictEqual(l2.rows.map(r => r.time), [41, 48, 53])
  assert.strictEqual(l2.rows[1].revives, 1)
  assert.strictEqual(l2.best, null)
  // 第 1 关：本机标准成绩排第 1
  assert.strictEqual(session.setRankLevel(1), true)
  const l1 = session.rankSingleRows()
  assert.strictEqual(l1.rows[0].me, true)
  assert.strictEqual(l1.rows[0].score, 920)
  assert.strictEqual(l1.rows[0].time, 2)
  assert.strictEqual(l1.rows[1].name, '青禾')
  assert.strictEqual(l1.rows[1].score, 910)
  // 第 3 关：模拟对手仅 clear>=3；本机复活成绩 revives=2
  const l3 = session.rankSingleRows(3)
  assert.deepStrictEqual(l3.rows.map(r => r.name), ['青禾', '南山', '我'])
  assert.deepStrictEqual(l3.rows.map(r => r.score), [870, 820, 400])
  assert.strictEqual(l3.rows[2].revives, 2)
  // 页签切换与返回
  assert.strictEqual(session.setRankTab('progress'), true)
  assert.strictEqual(session.rankTab, 'progress')
  assert.strictEqual(session.setRankTab('bad'), false)
  assert.strictEqual(session.rankBack(), true)
  assert.strictEqual(session.homeActive, true)
  // 正式 runtime：仅本机成绩
  const prod = createRuntimeConfig('production')
  const p = mkSession({ meta: clone(meta), runtime: prod, introSeen: true })
  p.restoreProgress()
  p.openRank('home')
  const pProg = p.rankProgressRows()
  assert.strictEqual(pProg.length, 1)
  assert.strictEqual(pProg[0].me, true)
  const pSingle = p.rankSingleRows(2)
  assert.strictEqual(pSingle.rows.length, 0, '无标准成绩时单关榜为空')
  const pSingle1 = p.rankSingleRows(1)
  assert.strictEqual(pSingle1.rows.length, 1)
  assert.strictEqual(pSingle1.rows[0].me, true)
  // 教学未完成不可打开排行榜
  const fresh = mkSession({ meta: defaultMeta() })
  fresh.restoreProgress()
  assert.strictEqual(fresh.openRank('home'), false)
})

test('最佳成绩与标准榜：仅通关写标准；更高分或同分更快才刷新；保护不计入；失败/辅助不影响标准', () => {
  const session = mkSession({ unlocked: 2, bag: [null, null, null, null] })
  startAndPass(session, 1, 0, 5000)
  const key = String(LEVELS[1].id)
  const first = clone(session.meta.bestResults[key])
  assert.ok(first.standard)
  const firstScore = first.standard.score
  assert.strictEqual(session.bestOfLevel(1).stars, first.stars)
  // 重试更慢：分数更低，不覆盖标准
  session.retry()
  const s2 = session.state
  fillSolution(session)
  s2.elapsed = 60
  session.beginFlow(6000)
  session.updateFlow(6000 + s2.flowDuration + 20)
  assert.strictEqual(session.meta.bestResults[key].standard.score, firstScore, '低分不覆盖')
  // 通关同一关 elapsed=0 分数最高
  session.retry()
  fillSolution(session)
  session.beginFlow(7000)
  session.updateFlow(7000 + session.state.flowDuration + 20)
  assert.ok(session.meta.bestResults[key].standard.score >= firstScore)
  assert.ok(session.meta.bestResults[key].standard.time <= 1)
  // 失败不改变最佳与标准
  const snap = clone(session.meta.bestResults[key])
  session.retry()
  const st = session.state
  st.pipes = {}
  session.beginFlow(8000)
  session.updateFlow(8000 + st.flowDuration + 20)
  session.abandonRevive()
  assert.deepStrictEqual(session.meta.bestResults[key], snap)
})

test('音效事件链：Session 发出铺设/撤回/弃件/非法/放水/胜负/金币/倒计时/复活/补给事件', () => {
  const session = mkSession({ unlocked: 2, bag: ['time', 'bomb', null, null] })
  session.drainEvents()
  const s = session.startLevel(1, 0)
  let ev = session.drainEvents().map(e => e.type)
  assert.ok(ev.includes('start'))
  session.operate('0,5')
  assert.ok(session.drainEvents().some(e => e.type === 'invalid'))
  const placeKey = s.queue.length ? '3,3' : null
  session.operate(placeKey)
  ev = session.drainEvents().map(e => e.type)
  assert.ok(ev.includes('place'))
  session.operate(placeKey)
  assert.ok(session.drainEvents().some(e => e.type === 'undo'))
  session.discard()
  assert.ok(session.drainEvents().some(e => e.type === 'discard'))
  session.item(0)
  assert.ok(session.drainEvents().some(e => e.type === 'time'))
  // 最后 5 秒倒计时每秒一次
  s.remaining = 5.2
  s.elapsed = 0
  session._lastClockSecond = null
  session.drainEvents()
  assert.strictEqual(session.advance(0.3), false) // 4.9 秒
  let clocks = session.drainEvents().filter(e => e.type === 'clock')
  assert.strictEqual(clocks.length, 1)
  assert.strictEqual(session.advance(0.3), false) // 4.6 秒，仍在第 5 秒
  assert.strictEqual(session.drainEvents().filter(e => e.type === 'clock').length, 0, '同一秒不重复')
  assert.strictEqual(session.advance(1), false) // 3.6 秒 → 第 4 秒
  assert.strictEqual(session.drainEvents().filter(e => e.type === 'clock').length, 1)
  // 放水事件链
  fillSolution(session)
  session.beginFlow(9000)
  assert.ok(session.drainEvents().some(e => e.type === 'flowStart'))
  session.updateFlow(9000 + s.flowDuration + 20)
  ev = session.drainEvents().map(e => e.type)
  assert.ok(ev.includes('win_3') || ev.includes('win_2') || ev.includes('win_1'))
  assert.ok(ev.includes('stopWater'))
})

test('SoundManager：23 个 WAV 映射存在、开关静音、水流循环启停、消费事件', () => {
  const cues = Object.keys(AUDIO_CONFIG.cueMap)
  assert.strictEqual(cues.length, 23)
  for (const cue of cues) {
    const rel = AUDIO_CONFIG.cueMap[cue]
    assert.ok(fs.existsSync(path.join(__dirname, rel)), '音效文件缺失: ' + rel)
    assert.ok(/\.wav$/.test(rel))
  }
  assert.ok(AUDIO_CONFIG.noBgMusic, '无背景音乐')
  assert.deepStrictEqual(AUDIO_CONFIG.lastSecondBeeps, [5, 4, 3, 2, 1])
  const calls = []
  const backend = {
    play(p, o) { calls.push({ play: p, opts: o || {} }); return true },
    stop() { calls.push({ stop: true }) },
  }
  const audio = new SoundManager({ backend, enabled: true })
  for (const cue of cues) {
    if (cue === 'water_loop') continue
    assert.strictEqual(audio.play(cue), true, cue)
  }
  assert.strictEqual(calls.length, 22)
  assert.ok(calls.some(c => c.play.endsWith('flowStart.wav')))
  // 水流循环
  calls.length = 0
  assert.strictEqual(audio.play('water_loop'), true)
  assert.strictEqual(audio.waterPlaying, true)
  assert.strictEqual(calls[0].opts.loop, true)
  assert.strictEqual(audio.startWaterLoop(), true, '不重复启动')
  assert.strictEqual(calls.length, 1)
  assert.strictEqual(audio.stopWaterLoop(), true)
  assert.strictEqual(audio.waterPlaying, false)
  assert.strictEqual(calls[calls.length - 1].stop, true)
  // 无效 cue
  assert.strictEqual(audio.play('__no__'), false)
  // 静音
  calls.length = 0
  audio.startWaterLoop()
  calls.length = 0
  audio.setEnabled(false)
  assert.strictEqual(audio.waterPlaying, false, '关闭音效停止水声')
  assert.ok(calls.some(c => c.stop))
  calls.length = 0
  assert.strictEqual(audio.play('click'), false)
  assert.strictEqual(calls.length, 0)
  audio.setEnabled(true)
  // 事件消费：放水开始 → flowStart 提示音 + 循环播放素材包 water_loop.wav
  calls.length = 0
  audio.handleEvents([{ type: 'start' }, { type: 'flowStart' }])
  assert.strictEqual(audio.waterPlaying, true)
  const startCall = calls.find(c => c.play && c.play.endsWith('start.wav'))
  const flowCall = calls.find(c => c.play && c.play.endsWith('flowStart.wav'))
  const loopCall = calls.find(c => c.play && c.play.endsWith('water_loop.wav'))
  assert.ok(startCall && flowCall && loopCall)
  assert.strictEqual(loopCall.play, 'assets/audio/water_loop.wav')
  assert.strictEqual(loopCall.opts.loop, true, 'water_loop.wav 以循环方式播放')
  assert.ok(loopCall.opts.volume > 0 && loopCall.opts.volume <= 1)
  // 重复 water_loop 事件不叠加循环
  const before = calls.length
  audio.handleEvents([{ type: 'water_loop' }])
  assert.strictEqual(calls.length, before)
  // 结算：先停水流循环，再播胜利音效
  calls.length = 0
  audio.handleEvents([{ type: 'stopWater' }, { type: 'win_3' }])
  assert.strictEqual(audio.waterPlaying, false)
  assert.strictEqual(calls.filter(c => c.play).length, 1)
  assert.ok(calls.some(c => c.play && c.play.endsWith('win_3.wav')))
  assert.ok(calls.some(c => c.stop), '停止循环音频')
  // 即使漏发 stopWater，win/fail 也会兜底停止水流循环
  audio.startWaterLoop()
  assert.strictEqual(audio.waterPlaying, true)
  calls.length = 0
  audio.handleEvents([{ type: 'fail' }])
  assert.strictEqual(audio.waterPlaying, false)
  assert.ok(calls.some(c => c.stop))
  assert.ok(calls.some(c => c.play && c.play.endsWith('fail.wav')))
})

test('结算水流音效使用 water_loop.wav：Session 发出 flowStart 起播循环，结算先 stopWater 再胜负音效', () => {
  const session = mkSession({ unlocked: 2, bag: ['time', null, null, null] })
  const s = session.startLevel(1, 0)
  fillSolution(session)
  session.drainEvents()
  session.beginFlow(5000)
  let evs = session.drainEvents()
  assert.strictEqual(evs[0].type, 'flowStart')
  assert.ok(evs[0].duration > 0)
  const calls = []
  const audio = new SoundManager({
    backend: {
      play(p, o) { calls.push({ play: p, opts: o || {} }); return true },
      stop() { calls.push({ stop: true }) },
    },
  })
  audio.handleEvents(evs)
  assert.strictEqual(audio.waterPlaying, true)
  assert.ok(calls.some(c => c.play === 'assets/audio/water_loop.wav' && c.opts.loop === true))
  calls.length = 0
  session.updateFlow(5000 + s.flowDuration + 20)
  evs = session.drainEvents().map(e => e.type)
  assert.ok(evs.indexOf('stopWater') >= 0)
  assert.ok(evs.indexOf('stopWater') < evs.findIndex(t => /^win_|^fail$/.test(t)), '先停水声再播胜负结算音效')
  audio.handleEvents(evs.map(t => ({ type: t })))
  assert.strictEqual(audio.waterPlaying, false)
  assert.strictEqual(calls.filter(c => c.stop).length >= 1, true)
  const plays = calls.filter(c => c.play)
  assert.ok(plays.length >= 1)
  assert.ok(/win_[123]\.wav$/.test(plays[0].play), '停止水声后的首个播放为胜利结算音效')
})

test('插屏配置（仅配置，>5 关/冷却/间隔/保护屏蔽）：当前三关不触发；模拟条件满足时进入模拟广告', () => {
  const cfg = ADS_CONFIG.interstitial
  assert.deepStrictEqual(cfg, {
    startAfterLevel: 5,
    cooldownMs: 60000,
    minFinalResultsSinceLast: 3,
    suppressedInProtection: true,
  })
  // 当前 3 关 resultNext 直接进入商店
  const session = mkSession({ unlocked: 1, now: () => 1000000 })
  const s = session.startLevel(0, 0)
  fillSolution(session); finishFlow(session, 1000)
  assert.strictEqual(s.result.passed, true)
  assert.strictEqual(session.resultNext(), true)
  assert.strictEqual(s.overlay, 'shop')
  // 自定义配置满足条件：进入模拟插屏并计数
  const rt = createRuntimeConfig('demo')
  rt.ads = { ...rt.ads, interstitial: { startAfterLevel: 0, cooldownMs: 1000, minFinalResultsSinceLast: 2, suppressedInProtection: true } }
  let now = 1000000
  const meta = makeMeta({ unlocked: 2, claimedGifts: ['time', 'bomb'], introSeen: true })
  meta.gamesSinceInterstitial = 2
  meta.lastInterstitial = 0
  const s2 = mkSession({ unlocked: 2, runtime: rt, now: () => now, meta })
  const st = s2.startLevel(1, 0)
  fillSolution(s2); finishFlow(s2, 1000)
  assert.strictEqual(s2.meta.gamesSinceInterstitial, 3)
  // 结算后点击下一关：先展示模拟插屏
  // 让第 2 关结果为通过且下一关存在
  assert.strictEqual(s2.resultNext(), true)
  assert.strictEqual(st.overlay, 'ad')
  assert.strictEqual(s2.adCtx.kind, 'interstitial')
  assert.strictEqual(s2.mockAdFinish('complete'), true)
  assert.strictEqual(s2.meta.lastInterstitial, now)
  assert.strictEqual(s2.meta.gamesSinceInterstitial, 0)
  assert.strictEqual(st.overlay, 'shop')
})

test('未完成/未结算恢复与状态机隔离：弹窗/广告/复活期间不可计时、不可绕过流程', () => {
  const session = mkSession({ unlocked: 2 })
  const s = session.startLevel(1, 0)
  assert.strictEqual(s.phase, PHASES.READY)
  session.operate('3,3')
  assert.strictEqual(s.phase, PHASES.BUILDING)
  const rem = s.remaining
  assert.strictEqual(session.openShop(1, 'result'), false, '局内不可开商店')
  assert.strictEqual(session.openLevels(), false)
  assert.strictEqual(session.homeTapSettings(), false)
  // 放水动画期间弹窗/操作无效；补全标准解确保通过
  fillSolution(session)
  session.beginFlow(1000)
  assert.strictEqual(session.advance(1), false)
  session.updateFlow(1000 + s.flowDuration + 20)
  assert.strictEqual(s.result.passed, true)
  assert.strictEqual(s.overlay, 'result')
  // 结算后可开商店，但未完成广告时不可购买
  assert.strictEqual(session.openShop(null, 'result'), true)
  assert.strictEqual(session.shopCtx.target, null)
  assert.strictEqual(session.openLevels(), false, '商店中不可直接开选关')
  assert.strictEqual(session.state.overlay, 'shop')
})

console.log('== 9. 最新版十关重构 / 新地形 / 应急救援维修 / 智能推荐 ==')

test('十关标准解全部可 100% 通关：不使用技能/道具/复活，三星且挑战达成（奖励池 +80）', () => {
  for (let i = 0; i < LEVELS.length; i++) {
    const session = mkSession({ unlocked: 9, bag: [null, null, null, null] })
    const s = session.startLevel(i, 0)
    assert(s, '第 ' + (i + 1) + ' 关应可开始')
    assert.strictEqual(s.assisted, false)
    assert.strictEqual(s.revives, 0)
    fillSolution(session)
    finishFlow(session, 6000)
    const a = s.result
    assert.strictEqual(a.passed, true, '第 ' + (i + 1) + ' 关标准解应通关')
    assert.strictEqual(a.rate, 1, '第 ' + (i + 1) + ' 关标准解应 100%')
    assert.strictEqual(a.cnt, a.total, '第 ' + (i + 1) + ' 关标准解应覆盖全部分母')
    assert.strictEqual(a.stars, 3, '第 ' + (i + 1) + ' 关标准解应三星')
    assert.strictEqual(a.challenge, true, '第 ' + (i + 1) + ' 关标准解应达成挑战(' + LEVELS[i].challengeType + ')')
    assert.strictEqual(a.revived, false)
    assert.strictEqual(a.usedCount, 0)
    if (LEVELS[i].bonusRow != null) {
      assert.strictEqual(a.bonusConnected, true, '第 ' + (i + 1) + ' 关标准解应连通奖励池')
      assert.strictEqual(a.bonusPoints, 80)
      assert.ok(a.points >= 1000 - 1, '奖励池满分应为 1000，实际 ' + a.points)
    } else {
      assert.strictEqual(a.bonusPoints, 0)
    }
  }
})

test('地形规则：void 不可铺且不进分母；干裂田可铺；土坎/泉眼/树木受保护；泉眼独立供水并计入分子分母', () => {
  const lv = buildLevel(9)
  assert.strictEqual(lv.terrain['0,0'], 'void')
  assert.strictEqual(landCount(lv, lv.terrain), 62)
  // void、树、土坎、泉眼均不可铺
  const session = mkSession({ unlocked: 9 })
  const s = session.startLevel(9, 0)
  const qlen = s.queue.length
  for (const k of ['0,0', '0,4', '1,3', '1,8']) {
    session.operate(k)
    assert.strictEqual(s.pipes[k], undefined, k + ' 不可铺设')
    assert.strictEqual(s.queue.length, qlen, k + ' 不消耗材料')
    assert.strictEqual(s.started, false, k + ' 无效点击不启动计时')
  }
  assert.ok(s.speech.indexOf('泉眼') >= 0)
  assert.strictEqual(session.canPlace('0,0'), false)
  assert.strictEqual(session.canPlace('1,8'), false)
  assert.strictEqual(session.canPlace('1,3'), false)
  // 干裂田可铺，铺后地形仍为 dry（通水后变绿由模拟判定）
  const dry = '6,7'
  assert.strictEqual(s.terrain[dry], 'dry')
  assert.strictEqual(session.canPlace(dry), true)
  session.operate(dry)
  assert(s.pipes[dry], '干裂田应能铺设')
  assert.strictEqual(s.terrain[dry], 'dry')
  assert.strictEqual(s.started, true)
  // 泉眼为独立水源：仅靠泉眼即可向相邻管件供水；泉眼计入分子分母
  const lv7 = buildLevel(6)
  assert.strictEqual(lv7.terrain['1,5'], 'spring')
  const sim = simulateWater({
    level: lv7, terrain: lv7.terrain,
    pipes: { '1,4': { mask: 10, source: 'hand' } },
  })
  assert.strictEqual(sim.visited.has('1,5'), true, '泉眼自身进入已灌溉')
  assert.strictEqual(sim.visited.has('1,4'), true, '泉眼四向供水至相邻管件')
  assert.strictEqual(sim.irrigated, 2)
  assert.strictEqual(sim.total, 36)
})

test('挑战词条：zones 两区均衡 / branch 真实三岔 / dryAll 全部干裂田 / bonus 奖励池连通独立判定', () => {
  // zones：屋后良田为 L 形无分区；使用第 4 关双田分区
  let session = mkSession({ unlocked: 9 })
  let s = session.startLevel(3, 0)
  fillSolution(session)
  let sim = simulateWater({ level: s.level, pipes: s.pipes, terrain: s.terrain })
  assert.strictEqual(s.level.challengeType, 'zones')
  assert.strictEqual(session.challengePassed(sim), true)
  const westOnly = {}
  for (const k of Object.keys(s.pipes)) {
    const c = Number(k.split(',')[1])
    if (s.pipes[k].source === 'pre' || c <= 2) westOnly[k] = s.pipes[k]
  }
  sim = simulateWater({ level: s.level, pipes: westOnly, terrain: s.terrain })
  assert.strictEqual(session.challengePassed(sim), false, '东田未覆盖则 zones 失败')

  // branch：第 5 关分叉式田地
  session = mkSession({ unlocked: 9 })
  s = session.startLevel(4, 0)
  fillSolution(session)
  sim = simulateWater({ level: s.level, pipes: s.pipes, terrain: s.terrain })
  assert.strictEqual(s.level.challengeType, 'branch')
  assert.strictEqual(session.challengePassed(sim), true)
  const preOnly = {}
  for (const k of Object.keys(s.pipes)) if (s.pipes[k].source === 'pre') preOnly[k] = s.pipes[k]
  sim = simulateWater({ level: s.level, pipes: preOnly, terrain: s.terrain })
  assert.strictEqual(session.challengePassed(sim), false, '无三岔分流则 branch 失败')

  // dryAll：第 6 关全部干裂田通水
  session = mkSession({ unlocked: 9 })
  s = session.startLevel(5, 0)
  fillSolution(session)
  sim = simulateWater({ level: s.level, pipes: s.pipes, terrain: s.terrain })
  assert.strictEqual(s.level.challengeType, 'dryAll')
  assert.strictEqual(session.challengePassed(sim), true)
  const dryKey = Object.keys(s.terrain).find(k => s.terrain[k] === 'dry')
  assert(dryKey && s.pipes[dryKey], '标准解应覆盖干裂田')
  const missingDry = { ...s.pipes }
  delete missingDry[dryKey]
  sim = simulateWater({ level: s.level, pipes: missingDry, terrain: s.terrain })
  assert.strictEqual(session.challengePassed(sim), false, '任一干裂田未通水则 dryAll 失败')

  // bonus：第 9 关奖励蓄水池
  session = mkSession({ unlocked: 9 })
  s = session.startLevel(8, 0)
  fillSolution(session)
  sim = simulateWater({ level: s.level, pipes: s.pipes, terrain: s.terrain })
  assert.strictEqual(s.level.challengeType, 'bonus')
  assert.strictEqual(sim.bonusConnected, true)
  assert.strictEqual(session.challengePassed(sim), true)
  const noBonus = { ...s.pipes, '5,7': { ...s.pipes['5,7'], mask: 5 } }
  sim = simulateWater({ level: s.level, pipes: noBonus, terrain: s.terrain })
  assert.strictEqual(sim.bonusConnected, false, '奖励池最右格失去东端口则不连通')
  assert.strictEqual(session.challengePassed(sim), false)
})

test('评分：奖励蓄水池连通 +80 分，理论满分 1000', () => {
  const a = computeScore({ rate: 1, elapsed: 0, base: 100, penalty: 0, challengePassed: true })
  const b = computeScore({ rate: 1, elapsed: 0, base: 100, penalty: 0, challengePassed: true, bonusConnected: true })
  assert.strictEqual(a.points, 920)
  assert.strictEqual(a.bonusPoints, 0)
  assert.strictEqual(b.points, 1000)
  assert.strictEqual(b.bonusPoints, 80)
  assert.strictEqual(b.stars, 3)
})

test('应急救援：成功复活保留布局/角色/手牌/弃件/背包/技能/扣分/用时，补时 50%，进入 REPAIR 并冻结计时', () => {
  const now = 100000
  const session = mkSession({ unlocked: 9, bag: ['bomb', 'time', 'hammer', 'cross'], now: () => now })
  const s = session.startLevel(1, 0)
  session.operate('3,4')
  session.operate('3,3')
  session.discard()
  s.skillUsed = true
  s.skillUseCount = 1
  s.penalty = 50
  s.elapsed = 12.5
  s.remaining = 8
  const snap = {
    pipes: clone(s.pipes),
    queue: s.queue.map(p => p.mask),
    discards: s.discards,
    discardUsed: s.discardUsed,
    bag: clone(s.bag),
    used: clone(s.used),
    itemCross: s.itemCross,
    skillUsed: s.skillUsed,
    skillUseCount: s.skillUseCount,
    penalty: s.penalty,
    elapsed: s.elapsed,
    role: s.role,
    base: s.base,
  }
  assert.strictEqual(REPAIR_CONFIG.replacesPerRevive, 2)
  assert.strictEqual(REPAIR_CONFIG.chooseMasks.length, 11)
  assert.strictEqual(REPAIR_CONFIG.maxHints, 3)
  session.beginFlow(now)
  session.updateFlow(now + s.flowDuration + 30)
  assert.strictEqual(s.awaitingRevive, true)
  assert.strictEqual(s.result.passed, false)
  assert.strictEqual(s.result.committed, false)
  const extra = Math.max(10, Math.round(s.base * 0.5))
  assert.strictEqual(session.reviveSeconds(), extra)
  session.reviveAdStart()
  assert.strictEqual(session.mockAdFinish('complete'), true)
  assert.strictEqual(s.phase, PHASES.REPAIR)
  assert.strictEqual(s.overlay, null)
  assert.strictEqual(s.ended, false)
  assert.strictEqual(s.awaitingRevive, false)
  assert.strictEqual(s.remaining, 8 + extra, '补充原基准时间 50%')
  assert.strictEqual(s.elapsed, snap.elapsed, '累计用时保留且不重置')
  assert.strictEqual(s.revives, 1)
  assert.strictEqual(s.reviveAdded, extra)
  assert.strictEqual(s.repair.left, 2)
  assert(Array.isArray(s.repair.hints))
  assert.strictEqual(s.repair.selected, null)
  assert.strictEqual(s.repair.mask, null)
  assert.strictEqual(s.last, null, '重置普通撤回资格')
  assert.strictEqual(s.mode, null)
  // 完整保留局内状态
  assert.deepStrictEqual(s.pipes, snap.pipes)
  assert.deepStrictEqual(s.queue.map(p => p.mask), snap.queue)
  assert.strictEqual(s.discards, snap.discards)
  assert.strictEqual(s.discardUsed, snap.discardUsed)
  assert.deepStrictEqual(clone(s.bag), snap.bag)
  assert.deepStrictEqual(clone(s.used), snap.used)
  assert.strictEqual(s.itemCross, snap.itemCross)
  assert.strictEqual(s.skillUsed, snap.skillUsed)
  assert.strictEqual(s.skillUseCount, snap.skillUseCount)
  assert.strictEqual(s.penalty, snap.penalty)
  assert.strictEqual(s.role, snap.role)
  assert.strictEqual(s.base, snap.base)
  assert.strictEqual(s.remaining, 8 + extra)
  // 维修期间暂停倒计时，禁止普通放置/弃件/道具/技能/放水
  assert.strictEqual(session.advance(5), false)
  assert.strictEqual(s.remaining, 8 + extra)
  assert.strictEqual(s.elapsed, snap.elapsed)
  assert.strictEqual(session.discard(), false)
  assert.strictEqual(session.item(0), false)
  assert.strictEqual(s.mode, null)
  const qBefore = clone(s.queue.map(p => p.mask))
  session.operate('2,2')
  assert.strictEqual(s.pipes['2,2'], undefined)
  assert.deepStrictEqual(s.queue.map(p => p.mask), qBefore)
  assert.strictEqual(s.phase, PHASES.REPAIR)
  session.beginFlow(now)
  assert.strictEqual(s.phase, PHASES.REPAIR)
  // 维修后恢复施工，未用次数失效
  assert.strictEqual(session.repairFinish(), true)
  assert.strictEqual(s.phase, PHASES.BUILDING)
  assert.strictEqual(s.repair, null)
  assert.strictEqual(s.ended, false)
  assert.strictEqual(s.wet.size, 0)
  session.advance(1)
  assert.ok(s.elapsed > snap.elapsed, '继续施工后计时恢复')
  session.operate('2,2')
  assert(s.pipes['2,2'], '完成维修后恢复正常铺设')
})

test('维修限制：仅自铺件；预置件/保护地形不可选；11 固定朝向；预览不改盘；2 次额度；不耗手牌/背包/技能', () => {
  const session = mkSession({ unlocked: 9, bag: ['time', 'bomb', null, null] })
  const s = session.startLevel(1, 0)
  session.operate('3,4')
  session.operate('3,3')
  session.beginFlow(1000)
  session.updateFlow(1000 + s.flowDuration + 30)
  session.reviveAdStart()
  assert.strictEqual(session.mockAdFinish('complete'), true)
  assert.strictEqual(s.phase, PHASES.REPAIR)
  // 预置件 / 空格不可选
  assert.strictEqual(session.repairSelect('3,5'), false)
  assert.ok(s.speech.indexOf('预置') >= 0)
  assert.strictEqual(s.repair.selected, null)
  assert.strictEqual(session.repairSelect('2,2'), false)
  assert.strictEqual(s.repair.selected, null)
  // 自铺件可选；原形状禁用；非法 mask 拒绝
  const qBefore = clone(s.queue.map(p => p.mask))
  const bagBefore = clone(s.bag)
  const discBefore = s.discards
  const penBefore = s.penalty
  const skillBefore = s.skillUseCount
  assert.strictEqual(session.repairSelect('3,3'), true)
  assert.strictEqual(s.repair.selected, '3,3')
  assert.strictEqual(session.repairChooseMask(s.pipes['3,3'].mask), false)
  assert.strictEqual(session.repairChooseMask(1), false)
  assert.strictEqual(s.repair.mask, null)
  // 预览：不修改真实棋盘，11 种固定朝向均可选（此处选竖渠 5）
  assert.strictEqual(session.repairChooseMask(5), true)
  assert.strictEqual(s.repair.mask, 5)
  const before = clone(s.pipes)
  const pv = session.previewRepair()
  assert(pv && pv.k === '3,3' && pv.mask === 5)
  assert.deepStrictEqual(s.pipes, before, '预览不应修改真实棋盘')
  // 确认后才改 mask，保留来源/实例，扣一次额度，不耗手牌/背包/技能
  assert.strictEqual(session.repairConfirm(), true)
  assert.strictEqual(s.pipes['3,3'].mask, 5)
  assert.strictEqual(s.pipes['3,3'].source, 'hand')
  assert.strictEqual(s.pipes['3,3'].instanceId, before['3,3'].instanceId)
  assert.strictEqual(s.repair.left, 1)
  assert.strictEqual(s.repair.selected, null)
  assert.strictEqual(s.repair.mask, null)
  assert.deepStrictEqual(s.queue.map(p => p.mask), qBefore)
  assert.deepStrictEqual(clone(s.bag), bagBefore)
  assert.strictEqual(s.discards, discBefore)
  assert.strictEqual(s.penalty, penBefore)
  assert.strictEqual(s.skillUseCount, skillBefore)
  // 自由维修：不限推荐位置/形状，第二次也可替换
  const altPipe = '3,4'
  const cur = s.pipes[altPipe].mask
  const alt = MASKS.find(m => m !== cur)
  assert.strictEqual(session.repairSelect(altPipe), true)
  assert.strictEqual(session.repairChooseMask(alt), true)
  assert.strictEqual(session.repairConfirm(), true)
  assert.strictEqual(s.pipes[altPipe].mask, alt)
  assert.strictEqual(s.repair.left, 0)
  // 两次用尽：不可再选/替换，提示直接续建
  assert.strictEqual(session.repairSelect(altPipe), false)
  assert.ok(s.speech.indexOf('次数已用完') >= 0)
  assert.strictEqual(session.repairChooseMask(cur), false)
  assert.strictEqual(session.repairConfirm(), false)
  assert.strictEqual(s.repair.hints.length, 0)
})

test('维修边界：技能自铺件可替换且保留来源；预置/泉眼/土坎不可选；完成维修清提示并使未用次数失效', () => {
  const session = mkSession({ unlocked: 9, bag: ['time', 'bomb', null, null] })
  const s = session.startLevel(9, 0)
  session.operate('4,1') // 自铺普通件
  s.pipes['4,2'] = { mask: 15, pipeId: 'P03', source: 'skill' } // 阿十技能铺设
  s.phase = PHASES.REPAIR
  s.repair = { left: 2, selected: null, mask: null, hints: [] }
  s.ended = false
  s.started = true
  s.mode = { kind: 'item', id: 'rotate', slot: 0 }
  s.last = { k: '4,1' }
  s.hint = '4,1'
  s.wet = new Set(['4,1'])
  assert.strictEqual(session.repairSelect('1,8'), false, '泉眼不可维修')
  assert.strictEqual(session.repairSelect('1,3'), false, '土坎不可维修')
  assert.strictEqual(session.repairSelect('4,0'), false, '预置件不可维修')
  assert.strictEqual(session.repairSelect('0,0'), false, '非农田不可维修')
  assert.strictEqual(session.repairSelect('4,2'), true, '技能铺设的自铺件可维修')
  assert.strictEqual(session.repairChooseMask(10), true)
  assert.strictEqual(session.repairConfirm(), true)
  assert.strictEqual(s.pipes['4,2'].mask, 10)
  assert.strictEqual(s.pipes['4,2'].source, 'skill', '替换后保留原组件来源')
  assert.strictEqual(s.repair.left, 1)
  // 未使用次数在完成维修后立即失效
  assert.strictEqual(session.repairFinish(), true)
  assert.strictEqual(s.phase, PHASES.BUILDING)
  assert.strictEqual(s.repair, null)
  assert.strictEqual(s.wet.size, 0)
  assert.strictEqual(s.hint, null)
  assert.strictEqual(s.mode, null)
  assert.strictEqual(s.last, null)
  assert.strictEqual(s.overlay, null)
  // 恢复正常施工
  const nextMask = s.queue[0].mask
  session.operate('4,3')
  assert(s.pipes['4,3'] && s.pipes['4,3'].mask === nextMask)
})

test('每日最多 4 次成功复活：额度耗尽后失败直接最终结算，不再弹复活', () => {
  const now = 100000
  const meta = makeMeta({ unlocked: 2 })
  meta.daily = { adDay: chinaDay(now), exposures: 0, revive: 4, supply: 0, freeTime: 0, freeCross: 0 }
  const session = mkSession({ meta, now: () => now })
  const s = session.startLevel(1, 0)
  s.pipes = {}
  session.beginFlow(now)
  session.updateFlow(now + s.flowDuration + 30)
  assert.strictEqual(s.awaitingRevive, false)
  assert.strictEqual(s.overlay, 'result')
  assert.strictEqual(s.result.committed, true)
  assert.strictEqual(s.result.passed, false)
  assert.strictEqual(session.reviveEligible(), false)
  assert.strictEqual(session.meta.daily.revive, 4)
})

test('智能维修推荐：Top3 不损失原灌溉、包含新连通收益；只推荐不改盘；11 朝向枚举', () => {
  const session = mkSession({ unlocked: 9 })
  const s = session.startLevel(1, 0) // 村口菜园
  fillSolution(session)
  // 人为把 (3,3) 横渠改成竖渠，断开下游；单件替换可恢复
  s.pipes['3,3'] = { ...s.pipes['3,3'], mask: 5 }
  s.phase = PHASES.REPAIR
  s.repair = { left: 2, selected: null, mask: null, hints: [] }
  const snap = clone(s.pipes)
  const hints = session.findRepairHints()
  assert(hints.length >= 1 && hints.length <= 3, '推荐 1~3 个位置')
  assert.deepStrictEqual(clone(s.pipes), snap, '推荐不得修改真实棋盘')
  assert.strictEqual(s.repair.selected, null)
  assert.strictEqual(s.repair.mask, null)
  for (const h of hints) {
    assert.strictEqual(h.lost, 0, '优先不损失现有灌溉')
    assert(h.score > 0, '推荐收益应为正')
    assert(h.gain > 0 || h.added > 0 || h.fitDelta > 0 || h.bonus > 0)
    assert(MASKS.indexOf(h.mask) >= 0, '推荐形状必须来自 11 种固定朝向')
    assert(session.selfPipe(s.pipes[h.k]), '只推荐自铺组件')
  }
  for (let i = 1; i < hints.length; i++) assert(hints[i - 1].score >= hints[i].score, '按收益降序')
  assert.strictEqual(hints[0].k, '3,3')
  assert.strictEqual(hints[0].mask, 10, '恢复横渠可重新连通下游')
  assert.ok(hints[0].gain > 0)
  const cmp = session.compareRepair('3,3', 10)
  assert(cmp && cmp.gain > 0 && cmp.lost === 0 && cmp.score > 0)
  assert.strictEqual(session.compareRepair('3,3', 5), null, '原形状不参与替换')
  assert.strictEqual(session.compareRepair('3,5', 5), null, '预置件不参与推荐')
})

test('智能维修推荐：手牌适配与奖励池加分；确认后重算；无有效推荐时仍可自由维修', () => {
  // 手牌适配：当前手牌能否直接接入新打开的延伸位置
  const session = mkSession({ unlocked: 9 })
  const s = session.startLevel(1, 0)
  const std = solution(LEVELS[1], s.terrain).nodes
  s.pipes = {}
  for (const k of ['3,5', '3,4', '3,3', '3,2', '3,1', '3,0']) {
    s.pipes[k] = { mask: std.get(k), pipeId: 'x', source: k === '3,5' ? 'pre' : 'hand', instanceId: 'i-' + k }
  }
  s.phase = PHASES.REPAIR
  s.repair = { left: 2, selected: null, mask: null, hints: [] }
  s.queue[0] = { instanceId: 'fit', mask: 15 }
  const fitA = session.compareRepair('3,2', 15)
  s.queue[0] = { instanceId: 'fit', mask: 10 }
  const fitB = session.compareRepair('3,2', 15)
  assert(fitA && fitB)
  assert.strictEqual(fitA.fitDelta, 2, '十字手牌可接入上下两个新延伸位')
  assert.strictEqual(fitB.fitDelta, 0, '横渠手牌无法接入上下新延伸位')
  assert.ok(fitA.score > fitB.score, '更适配当前手牌的推荐收益更高')

  // 奖励池：唯一收益为连通奖励蓄水池
  const sb = mkSession({ unlocked: 9 })
  const lb = sb.startLevel(8, 0) // 湖畔水乡
  fillSolution(sb)
  lb.pipes['5,7'] = { ...lb.pipes['5,7'], mask: 5 }
  lb.phase = PHASES.REPAIR
  lb.repair = { left: 2, selected: null, mask: null, hints: [] }
  const bh = sb.findRepairHints()
  const bonusHint = bh.find(h => h.k === '5,7')
  assert(bonusHint, '应推荐可恢复奖励池连通的位置')
  assert.strictEqual(bonusHint.bonus, 1)
  assert.strictEqual(bonusHint.lost, 0)
  assert.strictEqual(bonusHint.gain, 0)
  assert((bonusHint.mask & 2) !== 0, '推荐形状须含东端口')
  assert.ok(bonusHint.score >= 12)
  lb.repair.hints = bh
  const pipesBefore = clone(lb.pipes)
  assert.strictEqual(sb.repairSelect('5,7'), true)
  assert.strictEqual(sb.repairChooseMask(bonusHint.mask), true)
  assert.deepStrictEqual(lb.pipes, pipesBefore, '选择/预览仍不改真实棋盘')
  assert.strictEqual(sb.repairConfirm(), true)
  assert.strictEqual(Number(lb.pipes['5,7'].mask & 2), 2)
  const sim = simulateWater({ level: lb.level, pipes: lb.pipes, terrain: lb.terrain })
  assert.strictEqual(sim.bonusConnected, true)
  assert.deepStrictEqual(clone(lb.repair.hints), sb.findRepairHints(), '每次维修后重新计算推荐')

  // 无有效推荐：不强行高亮，仍允许玩家自由选择其他位置/形状
  const sc = mkSession({ unlocked: 9 })
  const lc = sc.startLevel(8, 0)
  fillSolution(sc)
  lc.phase = PHASES.REPAIR
  lc.repair = { left: 2, selected: null, mask: null, hints: [] }
  assert.strictEqual(sc.findRepairHints().length, 0, '已最优布局无有效推荐')
  assert.strictEqual(sc.repairSelect('5,7'), true)
  assert.strictEqual(sc.repairChooseMask(5), true)
  assert.strictEqual(sc.repairConfirm(), true)
  assert.strictEqual(lc.pipes['5,7'].mask, 5, '无推荐时仍可自由维修')

  // 第 10 关满盘推荐性能与零副作用（9×9 约 60 自铺件 × 10 种替换）
  const sd = mkSession({ unlocked: 9 })
  const ld = sd.startLevel(9, 0)
  fillSolution(sd)
  ld.phase = PHASES.REPAIR
  ld.repair = { left: 2, selected: null, mask: null, hints: [] }
  const fullSnap = clone(ld.pipes)
  const t0 = Date.now()
  const dh = sd.findRepairHints()
  const ms = Date.now() - t0
  assert.deepStrictEqual(clone(ld.pipes), fullSnap, '满盘推荐不修改真实棋盘')
  assert(dh.length <= 3)
  assert(ms < 2000, '推荐计算不应明显卡顿，实际 ' + ms + 'ms')
})

test('存档 mapRevision=2 迁移：保留金币/解锁/背包/首通；归档旧 2-10 关成绩；仅保留第 1 关检查点', () => {
  const old = {
    schemaVersion: 3, gold: 321, bagCapacity: 5,
    bagSlots: ['time', 'bomb', null, null, null],
    unlockedLevelIndex: 2, firstClearRewardedLevelIds: [1, 2],
    claimedGiftIds: ['time', 'bomb'],
    bestResults: {
      1: { stars: 2, score: 500, standard: { score: 500, time: 30, stars: 2, revives: 1 } },
      2: { stars: 3, score: 900, standard: { score: 900, time: 10, stars: 3, revives: 0 } },
    },
    checkpoint: { index: 1, result: { passed: true, stars: 3 }, pipes: {}, terrain: {} },
    lastIndex: 1, lastRole: 1, introSeen: true,
  }
  const m = normalizeMeta(old)
  assert.strictEqual(m.mapRevision, 2)
  assert.strictEqual(m.gold, 321, '保留金币')
  assert.strictEqual(m.unlockedLevelIndex, 2, '保留解锁进度')
  assert.strictEqual(m.bagCapacity, 5)
  assert.deepStrictEqual(m.bagSlots, ['time', 'bomb', null, null, null])
  assert.deepStrictEqual(m.firstClearRewardedLevelIds, [1, 2], '保留首通记录，不重复补发')
  assert.ok(m.bestResults['1'] && m.bestResults['1'].stars === 2, '保留第 1 关同图成绩')
  assert.strictEqual(m.bestResults['2'], undefined, '旧第 2 关成绩不计入新地图排行')
  assert.ok(m.legacyBestResults['2'] && m.legacyBestResults['2'].score === 900, '旧成绩归档')
  assert.strictEqual(m.checkpoint, null, '旧非首关检查点丢弃')
  // 旧第 1 关检查点仍可恢复
  const old1 = { ...old, checkpoint: { index: 0, result: { passed: true, stars: 3 }, pipes: {}, terrain: {} } }
  const m1 = normalizeMeta(old1)
  assert(m1.checkpoint && m1.checkpoint.index === 0 && m1.checkpoint.mapRevision === 2)
  // 已是新地图修订的存档不再迁移
  const fresh = normalizeMeta({ ...old, mapRevision: 2 })
  assert.ok(fresh.bestResults['2'], '新地图成绩保留')
  assert.strictEqual(fresh.legacyBestResults['2'], undefined)
  assert.ok(fresh.checkpoint && fresh.checkpoint.index === 1, '新地图检查点保留')
})

console.log('')
console.log('测试完成：' + passed + ' 通过, ' + failed + ' 失败')
process.exit(failed ? 1 : 0)
