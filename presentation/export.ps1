# Exports a presentation as PDF and as one PNG per slide via Microsoft PowerPoint (Windows).
# The files land in presentation/output/ and are served by the web dashboard.
#   powershell -ExecutionPolicy Bypass -File presentation/export.ps1                     # management presentation -> output/slides
#   powershell -ExecutionPolicy Bypass -File presentation/export.ps1 `
#     -Deck presentation/output/RiskPlatform_Technische_Perspektive.pptx -SlidesDir slides-tech  # technical perspective
param(
  [string]$Deck = (Join-Path $PSScriptRoot "output\RiskPlatform_Ist-Analyse_Migrationspfad.pptx"),
  # Folder for the slide images next to the deck - a separate one per deck, so that the images do not overwrite each other
  [string]$SlidesDir = "slides",
  [int]$Width = 1920
)
$Deck = (Resolve-Path $Deck).Path
$outDir = Split-Path $Deck
$pngDir = Join-Path $outDir $SlidesDir
New-Item -ItemType Directory -Force -Path $pngDir | Out-Null
Get-ChildItem $pngDir -Filter "*.png" | Remove-Item -Force
$pdf = [System.IO.Path]::ChangeExtension($Deck, ".pdf")

$ppt = New-Object -ComObject PowerPoint.Application
try {
  $p = $ppt.Presentations.Open($Deck, $true, $false, $false)   # ReadOnly, Untitled=false, WithWindow=false
  $p.SaveAs($pdf, 32)                                          # ppSaveAsPDF
  $h = [int]($Width * $p.PageSetup.SlideHeight / $p.PageSetup.SlideWidth)
  for ($i = 1; $i -le $p.Slides.Count; $i++) {
    $p.Slides.Item($i).Export((Join-Path $pngDir ("slide-{0:D2}.png" -f $i)), "PNG", $Width, $h)
  }
  Write-Output ("Exportiert: {0} Folien -> {1} und {2}" -f $p.Slides.Count, $pdf, $pngDir)
  $p.Close()
} finally {
  $ppt.Quit()
  [System.Runtime.InteropServices.Marshal]::ReleaseComObject($ppt) | Out-Null
}
