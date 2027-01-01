"""Generate the private, browser-local learning dashboard from the existing site shell."""
from pathlib import Path
from lxml import html, etree
import re

VERSION = "b31-progress"
ROOT = Path(__file__).resolve().parents[1]

def render(site, preview=False):
    site = Path(site)
    doc = html.document_fromstring((site / "saved/index.html").read_bytes(),
                                   parser=html.HTMLParser(encoding="utf-8"))
    head = doc.find("head")
    head.find("title").text = "My Learning Progress | xFunFacts"
    for n in head.xpath('./meta[@name="description" or @name="robots"]|./meta[starts-with(@name,"twitter:")]|./meta[starts-with(@property,"og:")]|./link[@rel="canonical"]|./script[@type="application/ld+json"]'):
        n.getparent().remove(n)
    etree.SubElement(head, "meta", name="description", content="Track your personal xFunFacts learning progress on this browser.")
    etree.SubElement(head, "meta", name="robots", content="noindex,nofollow,noarchive" if preview else "noindex,follow")
    etree.SubElement(head, "link", rel="canonical", href="https://xfunfacts.github.io/my-progress/")
    for a in doc.xpath('//header//a[@aria-current]'):
        a.attrib.pop("aria-current",None)
    for nav in doc.find_class("ff-nav") + doc.find_class("ff-menu__nav"):
        saved = nav.xpath('./a[@href="/saved/"]')
        existing = nav.xpath('./a[@href="/my-progress/"]')
        if existing:
            a = existing[0]
        else:
            a = etree.Element("a", href="/my-progress/")
            a.set("class", "ff-menu__link" if "ff-menu__nav" in nav.classes else "ff-nav__link")
            a.text = "My Progress"
            if saved:
                saved[0].addnext(a)
            else:
                nav.append(a)
        a.set("aria-current","page")
    for n in doc.xpath('//script[@src]|//link[@href]'):
        attr = "src" if n.tag == "script" else "href"
        url = n.get(attr, "")
        if re.match(r"^/assets/(?:js/(?:script|pages-data)\.js|css/site-updates\.css)(?:\?.*)?$", url):
            n.set(attr, url.split("?")[0]+"?v="+VERSION)
    main = doc.xpath('//main')[0]
    for n in list(main):
        main.remove(n)
    main.append(html.fragment_fromstring('<div class="ff-container ff-learning-progress"><header><h1>My Learning Progress</h1><p>Explore more, learn every day and follow your progress across xFunFacts. No account needed.</p></header><div id="ff-learning-dashboard"><p>Loading learning progress…</p><noscript><p>Enable JavaScript to view your learning progress.</p></noscript></div></div>'))
    etree.SubElement(doc.find("body"), "script", src="/assets/js/learning-progress.js?v="+VERSION, defer="defer")
    dest = site / "my-progress/index.html"
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(html.tostring(doc, encoding="utf-8", doctype="<!doctype html>"))
    return dest
