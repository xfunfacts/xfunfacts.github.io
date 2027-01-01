"""Generate disposable web indexes from the exact public catalog being published."""
from hashlib import sha256
import json
import re


PARTS = tuple(f"assets/fast/p/{i:02x}.json" for i in range(128))
PATHS = frozenset(PARTS) | {
    "assets/fast/ids.json", "assets/fast/next.json", "assets/fast/search.json",
    "assets/fast/smart-search.json", "assets/fast/progress.json"
}
SLUG = re.compile(r"[a-z0-9][a-z0-9_-]*")


def _encode(data):
    # Keep object insertion order: the reader interprets each bit in topics order.
    return json.dumps(data, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode("utf-8")


def build(raw: bytes) -> dict[str, bytes]:
    """Build all 128 buckets, including any emptied by removals, and three indexes."""
    data = json.loads(raw)
    if not isinstance(data, dict) or not isinstance(data.get("facts"), list):
        raise ValueError("Invalid web catalog.")
    topics = data.get("topics")
    if (not isinstance(topics, dict) or not 1 <= len(topics) <= 31
            or any(not SLUG.fullmatch(key) or not isinstance(label, str) for key, label in topics.items())):
        raise ValueError("Invalid web catalog topics.")
    bits = {key: 1 << i for i, key in enumerate(topics)}
    buckets = [[] for _ in PARTS]
    ids, navigation, search, smart = [], [], [], []
    seen_ids, seen_slugs = set(), set()
    for fact in data["facts"]:
        if not isinstance(fact, dict):
            raise ValueError("Invalid web catalog record.")
        ident, slug, title = fact.get("id"), fact.get("slug"), fact.get("title")
        if (type(ident) is not int or not 0 < ident < 2**53 or ident in seen_ids
                or not isinstance(slug, str) or not SLUG.fullmatch(slug) or slug in seen_slugs
                or not isinstance(title, str) or not title.strip()):
            raise ValueError("Invalid or duplicate web catalog identity or title.")
        seen_ids.add(ident)
        seen_slugs.add(slug)
        tags = fact.get("topics")
        if not isinstance(tags, list) or not tags:
            raise ValueError("Missing article topics.")
        mask = 0
        for tag in tags:
            if not isinstance(tag, str) or tag not in bits:
                raise ValueError("Unknown article topic.")
            mask |= bits[tag]
        ids.append([ident, mask])
        navigation.append([ident, slug, mask])
        search.append([ident, slug, title])
        smart.append([ident, slug, title, fact.get("summary", ""), fact.get("alt", ""), mask])
        buckets[ident % len(PARTS)].append(fact)

    files = {path: _encode(bucket) for path, bucket in zip(PARTS, buckets, strict=True)}
    hashes = [sha256(files[path]).hexdigest()[:16] for path in PARTS]
    header = {"v": 1, "catalog": sha256(raw).hexdigest(), "topics": topics}
    files["assets/fast/ids.json"] = _encode({**header, "rows": ids, "parts": hashes})
    files["assets/fast/next.json"] = _encode({**header, "rows": navigation})
    files["assets/fast/search.json"] = _encode({**header, "rows": search})
    # Separate from autocomplete: the larger, descriptive index is fetched
    # only by the Search page. No additional copy of images or article HTML.
    masks = dict(ids)
    collections = []
    progress_collections = []
    kids = bits.get("fun-facts-for-kids", 0)
    for row in data.get("collections", []):
        if row.get("status", "published") != "published":
            continue
        members = [i for i in row["members"] if i in masks]
        if not members:
            continue
        slug = row["slug"]
        if not SLUG.fullmatch(slug):
            raise ValueError("Invalid search collection slug.")
        mask = 0
        for topic in row["categories"]:
            mask |= bits.get(topic, 0)
        mask &= ~kids
        if kids and all(masks[i] & kids for i in members):
            mask |= kids
        cover = row.get("cover_id")
        title = re.sub(r"^\d+(?=\s)", str(len(members)), row["title"], count=1)
        progress_collections.append([slug, title, list(dict.fromkeys(members))])
        collections.append([slug, title, row["description"], row["introduction"], mask,
                            cover if cover in members else members[0], len(members)])
    files["assets/fast/smart-search.json"] = _encode({**header, "rows": smart, "collections": collections})
    files['assets/fast/progress.json'] = _encode({'v': 1, 'catalog': header['catalog'], 'collections': progress_collections})
    return files


def add_to_patch(entries: dict[str, bytes], catalog_sha256: str) -> None:
    """Only the verified catalog may supply this namespace, never an artifact path."""
    if any(path.startswith("assets/fast/") for path in entries):
        raise ValueError("The release contains reserved web index paths.")
    if "facts-index.json" not in entries:
        return
    raw = entries["facts-index.json"]
    if sha256(raw).hexdigest() != catalog_sha256:
        raise ValueError("The web catalog checksum differs from the approved release.")
    files = build(raw)
    if files.keys() != PATHS:
        raise ValueError("Unexpected set of generated web indexes.")
    entries.update(files)
