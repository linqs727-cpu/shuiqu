// ============================================================
// AssetLoader —— 素材包 PNG 清单与加载（微信小游戏 wx.createImage）
// UI 皮肤尺寸来自 asset_manifest.json：logicalSize / fileSize / drawOffset
// ============================================================
const { PIPE_LIST, LEVELS } = require('../config')

// UI 皮肤元数据：logical 逻辑按钮尺寸，file PNG 实际尺寸（外围含 2px 绘制留白）
const UI_SKINS = {
  role_panel: { logical: [135, 59], file: [139, 63] },
  skill_panel: { logical: [123, 59], file: [127, 63] },
  skill_panel_active: { logical: [123, 59], file: [127, 63] },
  skill_panel_used: { logical: [123, 59], file: [127, 63] },
  timer_panel: { logical: [108, 59], file: [112, 63] },
  portrait_frame: { logical: [40, 48], file: [44, 52] },
  hud_background: { logical: [390, 132], file: [394, 136] },
  item_slot: { logical: [58, 49], file: [62, 53] },
  item_slot_active: { logical: [58, 49], file: [62, 53] },
  item_slot_disabled: { logical: [58, 49], file: [62, 53] },
  quantity_badge: { logical: [14, 16], file: [18, 20] },
  stash_preview_slot: { logical: [23, 23], file: [27, 27] },
  dialogue_background: { logical: [390, 39], file: [394, 43] },
  speech_avatar_frame: { logical: [24, 23], file: [28, 27] },
  dock_background: { logical: [390, 80], file: [394, 84] },
  hand_current: { logical: [66, 59], file: [70, 63] },
  hand_preview: { logical: [53, 48], file: [57, 52] },
  button_undo: { logical: [43, 50], file: [47, 54] },
  button_discard: { logical: [43, 50], file: [47, 54] },
  button_undo_disabled: { logical: [43, 50], file: [47, 54] },
  button_discard_disabled: { logical: [43, 50], file: [47, 54] },
  button_water: { logical: [50, 50], file: [54, 54] },
  button_water_disabled: { logical: [50, 50], file: [54, 54] },
  button_gold_pressed: { logical: [43, 50], file: [47, 54] },
  button_water_pressed: { logical: [50, 50], file: [54, 54] },
  level_tag: { logical: [125, 28], file: [129, 32] },
  help_button: { logical: [27, 27], file: [31, 31] },
  result_panel: { logical: [340, 230], file: [344, 234] },
  modal_close: { logical: [29, 29], file: [33, 33] },
  role_card: { logical: [150, 160], file: [154, 164] },
  role_card_selected: { logical: [150, 160], file: [154, 164] },
  level_card: { logical: [280, 56], file: [284, 60] },
  level_card_selected: { logical: [280, 56], file: [284, 60] },
  modal_secondary: { logical: [145, 42], file: [149, 46] },
  modal_primary: { logical: [145, 42], file: [149, 46] },
  result_meter: { logical: [280, 11], file: [284, 15] },
  result_meter_fill: { logical: [280, 7], file: [284, 11] },
  result_stat_card: { logical: [140, 48], file: [144, 52] },
  tile_target_overlay: { logical: [30, 30], file: [34, 34] },
  tile_selected_overlay: { logical: [30, 30], file: [34, 34] },
}
const DRAW_OFFSET = [-2, -2]

