// ============================================================
// SaveManager —— 本地经济/进度存档（schemaVersion 3）
// v3 新增：每日广告/复活/补给计数、广告日期、全屏/插屏时间戳、连续失败保护、
//          标准/最佳成绩记录、音效与减少动效、introSeen、扩展检查点
// Demo 与正式存档键隔离；旧 v2 存档可迁移（normalizeMeta 负责归一化）
// ============================================================
const { RUNTIME } = require('../config')
const { defaultMeta, normalizeMeta, saveKeyForMode, legacySaveKeyForMode } = require('./session')

const SAVE_KEY = 'shuiqu_battle_save_v3'
const TEST_SAVE_KEY = 'shuiqu_battle_save_v3_demo'
const LEGACY_SAVE_KEY = 'shuiqu_battle_save_v2'
const LEGACY_TEST_SAVE_KEY = 'shuiqu_battle_save_v2_demo'

function activeSaveKey(mode = RUNTIME.buildMode) {
  return saveKeyForMode(mode)
}
function legacySaveKey(mode = RUNTIME.buildMode) {
  return legacySaveKeyForMode(mode)
}

function memoryStorage() {
  const data = {}
  return {
    get(k) { return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null },
    set(k, v) { data[k] = v },
  }
}

function createStorage() {
  if (typeof wx !== 'undefined' && typeof wx.getStorageSync === 'function' && typeof wx.setStorageSync === 'function') {
    return {
      get(k) {
        try {
          const v = wx.getStorageSync(k)
          return v === '' || v == null ? null : v
        } catch (e) { return null }
      },
      set(k, v) {
        try { wx.setStorageSync(k, v) } catch (e) { /* 存储失败不影响主流程 */ }
      },
    }
  }
  if (typeof localStorage !== 'undefined') {
    return {
      get(k) {
        try {
          const s = localStorage.getItem(k)
          return s ? JSON.parse(s) : null
        } catch (e) { return null }
      },
      set(k, v) {
        try { localStorage.setItem(k, JSON.stringify(v)) } catch (e) { /* ignore */ }
      },
    }
  }
  return memoryStorage()
}

function loadMeta(storage, key, mode) {
  const st = storage || createStorage()
  const k = key || activeSaveKey(mode)
  let raw = st.get(k)
  // v3 不存在时尝试迁移同模式 v2；测试/正式互不读取
  if (!raw && !key) {
    const legacy = st.get(legacySaveKey(mode))
    if (legacy) raw = legacy
  }
  if (!raw) return defaultMeta()
  return normalizeMeta(raw)
}

function saveMeta(meta, storage, key, mode) {
  const st = storage || createStorage()
  st.set(key || activeSaveKey(mode), normalizeMeta(meta))
}

module.exports = {
  SAVE_KEY, TEST_SAVE_KEY, LEGACY_SAVE_KEY, LEGACY_TEST_SAVE_KEY,
  activeSaveKey, legacySaveKey, memoryStorage, createStorage, loadMeta, saveMeta,
}
