"""Keep the Pages snapshot small enough for browsers to download and parse.

Collect can accumulate heavy copies (CI lane cells, coverage file sources,
per-line tests, issue bodies). The live board only needs a capped view; full
history stays under site/data/history/.
"""
from __future__ import annotations

import copy
import json

# Soft budget for site/data/snapshot.json on GitHub Pages.
TARGET_BYTES = 3 * 1024 * 1024
HARD_BYTES = 4 * 1024 * 1024

MAX_RUNS_PER_DAY = 20
MAX_ISSUE_ITEMS = 500
MAX_CLOSED_RECENT = 25
MAX_PR_ITEMS = 40
MAX_QUALITY_RUNS = 24
MAX_BOARD_OPEN_ISSUES = 500
MAX_BOARD_ITEMS = 120
MAX_BODY = 1200
MAX_SCORE_POINTS = 12
MAX_COVERAGE_HISTORY = 45
MAX_SUMMARY_HISTORY = 8


def snapshot_bytes(doc: dict) -> int:
    return len(json.dumps(doc, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))


def slim_for_pages(doc: dict | None, *, target_bytes: int = TARGET_BYTES) -> dict:
    """Return a deep-copied, size-capped snapshot safe to publish to Pages."""
    if not isinstance(doc, dict):
        return {}
    out = copy.deepcopy(doc)
    prev_limits = out.get("limits")
    prev_notes = []
    if isinstance(prev_limits, dict):
        prev_limits.pop("snapshot_bytes", None)
        prev_limits.pop("snapshot_target_bytes", None)
        old_notes = prev_limits.pop("snapshot_slim", None)
        if isinstance(old_notes, list):
            prev_notes = [n for n in old_notes if isinstance(n, str)]
        if not prev_limits:
            out.pop("limits", None)
    notes = list(prev_notes)
    _slim_ci_lanes(out, notes)
    _slim_work_items(out, notes)
    _slim_tests_tree((out.get("sections") or {}).get("tests"), keep_sources=True, notes=notes)
    for key, section in list((out.get("line_sections") or {}).items()):
        if not isinstance(section, dict):
            continue
        _slim_ci_lanes_data(((section.get("ci") or {}).get("data") or {}), notes)
        # Discovered release-* lines only need CI on the board; drop duplicated tests.
        if str(key).startswith("release-"):
            section.pop("tests", None)
            if "release-line-tests-dropped" not in notes:
                notes.append("release-line-tests-dropped")
            continue
        # Configured non-default lines: keep light tests without per-file sources.
        _slim_tests_tree(section.get("tests"), keep_sources=False, notes=notes)
    _slim_quality(out, notes)
    _slim_board(out, notes)
    _rebuild_details(out, notes)

    size = snapshot_bytes(out)
    if size > target_bytes:
        _aggressive_trim(out, notes)
        size = snapshot_bytes(out)
    if size > target_bytes:
        _emergency_trim(out, notes)
        size = snapshot_bytes(out)
    if size > HARD_BYTES:
        notes.append("snapshot-over-hard-budget")

    limits = out.setdefault("limits", {})
    if isinstance(limits, dict):
        limits["snapshot_bytes"] = size
        limits["snapshot_target_bytes"] = target_bytes
        if notes:
            limits["snapshot_slim"] = notes[:20]
    return out


def _slim_ci_lanes(doc, notes):
    data = ((doc.get("sections") or {}).get("ci") or {}).get("data") or {}
    _slim_ci_lanes_data(data, notes)


def _slim_ci_lanes_data(data, notes):
    lanes = data.get("lanes") if isinstance(data, dict) else None
    if not isinstance(lanes, dict):
        return
    for lane in lanes.get("lanes") or []:
        if not isinstance(lane, dict):
            continue
        days = lane.get("days")
        if not isinstance(days, list):
            continue
        totals = []
        changed = False
        for index, cell in enumerate(days):
            if not isinstance(cell, list):
                totals.append(0)
                continue
            totals.append(len(cell))
            if len(cell) <= MAX_RUNS_PER_DAY:
                days[index] = [_slim_lane_run(run) for run in cell]
                continue
            # Keep failures / running first, then newest (cells are earliest_first).
            ranked = []
            for offset, run in enumerate(cell):
                outcome = run.get("outcome") if isinstance(run, dict) else None
                # Prefer failures/running, then newest (higher offset).
                rank = (0 if outcome in ("failure", "running") else 1, -offset)
                ranked.append((rank, offset, run))
            ranked.sort()
            chosen = {offset for _, offset, _ in ranked[:MAX_RUNS_PER_DAY]}
            days[index] = [_slim_lane_run(run) for offset, run in enumerate(cell) if offset in chosen]
            changed = True
        if any(total > MAX_RUNS_PER_DAY for total in totals):
            lane["day_totals"] = totals
            changed = True
        if changed and "ci-lanes-capped" not in notes:
            notes.append("ci-lanes-capped")


