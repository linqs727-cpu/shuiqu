// ============================================================
// ScoreManager —— 结算（灌溉率/星级/积分）
// ============================================================

function computeScore({ irrigated, total, elapsed, timer, targets, penalty = 0 }) {
  const rate = total === 0 ? 0 : irrigated / total

  const baseSeconds = timer.baseSeconds
  const threeStarSeconds = timer.threeStarSeconds
  const speedRunSeconds = timer.speedRunSeconds

  const irrigateScore = Math.round(rate * 600)
  const timeScore = Math.max(0, Math.round((baseSeconds - elapsed) / baseSeconds * 200))
  const speedScore = elapsed <= speedRunSeconds ? 120 : 0
  const totalScore = Math.max(0, irrigateScore + timeScore + speedScore - penalty)

  // 星级
  let stars = 0
  if (rate >= targets.passRate) stars = 1
  if (rate >= targets.thanksRate && elapsed <= threeStarSeconds) stars = 2
  // 三星还需要挑战——由 engine 传入 challengePassed
  return { rate, irrigateScore, timeScore, speedScore, totalScore, stars, elapsed }
}

function finalizeThreeStars(result, challengePassed) {
  const base = result.stars
  if (base >= 2 && challengePassed) return { ...result, stars: 3 }
  return { ...result, stars: Math.min(base, 2) }
}

module.exports = { computeScore, finalizeThreeStars }
