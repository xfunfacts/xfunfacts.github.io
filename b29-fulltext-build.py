"""Deterministic, public-only inverted search index.

Postings use catalog ordinals, not titles, URLs, draft data or HTML. The
manifest binds every shard to the exact catalog order and shard bytes.
"""
from collections import defaultdict
from hashlib import sha256
import json
from pathlib import Path
import re
import unicodedata

from lxml import html

PREFIX = "assets/fast/text/"
MANIFEST = PREFIX + "manifest.json"
SHARDS = tuple(PREFIX + f"{i:02x}.json" for i in range(64))
PATHS = frozenset((MANIFEST, *SHARDS))
HASH = re.compile(r"[a-f0-9]{64}")
SLUG = re.compile(r"[a-z0-9][a-z0-9_-]*")
MAX_SHARD = 2_000_000


def encode(value):
    return json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode("utf-8")


def words(text):
    # Same normalization and simple English inflection rules as pages-data.js.
    text = "".join(ch for ch in unicodedata.normalize("NFKD", text)
                   if unicodedata.category(ch)[0] != "M").lower()
    word = []
    for ch in text + " ":
        if unicodedata.category(ch)[0] in "LN":
            word.append(ch)
        elif word:
            value = "".join(word)
            if len(value) > 4 and value.endswith("ies"):
                value = value[:-3] + "y"
            elif len(value) > 4 and value.endswith(("ches","shes","xes","sses","zzes")):
                value = value[:-2]
            elif len(value) > 3 and value.endswith("s") and not value.endswith(("ss","us","is")):
                value = value[:-1]
            yield value
            word.clear()


def bucket(word):
    # FNV-1a over Unicode code points, matching JS Math.imul.
    value = 2166136261
    for ch in word:
        value = ((value ^ ord(ch)) * 16777619) & 0xffffffff
    return value % len(SHARDS)


def article_text(raw, ident, slug):
    doc = html.document_fromstring(raw, parser=html.HTMLParser(encoding="utf-8", no_network=True))
    found = doc.xpath('//article[@data-ff-fact][@data-ff-id=$identity][@data-ff-slug=$slug]',
                      identity=str(ident), slug=slug)
    if len(found) != 1:
        raise ValueError(f"Search article identity mismatch: {slug}")
    article = found[0]
    body = article.find_class("ff-article__body")
    if len(body) != 1:
        raise ValueError(f"Missing public article body: {slug}")
    # Include main Fact callout and Did You Know; never index Sources,
    # related facts, menus, Quiz, sharing or other site chrome.
    nodes = body + article.find_class("ff-callout__text")
    return " ".join(" ".join(node.itertext()) for node in nodes)


def build(site):
    site = Path(site)
    raw = (site / "facts-index.json").read_bytes()
    facts = json.loads(raw)["facts"]
    shards = [defaultdict(list) for _ in SHARDS]
    seen = set()
    for ordinal, fact in enumerate(facts):
        ident, slug = fact["id"], fact["slug"]
        if type(ident) is not int or ident in seen or not SLUG.fullmatch(slug):
            raise ValueError("Invalid public search catalog identity")
        seen.add(ident)
        path = site / slug / "index.html"
        if path.is_symlink() or path.parent.is_symlink():
            raise ValueError("Search must read ordinary public article files")
        text = article_text(path.read_bytes(), ident, slug)
        for term in set(words(text)):
            shards[bucket(term)][term].append(ordinal)
    files = {path: encode(dict(sorted(shard.items()))) for path,shard in zip(SHARDS,shards)}
    if any(len(data) > MAX_SHARD for data in files.values()):
        raise ValueError("Full-text shard exceeds the size budget")
    files[MANIFEST] = encode({"v":1,"catalog":sha256(raw).hexdigest(),"count":len(facts),
                              "parts":[sha256(files[p]).hexdigest() for p in SHARDS]})
    return files


def write(site):
    site = Path(site)
    files = build(site)
    changed = {}
    for path, data in files.items():
        dst = site / path
        if not dst.is_file() or dst.read_bytes() != data:
            dst.parent.mkdir(parents=True, exist_ok=True)
            dst.write_bytes(data)
            changed[path] = sha256(data).hexdigest()
    return files, changed


def package(site, base, target):
    """Separate derivative payload; never weaken the approved article patch."""
    files = build(site)
    changed = {}
    for path, data in files.items():
        old = base / path
        if old.is_file() and old.read_bytes() == data:
            continue
        dst = target / "fulltext" / path
        dst.parent.mkdir(parents=True, exist_ok=True)
        dst.write_bytes(data)
        changed[path] = sha256(data).hexdigest()
    return {"fulltext_sha256":sha256(files[MANIFEST]).hexdigest(),"fulltext_hashes":changed}


def validate_payload(report, payload):
    """Verify only deterministic reserved paths and bounded JSON posting lists.

    The report is produced by the pinned approved release builder and checked
    again against the reviewed report before any Git ref can be advanced.
    """
    digest = report.get("fulltext_sha256")
    declared = report.get("fulltext_hashes", {})
    if digest is None and not declared and not payload:
        return  # legacy queued releases
    if (not isinstance(digest,str) or not HASH.fullmatch(digest)
            or not isinstance(declared,dict) or set(declared) != set(payload)
            or not set(payload) <= PATHS):
        raise ValueError("Invalid full-text receipt")
    for path,data in payload.items():
        if len(data)>MAX_SHARD or sha256(data).hexdigest()!=declared[path]:
            raise ValueError("Invalid full-text payload checksum")
    if not payload:
        return
    if MANIFEST not in payload or sha256(payload[MANIFEST]).hexdigest()!=digest:
        raise ValueError("Changed full-text data requires its manifest")
    manifest=json.loads(payload[MANIFEST])
    count=report["article_count"]
    if (manifest.get("v")!=1 or manifest.get("catalog")!=report["catalog_sha256"]
            or manifest.get("count")!=count or len(manifest.get("parts",[]))!=len(SHARDS)
            or any(not isinstance(x,str) or not HASH.fullmatch(x) for x in manifest["parts"])):
        raise ValueError("Full-text manifest differs from the approved public catalog")
    for path,data in payload.items():
        if path==MANIFEST:
            continue
        part=SHARDS.index(path)
        if sha256(data).hexdigest()!=manifest["parts"][part]:
            raise ValueError("Full-text shard differs from manifest")
        values=json.loads(data)
        if not isinstance(values,dict):
            raise ValueError("Invalid posting object")
        for term, postings in values.items():
            # Singular inflection is not necessarily idempotent, so verify
            # the term's character set and bucket instead of stemming twice.
            if (not term or any(unicodedata.category(ch)[0] not in "LN" for ch in term)
                    or bucket(term)!=part or not isinstance(postings,list)
                    or any(type(i) is not int or not 0<=i<count for i in postings)
                    or postings!=sorted(set(postings))):
                raise ValueError("Invalid full-text posting list")


if __name__ == "__main__":
    import sys
    files, changed = write(Path(sys.argv[1]))
    print(f"Full-text index: {len(files)} files, {sum(map(len,files.values())):,} bytes, {len(changed)} changed.")
