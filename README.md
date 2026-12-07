# chartcraft-viz

> **Stop shipping ugly AI charts with hallucinated numbers.**
> 将《经济学人》与《金融时报》级信息设计规范编码化，自带四道确定性校验门的跨 Agent 数据可视化引擎，从 CSV/JSON 一键产出零构建、零篡改、可交互发表的单文件 HTML / SVG / PNG。

## 一句话定位

一个结合 **渐进式出版级排版 Skill (`SKILL.md`)** 与 **四道确定性视觉/数据校验 CLI (`npx chartcraft`)** 的开源项目，让 Claude Code、Codex、Cursor、OpenCode 与 Gemini CLI 稳定产出可直接放进周报、论文与融资 BP 的数据图表。

## 解决的痛点

1. **纯 Markdown 提示词无法约束像素**：大模型常常生成配色廉价、标签重叠、对比度不达标甚至误用双 Y 轴的“AI 味”默认图。
2. **数据静默篡改与幻觉风险**：大模型手写 SVG 坐标或汇总标签时容易“顺手四舍五入”或编造数字，专业用户不敢直接引用。
3. **多 Skill 上下文膨胀**：社区已验证同时加载大量设计规范会导致规则互殴并迅速吃光上下文窗口。
4. **摆脱重型前端构建链**：不绑死庞大前端图表库与打包器，直接交付双击即开、含交互 Tooltip 的自包含单文件 HTML。

## 技术选型理由

- **TypeScript + Node.js（>=22.18 原生 TS ESM，零运行时依赖）**：
  - 核心校验引擎（数据比对、WCAG/色盲色差核算、SVG 几何边界检测、反 Slop 审计）单人即可快速闭环，且跨 Windows/macOS/Linux 几乎零系统维护负担。
  - MVP 骨架采用纯 Node 原生 TypeScript 运行，无需繁琐构建步骤；后续可选挂载 Playwright 进行像素级 `getBoundingClientRect()` 精检。
- **渐进式按需加载 `skills/SKILL.md`**：入口路由严格控制在 120 行以内，先做数据关系诊断，再按需加载唯一对应的 `skills/references/chart-*.md` 模板。

## 目录结构说明

```text
chartcraft-viz/
├── .env.example                       # 环境变量示例（默认主题、WCAG 阈值、可选浏览器精检开关）
├── .gitignore                         # Git 忽略规则
├── package.json                       # Node ESM 脚本与 CLI 二进制入口声明
├── tsconfig.json                      # 严格 TypeScript 校验配置（erasableSyntaxOnly）
├── README.md                          # 项目定位、痛点、技术选型与本地快速启动
├── ROADMAP.md                         # 核心架构、P0/P1/P2 计划、高星增长策略与避坑指南
├── docs/
│   ├── ARCHITECTURE.md                # 四段式闭环架构说明
│   └── PRIVACY.md                     # 零遥测、本地优先与显式联网边界声明
├── skills/
│   ├── SKILL.md                       # 精简主控路由（<120 行，渐进式加载入口）
│   └── references/
│       └── chart-annotated-line.md    # 出版级带注释折线图参考模板（骨架示例）
├── src/
│   ├── cli.ts                         # CLI 入口（verify / onboard / export 命令）
│   ├── verifier.ts                    # 四道门禁串联编排器
│   ├── types.ts                       # 门禁结果与报告类型定义
│   └── gates/
│       ├── data-fidelity.ts           # 门禁一：#chart-data 与源 CSV 数据保真校验
│       ├── color-contrast.ts          # 门禁二：WCAG AA 对比度与色盲分离校验
│       ├── layout-overflow.ts         # 门禁三：SVG viewBox 与几何防重叠检测
│       └── editorial-lint.ts          # 门禁四：出版级反 Slop 风格审计
└── tests/
    ├── verifier.test.ts               # node:test 自动化测试（覆盖通过与篡改失败场景）
    └── fixtures/
        ├── sample-chart.html          # 自包含单文件 HTML 测试夹具
        └── sample-data.csv            # 示例 CSV 数据源
```

## 本地启动与验证

环境要求：**Node.js >= 22.18.0**（本机无需提前 `npm install`，零外部依赖即可直接运行当前骨架）。

```bash
cd chartcraft-viz

# 1. 查看 CLI 帮助
node src/cli.ts --help

# 2. 对示例单文件图表执行四道确定性校验
node src/cli.ts verify tests/fixtures/sample-chart.html --source tests/fixtures/sample-data.csv

# 3. 运行单元测试
node --test tests/verifier.test.ts
```

预期终端输出：
```text
[PASS] data-fidelity: Verified 4 embedded data record(s) in #chart-data.
[PASS] color-contrast: Semantic color tokens present and WCAG AA foreground/background contrast passed.
[PASS] layout-overflow: SVG container and responsive viewBox structure verified.
[PASS] editorial-lint: Editorial hierarchy and anti-slop lint rules passed.

4/4 editorial checks passed
```
