// ============================================================
// 《水渠大作战》 核心配置（数据驱动：十关 / 地形 / 道具 / 经济 / 教学 / 救援）
// 端口 bit mask：N=1, E=2, S=4, W=8；普通朝向固定，仅改向器可旋转自铺件
// 对应最新版开发说明（2026-12-20）与 HTML Demo 第 20 版
// ============================================================

const DIRS = [
  { name: 'N', dr: -1, dc: 0, bit: 1, opp: 4 },
  { name: 'E', dr: 0, dc: 1, bit: 2, opp: 8 },
  { name: 'S', dr: 1, dc: 0, bit: 4, opp: 1 },
  { name: 'W', dr: 0, dc: -1, bit: 8, opp: 2 },
]

// 11 种正式组件（id / mask / 素材文件名 / 中文名）
const PIPE_LIST = [
  { id: 'P01', mask: 10, file: 'P01_horizontal', name: '横渠', desc: '横渠' },
  { id: 'P02', mask: 5, file: 'P02_vertical', name: '竖渠', desc: '竖渠' },
  { id: 'P03', mask: 15, file: 'P03_cross', name: '十字渠', desc: '十字渠' },
  { id: 'P04', mask: 14, file: 'P04_t_missing_n', name: 'T 型渠（缺北）', desc: 'T 型渠（缺北）' },
  { id: 'P05', mask: 11, file: 'P05_t_missing_s', name: 'T 型渠（缺南）', desc: 'T 型渠（缺南）' },
  { id: 'P06', mask: 7, file: 'P06_t_missing_w', name: 'T 型渠（缺西）', desc: 'T 型渠（缺西）' },
  { id: 'P07', mask: 13, file: 'P07_t_missing_e', name: 'T 型渠（缺东）', desc: 'T 型渠（缺东）' },
  { id: 'P08', mask: 9, file: 'P08_corner_nw', name: '左上弯渠', desc: '左上弯渠' },
  { id: 'P09', mask: 12, file: 'P09_corner_sw', name: '左下弯渠', desc: '左下弯渠' },
  { id: 'P10', mask: 3, file: 'P10_corner_ne', name: '右上弯渠', desc: '右上弯渠' },
  { id: 'P11', mask: 6, file: 'P11_corner_se', name: '右下弯渠', desc: '右下弯渠' },
]

const PIPES = {}
const PIPE_BY_ID = {}
const PIPE_BY_MASK = {}
const MASKS = []
for (const p of PIPE_LIST) {
  PIPES[p.mask] = p
  PIPE_BY_ID[p.id] = p
  PIPE_BY_MASK[p.mask] = p
  MASKS.push(p.mask)
}
const NAMES = {}
for (const p of PIPE_LIST) NAMES[p.mask] = p.desc

// 端口 mask 顺时针旋转 90°（仅改向器使用）
function rotateMask(mask) {
  return ((mask << 1) & 15) | ((mask >> 3) & 1)
}

// 地形：可铺设 / 是否计入灌溉分母 / 是否受保护不可炸 / 是否可被清除
// 普通农田在 terrain 表中不落键（缺省即 farmland），以保持存档精简
const TERRAINS = {
  farmland: { placeable: true, counts: true, irrigable: true, bombable: false },
  void: { placeable: false, counts: false, irrigable: false, bombable: false, protected: true },
  tree: { placeable: false, counts: false, irrigable: false, bombable: false, protected: true },
  house: { placeable: false, counts: false, irrigable: false, bombable: false, protected: true },
  fence: { placeable: false, counts: false, irrigable: false, bombable: false, protected: true },
  rock: { placeable: false, counts: false, irrigable: false, bombable: true, clearsTo: 'farmland' },
  spring: { placeable: false, counts: true, irrigable: true, bombable: false, protected: true, source: true },
  dry: { placeable: true, counts: true, irrigable: true, bombable: false, turnsGreen: true },
  high: { placeable: false, counts: false, irrigable: false, bombable: false, protected: true },
}

