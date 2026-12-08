import json
import unittest

from gsb.snapshot_slim import HARD_BYTES, TARGET_BYTES, slim_for_pages, snapshot_bytes


def fat_snapshot():
    days = []
    for _ in range(30):
        days.append([
            {
                "id": i, "attempt": 1, "url": f"https://example.test/run/{i}",
                "workflow": "CI", "event": "pull_request", "manual": False,
                "status": "completed", "conclusion": "success", "outcome": "success",
                "duration_s": 12, "branch": "feature/x", "sha": "abcdef1", "pr": i,
                "pr_linked": True, "title": "x" * 120, "created_at": "2026-12-01T00:00:00Z",
                "time": "08:00",
            }
            for i in range(120)
        ])
    issues = {
        "items": [{"number": n, "title": f"i{n}", "body": "B" * 20000, "state": "open"} for n in range(1, 201)],
        "closed_recent": [{"number": n, "title": f"c{n}", "body": "C" * 8000, "state": "closed"} for n in range(300, 420)],
        "recent": [], "oldest": [],
    }
    prs = {
        "items": [{"number": n, "title": f"p{n}", "body": "P" * 9000, "state": "open"} for n in range(1, 90)],
        "recent_merged": [], "recent_closed_unmerged": [],
    }
    tests = {
        "status": "ok", "notes": [], "data": {
            "tree": {"files": [{"path": f"a/{i}.py"} for i in range(2000)], "total": 2000},
            "coverage": {"languages": {"node": {
                "current": {"kind": "authoritative", "sources": [{"path": f"f{i}", "totals": {}} for i in range(1500)],
                            "groups": [{"name": "pkg", "files": 1, "totals": {}}]},
                "history": [{"day": f"2026-01-{(i%28)+1:02d}", "value": 1} for i in range(90)],
                "pull_requests": [],
            }}},
            "score_history": {"CASE": [{"run_id": i, "journey": {"goal": "g" * 500}, "metrics": {}} for i in range(40)]},
            "summary_table_history": [{"table": list(range(100))} for _ in range(20)],
        },
    }
    return {
        "schema_version": 2,
        "generated_at": "2026-12-08T00:00:00Z",
        "issues": issues,
        "prs": prs,
        "sections": {
            "ci": {"status": "ok", "notes": [], "data": {"lanes": {"days": ["2026-12-01"] * 30, "lanes": [
                {"key": "pr", "label": "PR", "days": days, "summary": {"total": 3600, "success": 3600, "failure": 0, "cancelled": 0, "running": 0, "other": 0, "success_rate": 100, "median_duration_s": 12}},
            ]}}},
            "tests": tests,
            "issues": {"status": "ok", "notes": [], "data": issues},
            "prs": {"status": "ok", "notes": [], "data": prs},
        },
        "lines": [{"key": "main", "ref": "main", "default": True},
                  {"key": "release-abc", "ref": "releases/v9", "default": False}],
        "line_sections": {
            "release-abc": {
                "ci": {"status": "ok", "notes": [], "data": {"lanes": {"lanes": []}}},
                "tests": json.loads(json.dumps(tests)),
            }
        },
        "quality": {"runs": [{"id": i, "jobs": list(range(50)), "tests": list(range(30))} for i in range(80)]},
        "board": {"items": [{"id": f"issue:{i}"} for i in range(300)]},
        "details": {f"issue:{n}": {"body": "Z" * 20000, "cross_references": []} for n in range(1, 201)},
    }


class SnapshotSlimTests(unittest.TestCase):
    def test_caps_lanes_and_stays_under_budget(self):
        fat = fat_snapshot()
        self.assertGreater(snapshot_bytes(fat), HARD_BYTES)
        slim = slim_for_pages(fat)
        self.assertLessEqual(snapshot_bytes(slim), TARGET_BYTES)
        lane = slim["sections"]["ci"]["data"]["lanes"]["lanes"][0]
        self.assertEqual(lane["day_totals"][0], 120)
        self.assertLessEqual(len(lane["days"][0]), 24)
        self.assertNotIn("body", slim["issues"]["items"][0])
        self.assertLessEqual(len(slim["details"]["issue:1"]["body"]), 1210)
        # Discovered release lines lose heavy tests after aggressive trim.
        self.assertNotIn("tests", slim["line_sections"]["release-abc"])
        self.assertIn("snapshot_bytes", slim["limits"])


if __name__ == "__main__":
    unittest.main()
