# ChartCraft 开发实施路线图（ROADMAP）

## 1. 核心架构与数据流转

ChartCraft 采用 **“规范路由 + 单文件确定性渲染 + 四道校验门禁闭环”** 架构，将大模型的主观发挥限制在“数据结构与叙事诊断”，将数值精度、无障碍色彩与几何防碰撞交给代码确定性兜底。

```text
[CSV / JSON + 图表意图 + 可选品牌 URL]
                 │
                 ▼
  ┌─────────────────────────────────┐
  │ 1. 规范路由层 (skills/SKILL.md)  │  <120 行主路由，先诊断关系（趋势/对比/分布...）
  └──────────────┬──────────────────┘  再按需读取唯一一份 references/chart-*.md
                 │
                 ▼
  ┌─────────────────────────────────┐
  │ 2. 单文件 HTML 渲染              │  强制数据写入 <script id="chart-data">
  │    (零外部依赖 SVG + Tooltip)    │  由内联 JS 确定性计算坐标轴与标签，严禁手写像素
  └──────────────┬──────────────────┘
                 │
                 ▼
  ┌─────────────────────────────────┐
  │ 3. 四道确定性校验 CLI            │
  │   Gate 1: Data Fidelity         │───▶ 发现篡改/漏行/比例失真 ──┐
  │   Gate 2: WCAG AA + CVD Delta-E │───▶ 对比度<4.5:1/色盲撞色 ──┼──▶ 返回结构化 JSON
  │   Gate 3: Layout & Overflow     │───▶ 标签碰撞/越界/遮挡    ──┤    驱动 Agent 自动微调
  │   Gate 4: Editorial Anti-Slop   │───▶ 3D/双Y轴/非零基线拦截  ──┘
  └──────────────┬──────────────────┘
                 │ 4/4 editorial checks passed
                 ▼
  [可交互单文件 HTML + 矢量 SVG + 高清 PNG]
```

### 关键模块职责
- **`skills/SKILL.md` & `skills/references/`**：控制上下文占用的渐进式规范库；定义出版级排版规则与语义主题变量（`--cc-paper`、`--cc-ink`、`--cc-muted`、`--cc-accent`）。
- **`src/gates/data-fidelity.ts`**：比对源 CSV/JSON 与 `#chart-data` 及 SVG 渲染文本中的全部数值与汇总指标，彻底拦截数值幻觉。
- **`src/gates/color-contrast.ts`**：核算亮/暗双模式 WCAG AA 对比度（≥ 4.5:1），并计算红绿色盲（Deuteranopia / Protanopia）模拟下的 CIEDE2000 色差。
- **`src/gates/layout-overflow.ts`**：默认使用纯 Node 毫秒级 SVG 字符边界估算引擎（无浏览器依赖 `<200ms`），支持按需挂载 Playwright 运行 `getBoundingClientRect()` 做像素级精检。
- **`src/gates/editorial-lint.ts`**：机械拦截 20+ 条 AI 丑图反模式（禁止 3D 装饰/阴影渐变、禁止彩虹循环色、禁止误导性双 Y 轴、分类超 5 项合并为“其他”、柱状图强制零基线起绘等）。

---

## 2. 分阶段实施计划

### P0：最小可用 MVP（Day 1–7，核心闭环）
- **具体任务**：
  1. 补全 12 种覆盖 85% 报告场景的高频图型参考模板：带注释折线图、哑铃图（Dumbbell）、斜率图（Slope）、分面小图（Small Multiples）、子弹图（Bullet）、瀑布图、发散条形图、热力矩阵、排序条形图、蜂群散点、KPI 指标卡、出版级数据表。
  2. 预置 4 套出版级语义主题：《经济学人》《金融时报》《纽约时报》与极简暗黑。
  3. 完善四道 Gate 的完整算法：深层数值与聚合值逐项核验、Deuteranopia/Protanopia CIEDE2000 校验、SVG 文本包围盒防碰撞算法、20 条反 Slop 规则集。
  4. 为所有生成的单文件 HTML 内置通用交互 Tooltip 与客户端一键下载 SVG/PNG 按钮。
- **验收标准**：
  - 任意输入真实公开 CSV，Claude Code / Codex 均可在单轮内生成零报错单文件 HTML。
  - 人为构造 10 组坏样本（篡改数字、色盲撞色、标签重叠、截断柱状图 Y 轴、缺少来源注脚等），`chartcraft verify` 实现 **100% 精准检出**；无浏览器模式单次校验耗时 `<200ms`。

