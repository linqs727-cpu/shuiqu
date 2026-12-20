// ============================================================
// UIKit —— Canvas 绘制辅助（皮肤直绘 / 九宫格 / 文本 / 裁切）
// ============================================================
const { UI_SKINS, DRAW_OFFSET } = require('./assets')

const FONT_FAMILY = '"Microsoft YaHei","PingFang SC","Noto Sans SC",sans-serif'

function imgW(img) { return img ? (img.width || img.naturalWidth || 0) : 0 }
function imgH(img) { return img ? (img.height || img.naturalHeight || 0) : 0 }

function font(size, bold, family) {
  return (bold ? 'bold ' : '') + size + 'px ' + (family || FONT_FAMILY)
}

function setFont(ctx, size, bold, family) {
  ctx.font = font(size, bold, family)
}

function drawImg(ctx, img, x, y, w, h) {
  if (!img || !imgW(img)) return
  ctx.drawImage(img, x, y, w, h)
}

// 按皮肤原始尺寸绘制：logical 原点 (x,y)，PNG 从 (x-2,y-2) 起绘制
function drawSkin(ctx, images, key, x, y, opts) {
  const meta = UI_SKINS[key]
  const img = images['ui_' + key]
  if (!meta || !img || !imgW(img)) return
  const w = opts && opts.w != null ? opts.w : meta.logical[0]
  const h = opts && opts.h != null ? opts.h : meta.logical[1]
  ctx.save()
  if (opts && opts.alpha != null) ctx.globalAlpha *= opts.alpha
  if (w === meta.logical[0] && h === meta.logical[1]) {
    ctx.drawImage(img, x + DRAW_OFFSET[0], y + DRAW_OFFSET[1], meta.file[0], meta.file[1])
  } else {
    const dx = x + DRAW_OFFSET[0], dy = y + DRAW_OFFSET[1]
    const dw = w - DRAW_OFFSET[0] * 2, dh = h - DRAW_OFFSET[1] * 2
    drawNineSlice(ctx, img, dx, dy, dw, dh, 6)
  }
  ctx.restore()
}

function drawNineSlice(ctx, img, dx, dy, dw, dh, margin) {
  const sw = imgW(img), sh = imgH(img)
  if (!sw || !sh) return
  const m = Math.max(1, Math.min(margin, Math.floor(sw / 2), Math.floor(sh / 2)))
  const sx = [0, m, sw - m]
  const sy = [0, m, sh - m]
  const sW = [m, sw - 2 * m, m]
  const sH = [m, sh - 2 * m, m]
  const dW = [Math.min(m, dw), Math.max(0, dw - 2 * m), Math.min(m, dw)]
  const dH = [Math.min(m, dh), Math.max(0, dh - 2 * m), Math.min(m, dh)]
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      if (!sW[i] || !sH[j] || !dW[i] || !dH[j]) continue
      const ddx = dx + (i === 0 ? 0 : i === 1 ? dW[0] : dW[0] + dW[1])
      const ddy = dy + (j === 0 ? 0 : j === 1 ? dH[0] : dH[0] + dH[1])
      ctx.drawImage(img, sx[i], sy[j], sW[i], sH[j], ddx, ddy, dW[i], dH[j])
    }
  }
}

// object-fit: contain
function drawContain(ctx, img, x, y, w, h) {
  const iw = imgW(img), ih = imgH(img)
  if (!iw || !ih) return
  const scale = Math.min(w / iw, h / ih)
  const dw = Math.round(iw * scale), dh = Math.round(ih * scale)
  ctx.drawImage(img, Math.round(x + (w - dw) / 2), Math.round(y + (h - dh) / 2), dw, dh)
}

// object-fit: cover + object-position Y
function drawCover(ctx, img, x, y, w, h, posY) {
  const iw = imgW(img), ih = imgH(img)
  if (!iw || !ih) return
  const p = posY == null ? 0.5 : posY
  const scale = Math.max(w / iw, h / ih)
  const sw = w / scale, sh = h / scale
  const sx = (iw - sw) / 2
  const sy = (ih - sh) * p
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h)
}

function drawText(ctx, text, x, y, opts) {
  const o = opts || {}
  const size = o.size != null ? o.size : 12
  const bold = !!o.bold
  setFont(ctx, size, bold, o.family)
  ctx.textAlign = o.align || 'left'
  ctx.textBaseline = o.baseline || 'middle'
  if (o.shadow) {
    ctx.fillStyle = o.shadow.color || '#000'
    const sx = x + (o.shadow.x || 0), sy = y + (o.shadow.y || 0)
    if (o.maxWidth != null) ctx.fillText(text, sx, sy, o.maxWidth)
    else ctx.fillText(text, sx, sy)
  }
  ctx.fillStyle = o.color || '#fff'
  if (o.maxWidth != null) ctx.fillText(text, x, y, o.maxWidth)
  else ctx.fillText(text, x, y)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
}

function measureText(ctx, text, size, bold, family) {
  setFont(ctx, size, bold, family)
  return ctx.measureText(String(text)).width
}

// 逐字换行（中文为主，保留 ASCII 连写）
function wrapLines(ctx, text, maxWidth, size, bold, family) {
  setFont(ctx, size, bold, family)
  const lines = []
  let line = ''
  const str = String(text)
  let i = 0
  while (i < str.length) {
    // 取出一个词：连续的 ASCII 字符作为整体，其它字符逐字
    let token = str[i]
    if (/[A-Za-z0-9]/.test(token)) {
      let j = i + 1
      while (j < str.length && /[A-Za-z0-9]/.test(str[j])) j++
      token = str.slice(i, j)
      i = j
    } else {
      i++
    }
    if (token === '\n') { lines.push(line); line = ''; continue }
    if (line && ctx.measureText(line + token).width > maxWidth) {
      lines.push(line)
      line = token
    } else {
      line += token
    }
  }
  if (line || lines.length === 0) lines.push(line)
  return lines
}

// 水平居中带字距文本（用于“剩余时间”等 letter-spacing 文案）
function drawSpacedText(ctx, text, cx, y, opts, spacing) {
  const o = opts || {}
  setFont(ctx, o.size || 10, !!o.bold, o.family)
  ctx.textBaseline = o.baseline || 'middle'
  ctx.fillStyle = o.color || '#fff'
  const chars = Array.from(String(text))
  const sp = spacing == null ? 2 : spacing
  let total = 0
  const widths = []
  for (const ch of chars) {
    const w = ctx.measureText(ch).width
    widths.push(w)
    total += w
  }
  total += sp * Math.max(0, chars.length - 1)
  let x = cx - total / 2
  ctx.textAlign = 'left'
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], x, y)
    x += widths[i] + sp
  }
  ctx.textBaseline = 'alphabetic'
}

module.exports = {
  FONT_FAMILY, imgW, imgH, font, setFont,
  drawImg, drawSkin, drawNineSlice, drawContain, drawCover,
  drawText, measureText, wrapLines, drawSpacedText,
}
