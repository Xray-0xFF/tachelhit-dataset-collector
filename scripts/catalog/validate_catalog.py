#!/usr/bin/env python3
"""Check catalog/catalog.json against the source PDF.

Uses `pdftotext` (poppler), a different reader from the one that did the
extraction, so a bug in one is unlikely to hide in both. pdftotext swaps letters
inside Arabic ligatures, so titles are compared by their letters, not order.
Exits with an error if any check fails.
"""
import json
import re
import subprocess
import sys
import unicodedata
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PDF = ROOT / "docs/source/tachelhit_ai_data_collection_catalog_ar.pdf"
data = json.loads((ROOT / "catalog/catalog.json").read_text(encoding="utf-8"))
cats, topics = data["categories"], data["topics"]
failed = 0


def check(label, ok, detail=""):
    global failed
    failed += not ok
    print(f"{'PASS' if ok else 'FAIL'}  {label}{'  ' + str(detail) if detail and not ok else ''}")


def letters(text):
    text = unicodedata.normalize("NFKC", text)
    return Counter(ch for ch in text if unicodedata.category(ch) == "Lo")


def pdf_lines(first, last):
    out = subprocess.run(["pdftotext", "-layout", "-f", str(first), "-l", str(last), str(PDF), "-"],
                         capture_output=True, text=True, check=True).stdout
    return re.sub(r"[\u200e\u200f\u202a-\u202e]", "", out).splitlines()


ids = [t["topic_id"] for t in topics]
check("30 categories", len(cats) == 30, len(cats))
check("334 topics", len(topics) == 334, len(topics))
check("topic IDs are unique strings", len(set(ids)) == len(ids) and all(isinstance(i, str) for i in ids))
check("category IDs are 01-30 in order", [c["category_id"] for c in cats] == [f"{i:02d}" for i in range(1, 31)])
check("each topic ID starts with its category ID", all(t["topic_id"][:2] == t["category_id"] for t in topics))
gaps = [c["category_id"] for c in cats
        if [i[3:] for i in ids if i[:2] == c["category_id"]]
        != [f"{n:02d}" for n in range(1, 1 + sum(i[:2] == c["category_id"] for i in ids))]]
check("topic numbering has no gaps", not gaps, gaps)
check("no empty text", all(t["topic_title_ar"] for t in topics)
      and all(c["category_name_ar"] and c["opening_question_ar"] for c in cats))
check("no undecoded glyphs", not data["flags"], data["flags"])

# The printed table of contents (page 2) states a topic count for each category.
toc = {}
for line in pdf_lines(2, 2):
    m = re.match(r"\s*\d+\s+(\d+)\s*(?:مواضيع|موضوعا)\s.*?(\d{2})\s*$", unicodedata.normalize("NFKC", line))
    if m:
        toc[m.group(2)] = int(m.group(1))
actual = dict(Counter(t["category_id"] for t in topics))
check("counts match the PDF's own table of contents", toc == actual, (toc, actual))

# Titles, from the independent reader.
lines = pdf_lines(6, 20)
seen = {}
for line in lines:
    m = re.match(r"\s*(\S.*?)\s+(\d{2}\.\d{2})\s*$", line)
    if m:
        seen.setdefault(m.group(2), []).append(m.group(1))
check("the independent reader finds the same topic IDs",
      set(seen) == set(ids) and all(len(v) == 1 for v in seen.values()), set(seen) ^ set(ids))
wrong = [t["topic_id"] for t in topics if letters(seen.get(t["topic_id"], [""])[0]) != letters(t["topic_title_ar"])]
check("every title has the same letters as the PDF", not wrong, wrong)

# pdftotext can push a letter that carries a vowel mark onto its own line above
# or below the question, so short neighbouring fragments are joined back.
questions = []
for i, line in enumerate(lines):
    if "افتتاحي" in line:
        near = [x for x in (lines[i - 1], lines[i + 1]) if 0 < len(x.strip()) <= 3]
        questions.append(letters("".join([line, *near])) - letters("سؤال افتتاحي"))
wrong = [c["category_id"] for c, q in zip(cats, questions) if q != letters(c["opening_question_ar"])]
check("every opening question has the same letters as the PDF", len(questions) == 30 and not wrong, wrong)

sys.exit(1 if failed else 0)
