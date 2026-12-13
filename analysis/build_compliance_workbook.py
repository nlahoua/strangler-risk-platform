"""
Generates docs/compliance/Regulatorik_Tracking.xlsx - the workbook of the regulatory radar ("Legals" area).

    python analysis/build_compliance_workbook.py
    powershell -ExecutionPolicy Bypass -File analysis/recalc_excel.ps1     (Excel calculates and saves the values)

Sheets: Info · Regelwerke · Pflichtenpakete · Anforderungen · Nachweise · Audit_Feststellungen · Kennzahlen · Verlauf.
Inputs are the columns with a dark blue header; all gray-labeled columns and the sheet Kennzahlen are calculated by
Excel formulas (no hard-coded results). Reference date, capacity and thresholds are input cells on the sheet
Kennzahlen (B4-B8) - another reference date recalculates the whole workbook.

Formulas are stored in an Excel-compatible way (English function names, `_xlfn.` for XLOOKUP/MINIFS/MAXIFS,
row references instead of `[@Spalte]`). The logic is identical to compliance_model.auswerten() (parity test).
"""
from __future__ import annotations

from pathlib import Path

from openpyxl import Workbook
from openpyxl.formatting.rule import CellIsRule, FormulaRule
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter
from openpyxl.workbook.defined_name import DefinedName
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.worksheet.table import Table, TableStyleInfo

import compliance_model as cm

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "docs" / "compliance" / "Regulatorik_Tracking.xlsx"

IN_FILL = PatternFill("solid", fgColor="1F4E78")      # input
CALC_FILL = PatternFill("solid", fgColor="6B7F96")    # formula
HEAD_FONT = Font(bold=True, color="FFFFFF")
INPUT_CELL = PatternFill("solid", fgColor="FFF2CC")
NOTE = Font(italic=True, color="7F7F7F")
TITLE = Font(bold=True, size=14, color="1F4E78")
BOLD = Font(bold=True)
TONE_FILL = {"ok": PatternFill("solid", fgColor="D9EAD3"), "warn": PatternFill("solid", fgColor="FCE8B2"),
             "bad": PatternFill("solid", fgColor="F4CCCC"), "info": PatternFill("solid", fgColor="DBE8F8")}
TONE_FONT = {"ok": Font(color="1E5B1E"), "warn": Font(color="6B4E00"), "bad": Font(color="8A1F1F"),
             "info": Font(color="174A8A")}
DATE = "dd.mm.yyyy"
PCT = "0.0%"

XL = "_xlfn.XLOOKUP"
MINIFS = "_xlfn.MINIFS"
MAXIFS = "_xlfn.MAXIFS"
STICHTAG, KAPAZITAET, TAGESSATZ, FRISTFENSTER, PUFFERSCHWELLE = (
    "Stichtag", "Kapazitaet_PT_Monat", "Tagessatz_EUR", "Fristfenster_Tage", "Pufferschwelle_Tage")


def produkt_col(slug: str) -> str:
    return "Produkt_" + slug.replace("-", "_")


def schicht_col(sid: str) -> str:
    return f"Schicht_{sid}"


def monat_col(k: int) -> str:
    return f"Gueltig_M{k:02d}"


class Sheet:
    """Helper class: table with input and formula columns; formulas as a function of the row number."""

    def __init__(self, wb, name: str, table: str | None = None):
        self.ws = wb.create_sheet(name)
        self.name, self.table = name, table or name
        self.cols: list[tuple[str, int, bool, str | None]] = []   # (name, width, formula?, number format)

    def col(self, name, width=14, formula=False, fmt=None):
        self.cols.append((name, width, formula, fmt))

    def letter(self, name: str) -> str:
        return get_column_letter([c[0] for c in self.cols].index(name) + 1)

    def ref(self, name: str, row: int) -> str:
        return f"${self.letter(name)}{row}"

    def write(self, rows: list[dict], formulas: dict):
        ws = self.ws
        for j, (name, width, is_f, _) in enumerate(self.cols, start=1):
            c = ws.cell(row=1, column=j, value=name)
            c.fill, c.font = (CALC_FILL if is_f else IN_FILL), HEAD_FONT
            c.alignment = Alignment(wrap_text=True, vertical="top")
            ws.column_dimensions[get_column_letter(j)].width = width
        for i, r in enumerate(rows, start=2):
            for j, (name, _, is_f, fmt) in enumerate(self.cols, start=1):
                v = formulas[name](i) if is_f else r.get(name)
                if isinstance(v, (list, tuple)):
                    v = ", ".join(str(x) for x in v)
                cell = ws.cell(row=i, column=j, value=v)
                if fmt:
                    cell.number_format = fmt
        last = get_column_letter(len(self.cols))
        t = Table(displayName=self.table, ref=f"A1:{last}{len(rows) + 1}")
        t.tableStyleInfo = TableStyleInfo(name="TableStyleLight9", showRowStripes=True)
        ws.add_table(t)
        ws.freeze_panes = "B2"
        ws.row_dimensions[1].height = 30
        return len(rows) + 1


def T(table: str, col: str) -> str:
    return f"{table}[{col}]"


A_ = lambda c: T("Anforderungen", c)      # noqa: E731
PP = lambda c: T("Pflichtenpakete", c)    # noqa: E731
RW = lambda c: T("Regelwerke", c)         # noqa: E731
NW = lambda c: T("Nachweise", c)          # noqa: E731
AU = lambda c: T("Audit_Feststellungen", c)  # noqa: E731


def ampel_quote(cell: str) -> str:
    return f'IF({cell}="","neutral",IF({cell}>=0.95,"ok",IF({cell}>=0.8,"warn","bad")))'


# ---------------------------------------------------------------------------------------------------- Sheets

