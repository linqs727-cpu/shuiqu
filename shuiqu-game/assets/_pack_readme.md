# 《水渠大作战》最新版独立素材与音效包（2026-12-20 · Demo 第17版）

本包用于忠实移植用户已经确认的原创像素小游戏。**不是全新的画风、不是截图套壳**。与同版本开发说明、可玩 HTML 配套。请先读下面的文件：

1. reference/AI_development_latest.md（外部最新开发说明的同版副本）：唯一业务规则依据。先读第2、3、7、8、9、12、14、16节。HTML 与正式目标价格等配置差异已明确，不可擅自混用。
2. asset_manifest.json：路径、坐标、管件mask、帧、原图映射、按钮三态/图标、音效 cue 及尺寸。
3. layout_reference.json：4/6/8方格及外部水源布局、村庄热点比例坐标、四材料和两个操作按钮、场景内剧情框。
4. reference/demo_latest.html、reference/demo_latest_css.css：第17版原型及原样 CSS，直接浏览器验证（首次点击后声效可播放）。
5. reference/asset_catalog.png、button_catalog.png、village_layout_390.png、game_layout_390x845.png：最新美术/界面重组预览，非浏览器真机截图。实际布局按 HTML 抽取的 CSS、坐标及安全区适配。

## 目录结构与接入

| 目录 | 内容与用法 |
|---|---|
| assets/characters | 4名角色透明 PNG：ashi / aten / areal / amarket，实际嵌入第17版的原图 |
| assets/items | 七种道具及阿市暂存图；compass 为当前 Demo 独立指南针，wrench 用作改向器 |
| assets/terrain | 用户实际树木/房屋/泉眼/水池/干裂/高地等图，普通地形与装饰 |
| assets/scenes | 4×4、6×6、8×8 原场景，每关 260×264 / 260×396 画布，base/landscape/board_terrain/frame/water_source 独立层 |
| assets/scenes/village | village_dry.png / village_irrigated.png，320×500 无 UI 纯场景；首关前干旱，通关后变绿 |
| assets/tiles | 22/30/45px 干/湿田地及各种障碍，texture atlas |
| assets/pipes | 11种mask管件的22、30、45、64px 干态、湿态、水流帧条，40px 手牌图 |
| assets/ui/buttons | wood/green/water/gold/discard/locked 六主题 × normal/pressed/disabled 三态 18个独立按钮皮肤（100×48，逻辑96×44），透明边距/九宫格；通用皮肤，不带文字 |
| assets/ui/icons | 25款当前 Demo 原始18×18像素图标 + 两款声音开关图标；教学↶及星级符号。discard_icon/water_icon 路径兼容新版图标，不能恢复旧撤销按钮 |
| assets/ui | 原型不变的 HUD、手牌槽、角色/技能/道具框、弹窗面板，新款按钮兼容尺寸，last_pipe_corners（四角状态图） |
| assets/audio | 23个独立 PCM WAV（22个短音 + 循环流水），audio_manifest.json；不用 Web Audio 也可接原生小游戏音频管理器 |
| render | 原棋盘 demo_scene_renderer.js，最新村庄 village_renderer.js（Canvas 无 DOM），HTML 音效合成参考 audio_synth_reference.js（H5 参考、非原生直接模块） |
| reference | 同版 HTML/文档/CSS、demo_levels.json三关配置及示例、demo_runtime_config.json 演示/正式目标配置、声音 schedule、各参考图、当前素材映射 |
| file_index.json | 包内文件路径/字节数/SHA-256，方便验证交付一致性 |

### 此次新增与删除

- 新增干旱/灌溉村庄实景、场景热点/任务木牌布局、原样绘制模块。对话框叠加在村庄场景内底部，不添加到页面下方。
- 更新配色和按钮皮肤、独立像素图标，去除旧的底部撤销按钮及旧三操作按钮布局图，仅保留首关教学撤回符号与后续普通四角。弃件和放水显示为两个更宽按钮；结算变为绿色、用卷轴图标。
- 保留所有有效原人物、地形、材质、场景、11种管道组件和水流动画。旧版参考文档/CSS/HTML 替换为第17版；不要继续使用较旧的整包截图。
- 新增 23 个独立音频文件，按照当前 H5 合成音调、时长、包络离线生成。与浏览器直接合成并非逐采样完全相同，流水做可循环版本；正式需听感和手机混音校准。没有虚构配音、背景音乐或真实平台广告。

## 1 场景层组合

