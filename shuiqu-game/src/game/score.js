// ============================================================
// ScoreManager —— 灌溉率、星级与积分（纯函数）
// 灌溉分 = 灌溉率 × 600；时间分 = max(0,(基准-用时)/基准) × 200
// 速通分 = 用时 <= 基准×0.4 ? 120 : 0；奖励池连通 +80
// 总分 = max(0, round(灌溉+时间+速通+奖励池-道具扣分))
// ============================================================
const { TARGETS, TIME_RATIOS } = require('../config')

function computeScore({
  rate, elapsed, base, penalty = 0, challengePassed = true,
  bonusConnected = false, targets = TARGETS,
}) {
  const passed = rate >= targets.passRate
  const three = passed && rate >= targets.threeStarRate && elapsed <= base * TIME_RATIOS.threeStar && challengePassed
  const stars = !passed ? 0 : three ? 3 : (rate >= targets.thanksRate ? 2 : 1)
  const bonusPoints = bonusConnected ? 80 : 0
  const points = Math.max(0, Math.round(
    rate * 600 +
    Math.max(0, (base - elapsed) / base) * 200 +
    (elapsed <= base * TIME_RATIOS.speedRun ? 120 : 0) +
    bonusPoints -
    penalty
  ))
  return { passed, stars, points, bonusPoints }
}

function finalizeThreeStars(result, challengePassed) {
  if (!challengePassed && result.stars >= 3) {
    return { ...result, stars: 2, passed: result.passed }
  }
  return result
}

module.exports = { computeScore, finalizeThreeStars }
