"""
Copies the generated artifacts into frontend/public so that the web dashboard (and with it the
Docker container) serves them:

    python scripts/publish_assets.py

  presentation/output/*.pptx|*.pdf         -> frontend/public/downloads/   (management presentation and technical perspective)
  docs/migration/Ist-Analyse_*.xlsx        -> frontend/public/downloads/
  docs/compliance/Regulatorik_Tracking.xlsx -> frontend/public/downloads/   (Legals area)
  presentation/output/slides/*.png         -> frontend/public/slides/       (management presentation)
  presentation/output/slides.json          -> frontend/public/slides/manifest.json
  presentation/output/slides-tech/*.png    -> frontend/public/slides-tech/  (technical perspective)
  presentation/output/slides-tech.json     -> frontend/public/slides-tech/manifest.json
  analysis/output/baseline_results.json    -> frontend/public/data/   (written by analyze_baseline.py)
  analysis/output/compliance_results.json  -> frontend/public/data/compliance.json (written by analyze_compliance.py)
"""
from __future__ import annotations

import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PUB = ROOT / "frontend" / "public"
OUT = ROOT / "presentation" / "output"

#: Slide images per deck: source folder and manifest in presentation/output -> target folder in frontend/public
DECKS = [("slides", "slides.json", "slides"), ("slides-tech", "slides-tech.json", "slides-tech")]


def _clear(d: Path) -> None:
    d.mkdir(parents=True, exist_ok=True)
    for f in d.iterdir():
        if f.is_file():
            f.unlink()


def main():
    downloads = PUB / "downloads"
    _clear(downloads)
    files = [*OUT.glob("*.pptx"), *OUT.glob("*.pdf"), *(ROOT / "docs" / "migration").glob("Ist-Analyse_*.xlsx"),
             *(ROOT / "docs" / "compliance").glob("Regulatorik_Tracking.xlsx")]
    for f in files:
        shutil.copy2(f, downloads / f.name)
    pngs = 0
    for src_dir, manifest, dest_dir in DECKS:
        src, dest = OUT / src_dir, PUB / dest_dir
        if not (OUT / manifest).exists():
            print(f"übersprungen: {manifest} fehlt (Deck noch nicht gebaut)")
            continue
        _clear(dest)
        for f in sorted(src.glob("slide-*.png")):
            shutil.copy2(f, dest / f.name)
            pngs += 1
        shutil.copy2(OUT / manifest, dest / "manifest.json")
    print(f"veröffentlicht: {len(files)} Downloads, {pngs} Folienbilder -> {PUB.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
