import importlib.util,json,collections,concurrent.futures,threading
from pathlib import Path
from urllib.parse import urldefrag
spec=importlib.util.spec_from_file_location("audit", ".github/scripts/b13-readonly-link-audit.py")
audit=importlib.util.module_from_spec(spec);spec.loader.exec_module(audit)
audit.locks=collections.defaultdict(lambda:threading.Semaphore(1))
original=json.loads(Path("previous/results.json").read_text())
replacements=json.loads(Path("new-source-targets.json").read_text())
targets={r["url"]:r for r in original if r["status"]=="REVIEW" and r["detail"] not in ("possible soft-404 title","redirect-to-root")}
new_targets=collections.defaultdict(list)
for r in replacements:new_targets[urldefrag(r["url"])[0]].append(r)
all_urls=list(dict.fromkeys(list(targets)+list(new_targets)))
counts=collections.Counter();results=[]
with concurrent.futures.ThreadPoolExecutor(max_workers=32) as ex:
 for r in ex.map(audit.check,all_urls):
  u=r["url"];r["kind"]="NEW" if u in new_targets else "RETRY";r["references"]=new_targets.get(u,targets.get(u,{}).get("references",[]));results.append(r)
  counts[(r["kind"],r["status"])]+=1
  if r["kind"]=="NEW" or r["status"]=="BROKEN_CANDIDATE" or r["detail"] in ("possible soft-404 title","redirect-to-root"): print("TARGET "+json.dumps(r,ensure_ascii=False),flush=True)
Path("retry-results.json").write_text(json.dumps(results,ensure_ascii=False))
for r in original:
 if r["status"]=="BLOCKED": print("PENDING "+json.dumps({"url":r["url"],"http_status":r["http_status"],"detail":r["detail"],"references":[{"post_id":ref["post_id"],"url":ref["url"]} for ref in r["references"]]},ensure_ascii=False))
for r in results:
 if r["kind"]=="RETRY" and r["status"]!="OK":print("PENDING "+json.dumps({"url":r["url"],"http_status":r["http_status"],"detail":r["detail"],"status":r["status"],"references":[{"post_id":ref["post_id"],"url":ref["url"]} for ref in r["references"]]},ensure_ascii=False))
print("RETRY_SUMMARY "+json.dumps({k[0]+"_"+k[1]:v for k,v in counts.items()}),flush=True)
