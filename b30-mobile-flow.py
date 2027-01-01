import functools,http.server,threading
from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*args):pass
server=http.server.ThreadingHTTPServer(("127.0.0.1",0),functools.partial(Quiet,directory="."))
threading.Thread(target=server.serve_forever,daemon=True).start()
origin=f"http://127.0.0.1:{server.server_port}"
opts=Options()
for flag in ("--headless=new","--no-sandbox","--disable-dev-shm-usage","--blink-settings=imagesEnabled=false"):opts.add_argument(flag)
d=webdriver.Chrome(options=opts)
d.execute_cdp_cmd("Network.enable",{})
d.execute_cdp_cmd("Network.setBlockedURLs",{"urls":["https://*","http://*.github.io/*"]})
w=WebDriverWait(d,20)
def get(css):return w.until(lambda d:d.find_element(By.CSS_SELECTOR,css))
def btn(label):return w.until(lambda d:d.find_element(By.XPATH,"//button[normalize-space()="+repr(label)+"]"))
def click(e):
    w.until(lambda d:e.is_displayed() and e.is_enabled())
    d.execute_script("arguments[0].scrollIntoView({block:'center',behavior:'instant'})",e)
    e.click()
def layout():
    assert d.execute_script("return document.documentElement.scrollWidth<=innerWidth+1"),d.current_url
try:
    for width in (320,390):
        d.execute_cdp_cmd("Emulation.setDeviceMetricsOverride",{"width":width,"height":844,"deviceScaleFactor":1,"mobile":False})
        d.get(origin+"/quiz/")
        d.execute_script("localStorage.clear();sessionStorage.clear()")
        d.refresh()
        click(get("#quiz-start"))
        for i in range(5):
            click(get(".quiz-option"))
            layout()
            click(get("#quiz-next"))
        get(".quiz-result")
        layout()
        assert "Share" in get(".quiz-result").text or d.find_elements(By.CSS_SELECTOR,".quiz-result-actions")
        d.get(origin+"/daily-challenge/")
        click(w.until(lambda d:next((e for e in d.find_elements(By.CSS_SELECTOR,"#daily-panel button") if e.text in ("Start challenge","Practice again")),False)))
        for i in range(10):
            click(get(".daily-choices button"))
            layout()
            click(btn("See result" if i==9 else "Next question"))
        card=get(".daily-result-card")
        result=card.text
        assert all(x in result for x in ("Share Score","Challenge Friends","History")) or all(btn(x).is_displayed() for x in ("Share Score","Challenge Friends","History"))
        layout()
        click(btn("History")); get(".daily-history");layout()
        d.back()
        assert get(".daily-result-card").text==result
        layout()
        click(btn("History")); get(".daily-history")
        click(btn("Back to result"));assert get(".daily-result-card").text==result
        d.get(origin+"/daily-challenge/")
        click(btn("History")); get(".daily-history")
        d.back(); assert not d.find_elements(By.CSS_SELECTOR,".daily-result-card")
        assert btn("Practice again").is_displayed()
        print("Mobile quiz/daily completion, sharing controls, both history returns PASS",width,flush=True)
finally:
    d.quit()
    server.shutdown()
