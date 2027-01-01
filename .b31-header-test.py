import threading,time
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.chrome.options import Options
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,format,*args): pass
server=ThreadingHTTPServer(('127.0.0.1',0),Quiet)
threading.Thread(target=server.serve_forever,daemon=True).start()
opt=Options()
opt.add_argument('--headless=new');opt.add_argument('--no-sandbox');opt.add_argument('--disable-dev-shm-usage')
opt.add_argument('--window-size=1400,900');opt.page_load_strategy='eager'
d=webdriver.Chrome(options=opt)
d.execute_cdp_cmd('Network.enable',{})
d.execute_cdp_cmd('Network.setBlockedURLs',{'urls':['*r2.dev*','*google-analytics.com*','*googletagmanager.com*','*facebook.com*','*doubleclick.net*','*fonts.googleapis.com*','*fonts.gstatic.com*']})
w=WebDriverWait(d,20)
base='http://127.0.0.1:'+str(server.server_port)
expected={'/','/random-fun-facts/','/fun-facts-for-kids/','/collections/','/quiz/','/daily-challenge/','/saved/','/my-progress/'}
def viewport(width):
    d.set_window_size(width,900)
    d.execute_cdp_cmd('Emulation.setDeviceMetricsOverride',{'width':width,'height':900,'deviceScaleFactor':1,'mobile':False})
    time.sleep(.12)
def boxes(selector):
    return d.execute_script("return [...document.querySelectorAll(arguments[0])].map(a=>{let r=a.getBoundingClientRect();return {path:a.getAttribute('href'),left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height,display:getComputedStyle(a).display}})",selector)
def desktop(width):
    viewport(width)
    assert d.execute_script('return innerWidth')==width
    boxes_=boxes('.ff-header .ff-nav a')
    assert {x['path'] for x in boxes_}>=expected,boxes_
    assert all(x['width']>0 and x['height']>0 and x['left']>=-1 and x['right']<=width+1 for x in boxes_), (width,boxes_)
    assert d.execute_script("return getComputedStyle(document.querySelector('.ff-header .ff-icon-btn--menu')).display")=='none'
    assert d.execute_script("return document.querySelector('.ff-header .ff-search').getBoundingClientRect().width")>100
    assert d.execute_script("return document.documentElement.scrollWidth<=innerWidth+2"),width
    assert d.execute_script("let r=document.querySelector('.ff-header').getBoundingClientRect();return r.height")<=140,width
def mobile(width):
    viewport(width)
    assert d.execute_script("return getComputedStyle(document.querySelector('.ff-header .ff-nav')).display")=='none'
    btn=d.find_element(By.CSS_SELECTOR,'.ff-icon-btn--menu')
    assert btn.is_displayed()
    btn.click()
    w.until(lambda _:d.find_element(By.CSS_SELECTOR,'.ff-menu__nav a[href="/my-progress/"]').is_displayed())
    assert {x['path'] for x in boxes('.ff-menu__nav a')}>=expected
    assert d.execute_script('return document.documentElement.scrollWidth<=innerWidth+2'),width
    btn.click()
try:
    for route in ['/','/my-progress/','/quiz/','/animals/']:
        d.get(base+route)
        w.until(lambda _:len(d.find_elements(By.CSS_SELECTOR,'.ff-nav a[href="/my-progress/"]'))==1)
        w.until(lambda _:len(d.find_elements(By.CSS_SELECTOR,'.ff-nav a[href="/daily-challenge/"]'))==1)
        for width in [1024,1152,1280,1366,1440,1600,1820,1920]:
            desktop(width)
        for width in [320,390,768,1023]:
            mobile(width)
        print('PASS full desktop nav, search and mobile hamburger:',route,flush=True)
    print('Desktop navigation regression acceptance PASS',flush=True)
finally:
    d.quit();server.shutdown()