def sheet_info(wb, d: cm.Daten):
    ws = wb.active
    ws.title = "Info"
    ws.column_dimensions["A"].width = 28
    ws.column_dimensions["B"].width = 110
    ws["A1"] = "Regulatorik-Radar (Legals) — Enterprise Risk Platform — Cloud-Native Strangler Transformation"
    ws["A1"].font = TITLE
    ws["A2"] = cm.DISCLAIMER
    ws["A2"].font = Font(bold=True, color="C00000")
    n_anw = sum(1 for a in d.anforderungen if a.status != "nicht_anwendbar")
    rows = [
        ("Systemgrenze", f"Ausschließlich die Software, Konfiguration und Datenverarbeitung in den {len(cm.CONTAINER)} "
                         f"Containern und {len(cm.NETZE)} Netzen aus docker-compose.yml (Projekt risk-platform, Seite "
                         "/netzwerk). Organisatorische Pflichten außerhalb der Container sind nur Kontext "
                         "(Status nicht_anwendbar mit Begründung)."),
        ("Container-Schichten", " · ".join(f"{s['label']} ({s['id']}): {', '.join(s['container'][:3])}"
                                           f"{' …' if len(s['container']) > 3 else ''}" for s in cm.SCHICHTEN)),
        ("Hosting-Klassen", "On-Premises (sslmode=disable): " + ", ".join(cm.ONPREM) + " · Cloud-Hosting (DB_TLS=required, "
                            "sslmode=require): " + ", ".join(cm.CLOUD)),
        ("Umfang", f"{len(d.regelwerke)} Regelwerke · {len(d.pakete)} Pflichtenpakete · {len(d.anforderungen)} "
                   f"Anforderungen ({n_anw} anwendbar) · {len(d.nachweise)} Nachweise · {len(d.audit)} Audit-Feststellungen"),
        ("Stichtag", f"{cm.STICHTAG:%d.%m.%Y} – änderbar im Blatt Kennzahlen, Zelle B4 (alle Blätter rechnen neu)"),
        ("Kopfzeilen", "Dunkelblau = Eingabe · Grau = Formel (berechnet, nicht überschreiben)"),
        ("Regelwerke", "Katalog mit Quadrant, Betroffenheit, Produkten, Container-Schichten, amtlicher Quelle; "
                       "berechnet L01–L05, Ring und Status je Regelwerk."),
        ("Pflichtenpakete", "Teile eines Regelwerks mit eigenem Anwendungsdatum (Gilt_ab, leer = Beobachten) und "
                            "Meldepflicht; berechnet Restaufwand, Bedarf, Puffer und Meldefähigkeit."),
        ("Anforderungen", "Technische Pflicht an konkrete Container (Spalte Container, Namen wie in docker-compose.yml). "
                          "Berechnet effektiven Status mit Nachweisablauf, Gewicht, Erfüllung, L03/L04 und die Zuordnung "
                          "zu Schichten und Produkten."),
        ("Nachweise", "Log aller Nachweise (Erstnachweis und Wiederholungen). Maßgeblich ist der jüngste Nachweis am "
                      "oder vor dem Stichtag."),
        ("Audit_Feststellungen", "Feststellungen aus ISO-27001-, BSI-C5-/ISAE-3402- und Kundenaudits (DORA, MaRisk)."),
        ("Kennzahlen", "L01–L09 gesamt, je Quadrant, Schicht und Produkt sowie die Matrix Regelwerk × Produkt."),
        ("Verlauf", "L01–L04 an zwölf Monatsständen (Formeln über das Nachweis-Log und die Umsetzungsdaten) und der "
                    "Soll-Pfad für L01 (Plan aus analyze_compliance)."),
        ("Erfüllung", "nachgewiesen 1,0 · umgesetzt_ohne_nachweis 0,5 · in_umsetzung 0,25 · offen 0 · Gewicht hoch 3, "
                      "mittel 2, niedrig 1 · nicht_anwendbar zählt weder im Zähler noch im Nenner."),
        ("Nachweisablauf", "Ein Nachweis gilt nachweis_gueltigkeit_monate (Standard 12 = 365 Tage). Älter oder fehlend → "
                           "effektiv umgesetzt_ohne_nachweis (0,5) mit Restaufwand mindestens 2 PT."),
        ("Ring", "Maßgeblich ist das früheste noch offene Pflichtenpaket: Gilt (Frist erreicht) · Gilt bald (≤ 365 Tage) "
                 "· Später (> 365 Tage) · Beobachten (beobachten = WAHR oder ohne Datum)."),
        ("Status (Vorrang)", "überfällig (L03 ≥ 1) > gefährdet (Puffer < 30 Tage oder L04 ≥ 1 bei L01 < 80 %) > erfüllt "
                             "(L01 ≥ 95 %, nicht beobachten) > im Plan."),
        ("Puffer (L05)", "(Gilt_ab − Stichtag) − RUNDEN(Restaufwand / Kapazität × 30; 0) je offenem Paket; L05 = Minimum "
                         "der Pakete mit künftiger Frist."),
        ("Erzeugung", "python analysis/build_compliance_workbook.py · analysis/recalc_excel.ps1 · "
                      "python analysis/analyze_compliance.py"),
    ]
    for i, (k, v) in enumerate(rows, start=4):
        ws.cell(row=i, column=1, value=k).font = BOLD
        c = ws.cell(row=i, column=2, value=v)
        c.alignment = Alignment(wrap_text=True, vertical="top")


