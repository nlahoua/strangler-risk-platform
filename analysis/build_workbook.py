"""
Generates docs/migration/Ist-Analyse_Baseline_Tracking.xlsx (structure as in baseline-tracking.md).

    python analysis/build_workbook.py

Formulas are stored in an Excel-compatible way (`_xlfn.XLOOKUP`, row references instead of `[@Spalte]`)
so that they calculate without #BEZUG! errors after opening. Optional (Windows + Excel):
`powershell -File analysis/recalc_excel.ps1` turns the formula columns into calculated
table columns and saves the calculated values as well.
"""
from __future__ import annotations

from pathlib import Path

from openpyxl import Workbook
from openpyxl.chart import BarChart, Reference
from openpyxl.chart.label import DataLabelList
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.formatting.rule import CellIsRule
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.worksheet.table import Table, TableStyleInfo

from baseline_model import (CATEGORIES, KPIS, MODULES, STICHTAG_KW, WEEKS, YEAR, SEED,
                            generate_measurements)

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "docs" / "migration" / "Ist-Analyse_Baseline_Tracking.xlsx"

HEADER_FILL = PatternFill("solid", fgColor="1F4E78")
HEADER_FONT = Font(bold=True, color="FFFFFF")
INPUT_FILL = PatternFill("solid", fgColor="FFF2CC")
NOTE_FONT = Font(italic=True, color="7F7F7F")
RAG_FILL = {"ROT": PatternFill("solid", fgColor="F4CCCC"), "GELB": PatternFill("solid", fgColor="FFF2CC"),
            "GRÜN": PatternFill("solid", fgColor="D9EAD3")}
RAG_FONT = {"ROT": Font(color="990000"), "GELB": Font(color="7F6000"), "GRÜN": Font(color="274E13")}
DISCLAIMER = ("Demonstrator mit SYNTHETISCHEN Messwerten (reproduzierbar, Seed {seed}) — "
              "Referenzarchitektur-Studie ohne reale Unternehmenskennzahlen.").format(seed=SEED)

LK = "KPI_Definitions[KPI_ID]"


def xl(kpi_ref: str, col: str) -> str:
    return f"_xlfn.XLOOKUP({kpi_ref},{LK},KPI_Definitions[{col}],0)"


def header(ws, cols, widths):
    ws.append(cols)
    for i, w in enumerate(widths, start=1):
        c = ws.cell(row=1, column=i)
        c.fill, c.font = HEADER_FILL, HEADER_FONT
        ws.column_dimensions[c.column_letter].width = w
    ws.freeze_panes = "A2"


def add_table(ws, name, ref):
    t = Table(displayName=name, ref=ref)
    t.tableStyleInfo = TableStyleInfo(name="TableStyleMedium2", showRowStripes=True)
    ws.add_table(t)


def sheet_info(wb):
    ws = wb.active
    ws.title = "Info"
    ws.column_dimensions["A"].width = 26
    ws.column_dimensions["B"].width = 96
    ws["A1"] = "Ist-Analyse (Baseline-Tracking) — Enterprise Risk Platform — Cloud-Native Strangler Transformation"
    ws["A1"].font = Font(bold=True, size=14, color="1F4E78")
    ws["A2"] = DISCLAIMER
    ws["A2"].font = Font(bold=True, color="C00000")
    rows = [
        ("Umfang", f"{len({m.produkt_id for m in MODULES})} Produkte · {len(MODULES)} Module · {len(KPIS)} KPIs · "
                   f"KW {WEEKS[0]}–{WEEKS[-1]}/{YEAR} · {len(MODULES) * len(KPIS) * len(WEEKS):,} Messpunkte".replace(",", ".")),
        ("Stichtag", f"KW {STICHTAG_KW}/{YEAR} (änderbar im Blatt Dashboard, Zelle B4)"),
        ("Products_Modules", "Stammdaten: Produkt → Modul, Kritikalität, Team, Tech-Stack IST/ZIEL, Cluster, Betriebsmodell"),
        ("KPI_Definitions", "Metrik-Katalog: 24 KPIs in 5 Kategorien, Richtung (Besser = Hoch/Niedrig), Ampelschwellen"),
        ("Measurements_Log", "Flache Zeitreihe (eine Zeile je Woche × Modul × KPI). Eingabe: Spalten A–E und I. "
                             "Soll_Wert, Abweichung_%, Ampel_Status, Produktname, Kategorie rechnen automatisch."),
        ("Dashboard", "Ampel-Verteilung je Modul und Kategorie zum Stichtag, Handlungsdruck-Index und Rang"),
        ("Ampel-Logik", "GRÜN = Grün-Schwelle erreicht · GELB = Gelb-Schwelle erreicht · ROT = schlechter als Gelb "
                        "(Richtung je KPI über die Spalte Besser)"),
        ("Abweichung_%", "Positiv = besser als Soll, negativ = schlechter. Bei Sollwert 0 bleibt die Zelle leer."),
        ("Handlungsdruck-Index", "(2 × ROT + 1 × GELB) / (2 × Anzahl KPIs) → 0 % = alle Ziele erreicht, 100 % = alle KPIs rot"),
        ("Erzeugung", "python analysis/build_workbook.py (Daten) · analysis/recalc_excel.ps1 (Excel-Neuberechnung)"),
    ]
    for i, (k, v) in enumerate(rows, start=4):
        ws.cell(row=i, column=1, value=k).font = Font(bold=True)
        ws.cell(row=i, column=2, value=v).alignment = Alignment(wrap_text=True, vertical="top")


