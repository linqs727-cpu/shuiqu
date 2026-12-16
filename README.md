# 水渠大作战 · 小程序 Demo

修渠引水、灌溉良田的像素风路径拼图游戏。本仓库是《水渠大作战》策划案的**可运行 Demo**，覆盖第一关核心玩法：铺管、拾回、弃件、预演、放水演出与结算。

技术栈：Taro 4 + React 18 + Webpack 5 + TypeScript，目标平台微信小程序，同时可编译 H5 预览。

---

## 1. 目录结构

```
miniapp-demo/
├── config/                     # Taro 编译配置
│   ├── index.ts                # 主配置（designWidth、outputRoot、平台插件）
│   ├── dev.ts
│   └── prod.ts
├── src/
│   ├── app.ts / app.config.ts  # 应用入口与路由
│   ├── app.scss                # 全局样式
│   ├── index.html              # H5 模板（必需，缺失则 build:h5 不产出 index.html）
│   ├── assets/
│   │   ├── index.ts            # 图片引用汇总（唯一出口，改图只改这里）
│   │   ├── terrain/            # 8 张地块图
│   │   ├── pipes/              # P1–P11 管道图（程序版，接口已对齐）
│   │   ├── water/              # 44 张水流推进帧（11 组件 × 4 帧）
│   │   └── highlights/         # 落位与接口高亮
│   ├── game/                   # 与渲染无关的纯逻辑
│   │   ├── types.ts            # 类型定义
│   │   ├── pipes.ts            # 11 种管道端口配置、方向常量
│   │   ├── board.ts            # 网格坐标、地形查询、可灌溉格统计
│   │   ├── water.ts            # BFS 水流模拟（通水/漏水/环去重）
│   │   ├── score.ts            # 灌溉率、星级、积分
│   │   └── levels/
│   │       └── ch01_lv01.json  # 演示关卡数据
│   └── pages/index/            # 游戏主界面（index.tsx + index.scss）
├── release/
│   └── 水渠大作战-单文件版.html   # 独立单页版，素材全部内联，双击即玩
├── tools/
│   ├── build-single-file.ps1   # 单文件版构建脚本（无第三方依赖）
│   └── single-file/
│       └── template.html       # 单文件版模板（含 __ASSET_JSON__ 占位符）
├── docs/                       # 策划与交付文档（原始资料，供规则核对）
│   ├── 水渠大作战_AI开发交付包/   # 需求、规则细则、UI 说明、关卡 JSON 规范、验收标准
│   └── 《水渠大作战》完整游戏规划（AI修订版）.docx
├── raw-assets/
│   └── 水渠素材包/              # 原始美术素材（约 29 MB），src/assets 由此整理而来
├── project.config.json         # 微信开发者工具项目配置
├── .npmrc                      # 项目级 npm 配置（国内镜像）
├── babel.config.js
├── tsconfig.json
└── package.json
```

---

## 2. 环境准备

| 项目 | 要求 |
| --- | --- |
| Node.js | 18 以上（开发使用 22.12.0 验证） |
| 包管理器 | npm（仓库内为 `package-lock.json`） |
| IDE | 微信开发者工具（仅真机/小程序预览时需要） |

仓库根目录已内置 `.npmrc`，`npm install` 会自动使用国内镜像：

```powershell
cd miniapp-demo
npm install
```

> 直接走默认源会非常慢（实测 13 分钟以上），才加了这条配置。如需临时切回官方源，用 `npm install --registry=https://registry.npmjs.org`。`.npmrc` 是项目级配置，不会影响你其他项目。

---

## 3. 常用命令

在 `miniapp-demo` 目录下执行：

| 命令 | 作用 | 状态 |
| --- | --- | --- |
| `npm run build:h5` | 编译 H5 产物到 `dist/h5/` | 已验证通过 |
| `npm run dev:h5` | H5 开发服务器（热更新），访问 `http://127.0.0.1:10086` | 已验证通过 |
| `npm run build:weapp` | 编译微信小程序到 `dist/weapp/` | 未验证 |
| `npm run dev:weapp` | 小程序持续编译（watch），配合开发者工具调试 | 未验证 |
| `npm run build:single` | 重建 `release/` 下的单文件版 HTML | 已验证通过 |

> **H5 产物的打开方式**：`dist/h5/` 是多文件结构，`index.html` 依赖同目录的 `js/`、`css/`、`static/`。直接双击未经实测，建议用任意静态服务器打开；如果只是想快速试玩，请直接用 `release/` 下的单文件版。

---

## 4. 在微信开发者工具中运行

```powershell
npm run build:weapp
```

1. 打开微信开发者工具 → 导入项目
2. 项目目录选择 `miniapp-demo`（**不是** `dist/weapp`）
3. `project.config.json` 已指定 `miniprogramRoot: dist/weapp/`，工具会自动加载产物
4. 当前 `appid` 为 `touristappid`（游客模式）。要真机预览或上传，需替换为你自己的小程序 AppID

---

## 5. 单文件版说明

`release/水渠大作战-单文件版.html` 是一个**独立实现**，不是 Taro 的构建产物：

