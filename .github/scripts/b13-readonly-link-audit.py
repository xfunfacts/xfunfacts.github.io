#!/usr/bin/env python3
"""Read-only external-source inventory and HTTP audit for generated xFunFacts site."""
import argparse, collections, concurrent.futures, csv, html, ipaddress, json, random, re, socket, threading, time
from html.parser import HTMLParser
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit, urlunsplit, urldefrag
from urllib.request import Request, build_opener, HTTPRedirectHandler

class Links(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.rows=[]; self.active=None
    def handle_starttag(self, tag, attrs):
        a=dict(attrs)
        if tag=='a' and 'href' in a:
            self.active={'url':a['href'],'rel':a.get('rel',''),'name':''}
    def handle_data(self, data):
        if self.active is not None: self.active['name']+=data
    def handle_endtag(self, tag):
        if tag=='a' and self.active is not None:
            self.rows.append(self.active); self.active=None

def title_from(s):
    m=re.search(r'<title\b[^>]*>(.*?)</title>', s, re.I|re.S)
    return re.sub(r'\s+',' ',html.unescape(m.group(1))).strip() if m else ''

def inventory(root):
    pages=[]; links=[]
    for f in sorted(root.glob('*/index.html')):
        t=f.read_text(encoding='utf-8',errors='replace')
        ident=re.search(r'\bdata-ff-id=["\'](\d+)["\']',t)
        if not ident: continue
        id_=ident.group(1); slug=f.parent.name
        title=title_from(t)
        section=re.search(r'<section\b[^>]*class=["\'][^"\']*\bff-article__sources\b[^"\']*["\'][^>]*>(.*?)</section>',t,re.S|re.I)
        p=Links()
        if section: p.feed(section.group(1))
        pages.append({'post_id':id_,'slug':slug,'title':title,'sources_count':len(p.rows)})
        for row in p.rows:
            row.update(post_id=id_,slug=slug,title=title)
            row['name']=' '.join(row['name'].split())
            links.append(row)
    return pages,links

dns_cache={}; dns_lock=threading.Lock()
def allowed(url):
    u=urlsplit(url)
    if u.scheme not in {'http','https'} or not u.hostname or u.username or u.password:
        raise ValueError('non-public HTTP(S) URL')
    if u.port and u.port not in (80,443): raise ValueError('nonstandard port')
    host=u.hostname
    with dns_lock: entry=dns_cache.get(host)
    if entry is None:
        try:
            entry=all(ipaddress.ip_address(x[4][0]).is_global for x in socket.getaddrinfo(host,None,type=socket.SOCK_STREAM))
        except OSError as e:
            raise ValueError('DNS: '+str(e)) from e
        with dns_lock: dns_cache[host]=entry
    if not entry: raise ValueError('destination not public')
    return url

class Redirect(HTTPRedirectHandler):
    max_redirections=5
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        allowed(newurl)
        return super().redirect_request(req, fp, code, msg, headers, newurl)

locks=collections.defaultdict(lambda: threading.Semaphore(2))
def check(url):
    host=urlsplit(url).hostname or ''
    out={'url':url,'http_status':None,'final_url':'','title':'','status':'REVIEW','detail':''}
    try:
        allowed(url)
        with locks[host]:
            req=Request(url, headers={'User-Agent':'xFunFacts source-link audit/1.0 (https://xfunfacts.github.io/about/)','Accept':'text/html,application/pdf,*/*;q=0.8','Range':'bytes=0-32767'})
            opener=build_opener(Redirect())
            try:
                res=opener.open(req,timeout=9)
            except HTTPError as e:
                if e.code!=416: raise
                res=opener.open(Request(url,headers={'User-Agent':'xFunFacts source-link audit/1.0 (https://xfunfacts.github.io/about/)'}),timeout=9)
            with res:
                code=res.status; final=res.geturl(); ctype=res.headers.get('Content-Type','')
                out.update(http_status=code,final_url=final)
                if 'html' in ctype.lower():
                    buf=res.read(32768)
                    out['title']=title_from(buf.decode('utf-8',errors='replace'))[:180]
                t=out['title'].lower()
                if re.search(r'\b(404|410|page not found|content not found|page unavailable|not found|website unavailable)\b',t):
                    out.update(status='REVIEW',detail='possible soft-404 title')
                elif urlsplit(url).path.rstrip('/') and not urlsplit(final).path.rstrip('/') and not urlsplit(final).query:
                    out.update(status='REVIEW',detail='redirect-to-root')
                elif code in (200,206,204):
                    out.update(status='OK',detail='redirected' if final!=url else '')
                else: out.update(detail='unexpected success status')
            time.sleep(.1)
    except HTTPError as e:
        out.update(http_status=e.code,final_url=e.geturl(),detail=str(e.reason)[:160])
        if e.code in (404,410): out['status']='BROKEN_CANDIDATE'
        if e.code in (401,403,429,451): out['status']='BLOCKED'
    except (URLError,ValueError,OSError,TimeoutError) as e:
        out['detail']=str(e)[:160]
    except Exception as e:
        out['detail']=f'{type(e).__name__}: {e}'[:160]
    return out

def main():
    ap=argparse.ArgumentParser();ap.add_argument('--root',type=Path,default=Path('.'));ap.add_argument('--output',type=Path,default=Path('audit-results'));ap.add_argument('--workers',type=int,default=48);a=ap.parse_args()
    a.output.mkdir(parents=True,exist_ok=True)
    pages,links=inventory(a.root)
    refs=collections.defaultdict(list)
    for row in links:
        url=urldefrag(row['url'])[0]
        refs[url].append(row)
    print('INVENTORY '+json.dumps({'posts':len(pages),'posts_with_sources':sum(p['sources_count']>0 for p in pages),'sources':len(links),'unique_http_targets':len(refs),'missing_nofollow':sum('nofollow' not in x['rel'].split() for x in links)}),flush=True)
    if len(pages)<3000 or len(refs)<1000: raise SystemExit('Inventory unexpectedly small, stop before making requests.')
    urls=list(refs);random.Random(48).shuffle(urls)
    counts=collections.Counter(); results=[]
    start=time.monotonic()
    with concurrent.futures.ThreadPoolExecutor(max_workers=a.workers) as executor:
        for n,r in enumerate(executor.map(check,urls),1):
            r['references']=refs[r['url']];results.append(r);counts[r['status']]+=1
            if r['status']=='BROKEN_CANDIDATE' or r['detail'] in ('possible soft-404 title','redirect-to-root'):
                print('CANDIDATE '+json.dumps(r,ensure_ascii=False),flush=True)
            if n%100==0:print('PROGRESS '+json.dumps({'checked':n,'total':len(urls),'counts':dict(counts),'seconds':round(time.monotonic()-start)}),flush=True)
    info={'posts':len(pages),'posts_with_sources':sum(p['sources_count']>0 for p in pages),'source_links':len(links),'unique_targets':len(refs),'counts':dict(counts),'seconds':round(time.monotonic()-start)}
    (a.output/'summary.json').write_text(json.dumps(info,indent=2),encoding='utf-8')
    (a.output/'inventory.json').write_text(json.dumps(pages,ensure_ascii=False),encoding='utf-8')
    (a.output/'results.json').write_text(json.dumps(results,ensure_ascii=False),encoding='utf-8')
    with (a.output/'review.csv').open('w',encoding='utf-8-sig',newline='') as f:
        fields=['post_id','slug','title','name','url','rel','http_status','final_url','status','detail','target_title'];w=csv.DictWriter(f,fieldnames=fields);w.writeheader()
        for r in results:
            if r['status']=='OK':continue
            for ref in r['references']:
                w.writerow({**ref,**{k:r[k] for k in ('http_status','final_url','status','detail')},'target_title':r['title']})
    print('SUMMARY '+json.dumps(info),flush=True)
if __name__=='__main__': main()
