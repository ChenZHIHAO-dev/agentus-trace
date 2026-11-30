"""Permanent tests for the publication path guard; no real session data."""
import importlib.util
import pathlib
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location("public_guard", ROOT / "scripts" / "check_public_files.py")
GUARD = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(GUARD)


class PublicBoundaryTests(unittest.TestCase):
    def test_private_instruction_spellings(self):
        for path in ("AGENTS.md", "agent.md", "nested/Agents.MD", "AGENTS.override.md", "CLAUDE.md"):
            with self.subTest(path=path):
                self.assertIsNotNone(GUARD.private_reason(path))

    def test_private_notes_and_experiments(self):
        for path in (".local/PLAN.md", ".scratch/check.py", ".codex/config.toml", "docs/internal/note.md", "progress.md"):
            with self.subTest(path=path):
                self.assertIsNotNone(GUARD.private_reason(path))

    def test_sensitive_captures(self):
        for path in (".env", ".env.local", "data/session.jsonl", "data/session.jsonl.zst", "state.sqlite-wal", "secret.key", "trace.har", "a.db-shm", "note.bak"):
            with self.subTest(path=path):
                self.assertIsNotNone(GUARD.private_reason(path))

    def test_public_source_tests_and_synthetic_media(self):
        for path in ("README.md", "README.en.md", "LICENSE", "src/core/events.ts", "tests/fixtures/synthetic/events.json", "docs/media/synthetic-timeline.png", ".env.example", ".codex-plugin/plugin.json"):
            with self.subTest(path=path):
                self.assertIsNone(GUARD.private_reason(path))

    def test_nested_module_guidance_stays_private(self):
        for path in ("src/AGENTS.md", "src/core/AGENTS.md", "src/adapters/AGENTS.md", "src/reader/AGENTS.md", "src/host/AGENTS.md", "src/ui/AGENTS.md", "tests/AGENTS.md", "scripts/AGENTS.md"):
            with self.subTest(path=path):
                self.assertIsNotNone(GUARD.private_reason(path))

    def test_windows_path_separators(self):
        self.assertIsNotNone(GUARD.private_reason(r".local\notes.md"))


if __name__ == "__main__":
    unittest.main()