def sheet_products(wb):
    ws = wb.create_sheet("Products_Modules")
    cols = ["Produkt_ID", "Produktname", "Modul_ID", "Modulname", "Kritikalität", "Verantwortliches_Team",
            "Tech_Stack_IST", "Tech_Stack_ZIEL", "Cluster", "Betriebsmodell_IST"]
    header(ws, cols, [12, 22, 10, 28, 12, 22, 34, 38, 14, 26])
    for m in MODULES:
        ws.append([m.produkt_id, m.produkt, m.modul_id, m.modul, m.kritikalitaet, m.team,
                   m.stack_ist, m.stack_ziel, m.cluster, m.betrieb])
    n = len(MODULES) + 1
    add_table(ws, "Products_Modules", f"A1:J{n}")
    dv = DataValidation(type="list", formula1='"Hoch,Mittel,Niedrig"', allow_blank=True)
    dv.add("E2:E200")
    ws.add_data_validation(dv)


def sheet_kpis(wb):
    ws = wb.create_sheet("KPI_Definitions")
    cols = ["KPI_ID", "Kategorie", "Metrik", "Einheit", "Besser", "Sollwert", "Schwelle_Gruen", "Schwelle_Gelb",
            "Schwelle_Rot", "Messintervall", "Messmethode_Tool"]
    header(ws, cols, [8, 22, 30, 14, 9, 9, 14, 13, 13, 12, 24])
    for k in KPIS:
        ws.append([k.kpi_id, k.kategorie, k.metrik, k.einheit, k.besser, k.soll, k.gruen, k.gelb, k.rot,
                   "wöchentlich", k.tool])
    add_table(ws, "KPI_Definitions", f"A1:K{len(KPIS) + 1}")
    dv1 = DataValidation(type="list", formula1='"Hoch,Niedrig"', allow_blank=True)
    dv1.add("E2:E200")
    dv2 = DataValidation(type="list", formula1='"' + ",".join(CATEGORIES) + '"', allow_blank=True)
    dv2.add("B2:B200")
    ws.add_data_validation(dv1)
    ws.add_data_validation(dv2)


