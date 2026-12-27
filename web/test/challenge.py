# The public vault, against the real testnet: every attempt must be refused by the real contract, for the right reason.
import http.server, json, os, re, sys, threading, functools, urllib.request
from playwright.sync_api import sync_playwright
DIST=os.environ.get("DIST","dist"); OUT=os.environ.get("SHOTS","/tmp/quold-shots/"); os.makedirs(OUT,exist_ok=True)
class H(http.server.SimpleHTTPRequestHandler):
  def log_message(s,*a): pass
s=http.server.ThreadingHTTPServer(("127.0.0.1",0),functools.partial(H,directory=DIST)); threading.Thread(target=s.serve_forever,daemon=True).start(); URL=f"http://127.0.0.1:{s.server_port}"
def rpc(route): # through this process, so it also works behind a proxy the browser does not know
  if route.request.method=="OPTIONS": return route.fulfill(status=204,headers={"access-control-allow-origin":"*","access-control-allow-headers":"*"})
  r=urllib.request.Request("https://rpc.testnet.qms.finance",data=route.request.post_data_buffer,headers={"content-type":"application/json","user-agent":"quold-test"})
  try: body=urllib.request.urlopen(r,timeout=30).read()
  except urllib.error.HTTPError as e: body=e.read()
  route.fulfill(status=200,body=body,headers={"content-type":"application/json","access-control-allow-origin":"*"})
fails=[]; ok=lambda n,c:(print(("GECTI " if c else "KALDI ")+n,flush=True), None if c else fails.append(n))
with sync_playwright() as p:
  b=p.chromium.launch()
  for name,w,h,mob in(("tel",375,701,True),("bil",1440,860,False)):
    c=b.new_context(viewport={"width":w,"height":h},is_mobile=mob,has_touch=mob,locale="tr-TR",permissions=["clipboard-read","clipboard-write"]); g=c.new_page(); errs=[]
    g.on("pageerror",lambda e:errs.append(str(e))); g.route("**/rpc.testnet.qms.finance/**",rpc); g.goto(URL+"/challenge.html")
    g.wait_for_function("/\\d/.test(document.getElementById('money').textContent)",timeout=20000); g.wait_for_timeout(500); g.screenshot(path=OUT+f"soygun-{name}-0.png")
    if name=="tel": ok("bakiye agdan okundu: "+g.inner_text("#money").replace("\n"," "),"QMS" in g.inner_text("#money"))
    for k,why in(("spend","NeedsPhone"),("forge","BadPhoneSignature"),("swap","BadPhoneSignature")):
      g.click(f"[data-k={k}]"); g.wait_for_function(f"/blok \\d+/.test(document.querySelector('[data-k={k}]').parentNode.innerText)",timeout=30000); t=g.locator(f"li:has([data-k={k}])").inner_text(); ok(f"{name} {k}: "+re.sub(r"\s+"," ",t)[-60:],why in t or "IsFrozen" in t)
    g.wait_for_timeout(350); g.screenshot(path=OUT+f"soygun-{name}-1.png"); g.screenshot(path=OUT+f"soygun-{name}-tam.png",full_page=True)
    g.click("#copy"); ok(name+" anahtar kopyalandi",re.fullmatch(r"0x[0-9a-f]{64}",g.evaluate("navigator.clipboard.readText()")) is not None)
    ok(name+" tasma yok, hata yok",g.evaluate("document.documentElement.scrollWidth-innerWidth")<=0 and not errs); print(errs[:3]) if errs else None
    g.click("#lang [data-l=en]"); ok(name+" Ingilizce","Take the money" in g.inner_text("h1") and "Refused" in g.inner_text("#tries")); c.close()
  b.close()
print("SONUC",len(fails),"kalan"); sys.exit(bool(fails))