def sheet_regelwerke(wb, d: cm.Daten):
    s = Sheet(wb, "Regelwerke")
    for name, w in [("Nr", 6), ("ID", 18), ("Name", 40), ("Kurzname", 20), ("Quadrant", 15), ("Betroffenheit", 15),
                    ("Produkte", 30), ("Container_Gruppen", 26), ("Hosting_Scope", 14), ("Quelle_Titel", 40),
                    ("Quelle_URL", 40), ("Stand_Quelle", 36), ("Annahme", 9), ("Annahme_Hinweis", 40),
                    ("Beobachten", 10), ("Nachweis_Gueltigkeit_Monate", 12), ("Begruendung", 50),
                    ("Naechster_Schritt", 40), ("Verantwortliche_Rolle", 24), ("Tech_Radar_Nr", 12)]:
        s.col(name, w)
    for name, w, fmt in [("Gueltigkeit_Tage", 11, None), ("L01", 9, PCT), ("L02", 9, PCT), ("L03", 7, None),
                         ("L04", 7, None), ("Restaufwand_PT", 11, None), ("Offene_Pakete_mit_Frist", 11, None),
                         ("Min_Puffer", 10, None), ("Fruehestes_offenes_Paket", 13, DATE),
                         ("Offene_Pakete_ohne_Frist", 11, None), ("Juengstes_geltendes_Paket", 13, DATE),
                         ("Fruehestes_Paket", 13, DATE), ("Ring_Datum", 12, DATE), ("Ring", 12, None),
                         ("Status", 13, None), ("Naechste_Frist", 13, DATE), ("L05", 8, None)]:
        s.col(name, w, True, fmt)
    r = s.ref
    by_nr = lambda i: f'{PP("Regelwerk_Nr")},{r("Nr", i)}'   # noqa: E731
    f = {
        "Gueltigkeit_Tage": lambda i: f"=ROUND({r('Nachweis_Gueltigkeit_Monate', i)}*365/12,0)",
        "L01": lambda i: f'=IFERROR(SUMIFS({A_("Gew_Erf")},{A_("Regelwerk_Nr")},{r("Nr", i)})/SUMIFS({A_("Gew_Anw")},{A_("Regelwerk_Nr")},{r("Nr", i)}),0)',
        "L02": lambda i: (f'=IFERROR(SUMIFS({A_("Ist_nachgewiesen")},{A_("Regelwerk_Nr")},{r("Nr", i)})/(SUMIFS({A_("Ist_nachgewiesen")},'
                          f'{A_("Regelwerk_Nr")},{r("Nr", i)})+SUMIFS({A_("Ist_umgesetzt")},{A_("Regelwerk_Nr")},{r("Nr", i)})),0)'),
        "L03": lambda i: f'=SUMIFS({A_("L03_Flag")},{A_("Regelwerk_Nr")},{r("Nr", i)})',
        "L04": lambda i: f'=SUMIFS({A_("L04_Flag")},{A_("Regelwerk_Nr")},{r("Nr", i)})',
        "Restaufwand_PT": lambda i: f'=SUMIFS({A_("Restaufwand_eff")},{A_("Regelwerk_Nr")},{r("Nr", i)})',
        "Offene_Pakete_mit_Frist": lambda i: f'=COUNTIFS({by_nr(i)},{PP("Offen")},1,{PP("Hat_Frist")},1)',
        "Min_Puffer": lambda i: (f'=IF({r("Offene_Pakete_mit_Frist", i)}=0,"",{MINIFS}({PP("Puffer")},{by_nr(i)},'
                                 f'{PP("Offen")},1,{PP("Hat_Frist")},1))'),
        "Fruehestes_offenes_Paket": lambda i: (f'=IF({r("Offene_Pakete_mit_Frist", i)}=0,"",{MINIFS}({PP("Frist_Zahl")},'
                                               f'{by_nr(i)},{PP("Offen")},1,{PP("Hat_Frist")},1))'),
        "Offene_Pakete_ohne_Frist": lambda i: f'=COUNTIFS({by_nr(i)},{PP("Offen")},1,{PP("Hat_Frist")},0)',
        "Juengstes_geltendes_Paket": lambda i: f'={MAXIFS}({PP("Frist_Zahl")},{by_nr(i)},{PP("Geltend")},1)',
        "Fruehestes_Paket": lambda i: (f'=IF(COUNTIFS({by_nr(i)},{PP("Hat_Frist")},1)=0,0,{MINIFS}({PP("Frist_Zahl")},'
                                       f'{by_nr(i)},{PP("Hat_Frist")},1))'),
        "Ring_Datum": lambda i: (f'=IF({r("Offene_Pakete_mit_Frist", i)}>0,{r("Fruehestes_offenes_Paket", i)},'
                                 f'IF({r("Offene_Pakete_ohne_Frist", i)}>0,"",IF({r("Juengstes_geltendes_Paket", i)}>0,'
                                 f'{r("Juengstes_geltendes_Paket", i)},IF({r("Fruehestes_Paket", i)}>0,{r("Fruehestes_Paket", i)},""))))'),
        "Ring": lambda i: (f'=IF(OR({r("Beobachten", i)}=TRUE,{r("Ring_Datum", i)}=""),"beobachten",'
                           f'IF({r("Ring_Datum", i)}<={STICHTAG},"gilt",IF({r("Ring_Datum", i)}-{STICHTAG}<=365,"gilt_bald","spaeter")))'),
        "Status": lambda i: (f'=IF({r("L03", i)}>=1,"ueberfaellig",IF(OR(AND({r("Min_Puffer", i)}<>"",{r("Min_Puffer", i)}<{PUFFERSCHWELLE}),'
                             f'AND({r("L04", i)}>=1,{r("L01", i)}<0.8)),"gefaehrdet",IF(AND({r("Beobachten", i)}=FALSE,'
                             f'{r("L01", i)}>=0.95),"erfuellt","im_plan")))'),
        "Naechste_Frist": lambda i: (f'=IF(COUNTIFS({by_nr(i)},{PP("Offen")},1,{PP("Zukunft")},1)=0,"",{MINIFS}('
                                     f'{PP("Frist_Zahl")},{by_nr(i)},{PP("Offen")},1,{PP("Zukunft")},1))'),
        "L05": lambda i: (f'=IF({r("Naechste_Frist", i)}="","",{MINIFS}({PP("Puffer")},{by_nr(i)},{PP("Offen")},1,'
                          f'{PP("Zukunft")},1,{PP("Frist_Zahl")},{r("Naechste_Frist", i)}))'),
    }
    rows = [{"Nr": x.nr, "ID": x.id, "Name": x.name, "Kurzname": x.kurzname, "Quadrant": x.quadrant,
             "Betroffenheit": x.betroffenheit, "Produkte": x.produkte, "Container_Gruppen": x.container_gruppen,
             "Hosting_Scope": x.hosting_scope, "Quelle_Titel": x.quelle_titel, "Quelle_URL": x.quelle_url,
             "Stand_Quelle": x.stand_quelle, "Annahme": x.annahme, "Annahme_Hinweis": x.annahme_hinweis or None,
             "Beobachten": x.beobachten, "Nachweis_Gueltigkeit_Monate": x.nachweis_gueltigkeit_monate,
             "Begruendung": x.begruendung, "Naechster_Schritt": x.naechster_schritt,
             "Verantwortliche_Rolle": x.verantwortliche_rolle, "Tech_Radar_Nr": x.tech_radar_nr or None}
            for x in d.regelwerke]
    n = s.write(rows, f)
    url = s.letter("Quelle_URL")
    for i in range(2, n + 1):
        c = s.ws[f"{url}{i}"]
        c.hyperlink = c.value
        c.font = Font(color="0563C1", underline="single")
    status = s.letter("Status")
    for st, tone in (("ueberfaellig", "bad"), ("gefaehrdet", "warn"), ("erfuellt", "ok"), ("im_plan", "info")):
        s.ws.conditional_formatting.add(f"{status}2:{status}{n}", CellIsRule(operator="equal", formula=[f'"{st}"'],
                                                                           fill=TONE_FILL[tone], font=TONE_FONT[tone]))
    _validation(s.ws, f"{s.letter('Quadrant')}2:{s.letter('Quadrant')}200", [q["id"] for q in cm.QUADRANTEN])
    _validation(s.ws, f"{s.letter('Betroffenheit')}2:{s.letter('Betroffenheit')}200", [b["id"] for b in cm.BETROFFENHEIT])
    _validation(s.ws, f"{s.letter('Hosting_Scope')}2:{s.letter('Hosting_Scope')}200", list(cm.HOSTING_SCOPE))


