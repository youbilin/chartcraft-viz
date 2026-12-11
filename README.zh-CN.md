# ChartCraft

> **别再交付“数字没人核对过”的图表。**

一个可被 AI Agent 驱动的出版级图表引擎，外加一套确定性的四道校验门禁 —— 在有图进入周报、论文或融资 BP 之前，先用代码证明它是对的。

```bash
chartcraft render data/agent-adoption.csv --chart annotated-line --theme economist \
  --title "Agent 撰写的 PR 三年内增长了两倍多" \
  --subtitle "抽样 PR 中由编码 Agent 起草的比例（%），2021–2026" \
  --source "来源：ChartCraft 样本基准数据集（2026）" \
  --out out/adoption.html
```

```text
[PASS] data-fidelity 1.4ms
       Checked 6 embedded record(s) against 12 source cell(s) and matched the rebuilt SVG.
[PASS] color-contrast 1.0ms
       WCAG AA contrast passed (ink 15.85:1) and 6 series stay ≥ ΔE 12 under CVD.
[PASS] layout-overflow 0.5ms
       Geometry verified: 15 label box(es), 0 collision(s), nothing outside the 860×430 canvas.
[PASS] editorial-lint 2.8ms
       All 23 editorial rules passed (title, provenance, palette discipline, zero slop).

4/4 editorial checks passed (6.5ms, chartcraft v0.2.0)
```

