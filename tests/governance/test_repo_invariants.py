"""Fast (<0.3s) repository governance checks (stdlib Python only).

Enforces structural and hygiene invariants mechanically inside `just qa`:
- AGENTS.md stays under the 800-token ceiling
- Zero machine-local home directory path leaks in committed repo files
- Root Justfile declares an explicit `[default]` recipe
"""

from __future__ import annotations

import re
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
AGENTS_MD = REPO_ROOT / "AGENTS.md"
ROOT_JUSTFILE = REPO_ROOT / "Justfile"
AGENTS_TOKEN_CEILING = 800

LOCAL_PATH_PATTERNS = (
    re.compile(r"/" + r"home/[A-Za-z0-9._-]+/"),
    re.compile(r"/" + r"Users/[A-Za-z0-9._-]+/"),
    re.compile(r"[A-Za-z]:\\" + r"Users\\[A-Za-z0-9._-]+\\"),
)
SCAN_EXTENSIONS = {
    ".json",
    ".jsonc",
    ".just",
    ".md",
    ".py",
    ".sh",
    ".sql",
    ".toml",
    ".ts",
    ".vue",
    ".yaml",
    ".yml",
}
SCAN_FILENAMES = {"Justfile"}
SKIP_DIRS = {
    ".git",
    ".wrangler",
    "__pycache__",
    "build",
    "coverage",
    "dist",
    "node_modules",
}


class TrycycleGovernanceTests(unittest.TestCase):
    def test_agents_md_stays_under_token_ceiling(self) -> None:
        self.assertTrue(AGENTS_MD.is_file(), "AGENTS.md must exist at repository root")
        words = len(AGENTS_MD.read_text(encoding="utf-8").split())
        estimated_tokens = int(words * 1.33)
        self.assertLessEqual(
            estimated_tokens,
            AGENTS_TOKEN_CEILING,
            f"AGENTS.md is ~{estimated_tokens} tokens ({words} words), exceeding the "
            f"{AGENTS_TOKEN_CEILING}-token ceiling. Demote rules to tests, skills, or docs/adr/.",
        )

    def test_no_machine_local_path_leaks(self) -> None:
        leaks: list[str] = []
        for path in sorted(REPO_ROOT.rglob("*")):
            if any(part in SKIP_DIRS for part in path.parts):
                continue
            if not path.is_file():
                continue
            if path.suffix.lower() not in SCAN_EXTENSIONS and path.name not in SCAN_FILENAMES:
                continue
            text = path.read_text(encoding="utf-8", errors="ignore")
            for pat in LOCAL_PATH_PATTERNS:
                match = pat.search(text)
                if match:
                    leaks.append(f"{path.relative_to(REPO_ROOT)}: {match.group(0)}")
        self.assertEqual(leaks, [], f"Found machine-local path leaks: {leaks}")

    def test_root_justfile_has_explicit_default_recipe(self) -> None:
        self.assertTrue(ROOT_JUSTFILE.is_file(), "Root Justfile must exist")
        content = ROOT_JUSTFILE.read_text(encoding="utf-8")
        self.assertRegex(
            content,
            r"(?m)^\[default\]$",
            "Root Justfile must declare an explicit [default] attribute so bare `just` never runs an imported recipe.",
        )
        self.assertIn(
            "just --list",
            content,
            "Root Justfile [default] recipe must display `just --list`.",
        )


if __name__ == "__main__":
    unittest.main()
