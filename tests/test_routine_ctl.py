"""Research reuses the canonical checkout without disturbing unfinished work."""
import importlib.util
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("routine_ctl", ROOT / "scripts" / "routine_ctl.py")
routine_ctl = importlib.util.module_from_spec(spec)
spec.loader.exec_module(routine_ctl)


def _switch_args(monkeypatch, local: str, remote: str, base: str = "shared-base") -> list:
    calls = []

    def fake_git(*args, cwd=None, check=True):
        calls.append(args)
        if args[:2] == ("branch", "--list"):
            return local
        if args[:3] == ("branch", "-r", "--list"):
            return remote
        if args[0] == "merge-base":
            return base
        return ""

    monkeypatch.setattr(routine_ctl, "git", fake_git)
    monkeypatch.setattr(routine_ctl, "require_idle_checkout", lambda: "main")
    monkeypatch.setattr(routine_ctl, "open_pr", lambda: None)
    monkeypatch.setattr(routine_ctl.subprocess, "run", lambda *a, **k: type("R", (), {"returncode": 0})())
    routine_ctl.sync()
    assert not any(a[0] == "worktree" for a in calls)
    return next(a for a in calls if a[0] == "switch")


def test_pushed_branch_is_used_when_no_local_branch(monkeypatch):
    # The open PR's commits live on origin/<branch>; starting from main would drop them.
    args = _switch_args(monkeypatch, local="", remote="origin/routine/site-research")
    assert args[-1] == "origin/routine/site-research" and "--track" in args


def test_local_branch_wins(monkeypatch):
    args = _switch_args(monkeypatch, local="routine/site-research", remote="origin/routine/site-research")
    assert args == ("switch", "routine/site-research")


def test_main_when_branch_exists_nowhere(monkeypatch):
    args = _switch_args(monkeypatch, local="", remote="")
    assert args[-1] == "origin/main"


def test_rewritten_history_is_never_merged_silently(monkeypatch):
    with pytest.raises(SystemExit, match="unrelated history"):
        _switch_args(monkeypatch, local="routine/site-research", remote="", base="")


@pytest.fixture
def shared_repo(tmp_path, monkeypatch):
    repo = tmp_path / "repo"
    repo.mkdir()

    def git(*args):
        return subprocess.run(["git", "-C", str(repo), *args], check=True,
                              capture_output=True, text=True).stdout.strip()

    git("init", "-q", "-b", "main")
    git("config", "user.name", "Fixture")
    git("config", "user.email", "fixture@example.invalid")
    (repo / "saved.txt").write_text("saved\n")
    git("add", "saved.txt")
    git("commit", "-qm", "initial")
    git("branch", routine_ctl.BRANCH)
    monkeypatch.setattr(routine_ctl, "MAIN", repo)
    monkeypatch.setattr(routine_ctl, "WT", repo)
    monkeypatch.setattr(routine_ctl, "GIT", "git")
    return repo, git


@pytest.mark.parametrize("state", ["modified", "staged", "untracked", "other-branch", "detached", "rebase"])
def test_sync_preserves_busy_checkout(shared_repo, state):
    repo, git = shared_repo
    if state in {"modified", "staged"}:
        (repo / "saved.txt").write_text("unfinished\n")
        if state == "staged":
            git("add", "saved.txt")
    elif state == "untracked":
        (repo / "draft.txt").write_text("unfinished\n")
    elif state == "other-branch":
        git("switch", "-c", "another-task")
    elif state == "detached":
        git("switch", "--detach")
    else:
        (repo / ".git" / "rebase-merge").mkdir()
    before = (git("status", "--porcelain"), git("rev-parse", "HEAD"), git("branch", "--show-current"))
    with pytest.raises(SystemExit, match="unchanged"):
        routine_ctl.sync()  # fails before fetch: this fixture has no remote
    assert before == (git("status", "--porcelain"), git("rev-parse", "HEAD"), git("branch", "--show-current"))
    assert git("worktree", "list", "--porcelain").count("worktree ") == 1
    assert not (repo / ".claude").exists()


def test_finish_returns_clean_research_to_main(shared_repo):
    _, git = shared_repo
    git("switch", routine_ctl.BRANCH)
    routine_ctl.finish()
    assert git("branch", "--show-current") == "main"


def test_finish_keeps_unfinished_research(shared_repo):
    repo, git = shared_repo
    git("switch", routine_ctl.BRANCH)
    (repo / "saved.txt").write_text("unfinished research\n")
    with pytest.raises(SystemExit, match="unfinished work"):
        routine_ctl.finish()
    assert git("branch", "--show-current") == routine_ctl.BRANCH
    assert (repo / "saved.txt").read_text() == "unfinished research\n"