- 67 张图片全部内联为 base64，零外部依赖，约 324 KB
- 直接用浏览器打开即可玩，支持桌面鼠标与手机触屏
- 玩法规则（端口配置、BFS 水流、计分、星级）与小程序版保持一致
- 为控制体积，地形图从 1024px 压缩到 64px（最近邻缩放，像素风无损）

因为资源已内联，这个文件的体积大部分是 base64。要改玩法逻辑，建议改 `tools/single-file/template.html`（逻辑与样式都在这里，`var ASSETS = {...}` 是资源占位处），然后重新构建：

```powershell
npm run build:single
# 等价于
powershell -ExecutionPolicy Bypass -File tools\build-single-file.ps1
```

脚本会把 `src/assets/` 下的素材重新内联并覆盖 `release/` 下的产物，可选参数：

| 参数 | 默认 | 说明 |
| --- | --- | --- |
| `-TerrainSize` | `64` | 地块缩放边长，调大更清晰但体积上升 |
| `-OutFile` | `release/水渠大作战-单文件版.html` | 自定义输出路径 |

实现说明：脚本用 Windows 自带的 `System.Drawing` 做最近邻缩放，**不依赖任何 npm 包**，因此不需要先 `npm install`。代价是仅支持 Windows PowerShell 5.1+。修改脚本时注意保持文件为 **UTF-8 with BOM**，否则 PowerShell 5.1 会按 GBK 解析中文导致语法错误。

---

## 6. 核心规则速查

### 管道端口（固定朝向，不可旋转）

| ID | 名称 | 端口 |
| --- | --- | --- |
| P01 | 横管 | E、W |
| P02 | 竖管 | N、S |
| P03 | 十字管 | N、E、S、W |
| P04 | T 缺北 | E、S、W |
| P05 | T 缺南 | N、E、W |
| P06 | T 缺西 | N、S、E |
| P07 | T 缺东 | N、S、W |
| P08 | 左上弯 | N、W |
| P09 | 左下弯 | S、W |
| P10 | 右上弯 | N、E |
| P11 | 右下弯 | S、E |

### 连通判定

相邻两格只有**双方端口互为反向**才连通（A 的 E 口 ↔ B 的 W 口）。端口朝向空格、边界或不可连接障碍即为**漏水点**，漏水不影响灌溉率，只扣施工分。

### 灌溉与星级

- 灌溉率 = 通水管道所在可灌溉格数 ÷ 关卡可灌溉格总数
- 通关 ≥ 60%，感谢画面 ≥ 80%
- 三星：≥ 90% + 用时 ≤ 三星时间 + 达成挑战词条
- 基准时间 = 30s + 可灌溉格数 × 1.5s；三星时间 = 基准 × 0.7；速通 = 基准 × 0.4

### 计分

```
总分 = 灌溉分(灌溉率 × 600)
     + 时间分(max(0,(基准-用时)/基准) × 200)
     + 施工分(100 - 漏水数 × 15，下限 0)
     + 速通分(用时 ≤ 速通阈值为 120，否则 0)
     + 蓄水池(连通 +80)
```

> **演示关卡采用的判定**：通水管道所在的田地块计入灌溉，空田不会被相邻水流直接灌溉。正式关卡若改为「相邻田地自动灌溉」，需调整 `src/game/water.ts` 中的灌溉统计。

---

## 7. 如何新增关卡

1. 在 `src/game/levels/` 新建 JSON，严格按 `ch01_lv01.json` 的结构填写
2. 关键字段：
   - `rows` / `cols`：棋盘尺寸
   - `spring`：泉眼坐标与出水端口
   - `terrain`：**只需列出非默认地块**，未列出的格子按可铺设、可灌溉的普通田地处理
   - `initialQueue`：手牌队列（数组顺序即抽取顺序）
   - `standardSolution`：标准解，用于验证关卡可解
3. 在 `src/pages/index/index.tsx` 顶部把 `levelJson` 的导入指向新文件

关卡渲染与逻辑完全由数据驱动，不需要改棋盘代码。

---

## 8. 已实现 / 未实现

**已实现**

- 4×4 演示关卡、8 类地块、11 种管道与 44 帧水流动画
- 点击/拖拽铺管、二次点击拾回、弃件（2 次）
- BFS 通水、环路去重、漏水检测、灌溉率实时预估
- 预演（免费 3 次，超出 5 秒冷却）、放水演出可跳过
- 倒计时与超时强制放水、暂停、重开
- 成功/失败结算、星级与分项得分

**未实现**

- 正式关卡的逐格地图与标准解（交付包未提供，当前为演示数据）
- 真实广告、线上排行榜、角色养成、云端存档
- 复活续玩、道具系统、章节流程
- 原生 Canvas 微信小游戏版本（当前为小程序页面形态）

---

## 9. Git 与网络注意事项

本机若开启代理（如 `127.0.0.1:7897`），Git 默认**不会**读取 Windows 系统代理，访问 GitHub 会超时。仓库已写入仓库级代理配置；在新环境 clone 时可用：

```powershell
git -c http.proxy=http://127.0.0.1:7897 clone <仓库地址>
```

关闭代理后记得清理配置，否则 Git 会连不上：

```powershell
git config --global --unset http.proxy
```

日常提交：

```powershell
git add .
git commit -m "feat: 说明本次改动"
git push
```

`node_modules/`、`dist/`、`.temp/` 已在 `.gitignore` 中排除，不要手动提交。
