import json, functools, http.server, threading, time
from pathlib import Path
from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.common.by import By
from urllib.parse import quote
from hashlib import sha256
from importlib.machinery import SourceFileLoader
f=SourceFileLoader("fulltext","b29-fulltext-build.py").load_module()
catalog=json.loads(Path("facts-index.json").read_bytes())
facts=catalog["facts"]
assert len(facts)==3083
manifest=json.loads(Path(f.MANIFEST).read_bytes())
assert manifest["count"]==len(facts)
assert manifest["catalog"]==sha256(Path("facts-index.json").read_bytes()).hexdigest()
meta=set()
for row in facts+catalog["collections"]:
    meta.update(f.words(json.dumps(row,ensure_ascii=False)))
options=[]
for path in f.SHARDS:
    raw=Path(path).read_bytes()
    assert sha256(raw).hexdigest()==manifest["parts"][f.SHARDS.index(path)]
    for term,ids in json.loads(raw).items():
        if 8<len(term)<22 and term.isalpha() and len(ids)==1 and term not in meta and list(f.words(term))==[term]:
            options.append((term,ids[0]))
assert options, "No independent body-only terms found"
server=http.server.ThreadingHTTPServer(("127.0.0.1",0),functools.partial(http.server.SimpleHTTPRequestHandler,directory="."))
threading.Thread(target=server.serve_forever,daemon=True).start()
origin=f"http://127.0.0.1:{server.server_port}"
opts=Options()
for flag in ("--headless=new","--no-sandbox","--disable-dev-shm-usage","--blink-settings=imagesEnabled=false"):
    opts.add_argument(flag)
opts.set_capability("goog:loggingPrefs",{"browser":"ALL"})
d=webdriver.Chrome(options=opts)
try:
    for term,i in options[::max(1,len(options)//3)][:3]:
        d.get(origin+"/search/?type=facts&q="+quote(term))
        wait=WebDriverWait(d,20)
        wait.until(lambda d:d.find_element(By.CSS_SELECTOR,'[data-ff-search-results]').get_attribute('aria-busy')=='false')
        ids=[e.get_attribute("data-ff-card") for e in d.find_elements(By.CSS_SELECTOR,'[data-ff-search-results] a.ff-card')]
        assert str(facts[i]["id"]) in ids,(term,facts[i]["id"],ids,d.find_element(By.CSS_SELECTOR,'[data-ff-search-status]').text)
        urls=d.execute_script("return performance.getEntriesByType('resource').map(x=>x.name)")
        assert not any('/facts-index.json' in u for u in urls), urls
        assert len([u for u in urls if '/assets/fast/text/' in u])<=3,urls
        print("Body-only PASS",term,facts[i]["id"],flush=True)
    d.get(origin+"/search/?q=animal&type=collections")
    WebDriverWait(d,20).until(lambda d:d.find_element(By.CSS_SELECTOR,'[data-ff-search-results]').get_attribute('aria-busy')=='false')
    assert not any('/assets/fast/text/' in u for u in d.execute_script("return performance.getEntriesByType('resource').map(x=>x.name)"))
    print("Collection-only: no text index transfer",flush=True)
finally:
    d.quit()
    server.shutdown()
