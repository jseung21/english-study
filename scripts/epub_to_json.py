#!/usr/bin/env python3
"""EPUB → 앱 리더용 JSON 변환기 (퍼블릭 도메인 / 본인 소유 전자책용)

사용법:
  python3 scripts/epub_to_json.py <책.epub> <book_id> [--words-per-page 250]

결과:
  public/ebooks/<book_id>/book.json   본문(장 목록 + 쪽 단위 문단)
  public/ebooks/<book_id>/cover.jpg   표지(있을 때)

- spine 순서대로 읽고, Project Gutenberg 머리말/라이선스(pg-header, pg-footer)는 제외합니다.
- 장 제목은 h1~h3 에서, 본문은 p / 시(詩) 블록에서 추출합니다.
- 각 장을 약 N단어 단위 '쪽'으로 나눕니다(문단 경계 기준).
"""
import json
import posixpath
import re
import sys
import zipfile
from pathlib import Path

import warnings

from bs4 import BeautifulSoup, XMLParsedAsHTMLWarning

warnings.filterwarnings("ignore", category=XMLParsedAsHTMLWarning)

SKIP_IDS = {"pg-header", "pg-footer", "coverpage-wrapper"}


BR = "\u2028"


def norm(t: str) -> str:
    """소스 HTML 의 줄바꿈은 공백으로, <br> 은 줄바꿈으로"""
    t = t.replace("\u00a0", " ").replace(BR, "\x00")
    t = re.sub(r"\s+", " ", t)
    t = re.sub(r" *\x00 *", "\n", t)
    return t.strip()


def words(t: str) -> int:
    return len(re.findall(r"[A-Za-z0-9’']+", t))


def main():
    if len(sys.argv) < 3:
        print(__doc__)
        sys.exit(1)
    src, book_id = sys.argv[1], sys.argv[2]
    wpp = 250
    if "--words-per-page" in sys.argv:
        wpp = int(sys.argv[sys.argv.index("--words-per-page") + 1])

    z = zipfile.ZipFile(src)
    container = BeautifulSoup(z.read("META-INF/container.xml"), "xml")
    opf_path = container.find("rootfile")["full-path"]
    base = posixpath.dirname(opf_path)
    opf = BeautifulSoup(z.read(opf_path), "xml")

    title = opf.find("dc:title").get_text(strip=True) if opf.find("dc:title") else book_id
    author = opf.find("dc:creator").get_text(strip=True) if opf.find("dc:creator") else ""
    manifest = {i["id"]: i for i in opf.find_all("item")}

    out_dir = Path(__file__).resolve().parent.parent / "public" / "ebooks" / book_id
    out_dir.mkdir(parents=True, exist_ok=True)

    # 표지
    cover_item = next((i for i in manifest.values() if "cover-image" in (i.get("properties") or "")), None)
    has_cover = False
    if cover_item:
        data = z.read(posixpath.join(base, cover_item["href"]))
        try:
            from PIL import Image
            import io

            im = Image.open(io.BytesIO(data)).convert("RGB")
            im.thumbnail((480, 640))
            im.save(out_dir / "cover.jpg", quality=82)
        except Exception:
            (out_dir / "cover.jpg").write_bytes(data)
        has_cover = True

    chapters = []  # {title, paras}
    for ref in opf.find("spine").find_all("itemref"):
        idref = ref["idref"]
        if idref in SKIP_IDS or idref not in manifest:
            continue
        item = manifest[idref]
        if "xhtml" not in item.get("media-type", "") and "html" not in item.get("media-type", ""):
            continue
        soup = BeautifulSoup(z.read(posixpath.join(base, item["href"])), "lxml")
        body = soup.body or soup
        for tag in body.select("script, style, .pagenum, .toc, nav"):
            tag.decompose()

        cur = None
        for el in body.find_all(["h1", "h2", "h3", "p", "div"]):
            if el.name == "div" and not ({"poem", "stanza", "verse"} & set(el.get("class", []))):
                continue
            if el.name in ("h1", "h2", "h3"):
                for br in el.find_all("br"):
                    br.replace_with(" · ")
                t = norm(el.get_text(" "))
                if not t:
                    continue
                # 연속된 제목(예: 'Chapter I' + 'The Cyclone')은 합침
                if cur and not cur["paras"]:
                    if t.lower() not in cur["title"].lower():
                        cur["title"] = f"{cur['title']} · {t}" if cur["title"] else t
                    continue
                cur = {"title": t, "paras": []}
                chapters.append(cur)
                continue
            if el.find_parent(["p"]) or (el.name == "p" and el.find_parent("div", class_=["poem", "stanza", "verse"])):
                continue
            for br in el.find_all("br"):
                br.replace_with(BR)
            t = norm(el.get_text())
            if not t or words(t) == 0:
                continue
            if cur is None:
                cur = {"title": "", "paras": []}
                chapters.append(cur)
            cur["paras"].append(t)

    # 책 제목만 있는 빈 장 제거, 제목 중복 정리
    chapters = [c for c in chapters if c["paras"]]
    for c in chapters:
        if c["title"].lower().startswith(title.lower()) and " · " in c["title"]:
            c["title"] = c["title"].split(" · ", 1)[1]

    pages = []
    toc = []
    total_words = 0
    for ci, c in enumerate(chapters):
        toc.append({"title": c["title"] or f"Part {ci + 1}", "page": len(pages) + 1})
        buf, cnt = [], 0
        for p in c["paras"]:
            w = words(p)
            if buf and cnt + w > wpp * 1.25:
                pages.append({"c": ci, "p": buf})
                buf, cnt = [], 0
            buf.append(p)
            cnt += w
            total_words += w
        if buf:
            pages.append({"c": ci, "p": buf})

    book = {
        "id": book_id,
        "title": title,
        "author": author,
        "words": total_words,
        "totalPages": len(pages),
        "toc": toc,
        "pages": pages,
    }
    (out_dir / "book.json").write_text(json.dumps(book, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(json.dumps({"id": book_id, "title": title, "author": author, "chapters": len(toc), "pages": len(pages), "words": total_words, "cover": has_cover}, ensure_ascii=False))


if __name__ == "__main__":
    main()