// 四位角色（技能与语音按最新版开发说明）
const ROLES = [
  {
    id: 'shi', name: '阿石', job: '爆破手', skill: '爆破', icon: 'item_bomb',
    pic: 'char_shi',
    // 角色解锁节点配置：Demo 第 2 关起四位均可选，正式版按章节节奏另配
    unlockFromLevel: 2,
    desc: '清除石块或任意一段水渠（包含预置件），每局 1 次。',
    enter: '这石头碍事，看我的！',
    use: '砰——清喽！',
    success: '水来喽，这田活啦！',
    fail: '哎呀，还有些田没浇到呢……',
  },
  {
    id: 'ten', name: '阿十', job: '水管匠', skill: '十字', icon: 'item_cross',
    pic: 'char_ten',
    unlockFromLevel: 2,
    desc: '赠送 1 个技能十字件，可随时放置，不计道具扣分。',
    enter: '管接头我最在行！',
    use: '四岔口，给您接上嘞！',
    success: '四通八达，水到渠成！',
    fail: '差一个口，水拐不过弯……',
  },
  {
    id: 'real', name: '阿实', job: '搬运工', skill: '改道', icon: 'item_cart',
    pic: 'char_real',
    unlockFromLevel: 2,
    desc: '移动 1 个自铺组件到可铺设空格，不能搬预置件。',
    enter: '管子搁哪儿，您说个地儿。',
    use: '挪过去嘞，稳当！',
    success: '这水走得顺！',
    fail: '这块儿不该堵呀……',
  },
  {
    id: 'market', name: '阿市', job: '仓管员', skill: '囤积', icon: 'item_stash',
    pic: 'char_market',
    unlockFromLevel: 2,
    desc: '新增 1 个暂存位，本局可存入并取回 1 次。',
    enter: '先收起来，留着后头准能用上！',
    use: '这根我先替你收着。',
    success: '瞧，囤的这根用上啦！',
    fail: '啧，剩的这根白囤了。',
  },
]

// 七种道具（最新版 Demo 第 6 版配置）
// price 金币价格 / cost 分数扣除 / once 单局最多成功使用 1 次 / unlockFromLevel 解锁关卡编号
const ITEMS = [
  { id: 'time', name: '沙漏', icon: 'item_time', desc: '本关增加 15 秒', price: 12, cost: 0, unlockFromLevel: 1, once: false, effectSeconds: 15 },
  { id: 'bomb', name: '炸药', icon: 'item_bomb', desc: '清除石块或水渠（−80 环境分）', price: 18, cost: 80, unlockFromLevel: 2, once: false },
  { id: 'cross', name: '十字水渠', icon: 'item_cross', desc: '当前材料位插入十字（−50 分）', price: 24, cost: 50, unlockFromLevel: 2, once: false },
  { id: 'hammer', name: '回收锤', icon: 'item_hammer', desc: '回收任意自铺件到当前位', price: 30, cost: 0, unlockFromLevel: 3, once: true },
  { id: 'rotate', name: '改向器', icon: 'item_wrench', desc: '自铺件顺时针旋转 90°', price: 42, cost: 0, unlockFromLevel: 3, once: true },
  { id: 'compass', name: '指南针', icon: 'item_compass', desc: '高亮当前材料可接通的位置', price: 36, cost: 0, unlockFromLevel: 3, once: true },
  { id: 'cart', name: '推车', icon: 'item_cart', desc: '随机替换当前及后续 3 件', price: 60, cost: 0, unlockFromLevel: 3, once: true },
]

// 经济规则（全部配置化）：金币公式、初始/最大背包、扩容价格、一次性赠礼、Demo 测试金
const ECONOMY = {
  initialGold: 0,
  initialBagCapacity: 4,
  maxBagCapacity: 6,
  expandPrices: { 4: 40, 5: 60 },
  goldPerPoints: 150,
  gifts: [
    { id: 'time', name: '沙漏', unlockFromLevel: 1 },
    { id: 'bomb', name: '炸药', unlockFromLevel: 2 },
  ],
  // Demo / 调试测试金：正式构建必须置 enabled:false，且测试存档与正式隔离
  testFund: { enabled: true, amount: 500 },
}

