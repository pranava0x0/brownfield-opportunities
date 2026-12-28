"""Tracked files hold no home-directory paths, personal mailboxes or session links.

The repository is public. A path under a home directory names the machine's user,
and a session link points at a private conversation. Write paths relative to the
repository root, and cite a public source instead of a local copy.
"""
from __future__ import annotations

import re
import subprocess
from pathlib import Path
from typing import List

ROOT = Path(__file__).resolve().parent.parent
SELF = "tests/test_no_personal_details.py"
# Third-party files we do not edit.
SKIP = (":!docs/vendor", ":!data/cache", f":!{SELF}")

PATTERNS = {
    "home directory path": r"(^|[^A-Za-z0-9_.])(/Users/[A-Za-z0-9_.-]+|/home/[A-Za-z][A-Za-z0-9_.-]*|C:\\Users\\)",
    "session scratch path": r"/tmp/claude|/private/var/folders/",
    "personal mailbox": r"[A-Za-z0-9._%+-]+@(gmail|googlemail|yahoo|outlook|hotmail|icloud|me|proton|protonmail)\.(com|me)",
    "session or thread link": r"claude\.ai/(code/session|chat/|project/)|Claude-Session:|session_0[A-Za-z0-9]{12,}",
}


def find(root: Path = ROOT) -> List[str]:
    """Lines in tracked text files that match any pattern, as `path:line:text`. One pass."""
    args = [arg for p in PATTERNS.values() for arg in ("-e", p)]
    out = subprocess.run(
        ["git", "grep", "-nIE", *args, "--", ".", *SKIP],
        cwd=root, capture_output=True, text=True,
    )
    if out.returncode not in (0, 1):  # 1 means no match
        raise RuntimeError(out.stderr.strip())
    return [line[:200] for line in out.stdout.splitlines()]


def test_tracked_files_hold_no_personal_details() -> None:
    found = find()
    assert not found, f"personal details in tracked files: {found[:20]}"


def test_the_patterns_catch_what_they_name() -> None:
    samples = {
        "home directory path": ['source "/Users/someone/Projects/x/env.sh"', "cd /home/someone/repo"],
        "session scratch path": ["copy at /tmp/claude-0/s/1/x.xlsx"],
        "personal mailbox": ["write to someone@gmail.com"],
        "session or thread link": ["https://claude.ai/code/session_01ABCDEFGHJKLMNP", "Claude-Session: x"],
    }
    for label, lines in samples.items():
        for line in lines:
            assert re.search(PATTERNS[label], line), (label, line)


def test_a_public_url_with_home_in_its_path_is_not_a_local_path() -> None:
    url = "https://www.dukeenergy.com/home/products/electric-transmission"
    assert not re.search(PATTERNS["home directory path"], url)
    assert not re.search(PATTERNS["personal mailbox"], "2497510+someone@users.noreply.github.com")


def test_find_sees_a_planted_path_through_git_grep(tmp_path: Path) -> None:
    planted = ["cd /Users/alice", "HOME=/home/alice", "/home/Alice/", "/Users/alice/x"]
    public = "https://www.dukeenergy.com/home/products/electric-transmission"
    (tmp_path / "notes.txt").write_text("\n".join([*planted, public]) + "\n")
    subprocess.run(["git", "init", "-q"], cwd=tmp_path, check=True)
    subprocess.run(["git", "add", "notes.txt"], cwd=tmp_path, check=True)
    assert find(tmp_path) == [f"notes.txt:{n}:{line}" for n, line in enumerate(planted, 1)]
