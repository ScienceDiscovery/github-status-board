import tempfile
import unittest
from pathlib import Path

from gsb.board import BoardStore, priority_from_labels
from gsb.collectors import parse_target_completion_date
from gsb.config import Config
from gsb.snapshot_slim import slim_for_pages


class BoardLabelPriorityTests(unittest.TestCase):
    def test_priority_from_labels_supports_converged_and_legacy_labels(self):
        self.assertEqual(priority_from_labels([{"name": "priority:P0"}]), "P0")
        self.assertEqual(priority_from_labels([{"name": "priority:P2"}]), "P2")
        self.assertEqual(priority_from_labels([{"name": "bug/P1"}]), "P1")
        self.assertEqual(priority_from_labels([{"name": "priority/major"}]), "P1")
        self.assertEqual(priority_from_labels([{"name": "bug/P3"}, {"name": "priority:P0"}]), "P0")
        self.assertIsNone(priority_from_labels([{"name": "bug"}, {"name": "area:desktop"}]))

    def test_board_derives_priority_from_github_labels_unless_overridden_locally(self):
        with tempfile.TemporaryDirectory() as directory:
            cfg = Config(repo="example/repo", data_dir=Path(directory))
            snapshot = {
                "repo": "example/repo",
                "generated_at": "2026-12-07T12:00:00Z",
                "sections": {
                    "issues": {
                        "data": {
                            "items": [
                                {
                                    "number": 10,
                                    "state": "open",
                                    "title": "P0 desktop issue",
                                    "url": "https://github.com/example/repo/issues/10",
                                    "labels": [{"name": "priority:P0"}, {"name": "area:desktop"}],
                                    "assignees": [],
                                    "updated_at": "2026-12-07T12:00:00Z",
                                },
                                {
                                    "number": 11,
                                    "state": "open",
                                    "title": "Legacy P2 issue",
                                    "url": "https://github.com/example/repo/issues/11",
                                    "labels": [{"name": "bug/P2"}],
                                    "assignees": [],
                                    "updated_at": "2026-12-07T11:00:00Z",
                                },
                            ],
                            "closed_recent": [],
                        }
                    },
                    "prs": {"data": {"items": [], "recent_merged": []}},
                },
            }

            public_board = BoardStore(cfg, persist=False).payload(snapshot)
            by_id = {item["id"]: item for item in public_board["items"]}
            self.assertEqual(by_id["issue:10"]["priority"], "P0")
            self.assertEqual(by_id["issue:10"]["areas"], ["area:desktop"])
            self.assertEqual(by_id["issue:11"]["priority"], "P2")
            self.assertIn("area:desktop", public_board["facets"]["areas"])

            local_board = BoardStore(cfg, persist=True)
            local_board.update_item("issue:10", {"priority": "P3"})
            updated = local_board.payload(snapshot)
            by_id_local = {item["id"]: item for item in updated["items"]}
            self.assertEqual(by_id_local["issue:10"]["priority"], "P3")
            self.assertEqual(by_id_local["issue:11"]["priority"], "P2")

            local_board.update_item("issue:10", {"priority": None})
            cleared = local_board.payload(snapshot)
            by_id_cleared = {item["id"]: item for item in cleared["items"]}
            self.assertIsNone(by_id_cleared["issue:10"]["priority"])

    def test_parse_target_completion_date_and_board_propagation(self):
        self.assertEqual(
            parse_target_completion_date("### Target Completion Date (完成时间)\n\n2026-12-08"),
            "2026-12-08",
        )
        self.assertEqual(
            parse_target_completion_date(
                "### Background\n\nHi\n\n### Target Completion Date (完成时间)\n\n2026-12-09 <!-- auto-completion-date:priority:P1 -->"
            ),
            "2026-12-09",
        )
        self.assertEqual(parse_target_completion_date("### 完成时间\n\n2026-12-10"), "2026-12-10")
        self.assertIsNone(parse_target_completion_date("### Target Completion Date (完成时间)\n\n_No response_"))
        self.assertIsNone(parse_target_completion_date("### Target Completion Date (完成时间)\n\n2026-99-99"))
        self.assertIsNone(parse_target_completion_date("No completion section here"))

        with tempfile.TemporaryDirectory() as directory:
            cfg = Config(repo="example/repo", data_dir=Path(directory))
            snapshot = {
                "repo": "example/repo",
                "generated_at": "2026-12-08T02:00:00Z",
                "sections": {
                    "issues": {
                        "data": {
                            "items": [
                                {
                                    "number": 20,
                                    "state": "open",
                                    "title": "Explicit field",
                                    "url": "https://github.com/example/repo/issues/20",
                                    "labels": [{"name": "priority:P0"}],
                                    "assignees": [],
                                    "target_completion_date": "2026-12-08",
                                    "updated_at": "2026-12-08T02:00:00Z",
                                },
                                {
                                    "number": 21,
                                    "state": "open",
                                    "title": "Fallback from body",
                                    "url": "https://github.com/example/repo/issues/21",
                                    "labels": [{"name": "priority:P1"}],
                                    "assignees": [],
                                    "body": "### Target Completion Date (完成时间)\n\n2026-12-09 <!-- auto-completion-date:priority:P1 -->",
                                    "updated_at": "2026-12-08T01:00:00Z",
                                },
                            ],
                            "closed_recent": [],
                        }
                    },
                    "prs": {"data": {"items": [], "recent_merged": []}},
                },
            }
            board = BoardStore(cfg, persist=False).payload(snapshot)
            by_id = {item["id"]: item for item in board["items"]}
            self.assertEqual(by_id["issue:20"]["target_completion_date"], "2026-12-08")
            self.assertEqual(by_id["issue:21"]["target_completion_date"], "2026-12-09")

    def test_slim_for_pages_preserves_open_issues_despite_many_recent_prs(self):
        prs = [
            {"id": f"pr:{n}", "kind": "pr", "state": "closed", "number": n, "updated_at": "2026-12-08T12:00:00Z"}
            for n in range(1, 141)
        ]
        open_issues = [
            {"id": f"issue:{n}", "kind": "issue", "state": "open", "number": n, "assignees": ["zhaochen39"], "updated_at": "2026-11-01T00:00:00Z"}
            for n in range(1, 151)
        ]
        doc = {"board": {"items": prs + open_issues}, "sections": {"issues": {"data": {"items": open_issues}}}}
        slim = slim_for_pages(doc)
        kept_open = [i for i in slim["board"]["items"] if i["kind"] == "issue" and i["state"] == "open"]
        kept_prs = [i for i in slim["board"]["items"] if i["kind"] == "pr"]
        self.assertEqual(len(kept_open), 150)
        self.assertEqual(len(kept_prs), 120)


if __name__ == "__main__":
    unittest.main()