// 首关撤回教学配置
const TUTORIAL = {
  roleId: 'shi',
  enterSpeech: '阿石：点闪烁的空田格，练习放置和撤回。背包里的沙漏是教学赠礼，点击可增加时间。',
  placeSpeech: '阿石：看见黄色四角和↶了吗？再点一下刚铺的水渠，把材料收回来。',
  doneSpeech: '阿石：收回成功！只有最后放下的一件能撤回。继续沿高亮田格修渠吧！',
  undoOkSpeech: '已撤回最后铺设的水渠，材料回到当前位。',
  level2Reminder: '再次点击黄色四角标记的田格可撤回。',
}

// 第一章「重建青禾村」十关配置（来自素材包 demo_levels.json，数据驱动）
// 新玩家进入第一关教学（固定阿石）
const DEFAULT_LEVEL_INDEX = 0
const RAW_LEVELS = require('./levels/chapter1')
const LEVELS = RAW_LEVELS.map(l => ({
  ...l,
  rows: l.n,
  cols: l.n,
  sourceRow: l.source ? l.source.row : 0,
  sourceEntry: l.source ? {
    side: l.source.side,
    entryRow: l.source.row,
    entryCol: l.source.col,
    requiredPort: l.source.side,
  } : null,
}))

// 应急救援（维修）配置：复活成功后进入 REPAIR，最多替换 2 个自铺组件
const REPAIR_CONFIG = {
  replacesPerRevive: 2,
  maxHints: 3,
  chooseMasks: MASKS.slice(),
  freezeTimer: true,
  selfPlacedOnly: true,
  shortNames: {
    10: '横', 5: '竖', 15: '十字', 14: '东南西', 11: '北东西',
    7: '北东南', 13: '北南西', 9: '左上', 12: '左下', 3: '右上', 6: '右下',
  },
  scoreWeights: { gain: 100, open: 15, fit: 7, added: 3, bonus: 12, lost: 30 },
}

// 评分阈值与时间比例（存到配置，不散落在 UI 文案中）
const TARGETS = { passRate: 0.6, thanksRate: 0.8, threeStarRate: 0.9 }
const TIME_RATIOS = { threeStar: 0.7, speedRun: 0.4 }
const FREE_DISCARDS = 2

// ============================================================
// 构建模式与 Demo / 正式配置分层（Demo17 规则）
// BUILD_MODE = 'demo' 时启用模拟广告、模拟排行对手、测试金币与 Demo 存档键；
// 正式构建改 'production'：上述能力全部关闭，正式存档键独立，不继承测试余额。
// ============================================================
const BUILD_MODE = 'demo'

const ITEM_PRICES = {
  demo: { time: 12, bomb: 18, cross: 24, hammer: 30, compass: 36, rotate: 42, cart: 60 },
  production: { time: 40, bomb: 60, cross: 90, hammer: 120, compass: 130, rotate: 150, cart: 200 },
}

const RANK_MOCK = [
  { name: '青禾', clear: 3, stars: 9, score: 910, time: 32 },
  { name: '南山', clear: 3, stars: 8, score: 860, time: 39 },
  { name: '麦芽', clear: 2, stars: 5, score: 780, time: 44 },
  { name: '溪边', clear: 1, stars: 3, score: 740, time: 48 },
]

const HOME_STORY = {
  title: '阿石 · 爆破手',
  roleId: 'shi',
  lines: [
    '嘿，我是阿石。最近村里没怎么下雨，田地都快干透了。',
    '蓄水池里还有水，咱们得修条渠，把水引到田里。',
    '走吧，先跟我铺好第一段水渠！',
  ],
  startLabel: '开始修渠',
}

const HOME_CONFIG = {
  introSeen: false,
  initialScreen: 'village',
  introRole: 'shi',
  lockFeaturesUntilFirstClear: true,
  // 320×500 村庄地图上的热点（百分比，与 Demo17 一致）
  hotspots: {
    shop: { x: 0.10, y: 0.186, w: 0.315, h: 0.177, label: '杂货铺' },
    bag: { x: 0.633, y: 0.183, w: 0.31, h: 0.183, label: '仓库' },
    fields: { x: 0.105, y: 0.396, w: 0.41, h: 0.254, label: '农田关卡' },
    rank: { x: 0.653, y: 0.427, w: 0.263, h: 0.154, label: '排行榜' },
    well: { x: 0.657, y: 0.63, w: 0.255, h: 0.134, label: '免费补给' },
  },
}

