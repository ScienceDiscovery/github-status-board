# BiomniBench-DA L5 Release Score Trends Design

## Intent

在 E2E 页面中，L5 release 分组的 `case execution` 结果只展示 BiomniBench-DA (`da-*`) 用例。页面默认只显示用例名；点击后依次展开该用例的 `score`、`total tokens`、`duration min`、`peak memory GB` 四张折线图。其它用例和指标不在该区域展示。

## Goals

- 只对 `case execution` 且分组为 `release` / `L5 · release` 的报告启用专用展示。
- 只保留 `da-*` 用例；其它 case 不渲染。
- 以 release run / 日期为横轴，显示每个用例的四项指标历史；缺失指标仍共用同一运行横轴。
- 默认折叠所有用例；展开后四张图分别有可见名称、最新运行的原始值和固定颜色；点位提示显示完整日期、原始值和 run 编号。
- 保持非 release 分组和非 `case execution` 表格的现有展示行为。

## Non-goals

- 不展示 generated tokens、judge tokens、tool calls 等其它表格列。
- 不改变 CI 结论、评分计算或 Actions 采集规则。
- 不复用 Real E2E score history 的 DRB / Research Team / PUCT 分类展示。

## Constraints

- 后端保留现有公开表格；前端按各次报告的列标签定位数据，兼容不同 column key。total tokens 支持 K/M/B 缩写，无法解析的单元格不补零。
- 需要忽略同一 run 的旧 attempt，只保留最新 attempt。
- 历史点按创建时间排序，并限制数量，避免快照无限增长。
- 使用现有原生 SVG/CSS 方案，不新增前端依赖。

## Approach

后端保留受限的 summary table history，前端对 L5 release 的 BiomniBench-DA 表格使用可折叠列表和原生 SVG。沿用独立指标图的布局，四种指标具有不同量纲，需要各自的纵轴。原有 Real E2E 的 Rubric 不是本区域的 summary score，不能仅靠改名替代。

## Data contract

`tests.data.summary_table_history` 是列表，每项沿用 `summary_tables()` 的 run 元数据和 producer table，后端按 release 分组保留最多 30 条记录。前端再匹配 artifact、title 和 group，按 case 聚合并按时间排序。数值使用报告原始单位；最新运行缺失时最新值显示 `—`，历史有效点仍可查看。

## UI behavior

区域保留 `case execution` 标题和 `L5 · release` 分组标签。每个默认关闭的 `<details>` 只在 summary 显示 case 名称。展开后 score 为蓝色、total tokens 为橙色、duration min 为绿色、peak memory GB 为紫色；没有有效值时保留指标名称并显示空态。大于 1100px 时四列，501–1100px 时两列，手机一列，不产生页面横向溢出。

## Verification

Python 测试验证历史表格排除旧 attempt 和受限历史。默认本地测试站点使用 45 个模拟 DA 用例和三次模拟运行，经真实 summary projection 生成数据。Playwright 在不注入 snapshot 的情况下验证四图名称、原始值、响应式布局；另验证不同列 key、非 Biomni 过滤、无关 artifact 排除、K/M 单位、零值和缺失值。模拟数据只写 `.e2e/site`，禁止发布到真实站点。
