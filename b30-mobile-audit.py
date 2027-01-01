import functools, http.server, threading, json, time
from pathlib import Path
from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
from urllib.parse import urlsplit
routes=["/","/random-fun-facts/","/animals/","/fun-facts-for-kids/","/collections/","/collections/amazing-animal-fun-facts/","/flies-can-change-direction-in-under-30-milliseconds-xfunfacts-mmqm/","/quiz/","/daily-challenge/","/search/?q=moon","/saved/"]
widths=[320,360,390,430,768,1366]
css=Path("assets/css/site-updates.css")
final=css.read_bytes()
baseline=Path("b30-before.css").read_bytes()
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*args): pass
server=http.server.ThreadingHTTPServer(("127.0.0.1",0),functools.partial(Quiet,directory="."))
threading.Thread(target=server.serve_forever,daemon=True).start()
origin=f"http://127.0.0.1:{server.server_port}"
opts=Options()
for flag in ("--headless=new","--no-sandbox","--disable-dev-shm-usage","--blink-settings=imagesEnabled=false"):
    opts.add_argument(flag)
opts.page_load_strategy="eager"
opts.set_capability("goog:loggingPrefs",{"browser":"ALL"})
d=webdriver.Chrome(options=opts)
d.execute_cdp_cmd("Network.enable",{})
d.execute_cdp_cmd("Network.setBlockedURLs",{"urls":["https://*","http://*.github.io/*"]})
d.execute_cdp_cmd("Network.setCacheDisabled",{"cacheDisabled":True})
def sized(width):
    d.execute_cdp_cmd("Emulation.setDeviceMetricsOverride",{"width":width,"height":844,"deviceScaleFactor":1,"mobile":False})
def measure():
    return d.execute_script("""let rect=e=>e.getBoundingClientRect(), shown=e=>!!e.getClientRects().length&&rect(e).width>0&&rect(e).height>0;
      let controls=[...document.querySelectorAll('.ff-header .ff-icon-btn')].filter(shown);
      let buttons=[...document.querySelectorAll('#content .ff-buttons .ff-btn,#content .ff-collection-actions .ff-btn,#content .quiz-actions .ff-btn,#content .daily-actions .ff-btn')].filter(shown);
      return {width:innerWidth,doc:document.documentElement.scrollWidth,header:rect(document.querySelector('.ff-header')).height, headerButtons:controls.map(e=>[Math.round(rect(e).width),Math.round(rect(e).height),Math.round(rect(e).left),Math.round(rect(e).right)]), small:buttons.filter(e=>rect(e).height<43.5).length, main:document.querySelector('#content')?.innerText?.slice(0,50)}""")
def ready(route):
    WebDriverWait(d,15).until(lambda x: x.find_elements(By.CSS_SELECTOR,"#content") and x.execute_script("return document.readyState")=="complete")
    if route.startswith("/search/"):
        WebDriverWait(d,20).until(lambda x:x.find_element(By.CSS_SELECTOR,"[data-ff-search-results]").get_attribute("aria-busy")=="false")
    if route=="/daily-challenge/":
        WebDriverWait(d,20).until(lambda x:x.find_elements(By.CSS_SELECTOR,"#daily-panel button"))
    if route=="/quiz/":
        WebDriverWait(d,20).until(lambda x:x.find_elements(By.CSS_SELECTOR,"#quiz-panel button:not([disabled])"))
def collect(version):
    css.write_bytes(baseline if version=="before" else final)
    summary=[]
    for route in routes:
        for width in widths:
            sized(width)
            d.get(origin+route);ready(route)
            for theme in ["light","dark"]:
                d.execute_script("document.documentElement.dataset.ffTheme=arguments[0]",theme)
                m=measure();m.update(route=route,theme=theme);summary.append(m)
                assert m["width"]==width and m["main"], (version,route,width,theme,m)
                if version=="after":
                    assert m["doc"]<=width+1,(route,width,theme,m,d.execute_script("return [...document.querySelectorAll('body *')].map(e=>[e.tagName,e.className&&String(e.className).slice(0,120),e.getBoundingClientRect().right]).filter(x=>x[2]>innerWidth+2).slice(0,20)"))
                    assert all(x[2]>=-1 and x[3]<=width+1 for x in m["headerButtons"]),(route,width,theme,m)
                    if width<760:
                        assert all(x[1]>=44 for x in m["headerButtons"]),(route,width,theme,m)
                        assert m["small"]==0,(route,width,theme,m)
            if version=="after" and width==320:
                if route=="/":
                    theme=d.find_element(By.CSS_SELECTOR,".ff-theme-trigger");theme.click()
                    panel=d.find_element(By.CSS_SELECTOR,".ff-theme-panel")
                    assert d.execute_script("const r=arguments[0].getBoundingClientRect();return r.left>=0&&r.right<=innerWidth",panel)
                    theme.click()
                    menu=d.find_element(By.CSS_SELECTOR,"[data-ff-toggle=menu]");menu.click()
                    assert d.find_element(By.ID,"ffMenu").is_displayed()
                    assert d.execute_script("return document.documentElement.scrollWidth<=innerWidth+1")
                    menu.click()
                    search=d.find_element(By.CSS_SELECTOR,"[data-ff-toggle=search]");search.click()
                    assert d.find_element(By.ID,"globalSearch").is_displayed()
                    search.click()
    print(version+" "+json.dumps({"measurements":len(summary),"overflow":sum(x["doc"]>x["width"]+1 for x in summary),"small_action_buttons":sum(x["small"] for x in summary),"header_lt44":sum(sum(a[1]<44 for a in x["headerButtons"]) for x in summary if x["width"]<760)}),flush=True)
    return summary
try:
    before=collect("before")
    after=collect("after")
    for a,b in zip(before,after):
        if a["width"]>=760:
            assert a["doc"]==b["doc"] and a["header"]==b["header"],(a,b)
    Path("b30-audit.json").write_text(json.dumps({"before":before,"after":after}))
    print("B30 responsive audit PASS",flush=True)
finally:
    css.write_bytes(final)
    d.quit()
    server.shutdown()
