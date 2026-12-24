#!/usr/bin/env python3
"""Extract the topic catalog from the source PDF into catalog/catalog.json.

    pip install pdfplumber
    python3 scripts/catalog/extract_catalog.py

Why glyph-level extraction: ordinary PDF text tools reverse the letters inside
Arabic ligatures in this file (they print "يف" where the page shows "في").
This script reads each glyph's own Unicode value, orders glyphs right to left
by position, and normalises presentation forms (NFKC) to ordinary letters.

Nothing is guessed. Any glyph that cannot be decoded is recorded in "flags".
One glyph has no Unicode value in the PDF: the stacked shadda + fatha mark. It
was read by eye from the rendered pages; each entry that contains it is listed
in "manually_read" so it can be checked again.
"""
import json
import re
import sys
import unicodedata
from pathlib import Path

import pdfplumber

ROOT = Path(__file__).resolve().parents[2]
PDF = ROOT / "docs/source/tachelhit_ai_data_collection_catalog_ar.pdf"
OUT = ROOT / "catalog/catalog.json"

OPENING_LABEL = "سؤال افتتاحي"
TYPE_LETTERS = {"أ": "a", "ب": "b", "ج": "c"}
TOPIC_RE = re.compile(r"^\d{2}\.\d{2}$")
SHADDA_FATHA_GLYPH = "\x00"
SHADDA_FATHA = "\u064e\u0651"
# The numbering column sits to the right of this x position.
NUMBER_COLUMN_X = 505


def group_lines(chars, tolerance=5):
    """Cluster glyphs into visual lines by vertical centre."""
    lines = []
    letters = [c for c in chars if not is_mark(c)]
    for c in sorted(letters, key=lambda c: (c["top"] + c["bottom"]) / 2):
        mid = (c["top"] + c["bottom"]) / 2
        if lines and abs(lines[-1]["mid"] - mid) <= tolerance:
            lines[-1]["chars"].append(c)
        else:
            lines.append({"mid": mid, "chars": [c]})
    # Vowel marks sit above or below the line, so attach them to the nearest one.
    for m in (c for c in chars if is_mark(c)):
        mid = (m["top"] + m["bottom"]) / 2
        min(lines, key=lambda line: abs(line["mid"] - mid))["chars"].append(m)
    return lines


def is_mark(c):
    return c["text"] == SHADDA_FATHA_GLYPH or all(unicodedata.combining(ch) for ch in c["text"])


def logical_text(chars):
    """Glyphs of one right-to-left line -> logical-order Unicode text."""
    marks = [c for c in chars if is_mark(c)]
    base = sorted((c for c in chars if not is_mark(c)), key=lambda c: -c["x1"])
    texts = [unicodedata.normalize("NFKC", c["text"]) for c in base]
    for m in marks:
        centre = (m["x0"] + m["x1"]) / 2
        letters = [i for i, c in enumerate(base) if c["text"].strip()]
        i = min(letters, key=lambda i: max(base[i]["x0"] - centre, centre - base[i]["x1"], 0))
        mark = SHADDA_FATHA if m["text"] == SHADDA_FATHA_GLYPH else m["text"]
        # A ligature glyph holds several letters: pick the one under the mark.
        n = len(texts[i])
        width = base[i]["x1"] - base[i]["x0"]
        k = min(n - 1, max(0, int((base[i]["x1"] - centre) / width * n)))
        texts[i] = texts[i][:k + 1] + mark + texts[i][k + 1:]
    text = "".join(texts)
    # Numbers and Latin words run left to right inside an Arabic line.
    text = re.sub(r"[0-9A-Za-z][0-9A-Za-z.:]*[0-9A-Za-z]", lambda m: m.group()[::-1], text)
    return unicodedata.normalize("NFC", re.sub(r"\s+", " ", text).strip())


def undecoded(text):
    return [ch for ch in text if ch == "\ufffd" or unicodedata.category(ch) in ("Co", "Cn", "Cc")]


def main():
    categories, topics, flags, manual = [], [], [], []
    current = None
    with pdfplumber.open(PDF) as pdf:
        for page in pdf.pages:
            boxes = [r for r in page.rects + page.curves
                     if 5 < r["width"] < 12 and 5 < r["height"] < 12]
            columns = {}
            for line in group_lines(page.chars):
                number = "".join(c["text"] for c in sorted(line["chars"], key=lambda c: c["x0"])
                                 if c["x0"] >= NUMBER_COLUMN_X).strip()
                body = [c for c in line["chars"] if c["x0"] < NUMBER_COLUMN_X]
                size = max(c["size"] for c in line["chars"])

                if re.fullmatch(r"\d{2}", number) and size > 14:
                    current = {"category_id": number, "category_name_ar": logical_text(body),
                               "opening_question_ar": None, "source_page": page.page_number}
                    categories.append(current)
                    continue
                if size > 14:
                    current = None  # a section heading outside the catalog tables
                if current is None:
                    continue

                text = logical_text(body)
                if any(c["text"] == SHADDA_FATHA_GLYPH for c in body):
                    manual.append({"id": number or current["category_id"], "text": text,
                                   "glyph": "shadda + fatha", "source_page": page.page_number})
                if text.startswith(OPENING_LABEL):
                    current["opening_question_ar"] = text[len(OPENING_LABEL):].strip()
                elif unicodedata.normalize("NFKC", number)[::-1] == "الرقم":
                    columns = {TYPE_LETTERS[c["text"]]: (c["x0"] + c["x1"]) / 2
                               for c in body if c["text"] in TYPE_LETTERS and c["x0"] < 130}
                elif TOPIC_RE.match(number):
                    row = [b for b in boxes if abs((b["top"] + b["bottom"]) / 2 - line["mid"]) < 6]
                    found = {k: any(b["x0"] - 3 <= x <= b["x1"] + 3 for b in row)
                             for k, x in columns.items()}
                    topics.append({
                        "topic_id": number, "category_id": current["category_id"],
                        "topic_title_ar": text,
                        "supports_a": found.get("a", False),
                        "supports_b": found.get("b", False),
                        "supports_c": found.get("c", False),
                        "sort_order": len(topics) + 1, "is_active": True,
                        "source_page": page.page_number})
                    if undecoded(text):
                        flags.append({"topic_id": number, "issue": "undecodable glyph", "text": text})

    for i, c in enumerate(categories, 1):
        c["sort_order"] = i
        if not c["opening_question_ar"]:
            flags.append({"category_id": c["category_id"], "issue": "no opening question found"})

    data = {
        "source": PDF.name,
        "notes": [
            "The PDF gives one opening question per category; every topic in the category uses it.",
            "The A/B/C boxes in the PDF are empty tick-boxes for tracking what has been collected. "
            "supports_* records whether the box is printed beside the topic.",
        ],
        "categories": categories, "topics": topics, "flags": flags, "manually_read": manual,
    }
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"{len(categories)} categories, {len(topics)} topics, {len(flags)} flags -> {OUT.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
