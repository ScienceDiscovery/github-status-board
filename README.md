# GitHub 项目状态看板

静态 GitHub Pages 看板，展示 Issue、PR、门禁、每日构建、版本验证、UT / ST / E2E、标签化测试及 Node.js / Python 覆盖率（可展开到文件）。总览优先列出需要处理的流水线问题；Issue 与 PR 可在表格和本地看板之间切换；CI、E2E 与 Coverage 可在 main 和长期开发分支之间切换查看。采集由看板仓 GitHub Actions 执行；Bot 负责接收 Webhook 和触发刷新。

| 用途 | 数据源 | 站点 |
| --- | --- | --- |
| 正式 | openJiuwen-ai/sciencediscovery | https://sciencediscovery.github.io/github-status-board/ |
| 测试 | ScienceDiscovery/sciencediscovery | https://sciencediscovery.github.io/github-status-board-test/ |

## 使用

在目标仓 Actions 手动运行 **Collect dashboard data**，或由 Bot 触发：Issue、PR 新建、重新打开或关闭时立即触发，其余变化每 8 小时随定时刷新一次；看板仓自己每天 UTC 02:17 定时运行一次，作为 Bot 停止触发时的兜底。`main` 上包含 `site/`、`.sync/` 以外文件改动的推送，也会自动派发一次采集；仅改这两个目录的采集提交不会再次派发。采集提交 `site/` 后，**Deploy dashboard Pages** 发布站点。首次配置见 [Actions 采集](docs/actions-collection.md)。

本地快速预览（Python 3.10+，凭据来自环境或已登录的 gh）：

```bash
python3 publish.py --repo openJiuwen-ai/sciencediscovery
python3 server.py
```

此兼容命令生成有限近期快照；完整历史由 `--incremental` 模式基于目标仓自己的 `.sync/` 续跑。两种模式不要同时写同一站点。

Coverage 页从源仓 GitHub Actions 产物中读取 `node-coverage-summary-*` 和 `python-coverage-summary-*` JSON 摘要，分语言展示整仓汇总、趋势、目录树、路径指标与最近 PR 结果；看板本身不运行测试。页面说明见[页面与交互](docs/dashboard-pages.md)。

## 文档

[文档目录](docs/README.md) · [增量同步与历史](docs/incremental-history.md) · [Actions 配置](docs/actions-collection.md) · [测试报告契约](docs/test-reports.md) · [GitCode 同步记录](docs/gitcode-sync.md) · [页面与交互](docs/dashboard-pages.md) · [CI 分层历史](docs/ci-history-lanes.md) · [标签化测试](docs/tagged-tests.md) · [分支线](docs/branch-lines.md)

看板的状态、优先级、迭代、备注与列设置保存在本浏览器，按源仓隔离；可导入／导出字段。浏览器不持有 GitHub 凭据，不连接 Bot，也不写回 GitHub。

## 验证

```bash
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s tests -v
PYTHONDONTWRITEBYTECODE=1 python3 test/journey-rerun-collection.py
node test/sync-e2e.mjs
node .e2e/node_modules/playwright/cli.js test --config test/playwright.config.cjs
```

修改功能时同步更新对应文档。测试使用独立临时数据，禁止将 fixture 发布为真实看板数据。

Windows 本地预览 L5 release BiomniBench 图表（离线模拟数据，不会触发 GitHub Actions）：

```powershell
# 在仓库根目录运行
$env:PYTHONUTF8 = "1"
python test/prepare-site.py
python -m http.server 18890 --bind 127.0.0.1 --directory .e2e/site
```

打开 `http://127.0.0.1:18890/github-status-board/#tests`，选择 release 分支，找到 `case execution` / `L5 · release`，点击 `da-1-1`。四张图来自 summary table；下方 Real E2E 质量评分区的 `Rubric` 和运行耗时属于另一份报告。

在另一个终端运行浏览器回归（需要已有 `.e2e/node_modules` 和系统 Chrome）：

```powershell
$env:PLAYWRIGHT_CHANNEL = "chrome"
node .e2e/node_modules/@playwright/test/cli.js test --config=test/playwright.config.cjs
```

运行回归前先用 Ctrl+C 关闭上述 18890 端口的服务，由 Playwright 自行启动和关闭服务。修改后重新生成预览并刷新浏览器；验证不会写入远程仓库或触发发布。
