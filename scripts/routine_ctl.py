#!/usr/bin/env python3
"""Deterministic steps of the daily research routine.

  sync                 fetch, switch the project folder to routine/site-research
                       and bring it up to date (never discards unmerged research,
                       refuses when the folder has uncommitted changes).
                       Prints JSON: pr, age_days, action.
  done                 switch the folder back to the branch it was on before sync.
  comments             list review comments on the open PR that have no reply
                       starting "Fixed in" or "Not changed:".
  reply ID TEXT        reply to review comment ID.
  checks               run the four local checks the routine needs before a commit.
  closeout [--merge]   exit 0 only when the PR is >= 3 days old, every comment is
                       answered, CI is green and local checks pass; --merge then
                       merges with a merge commit.
  clock start|status   start the 25-minute clock / print elapsed minutes and phase.

The routine works in the one project folder. It makes no worktree or second
clone; `sync` removes the worktree older versions made, once that is clean.
Its clock and the branch to return to are kept inside the git directory, so
the folder itself gains no files.

Run from anywhere; paths come from this file's location.
"""
from __future__ import annotations

import datetime as dt
import json
import subprocess
import sys
import time
from pathlib import Path

CODE = Path(__file__).resolve().parent.parent
MAIN = CODE  # the one project folder; tests point this at a scratch repository
LEGACY_WORKTREE = Path(".claude") / "worktrees" / "routine-site-research"
BRANCH = "routine/site-research"
REPO = "pranava0x0/brownfield-opportunities"
GIT = "/Library/Developer/CommandLineTools/usr/bin/git"
GH = str(Path.home() / ".local" / "bin" / "gh")
PY = str(MAIN / ".venv" / "bin" / "python")
CLOSEOUT_DAYS = 3
CLOCK = "routine-clock"
PREVIOUS = "routine-previous-branch"
PHASES = [(14, "research ok"), (18, "no new research: finish checks"), (25, "wrap up now"), (999, "over budget: stop")]


def run(*cmd: str, cwd: Path | None = None, check: bool = True) -> str:
    out = subprocess.run(cmd, cwd=cwd or MAIN, capture_output=True, text=True)
    if check and out.returncode:
        raise SystemExit(f"$ {' '.join(cmd)}\n{out.stderr.strip()}")
    return out.stdout.strip()


def git(*args: str, cwd: Path | None = None, check: bool = True) -> str:
    return run(GIT, "-C", str(cwd or MAIN), *args, check=check)


def state_file(name: str) -> Path:
    return Path(git("rev-parse", "--absolute-git-dir")) / name


def dirty(cwd: Path | None = None) -> bool:
    """Uncommitted changes to tracked files. Untracked files do not move with a branch switch."""
    return bool(git("status", "--porcelain", "--untracked-files=no", cwd=cwd))


def open_pr() -> dict | None:
    prs = json.loads(run(GH, "pr", "list", "--repo", REPO, "--head", BRANCH, "--state", "open",
                         "--json", "number,createdAt"))
    return prs[0] if prs else None


def age_days(pr: dict) -> float:
    created = dt.datetime.fromisoformat(pr["createdAt"].replace("Z", "+00:00"))
    return (dt.datetime.now(dt.timezone.utc) - created).total_seconds() / 86400


DOSSIERS = "docs/data/site-research.json"


def _dossiers(rev: str) -> dict[str, dict]:
    return {d["id"]: d for d in json.loads(git("show", f"{rev}:{DOSSIERS}"))["sites"]}