def sheet_pakete(wb, d: cm.Daten):
    s = Sheet(wb, "Pflichtenpakete")
    for name, w, fmt in [("Paket_ID", 10, None), ("Regelwerk_Nr", 9, None), ("Titel", 54, None), ("Gilt_ab", 12, DATE),
                         ("Meldepflicht", 10, None), ("Meldefrist_Stunden", 10, None), ("Prozess_dokumentiert", 11, None),
                         ("Uebung_Datum", 12, DATE), ("Hinweis", 40, None)]:
        s.col(name, w, False, fmt)
    for name, w, fmt in [("Hat_Frist", 8, None), ("Frist_Zahl", 12, DATE), ("Tage_bis_Frist", 10, None),
                         ("Anforderungen_anwendbar", 11, None), ("Offene_Anforderungen", 11, None), ("Offen", 7, None),
                         ("Restaufwand_PT", 11, None), ("Bedarf_Tage", 9, None), ("Puffer", 8, None),
                         ("Zukunft", 8, None), ("Geltend", 8, None), ("L01_Paket", 9, PCT), ("Fertig_am", 12, DATE),
                         ("Meldefaehig", 10, None)]:
        s.col(name, w, True, fmt)
    r = s.ref
    pid = lambda i: f'{A_("Paket_ID")},{r("Paket_ID", i)}'   # noqa: E731
    f = {
        "Hat_Frist": lambda i: f'=IF({r("Gilt_ab", i)}="",0,1)',
        "Frist_Zahl": lambda i: f'=IF({r("Hat_Frist", i)}=1,{r("Gilt_ab", i)},0)',
        "Tage_bis_Frist": lambda i: f'=IF({r("Hat_Frist", i)}=1,{r("Gilt_ab", i)}-{STICHTAG},"")',
        "Anforderungen_anwendbar": lambda i: f'=SUMIFS({A_("Anwendbar")},{pid(i)})',
        "Offene_Anforderungen": lambda i: f'=SUMIFS({A_("Offen")},{pid(i)})',
        "Offen": lambda i: f'=IF({r("Offene_Anforderungen", i)}>0,1,0)',
        "Restaufwand_PT": lambda i: f'=SUMIFS({A_("Restaufwand_eff")},{pid(i)})',
        "Bedarf_Tage": lambda i: f'=ROUND({r("Restaufwand_PT", i)}/{KAPAZITAET}*30,0)',
        "Puffer": lambda i: f'=IF(AND({r("Offen", i)}=1,{r("Hat_Frist", i)}=1),{r("Tage_bis_Frist", i)}-{r("Bedarf_Tage", i)},"")',
        "Zukunft": lambda i: f'=IF(AND({r("Hat_Frist", i)}=1,{r("Frist_Zahl", i)}>{STICHTAG}),1,0)',
        "Geltend": lambda i: f'=IF(AND({r("Hat_Frist", i)}=1,{r("Frist_Zahl", i)}<={STICHTAG}),1,0)',
        "L01_Paket": lambda i: f'=IFERROR(SUMIFS({A_("Gew_Erf")},{pid(i)})/SUMIFS({A_("Gew_Anw")},{pid(i)}),"")',
        "Fertig_am": lambda i: f'=IF({r("Offen", i)}=1,{STICHTAG}+{r("Bedarf_Tage", i)},"")',
        "Meldefaehig": lambda i: (f'=IF(AND({r("Meldepflicht", i)}=TRUE,{r("Prozess_dokumentiert", i)}=TRUE,{r("Uebung_Datum", i)}<>""),'
                                  f'IF(AND({r("Uebung_Datum", i)}<={STICHTAG},{STICHTAG}-{r("Uebung_Datum", i)}<=365),1,0),0)'),
    }
    rows = [{"Paket_ID": p.paket_id, "Regelwerk_Nr": p.regelwerk_nr, "Titel": p.titel, "Gilt_ab": p.gilt_ab,
             "Meldepflicht": p.meldepflicht, "Meldefrist_Stunden": p.meldefrist_stunden,
             "Prozess_dokumentiert": p.prozess_dokumentiert, "Uebung_Datum": p.uebung_datum,
             "Hinweis": p.hinweis or None} for p in d.pakete]
    n = s.write(rows, f)
    pu = s.letter("Puffer")
    s.ws.conditional_formatting.add(f"{pu}2:{pu}{n}", FormulaRule(formula=[f'AND(ISNUMBER({pu}2),{pu}2<0)'],
                                                                  fill=TONE_FILL["bad"], font=TONE_FONT["bad"]))
    s.ws.conditional_formatting.add(f"{pu}2:{pu}{n}", FormulaRule(formula=[f'AND(ISNUMBER({pu}2),{pu}2<30)'],
                                                                  fill=TONE_FILL["warn"], font=TONE_FONT["warn"]))


