# Complete artifact chain (Windows; requires Python, Node.js, Microsoft Excel and PowerPoint):
#   data -> Excel (recalculated) -> analysis -> presentations (PPTX, PDF, PNG) -> frontend/public
#   Presentations: management presentation (build_deck.js) and technical perspective (build_tech_deck.js)
#   As-is analysis: build_workbook.py            -> Ist-Analyse_Baseline_Tracking.xlsx -> analyze_baseline.py   -> baseline_results.json
#   Legals:         build_compliance_workbook.py -> Regulatorik_Tracking.xlsx          -> analyze_compliance.py -> compliance.json
#
#   powershell -ExecutionPolicy Bypass -File scripts/build_all.ps1
$ErrorActionPreference = "Stop"
$root = Split-Path $PSScriptRoot -Parent
Push-Location $root
try {
  python analysis/build_workbook.py;              if ($LASTEXITCODE) { throw "build_workbook" }
  python analysis/build_compliance_workbook.py;   if ($LASTEXITCODE) { throw "build_compliance_workbook" }
  powershell -ExecutionPolicy Bypass -File analysis/recalc_excel.ps1;  if ($LASTEXITCODE) { throw "recalc_excel (Formelfehler)" }
  python analysis/analyze_baseline.py;            if ($LASTEXITCODE) { throw "analyze_baseline" }
  python analysis/analyze_compliance.py;          if ($LASTEXITCODE) { throw "analyze_compliance" }
  Push-Location presentation
  if (-not (Test-Path node_modules)) { npm install --no-audit --no-fund }
  node build_deck.js;                             if ($LASTEXITCODE) { throw "build_deck" }
  node build_tech_deck.js;                        if ($LASTEXITCODE) { throw "build_tech_deck" }
  Pop-Location
  powershell -ExecutionPolicy Bypass -File presentation/export.ps1
  powershell -ExecutionPolicy Bypass -File presentation/export.ps1 -Deck presentation/output/RiskPlatform_Technische_Perspektive.pptx -SlidesDir slides-tech
  python scripts/publish_assets.py;               if ($LASTEXITCODE) { throw "publish_assets" }
  python scripts/build_network_map.py;            if ($LASTEXITCODE) { throw "build_network_map" }
} finally {
  Pop-Location
}