def resolve_merge_conflict(base: str) -> str:
    """The dossier file is one JSON line, so any two edits to it conflict even
    when they touch different sites (PR #44, 2026-10-19). Take main's file and
    replace the branch's changed dossiers exactly. Ordinary research ingestion
    unions history, which would undo deliberate deletions in a corrected dossier.
    Any other conflicting file is a human decision: abort and say so."""
    unmerged = set(git("diff", "--name-only", "--diff-filter=U").split())
    if unmerged != {DOSSIERS}:
        git("merge", "--abort", check=False)
        return f"MERGE CONFLICT in {sorted(unmerged)}: aborted; the PR stays conflicting, report it"
    ours, theirs_base = _dossiers("HEAD"), _dossiers(base)
    changed = [d for i, d in ours.items() if d != theirs_base.get(i)]
    main_now = _dossiers("MERGE_HEAD")
    both = sorted(d["id"] for d in changed if main_now.get(d["id"]) != theirs_base.get(d["id"]))
    if both:
        # site_research.merge() lets the incoming copy win on equal dates, which would
        # silently revert a same-day correction on main (PR #44 review).
        git("merge", "--abort", check=False)
        return f"MERGE CONFLICT: main and the branch both changed {both}: aborted; resolve those dossiers deliberately"
    git("checkout", "--theirs", DOSSIERS)
    # Same-site edits were ruled out above, so these complete branch versions
    # are authoritative; do not re-ingest them through the history union.
    for d in changed:
        main_now[d["id"]] = d
    if str(CODE) not in sys.path:
        sys.path.insert(0, str(CODE))
    from scripts.site_research import write_payload
    write_payload(list(main_now.values()), MAIN / DOSSIERS)
    run(PY, "scripts/site_research.py", "validate")
    git("add", DOSSIERS)
    git("commit", "-m", "Merge origin/main into routine/site-research (union of dossiers)")
    return f"merged origin/main; re-added {len(changed)} dossiers over main's file"


def retire_legacy_worktree() -> None:
    """Older versions kept a second copy of the project in a worktree. Remove it
    once it holds nothing uncommitted; its commits stay on the branch."""
    old = MAIN / LEGACY_WORKTREE
    if not old.exists():
        return
    if git("status", "--porcelain", cwd=old):
        raise SystemExit(f"{LEGACY_WORKTREE} has uncommitted changes: stop and report, never discard research")
    git("worktree", "remove", str(old))


def enter_branch() -> None:
    """Put the project folder on the routine branch and remember where it was."""
    here = git("rev-parse", "--abbrev-ref", "HEAD")
    if here == BRANCH:
        return
    state_file(PREVIOUS).write_text(git("rev-parse", "HEAD") if here == "HEAD" else here)
    # Local branch, else the pushed branch (the open PR's commits), else main.
    if git("branch", "--list", BRANCH):
        git("checkout", BRANCH)
    elif git("branch", "-r", "--list", f"origin/{BRANCH}"):
        git("checkout", "--track", "-b", BRANCH, f"origin/{BRANCH}")
    else:
        git("checkout", "--no-track", "-b", BRANCH, "origin/main")


def done() -> str:
    """Return the folder to the branch it was on before sync."""
    marker = state_file(PREVIOUS)
    if not marker.exists():
        return "the folder was already on the routine branch; left as it is"
    if dirty():
        raise SystemExit("uncommitted changes on the routine branch: commit them or stop and report")
    previous = marker.read_text().strip()
    git("checkout", previous)
    marker.unlink()
    return f"back on {previous}"


def sync() -> dict:
    git("fetch", "origin", "--prune")
    if dirty():
        raise SystemExit("the project folder has uncommitted changes: stop and report, the routine never moves work in progress")
    retire_legacy_worktree()
    enter_branch()
    if not git("merge-base", "HEAD", "origin/main", check=False):
        done()
        raise SystemExit("this folder shares no history with origin/main (the remote was rewritten): "
                         "stop and report; the folder must be reset to origin first")
    pr = open_pr()
    if pr:
        base = git("merge-base", "HEAD", "origin/main")
        if subprocess.run([GIT, "-C", str(MAIN), "merge", "--no-edit", "origin/main"], capture_output=True).returncode:
            action = resolve_merge_conflict(base)
        else:
            action = "merged origin/main into the PR branch"
    elif subprocess.run([GIT, "-C", str(MAIN), "merge", "--ff-only", "origin/main"], capture_output=True).returncode == 0:
        action = "fast-forwarded to origin/main"
    elif not git("log", "--oneline", "origin/main..HEAD"):
        git("reset", "--hard", "origin/main")
        action = "reset to origin/main (branch had no unmerged commits)"
    else:
        done()
        raise SystemExit("branch has commits not in main and no open PR: stop and report, never discard research")
    return {"pr": pr and pr["number"], "age_days": pr and round(age_days(pr), 2), "action": action}


