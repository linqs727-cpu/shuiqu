// ============================================================
// 单元测试（Node.js 环境）
// 运行：node test.js
// ============================================================
const BoardManager = require('./src/board')
const HandManager = require('./src/hand')
const { simulateWater } = require('./src/water')
const { computeScore, finalizeThreeStars } = require('./src/score')
const { LEVELS, PIPES } = require('./src/config')

let pass = 0, fail = 0
function assert(cond, msg) {
  if (cond) { pass++; console.log('  ✅ ' + msg) }
  else      { fail++; console.log('  ❌ ' + msg) }
}

console.log('=== BoardManager 测试 ===')
const L1 = LEVELS[0]
const board = new BoardManager(L1)
assert(board.rows === 4 && board.cols === 4, '4×4 棋盘')
assert(board.countIrrigable() === 16, '16 个可灌溉格')
assert(board.isPlaceable(0, 0), '(0,0) 可铺设')

// 放置 + 撤销
const pipe = board.place(0, 0, 'P01', 'hand')
assert(pipe && board.getPipe(0, 0).pipeId === 'P01', '放置成功')
assert(board.place(0, 0, 'P02') === null, '已有组件不可覆盖')
const removed = board.remove(0, 0)
assert(removed && removed.pipeId === 'P01', '移除成功')

console.log('\n=== HandManager 测试 ===')
const hand = new HandManager(['P01','P02','P03','P04','P05'], 2)
assert(hand.current === 'P01', '当前=队列首')
assert(hand.preview.length === 3, '后三件预览')
hand.consume()
assert(hand.current === 'P02', 'consume 后当前顺延')
hand.unshift('P01')
assert(hand.current === 'P01', 'unshift 回到队首')
assert(hand.canDiscard, '可弃件')
hand.discard(); hand.discard()
assert(!hand.canDiscard, '两次后不可再弃')

console.log('\n=== WaterSimulator：4×4 标准解 ===')
const board2 = new BoardManager(L1)
for (const [r, c, pipeId] of L1.standardSolution) {
  const ok = board2.place(r, c, pipeId, 'test')
  assert(ok, `标准解放置 ${r},${c}=${pipeId}`)
}
const result = simulateWater(board2, L1.sourceEntry)
assert(result.total === 16, `total=16 (实际 ${result.total})`)
assert(result.irrigated === 16, `16/16 灌溉 (实际 ${result.irrigated})`)
assert(result.rate === 1, `rate=1 (实际 ${result.rate})`)
console.log(`  → visited ${result.visited.size} 格, rate ${(result.rate * 100).toFixed(1)}%`)

console.log('\n=== 水流入口不匹配 ===')
const board3 = new BoardManager(L1)
board3.place(0, 0, 'P02', 'test')  // 竖渠（N/S），没有 W 口
const result3 = simulateWater(board3, L1.sourceEntry)
assert(result3.irrigated === 0, `入口不匹配，0 灌溉 (实际 ${result3.irrigated})`)

console.log('\n=== 水流中断不影响其他管路 ===')
const board4 = new BoardManager(L1)
board4.place(0, 0, 'P01', 'test')
board4.place(0, 1, 'P01', 'test')
// (0,2) 空着，水流停了
board4.place(0, 3, 'P09', 'test')  // 左下弯 W/S
const result4 = simulateWater(board4, L1.sourceEntry)
// (0,0)P01 连 W→E，(0,1)P01 E→E，(0,2) 空的→(0,1) 只有 E 口没邻居，水到不了 (0,3)
assert(result4.visited.size === 2, `水只到前两格 (实际 visited=${result4.visited.size})`)

console.log('\n=== 结算计算 ===')
const timer = { baseSeconds: 54, threeStarSeconds: 37.8, speedRunSeconds: 21.6 }
const targets = { passRate: 0.6, thanksRate: 0.8, threeStarRate: 0.9 }
const score100 = computeScore({ irrigated: 16, total: 16, elapsed: 20, timer, targets })
assert(score100.rate === 1, 'rate=1')
assert(score100.stars >= 2, `100% 灌溉至少 2 星 (实际 ${score100.stars})`)
const score60 = computeScore({ irrigated: 10, total: 16, elapsed: 50, timer, targets })
assert(score60.stars === 1, `62.5% 灌溉 1 星 (实际 ${score60.stars})`)
const score50 = computeScore({ irrigated: 8, total: 16, elapsed: 54, timer, targets })
assert(score50.stars === 0, `50% 灌溉 0 星 (实际 ${score50.stars})`)

// 三星：100% + 快 + 挑战
let final = finalizeThreeStars(score100, true)
assert(final.stars === 3, `三星条件满足 (实际 ${final.stars})`)
final = finalizeThreeStars(score100, false)
assert(final.stars === 2, `挑战未达成降级 2 星 (实际 ${final.stars})`)

console.log(`\n=== 总计: ${pass} 通过, ${fail} 失败 ===`)
if (fail > 0) process.exit(1)
