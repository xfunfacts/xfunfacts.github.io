"""Shared main-image presentation and byte-preserving maintenance for published pages."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import re
from xml.etree import ElementTree

from lxml import html

STYLE = Path("vendor/legacy/css/style.css")
FRAME = re.compile(r"(?m)^(\.ff-article__frame\s*\{)([^}]*)(\})")
IMAGE = re.compile(r"(?m)^(\.ff-article__frame img\s*\{)([^}]*)(\})")
FIGURE = re.compile(rb"""<figure\b[^>]*\bclass=["'][^"']*\bff-article__figure\b[^"']*["'][^>]*>.*?</figure\s*>""", re.I | re.S)
CAPTION_TAG = rb"<figcaption\b[^>]*>.*?</figcaption\s*>"
CAPTION = re.compile(rb"^[ \t]*(?:\r?\n[ \t]*)*" + CAPTION_TAG
                     + rb"[ \t]*\r?\n(?:[ \t]*\r?\n)*|" + CAPTION_TAG, re.I | re.S | re.M)
PARSER = html.HTMLParser(encoding="utf-8", no_network=True)


def update_style(root):
    path = root / STYLE
    before = path.read_bytes().decode("utf-8")
    css, count_frame = FRAME.subn(lambda m: m[1] + re.sub(r"\s*aspect-ratio:\s*16\s*/\s*9\s*;", "", m[2]) + m[3], before)
    css, count_image = IMAGE.subn(lambda m: m[1] + re.sub(r"\bheight:\s*100%\s*;", "height: auto;",
                                 re.sub(r"\s*object-fit:\s*cover\s*;", "", m[2])) + m[3], css)
    if count_frame != 1 or count_image != 1 or not re.search(r"\bheight:\s*auto;", IMAGE.search(css)[2]):
        raise ValueError("Unexpected main-image CSS.")
    if css != before:
        path.write_bytes(css.encode("utf-8"))


def remove_caption(article):
    for item in article.xpath("./figure[contains(concat(' ', normalize-space(@class), ' '), ' ff-article__figure ')]/figcaption"):
        item.drop_tree()


def patch_published(root):
    catalog = (root / "facts-index.json").read_bytes()
    sitemap = (root / "sitemap.xml").read_bytes()
    entries = {f["slug"]: f for f in json.loads(catalog)["facts"]}
    urls = [node.text for node in ElementTree.fromstring(sitemap).findall(".//{*}loc")]
    if len(urls) != len(entries) or set(urls) != {f"https://xfunfacts.github.io/{slug}/" for slug in entries}:
        raise ValueError("Sitemap and catalog differ.")
    changed = 0
    marker_path = root / "xfunfacts-release.json"
    marker = json.loads(marker_path.read_bytes())
    hashes = marker["article_sha256"]
    if marker["article_count"] != len(entries) or marker["catalog_sha256"] != sha256(catalog).hexdigest() or marker["sitemap_sha256"] != sha256(sitemap).hexdigest():
        raise ValueError("Release marker differs from catalog or sitemap.")
    marker_changed = False
    for slug, entry in entries.items():
        if not re.fullmatch(r"[a-z0-9][a-z0-9-]*", slug):
            raise ValueError("Invalid catalog slug.")
        path = root / slug / "index.html"
        before = path.read_bytes()
        after, figures = FIGURE.subn(lambda match: CAPTION.sub(b"", match[0]), before)
        if figures != 1:
            raise ValueError(f"Unexpected main figure: {slug}")
        doc = html.fromstring(after, parser=PARSER)
        articles = doc.xpath("//main//article[@data-ff-fact]")
        if len(articles) != 1:
            raise ValueError(f"Missing article: {slug}")
        article = articles[0]
        images = article.xpath("./figure//img")
        if (article.get("data-ff-id") != str(entry["id"]) or article.get("data-ff-slug") != slug
                or article.xpath(".//figcaption") or not images or images[0].get("src") != entry["image"]
                or images[0].get("alt") != entry["alt"]
                or doc.xpath("//link[@rel='canonical']/@href") != [f"https://xfunfacts.github.io/{slug}/"]):
            raise ValueError(f"Article contract mismatch: {slug}")
        if after != before:
            path.write_bytes(after)
            changed += 1
        if slug in hashes:
            if hashes[slug] != sha256(before).hexdigest():
                raise ValueError(f"Unexpected baseline article checksum: {slug}")
            digest = sha256(after).hexdigest()
            marker_changed |= digest != hashes[slug]
            hashes[slug] = digest
    if marker_changed:
        marker_path.write_bytes(json.dumps(marker, sort_keys=True, ensure_ascii=False, separators=(",", ":")).encode())
    update_style(root)
    print(f"Verified {len(entries)} article routes, {len(urls)} sitemap URLs; changed {changed} article HTML files.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("site", type=Path)
    patch_published(parser.parse_args().site)
