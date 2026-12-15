import { getIrrigableTotal } from './board'
import { LevelData, ScoreResult, WaterResult } from './types'

export function calculateScore(level: LevelData, result: WaterResult, elapsedSeconds: number): ScoreResult {
  const totalCells = getIrrigableTotal(level)
  const irrigationRate = totalCells ? result.irrigatedCells.length / totalCells : 0
  const success = irrigationRate >= level.targets.passIrrigationRate
  const challengePassed = result.leaks.length === 0

  const irrigationScore = Math.round(irrigationRate * 600)
  const timeScore = Math.round(
    Math.max(0, (level.time.baseSeconds - elapsedSeconds) / level.time.baseSeconds) * 200
  )
  const constructionScore = Math.max(0, 100 - result.leaks.length * 15)
  const speedScore = elapsedSeconds <= level.time.speedRunSeconds ? 120 : 0
  const reservoirScore = result.reservoirConnected ? 80 : 0

  let stars = 0
  if (success) stars = 1
  if (irrigationRate >= level.targets.thanksIrrigationRate) stars = 2
  if (
    irrigationRate >= level.targets.threeStarIrrigationRate &&
    elapsedSeconds <= level.time.threeStarSeconds &&
    challengePassed
  ) {
    stars = 3
  }

  return {
    success,
    stars,
    irrigationRate,
    irrigationScore,
    timeScore,
    constructionScore,
    speedScore,
    challengePassed,
    total: irrigationScore + timeScore + constructionScore + speedScore + reservoirScore
  }
}
