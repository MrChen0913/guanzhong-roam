# 地图图钉视觉编码（第五轮）— 设计

- 日期：2026-12-22
- 状态：已获用户口头批准（「这样改一版」）
- 范围：`assets/app.js` 图钉与图例、`assets/styles.css` 图钉样式、`tests/e2e.mjs` 相关断言、`sw.js` 版本、README、截图
- 不做：地图聚合/聚类、数据与统计口径、存储结构、导入导出

## 意图

142 个图钉继续各自渲染（不聚合），但当前六个视觉通道分工失衡：等级被「大小 + 圈内文字」重复编码；对持卡人最要紧的地点类型（年卡免费 92 / 补贴票 8 / 免费开放 24 / 付费参考 18）只占一个 16px 角标；本月推荐 51 个图钉常驻呼吸 + 波纹动画，既吵又吃性能；24px 的钉子上挂了 4 个卫星元素。

目标：一眼分清类型与状态，等级退为辅助，动效只出现在「当下这一刻」。

## 通道分工（新）

| 通道 | 编码 | 说明 |
| --- | --- | --- |
| 大小 | 等级 | 5A 44 / 4A 36 / 3A 30 / 2A 26 / A 24 / 无等级 24（不变） |
| 填充色 | 类型 | 年卡权益 朱砂 / 补贴票 金 / 免费开放 青 / 付费参考 靛 |
| 圈内图标 | 状态 | 未打卡 · / 已打卡 ✓ / 已用尽 × |
| 右上角标 | 等级数字 | 5 / 4 / 3 / 2 / 1；无等级不显示 |
| 透明度 | 状态 | 未打卡 0.78（不变）、已用尽 0.55 + 去饱和 |
| 外环线型 | 区域 | 西安 双环 / 陕西其他 单环 / 省外 虚线环 |
| 左下角标 | 本月 | 「本月」纸签（保留） |
| 动效 | 选中 / 刚打卡 | 一次性落印；本月推荐改为静态金环，不再常驻动画 |

## 结构

```html
<button class="map-pin map-pin--grade-5a map-pin--region-xian map-pin--type-paid
               map-pin--visited is-season" style="--pin-size:44px" title=… aria-label=…>
  <span class="map-pin-label">武当山</span>
  <span class="map-pin-body">
    <span class="map-pin-status">✓</span>   <!-- 未打卡时渲染 .map-pin-dot -->
  </span>
  <span class="map-pin-grade">5</span>
  <span class="map-pin-season-flag">本月</span>
  <span class="map-pin-dist">1.2km</span>
</button>
```

- `title` / `aria-label` 文案不变（仍含等级、类型、推荐月份、距家），保证读屏与既有测试语义。
- 移除 `.map-pin-type` 角标（折/免/付），类型改由填充色 + 图例表达。

## 样式要点

- `.map-pin-body` 仍是 2px 纸色实线圆（既有「四种类型边框一致」的断言继续成立）。
- 类型色通过 `--pin-color`：`.map-pin--card` / `--discount` / `--free` / `--paid`。
- 区域外环画在 `.map-pin-body::after`：西安 `1.5px solid` + 外圈 `box-shadow` 形成双环；陕西其他 细单环；省外 `dashed`。不占用 `border`，不影响「边框一致」断言。
- 等级数字：右上小方牌 14–18px，纸底墨字，24px 钉上也清晰。
- 选中：墨绿粗环 + 放大 1.06 + `map-pin-stamp` 0.32s 一次性落印。
- 刚打卡：`is-just-visited` 一次性 `map-pin-stamp-visited` 0.7s（金色闪环 → 落定），由 `ui.mapView.justVisitedId` 在记录到访后注入，渲染一次即清除。
- 本月：保留 5 层金环 + `scale(1.12)`，删除 `map-season-breathe` / `map-season-ripple` 与 `::before` 波纹。
- `prefers-reduced-motion: reduce` 下所有新动效关闭。

## 无障碍

- 类型若只靠颜色，对色觉障碍不友好；缓解：`title`/`aria-label` 已含类型文字、图例有文字说明、选中/悬停显示名称。本轮不引入形状编码（会与区域外环、等级数字叠加，反而更乱），作为已知取舍记录在 README。
- 图钉键盘行为（roving tabindex、方向键、Enter 开卡）不变。

## 备选方案

1. **类型=颜色（选定）**：一眼分清最要紧的属性，区域让到外环线型；改动集中、图例可读。
2. **状态=颜色**：打卡/用尽最醒目，但 142 个里 136 个未打卡会变成一片同色，类型又退回角标，信息增益最小。
3. **形状=类型**（圆印/方印/菱印）：非颜色线索最好，但外环线型、等级牌、状态图标已占满四周，小尺寸下形状差异会被淹没，且改动面最大。

## 测试影响

- 重写：图钉类型角标、等级文字、图例类型样例、本月动效、角标几何等约 15 条 e2e 断言。
- 新增：四类填充色计数 92/8/24/18；等级数字牌 5/4/3/2/1 且无等级不渲染；状态图标 ·/✓/× 与 `is-just-visited` 一次性类；区域外环三种线型；本月无 animation；reduced-motion 关闭新动效。
- 不变：142 不聚合、坐标、距离、筛选、键盘、`map-pin--free/paid` 计数口径。

## 留给实现者

- 具体色值、环宽、角标尺寸按现有调色板（`--cinnabar` / `--gold` / `--teal` / `--indigo` / `--pine`）微调。
- 截图重拍数量与 README 段落措辞。
- `sw.js` 缓存版本递增到 v20。