### P1：核心亮点与跨 Agent 分发（Day 8–10）
- **具体任务**：
  1. 实现 `chartcraft onboard <url>`：60 秒自动抓取用户官网背景色、文字色、品牌强调色与字体栈，校验 WCAG 合规性并落盘为语义 Token。
  2. 实现 `chartcraft export <file.html> --svg/--png`：支持 CI 或终端批量导出矢量 SVG 与高清 PNG。
  3. 增加可选 Playwright 精检标志 `--browser-check`，用于发布前像素级零重叠终检。
  4. 适配主流 Agent 安装入口（`npx skills add`、Claude Code Plugin Marketplace、Codex、Cursor、GitHub Copilot CLI、OpenCode、Gemini CLI）。
  5. 基于 12 类图型 × 2 组真实公开数据集搭建 GitHub Pages **24 案例交互式 Live Gallery**，并在 GitHub Actions 中自动运行 `chartcraft verify` 门禁。
- **验收标准**：
  - Claude Code、Codex、Cursor 三端实测一行命令安装并跑通端到端制图+校验。
  - GitHub Actions CI 全绿通过全部 24 张案例的 4/4 校验。

### P2：完善打磨与冲榜发布（Day 11–14+）
- **具体任务**：
  1. 录制 20 秒丝滑终端校验 GIF 与制作杀手级 **Before vs After** 对比长图（左：Agent 默认丑图；右：通过 4/4 校验的杂志级图表）。
  2. 完成中英双语落地页级 `README.md` / `README.zh-CN.md`，首屏直出痛点金句、对比图、一行命令与 Live Gallery 入口。
  3. 扩展至 24+ 专业图型与期刊/企业模板扩展包（LaTeX/SVG 学术专版等）。
- **验收标准**：
  - 陌生开发者可在 3 秒内看懂首屏对比价值，30 秒内免安装浏览 Live Gallery 或本地跑通第一张图。
  - 48 小时跨半球冲榜窗口（周二至周四）：Show HN -> Reddit (`r/ClaudeCode`/`r/ClaudeAI`/`r/datascience`) -> X/YouTube 2 分钟演示 -> V2EX/Linux.do/阮一峰周刊/skills.sh。

---

## 3. 高星增长点与差异化定位

- **百倍级赛道真空**：视觉/架构图赛道已跑出 `ui-ux-pro-max-skill`（15.6 万★）、`impeccable`（12.0 万★）、`archify`（10 万+★）与 `diagram-design`（7.4 万★）；但跨开发者、数据分析师、PM 与研究员的**统计图表与信息图生成+校验**赛道现有项目仅数百星甚至个位数星级（`inference-sh/skills` 830★、`antvis/chart-visualization-skills` 546★、`oh-da/dataink` 5★）。
- **差异化卖点**：
  - 比纯 Markdown 规则集（如 `dataink`）多出**硬核确定性代码门禁**，从“软约束建议”变成客观 `4/4 editorial checks passed` 绿色收据。
  - 比重型库绑定方案（如 `antvis`）更轻，交付**零构建、双击即开的交互式单文件 HTML**。
  - 直击“数字静默篡改”痛点，建立专业场景（研报/论文/周报）可信度。
- **Demo 展示策略**：
  - README 首屏放高清 **Before / After** 对比长图（相同 CSV Prompt 下的默认丑图 vs ChartCraft 校验输出）。
  - 配一段 20 秒终端 GIF，展示故意篡改 1 个数字被 Gate 1 拦下、Agent 自动修复后输出 `4/4 passed` 的完整闭环。
  - 置顶免安装 GitHub Pages Live Gallery，让访客 30 秒内点击体验 24 张可交互样本。

---

## 4. 技术难点与避坑指南

1. **无浏览器 SVG 文本宽度估算偏差**：
   - *风险*：不同系统字体度量不同，纯字符数估算可能低估宽字符（如中文、`W`/`M`）或斜体字导致轻微重叠。
   - *对策*：内置针对常见衬线/无衬线字体与 CJK 全角字符的保守字宽查找表（预留 12% 安全边距），并在 Gate 3 中预留可选 Playwright `getBoundingClientRect()` 精检开关。
2. **大模型绕过 `#chart-data` 手写 SVG 数字**：
   - *风险*：Agent 偷懒时可能将部分注释数字直接写死在 `<text>` 标签中，而不从 `#chart-data` 计算。
   - *对策*：Gate 1 在 P0 阶段必须同时抓取 SVG 内所有 `<text>` 数字字面量，与源 CSV 的原始值、汇总值及轴刻度做白名单比对，未命中即打回。
3. **防止 Skill 规则冲突与上下文爆炸**：
   - *风险*：一次性在 `SKILL.md` 塞入 24 种图型的详尽写法，会导致 Prompt 超过数千 Token 且不同图型规则互相干扰。
   - *对策*：严格守住 `SKILL.md < 120 行` 红线，只做关系诊断与路由，强制 Agent 单次仅读取 1 份 `references/chart-*.md`。
4. **抗上游基础模型审美升级策略**：
   - *风险*：未来大模型原生绘图默认样式可能持续变好。
   - *对策*：护城河不靠“写几句配色提示词”，而锚定在模型概率生成天生难兜底的工程能力——**官网品牌 Token 自动抽取、多模型（Claude/Codex/Gemini/OpenCode）一致输出标准、严格数据保真审计与零碰撞工程门禁**。