def sheet_anforderungen(wb, d: cm.Daten):
    s = Sheet(wb, "Anforderungen")
    for name, w, fmt in [("Anforderung_ID", 9, None), ("Paket_ID", 9, None), ("Regelwerk_Nr", 8, None),
                         ("Titel", 58, None), ("Container_Ziel", 44, None), ("Container", 40, None),
                         ("Kritikalitaet", 10, None), ("Status", 22, None), ("Nicht_anwendbar_Grund", 30, None),
                         ("Nachweis_Art", 32, None), ("Begonnen_am", 12, DATE), ("Umgesetzt_am", 12, DATE),
                         ("Restaufwand_PT", 10, None), ("Verantwortliche_Rolle", 24, None), ("KPI_Bezug", 10, None),
                         ("Live_Check", 18, None)]:
        s.col(name, w, False, fmt)
    calc = [("Quadrant", 14, None), ("Gueltigkeit_Tage", 10, None), ("Nachweis_Datum", 12, DATE),
            ("Nachweis_seit", 12, DATE), ("Nachweisalter_Tage", 10, None), ("Nachweis_gueltig", 9, None),
            ("Status_effektiv", 22, None), ("Abgelaufen", 9, None), ("Anwendbar", 9, None), ("Gewicht", 8, None),
            ("Erfuellung", 9, None), ("Gew_Anw", 8, None), ("Gew_Erf", 8, None), ("Ist_nachgewiesen", 9, None),
            ("Ist_umgesetzt", 9, None), ("Offen", 7, None), ("Restaufwand_eff", 10, None), ("Paket_hat_Frist", 9, None),
            ("Paket_Frist", 12, DATE), ("L03_Flag", 8, None), ("L04_Flag", 8, None)]
    calc += [(schicht_col(x), 10, None) for x in cm.SCHICHT_IDS]
    calc += [(produkt_col(x), 10, None) for x in cm.P]
    calc += [(monat_col(k), 8, None) for k in range(1, cm.VERLAUF_MONATE + 1)]
    for name, w, fmt in calc:
        s.col(name, w, True, fmt)
    r = s.ref
    aid = lambda i: f'{NW("Anforderung_ID")},{r("Anforderung_ID", i)}'   # noqa: E731
    cont = lambda i: f'","&SUBSTITUTE({r("Container", i)}," ","")&","'  # noqa: E731
    has = lambda i, name: f'ISNUMBER(SEARCH(",{name},",{cont(i)}))'     # noqa: E731

    def gueltig_am(i, datum):
        return (f'=IF(AND({r("Status", i)}="nachgewiesen",COUNTIFS({aid(i)},{NW("Datum")},"<="&{datum})>0),'
                f'IF({datum}-{MAXIFS}({NW("Datum")},{aid(i)},{NW("Datum")},"<="&{datum})<={r("Gueltigkeit_Tage", i)},1,0),0)')

    f = {
        "Quadrant": lambda i: f'={XL}({r("Regelwerk_Nr", i)},{RW("Nr")},{RW("Quadrant")},"")',
        "Gueltigkeit_Tage": lambda i: f'={XL}({r("Regelwerk_Nr", i)},{RW("Nr")},{RW("Gueltigkeit_Tage")},365)',
        "Nachweis_Datum": lambda i: (f'=IF(COUNTIFS({aid(i)},{NW("Datum")},"<="&{STICHTAG})=0,"",'
                                     f'{MAXIFS}({NW("Datum")},{aid(i)},{NW("Datum")},"<="&{STICHTAG}))'),
        "Nachweis_seit": lambda i: f'=IF(COUNTIFS({aid(i)})=0,"",{MINIFS}({NW("Datum")},{aid(i)}))',
        "Nachweisalter_Tage": lambda i: f'=IF({r("Nachweis_Datum", i)}="","",{STICHTAG}-{r("Nachweis_Datum", i)})',
        "Nachweis_gueltig": lambda i: (f'=IF(AND({r("Status", i)}="nachgewiesen",{r("Nachweis_Datum", i)}<>""),'
                                       f'IF({r("Nachweisalter_Tage", i)}<={r("Gueltigkeit_Tage", i)},1,0),0)'),
        "Status_effektiv": lambda i: (f'=IF({r("Status", i)}="nachgewiesen",IF({r("Nachweis_gueltig", i)}=1,"nachgewiesen",'
                                      f'"umgesetzt_ohne_nachweis"),{r("Status", i)})'),
        "Abgelaufen": lambda i: f'=IF(AND({r("Status", i)}="nachgewiesen",{r("Nachweis_gueltig", i)}=0),1,0)',
        "Anwendbar": lambda i: f'=IF({r("Status", i)}="nicht_anwendbar",0,1)',
        "Gewicht": lambda i: f'=IF({r("Kritikalitaet", i)}="hoch",3,IF({r("Kritikalitaet", i)}="mittel",2,1))',
        "Erfuellung": lambda i: (f'=IF({r("Status_effektiv", i)}="nachgewiesen",1,IF({r("Status_effektiv", i)}="umgesetzt_ohne_nachweis",'
                                 f'0.5,IF({r("Status_effektiv", i)}="in_umsetzung",0.25,0)))'),
        "Gew_Anw": lambda i: f'={r("Gewicht", i)}*{r("Anwendbar", i)}',
        "Gew_Erf": lambda i: f'={r("Gewicht", i)}*{r("Erfuellung", i)}*{r("Anwendbar", i)}',
        "Ist_nachgewiesen": lambda i: f'=IF(AND({r("Anwendbar", i)}=1,{r("Status_effektiv", i)}="nachgewiesen"),1,0)',
        "Ist_umgesetzt": lambda i: f'=IF(AND({r("Anwendbar", i)}=1,{r("Status_effektiv", i)}="umgesetzt_ohne_nachweis"),1,0)',
        "Offen": lambda i: f'=IF(AND({r("Anwendbar", i)}=1,{r("Status_effektiv", i)}<>"nachgewiesen"),1,0)',
        "Restaufwand_eff": lambda i: (f'=IF(OR({r("Anwendbar", i)}=0,{r("Status_effektiv", i)}="nachgewiesen"),0,'
                                      f'IF({r("Abgelaufen", i)}=1,MAX({r("Restaufwand_PT", i)},{cm.REVERIFIKATION_PT}),{r("Restaufwand_PT", i)}))'),
        "Paket_hat_Frist": lambda i: f'={XL}({r("Paket_ID", i)},{PP("Paket_ID")},{PP("Hat_Frist")},0)',
        "Paket_Frist": lambda i: f'={XL}({r("Paket_ID", i)},{PP("Paket_ID")},{PP("Frist_Zahl")},0)',
        "L03_Flag": lambda i: (f'=IF(AND({r("Offen", i)}=1,{r("Paket_hat_Frist", i)}=1,{r("Paket_Frist", i)}<={STICHTAG}),1,0)'),
        "L04_Flag": lambda i: (f'=IF(AND({r("Offen", i)}=1,{r("Paket_hat_Frist", i)}=1,{r("Paket_Frist", i)}-{STICHTAG}>0,'
                               f'{r("Paket_Frist", i)}-{STICHTAG}<={FRISTFENSTER}),1,0)'),
        schicht_col("gateway"): lambda i: f'=IF({has(i, "frontend")},1,0)',
        schicht_col("monolith"): lambda i: f'=IF({has(i, "backend")},1,0)',
        schicht_col("product"): lambda i: (f'=IF(SUMPRODUCT(--ISNUMBER(SEARCH({{{",".join(chr(34) + "," + p + "," + chr(34) for p in cm.P)}}},'
                                           f'{cont(i)})))>0,1,0)'),
        schicht_col("database"): lambda i: f'=IF(ISNUMBER(SEARCH(",db-",{cont(i)})),1,0)',
        schicht_col("monitoring"): lambda i: f'=IF(OR({",".join(has(i, m) for m in cm.MON)}),1,0)',
    }
    for p in cm.P:
        f[produkt_col(p)] = (lambda slug: lambda i: f'=IF(OR({has(i, slug)},{has(i, "db-" + slug)}),1,0)')(p)
    for k in range(1, cm.VERLAUF_MONATE + 1):
        f[monat_col(k)] = (lambda kk: lambda i: gueltig_am(i, f"Verlauf!$A${kk + 1}"))(k)
    rows = [{"Anforderung_ID": a.anforderung_id, "Paket_ID": a.paket_id, "Regelwerk_Nr": a.regelwerk_nr,
             "Titel": a.titel, "Container_Ziel": a.container_ziel, "Container": a.container or None,
             "Kritikalitaet": a.kritikalitaet, "Status": a.status,
             "Nicht_anwendbar_Grund": a.nicht_anwendbar_grund or None, "Nachweis_Art": a.nachweis_art,
             "Begonnen_am": a.begonnen_am, "Umgesetzt_am": a.umgesetzt_am, "Restaufwand_PT": a.restaufwand_pt,
             "Verantwortliche_Rolle": a.verantwortliche_rolle, "KPI_Bezug": a.kpi_bezug or None,
             "Live_Check": a.live_check} for a in d.anforderungen]
    n = s.write(rows, f)
    _validation(s.ws, f"{s.letter('Status')}2:{s.letter('Status')}500", cm.ANF_STATUS)
    _validation(s.ws, f"{s.letter('Kritikalitaet')}2:{s.letter('Kritikalitaet')}500", cm.KRITIKALITAET)
    _validation(s.ws, f"{s.letter('Live_Check')}2:{s.letter('Live_Check')}500", cm.LIVE_CHECK_IDS)
    se = s.letter("Status_effektiv")
    for st, tone in (("nachgewiesen", "ok"), ("umgesetzt_ohne_nachweis", "warn"), ("in_umsetzung", "info"), ("offen", "bad")):
        s.ws.conditional_formatting.add(f"{se}2:{se}{n}", CellIsRule(operator="equal", formula=[f'"{st}"'],
                                                                   fill=TONE_FILL[tone], font=TONE_FONT[tone]))


