"""routine_ctl works in the one project folder and never discards research."""
import importlib.util
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("routine_ctl", ROOT / "scripts" / "routine_ctl.py")
routine_ctl = importlib.util.module_from_spec(spec)
spec.loader.exec_module(routine_ctl)


import subprocess

import pytest

BRANCH = routine_ctl.BRANCH


def _git(repo: Path, *args: str) -> str:
    return subprocess.run(["git", "-C", str(repo), *args], check=True, capture_output=True, text=True).stdout.strip()


@pytest.fixture
def folder(tmp_path, monkeypatch) -> Path:
    """A project folder cloned from a bare origin, on main, with one commit."""
    origin = tmp_path / "origin.git"
    subprocess.run(["git", "init", "-q", "--bare", "-b", "main", str(origin)], check=True)
    repo = tmp_path / "project"
    subprocess.run(["git", "clone", "-q", str(origin), str(repo)], check=True, capture_output=True)
    _git(repo, "config", "user.email", "fixture@example.invalid")
    _git(repo, "config", "user.name", "Fixture")
    _git(repo, "checkout", "-q", "-b", "main")
    (repo / "notes.txt").write_text("base\n")
    _git(repo, "add", ".")
    _git(repo, "commit", "-qm", "base")
    _git(repo, "push", "-q", "-u", "origin", "main")
    monkeypatch.setattr(routine_ctl, "MAIN", repo)
    monkeypatch.setattr(routine_ctl, "GIT", "git")
    monkeypatch.setattr(routine_ctl, "open_pr", lambda: None)
    return repo


def test_sync_switches_the_one_folder_and_done_returns_it(folder):
    out = routine_ctl.sync()
    assert _git(folder, "rev-parse", "--abbrev-ref", "HEAD") == BRANCH
    assert out["action"] == "fast-forwarded to origin/main"
    assert _git(folder, "worktree", "list").count("\n") == 0, "the routine must not add a worktree"
    assert _git(folder, "status", "--porcelain") == "", "state files belong inside the git directory"
    assert routine_ctl.done() == "back on main"
    assert _git(folder, "rev-parse", "--abbrev-ref", "HEAD") == "main"


def test_sync_refuses_a_folder_with_uncommitted_changes(folder):
    (folder / "notes.txt").write_text("work in progress\n")
    with pytest.raises(SystemExit, match="uncommitted changes"):
        routine_ctl.sync()
    assert _git(folder, "rev-parse", "--abbrev-ref", "HEAD") == "main"
    assert (folder / "notes.txt").read_text() == "work in progress\n"


def test_pushed_branch_is_used_when_no_local_branch(folder):
    # The open PR's commits live on origin/<branch>; starting from main would drop them.
    _git(folder, "checkout", "-q", "-b", BRANCH)
    (folder / "research.txt").write_text("pushed research\n")
    _git(folder, "add", ".")
    _git(folder, "commit", "-qm", "research")
    _git(folder, "push", "-q", "origin", BRANCH)
    pushed = _git(folder, "rev-parse", "HEAD")
    _git(folder, "checkout", "-q", "main")
    _git(folder, "branch", "-q", "-D", BRANCH)
    routine_ctl.sync()
    assert _git(folder, "rev-parse", "HEAD") == pushed
    assert _git(folder, "rev-parse", "--abbrev-ref", "HEAD") == BRANCH


def test_diverged_research_with_no_pull_request_stops_and_hands_the_folder_back(folder):
    _git(folder, "checkout", "-q", "-b", BRANCH)
    (folder / "research.txt").write_text("unmerged research\n")
    _git(folder, "add", ".")
    _git(folder, "commit", "-qm", "research")
    kept = _git(folder, "rev-parse", "HEAD")
    _git(folder, "checkout", "-q", "main")
    (folder / "notes.txt").write_text("main moved\n")
    _git(folder, "commit", "-qam", "main moves")
    _git(folder, "push", "-q", "origin", "main")
    with pytest.raises(SystemExit, match="never discard research"):
        routine_ctl.sync()
    assert _git(folder, "rev-parse", BRANCH) == kept
    assert _git(folder, "rev-parse", "--abbrev-ref", "HEAD") == "main"


def test_a_clean_legacy_worktree_is_removed_and_a_dirty_one_stops_the_run(folder):
    old = folder / routine_ctl.LEGACY_WORKTREE
    _git(folder, "worktree", "add", "-q", "-b", BRANCH, str(old), "main")
    (old / "notes.txt").write_text("unsaved research\n")
    with pytest.raises(SystemExit, match="never discard research"):
        routine_ctl.sync()
    assert old.exists()
    _git(old, "checkout", "--", "notes.txt")
    routine_ctl.sync()
    assert not old.exists()
    assert _git(folder, "rev-parse", "--abbrev-ref", "HEAD") == BRANCH


def test_sync_stops_when_the_remote_history_was_rewritten(folder, tmp_path):
    _git(folder, "branch", BRANCH, "main")  # a routine branch that predates the rewrite
    other = tmp_path / "rewritten"
    subprocess.run(["git", "init", "-q", "-b", "main", str(other)], check=True)
    _git(other, "config", "user.email", "fixture@example.invalid")
    _git(other, "config", "user.name", "Fixture")
    (other / "notes.txt").write_text("rewritten\n")
    _git(other, "add", ".")
    _git(other, "commit", "-qm", "rewritten base")
    _git(other, "push", "-q", "--force", _git(folder, "remote", "get-url", "origin"), "main")
    with pytest.raises(SystemExit, match="shares no history"):
        routine_ctl.sync()
    assert _git(folder, "rev-parse", "--abbrev-ref", "HEAD") == "main"
    assert (folder / "notes.txt").read_text() == "base\n"


def test_the_clock_is_kept_inside_the_git_directory(folder, capsys):
    routine_ctl.clock("start")
    routine_ctl.clock("status")
    assert "research ok" in capsys.readouterr().out
    assert _git(folder, "status", "--porcelain") == ""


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
    monkeypatch.setattr(routine_ctl, "MAIN", repo)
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
    monkeypatch.setattr(routine_ctl, "MAIN", repo)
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
    monkeypatch.setattr(routine_ctl, 'MAIN', repo)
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
