import json,time,threading,datetime,tempfile
from functools import partial
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from pathlib import Path
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait,Select
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.chrome.options import Options
from selenium.common.exceptions import ElementClickInterceptedException,StaleElementReferenceException
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,format,*args): pass
server=ThreadingHTTPServer(('127.0.0.1',0),Quiet)
threading.Thread(target=server.serve_forever,daemon=True).start()
url='http://127.0.0.1:'+str(server.server_port)
opt=Options()
opt.add_argument('--headless=new');opt.add_argument('--no-sandbox');opt.add_argument('--disable-dev-shm-usage')
opt.add_argument('--window-size=1400,900');opt.page_load_strategy='eager'
opt.set_capability('goog:loggingPrefs',{'browser':'ALL','performance':'ALL'})
driver=webdriver.Chrome(options=opt)
driver.execute_cdp_cmd('Network.enable',{})
driver.execute_cdp_cmd('Network.setBlockedURLs',{'urls':['*r2.dev*','*google-analytics.com*','*googletagmanager.com*','*facebook.com*','*doubleclick.net*','*fonts.googleapis.com*','*fonts.gstatic.com*']})
wait=WebDriverWait(driver,25)
def go(p):
    driver.get(url+p)
def shown(css):
    return wait.until(EC.visibility_of_element_located((By.CSS_SELECTOR,css)))
def target(locator):
    e=wait.until(EC.element_to_be_clickable(locator))
    driver.execute_script("arguments[0].scrollIntoView({block:'center',behavior:'instant'})",e)
    time.sleep(.3)
    return e
def click(css):
    for attempt in range(4):
        try:
            target((By.CSS_SELECTOR,css)).click();return
        except (ElementClickInterceptedException,StaleElementReferenceException):
            if attempt==3:raise
            time.sleep(.4)
def textbtn(text):
    return target((By.XPATH,'//button[normalize-space(.)='+json.dumps(text)+']'))
def state():
    return driver.execute_script("return JSON.parse(localStorage.getItem('xff.learning.v1')||'{}')")
def viewport(width):
    driver.set_window_size(width,900)
    driver.execute_cdp_cmd('Emulation.setDeviceMetricsOverride',{'width':width,'height':900,'deviceScaleFactor':1,'mobile':False})
def overflow(route,width):
    return driver.execute_script('return [document.documentElement.scrollWidth,innerWidth]')