def _slim_lane_run(run):
    if not isinstance(run, dict):
        return run
    out = {k: run.get(k) for k in (
        "id", "attempt", "url", "workflow", "event", "manual", "status", "conclusion",
        "outcome", "duration_s", "branch", "sha", "pr", "pr_linked", "created_at", "time")}
    title = run.get("title") or ""
    if title:
        out["title"] = title[:72]
    return out


def _strip_item_body(item):
    if not isinstance(item, dict):
        return item
    out = dict(item)
    out.pop("body", None)
    return out


def _slim_work_items(doc, notes):
    for root_key in ("issues", "prs"):
        block = doc.get(root_key)
        if not isinstance(block, dict):
            continue
        _cap_lists(block, root_key, notes)
        sec = ((doc.get("sections") or {}).get(root_key) or {}).get("data")
        if isinstance(sec, dict):
            _cap_lists(sec, root_key, notes)


def _cap_lists(block, kind, notes):
    caps = {
        "items": MAX_ISSUE_ITEMS if kind == "issues" else MAX_PR_ITEMS,
        "closed_recent": MAX_CLOSED_RECENT,
        "recent": 15,
        "oldest": 10,
        "recent_merged": 15,
        "recent_closed_unmerged": 10,
    }
    for key, limit in caps.items():
        rows = block.get(key)
        if isinstance(rows, list):
            if len(rows) > limit:
                block[key] = [_strip_item_body(row) for row in rows[:limit]]
                if f"{kind}-{key}-capped" not in notes:
                    notes.append(f"{kind}-{key}-capped")
            else:
                block[key] = [_strip_item_body(row) for row in rows]


def _slim_tests_tree(section, *, keep_sources: bool, notes):
    if not isinstance(section, dict):
        return
    data = section.get("data")
    if not isinstance(data, dict):
        return
    tree = data.get("tree")
    if isinstance(tree, dict) and "files" in tree:
        data["tree"] = {k: v for k, v in tree.items() if k != "files"}
        if "tests-tree-files-dropped" not in notes:
            notes.append("tests-tree-files-dropped")
    for key in ("summary_table_history", "summary_tables", "executed", "artifacts_recent", "score_runs"):
        rows = data.get(key)
        if isinstance(rows, list) and len(rows) > MAX_SUMMARY_HISTORY:
            data[key] = rows[:MAX_SUMMARY_HISTORY]
    history = data.get("score_history")
    if isinstance(history, dict):
        for case, points in list(history.items()):
            if isinstance(points, list):
                trimmed = points[-MAX_SCORE_POINTS:]
                history[case] = [_slim_score_point(point) for point in trimmed]
    coverage = data.get("coverage")
    if isinstance(coverage, dict):
        _slim_coverage(coverage, keep_sources=keep_sources, notes=notes)


def _slim_score_point(point):
    if not isinstance(point, dict):
        return point
    out = {k: point.get(k) for k in (
        "attempt", "created_at", "delivery", "duration_ms", "family", "metrics",
        "quality_status", "run_id", "url", "case", "status", "score")}
    # Drop bulky journey prose from history points; latest report still has detail.
    return {k: v for k, v in out.items() if v is not None}


def _slim_coverage(coverage, *, keep_sources: bool, notes):
    if isinstance(coverage.get("attempts"), list) and len(coverage["attempts"]) > 8:
        coverage["attempts"] = coverage["attempts"][:8]
    languages = coverage.get("languages")
    if not isinstance(languages, dict):
        return
    for lang, dataset in languages.items():
        if not isinstance(dataset, dict):
            continue
        hist = dataset.get("history")
        if isinstance(hist, list) and len(hist) > MAX_COVERAGE_HISTORY:
            dataset["history"] = hist[-MAX_COVERAGE_HISTORY:]
        current = dataset.get("current")
        if isinstance(current, dict):
            if not keep_sources and "sources" in current:
                current = dict(current)
                current.pop("sources", None)
                dataset["current"] = current
                if "coverage-sources-dropped" not in notes:
                    notes.append("coverage-sources-dropped")
            elif keep_sources and isinstance(current.get("sources"), list) and len(current["sources"]) > 2500:
                # Pathological; keep groups only.
                current = dict(current)
                current.pop("sources", None)
                dataset["current"] = current
                if "coverage-sources-dropped" not in notes:
                    notes.append("coverage-sources-dropped")
        prs = dataset.get("pull_requests")
        if isinstance(prs, list) and len(prs) > 8:
            dataset["pull_requests"] = prs[:8]


