// ============================================================
// SoundManager —— 素材包 WAV 音效（微信 InnerAudioContext / 浏览器 Audio）
// 23 个音效 cue 来自 assets/audio/audio_manifest.json；无背景音乐；
// 设置中的 soundEnabled 控制全部音效；水流循环在胜利/失败/隐藏时停止。
// ============================================================
const { AUDIO_CONFIG } = require('./config')

const WATER_LOOP_VOLUME = 0.55

function createBackend() {
  if (typeof wx !== 'undefined' && wx.createInnerAudioContext) {
    try {
      // 短音效使用 4 路轮流复用的上下文；水流循环使用独立上下文，
      // 避免播放 flowStart/win/fail 时打断 water_loop，或水流停止影响结算音效。
      const pool = []
      for (let i = 0; i < 4; i++) pool.push(wx.createInnerAudioContext())
      let poolIndex = 0
      let loopCtx = null
      return {
        play(path, opts) {
          const o = opts || {}
          try {
            if (o.loop) {
              if (!loopCtx) loopCtx = wx.createInnerAudioContext()
              loopCtx.stop()
              loopCtx.src = path
              loopCtx.loop = true
              loopCtx.volume = o.volume != null ? o.volume : WATER_LOOP_VOLUME
              loopCtx.play()
              return true
            }
            const ctx = pool[poolIndex++ % pool.length]
            ctx.stop()
            ctx.src = path
            ctx.loop = false
            ctx.volume = o.volume != null ? o.volume : 1
            ctx.play()
            return true
          } catch (e) { return false }
        },
        stop() {
          if (!loopCtx) return
          try { loopCtx.stop() } catch (e) { /* ignore */ }
        },
      }
    } catch (e) { /* fall through to browser */ }
  }
  if (typeof Audio !== 'undefined') {
    let current = null
    return {
      play(path, opts) {
        if (opts && opts.loop) {
          if (current && current.__path === path && !current.paused) return true
          this.stop()
          current = new Audio(path)
          current.__path = path
          current.loop = true
          current.volume = WATER_LOOP_VOLUME
          const p = current.play()
          if (p && p.catch) p.catch(() => {})
          return true
        }
        const a = new Audio(path)
        a.volume = 0.85
        const p = a.play()
        if (p && p.catch) p.catch(() => {})
        return true
      },
      stop() {
        if (current) {
          try { current.pause(); current.currentTime = 0 } catch (e) { /* ignore */ }
          current = null
        }
      },
    }
  }
  // 测试/无音频环境：空后端
  const calls = []
  return {
    calls,
    play(path, opts) { calls.push({ path, opts: opts || {} }); return true },
    stop() { calls.push({ stop: true }) },
  }
}

class SoundManager {
  constructor(options = {}) {
    const cfg = options.config || AUDIO_CONFIG
    this.config = cfg
    this.cueMap = cfg.cueMap || {}
    this.enabled = options.enabled !== false
    this.backend = options.backend || createBackend()
    this.waterPlaying = false
    this.lastCue = null
  }

  setEnabled(enabled) {
    this.enabled = !!enabled
    if (!this.enabled) this.stopWaterLoop()
  }

  hasCue(cue) { return !!this.cueMap[cue] }

  play(cue) {
    if (!this.enabled) return false
    const path = this.cueMap[cue]
    if (!path) return false
    if (cue === 'water_loop') return this.startWaterLoop()
    this.lastCue = cue
    try { return this.backend.play(path, { loop: false }) } catch (e) { return false }
  }

  // 放水动画/结算期间循环播放素材包 water_loop.wav（结束、切后台、静音时停止）
  startWaterLoop() {
    if (!this.enabled) return false
    const path = this.cueMap.water_loop
    if (!path) return false
    if (this.waterPlaying) return true
    this.waterPlaying = true
    try {
      return this.backend.play(path, { loop: true, volume: WATER_LOOP_VOLUME })
    } catch (e) { return false }
  }

  stopWaterLoop() {
    if (!this.waterPlaying) return false
    this.waterPlaying = false
    try { this.backend.stop() } catch (e) { /* ignore */ }
    return true
  }

  // 消费 Session 事件队列
  handleEvents(events) {
    if (!events) return
    for (const ev of events) {
      if (!ev) continue
      if (ev.type === 'stopWater') { this.stopWaterLoop(); continue }
      if (ev.type === 'flowStart') {
        // 与 Demo 一致：放水起播提示音，并循环播放 water_loop.wav 跟随水流动画，结算时停止
        this.play('flowStart')
        this.startWaterLoop()
        continue
      }
      if (ev.type === 'win_1' || ev.type === 'win_2' || ev.type === 'win_3' || ev.type === 'fail') {
        this.stopWaterLoop()
      }
      this.play(ev.type)
    }
  }
}

module.exports = { SoundManager, createBackend }
