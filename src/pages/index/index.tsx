import Taro from '@tarojs/taro'
import { Button, Image, Text, View } from '@tarojs/components'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { HIGHLIGHT_IMAGES, PIPE_IMAGES, TERRAIN_IMAGES, WATER_FRAMES } from '../../assets'
import { cellKey, getIrrigableTotal, getTerrainCell } from '../../game/board'
import levelJson from '../../game/levels/ch01_lv01.json'
import { PIPE_CONFIG } from '../../game/pipes'
import { calculateScore } from '../../game/score'
import { simulateWater } from '../../game/water'
import type { LevelData, PlacedPipe } from '../../game/types'
import './index.scss'

const level = levelJson as LevelData
const irrigableTotal = getIrrigableTotal(level)

type GamePhase = 'intro' | 'playing' | 'flowing' | 'result'

function createInitialPipes(): Record<string, PlacedPipe> {
  return level.preplacedPipes.reduce<Record<string, PlacedPipe>>((result, pipe) => {
    result[cellKey(pipe.row, pipe.col)] = { ...pipe }
    return result
  }, {})
}

function showToast(title: string) {
  Taro.showToast({ title, icon: 'none', duration: 1600 })
}

function formatTime(seconds: number) {
  const minutes = Math.floor(seconds / 60)
  const rest = seconds % 60
  return `${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`
}