def sheet_measurements(wb, rows):
    ws = wb.create_sheet("Measurements_Log")
    cols = ["Datum", "KW", "Modul_ID", "KPI_ID", "Ist_Wert", "Soll_Wert", "Abweichung_%", "Ampel_Status",
            "Kommentar", "Produktname", "Kategorie"]
    header(ws, cols, [12, 6, 10, 9, 11, 11, 14, 14, 44, 24, 22])
    for i, r in enumerate(rows, start=2):
        d, e = f"$D{i}", f"$E{i}"
        guard = f'OR({d}="",{e}="")'
        besser = xl(d, "Besser")
        ok_g = (f'OR(AND({besser}="Hoch",{e}>={xl(d, "Schwelle_Gruen")}),'
                f'AND({besser}="Niedrig",{e}<={xl(d, "Schwelle_Gruen")}))')
        ok_y = (f'OR(AND({besser}="Hoch",{e}>={xl(d, "Schwelle_Gelb")}),'
                f'AND({besser}="Niedrig",{e}<={xl(d, "Schwelle_Gelb")}))')
        ws.append([
            r["datum"], r["kw"], r["modul_id"], r["kpi_id"], r["ist"],
            f'=IF({d}="","",{xl(d, "Sollwert")})',
            f'=IF({guard},"",IFERROR(IF({besser}="Hoch",({e}-$F{i})/$F{i},($F{i}-{e})/$F{i}),""))',
            f'=IF({guard},"",IF({ok_g},"GRÜN",IF({ok_y},"GELB","ROT")))',
            r["kommentar"] or None,
            f'=IF($C{i}="","",_xlfn.XLOOKUP($C{i},Products_Modules[Modul_ID],Products_Modules[Produktname],""))',
            f'=IF({d}="","",{xl(d, "Kategorie")})',
        ])
        ws.cell(row=i, column=1).number_format = "yyyy-mm-dd"
        ws.cell(row=i, column=7).number_format = "0.0%"
    n = len(rows) + 1
    add_table(ws, "Measurements_Log", f"A1:K{n}")
    dv_kpi = DataValidation(type="list", formula1=f"=KPI_Definitions!$A$2:$A${len(KPIS) + 1}", allow_blank=True)
    dv_kpi.add(f"D2:D{n + 2000}")
    dv_mod = DataValidation(type="list", formula1=f"=Products_Modules!$C$2:$C${len(MODULES) + 1}", allow_blank=True)
    dv_mod.add(f"C2:C{n + 2000}")
    ws.add_data_validation(dv_kpi)
    ws.add_data_validation(dv_mod)
    for status, fill in RAG_FILL.items():
        ws.conditional_formatting.add(
            f"H2:H{n + 2000}",
            CellIsRule(operator="equal", formula=[f'"{status}"'], fill=fill, font=RAG_FONT[status]))


