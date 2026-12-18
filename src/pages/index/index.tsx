import Taro from '@tarojs/taro'
import { Button, Image, Text, View } from '@tarojs/components'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { HIGHLIGHT_IMAGES, PIPE_IMAGES, TERRAIN_IMAGES, WATER_FRAMES } from '../../assets'
import { cellKey, getIrrigableTotal, getSpringOutletCell, getTerrainCell } from '../../game/board'
import levelJson from '../../game/levels/ch01_lv01.json'
import { PIPE_CONFIG } from '../../game/pipes'
import { calculateScore } from '../../game/score'
import { simulateWater } from '../../game/water'
import type { LevelData, PlacedPipe, UndoRecord } from '../../game/types'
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
  const [preview, setPreview] = useState(false)
  const [discardsLeft, setDiscardsLeft] = useState(2)
  const [finalResult, setFinalResult] = useState<ReturnType<typeof simulateWater> | null>(null)
  const [flowStep, setFlowStep] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [dragPosition, setDragPosition] = useState({ x: 0, y: 0 })
  // 单步撤销栈：只保留最近一次放置
  const [undoRecord, setUndoRecord] = useState<UndoRecord | null>(null)
  const longPressPreview = useRef(false)

  const currentPipe = queue[0] || null
  const liveResult = useMemo(() => simulateWater(level, pipes), [pipes])
  const displayResult = finalResult && (phase === 'flowing' || phase === 'result')
    ? finalResult
    : liveResult
  const displayRate = displayResult.irrigatedCells.length / irrigableTotal
  const elapsedSeconds = level.time.baseSeconds - timeLeft
  const score = finalResult ? calculateScore(level, finalResult, elapsedSeconds) : null
  const displayStars = useMemo(
    () => calculateScore(level, displayResult, elapsedSeconds).stars,
    [displayResult, elapsedSeconds]
  )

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
    setPreview(false)
    setDiscardsLeft(2)
    setFinalResult(null)
    setFlowStep(0)
    setDragging(false)
    setUndoRecord(null)
    longPressPreview.current = false
    setPhase(showIntro ? 'intro' : 'playing')
  }, [])

  const beginFlow = useCallback(() => {
    if (phase !== 'playing') return
    const result = simulateWater(level, pipes)
    setPreview(false)
    setFinalResult(result)
    setFlowStep(0)
    setPhase('flowing')
  }, [phase, pipes])

  useEffect(() => {
    if (phase !== 'playing' || preview) return
    const timer = setInterval(() => {
      setTimeLeft(value => Math.max(0, value - 1))
    }, 1000)
    return () => clearInterval(timer)
  }, [phase, preview])

  useEffect(() => {
    if (timeLeft === 0 && phase === 'playing' && !preview) beginFlow()
  }, [timeLeft, phase, preview, beginFlow])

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

  const handleWaterClick = () => {
    if (phase === 'flowing') {
      setPhase('result')
      return
    }
    beginFlow()
  }

  const placePipe = (row: number, col: number) => {
    if (phase !== 'playing' || preview) return
    if (!currentPipe) {
      showToast('手牌已用完')
      return
    }
    const terrain = getTerrainCell(level, row, col)
    const key = cellKey(row, col)
    if (!terrain.placeable) {
      showToast('这个地块不能铺管')
      return
    }
    if (pipes[key]) {
      showToast('每格只能放一个组件')
      return
    }

    setPipes(previous => ({
      ...previous,
      [key]: { row, col, pipeId: currentPipe, source: 'player' }
    }))
    setQueue(previous => previous.slice(1))
    // 记录可撤销
    setUndoRecord({ row, col, pipeId: currentPipe })
  }

  const handleUndo = () => {
    if (phase !== 'playing' || preview) return
    if (!undoRecord) {
      showToast('暂无可撤销的放置')
      return
    }
    const key = cellKey(undoRecord.row, undoRecord.col)
    setPipes(previous => {
      const next = { ...previous }
      delete next[key]
      return next
    })
    setQueue(previous => [undoRecord.pipeId, ...previous])
    setUndoRecord(null)
  }

  const pickUpPipe = (key: string, pipe: PlacedPipe) => {
    if (phase !== 'playing' || preview) return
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
    setUndoRecord(null) // 拾回后撤销链断开
  }

  const handleCellClick = (row: number, col: number) => {
    const key = cellKey(row, col)
    const pipe = pipes[key]
    if (pipe) pickUpPipe(key, pipe)
    else placePipe(row, col)
  }

  const discardCurrent = () => {
    if (phase !== 'playing' || preview) return
    if (!currentPipe) {
      showToast('没有可弃置组件')
      return
    }
    if (discardsLeft <= 0) {
      showToast('免费弃件次数已用完')
      return
    }
    setQueue(previous => previous.slice(1))
    setDiscardsLeft(value => value - 1)
  }

  const handleDragStart = (event: any) => {
    if (!currentPipe || phase !== 'playing' || preview) return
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

  // 检查水池出水口匹配——提示
  const springOutlet = getSpringOutletCell(level)
  const springOutletPipe = springOutlet ? pipes[cellKey(springOutlet.row, springOutlet.col)] : null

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
          {cellLeaks.map(leak => (
            <View className={`leak-marker port-${leak.port.toLowerCase()}`} key={leak.port}>
              <Text>!</Text>
            </View>
          ))}
        </View>
      )
    }
  }

  // 构建水池渲染：左侧水池（参考图）
  const springOnLeft = level.spring.side === 'left'

  return (
    <View className='game-page'>
      {/* 像素风背景：草地 */}
      <View className='scene-bg' />

      <View className='game-shell'>
        {/* === 顶部栏：倒计时 + 角色 + 技能 + 道具 === */}
        <View className='top-bar'>
          <View className='top-timer'>
            <Text className='top-timer-icon'>⏱</Text>
            <Text className={`top-timer-text${timeLeft <= 10 && phase === 'playing' ? ' urgent' : ''}`}>
              {formatTime(timeLeft)}
            </Text>
          </View>
          <View className='top-avatar'>
            <Text className='top-avatar-text'>👨‍🌾</Text>
            <Text className='top-avatar-badge'>1</Text>
          </View>
          <View className='top-icon-skill'>
            <Text className='top-icon-text'>🌟</Text>
            <Text className='top-icon-label'>技能</Text>
          </View>
          <View className='top-icon-item'>
            <Text className='top-icon-text'>🎒</Text>
            <Text className='top-icon-label'>道具</Text>
          </View>
        </View>

        {/* === 棋盘区域：水池 + 田地 === */}
        <View className='board-area'>
          {springOnLeft && (
            <View className='spring-deco spring-left'>
              <View className='spring-pool'>
                <View className='spring-water' />
                <View className='spring-outlet' />
              </View>
            </View>
          )}

          <View className='board-frame'>
            <View
              id='game-board'
              className='game-board'
              style={{ gridTemplateColumns: `repeat(${level.cols}, 1fr)` }}
            >
              {cells}
            </View>
          </View>
        </View>

        {/* 底部提示：水池出水口状态 */}
        {phase === 'playing' && (
          <View className='spring-tip'>
            {springOutlet && !springOutletPipe
              ? <Text>从左侧水池出水口开始铺管 → 第一列第 {springOutlet.row + 1} 行</Text>
              : springOutletPipe && !liveResult.startConnected
                ? <Text className='spring-tip-warn'>出水口方向不匹配，水流不出！</Text>
                : <Text>已铺 {Object.keys(pipes).length} 格 · 灌溉 {liveResult.irrigatedCells.length}/{irrigableTotal}</Text>}
          </View>
        )}

        {/* === 底部：材料槽 + 按钮 同一行 === */}
        <View className='bottom-row'>
          {/* 材料槽 4 格 */}
          <View className='slots-row'>
            {[0, 1, 2, 3].map(offset => {
              const pipeId = queue[offset]
              const isCurrent = offset === 0
              return (
                <View
                  className={`slot-cell${isCurrent ? ' slot-current' : ''}${!pipeId ? ' slot-empty' : ''}`}
                  key={`${pipeId || 'empty'}-${offset}`}
                  onTouchStart={isCurrent ? handleDragStart : undefined}
                  onTouchMove={handleDragMove}
                  onTouchEnd={handleDragEnd}
                  onTouchCancel={handleDragEnd}
                >
                  {pipeId
                    ? <Image className='slot-img' src={PIPE_IMAGES[pipeId]} mode='scaleToFill' />
                    : <Text className='slot-placeholder'>—</Text>}
                </View>
              )
            })}
          </View>

          {/* 按钮区 3 个 */}
          <View className='buttons-row'>
            <Button
              className='btn-ghost'
              disabled={phase !== 'playing' || !undoRecord}
              onClick={handleUndo}
            >
              <Text className='btn-ghost-icon'>↶</Text>
              <Text className='btn-ghost-label'>撤销</Text>
            </Button>
            <Button
              className='btn-ghost'
              disabled={discardsLeft <= 0 || !currentPipe || phase !== 'playing'}
              onClick={discardCurrent}
            >
              <Text className='btn-ghost-icon'>🗑</Text>
              <Text className='btn-ghost-label'>弃件</Text>
            </Button>
            <Button
              className='btn-water'
              disabled={phase !== 'playing' && phase !== 'flowing'}
              onClick={handleWaterClick}
            >
              <Text className='btn-water-icon'>💧</Text>
              <Text className='btn-water-label'>{phase === 'flowing' ? '跳过' : '放水'}</Text>
            </Button>
          </View>
        </View>

        {dragging && currentPipe && (
          <View
            className='drag-ghost'
            style={{ left: `${dragPosition.x - 38}px`, top: `${dragPosition.y - 38}px` }}
          >
            <Image className='drag-ghost-image' src={PIPE_IMAGES[currentPipe]} mode='scaleToFill' />
          </View>
        )}
      </View>

      {/* === 介绍弹窗 === */}
      {phase === 'intro' && (
        <View className='modal-mask'>
          <View className='modal-card'>
            <Text className='modal-eyebrow'>第 {level.chapter} 章 · 第 {level.levelNumber} 关</Text>
            <Text className='modal-title'>{level.title}</Text>
            <Text className='modal-description'>{level.description}</Text>
            <View className='goal-grid'>
              <View className='goal-item'>
                <Text className='goal-value'>60%</Text>
                <Text className='goal-label'>通关目标</Text>
              </View>
              <View className='goal-item'>
                <Text className='goal-value'>{level.time.baseSeconds}s</Text>
                <Text className='goal-label'>施工时间</Text>
              </View>
              <View className='goal-item'>
                <Text className='goal-value'>零漏水</Text>
                <Text className='goal-label'>三星挑战</Text>
              </View>
            </View>
            <View className='tutorial-box'>
              <Text>1. 从左侧水池出水口（第一列）开始铺管</Text>
              <Text>2. 尽可能覆盖整片田地，不需要连回水池</Text>
              <Text>3. 点击空地放管，再点拾回；可撤销最近一次放置</Text>
            </View>
            <Button className='primary-button' onClick={() => setPhase('playing')}>开始修渠</Button>
          </View>
        </View>
      )}

      {/* === 结算弹窗 === */}
      {phase === 'result' && score && finalResult && (
        <View className='modal-mask'>
          <View className='modal-card'>
            <Text className='modal-eyebrow'>{score.success ? '施工完成' : '未达标'}</Text>
            <Text className='modal-title'>{score.success ? '活水进田啦' : '再调整一下'}</Text>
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
            <Button className='primary-button' onClick={() => resetGame(false)}>再修一次</Button>
            <Button className='text-button' onClick={() => resetGame(true)}>返回关卡说明</Button>
          </View>
        </View>
      )}
    </View>
  )
}
