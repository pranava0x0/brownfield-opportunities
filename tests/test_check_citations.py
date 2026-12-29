"""scripts/check_citations.py: what it collects, and links to our own files."""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import check_citations  # noqa: E402


def test_the_bare_repository_prefix_is_not_a_citation() -> None:
    assert not [u for u in check_citations.citations() if u.endswith("/blob/main/")]


def test_every_link_to_a_file_in_this_repository_names_a_file_that_exists(tmp_path, monkeypatch) -> None:
    assert check_citations.missing_repo_files() == []
    engine = tmp_path / "docs" / "engine"
    engine.mkdir(parents=True)
    (engine / "sources.mjs").write_text('const GH = "x";\nmemo: {url: GH + "research/gone.md"}, kept: {url: GH + "kept.md"}\n')
    (tmp_path / "kept.md").write_text("here\n")
    monkeypatch.setattr(check_citations, "ROOT", tmp_path)
    assert check_citations.missing_repo_files() == ["research/gone.md"]
