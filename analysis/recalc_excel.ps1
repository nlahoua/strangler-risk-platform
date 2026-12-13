# Windows + Microsoft Excel: turn formula columns into calculated table columns, recalculate completely, check for
# formula errors and save the values as well (so that viewers without a calculation engine - preview, Python
# data_only, GitHub - show results instead of empty cells).
#
#   powershell -ExecutionPolicy Bypass -File analysis/recalc_excel.ps1                  -> both workbooks
#   powershell -ExecutionPolicy Bypass -File analysis/recalc_excel.ps1 -Path <file.xlsx> -> only this one
#
# Workbooks: docs/migration/Ist-Analyse_Baseline_Tracking.xlsx (as-is analysis) and
# docs/compliance/Regulatorik_Tracking.xlsx (Legals). Exits with code 1 as soon as a workbook contains formula errors.
param(
  [string[]]$Path = @(
    (Join-Path $PSScriptRoot "..\docs\migration\Ist-Analyse_Baseline_Tracking.xlsx"),
    (Join-Path $PSScriptRoot "..\docs\compliance\Regulatorik_Tracking.xlsx")
  )
)
$ErrorActionPreference = "Stop"
# Via -File, several paths arrive as one string ("a.xlsx,b.xlsx") - split at comma or semicolon
$Path = @($Path | ForEach-Object { $_ -split '[,;]' } | Where-Object { $_.Trim() })
$xl = New-Object -ComObject Excel.Application
$xl.Visible = $false
$xl.DisplayAlerts = $false
$failed = 0
try {
  foreach ($p in $Path) {
    $full = (Resolve-Path $p).Path
    $wb = $xl.Workbooks.Open($full)
    # Every table column with a formula in the first data row becomes a calculated column (fills new rows automatically).
    # The formulas are written row-relative (build_workbook.py, build_compliance_workbook.py), hence equivalent.
    foreach ($ws in $wb.Worksheets) {
      foreach ($lo in $ws.ListObjects) {
        foreach ($col in $lo.ListColumns) {
          $rng = $col.DataBodyRange
          if ($null -ne $rng -and $rng.Cells.Item(1, 1).HasFormula) {
            $rng.Formula = $rng.Cells.Item(1, 1).Formula
          }
        }
      }
    }
    $xl.CalculateFull()
    $errors = 0
    foreach ($ws in $wb.Worksheets) {
      try { $errors += $ws.UsedRange.SpecialCells(-4123, 16).Count } catch { }   # xlCellTypeFormulas, xlErrors
    }
    $wb.Save()
    $wb.Close($false)
    Write-Output "Neu berechnet: $full  (Formelfehler: $errors)"
    if ($errors -gt 0) { $failed++ }
  }
} catch {
  Write-Output "Neuberechnung fehlgeschlagen: $($_.Exception.Message)"
  $failed++
} finally {
  $xl.Quit()
  [System.Runtime.InteropServices.Marshal]::ReleaseComObject($xl) | Out-Null
}
if ($failed -gt 0) { exit 1 }