def sheet_dashboard(wb):
    ws = wb.create_sheet("Dashboard")
    ws["A1"] = "Ist-Analyse — Dashboard (Management-Sicht)"
    ws["A1"].font = Font(bold=True, size=14, color="1F4E78")
    ws["A2"] = DISCLAIMER
    ws["A2"].font = NOTE_FONT
    ws["A4"] = "Stichtag (KW):"
    ws["A4"].font = Font(bold=True)
    ws["B4"] = STICHTAG_KW
    ws["B4"].fill = INPUT_FILL
    ws["B4"].font = Font(bold=True, color="0000FF")
    ws["C4"] = "← Eingabezelle: Kalenderwoche wählen; alle Zähler rechnen neu."
    ws["C4"].font = NOTE_FONT

    # --- Table 1: top migration candidates per module ---
    ws["A6"] = "Top-Migrationskandidaten: Ampel-Status je Modul zum Stichtag (automatisch aus Measurements_Log)"
    ws["A6"].font = Font(bold=True)
    hdr = ["Modul_ID", "Modulname", "Produkt", "Kritikalität", "ROT", "GELB", "GRÜN", "Handlungsdruck", "Rang"]
    widths = [11, 28, 22, 12, 7, 7, 7, 15, 7]
    r0 = 7
    for j, (h, w) in enumerate(zip(hdr, widths), start=1):
        c = ws.cell(row=r0, column=j, value=h)
        c.fill, c.font = HEADER_FILL, HEADER_FONT
        ws.column_dimensions[c.column_letter].width = w
    first, last = r0 + 1, r0 + len(MODULES)
    for i, m in enumerate(MODULES, start=first):
        a = f"$A{i}"
        cnt = lambda s: (f'=COUNTIFS(Measurements_Log[Modul_ID],{a},Measurements_Log[Ampel_Status],"{s}",'
                         f'Measurements_Log[KW],$B$4)')
        ws.cell(row=i, column=1, value=m.modul_id)
        ws.cell(row=i, column=2, value=f'=_xlfn.XLOOKUP({a},Products_Modules[Modul_ID],Products_Modules[Modulname],"")')
        ws.cell(row=i, column=3, value=f'=_xlfn.XLOOKUP({a},Products_Modules[Modul_ID],Products_Modules[Produktname],"")')
        ws.cell(row=i, column=4, value=f'=_xlfn.XLOOKUP({a},Products_Modules[Modul_ID],Products_Modules[Kritikalität],"")')
        ws.cell(row=i, column=5, value=cnt("ROT"))
        ws.cell(row=i, column=6, value=cnt("GELB"))
        ws.cell(row=i, column=7, value=cnt("GRÜN"))
        ws.cell(row=i, column=8, value=f"=IFERROR((2*E{i}+F{i})/(2*SUM(E{i}:G{i})),0)").number_format = "0%"
        ws.cell(row=i, column=9, value=f"=RANK(H{i},$H${first}:$H${last},0)")
    ws.conditional_formatting.add(f"E{first}:E{last}", CellIsRule(operator="greaterThan", formula=["0"],
                                                                  fill=RAG_FILL["ROT"], font=RAG_FONT["ROT"]))

    # --- Table 2: traffic-light distribution per category ---
    c0 = 11  # column K
    ws.cell(row=6, column=c0, value="Ampel-Verteilung je Kategorie (Stichtag)").font = Font(bold=True)
    for j, (h, w) in enumerate(zip(["Kategorie", "ROT", "GELB", "GRÜN", "Rot-Anteil"], [24, 7, 7, 7, 11])):
        c = ws.cell(row=r0, column=c0 + j, value=h)
        c.fill, c.font = HEADER_FILL, HEADER_FONT
        ws.column_dimensions[c.column_letter].width = w
    for i, cat in enumerate(CATEGORIES, start=first):
        k = ws.cell(row=i, column=c0, value=cat).coordinate.replace(str(i), "")
        for j, s in enumerate(["ROT", "GELB", "GRÜN"], start=1):
            ws.cell(row=i, column=c0 + j,
                    value=f'=COUNTIFS(Measurements_Log[Kategorie],${k}{i},Measurements_Log[Ampel_Status],"{s}",'
                          f'Measurements_Log[KW],$B$4)')
        ws.cell(row=i, column=c0 + 4, value=f"=IFERROR(L{i}/SUM(L{i}:N{i}),0)").number_format = "0%"
    tot = first + len(CATEGORIES)
    ws.cell(row=tot, column=c0, value="Gesamt").font = Font(bold=True)
    for j, col in enumerate("LMN", start=1):
        ws.cell(row=tot, column=c0 + j, value=f"=SUM({col}{first}:{col}{tot - 1})").font = Font(bold=True)
    ws.cell(row=tot, column=c0 + 4, value=f"=IFERROR(L{tot}/SUM(L{tot}:N{tot}),0)").number_format = "0%"

    chart = BarChart()
    chart.type, chart.grouping, chart.overlap = "bar", "percentStacked", 100
    chart.title = "Ampel-Anteil je Kategorie (Stichtag)"
    data = Reference(ws, min_col=c0 + 1, max_col=c0 + 3, min_row=r0, max_row=tot - 1)
    cats = Reference(ws, min_col=c0, min_row=first, max_row=tot - 1)
    chart.add_data(data, titles_from_data=True)
    chart.set_categories(cats)
    for s, color in zip(chart.series, ["C0392B", "E6A23C", "2E8B57"]):
        s.graphicalProperties.solidFill = color
        s.graphicalProperties.line.solidFill = color
    chart.dataLabels = DataLabelList()
    chart.dataLabels.showVal = True
    chart.roundedCorners = False
    chart.legend.position = "b"
    chart.legend.overlay = False
    chart.title.overlay = False
    chart.x_axis.delete = False
    chart.y_axis.delete = False
    chart.height, chart.width = 8, 17
    ws.add_chart(chart, f"K{tot + 3}")

    note = tot + 21
    ws.cell(row=note, column=c0, value="Pivot-Auswertungen (optional): Einfügen → PivotTable, Quelle = Tabelle "
                                       "'Measurements_Log'; Datenschnitte für Produktname, Kategorie, KW.").font = NOTE_FONT
    ws.freeze_panes = "A8"


def main():
    rows = generate_measurements()
    wb = Workbook()
    sheet_info(wb)
    sheet_products(wb)
    sheet_kpis(wb)
    sheet_measurements(wb, rows)
    sheet_dashboard(wb)
    wb.active = wb.sheetnames.index("Dashboard")
    OUT.parent.mkdir(parents=True, exist_ok=True)
    wb.save(OUT)
    print(f"geschrieben: {OUT.relative_to(ROOT)}  ({len(rows)} Messzeilen)")


if __name__ == "__main__":
    main()