**[▶ 在线画廊 —— 24 张图、4 套主题，全部通过校验，全部可交互](https://youbilin.github.io/chartcraft-viz/)**  
**[Before / After 对比](https://youbilin.github.io/chartcraft-viz/#compare)** —— 同一份数据，一张过不了门禁，一张 4/4 通过。

---

## 它解决什么问题

让大模型画一张图，你会同时遇到三类失败：

1. **数字被悄悄篡改。** 某个值被顺手四舍五入、某一行被丢掉，或者标签上直接手打了一个源数据里根本不存在的数。
2. **图不可读。** 浅灰压浅灰、红绿双色（对约 8% 的男性完全不可区分）、标签叠在一起。
3. **默认的 AI 味。** 3D 饼图、投影、彩虹配色、双 Y 轴、没人看的图例，以及一句 `营收图表` 当标题。

ChartCraft 的解法不是把 prompt 写得更长，而是 **只输出由数据推导出来的几何**，再用 **四道会大声报错的门禁** 兜住一切漂移。编辑判断留给模型，算术和像素交给代码。

## 安装

```bash
git clone https://github.com/youbilin/chartcraft-viz
cd chartcraft-viz
npm ci
npm pack
npm install -g ./chartcraft-viz-0.2.0.tgz
chartcraft --help
```

需要 Node.js 22.18 或更高版本。在仓库内也可以直接运行 `node src/cli.ts --help`。如需网页制图，执行 `npm ci` 与 `npm run build`，通过 HTTP 提供 `gallery/`，然后打开 `studio.html`。

只有在终端导出 PNG 时才需要可选的栅格化引擎：

```bash
npm i -D playwright && npx playwright install chromium   # 保真度最好
# 或：npm i -D @resvg/resvg-js   /   npm i -D sharp
```

浏览器里点 PNG 按钮导出不依赖任何东西。

## 四道门禁

| 门禁 | 回答的问题 | 主要错误码 |
| --- | --- | --- |
| **01 数据保真** | `#chart-data` 的每个单元格是否与源文件一致？SVG 里印出的每个数字是否都能从源数据推导？ | `VALUE_MISMATCH`、`ROW_COUNT_MISMATCH`、`UNVERIFIED_RENDERED_NUMBER` |
| **02 色彩与色盲** | ink/muted/accent 是否满足 WCAG AA？六条系列色在红色盲、绿色盲、蓝黄色盲下是否仍然可区分？ | `WCAG_AA_CONTRAST_FAIL`、`CVD_SERIES_COLLISION` |
| **03 几何布局** | 真实的标签包围盒是否重叠、越出 viewBox？柱状图是否偷偷截断了基线？ | `LABEL_COLLISION`、`LABEL_OUT_OF_CANVAS`、`BAR_BASELINE_TRUNCATED` |
| **04 反 Slop** | 是否有结论式标题、带年份的来源脚注、克制的配色，并且没有踩到 23 条编辑反模式？ | `GENERIC_TITLE`、`DUAL_Y_AXIS`、`EXTERNAL_SCRIPT` |

四道门禁都是 HTML（加可选源数据）的纯函数：不开浏览器、不联网、不随机。整组在一张常规图表上 **10ms 以内** 跑完，CI 里还额外断言了 **200ms 预算**。

### 可选像素精检

版式门禁的文字宽度来自一张**故意偏保守**的字宽表。`--browser-check` 补上真实值：在 Chromium 里渲染文档，用 `getBoundingClientRect()` 逐个测量标签。**实测**重叠时，即使估算通过也会让第三道门禁失败；报告同时给出标定值 `worstWidthRatio`，说明安全边距实际被用掉了多少。它只是精检，绝不是依赖——没有浏览器时照常运行，报告会说明本次用的是哪种模式。

```bash
chartcraft verify out/adoption.html --source data/agent-adoption.csv --browser-check
```

### 数据保真校验的范围

提供源文件后，ChartCraft 会逐单元格比对内嵌数据，再按保存的图型、字段映射和渲染参数重建 SVG，核对实际标签、几何和悬停数值。没有制图规格的旧版 ChartCraft 图表和第三方图表会沿用启发式数字检查。

未提供源文件时，报告会标记 `sourceComparison: "not-provided"`，并执行结构检查。显式指定但无法读取的源文件会返回退出码 `2`。校验失败的制图产物会保留为带失败标记的草稿。可用 `--browser-check --json` 获取纯 JSON 报告。


## 12 种图型

| 关系 | 模板 | 什么时候用 |
| --- | --- | --- |
| 趋势 | `annotated-line` | 指标随时间移动，且有一两个时刻解释了整个故事 |
| 趋势 | `small-multiples` | 3–12 条序列，比较形状而不是比较大小 |
| 对比 | `ranked-bar` | 排序本身就是信息 |
| 对比 | `dumbbell` | 两个状态，且“差距”才是重点 |
| 对比 | `slope` | 两个时期、多个类目，谁涨谁跌 |
| 对比 | `bullet` | 每个 KPI 的实际值 vs 目标值 |
| 对比 | `data-table` | 精确数值比形状更重要 |
| 构成 | `waterfall` | 增减项搭出从期初到期末的桥 |
| 构成 | `kpi-card` | 头条数字，各自带一条迷你趋势线 |
| 偏离 | `diverging-bar` | 数值跨越一个有意义的零点 |
| 分布 | `heatmap` | 两个类目维度上的强度分布 |
| 分布 | `beeswarm` | 完整分布，不做任何分箱取舍 |

`chartcraft types` 可以列出全部；每种的版式、标记、坐标轴策略与失败模式见 `skills/references/chart-<kind>.md`。

## 四套主题，一套令牌契约

| id | 气质 | paper | accent | 最小色盲 ΔE |
| --- | --- | --- | --- | --- |
| `economist` | 新闻纸、衬线 | `#F6F3EC` | `#C41E22` | 13.3 |
| `financial-times` | 淡酒红、青绿 | `#FFF1E5` | `#0D7680` | 13.5 |
| `nyt` | 纯白、钴蓝 | `#FFFFFF` | `#326891` | 14.2 |
| `noir` | 近黑、琥珀 | `#111315` | `#F0A72B` | 13.1 |

模板从不引用字面颜色，所有标记只读 `var(--cc-*)`。`chartcraft themes` 随时重新审计四套主题；`chartcraft onboard <url>` 能从任意网站抽取品牌配色，并在落盘前把每个角色修到满足 WCAG。

## 产物长什么样

每张图 = 一个自包含 `.html`：

- 内联 SVG、内联 CSS、内联 JS —— **零外部请求**，断网可用
- 每个数据标记都有悬浮/键盘聚焦 tooltip
- 页面自带可用的 **SVG / PNG / CSV 导出**按钮
- 内嵌 `#chart-data`（逐字复制的源数据行）与 `#chart-layout`（第三道门禁读取的几何清单）
- 附带 `prefers-reduced-motion` 与打印样式

## 命令

```bash
chartcraft render <data.csv|.json> --chart <kind> [--theme nyt] [--out file.html]
chartcraft render-spec <chartcraft.spec.json> [--out file.html] [--browser-check]
chartcraft verify <chart.html> [--source data.csv] [--browser-check] [--json]
chartcraft export <chart.html> [--svg|--png] [--out path] [--scale 2]
chartcraft onboard <url> [--out brand-theme.json]
chartcraft themes [--json]
chartcraft types  [--json]
```

`verify` 在任一门禁失败时退出码为 `1`，`--json` 输出机器可读报告，CI 可以直接用这份“收据”卡住 PR。

## 作为 Agent Skill 使用

`skills/SKILL.md` 是 87 行的路由：诊断数据关系 → 只读一份对应的参考文件 → 渲染 → 校验 → 只修门禁报告出来的问题。把 `skills/` 目录作为 skill 放进 Claude Code、Codex、Cursor、OpenCode 或 Gemini CLI，Agent 就同时拿到编辑规范和校验闭环。

## 开发

```bash
npm test                        # 门禁、色彩科学、数据、渲染、性能
node scripts/build-gallery.ts   # 渲染并校验全部 24 个案例，任一门禁失败即构建失败
node scripts/build-compare.ts   # 生成 Before/After，并断言一张失败、一张通过
npm run site                    # 构建静态图集和网页制图工具
npm run build                   # 依次执行上面三步
npx tsc --noEmit                # 只做类型检查，无构建产物
```

目录结构：

```text
src/core/        色彩科学、CSV/JSON 解析、主题、配色合成、比例尺
src/gates/       四道确定性门禁
src/charts/      12 种图型模板
src/render/      场景图、布局清单、文档组装、客户端运行时
src/export/      冻结变量的 SVG 导出、可选 PNG 栅格化
src/onboard/     品牌配色抽取 + WCAG 修复
skills/          SKILL.md 路由 + 13 份参考
scripts/         画廊与站点构建脚本（CI 中运行）
data/            画廊与测试使用的样例数据集
```

English documentation: [README.md](README.md)。

## 隐私

零遥测。校验、渲染、导出全部在本地完成。唯一会联网的命令是显式调用的 `chartcraft onboard <url>`：一次带上限的 GET（最多再加一个样式表），不在任何远端留下数据。详见 [docs/PRIVACY.md](docs/PRIVACY.md)。

## 许可

MIT。
