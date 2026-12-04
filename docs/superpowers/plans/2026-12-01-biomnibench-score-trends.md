# BiomniBench-DA L5 Release Score Trends Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the L5 release BiomniBench-DA case execution table with collapsible per-case score history charts.

**Architecture:** Extend the Python summary-table projection with a bounded history list, preserving only public table rows and latest attempts. Add a specialized frontend renderer for release-group `case execution` reports that filters `da-*` cases and renders native SVG score trends; all other tables retain the current renderer.

**Tech Stack:** Python 3.10+, unittest, vanilla JavaScript, SVG, CSS, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-01-biomnibench-score-trends-design.md`

## Global Constraints

- Only `case execution` reports with group key `release` / label `L5 路 release` use the specialized renderer.
- Only `da-*` BiomniBench-DA case rows are shown in that renderer.
- Only the `score` and `total tokens` columns are plotted; all other producer columns are hidden.
- Summary history is bounded to 30 latest run attempts and ignores superseded attempts.
- No new browser or chart dependency may be added.

## Review Focus

- Same run with multiple attempts: the older attempt must not appear in a score trend.
- Missing or non-numeric score cells: they must not become zero values or break the chart.
- Release table containing non-Biomni cases: those rows must stay hidden.
- Non-release or non-`case execution` tables: existing table rendering must remain unchanged.
- Narrow viewport: expanded charts must stay within the viewport without horizontal overflow.

---

### Task 1: Project bounded summary-table history

**Files:**
- Modify: `gsb/reports.py`
- Modify: `gsb/public_sections.py`
- Modify: `gsb/incremental_project.py`
- Test: `tests/test_reports.py`

**Interfaces:**
- Consumes: existing run records containing `tests[].table`, run id, attempt, branch, and timestamps.
- Produces: `summary_table_history(runs, limit=30)` and `tests.data.summary_table_history` with public run metadata and table rows.

- [x] **Step 1: Write failing unit tests**
  - Add a test that creates two release tables across runs plus an older attempt of the newest run and asserts the history excludes the older attempt, orders newest first, and preserves only declared table cells.
  - Add a test that a non-release table remains available to the generic `summary_tables()` path while the history helper can be filtered by group key.

- [x] **Step 2: Run the focused tests and verify they fail**

Run: `python -m unittest tests.test_reports.ReportsTests.test_summary_table_history_keeps_latest_attempts -v`
Expected: FAIL because `summary_table_history` is not defined.

- [x] **Step 3: Implement `summary_table_history` in `gsb/reports.py`**
  - Reuse the existing attempt selection contract.
  - Return entries in newest-first order, cap at `limit`, and include only table metadata already allowed by `summary_tables()`.
  - Add an optional `group_key` filter so release history can be selected without changing generic behavior.

- [x] **Step 4: Thread the history through both collectors**
  - Add `summary_table_history` to `public_tests()` for the current run set.
  - In `incremental_project.py`, compute the history from durable `table_runs` alongside `summary_tables()` so older release runs survive the 100-run window.

- [x] **Step 5: Run focused Python tests**

Run: `python -m unittest tests.test_reports -v`
Expected: PASS for the report suite.

- [x] **Step 6: Commit**

```bash
git add gsb/reports.py gsb/public_sections.py gsb/incremental_project.py tests/test_reports.py
git commit -m "feat: retain release summary table history"
```

### Task 2: Render collapsible BiomniBench score trends

**Files:**
- Modify: `static/app.js`
- Modify: `site/app.js`
- Modify: `static/style.css`
- Modify: `site/style.css`
- Test: `test/journey-board.spec.cjs`

**Interfaces:**
- Consumes: `tests.data.summary_tables` and `tests.data.summary_table_history` from Task 1.
- Produces: release-specific DOM with `.biomni-score-list`, `.biomni-score-case`, `.biomni-score-chart`, and one `score-line` series per expanded case.

- [x] **Step 1: Write the failing Playwright test**
  - Route a snapshot containing a release `case execution` table with `da-10-1`, `da-10-3`, and one non-Biomni case plus two history entries with different scores.
  - Assert the release page contains only the two `da-*` names, hides the generic metrics, leaves details closed by default, and renders a score line after clicking one case.
  - Assert a non-release summary table still renders its normal table.

- [x] **Step 2: Run the focused browser test and verify it fails**

Run: `node .e2e/node_modules/playwright/cli.js test test/journey-board.spec.cjs -g "BiomniBench-DA release score trends" --config test/playwright.config.cjs`
Expected: FAIL because the release table is still rendered as a generic table.

- [x] **Step 3: Implement the specialized renderer in `static/app.js`**
  - Add release/group/title detection and `da-*` row filtering.
  - Aggregate current and historical tables by case.
  - Parse numeric score values only; keep missing values absent.
  - Render default-closed `<details>` entries and an SVG score chart with date labels, score axis, dots, and run links in tooltips.
  - Make `summaryTables()` choose the specialized path only for release `case execution`; keep the existing generic table path unchanged.

- [x] **Step 4: Mirror the generated site asset**
  - Apply the same implementation to `site/app.js`, which is served by the committed Pages site and is not rebuilt at browser runtime.

- [x] **Step 5: Add chart and responsive styles**
  - Add fixed score-line color, chart grid/labels, collapsed-case affordance, and narrow-screen rules to both CSS copies.

- [x] **Step 6: Run the focused browser test and verify it passes**

Run: `node .e2e/node_modules/playwright/cli.js test test/journey-board.spec.cjs -g "BiomniBench-DA release score trends" --config test/playwright.config.cjs`
Expected: PASS.

- [x] **Step 7: Commit**

```bash
git add static/app.js site/app.js static/style.css site/style.css test/journey-board.spec.cjs
git commit -m "feat: chart BiomniBench release scores"
```

### Task 3: Full verification and documentation

**Files:**
- Modify: `docs/dashboard-pages.md`
- Modify: `test/prepare-site.py` only if fixture contract needs explicit history coverage.

- [x] **Step 1: Update the E2E page documentation**
  - Document that L5 release shows only BiomniBench-DA case names and expands score history charts; keep the generic table behavior documented for other groups.

- [x] **Step 2: Run the relevant Python and browser suites**

Run: `PYTHONDONTWRITEBYTECODE=1 python -m unittest discover -s tests -v`
Expected: Existing known baseline failure, if still present, is reported separately; no new failures from this feature.

Run: `node .e2e/node_modules/playwright/cli.js test --config test/playwright.config.cjs`
Expected: PASS for the full browser suite.

- [x] **Step 3: Inspect the final diff and status**

Run: `git diff --check; git status --short --branch`
Expected: no whitespace errors; only feature files and generated documentation are changed.

- [x] **Step 4: Commit**

```bash
git add docs/dashboard-pages.md test/prepare-site.py
git commit -m "docs: describe BiomniBench score trends"
```\n