try:
    cat=json.loads(Path('facts-index.json').read_bytes())
    facts={f['id']:f for f in cat['facts']}
    p=json.loads(Path('assets/fast/progress.json').read_bytes())
    c=next(x for x in p['collections'] if len(x[2])>=2)
    a,b=map(facts.get,c[2][:2])
    go('/'+a['slug']+'/')
    wait.until(lambda _:len(state().get('reads',{}))==1)
    assert driver.execute_script("return !performance.getEntriesByType('resource').some(x=>x.name.includes('/assets/fast/progress.json')||x.name.includes('/assets/js/learning-progress.js'))")
    go('/'+a['slug']+'/')
    wait.until(lambda _:len(state().get('reads',{}))==1)
    go('/'+b['slug']+'/')
    wait.until(lambda _:len(state().get('reads',{}))==2)
    go('/my-progress/')
    shown('.ff-learning-section')
    wait.until(lambda _:len(driver.find_elements(By.CSS_SELECTOR,'.ff-learning-meter progress'))>10)
    assert 'Unique facts explored' in driver.find_element(By.ID,'ff-learning-dashboard').text
    assert len(state()['reads'])==2
    assert driver.find_element(By.CSS_SELECTOR,'meta[name=robots]').get_attribute('content')=='noindex,follow'
    assert driver.execute_script("return !!document.querySelector('nav.ff-nav a[href=\"/my-progress/\"]')")
    for width in [320,360,390,768,1366,1600,1920]:
        viewport(width)
        for theme in ['light','dark']:
            driver.execute_script("document.documentElement.setAttribute('data-ff-theme',arguments[0])",theme)
            time.sleep(.1)
            sw,vw=overflow('progress',width);assert vw==width and sw<=vw+2,(width,theme,sw,vw)
    viewport(390)
    click('.ff-icon-btn--menu')
    shown('.ff-menu__nav a[href="/my-progress/"]')
    print('Dashboard viewport matrix and mobile menu PASS',flush=True)
    for route,selector in [('/', '[data-ff-learning-mini=home]'),('/animals/','[data-ff-learning-mini=topic]'),('/fun-facts-for-kids/','[data-ff-learning-mini=topic]'),('/collections/'+c[0]+'/','[data-ff-learning-mini=collection]')]:
        for width in [390,1366]:
            viewport(width);go(route)
            n=shown(selector)
            driver.execute_script("arguments[0].scrollIntoView({block:'center'})",n)
            wait.until(lambda _: 'facts explored' in n.text)
            sw,vw=overflow(route,width);assert sw<=vw+2,(route,width,sw,vw)
    print('Home, topic, Kids, collection progress PASS',flush=True)
    viewport(1366);go('/quiz/?topic=animals')
    wait.until(lambda _:driver.find_element(By.ID,'quiz-topic').get_attribute('value')=='animals')
    Select(driver.find_element(By.ID,'quiz-count')).select_by_visible_text('5')
    click('#quiz-start')
    for i in range(5):
        click('[data-answer]');click('#quiz-next')
    shown('.quiz-result')
    wait.until(lambda _:state().get('quiz',{}).get('games')==1)
    assert state()['quiz']['answered']==5
    print('Regular Quiz activity PASS',flush=True)
    schedule=json.loads(Path('quiz/daily-schedule.json').read_bytes())
    today=datetime.datetime.now(datetime.timezone.utc).date().isoformat()
    date=max(x for x in schedule['days'] if x<=today)
    go('/daily-challenge/?date='+date)
    textbtn('Start challenge').click()
    for i in range(10):
        click('.daily-choices button');textbtn('See result' if i==9 else 'Next question').click()
    shown('.daily-result-card');wait.until(lambda _:date in state().get('daily',{}))
    before=state()['daily'];textbtn('History').click();driver.back();shown('.daily-result-card')
    assert state()['daily']==before
    print('Daily Challenge first result and history back PASS',flush=True)
    go('/my-progress/');shown('.ff-learning-section')
    # Export through the actual dashboard control, then restore the downloaded JSON.
    tmp=tempfile.TemporaryDirectory()
    driver.execute_cdp_cmd('Page.setDownloadBehavior',{'behavior':'allow','downloadPath':tmp.name})
    textbtn('Export progress').click()
    backup=wait.until(lambda _:next(iter(Path(tmp.name).glob('xfunfacts-learning-*.json')),None))
    assert json.loads(backup.read_text())['progress']['quiz']['games']==1
    textbtn('Reset learning progress').click();driver.switch_to.alert.dismiss()
    assert len(state()['reads'])==2
    textbtn('Reset learning progress').click();driver.switch_to.alert.accept()
    wait.until(lambda _:len(state().get('reads',{}))==0)
    assert state()['quiz']['games']==0
    assert driver.execute_script("return JSON.parse(localStorage.getItem('xff.quiz.v1')).games") == 1
    file=driver.find_element(By.CSS_SELECTOR,'input[type=file]')
    driver.execute_script('arguments[0].hidden=false',file)
    file.send_keys(str(backup))
    wait.until(EC.alert_is_present()).accept()
    wait.until(lambda _:len(state().get('reads',{}))==2 and state()['quiz']['games']==1)
    assert state()['daily']==before
    tmp.cleanup()
    print('Export, import, reset safety and cancellation PASS',flush=True)
finally:
    driver.quit();server.shutdown()