def _slim_quality(doc, notes):
    quality = doc.get("quality")
    if not isinstance(quality, dict):
        return
    runs = quality.get("runs")
    if not isinstance(runs, list):
        return
    if len(runs) > MAX_QUALITY_RUNS:
        runs = runs[:MAX_QUALITY_RUNS]
        notes.append("quality-runs-capped")
    slimmed = []
    for run in runs:
        if not isinstance(run, dict):
            slimmed.append(run)
            continue
        row = dict(run)
        jobs = row.get("jobs")
        if isinstance(jobs, list) and len(jobs) > 20:
            row["jobs"] = jobs[:20]
        tests = row.get("tests")
        if isinstance(tests, list) and len(tests) > 10:
            row["tests"] = tests[:10]
        slimmed.append(row)
    quality["runs"] = slimmed


def _slim_board(doc, notes):
    board = doc.get("board")
    if not isinstance(board, dict):
        return
    items = board.get("items")
    if not isinstance(items, list):
        return
    # Keep open issues in their own quota so active PRs/closed items never evict them.
    kept = []
    open_issue_count = 0
    other_count = 0
    capped = False
    for item in items:
        is_open_issue = isinstance(item, dict) and item.get("kind") == "issue" and item.get("state") == "open"
        if is_open_issue:
            if open_issue_count < MAX_BOARD_OPEN_ISSUES:
                kept.append(item)
                open_issue_count += 1
            else:
                capped = True
        else:
            if other_count < MAX_BOARD_ITEMS:
                kept.append(item)
                other_count += 1
            else:
                capped = True
    if capped:
        board["items"] = kept
        notes.append("board-items-capped")


def _iter_detail_rows(doc):
    issues = doc.get("issues") if isinstance(doc.get("issues"), dict) else {}
    prs = doc.get("prs") if isinstance(doc.get("prs"), dict) else {}
    yield "issue", list(issues.get("items") or []) + list(issues.get("closed_recent") or [])
    yield "pr", list(prs.get("items") or []) + list(prs.get("recent_merged") or []) + list(prs.get("recent_closed_unmerged") or [])


def _rebuild_details(doc, notes):
    old = doc.get("details") if isinstance(doc.get("details"), dict) else {}
    details = {}
    for kind, rows in _iter_detail_rows(doc):
        for row in rows:
            if not isinstance(row, dict) or row.get("number") is None:
                continue
            key = f"{kind}:{row['number']}"
            prev = old.get(key) if isinstance(old.get(key), dict) else {}
            body = prev.get("body")
            if body is None:
                body = row.get("body") or ""
            if isinstance(body, str) and len(body) > MAX_BODY:
                body = body[:MAX_BODY] + "\n…"
                if "details-body-truncated" not in notes:
                    notes.append("details-body-truncated")
            details[key] = {
                "body": body or "",
                "cross_references": prev.get("cross_references") or [],
            }
    doc["details"] = details


def _aggressive_trim(doc, notes):
    """Second pass when still over the soft budget."""
    # Drop per-file coverage sources on the default line too; groups remain.
    _slim_tests_tree((doc.get("sections") or {}).get("tests"), keep_sources=False, notes=notes)
    for section in (doc.get("line_sections") or {}).values():
        if isinstance(section, dict):
            _slim_tests_tree(section.get("tests"), keep_sources=False, notes=notes)
    details = doc.get("details")
    if isinstance(details, dict):
        for value in details.values():
            if isinstance(value, dict) and isinstance(value.get("body"), str) and len(value["body"]) > 600:
                value["body"] = value["body"][:600] + "\n…"
    quality = doc.get("quality")
    if isinstance(quality, dict) and isinstance(quality.get("runs"), list):
        for run in quality["runs"]:
            if isinstance(run, dict):
                run.pop("jobs", None)
                run.pop("tests", None)
    if "aggressive-trim" not in notes:
        notes.append("aggressive-trim")


def _emergency_trim(doc, notes):
    """Last resort: strip bulky nested CI/test payloads from non-default lines."""
    line_sections = doc.get("line_sections")
    if isinstance(line_sections, dict):
        for key, section in list(line_sections.items()):
            if not isinstance(section, dict):
                continue
            ci = section.get("ci")
            if isinstance(ci, dict) and isinstance(ci.get("data"), dict):
                data = ci["data"]
                lanes = data.get("lanes")
                if isinstance(lanes, dict):
                    for lane in lanes.get("lanes") or []:
                        if isinstance(lane, dict) and isinstance(lane.get("days"), list):
                            # Keep only the newest 14 days of cells.
                            days = lane["days"]
                            if len(days) > 14:
                                keep_from = len(days) - 14
                                lane["days"] = [[] for _ in range(keep_from)] + days[keep_from:]
                                if isinstance(lane.get("day_totals"), list) and len(lane["day_totals"]) == len(days):
                                    lane["day_totals"] = [0] * keep_from + lane["day_totals"][keep_from:]
            section.pop("tests", None)
    details = doc.get("details")
    if isinstance(details, dict):
        for key, value in list(details.items()):
            if isinstance(value, dict) and isinstance(value.get("body"), str) and len(value["body"]) > 800:
                value["body"] = value["body"][:800] + "\n…"
    if "emergency-trim" not in notes:
        notes.append("emergency-trim")
