#!/usr/bin/env python3
"""
IR PDF Financial Extractor for AERO·INSURE BRIEF
Reads a local IR presentation / financial results PDF (via pdftotext or pypdf),
extracts key insurance/aerospace KPIs (Combined Ratio, Loss/Expense Ratio, Revenue/GWP/NPW, ROE),
and optionally updates data/companies.json.

Usage:
  python3 scripts/parse_ir_pdf.py path/to/ir.pdf --company tokio-marine
  python3 scripts/parse_ir_pdf.py path/to/ir.pdf --company tokio-marine --period "Q2 FY2026" --write
"""

from __future__ import annotations

import argparse
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
COMPANIES_PATH = ROOT_DIR / "data" / "companies.json"


def extract_pdf_text(pdf_path: Path) -> str:
    if shutil.which("pdftotext"):
        proc = subprocess.run(
            ["pdftotext", "-layout", str(pdf_path), "-"],
            capture_output=True,
            text=True,
            check=False,
        )
        if proc.returncode == 0 and proc.stdout.strip():
            return proc.stdout

    try:
        import pypdf  # type: ignore

        reader = pypdf.PdfReader(str(pdf_path))
        return "\n".join(page.extract_text() or "" for page in reader.pages)
    except Exception:
        pass

    raise RuntimeError(
        "Could not extract text from PDF. Install poppler-utils (pdftotext) or pypdf."
    )


def find_metrics(text: str) -> dict:
    patterns = {
        "combinedRatio": [
            r"combined\s+ratio[^0-9]{0,28}(\d{2,3}\.\d)\s*%",
            r"コンバインド[・\s]?レシオ[^0-9]{0,24}(\d{2,3}\.\d)\s*%",
            r"C/R[^0-9]{0,16}(\d{2,3}\.\d)\s*%",
        ],
        "lossRatio": [
            r"loss\s+ratio[^0-9]{0,28}(\d{2,3}\.\d)\s*%",
            r"損害率[^0-9]{0,20}(\d{2,3}\.\d)\s*%",
        ],
        "expenseRatio": [
            r"expense\s+ratio[^0-9]{0,28}(\d{2,3}\.\d)\s*%",
            r"事業費率[^0-9]{0,20}(\d{2,3}\.\d)\s*%",
        ],
        "roePct": [
            r"\broe\b[^0-9\-]{0,24}(\d{1,2}\.\d)\s*%",
        ],
        "revenueUsdBn": [
            r"(?:gross written premiums?|net premiums? written|insurance revenue|revenue)[^0-9$€£¥]{0,20}\$\s*(\d{1,3}(?:\.\d+)?)\s*(?:bn|billion)",
        ],
    }

    found = {}
    for key, pats in patterns.items():
        for pat in pats:
            m = re.search(pat, text, flags=re.IGNORECASE)
            if m:
                found[key] = float(m.group(1))
                break
    return found


def main() -> int:
    parser = argparse.ArgumentParser(description="Extract IR KPIs from PDF and optionally update companies.json")
    parser.add_argument("pdf", type=Path, help="Path to IR PDF file")
    parser.add_argument("--company", required=True, help="Company ID in data/companies.json (e.g. tokio-marine)")
    parser.add_argument("--period", help="Override latestPeriod label (e.g. 'FY2026 Q2')")
    parser.add_argument("--highlight", help="Optional updated 1-line highlight text")
    parser.add_argument("--write", action="store_true", help="Write extracted numbers into data/companies.json")
    args = parser.parse_args()

    if not args.pdf.exists():
        print(f"Error: PDF not found: {args.pdf}", file=sys.stderr)
        return 1

    text = extract_pdf_text(args.pdf)
    metrics = find_metrics(text)
    print(f"Extracted metrics from {args.pdf.name} for '{args.company}':")
    print(json.dumps(metrics, ensure_ascii=False, indent=2))

    if args.write:
        companies = json.loads(COMPANIES_PATH.read_text(encoding="utf-8"))
        target = next((c for c in companies if c["id"] == args.company), None)
        if not target:
            print(f"Error: company id '{args.company}' not found.", file=sys.stderr)
            return 1
        for k, v in metrics.items():
            if k in target["kpis"]:
                target["kpis"][k] = v
        if args.period:
            target["latestPeriod"] = args.period
        if args.highlight:
            target["highlight"] = args.highlight
        COMPANIES_PATH.write_text(json.dumps(companies, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"Updated {COMPANIES_PATH} for {args.company}.")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
