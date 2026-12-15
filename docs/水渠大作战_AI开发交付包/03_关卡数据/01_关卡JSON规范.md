# 关卡 JSON 数据规范

## 1. 目标

关卡数据与程序逻辑、图片资源分离。AI 编程工具应读取 JSON，不得把关卡地图硬编码在渲染代码里。

## 2. 坐标约定

建议程序内部使用从0开始的 `row`、`col`。原策划中的坐标需在导入时统一转换。所有关卡数据必须明确 `coordinateBase`，避免一基 / 零基混淆。

## 3. 示例结构

```json
{
  "levelId": "ch01_lv01",
  "chapter": 1,
  "levelNumber": 1,
  "title": "初到田埂",
  "description": "把泉眼的水引到田地里。",
  "rows": 4,
  "cols": 4,
  "coordinateBase": 0,
  "time": {
    "baseSeconds": 53,
    "threeStarSeconds": 37,
    "speedRunSeconds": 21
  },
  "targets": {
    "passIrrigationRate": 0.60,
    "thanksIrrigationRate": 0.80,
    "threeStarIrrigationRate": 0.90
  },
  "challenge": {
    "type": "zero_leak",
    "label": "零漏水"
  },
  "spring": {
    "row": 0,
    "col": 0,
    "outPorts": ["E", "S"]
  },
  "terrain": [],
  "preplacedPipes": [],
  "initialQueue": [],
  "standardSolution": [],
  "notes": [
    "此 JSON 为结构示例，terrain 和标准解须以最终关卡设计为准。"
  ]
}
```

## 4. 地形枚举

建议：
- `farmland`
- `dry_farmland`
- `rock`
- `farmhouse`
- `fence`
- `spring`
- `reservoir`
- `high_ground`
- `ditch`

每个格子可带属性：
- `walkable`
- `placeable`
- `irrigable`
- `height`
- `irrigationPassesRequired`

## 5. 管道结构

```json
{
  "row": 1,
  "col": 2,
  "pipeId": "P08",
  "source": "player"
}
```

`source` 建议值：
- `player`
- `preplaced`
- `skill`
- `item`

## 6. 组件端口配置

```json
{
  "P01": ["E", "W"],
  "P02": ["N", "S"],
  "P03": ["N", "E", "S", "W"],
  "P04": ["E", "S", "W"],
  "P05": ["N", "E", "W"],
  "P06": ["N", "S", "E"],
  "P07": ["N", "S", "W"],
  "P08": ["N", "W"],
  "P09": ["S", "W"],
  "P10": ["N", "E"],
  "P11": ["S", "E"]
}
```

## 7. 示例关卡配置（仅元数据）

前三关已知信息来自策划案，但完整逐格地图与标准解尚未提供，因此先保存已知元数据，不虚构地形布局。

```json
[
  {
    "levelId": "ch01_lv01",
    "title": "初到田埂",
    "rows": 4,
    "cols": 4,
    "spring": {"row": 0, "col": 0, "outPorts": ["E", "S"]},
    "irrigableCellCount": 15,
    "preplacedPipes": [],
    "passCells": 9,
    "threeStarCells": 14,
    "baseSeconds": 53,
    "threeStarSeconds": 37,
    "speedRunSeconds": 21,
    "challenge": "zero_leak",
    "standardSolutionPipeCount": 15,
    "standardSolutionIrrigated": 15,
    "leakCount": 0
  },
  {
    "levelId": "ch01_lv02",
    "title": "借道的老水管",
    "rows": 5,
    "cols": 5,
    "spring": {"row": 0, "col": 0, "outPorts": ["E", "S"]},
    "irrigableCellCount": 24,
    "preplacedPipes": [{"row": 2, "col": 2, "pipeId": "P01"}],
    "passCells": 15,
    "threeStarCells": 22,
    "baseSeconds": 66,
    "threeStarSeconds": 46,
    "speedRunSeconds": 26,
    "challenge": "component_count_lte_26",
    "standardSolutionPipeCount": 23,
    "standardSolutionIrrigated": 24,
    "leakCount": 0
  },
  {
    "levelId": "ch01_lv03",
    "title": "双弯考验",
    "rows": 5,
    "cols": 6,
    "spring": {"row": 0, "col": 0, "outPorts": ["E", "S"]},
    "irrigableCellCount": 29,
    "preplacedPipes": [
      {"row": 1, "col": 2, "pipeId": "P01"},
      {"row": 3, "col": 3, "pipeId": "P11"}
    ],
    "passCells": 18,
    "threeStarCells": 27,
    "baseSeconds": 74,
    "threeStarSeconds": 52,
    "suggestedThreeStarSeconds": 56,
    "speedRunSeconds": 30,
    "challenge": "no_discard",
    "standardSolutionPipeCount": 27,
    "standardSolutionIrrigated": 27,
    "leakCount": 0
  }
]
```

## 8. 数据校验要求

加载关卡时检查：
- rows、cols 为正整数。
- 所有坐标均在地图范围内。
- 一个格子不能同时存在冲突地形与管道。
- 泉眼坐标合法，端口只允许 N/E/S/W。
- 预置组件 ID 必须存在。
- 可灌溉格数与实际地图统计一致。
- 标准解坐标合法、无重叠、管道连接关系有效。
- 时间参数、挑战词条类型合法。

## 9. 注意事项

第3关策划表正文给出三星时间52秒，备注提出建议放宽至56秒。正式数据必须由产品方确认后只保留一个最终值。