def sheet_nachweise(wb, d: cm.Daten):
    s = Sheet(wb, "Nachweise")
    for name, w, fmt in [("Nachweis_ID", 10, None), ("Anforderung_ID", 10, None), ("Datum", 12, DATE),
                         ("Art", 14, None), ("Nachweisart", 44, None), ("Pruefer_Rolle", 26, None)]:
        s.col(name, w, False, fmt)
    for name, w in [("Regelwerk_Nr", 9), ("Alter_Tage", 9), ("Gueltig_am_Stichtag", 10)]:
        s.col(name, w, True)
    r = s.ref
    f = {
        "Regelwerk_Nr": lambda i: f'={XL}({r("Anforderung_ID", i)},{A_("Anforderung_ID")},{A_("Regelwerk_Nr")},"")',
        "Alter_Tage": lambda i: f'=IF({r("Datum", i)}<={STICHTAG},{STICHTAG}-{r("Datum", i)},"")',
        "Gueltig_am_Stichtag": lambda i: (f'=IF({r("Datum", i)}<={STICHTAG},IF({STICHTAG}-{r("Datum", i)}<={XL}('
                                          f'{r("Anforderung_ID", i)},{A_("Anforderung_ID")},{A_("Gueltigkeit_Tage")},365),1,0),0)'),
    }
    rows = [{"Nachweis_ID": n.nachweis_id, "Anforderung_ID": n.anforderung_id, "Datum": n.datum, "Art": n.art,
             "Nachweisart": n.nachweisart, "Pruefer_Rolle": n.pruefer_rolle} for n in d.nachweise]
    s.write(rows, f)


def sheet_audit(wb, d: cm.Daten):
    s = Sheet(wb, "Audit_Feststellungen")
    for name, w, fmt in [("Feststellung_ID", 9, None), ("Quelle", 32, None), ("Audit_Art", 16, None),
                         ("Regelwerk_Nr", 8, None), ("Titel", 56, None), ("Container_Ziel", 40, None),
                         ("Container", 30, None), ("Schweregrad", 10, None), ("Festgestellt_am", 12, DATE),
                         ("Frist", 12, DATE), ("Geschlossen_am", 12, DATE), ("Verantwortliche_Rolle", 24, None),
                         ("Massnahme", 44, None)]:
        s.col(name, w, False, fmt)
    for name, w in [("Offen_am_Stichtag", 9), ("Alter_Tage", 9), ("Leicht_ueber_90_Tage", 10)]:
        s.col(name, w, True)
    r = s.ref
    f = {
        "Offen_am_Stichtag": lambda i: (f'=IF(AND({r("Festgestellt_am", i)}<={STICHTAG},OR({r("Geschlossen_am", i)}="",'
                                        f'{r("Geschlossen_am", i)}>{STICHTAG})),1,0)'),
        "Alter_Tage": lambda i: f'=IF({r("Offen_am_Stichtag", i)}=1,{STICHTAG}-{r("Festgestellt_am", i)},"")',
        "Leicht_ueber_90_Tage": lambda i: (f'=IF(AND({r("Offen_am_Stichtag", i)}=1,{r("Schweregrad", i)}="leicht"),'
                                           f'IF({r("Alter_Tage", i)}>=90,1,0),0)'),
    }
    rows = [{"Feststellung_ID": x.feststellung_id, "Quelle": x.quelle, "Audit_Art": x.audit_art,
             "Regelwerk_Nr": x.regelwerk_nr, "Titel": x.titel, "Container_Ziel": x.container_ziel,
             "Container": x.container, "Schweregrad": x.schweregrad, "Festgestellt_am": x.festgestellt_am,
             "Frist": x.frist, "Geschlossen_am": x.geschlossen_am, "Verantwortliche_Rolle": x.verantwortliche_rolle,
             "Massnahme": x.massnahme} for x in d.audit]
    s.write(rows, f)
    _validation(s.ws, f"{s.letter('Schweregrad')}2:{s.letter('Schweregrad')}200", ["schwer", "leicht"])