const ADS_CONFIG = {
  // Demo 用模拟广告；正式构建需接入真实广告 SDK 并设为 'REAL'（当前无真实广告，功能不可用）
  mode: 'MOCK',
  dailyTimezone: 'UTC+08:00',
  dailyFullScreenExposureLimit: 12,
  revivesPerAttempt: 2,
  revivesDaily: 4,
  reviveMaxStars: 2,
  reviveAddedSeconds: { ratio: 0.5, min: 10 },
  supplyAfterTwoRevives: {
    perResult: 1,
    daily: 2,
    choose: [{ id: 'cross', n: 2 }, { id: 'bomb', n: 2 }],
  },
  freeDaily: { time: 1, cross: 1 },
  interstitial: {
    startAfterLevel: 5,
    cooldownMs: 60000,
    minFinalResultsSinceLast: 3,
    suppressedInProtection: true,
  },
}

const PROTECTION_CONFIG = {
  consecutiveFinalFailedAttempts: 3,
  excludeStandardSingleLeaderboard: true,
}

const AUDIO_CONFIG = {
  defaultEnabled: true,
  reduceMotion: false,
  lastSecondBeeps: [5, 4, 3, 2, 1],
  noBgMusic: true,
  masterGainReference: 0.45,
  cueMap: {
    click: 'assets/audio/click.wav', select: 'assets/audio/select.wav', place: 'assets/audio/place.wav',
    undo: 'assets/audio/undo.wav', discard: 'assets/audio/discard.wav', invalid: 'assets/audio/invalid.wav',
    start: 'assets/audio/start.wav', flowStart: 'assets/audio/flowStart.wav', win_1: 'assets/audio/win_1.wav',
    win_2: 'assets/audio/win_2.wav', win_3: 'assets/audio/win_3.wav', fail: 'assets/audio/fail.wav',
    coin: 'assets/audio/coin.wav', gift: 'assets/audio/gift.wav', clock: 'assets/audio/clock.wav',
    time: 'assets/audio/time.wav', bomb: 'assets/audio/bomb.wav', turn: 'assets/audio/turn.wav',
    shuffle: 'assets/audio/shuffle.wav', hint: 'assets/audio/hint.wav', cross: 'assets/audio/cross.wav',
    revive: 'assets/audio/revive.wav', water_loop: 'assets/audio/water_loop.wav',
  },
}

function createRuntimeConfig(buildMode = BUILD_MODE) {
  const isDemo = buildMode !== 'production'
  const modeKey = isDemo ? 'demo' : 'production'
  return {
    buildMode: isDemo ? 'demo' : 'production',
    isDemo,
    prices: { ...ITEM_PRICES[modeKey] },
    features: {
      mockAds: isDemo,
      mockRank: isDemo,
      testFund: isDemo,
      audio: true,
    },
    testFund: { enabled: isDemo, amount: isDemo ? ECONOMY.testFund.amount : 0 },
    ads: { ...ADS_CONFIG, mode: isDemo ? ADS_CONFIG.mode : 'REAL_UNIMPLEMENTED' },
    protection: { ...PROTECTION_CONFIG },
    audio: { ...AUDIO_CONFIG },
    home: { ...HOME_CONFIG },
    rank: { mockOpponents: isDemo },
    sourceSaveKeys: isDemo
      ? { current: 'shuiqu_battle_save_v3_demo', legacy: 'shuiqu_battle_save_v2_demo' }
      : { current: 'shuiqu_battle_save_v3', legacy: 'shuiqu_battle_save_v2' },
  }
}

const RUNTIME = createRuntimeConfig(BUILD_MODE)

module.exports = {
  DIRS, PIPE_LIST, PIPES, PIPE_BY_ID, PIPE_BY_MASK, MASKS, NAMES, rotateMask,
  TERRAINS, ROLES, ITEMS, ECONOMY, TUTORIAL, LEVELS, DEFAULT_LEVEL_INDEX,
  TARGETS, TIME_RATIOS, FREE_DISCARDS, REPAIR_CONFIG,
  BUILD_MODE, RUNTIME, createRuntimeConfig, ITEM_PRICES, RANK_MOCK, HOME_STORY,
  HOME_CONFIG, ADS_CONFIG, PROTECTION_CONFIG, AUDIO_CONFIG,
}
