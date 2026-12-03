#!/usr/bin/env python3
"""
Build the syllabus corpus.

Reads the lecture decks and tutorial sheets, extracts the text slide by slide,
chunks it, and writes a single JSON file that the retrieval package loads.

Why a build-time script and a committed JSON file, rather than parsing at
runtime:

  * The demo runs offline from a laptop. Nothing may depend on a file sitting
    in someone's Downloads folder at the moment a question is asked.
  * The corpus is small enough (a few hundred KB) to ship in the bundle, so
    retrieval needs no server, no database and no network.
  * A committed corpus is reviewable. You can read exactly what the system is
    allowed to quote, in a diff, before it ever answers anything.

Usage:
    python scripts/ingest_corpus.py                       # default source dir
    python scripts/ingest_corpus.py --src "C:/path/to/decks"
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
import zipfile
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from pathlib import Path
from xml.etree import ElementTree as ET

A = "{http://schemas.openxmlformats.org/drawingml/2006/main}"
W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"

# ---------------------------------------------------------------- the corpus
#
# Named explicitly rather than globbed. Downloads holds a thousand files and
# several near-identical copies of each deck; guessing which is current is how
# a corpus quietly ends up containing last term's slides.

SOURCES: list[dict] = [
    {
        "file": "Finance  Cost Accounting Module 1 Introduction to Accounting (RG).pptx",
        "id": "m1",
        "title": "Module 1 — Introduction to Accounting",
        "kind": "module",
        "module": 1,
    },
    {
        "file": "Finance  Cost Accounting Module 2 Financial Accounting (RG) [Auto-saved].pptx",
        "id": "m2",
        "title": "Module 2 — Financial Accounting",
        "kind": "module",
        "module": 2,
    },
    {
        "file": "FCA Module 3 Introduction to Cost Accounting (RG).pptx",
        "id": "m3",
        "title": "Module 3 — Introduction to Cost Accounting",
        "kind": "module",
        "module": 3,
    },
    {
        "file": "FCA Module 4 Costing Methods  Techniques (RG).pptx",
        "id": "m4",
        "title": "Module 4 — Costing Methods & Techniques",
        "kind": "module",
        "module": 4,
    },
    {
        "file": "FCA Module 5 Budgetary Control  Decision Making  .pptx",
        "id": "m5",
        "title": "Module 5 — Budgetary Control & Decision Making",
        "kind": "module",
        "module": 5,
    },
    {"file": "Tutorial 1 to 5.pptx", "id": "t1-5", "title": "Tutorials 1–5", "kind": "tutorial"},
    {"file": "Tutorial 6 A1 .pptx", "id": "t6a1", "title": "Tutorial 6 (A1)", "kind": "tutorial"},
    {"file": "Tutorial 6 A4 .pptx", "id": "t6a4", "title": "Tutorial 6 (A4)", "kind": "tutorial"},
    {"file": "Tutorial 7 A1  A4 .pptx", "id": "t7a1", "title": "Tutorial 7 (A1, A4)", "kind": "tutorial"},
    {"file": "Tutorial 7 A2  A3.pptx", "id": "t7a2", "title": "Tutorial 7 (A2, A3)", "kind": "tutorial"},
    {"file": "Tutorial 8 A1.pptx", "id": "t8a1", "title": "Tutorial 8 (A1)", "kind": "tutorial"},
    {"file": "Tutorial 8 A2  A3.pptx", "id": "t8a2", "title": "Tutorial 8 (A2, A3)", "kind": "tutorial"},
    {"file": "Tutorial 9 A1  A4.pptx", "id": "t9a1", "title": "Tutorial 9 (A1, A4)", "kind": "tutorial"},
    {"file": "Tutorial 9 A2  A3.pptx", "id": "t9a2", "title": "Tutorial 9 (A2, A3)", "kind": "tutorial"},
    # The IA2 proposal is deliberately NOT here. It is this project's own
    # design document; indexed, it made Foreman cite the project's plans as if
    # they were the syllabus.
]

DEFAULT_SRC = Path.home() / "Downloads"

# Boilerplate that appears on nearly every slide and carries no information.
# Left in, it dominates the term statistics and every query matches everything.
BOILERPLATE = {
    "introduction to cost accounting",
    "costing methods & techniques",
    "costing methods  techniques",
    "budgetary control & decision making",
    "budgetary control and decision making",
    "introduction to accounting",
    "financial accounting",
    "write your name & roll number on the assessment sheet",
    "write the correct answer in full sentence. you need not write the question .",
    "write the correct answer in full sentence. you need not write the question.",
    "instructions :",
    "instructions:",
    "accompanying mobile phone and bag is strictly prohibited during exam",
}


@dataclass
class Chunk:
    id: str
    doc_id: str
    doc_title: str
    kind: str
    module: int | None
    slide: int | None
    heading: str
    text: str
    cite: str


# ------------------------------------------------------------- extraction


def pptx_slides(path: Path) -> list[tuple[int, list[str]]]:
    """
    Each slide's text, in slide order, with tables kept as rows.

    Sir's figures nearly all live in tables. Read paragraph by paragraph, a
    table comes out one cell per line -- "Electricity Cost", "30,000",
    "15,000", "10,000", "5,000" -- and a model reading that column cannot tell
    which department got which share. It once split 30,000 as 10,000, 5,000
    and 5,000. So a table is emitted one row per line, cells joined by " | ",
    which keeps every figure beside the thing it belongs to.
    """
    P = "{http://schemas.openxmlformats.org/presentationml/2006/main}"
    z = zipfile.ZipFile(path)
    names = [n for n in z.namelist() if re.match(r"ppt/slides/slide\d+\.xml$", n)]
    names.sort(key=lambda n: int(re.search(r"(\d+)", n.split("/")[-1]).group(1)))

    def para_text(p) -> str:
        txt = "".join(t.text or "" for t in p.iter(A + "t"))
        txt = txt.replace(" ", " ").replace("", " ")
        return re.sub(r"\s+", " ", txt).strip()

    out: list[tuple[int, list[str]]] = []
    for n in names:
        num = int(re.search(r"(\d+)", n.split("/")[-1]).group(1))
        root = ET.fromstring(z.read(n))
        lines: list[str] = []

        tree = root.find(P + "cSld/" + P + "spTree")
        shapes = list(tree) if tree is not None else []
        for shape in shapes:
            tables = list(shape.iter(A + "tbl"))
            if tables:
                for tbl in tables:
                    for tr in tbl.iter(A + "tr"):
                        cells = []
                        for tc in tr.iter(A + "tc"):
                            cell = " ".join(t for t in (para_text(p) for p in tc.iter(A + "p")) if t)
                            cells.append(cell)
                        if any(cells):
                            lines.append(" | ".join(c if c else "-" for c in cells))
                continue
            for p in shape.iter(A + "p"):
                t = para_text(p)
                if t:
                    lines.append(t)

        out.append((num, lines))
    return out


def docx_paragraphs(path: Path) -> list[str]:
    z = zipfile.ZipFile(path)
    root = ET.fromstring(z.read("word/document.xml"))
    paras: list[str] = []
    for p in root.iter(W + "p"):
        txt = "".join(t.text or "" for t in p.iter(W + "t")).strip()
        txt = re.sub(r"\s+", " ", txt.replace("\u00a0", " ")).strip()
        if txt:
            paras.append(txt)
    return paras


# --------------------------------------------------------------- chunking


def clean(paras: list[str]) -> list[str]:
    seen: set[str] = set()
    out: list[str] = []
    for p in paras:
        low = p.lower().strip()
        if low in BOILERPLATE:
            continue
        # A deck repeats its own title on every slide; keep the first only.
        if low in seen:
            continue
        seen.add(low)
        out.append(p)
    return out


def is_title_like(line: str) -> bool:
    """Short, mostly letters, not a sentence and not a figure."""
    t = line.strip()
    if not (3 <= len(t) <= 72):
        return False
    letters = sum(c.isalpha() for c in t)
    if letters / max(1, len(t)) < 0.6:
        return False
    if t[0].isdigit() or t[0] in "₹(":
        return False
    if t.endswith(".") or len(t.split()) > 9:
        return False
    return True


def heading_of(paras: list[str], section_headers: set[str] | None = None) -> str:
    """
    The slide's title.

    These decks put the title first. Where that first line is a section header
    repeated across many slides ("Basic Terms of Cost Accounting"), the slide's
    own topic is the next title-like line ("Opportunity Cost"), and the two are
    joined so the heading says both. The old rule -- the shortest line that is
    not a sentence -- picked table cells: "4.3%", "115", a person's name.
    """
    if not paras:
        return ""
    first = paras[0].strip()
    if section_headers and first.lower() in section_headers:
        for line in paras[1:6]:
            if is_title_like(line) and line.strip().lower() != first.lower():
                return f"{line.strip().rstrip(':')} ({first})"
    if is_title_like(first):
        return first.rstrip(":")
    for line in paras[1:6]:
        if is_title_like(line):
            return line.strip().rstrip(":")
    return first[:72]


def chunk_deck(src: dict, slides: list[tuple[int, list[str]]]) -> list[Chunk]:
    """
    One chunk per slide, with thin slides folded into the next.

    A slide holding only a section title is not worth retrieving on its own,
    but it is useful context for the slide that follows it, so it is carried
    forward rather than dropped.
    """
    chunks: list[Chunk] = []
    carry: list[str] = []

    # A first line shared by three or more slides is a section header, not a
    # title: the heading then takes the slide's own topic from the next line.
    from collections import Counter
    firsts = Counter(clean(raw)[0].strip().lower() for _, raw in slides if clean(raw))
    section_headers = {line for line, n in firsts.items() if n >= 3}

    for num, raw in slides:
        paras = clean(raw)
        if not paras:
            continue

        body = carry + paras
        text = "\n".join(body)

        # Too thin to stand alone: hold it over for the next slide.
        if len(text) < 140 and num != slides[-1][0]:
            carry = body
            continue
        carry = []

        module = src.get("module")
        cite = (
            f"Module {module}, slide {num}"
            if module
            else f"{src['title']}, slide {num}"
        )

        chunks.append(
            Chunk(
                id=f"{src['id']}-s{num}",
                doc_id=src["id"],
                doc_title=src["title"],
                kind=src["kind"],
                module=module,
                slide=num,
                heading=heading_of(paras, section_headers),
                text=text,
                cite=cite,
            )
        )

    return chunks


def chunk_doc(src: dict, paras: list[str]) -> list[Chunk]:
    """A flat document: group paragraphs into chunks of roughly 900 characters."""
    chunks: list[Chunk] = []
    buf: list[str] = []
    size = 0
    part = 1

    def flush() -> None:
        nonlocal buf, size, part
        if not buf:
            return
        chunks.append(
            Chunk(
                id=f"{src['id']}-p{part}",
                doc_id=src["id"],
                doc_title=src["title"],
                kind=src["kind"],
                module=src.get("module"),
                slide=None,
                heading=heading_of(buf),
                text="\n".join(buf),
                cite=f"{src['title']}, part {part}",
            )
        )
        buf, size, part = [], 0, part + 1

    for p in clean(paras):
        buf.append(p)
        size += len(p)
        if size >= 900:
            flush()
    flush()
    return chunks


# ------------------------------------------------------------------- main


def main() -> int:
    ap = argparse.ArgumentParser(description="Build the FactoryOS syllabus corpus.")
    ap.add_argument("--src", default=str(DEFAULT_SRC), help="folder holding the decks")
    ap.add_argument(
        "--out",
        default=str(Path(__file__).resolve().parent.parent / "packages" / "rag" / "data" / "corpus.json"),
    )
    args = ap.parse_args()

    src_dir = Path(args.src)
    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)

    documents: list[dict] = []
    chunks: list[Chunk] = []
    missing: list[str] = []

    for src in SOURCES:
        path = src_dir / src["file"]
        if not path.exists():
            missing.append(src["file"])
            continue

        if path.suffix.lower() == ".pptx":
            slides = pptx_slides(path)
            got = chunk_deck(src, slides)
            units = len(slides)
        else:
            paras = docx_paragraphs(path)
            got = chunk_doc(src, paras)
            units = len(paras)

        chunks.extend(got)
        documents.append(
            {
                "id": src["id"],
                "title": src["title"],
                "kind": src["kind"],
                "module": src.get("module"),
                "source": src["file"],
                "units": units,
                "chunks": len(got),
            }
        )
        print(f"  {src['title']:<48} {units:>4} units  ->  {len(got):>3} chunks")

    if missing:
        print("\nNot found in the source folder:", file=sys.stderr)
        for m in missing:
            print(f"  - {m}", file=sys.stderr)

    if not chunks:
        print("\nNothing ingested. Pass --src with the folder holding the decks.", file=sys.stderr)
        return 1

    payload = {
        "version": 1,
        "builtAt": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
        # A digest of the text, so a stale corpus is visible in a diff as one
        # changed line rather than as a thousand reordered ones.
        "digest": hashlib.sha256(
            "".join(c.text for c in chunks).encode("utf-8")
        ).hexdigest()[:16],
        "documents": documents,
        "chunks": [asdict(c) for c in chunks],
    }

    out_path.write_text(json.dumps(payload, ensure_ascii=False, indent=1), encoding="utf-8")

    words = sum(len(c.text.split()) for c in chunks)
    print(
        f"\nWrote {out_path}"
        f"\n  {len(documents)} documents · {len(chunks)} chunks · ~{words:,} words"
        f"\n  {out_path.stat().st_size / 1024:.0f} KB"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