def sheet_kennzahlen(wb, d: cm.Daten):
    ws = wb.create_sheet("Kennzahlen")
    ws["A1"] = "Kennzahlen L01–L09 (Legals) – alle Werte per Formel"
    ws["A1"].font = TITLE
    ws["A2"] = cm.DISCLAIMER
    ws["A2"].font = NOTE
    params = [("Stichtag", cm.STICHTAG, STICHTAG, DATE, "← Eingabe: anderer Stichtag rechnet alle Blätter neu"),
              ("Kapazität (PT je Monat)", cm.KAPAZITAET_PT_MONAT, KAPAZITAET, None, "Umsetzungskapazität für den Puffer (L05)"),
              ("Tagessatz (€ je PT)", cm.TAGESSATZ_EUR, TAGESSATZ, '#,##0 "€"', "8 h × Verrechnungssatz aus analysis/budget_model.py"),
              ("Fristfenster L04 (Tage)", cm.FRISTFENSTER_TAGE, FRISTFENSTER, None, "Pakete, die in diesem Zeitraum gelten"),
              ("Puffer-Schwelle (Tage)", cm.PUFFER_SCHWELLE_TAGE, PUFFERSCHWELLE, None, "darunter: Status gefährdet")]
    for i, (label, value, name, fmt, note) in enumerate(params, start=4):
        ws.cell(row=i, column=1, value=label).font = BOLD
        c = ws.cell(row=i, column=2, value=value)
        c.fill, c.font = INPUT_CELL, Font(bold=True, color="0000FF")
        if fmt:
            c.number_format = fmt
        ws.cell(row=i, column=3, value=note).font = NOTE
        wb.defined_names[name] = DefinedName(name, attr_text=f"Kennzahlen!$B${i}")
    for col, w in zip("ABCDEFGHIJKLMNOP", [26, 40, 13, 11, 10, 10, 60, 12, 12, 12, 12, 12, 12, 12, 12, 12]):
        ws.column_dimensions[col].width = w

    def head(row, cols):
        for j, h in enumerate(cols, start=1):
            c = ws.cell(row=row, column=j, value=h)
            c.fill, c.font = IN_FILL, HEAD_FONT

    def section(row, text):
        ws.cell(row=row, column=1, value=text).font = Font(bold=True, color="1F4E78", size=12)

    # ---- Portfolio metrics
    section(10, "Portfolio-Kennzahlen")
    head(11, ["Kennzahl", "Bezeichnung", "Ist", "Soll", "Einheit", "Ampel", "Regel"])
    pak_open_future = f'{PP("Offen")},1,{PP("Hat_Frist")},1,{PP("Zukunft")},1'
    kz = [
        ("L01", "Umsetzungsgrad (gewichtet)", f'=SUM({A_("Gew_Erf")})/SUM({A_("Gew_Anw")})', 1, "%", "q",
         "Σ(Gewicht × Erfüllung) / Σ Gewicht über alle anwendbaren Anforderungen"),
        ("L02", "Nachweisquote", f'=IFERROR(SUM({A_("Ist_nachgewiesen")})/(SUM({A_("Ist_nachgewiesen")})+SUM({A_("Ist_umgesetzt")})),0)',
         1, "%", "q", "nachgewiesen / (nachgewiesen + umgesetzt ohne Nachweis), effektiv am Stichtag"),
        ("L03", "Überfällige Pflichten", f'=SUM({A_("L03_Flag")})', 0, "Anzahl", "l03",
         "Paket gilt (Gilt_ab ≤ Stichtag), Anforderung effektiv nicht nachgewiesen"),
        ("L04", "Fristkritische Lücken", f'=SUM({A_("L04_Flag")})', 0, "Anzahl", "l04",
         "nicht nachgewiesen, Paket gilt in 1–180 Tagen"),
        ("L05", "Zeitpuffer bis zur Frist", f'=IF(COUNTIFS({pak_open_future})=0,"",{MINIFS}({PP("Puffer")},{pak_open_future}))',
         30, "Tage", "l05", "Minimum der Puffer offener Pakete mit künftiger Frist"),
        ("L06", "Restaufwand bis zur Konformität", f'=SUM({A_("Restaufwand_eff")})', None, "PT", "info",
         "Summe Restaufwand der nicht nachgewiesenen Anforderungen"),
        ("L06_EUR", "Restaufwand in Euro", "=C17*" + TAGESSATZ, None, "€", "info", "L06 × Tagessatz"),
        ("L07", "Offene Audit-Feststellungen", "=C20+C21", 0, "Anzahl", "l07", "schwer und leicht, offen am Stichtag"),
        ("L07_SCHWER", "davon schwer", f'=COUNTIFS({AU("Offen_am_Stichtag")},1,{AU("Schweregrad")},"schwer")', 0,
         "Anzahl", "", ""),
        ("L07_LEICHT", "davon leicht", f'=COUNTIFS({AU("Offen_am_Stichtag")},1,{AU("Schweregrad")},"leicht")', None,
         "Anzahl", "", ""),
        ("L07_MAX_ALTER_LEICHT", "ältestes leichtes (Tage)",
         f'={MAXIFS}({AU("Alter_Tage")},{AU("Offen_am_Stichtag")},1,{AU("Schweregrad")},"leicht")', 90, "Tage", "", "< 90 Tage"),
        ("L08", "Meldefähigkeit",
         f'=IFERROR(SUMIFS({PP("Meldefaehig")},{PP("Meldepflicht")},TRUE)/COUNTIFS({PP("Meldepflicht")},TRUE),0)', 1, "%",
         "q", "Meldepflicht-Pakete mit dokumentiertem Prozess und Übung ≤ 365 Tage"),
        ("L09", "Konforme Produkte", None, 10, "von 10", "l09", "Produkt-L01 ≥ 95 % und L03 = 0 (Container + Datenbank)"),
    ]
    row_of = {}
    for i, (kid, label, formula, soll, unit, ampel, rule) in enumerate(kz, start=12):
        row_of[kid] = i
        ws.cell(row=i, column=1, value=kid).font = BOLD
        ws.cell(row=i, column=2, value=label)
        if formula:
            ws.cell(row=i, column=3, value=formula)
        ws.cell(row=i, column=4, value=soll)
        ws.cell(row=i, column=5, value=unit)
        ws.cell(row=i, column=7, value=rule).font = NOTE
        if unit == "%":
            ws.cell(row=i, column=3).number_format = PCT
            ws.cell(row=i, column=4).number_format = "0%"
        if unit == "€":
            ws.cell(row=i, column=3).number_format = '#,##0 "€"'
    a = {k: f"C{v}" for k, v in row_of.items()}
    amp = {
        "q": lambda c: "=" + ampel_quote(c),
        "l03": lambda c: f'=IF({c}=0,"ok","bad")',
        "l04": lambda c: f'=IF({c}=0,"ok",IF({c}<=3,"warn","bad"))',
        "l05": lambda c: f'=IF({c}="","neutral",IF({c}>=30,"ok",IF({c}>=0,"warn","bad")))',
        "info": lambda c: '="info"',
        "l07": lambda c: f'=IF({a["L07_SCHWER"]}>=1,"bad",IF({a["L07_MAX_ALTER_LEICHT"]}>=90,"warn","ok"))',
        "l09": lambda c: f'=IF({c}=10,"ok",IF({c}>=8,"warn","bad"))',
    }
    for kid, *_rest in kz:
        kind = _rest[4]
        if kind:
            ws.cell(row=row_of[kid], column=6, value=amp[kind](a[kid]))
    assert row_of["L06"] == 17 and row_of["L07_SCHWER"] == 20 and row_of["L07_LEICHT"] == 21

    # ---- Per quadrant
    r0 = 27
    section(r0 - 1, "L01 und Restaufwand je Quadrant")
    head(r0, ["Quadrant", "Bezeichnung", "L01", "Ampel", "Restaufwand_PT", "Restaufwand_EUR", "Offene"])
    for i, q in enumerate(cm.QUADRANTEN, start=r0 + 1):
        crit = f'{A_("Quadrant")},$A{i}'
        ws.cell(row=i, column=1, value=q["id"])
        ws.cell(row=i, column=2, value=q["label"])
        ws.cell(row=i, column=3, value=f'=IFERROR(SUMIFS({A_("Gew_Erf")},{crit})/SUMIFS({A_("Gew_Anw")},{crit}),0)').number_format = PCT
        ws.cell(row=i, column=4, value="=" + ampel_quote(f"C{i}"))
        ws.cell(row=i, column=5, value=f'=SUMIFS({A_("Restaufwand_eff")},{crit})')
        ws.cell(row=i, column=6, value=f"=E{i}*{TAGESSATZ}").number_format = '#,##0 "€"'
        ws.cell(row=i, column=7, value=f'=SUMIFS({A_("Offen")},{crit})')

    # ---- Per container layer
    r1 = r0 + len(cm.QUADRANTEN) + 3
    section(r1 - 1, "L01 je Container-Schicht (Seite /netzwerk)")
    head(r1, ["Schicht", "Bezeichnung", "L01", "Ampel", "L03", "Offene", "Restaufwand_PT", "Restaufwand_EUR"])
    for i, sch in enumerate(cm.SCHICHTEN, start=r1 + 1):
        flag = f'{A_(schicht_col(sch["id"]))},1'
        ws.cell(row=i, column=1, value=sch["id"])
        ws.cell(row=i, column=2, value=sch["label"])
        ws.cell(row=i, column=3, value=f'=IFERROR(SUMIFS({A_("Gew_Erf")},{flag})/SUMIFS({A_("Gew_Anw")},{flag}),0)').number_format = PCT
        ws.cell(row=i, column=4, value="=" + ampel_quote(f"C{i}"))
        ws.cell(row=i, column=5, value=f'=SUMIFS({A_("L03_Flag")},{flag})')
        ws.cell(row=i, column=6, value=f'=SUMIFS({A_("Offen")},{flag})')
        ws.cell(row=i, column=7, value=f'=SUMIFS({A_("Restaufwand_eff")},{flag})')
        ws.cell(row=i, column=8, value=f"=G{i}*{TAGESSATZ}").number_format = '#,##0 "€"'

    # ---- Per product container
    r2 = r1 + len(cm.SCHICHTEN) + 3
    section(r2 - 1, "Je Produkt-Container inkl. Datenbank (L09)")
    head(r2, ["Produkt", "Name", "L01", "Ampel", "L03", "Konform", "Hosting", "Regelwerke"])
    first = r2 + 1
    for i, p in enumerate(cm.PRODUKTE, start=first):
        flag = f'{A_(produkt_col(p["slug"]))},1'
        ws.cell(row=i, column=1, value=p["slug"])
        ws.cell(row=i, column=2, value=p["name"])
        ws.cell(row=i, column=3, value=f'=IFERROR(SUMIFS({A_("Gew_Erf")},{flag})/SUMIFS({A_("Gew_Anw")},{flag}),0)').number_format = PCT
        ws.cell(row=i, column=4, value="=" + ampel_quote(f"C{i}"))
        ws.cell(row=i, column=5, value=f'=SUMIFS({A_("L03_Flag")},{flag})')
        ws.cell(row=i, column=6, value=f"=IF(AND(C{i}>=0.95,E{i}=0),1,0)")
        ws.cell(row=i, column=7, value="Cloud-Hosting (TLS)" if p["hosting"] == "cloud-hosting" else "On-Premises")
        ws.cell(row=i, column=8, value=f'=SUMPRODUCT(--(COUNTIFS({A_("Regelwerk_Nr")},{RW("Nr")},{A_(produkt_col(p["slug"]))},1,{A_("Anwendbar")},1)>0))')
    last = first + len(cm.PRODUKTE) - 1
    ws.cell(row=row_of["L09"], column=3, value=f"=SUM(F{first}:F{last})")
    ws.cell(row=row_of["L09"], column=6, value=amp["l09"](f"C{row_of['L09']}"))

    # ---- Matrix regulation × product
    r3 = last + 4
    section(r3 - 1, "Matrix L01 je Regelwerk × Produkt-Container („–“ = trifft nicht zu)")
    head(r3, ["Nr", "Regelwerk", *[p["slug"] for p in cm.PRODUKTE], "Gesamt"])
    for i, rw in enumerate(d.regelwerke, start=r3 + 1):
        ws.cell(row=i, column=1, value=rw.nr)
        ws.cell(row=i, column=2, value=rw.kurzname)
        for j, p in enumerate(cm.PRODUKTE, start=3):
            crit = f'{A_("Regelwerk_Nr")},$A{i},{A_(produkt_col(p["slug"]))},1'
            ws.cell(row=i, column=j, value=f'=IF(SUMIFS({A_("Gew_Anw")},{crit})=0,"–",SUMIFS({A_("Gew_Erf")},{crit})/SUMIFS({A_("Gew_Anw")},{crit}))').number_format = "0%"
        ws.cell(row=i, column=3 + len(cm.PRODUKTE), value=f'={XL}($A{i},{RW("Nr")},{RW("L01")},"")').number_format = "0%"
    end = r3 + len(d.regelwerke)
    rng = f"C{r3 + 1}:{get_column_letter(3 + len(cm.PRODUKTE))}{end}"
    for formula, tone in ((f'AND(ISNUMBER(C{r3 + 1}),C{r3 + 1}>=0.95)', "ok"),
                          (f'AND(ISNUMBER(C{r3 + 1}),C{r3 + 1}>=0.8)', "warn"),
                          (f'ISNUMBER(C{r3 + 1})', "bad")):
        ws.conditional_formatting.add(rng, FormulaRule(formula=[formula], fill=TONE_FILL[tone], stopIfTrue=True))
    amp_col = f"F12:F{row_of['L09']}"
    for tone in ("ok", "warn", "bad", "info"):
        ws.conditional_formatting.add(amp_col, CellIsRule(operator="equal", formula=[f'"{tone}"'], fill=TONE_FILL[tone],
                                                          font=TONE_FONT[tone]))
    ws.freeze_panes = "A4"
    return {"kpi_rows": row_of, "quadrant_row": r0 + 1, "schicht_row": r1 + 1, "produkt_row": first, "matrix_row": r3 + 1}