- level_编号_NxN_高度_base.png：已有外部水池、田地木框和风景；不含交互田格、管件或 UI。固定关卡可用 base + board_terrain + 动态管件，不能重复 frame/source。
- _landscape.png：不含田框和主池的风景；_frame.png 透明中心；_water_source.png 主池和短渠；可配关卡选 landscape + frame + source + 动态田格/障碍/管件。地形被炸后改绘普通田格。
- 场景 manifest 提供 boardX/Y、tileSize、frameOrigin、sourceOrigin。Canvas 逻辑宽260，高264～450；boardX=59，cell=floor(180/N)，boardWidth=cell×N，boardY=floor((H-boardWidth)/2)-6；主池在左侧网格外，出口与入口行中心对齐，不占田格。
- 布局 390px 时场景显示比例约1.5，按屏幕可用高度调整；不为增加地图格数挤占顶部/底部触控。动态场景优先调用原绘制模块，将地形、管件、UI 分层，最近邻缩放。
- 村庄逻辑320×500，可直接显示干旱/灌溉图片，或将 imageMap（tree、house、pool、spring、cart）传给 createVillageRenderer(imageMap).paintVillage(context,irrigated)。画面上另设热点区域百分比 [left,top,width,height]，见 layout_reference.json；建筑木牌、金币、任务、人物头像均动态绘制。

## 2 管件与水流

P01 横(10)，P02 竖(5)，P03 十字(15)，P04 缺北T(14)，P05 缺南T(11)，P06 缺西T(7)，P07 缺东T(13)，P08 NW(9)，P09 SW(12)，P10 NE(3)，P11 SE(6)；N/E/S/W=1/2/4/8。禁止通过位图重新猜端口。普通铺设方向固定，只有改向器道具在有效自铺件上预览后确认旋转。
- *_dry.png 干态；*_wet.png 湿态；*_water_strip.png 同一尺寸水平连排，每帧一个单格，frames=floor(tileSize/2)，约80ms/帧；只有有效连通格出现蓝水。
- hand_40px 为材料槽使用，包含内部留白；田格使用22/30/45px 整格贴图，不加边距。64px 扩展为新增关卡可选。预置角标为视觉独立标记。
- 水流算法以业务状态/mask 运算，开放末端合法，无漏水点、不需回到主水池。

## 3 原型最新按钮与布局

- 按钮 theme 使用 asset_manifest.json/buttonThemes 中的实际 CSS 色值、逻辑大小、drawOffset、九宫格边距。按钮 PNG 仅底纹，文字、数字、状态由程序渲染。按压向下2px、阴影收缩；禁用灰棕，锁图/文字可读；不可新增普通撤回按钮。
- 图标 PNG 由当前 CSS sprite 原样解码；默认18px逻辑图，实际显示依布局缩放。枚举对应 click/select/start/放水/回村/排行/补给/技能等功能，iconSelectors 提供原型选择器映射，原生按实际业务含义选择。
- 普通屏（<=520px）弃件69×50、放水70×50；<=350px 59×50/60×50；大容器81×54/83×54。主手牌当前+预览三张仍同一行。局内顶部仅角色/倒计时/技能/真实背包，不要再放大游戏名、暂停按钮和实时灌溉率。
- 结算头部“回到村庄”，首关底部重试与下一关；同一结果不会再发币；排行榜主页公告板、商店顶部、选关页直接访问。
- 按钮栅格是依照 CSS 调色和尺寸重绘的原生用皮肤，不是浏览器逐像素捕获；文字与阴影在不同引擎有差异。参考画面只用于视觉验收，不应成为整页静态背景。

## 4 音效

audio_manifest.json 存 cue ID、路径、时长、格式与触发原因。采用 PCM WAV 44100Hz 单声道16bit。各声音均基于最新 HTML 中的实际音色/频率/持续时间、衰减设计离线合成；未对原型做真实录音，若原生目标设备需要其他格式，转码并保持相同设计。

- click/select：按钮、选目标，实际铺设/撤回等使用专属音；place/undo/discard/invalid、time/bomb/cross/turn/shuffle/hint。
- start：玩家实际开局/重试；flowStart + water_loop：渲染真实水流期间循环、与动画一同停止，不持续在结算页面播放；win_1/2/3、fail：单次真实结算演出，重开结算不重播；clock：最后5秒每个真实新秒一次。coin/gift/revive 在真实成功事件触发。
- 只在用户首次交互后允许播放；默认开启，soundEnabled 本地持久化，关闭立即停止声音，后台停止。统一音频管理器、短音防连点；不加入未经确认背景音乐、角色配音或强制音效。音效样本为与 H5 等效的离线移植版，不是其实际浏览器音频采样。水流播放按动画时长管理，可做淡入淡出。

## 5 给 AI 的复用指令
请先按最新开发说明核对现有项目，输出增量差异清单，复用已正常运行模块。禁止将整个参考画面当作静态场景、重新画视频游戏的素材、误用旧撤销按钮、恢复漏水/闭环/放水前灌溉预测。使用 manifest、场景渲染代码、独立 PNG/WAV 与最新 CSS 对照新 UI。三关验证核心、村庄剧情、经济、复活及两星上限、满仓替换、广告配额、保护期、榜与音效。实际广告/联网榜、正式关卡平衡、设备音频试听与真机验收是后续独立任务。本包含最新版 HTML 的完整备份，无需从旧版本恢复。
