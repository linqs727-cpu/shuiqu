import { getIrrigableTotal } from './board'
import { LevelData, ScoreResult, WaterResult } from './types'

export function calculateScore(level: LevelData, result: WaterResult, elapsedSeconds: number): ScoreResult {
  const totalCells = getIrrigableTotal(level)
  const irrigationRate = totalCells ? result.irrigatedCells.length / totalCells : 0

  // 起点必须连通才算"施工有效"；否则即便灌溉了也算失败
  const constructionValid = result.startConnected
  const effectiveRate = constructionValid ? irrigationRate : 0
  const success = effectiveRate >= level.targets.passIrrigationRate
  const challengePassed = result.leaks.length === 0

  const irrigationScore = Math.round(effectiveRate * 600)
  const timeScore = Math.round(
    Math.max(0, (level.time.baseSeconds - elapsedSeconds) / level.time.baseSeconds) * 200
  )
  const constructionScore = Math.max(0, 100 - result.leaks.length * 15)
  const speedScore = elapsedSeconds <= level.time.speedRunSeconds ? 120 : 0

  let stars = 0
  if (success) stars = 1
  if (effectiveRate >= level.targets.thanksIrrigationRate) stars = 2
  if (
    effectiveRate >= level.targets.threeStarIrrigationRate &&
    elapsedSeconds <= level.time.threeStarSeconds &&
    challengePassed
  ) {
    stars = 3
  }

  return {
    success,
    stars,
    irrigationRate: effectiveRate,
    irrigationScore,
    timeScore,
    constructionScore,
    speedScore,
    challengePassed,
    total: irrigationScore + timeScore + constructionScore + speedScore
  }
}