export default function Index() {
  const [phase, setPhase] = useState<GamePhase>('intro')
  const [pipes, setPipes] = useState<Record<string, PlacedPipe>>(createInitialPipes)
  const [queue, setQueue] = useState([...level.initialQueue])
  const [timeLeft, setTimeLeft] = useState(level.time.baseSeconds)
  const [paused, setPaused] = useState(false)
  const [preview, setPreview] = useState(false)
  const [previewUses, setPreviewUses] = useState(0)
  const [previewReadyAt, setPreviewReadyAt] = useState(0)
  const [cooldownSeconds, setCooldownSeconds] = useState(0)
  const [discardsLeft, setDiscardsLeft] = useState(2)
  const [discarded, setDiscarded] = useState<string[]>([])
  const [finalResult, setFinalResult] = useState<ReturnType<typeof simulateWater> | null>(null)
  const [flowStep, setFlowStep] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [dragPosition, setDragPosition] = useState({ x: 0, y: 0 })
  const longPressPreview = useRef(false)

  const currentPipe = queue[0] || null
  const liveResult = useMemo(() => simulateWater(level, pipes), [pipes])
  const displayResult = finalResult && (phase === 'flowing' || phase === 'result')
    ? finalResult
    : liveResult
  const displayRate = displayResult.irrigatedCells.length / irrigableTotal
  const elapsedSeconds = level.time.baseSeconds - timeLeft
  const score = finalResult ? calculateScore(level, finalResult, elapsedSeconds) : null

  const visibleWaterKeys = useMemo(() => {
    if (preview) return new Set(liveResult.flowOrder)
    if (phase === 'result' && finalResult) return new Set(finalResult.flowOrder)
    if (phase === 'flowing' && finalResult) {
      return new Set(finalResult.flowOrder.slice(0, flowStep + 1))
    }
    return new Set<string>()
  }, [preview, liveResult, phase, finalResult, flowStep])

  const visibleLeaks = preview
    ? liveResult.leaks
    : (phase === 'flowing' || phase === 'result') && finalResult
      ? finalResult.leaks.filter(leak =>
        phase === 'result' ||
        visibleWaterKeys.has(cellKey(leak.row, leak.col)) ||
        (leak.row === level.spring.row && leak.col === level.spring.col)
      )
      : []
  const waterFrame = phase === 'flowing' ? flowStep % 4 : 3

  const resetGame = useCallback((showIntro = false) => {
    setPipes(createInitialPipes())
    setQueue([...level.initialQueue])
    setTimeLeft(level.time.baseSeconds)
    setPaused(false)
    setPreview(false)
    setPreviewUses(0)
    setPreviewReadyAt(0)
    setCooldownSeconds(0)
    setDiscardsLeft(2)
    setDiscarded([])
    setFinalResult(null)
    setFlowStep(0)
    setDragging(false)
    longPressPreview.current = false
    setPhase(showIntro ? 'intro' : 'playing')
  }, [])

  const beginFlow = useCallback(() => {
    if (phase !== 'playing') return
    const result = simulateWater(level, pipes)
    setPreview(false)
    setPaused(false)
    setFinalResult(result)
    setFlowStep(0)
    setPhase('flowing')
  }, [phase, pipes])

  useEffect(() => {
    if (phase !== 'playing' || paused || preview) return
    const timer = setInterval(() => {
      setTimeLeft(value => Math.max(0, value - 1))
    }, 1000)
    return () => clearInterval(timer)
  }, [phase, paused, preview])

  useEffect(() => {
    if (timeLeft === 0 && phase === 'playing' && !paused && !preview) beginFlow()
  }, [timeLeft, phase, paused, preview, beginFlow])

  useEffect(() => {
    if (phase !== 'flowing') return
    const timer = setInterval(() => setFlowStep(step => step + 1), 140)
    return () => clearInterval(timer)
  }, [phase])

  useEffect(() => {
    if (
      phase === 'flowing' &&
      finalResult &&
      flowStep >= Math.max(14, finalResult.flowOrder.length + 4)
    ) {
      setPhase('result')
    }
  }, [phase, finalResult, flowStep])

  useEffect(() => {
    if (!previewReadyAt) return
    const timer = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((previewReadyAt - Date.now()) / 1000))
      setCooldownSeconds(remaining)
      if (remaining === 0) setPreviewReadyAt(0)
    }, 250)
    return () => clearInterval(timer)
  }, [previewReadyAt])

  const startPreview = (fromLongPress = false) => {
    if (phase !== 'playing' || paused || preview) return
    if (previewUses >= 3 && Date.now() < previewReadyAt) {
      const remaining = Math.max(1, Math.ceil((previewReadyAt - Date.now()) / 1000))
      showToast(`预演冷却中，还需 ${remaining} 秒`)
      return
    }
    if (previewUses >= 2) setPreviewReadyAt(Date.now() + 5000)
    setPreviewUses(value => value + 1)
    longPressPreview.current = fromLongPress
    setPreview(true)
  }

  const stopLongPressPreview = () => {
    if (!longPressPreview.current) return
    setPreview(false)
    setTimeout(() => {
      longPressPreview.current = false
    }, 300)
  }

  const handleWaterClick = () => {
    if (phase === 'flowing') {
      setPhase('result')
      return
    }
    if (longPressPreview.current) {
      longPressPreview.current = false
      return
    }
    beginFlow()
  }

  const placePipe = (row: number, col: number) => {
    if (phase !== 'playing' || paused || preview) return
    if (!currentPipe) {
      showToast('手牌已用完，可拾回已铺组件')
      return
    }
    const terrain = getTerrainCell(level, row, col)
    const key = cellKey(row, col)
    if (!terrain.placeable) {
      showToast(terrain.type === 'spring' ? '泉眼不可覆盖' : '这个地块不能铺管')
      return
    }
    if (pipes[key]) {
      showToast('每格只能放置一个组件')
      return
    }

    setPipes(previous => ({
      ...previous,
      [key]: { row, col, pipeId: currentPipe, source: 'player' }
    }))
    setQueue(previous => previous.slice(1))
  }

  const pickUpPipe = (key: string, pipe: PlacedPipe) => {
    if (phase !== 'playing' || paused || preview) return
    if (pipe.source !== 'player') {
      showToast('预置组件不可拾回')
      return
    }
    setPipes(previous => {
      const next = { ...previous }
      delete next[key]
      return next
    })
    setQueue(previous => [pipe.pipeId, ...previous])
  }

  const handleCellClick = (row: number, col: number) => {
    const key = cellKey(row, col)
    const pipe = pipes[key]
    if (pipe) pickUpPipe(key, pipe)
    else placePipe(row, col)
  }

  const discardCurrent = () => {
    if (phase !== 'playing' || paused || preview) return
    if (!currentPipe) {
      showToast('当前没有可弃置组件')
      return
    }
    if (discardsLeft <= 0) {
      showToast('本关免费弃件次数已用完')
      return
    }
    setDiscarded(previous => [...previous, currentPipe])
    setQueue(previous => previous.slice(1))
    setDiscardsLeft(value => value - 1)
  }

  const handleDragStart = (event: any) => {
    if (!currentPipe || phase !== 'playing' || paused || preview) return
    const touch = event.touches?.[0]
    if (!touch) return
    event.stopPropagation?.()
    setDragging(true)
    setDragPosition({ x: touch.clientX, y: touch.clientY })
  }

  const handleDragMove = (event: any) => {
    if (!dragging) return
    const touch = event.touches?.[0]
    if (!touch) return
    event.preventDefault?.()
    setDragPosition({ x: touch.clientX, y: touch.clientY })
  }

  const handleDragEnd = (event: any) => {
    if (!dragging) return
    const touch = event.changedTouches?.[0]
    setDragging(false)
    if (!touch) return

    Taro.createSelectorQuery()
      .select('#game-board')
      .boundingClientRect()
      .exec(result => {
        const rect = result?.[0]
        if (!rect) return
        const col = Math.floor((touch.clientX - rect.left) / (rect.width / level.cols))
        const row = Math.floor((touch.clientY - rect.top) / (rect.height / level.rows))
        if (row >= 0 && row < level.rows && col >= 0 && col < level.cols) {
          placePipe(row, col)
        } else {
          showToast('请将管道放入田地')
        }
      })
  }

  const cells = []
  for (let row = 0; row < level.rows; row += 1) {
    for (let col = 0; col < level.cols; col += 1) {
      const key = cellKey(row, col)
      const terrain = getTerrainCell(level, row, col)
      const pipe = pipes[key]
      const hasWater = visibleWaterKeys.has(key)
      const terrainImage = hasWater
        ? phase === 'result'
          ? TERRAIN_IMAGES.irrigated
          : TERRAIN_IMAGES.wet
        : TERRAIN_IMAGES[terrain.type as keyof typeof TERRAIN_IMAGES] || TERRAIN_IMAGES.farmland
      const cellLeaks = visibleLeaks.filter(leak => leak.row === row && leak.col === col)
      const isSpring = terrain.type === 'spring'

      cells.push(
        <View
          className={`board-cell${pipe ? ' has-pipe' : ''}${hasWater ? ' has-water' : ''}`}
          key={key}
          onClick={() => handleCellClick(row, col)}
        >
          <Image className='terrain-image' src={terrainImage} mode='scaleToFill' />
          {pipe && (
            <Image className='pipe-image' src={PIPE_IMAGES[pipe.pipeId]} mode='scaleToFill' />
          )}
          {pipe && hasWater && (
            <Image
              className='water-image'
              src={WATER_FRAMES[pipe.pipeId][waterFrame]}
              mode='scaleToFill'
            />
          )}
          {dragging && !pipe && terrain.placeable && (
            <Image className='highlight-image' src={HIGHLIGHT_IMAGES.available} mode='scaleToFill' />
          )}
          {isSpring && level.spring.outPorts.map(port => (
            <View className={`spring-port port-${port.toLowerCase()}`} key={port} />
          ))}
          {cellLeaks.map(leak => (
            <View className={`leak-marker port-${leak.port.toLowerCase()}`} key={leak.port}>
              <Text>!</Text>
            </View>
          ))}
        </View>
      )
    }
  }

  return (
    <View className='game-page'>
      <View className='game-shell'>
        <View className='game-header'>
          <View>
            <View className='brand-row'>
              <Text className='brand-title'>水渠大作战</Text>
              <Text className='demo-badge'>DEMO</Text>
            </View>
            <Text className='level-title'>第一章 · {level.title}</Text>
          </View>
          {phase === 'playing' && (
            <Button className='pause-button' onClick={() => setPaused(true)}>暂停</Button>
          )}
        </View>

        <View className='hud-panel'>
          <View className='timer-block'>
            <Text className='hud-caption'>剩余时间</Text>
            <Text className={`timer-value${timeLeft <= 10 && phase === 'playing' ? ' is-urgent' : ''}`}>
              {formatTime(timeLeft)}
            </Text>
          </View>
          <View className='rate-block'>
            <View className='rate-heading'>
              <Text className='hud-caption'>{phase === 'result' ? '实际灌溉率' : '预计灌溉率'}</Text>
              <Text className='rate-value'>{Math.round(displayRate * 100)}%</Text>
            </View>
            <View className='progress-track'>
              <View className='progress-fill' style={{ width: `${Math.min(100, displayRate * 100)}%` }} />
              <View className='progress-mark mark-sixty' />
              <View className='progress-mark mark-eighty' />
              <View className='progress-mark mark-ninety' />
            </View>
            <View className='progress-labels'>
              <Text>60 通关</Text>
              <Text>80 感谢</Text>
              <Text>90 三星</Text>
            </View>
          </View>
        </View>

        <View className='challenge-bar'>
          <Text className='challenge-label'>三星挑战</Text>
          <Text className='challenge-name'>{level.challenge.label}</Text>
          <Text className='challenge-status'>
            {displayResult.leaks.length === 0 ? '当前无漏水' : `当前 ${displayResult.leaks.length} 处漏水`}
          </Text>
        </View>

        <View className='board-frame'>
          <View
            id='game-board'
            className='game-board'
            style={{ gridTemplateColumns: `repeat(${level.cols}, 1fr)` }}
          >
            {cells}
          </View>
          <View className='board-corner corner-nw' />
          <View className='board-corner corner-ne' />
          <View className='board-corner corner-sw' />
          <View className='board-corner corner-se' />
        </View>

        {preview && (
          <View className='preview-banner'>
            <View className='preview-dot' />
            <Text>预演中 · 灌溉 {liveResult.irrigatedCells.length}/{irrigableTotal} 格 · 漏水 {liveResult.leaks.length} 处 · 计时暂停</Text>
          </View>
        )}
        {phase === 'flowing' && (
          <View className='preview-banner is-flowing'>
            <View className='preview-dot' />
            <Text>泉水正在沿渠道推进，可点击放水按钮跳过</Text>
          </View>
        )}

        <View className='hand-panel'>
          <View className='hand-heading'>
            <Text className='hand-title'>施工组件</Text>
            <Text className='hand-rule'>固定朝向 · 不可旋转</Text>
          </View>
          <View className='hand-content'>
            <View className='current-section'>
              <Text className='section-caption'>当前手牌</Text>
              <View
                className={`current-pipe${dragging ? ' is-dragging' : ''}`}
                onTouchStart={handleDragStart}
                onTouchMove={handleDragMove}
                onTouchEnd={handleDragEnd}
                onTouchCancel={handleDragEnd}
              >
                {currentPipe
                  ? <Image src={PIPE_IMAGES[currentPipe]} mode='scaleToFill' />
                  : <Text className='empty-hand'>已用完</Text>}
              </View>
              <Text className='pipe-name'>{currentPipe ? PIPE_CONFIG[currentPipe].name : '可拾回组件'}</Text>
            </View>
            <View className='queue-section'>
              <Text className='section-caption'>后续组件</Text>
              <View className='next-pipes'>
                {[1, 2, 3].map((offset, index) => {
                  const pipeId = queue[offset]
                  return (
                    <View className='next-pipe' key={`${pipeId || 'empty'}-${offset}`}>
                      <Text className='queue-number'>{index + 1}</Text>
                      {pipeId
                        ? <Image src={PIPE_IMAGES[pipeId]} mode='scaleToFill' />
                        : <View className='empty-next' />}
                    </View>
                  )
                })}
              </View>
            </View>
          </View>

          <View className='action-row'>
            <Button
              className='action-button discard-button'
              disabled={discardsLeft <= 0 || !currentPipe || phase !== 'playing'}
              onClick={discardCurrent}
            >
              弃件 {discardsLeft}
            </Button>
            <Button
              className={`action-button preview-button${preview ? ' is-active' : ''}`}
              disabled={phase !== 'playing'}
              onClick={() => preview ? setPreview(false) : startPreview(false)}
            >
              {preview ? '关闭预演' : cooldownSeconds > 0 ? `冷却 ${cooldownSeconds}s` : `预演 ${Math.max(0, 3 - previewUses)}`}
            </Button>
            <Button
              className='action-button water-button'
              disabled={phase !== 'playing' && phase !== 'flowing'}
              onClick={handleWaterClick}
              onLongPress={() => startPreview(true)}
              onTouchEnd={stopLongPressPreview}
              onTouchCancel={stopLongPressPreview}
            >
              {phase === 'flowing' ? '跳过演出' : '放水'}
            </Button>
          </View>
          <Text className='operation-tip'>点击空地放置 · 再点自铺件拾回 · 长按放水键预演</Text>
        </View>

        <View className='footer-note'>
          <Text>演示关卡 · 弃牌堆 {discarded.length} · 已铺 {Object.keys(pipes).length}/{irrigableTotal}</Text>
        </View>
      </View>

      {dragging && currentPipe && (
        <View
          className='drag-ghost'
          style={{ left: `${dragPosition.x - 38}px`, top: `${dragPosition.y - 38}px` }}
        >
          <Image src={PIPE_IMAGES[currentPipe]} mode='scaleToFill' />
        </View>
      )}

      {phase === 'intro' && (
        <View className='modal-mask'>
          <View className='modal-card intro-card'>
            <Text className='modal-eyebrow'>村民委托 · 第一章第一关</Text>
            <Text className='modal-title'>{level.title}</Text>
            <Text className='modal-description'>{level.description}</Text>
            <View className='goal-grid'>
              <View className='goal-item'>
                <Text className='goal-value'>60%</Text>
                <Text className='goal-label'>通关目标</Text>
              </View>
              <View className='goal-item'>
                <Text className='goal-value'>53 秒</Text>
                <Text className='goal-label'>施工时间</Text>
              </View>
              <View className='goal-item'>
                <Text className='goal-value'>零漏水</Text>
                <Text className='goal-label'>三星挑战</Text>
              </View>
            </View>
            <View className='tutorial-box'>
              <Text>1. 点击空地，或把当前组件拖入田地</Text>
              <Text>2. 再点自铺组件可拾回，朝向不可旋转</Text>
              <Text>3. 长按放水键预演，短按正式放水</Text>
            </View>
            <Button className='primary-button' onClick={() => setPhase('playing')}>开始修渠</Button>
            <Text className='modal-footnote'>演示关卡 · 正式关卡数据可后续替换</Text>
          </View>
        </View>
      )}

      {paused && (
        <View className='modal-mask'>
          <View className='modal-card compact-card'>
            <Text className='modal-eyebrow'>施工已暂停</Text>
            <Text className='modal-title'>歇一会儿</Text>
            <Text className='modal-description'>倒计时与棋盘操作均已暂停。</Text>
            <Button className='primary-button' onClick={() => setPaused(false)}>继续修渠</Button>
            <Button className='secondary-button' onClick={() => resetGame(false)}>重新开始</Button>
            <Button className='text-button' onClick={() => resetGame(true)}>返回关卡说明</Button>
          </View>
        </View>
      )}

      {phase === 'result' && score && finalResult && (
        <View className='modal-mask'>
          <View className='modal-card result-card'>
            <Text className='modal-eyebrow'>{score.success ? '村民验收通过' : '本次施工未达标'}</Text>
            <Text className='modal-title'>{score.success ? '活水进田啦' : '再调整一下渠道'}</Text>
            <View className='stars-row'>
              {[0, 1, 2].map(index => (
                <Text className={`star${index < score.stars ? ' is-earned' : ''}`} key={index}>★</Text>
              ))}
            </View>
            <View className='result-rate'>
              <Text className='result-rate-value'>{Math.round(score.irrigationRate * 100)}</Text>
              <Text className='result-rate-unit'>%</Text>
            </View>
            <Text className='result-summary'>
              灌溉 {finalResult.irrigatedCells.length}/{irrigableTotal} 格 · 漏水 {finalResult.leaks.length} 处
            </Text>
            <View className='score-list'>
              <View><Text>灌溉分</Text><Text>+{score.irrigationScore}</Text></View>
              <View><Text>时间分</Text><Text>+{score.timeScore}</Text></View>
              <View><Text>施工分</Text><Text>+{score.constructionScore}</Text></View>
              <View><Text>速通分</Text><Text>+{score.speedScore}</Text></View>
              <View className='score-total'><Text>本关得分</Text><Text>{score.total}</Text></View>
            </View>
            {!score.success && (
              <Text className='result-tip'>提示：泉眼右侧与下侧都需要接入匹配端口。</Text>
            )}
            <Button className='primary-button' onClick={() => resetGame(false)}>再修一次</Button>
            <Button className='text-button' onClick={() => resetGame(true)}>返回关卡说明</Button>
          </View>
        </View>
      )}
    </View>
  )
}
