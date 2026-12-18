# 水渠大作战 · 微信小游戏

> 修渠引水，灌溉良田  
> 复古 16-bit 田园像素风 · Canvas 2D + 原生 JavaScript

## 目录结构

```
shuiqu-game/
├── game.js              # 微信小游戏入口（主循环 + 触摸 + 状态机）
├── game.json            # 游戏配置（竖屏）
├── project.config.json  # 微信开发者工具项目配置
├── test.js              # Node.js 单元测试
├── src/
│   ├── config.js        # 管道/地形/关卡/角色/道具配置
│   ├── board.js         # BoardManager 棋盘管理
│   ├── water.js         # WaterSimulator 水流 BFS（纯函数）
│   ├── hand.js          # HandManager 手牌队列
│   ├── timer.js         # TimerManager 倒计时
│   ├── score.js         # ScoreManager 结算
│   └── render.js        # Renderer Canvas 像素风渲染
└── assets/
    ├── terrain/         # 树木/房子/蓄水池等（来自美术素材包）
    └── items/           # 6 种道具图标（来自美术素材包）
```

## 运行步骤

1. 下载 [微信开发者工具](https://developers.weixin.qq.com/miniprogram/dev/devtools/download.html)
2. 打开 → 导入项目 → 选择 `shuiqu-game/` 目录
3. AppID：填自己的，或点"测试号"用临时 AppID
4. 后端服务不选（纯前端小游戏）
5. 点击**编译** → 就能预览游戏了

## 单元测试（Node.js）

```bash
cd shuiqu-game
node test.js
```

预期输出：`39 通过, 0 失败`  
覆盖 BoardManager / HandManager / WaterSimulator / ScoreManager 的纯函数逻辑。

## 当前实现阶段

### ✅ 已完成（阶段 0 + 阶段 1）
- Canvas 2D 渲染引擎，750×1334 竖屏设计等比缩放
- 触摸输入（坐标换算、命中检测）
- 11 种固定方向管道（端口 bit mask：N=1 E=2 S=4 W=8）
- 关卡 1：4×4 棋盘 + 外部水池（西边 row=0）
- 手牌：当前 + 后 3 件预览，40 管固定队列
- 操作：点击放置 / 单步撤销 / 2 次免费弃件
- 水流 BFS：从水池入口匹配端口开始，无向匹配，环路 visited 去重
- 放水：一次性 2.5s 水流动画 + 结算弹窗
- 结算：灌溉率、星级（60%/80%/90%）、积分（灌溉分 600 + 时间分 200 + 速通分 120）
- 像素风 Canvas 绘制（蓝天 + 云 + 远山 + 草地 + 木栅栏 + 石框水池 + 泥土棋盘格 + 像素管道 + 通水动画）

### ⏳ 待完成（阶段 2+）
- 四位角色及技能（阿石爆破 / 阿十十字 / 阿实改道 / 阿市囤积）
- 六种道具（炸药 / 沙漏 / 锤子 / 推车 / 扳手 / 十字水管）
- 更多关卡（6×6、8×8）
- 首页 / 关卡选择 / 角色选择 / 角色详情
- 本地存档（关卡进度、星级、角色解锁）
- 角色语音气泡

### ⚠️ 素材缺失，用 Canvas 像素绘制占位
- 11 种管道 PNG → 用 drawPipe() 像素绘制
- 普通田地 / 石块 PNG → 用泥土渐变 + 方块
- 角色立绘 → 用 emoji 占位
- 按钮皮肤 → Canvas 木牌渐变

**后续补齐后替换 assets/ 下的文件即可，渲染层不依赖像素绘制。**

## 核心业务规则（已按开发说明最新版）

| 规则 | 实现位置 |
|---|---|
| 水渠必须从水池出水口开始（不要求闭环） | WaterSimulator 入口匹配 |
| 水池在棋盘外，不占田地格 | level.sourceEntry 独立配置 |
| 完全取消漏水点机制 | 无 leak 检测/标记/扣分代码 |
| 11 种固定方向管道，不能旋转 | PIPES 配置 + pipeId 不可变 |
| 单步撤销，不能无限回退 | lastPlacement 单字段 |
| 顶部只显示倒计时/角色/技能/道具 | HUD 绘制 |
| 底部材料与按钮同一行 | bottom-row 布局 |

## 技术要点

- 端口匹配用 bit mask（N=1 E=2 S=4 W=8），对向：S/W/N/E
- BFS 无副作用，输入相同必定得到相同结果（可脱离微信测试）
- Canvas 全局 `imageSmoothingEnabled = false` + CSS `image-rendering: pixelated`
- 缩放：设计 750×1334，实际 canvas 按屏幕 × pixelRatio，setTransform 等比缩放居中
- 触摸坐标：clientX × pixelRatio 转 Canvas 像素，逆矩阵转回设计坐标

## Git 提交说明

此目录独立于 miniapp-demo（Taro 小程序）项目，是全新的原生微信小游戏工程。
上游仓库：`https://github.com/linqs727-cpu/shuiqu.git`（待合并此目录）