def test_dossier_conflict_is_resolved_by_union(tmp_path, monkeypatch):
    """Two edits to the one-line dossier file conflict in git even for different
    sites (PR #44); sync must keep both sets of dossiers."""
    import json
    import subprocess
    git = lambda *a, cwd: subprocess.run(["git", "-C", str(cwd), *a], check=True, capture_output=True, text=True).stdout.strip()
    repo = tmp_path / "r"
    repo.mkdir()
    git("init", "-q", "-b", "main", cwd=repo)
    git("config", "user.email", "t@t", cwd=repo)
    git("config", "user.name", "t", cwd=repo)
    (repo / "docs" / "data").mkdir(parents=True)
    f = repo / "docs" / "data" / "site-research.json"
    write = lambda ids: f.write_text(json.dumps({"sites": [{"id": i} for i in ids]}))
    write(["A"])
    git("add", ".", cwd=repo)
    git("commit", "-q", "-m", "base", cwd=repo)
    git("checkout", "-q", "-b", "branch", cwd=repo)
    write(["A", "B"])
    git("commit", "-qam", "branch", cwd=repo)
    git("checkout", "-q", "main", cwd=repo)
    write(["A", "C"])
    git("commit", "-qam", "main", cwd=repo)
    git("checkout", "-q", "branch", cwd=repo)
    monkeypatch.setattr(routine_ctl, "WT", repo)
    monkeypatch.setattr(routine_ctl, "GIT", "git")
    from scripts import site_research
    monkeypatch.setattr(site_research, 'write_payload',
                        lambda sites, path: path.write_text(json.dumps({'sites': sites})))
    added = []
    real_run = routine_ctl.run
    monkeypatch.setattr(routine_ctl, "run", lambda *c, **k: real_run(*c, **k) if c[0] == "git" else (added.append(c) or ""))
    base = git("merge-base", "HEAD", "main", cwd=repo)
    assert subprocess.run(["git", "-C", str(repo), "merge", "--no-edit", "main"], capture_output=True).returncode
    msg = routine_ctl.resolve_merge_conflict(base)
    assert "re-added 1 dossiers" in msg
    assert added and added[0][2] == "validate"
    assert {d['id'] for d in json.loads(f.read_text())['sites']} == {'A', 'B', 'C'}
    assert git("status", "--porcelain", cwd=repo) == ""


def test_same_site_changed_on_both_sides_is_not_silently_overwritten(tmp_path, monkeypatch):
    """PR #44 review: the branch copy must not revert a same-day correction on main."""
    import json
    import subprocess
    git = lambda *a, cwd: subprocess.run(["git", "-C", str(cwd), *a], check=True, capture_output=True, text=True).stdout.strip()
    repo = tmp_path / "r"
    repo.mkdir()
    git("init", "-q", "-b", "main", cwd=repo)
    git("config", "user.email", "t@t", cwd=repo)
    git("config", "user.name", "t", cwd=repo)
    (repo / "docs" / "data").mkdir(parents=True)
    f = repo / "docs" / "data" / "site-research.json"
    write = lambda note: f.write_text(json.dumps({"sites": [{"id": "A", "note": note}]}))
    write("base")
    git("add", ".", cwd=repo)
    git("commit", "-q", "-m", "base", cwd=repo)
    git("checkout", "-q", "-b", "branch", cwd=repo)
    write("branch")
    git("commit", "-qam", "branch", cwd=repo)
    git("checkout", "-q", "main", cwd=repo)
    write("main correction")
    git("commit", "-qam", "main", cwd=repo)
    git("checkout", "-q", "branch", cwd=repo)
    monkeypatch.setattr(routine_ctl, "WT", repo)
    monkeypatch.setattr(routine_ctl, "GIT", "git")
    base = git("merge-base", "HEAD", "main", cwd=repo)
    assert subprocess.run(["git", "-C", str(repo), "merge", "--no-edit", "main"], capture_output=True).returncode
    msg = routine_ctl.resolve_merge_conflict(base)
    assert "MERGE CONFLICT" in msg and "['A']" in msg
    assert json.loads(f.read_text())["sites"][0]["note"] == "branch"
    assert git("status", "--porcelain", cwd=repo) == ""


def test_disjoint_merge_preserves_deliberate_item_deletion(tmp_path, monkeypatch):
    import copy
    import json
    import subprocess
    import sys
    from tests.test_site_research import _entry, _corpus

    repo = tmp_path / 'repo'
    repo.mkdir()
    def git(*args):
        return subprocess.run(['git', '-C', str(repo), *args], check=True,
                              capture_output=True, text=True).stdout.strip()
    git('init', '-q', '-b', 'main')
    git('config', 'user.email', 'fixture@example.invalid')
    git('config', 'user.name', 'Fixture')
    data = _corpus(repo)
    (repo / 'docs').mkdir()
    data.rename(repo / 'docs' / 'data')
    f = repo / routine_ctl.DOSSIERS
    a = _entry()
    b = _entry(id='ACRES-1')
    def write(entries):
        f.write_text(json.dumps({'schema_version': 1, 'count': len(entries), 'sites': entries}))
    write([a, b])
    git('add', '.')
    git('commit', '-qm', 'base')
    base = git('rev-parse', 'HEAD')
    git('checkout', '-qb', 'branch')
    corrected = copy.deepcopy(a)
    corrected.update(items=[], no_new_developments=True, next_review='2026-12-24')
    write([corrected, b])
    git('commit', '-qam', 'remove unsupported development')
    git('checkout', '-q', 'main')
    updated_b = dict(b, summary='A corrected source-backed description of the second site and its reuse history.')
    write([a, updated_b])
    git('commit', '-qam', 'correct second site')
    git('checkout', '-q', 'branch')
    monkeypatch.setattr(routine_ctl, 'WT', repo)
    monkeypatch.setattr(routine_ctl, 'GIT', 'git')
    monkeypatch.setattr(routine_ctl, 'PY', sys.executable)
    # Route research validation to the fixture corpus, never the live data.
    real_run = routine_ctl.run
    def run(*cmd, **kwargs):
        if cmd[0] == sys.executable:
            from tests.test_site_research import sr, TODAY
            assert cmd[2] == 'validate'
            sr.validate_file(f, f.parent, TODAY)
            return ''
        return real_run(*cmd, **kwargs)
    monkeypatch.setattr(routine_ctl, 'run', run)
    assert subprocess.run(['git', '-C', str(repo), 'merge', '--no-edit', 'main'], capture_output=True).returncode
    routine_ctl.resolve_merge_conflict(base)
    sites = {d['id']: d for d in json.loads(f.read_text())['sites']}
    assert sites[a['id']]['items'] == []
    assert sites[b['id']]['summary'] == updated_b['summary']
