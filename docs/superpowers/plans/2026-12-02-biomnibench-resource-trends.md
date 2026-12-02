# BiomniBench resource trends

用户已授权继续修改，沿用当前功能分支。

目标：case execution 展开后依次显示 score、total tokens、duration min、peak memory GB。四张图分别有可见标题、最新值和固定颜色；桌面并排，平板两列，手机一列。数据来自 producer summary table，不能把 Real E2E Rubric 当作 score。

- [x] 先增加失败的浏览器测试：不注入数据的本地预览也能找到 release case execution；四张图的标题、数值、列映射、缺失值和响应式布局正确。
- [x] 扩展通用指标图与按列标签解析，保留缺失值；同步 static/site。
- [x] 在 prepare-site.py 中通过已有 summary projection 生成独立模拟 release 数据与历史；修复 Windows 本地 Playwright 启动命令。
- [x] 运行定向和完整浏览器测试、Python suite；截图并检查；更新验证文档。

Review focus：无 summary 数据时不能伪造资源指标；历史表可能使用不同列 key；tokens 的 K/M 单位；零值必须保留；缺失值不能变成零；非 release/非 Biomni 行不能混入。

验证：新增测试先因缺少默认 release table、图表数量为 2 而失败。完成后定向 5/5，通过标准配置的完整浏览器回归 41/41。Python 报告相关测试 27 passed / 10 subtests passed；全量 unittest 177 项中 1 项既有截图路径 sanitization 失败（test_report_screenshots_keep_their_names_through_collection_and_pages）。已检查桌面和手机截图，以及 static/site 内容一致性。没有推送、合并或修改工作流。

PR 前审查补齐：恢复最新报告来源和可点击历史点；新增同日旧快照的 summary history 字段迁移，不使已缓存补充数据失效；统一前端资源版本为 20261202.1。来源链接与快照迁移均由先失败再通过的回归测试覆盖。Linux 复跑确认既有截图路径失败只出现在 Windows 环境。
