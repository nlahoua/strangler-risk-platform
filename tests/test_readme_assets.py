"""Verify that all Markdown links/images and required portfolio visual assets exist."""
from __future__ import annotations

import re
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent

MARKDOWN_DOCS = [
    ROOT / "README.md",
    ROOT / "docs" / "evaluation.md",
    ROOT / "CONTRIBUTING.md",
]

REQUIRED_EVAL_FIGURES = [
    ROOT / "docs" / "assets" / "eval_systems_overview.png",
    ROOT / "docs" / "assets" / "eval_aml_screening.png",
    ROOT / "docs" / "assets" / "eval_vasicek_montecarlo.png",
    ROOT / "docs" / "assets" / "eval_kkt_and_altman.png",
    ROOT / "docs" / "assets" / "eval_modernization_governance.png",
]

REQUIRED_SHOWCASE_MEDIA = [
    ROOT / "docs" / "media" / "01_executive_cockpit.png",
    ROOT / "docs" / "media" / "02_strangler_operations.png",
    ROOT / "docs" / "media" / "03_network_airlock.png",
    ROOT / "docs" / "media" / "04_regulatory_radar.png",
    ROOT / "docs" / "media" / "05_default_risk_ai_cockpit.png",
    ROOT / "docs" / "media" / "06_grafana_observability.png",
    ROOT / "docs" / "media" / "strangler_showcase.gif",
]

MIN_ASSET_BYTES = 15 * 1024

FENCED_CODE_RE = re.compile(r"```.*?```", re.DOTALL)
INLINE_CODE_RE = re.compile(r"`[^`\n]+`")
MD_LINK_RE = re.compile(r"!?\[[^\]]*\]\(([^)]+)\)")


def _strip_code(text: str) -> str:
    text = FENCED_CODE_RE.sub("", text)
    return INLINE_CODE_RE.sub("", text)


def _extract_relative_targets(md_path: Path) -> list[str]:
    cleaned = _strip_code(md_path.read_text(encoding="utf-8"))
    targets: list[str] = []
    for raw in MD_LINK_RE.findall(cleaned):
        target = raw.strip()
        # Strip optional Markdown link title: path "title" or path 'title'
        if " " in target and not target.startswith("<"):
            target = target.split(" ", 1)[0]
        target = target.strip("<>").strip()
        if not target or target.startswith("#"):
            continue
        if target.startswith(("http://", "https://", "mailto:")):
            continue
        path_only = target.split("#", 1)[0]
        if path_only:
            targets.append(path_only)
    return targets


@pytest.mark.parametrize("doc_path", MARKDOWN_DOCS, ids=lambda p: p.relative_to(ROOT).as_posix())
def test_markdown_relative_links_and_images_resolve(doc_path: Path) -> None:
    assert doc_path.exists(), f"Missing documentation file: {doc_path}"
    targets = _extract_relative_targets(doc_path)
    assert targets, f"No relative links found in {doc_path}"
    missing = []
    for rel in targets:
        resolved = (doc_path.parent / rel).resolve()
        if not resolved.exists():
            missing.append(f"{rel} -> {resolved}")
    assert not missing, f"Broken links in {doc_path.relative_to(ROOT)}: {missing}"


@pytest.mark.parametrize("asset_path", REQUIRED_EVAL_FIGURES, ids=lambda p: p.relative_to(ROOT).as_posix())
def test_required_evaluation_figures_exist_and_nonempty(asset_path: Path) -> None:
    assert asset_path.exists(), f"Missing evaluation figure: {asset_path.relative_to(ROOT)}"
    size = asset_path.stat().st_size
    assert size > MIN_ASSET_BYTES, f"{asset_path.relative_to(ROOT)} too small ({size} bytes <= {MIN_ASSET_BYTES})"


@pytest.mark.parametrize("media_path", REQUIRED_SHOWCASE_MEDIA, ids=lambda p: p.relative_to(ROOT).as_posix())
def test_required_showcase_media_exist_and_nonempty(media_path: Path) -> None:
    assert media_path.exists(), f"Missing showcase media asset: {media_path.relative_to(ROOT)}"
    size = media_path.stat().st_size
    assert size > MIN_ASSET_BYTES, f"{media_path.relative_to(ROOT)} too small ({size} bytes <= {MIN_ASSET_BYTES})"