function buildAssetMap() {
  const map = {}

  // 角色
  map.char_shi = 'assets/characters/ashi.png'
  map.char_ten = 'assets/characters/aten.png'
  map.char_real = 'assets/characters/areal.png'
  map.char_market = 'assets/characters/amarket.png'

  // 道具
  map.item_bomb = 'assets/items/bomb.png'
  map.item_time = 'assets/items/hourglass.png'
  map.item_hammer = 'assets/items/hammer.png'
  map.item_cart = 'assets/items/cart.png'
  map.item_wrench = 'assets/items/wrench.png'
  map.item_cross = 'assets/items/cross_pipe.png'
  map.item_stash = 'assets/items/stash_skill.png'
  map.item_compass = 'assets/items/compass.png'

  // 场景装饰与特殊地形（scenePainter 使用）
  map.tree = 'assets/terrain/tree.png'
  map.house = 'assets/terrain/house.png'
  map.spring = 'assets/terrain/spring.png'
  map.pool = 'assets/terrain/pool.png'
  map.dry = 'assets/terrain/dry_farmland.png'
  map.high = 'assets/terrain/high_ground.png'
  map.rock_generated = 'assets/terrain/rock_generated.png'

  // UI 图标（沿用独立素材包；新增 v17 图标）
  map.icon_undo = 'assets/ui/icons/undo_icon.png'
  map.icon_discard = 'assets/ui/icons/discard_icon.png'
  map.icon_water = 'assets/ui/icons/water_icon.png'
  map.icon_star_earned = 'assets/ui/icons/star_earned.png'
  map.icon_star_empty = 'assets/ui/icons/star_empty.png'
  map.icon_teaching_undo = 'assets/ui/icons/teaching_undo_icon.png'
  map.icon_back = 'assets/ui/icons/back.png'
  map.icon_bag = 'assets/ui/icons/bag.png'
  map.icon_book = 'assets/ui/icons/book.png'
  map.icon_check = 'assets/ui/icons/check.png'
  map.icon_close = 'assets/ui/icons/close.png'
  map.icon_coin = 'assets/ui/icons/coin.png'
  map.icon_discard_small = 'assets/ui/icons/discard.png'
  map.icon_flag = 'assets/ui/icons/flag.png'
  map.icon_gear = 'assets/ui/icons/gear.png'
  map.icon_gift = 'assets/ui/icons/gift.png'
  map.icon_heart = 'assets/ui/icons/heart.png'
  map.icon_home = 'assets/ui/icons/home.png'
  map.icon_lock = 'assets/ui/icons/lock.png'
  map.icon_map = 'assets/ui/icons/map.png'
  map.icon_motion = 'assets/ui/icons/motion.png'
  map.icon_next = 'assets/ui/icons/next.png'
  map.icon_play = 'assets/ui/icons/play.png'
  map.icon_plus = 'assets/ui/icons/plus.png'
  map.icon_retry = 'assets/ui/icons/retry.png'
  map.icon_scroll = 'assets/ui/icons/scroll.png'
  map.icon_shop = 'assets/ui/icons/shop.png'
  map.icon_sound_off = 'assets/ui/icons/sound_off.png'
  map.icon_sound_on = 'assets/ui/icons/sound_on.png'
  map.icon_swap = 'assets/ui/icons/swap.png'
  map.icon_trophy = 'assets/ui/icons/trophy.png'
  map.icon_video = 'assets/ui/icons/video.png'
  map.icon_water_small = 'assets/ui/icons/water.png'

  // 村庄首页：素材包村庄场景与渲染器资源
  map.cart = 'assets/items/cart.png'
  map.village_dry = 'assets/scenes/village/village_dry.png'
  map.village_irrigated = 'assets/scenes/village/village_irrigated.png'

  // v17 按钮（素材包三态按钮）
  for (const type of ['discard', 'gold', 'green', 'locked', 'water', 'wood']) {
    for (const state of ['normal', 'pressed', 'disabled']) {
      map[`btn_${type}_${state}`] = `assets/ui/buttons/${type}_${state}.png`
    }
  }

  // 预置件角标
  map.preplaced_marker = 'assets/pipes/preplaced_marker.png'

  // 场景底图与非农田地形层（第20版十关：横向关 264/396，上下水源关 302/396）
  for (const lv of LEVELS) {
    const side = lv.source ? lv.source.side : 'W'
    const heights = (side === 'N' || side === 'S') ? [302, 396] : [264, 396]
    for (const h of heights) {
      map[`scene_${lv.id}_${lv.n}_${h}`] = `assets/scenes/level_${lv.id}_${lv.n}x${lv.n}_${h}_base.png`
      map[`scene_board_${lv.id}_${lv.n}_${h}`] = `assets/scenes/level_${lv.id}_${lv.n}x${lv.n}_${h}_board_terrain.png`
    }
  }

  // 田格 22 / 30 / 45 px
  for (const size of [22, 30, 45]) {
    map[`tile${size}_tree`] = `assets/tiles/${size}px/tree_tile.png`
    map[`tile${size}_house`] = `assets/tiles/${size}px/house_tile.png`
    map[`tile${size}_rock`] = `assets/tiles/${size}px/rock_tile.png`
    for (let v = 1; v <= 6; v++) {
      map[`tile${size}_dry_${v}`] = `assets/tiles/${size}px/farmland_dry_${v}.png`
      map[`tile${size}_irr_${v}`] = `assets/tiles/${size}px/farmland_irrigated_${v}.png`
    }
  }

  // 管件 22 / 30 / 45 px（干态 / 湿态 / 水流帧条）
  for (const size of [22, 30, 45]) {
    for (const p of PIPE_LIST) {
      map[`pipe${size}_${p.id}_dry`] = `assets/pipes/${size}px/${p.file}_dry.png`
      map[`pipe${size}_${p.id}_wet`] = `assets/pipes/${size}px/${p.file}_wet.png`
      map[`pipe${size}_${p.id}_strip`] = `assets/pipes/${size}px/${p.file}_water_strip.png`
    }
  }

  // 手牌图 40px
  for (const p of PIPE_LIST) {
    map[`hand_${p.id}`] = `assets/pipes/hand_40px/${p.file}.png`
  }

  // UI 皮肤
  for (const key of Object.keys(UI_SKINS)) {
    map['ui_' + key] = `assets/ui/${key}.png`
  }

  return map
}

function createImage() {
  if (typeof wx !== 'undefined' && wx.createImage) return wx.createImage()
  return new Image()
}

function loadAll(onProgress, onDone) {
  const map = buildAssetMap()
  const images = {}
  const keys = Object.keys(map)
  const total = keys.length
  let loaded = 0
  let finished = false
  const complete = () => {
    loaded++
    if (onProgress) onProgress(loaded, total)
    if (loaded >= total && !finished) {
      finished = true
      if (onDone) onDone(images)
    }
  }
  for (const k of keys) {
    const img = createImage()
    images[k] = img
    img.onload = complete
    img.onerror = () => {
      console.warn('[assets] 加载失败: ' + map[k])
      complete()
    }
    img.src = map[k]
  }
  return { images, map }
}

module.exports = { UI_SKINS, DRAW_OFFSET, buildAssetMap, loadAll }
