"""Prepare the local, ignored JSON payload consumed by the PSDEL Prisma importer.

Reads only the two owner-supplied workbooks in this folder. It does not connect to
PostgreSQL, print workbook values, or modify the source files.
"""

from __future__ import annotations

import hashlib
import json
import re
from datetime import date, datetime, time, timedelta
from pathlib import Path
from typing import Any

from openpyxl import load_workbook

ROOT = Path(__file__).resolve().parent
GAG_BOOK = ROOT / "Informe GAG ASPILARH.xlsx"
EDUCATION_BOOK = ROOT / "Participación Total Jornadas.xlsx"
OUTPUT = ROOT / "psdel-import.json"


def value(item: Any) -> Any:
    if item is None:
        return None
    if isinstance(item, (datetime, date, time)):
        return item.date().isoformat() if isinstance(item, datetime) else item.isoformat()
    if isinstance(item, timedelta):
        return str(item)
    if isinstance(item, str):
        item = item.strip()
        return item or None
    if isinstance(item, float) and item.is_integer():
        return int(item)
    return item


def rows(sheet, header_test):
    header_index = None
    headers = []
    for index, row in enumerate(sheet.iter_rows(values_only=True)):
        normalized = [str(cell or "").strip().casefold() for cell in row]
        if header_test(normalized):
            header_index, headers = index, [str(cell or f"column_{i}").strip() for i, cell in enumerate(row)]
            break
    if header_index is None:
        return
    for row_index, row in enumerate(sheet.iter_rows(min_row=header_index + 2, values_only=True), start=header_index + 2):
        yield row_index, {f"column_{i}": value(cell) for i, cell in enumerate(row) if i < len(headers)}


def cell(record, index):
    return record.get(f"column_{index}")


def number(item):
    if item in (None, ""):
        return None
    try:
        return float(str(item).replace(",", "").replace("Lps", "").replace("L", "").strip())
    except (TypeError, ValueError):
        return None


def safe_int(item):
    parsed = number(item)
    return int(parsed) if parsed is not None else None


def to_date(item):
    if not item:
        return None
    if isinstance(item, str):
        for pattern in ("%Y-%m-%d", "%d-%m-%Y", "%d/%m/%Y"):
            try:
                return datetime.strptime(item[:10], pattern).date().isoformat()
            except ValueError:
                pass
    return None


def main():
    if not GAG_BOOK.is_file() or not EDUCATION_BOOK.is_file():
        raise SystemExit("No se encontraron los dos libros PSDEL esperados en esta carpeta.")

    gag_workbook = load_workbook(GAG_BOOK, read_only=True, data_only=True)
    gag_rows = []
    quarter_by_sheet = {
        "i trimestre": "Q1",
        "ii trimestre": "Q2",
        "iii trimestre": "Q3",
        "iv trimestre": "Q4",
    }
    quarter_sheets = [(name, gag_workbook[name]) for name in gag_workbook.sheetnames if name.strip().casefold() in quarter_by_sheet]
    year_by_sheet = {}
    workbook_years = set()
    for sheet_name, sheet in quarter_sheets:
        years = set()
        for row in sheet.iter_rows(min_row=1, max_row=8, values_only=True):
            for item in row:
                if not isinstance(item, str):
                    continue
                normalized = item.casefold()
                if "año" in normalized or "ano" in normalized or "year" in normalized:
                    years.update(int(match) for match in re.findall(r"20\d{2}", item))
        year_by_sheet[sheet_name] = years
        workbook_years.update(years)

    # Some quarter tabs omit the annual header; use the single unambiguous year
    # declared elsewhere in the same workbook rather than silently dropping them.
    shared_year = next(iter(workbook_years)) if len(workbook_years) == 1 else None
    for sheet_name, sheet in quarter_sheets:
        quarter = quarter_by_sheet[sheet_name.strip().casefold()]
        local_years = year_by_sheet[sheet_name]
        report_year = next(iter(local_years)) if len(local_years) == 1 else shared_year
        for row_number, record in rows(sheet, lambda values: any("nombre del gag" in item for item in values)):
            if not cell(record, 1):
                continue
            gag_rows.append({"quarter": quarter, "year": report_year, "row": row_number, "cells": {str(k): v for k, v in record.items()}})

    summary_sheet = gag_workbook["INFORME 84031 GAG"]
    if shared_year is None:
        raise SystemExit("No se pudo identificar el año del informe trimestral.")
    summary_rows = list(summary_sheet.iter_rows(min_row=6, max_row=33, max_col=5, values_only=True))
    indicator_keys = [
        "newGags", "totalGags", "retired", "women", "girls", "boys", "weeklyQuota",
        "savingsQuarter", "savings", "loansQuarter", "loans", "ratio", "capital",
        "gagBusinesses", "gagPositives", "gagChallenges", None, None, None,
        "newPgags", "pgags", "linkedGags", "pgagIncome", "pgagCumulative",
        "pgagCapital", "investments", "challenges", "positives",
    ]
    quarter_summaries = [
        {
            "year": shared_year,
            "quarter": quarter,
            "indicators": {
                key: value(row[column])
                for key, row in zip(indicator_keys, summary_rows, strict=True)
                if key is not None
            },
        }
        for column, quarter in enumerate(quarter_by_sheet.values(), start=1)
    ]

    retired = []
    if "GAG retirados" in gag_workbook.sheetnames:
        for row_number, record in rows(gag_workbook["GAG retirados"], lambda values: any("nombre del gag" in item for item in values)):
            if cell(record, 1):
                retired.append({"row": row_number, "cells": {str(k): v for k, v in record.items()}})

    pgags, memberships = [], []
    if "PGAG" in gag_workbook.sheetnames:
        current_pgag = None
        for row_number, record in rows(gag_workbook["PGAG"], lambda values: any("nombre de la pgag" in item for item in values)):
            pgag_name = cell(record, 1)
            member_name = cell(record, 4)
            if pgag_name:
                current_pgag = str(pgag_name).strip()
                pgags.append({"row": row_number, "cells": {str(k): v for k, v in record.items()}})
            if current_pgag and member_name:
                memberships.append({"pgagName": current_pgag, "row": row_number, "cells": {str(k): v for k, v in record.items()}})

    education_workbook = load_workbook(EDUCATION_BOOK, read_only=True, data_only=True)
    participants = []
    sheet = education_workbook["Listado de Educación Financiera"]
    for row_number, record in rows(sheet, lambda values: "nombre" in values and any("actividad econ" in item for item in values)):
        name = cell(record, 2)
        if name:
            participants.append({"row": row_number, "cells": {str(k): v for k, v in record.items()}})

    payload = {
        "version": 1,
        "sourceHashes": {
            GAG_BOOK.name: hashlib.sha256(GAG_BOOK.read_bytes()).hexdigest(),
            EDUCATION_BOOK.name: hashlib.sha256(EDUCATION_BOOK.read_bytes()).hexdigest(),
        },
        "gagReports": gag_rows,
        "quarterSummaries": quarter_summaries,
        "retiredGroups": retired,
        "pgags": pgags,
        "pgagMemberships": memberships,
        "educationParticipants": participants,
    }
    OUTPUT.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    # Report aggregate counts only; do not print personal or workbook contents.
    print("Preparación local lista. Filas: " + json.dumps({key: len(payload[key]) for key in ("gagReports", "retiredGroups", "pgags", "pgagMemberships", "educationParticipants")}))


if __name__ == "__main__":
    main()