def sheet_verlauf(wb, d: cm.Daten):
    s = Sheet(wb, "Verlauf")
    s.col("Monat", 12, True, DATE)
    for name in ("L01", "L02"):
        s.col(name, 10, True, PCT)
    for name in ("L03", "L04"):
        s.col(name, 8, True)
    s.col("L01_Soll", 12, False, PCT)
    gm = f'INDEX(Anforderungen[[{monat_col(1)}]:[{monat_col(cm.VERLAUF_MONATE)}]],0,ROW()-1)'
    um = lambda i: f'(Anforderungen[Umgesetzt_am]<>"")*(Anforderungen[Umgesetzt_am]<=$A{i})'   # noqa: E731
    bm = lambda i: f'(Anforderungen[Begonnen_am]<>"")*(Anforderungen[Begonnen_am]<=$A{i})'     # noqa: E731
    f = {
        "Monat": lambda i: f"=EDATE({STICHTAG},ROW()-{cm.VERLAUF_MONATE + 1})",
        "L01": lambda i: (f'=SUMPRODUCT(Anforderungen[Gew_Anw]*({gm}+(1-{gm})*(0.5*{um(i)}+0.25*(1-{um(i)})*{bm(i)})))'
                          f'/SUM(Anforderungen[Gew_Anw])'),
        "L02": lambda i: (f'=IFERROR(SUMPRODUCT(Anforderungen[Anwendbar]*{gm})/SUMPRODUCT(Anforderungen[Anwendbar]*'
                          f'({gm}+(1-{gm})*{um(i)})),0)'),
        "L03": lambda i: (f'=SUMPRODUCT(Anforderungen[Anwendbar]*Anforderungen[Paket_hat_Frist]*'
                          f'(Anforderungen[Paket_Frist]<=$A{i})*(1-{gm}))'),
        "L04": lambda i: (f'=SUMPRODUCT(Anforderungen[Anwendbar]*Anforderungen[Paket_hat_Frist]*((Anforderungen[Paket_Frist]-$A{i})>0)*'
                          f'((Anforderungen[Paket_Frist]-$A{i})<={FRISTFENSTER})*(1-{gm}))'),
    }
    v = cm.verlauf(d)
    rows = [{"L01_Soll": x} for x in v["soll_l01"]]
    s.write(rows, f)
    s.ws.cell(row=len(rows) + 3, column=1,
              value="L01_Soll: Plan-Pfad aus compliance_model.verlauf() – je Paket linear vom Stand im ersten Monat bis "
                    "100 % zur Frist; bereits geltende Pakete sollen von Beginn an erfüllt sein.").font = NOTE


def _validation(ws, ref: str, values: list[str]):
    dv = DataValidation(type="list", formula1='"' + ",".join(values) + '"', allow_blank=True)
    dv.add(ref)
    ws.add_data_validation(dv)


def main():
    d = cm.generate()
    wb = Workbook()
    sheet_info(wb, d)
    sheet_regelwerke(wb, d)
    sheet_pakete(wb, d)
    sheet_anforderungen(wb, d)
    sheet_nachweise(wb, d)
    sheet_audit(wb, d)
    sheet_kennzahlen(wb, d)
    sheet_verlauf(wb, d)
    wb.active = wb.sheetnames.index("Kennzahlen")
    OUT.parent.mkdir(parents=True, exist_ok=True)
    wb.save(OUT)
    print(f"geschrieben: {OUT.relative_to(ROOT)}  ({len(d.regelwerke)} Regelwerke, {len(d.pakete)} Pakete, "
          f"{len(d.anforderungen)} Anforderungen, {len(d.nachweise)} Nachweise, {len(d.audit)} Feststellungen)")


if __name__ == "__main__":
    main()
