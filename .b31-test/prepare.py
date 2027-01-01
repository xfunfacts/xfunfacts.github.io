from pathlib import Path
import sys,re,json
from hashlib import sha256
import web_indexes,progress_page
site=Path('.')
raw=(site/'facts-index.json').read_bytes()
marker=json.loads((site/'xfunfacts-release.json').read_bytes())
assert marker['catalog_sha256']==sha256(raw).hexdigest()
generated=web_indexes.build(raw)
for p,b in generated.items():
    if p!='assets/fast/progress.json':
        assert (site/p).read_bytes()==b, 'Existing index changed: '+p
p=site/'assets/fast/progress.json';p.write_bytes(generated[str(p)])
progress_page.render(site)
paths=['index.html','saved/index.html','quiz/index.html','daily-challenge/index.html','animals/index.html','science-nature/index.html','space/index.html','places/index.html','people-history/index.html','culture-life/index.html','fun-facts-for-kids/index.html','collections/index.html','random-fun-facts/index.html','search/index.html','collections/amazing-animal-fun-facts/index.html']
rx=re.compile(r'(/assets/(?:js/(?:script|pages-data|quiz|daily-challenge)\.js|css/site-updates\.css))(?:\?[^"\'<> ]*)?(?=["\'])')
for p in paths:
    target=site/p
    if target.exists():
        text=target.read_bytes().decode('utf8')
        new=rx.sub(r'\1?v=b31-progress',text)
        target.write_bytes(new.encode('utf8'))
print('Catalog and generated route verified',marker['article_count'],len(json.loads((site/'assets/fast/progress.json').read_bytes())['collections']))