def unanswered(pr_number: int) -> list[dict]:
    # --paginate prints one JSON array per page; --jq '.[]' flattens to one object per line.
    lines = run(GH, "api", "--paginate", f"repos/{REPO}/pulls/{pr_number}/comments", "--jq", ".[]").splitlines()
    comments = [json.loads(line) for line in lines if line.strip()]
    replied = {c["in_reply_to_id"] for c in comments
               if c.get("in_reply_to_id") and c["body"].startswith(("Fixed in", "Not changed:"))}
    return [{"id": c["id"], "path": c["path"], "line": c.get("line"), "body": c["body"][:700]}
            for c in comments if not c.get("in_reply_to_id") and c["id"] not in replied]


def local_checks() -> list[str]:
    cmds = [
        [PY, "scripts/site_research.py", "validate"],
        [PY, "-m", "pytest", "tests/test_site_research.py", "-q", "-p", "no:cacheprovider"],
        [PY, "scripts/validate_data.py", "--only", "site-research-contract"],
        [PY, "scripts/research_queue.py", "check"],
    ]
    failed = []
    for c in cmds:
        if subprocess.run(c, cwd=MAIN, capture_output=True).returncode:
            failed.append(" ".join(c[1:]))
    return failed


def closeout(merge: bool) -> int:
    pr = open_pr()
    if not pr:
        print("no open PR")
        return 1
    reasons = []
    if age_days(pr) < CLOSEOUT_DAYS:
        reasons.append(f"PR is {age_days(pr):.1f} days old (needs {CLOSEOUT_DAYS})")
    if (left := unanswered(pr["number"])):
        reasons.append(f"{len(left)} unanswered review comments")
    checks = json.loads(run(GH, "pr", "checks", str(pr["number"]), "--repo", REPO, "--json", "name,bucket", check=False) or "[]")
    if not checks or any(c["bucket"] != "pass" for c in checks):
        reasons.append("CI not all green: " + ", ".join(f"{c['name']}={c['bucket']}" for c in checks))
    if (failed := local_checks()):
        reasons.append("local checks failed: " + "; ".join(failed))
    if reasons:
        print("not ready:\n- " + "\n- ".join(reasons))
        return 1
    if merge:
        run(GH, "pr", "merge", str(pr["number"]), "--repo", REPO, "--merge")
        print(f"merged PR #{pr['number']}")
    else:
        print(f"PR #{pr['number']} ready to merge")
    return 0


def clock(action: str) -> None:
    if action == "start":
        state_file(CLOCK).write_text(str(int(time.time())))
        print("clock started")
        return
    minutes = (time.time() - int(state_file(CLOCK).read_text())) / 60
    phase = next(p for limit, p in PHASES if minutes < limit)
    print(f"{minutes:.1f} min · {phase}")


def main(argv: list[str]) -> int:
    if not argv or argv[0] in ("-h", "--help"):
        print(__doc__)
        return 0
    cmd = argv[0]
    if cmd == "sync":
        print(json.dumps(sync()))
    elif cmd == "comments":
        pr = open_pr()
        print(json.dumps(unanswered(pr["number"]) if pr else [], indent=1))
    elif cmd == "reply":
        pr = open_pr()
        run(GH, "api", f"repos/{REPO}/pulls/{pr['number']}/comments/{argv[1]}/replies", "-f", f"body={' '.join(argv[2:])}")
    elif cmd == "checks":
        failed = local_checks()
        print("\n".join(failed) or "all local checks pass")
        return 1 if failed else 0
    elif cmd == "closeout":
        return closeout("--merge" in argv)
    elif cmd == "done":
        print(done())
    elif cmd == "clock":
        clock(argv[1] if len(argv) > 1 else "status")
    else:
        raise SystemExit(f"unknown command {cmd!r}; see --help")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
