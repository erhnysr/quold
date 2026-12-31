# The whole path with two separate browsers, a real chain, the real verifier and the real relay.
import os, re, subprocess, sys, time
from playwright.sync_api import sync_playwright
OUT=os.environ.get("SHOTS","/tmp/quold-shots/"); URL="http://127.0.0.1:4173"; ME="0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266"; FRIEND="0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC"; OTHER="0x90F79bf6EB2c4f870365E785982E1f101E93b906"
srv=subprocess.Popen(["node","server/serve.mjs"],env={**os.environ}); time.sleep(1)
WALLET="""window.ethereum={request:async({method,params=[]})=>{if(method==='eth_requestAccounts'||method==='eth_accounts')return['%s'];
 const r=await(await fetch('http://127.0.0.1:8599',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})})).json();if(r.error)throw Object.assign(new Error(r.error.message),{code:r.error.code});return r.result},on(){}}"""%ME
def until(g,js):
  for _ in range(120):
    if g.evaluate(js): return
    time.sleep(.25)
  g.screenshot(path=OUT+"e_fail.png"); raise SystemExit("ZAMAN ASIMI "+js)
def bal(a): return int(subprocess.check_output(["cast","balance",a,"--rpc-url","http://127.0.0.1:8599"]).split()[0])/1e18
ok=lambda n,c:(print(("GECTI " if c else "KALDI ")+n,flush=True), None if c else fails.append(n)); fails=[]
try:
 with sync_playwright() as p:
  b=p.chromium.launch(); errs=[]
  pc=b.new_context(viewport={"width":1200,"height":760},locale="tr-TR"); pc.add_init_script(WALLET); c=pc.new_page()
  ph=b.new_context(viewport={"width":390,"height":780},locale="tr-TR",is_mobile=True,has_touch=True); m=ph.new_page()
  for g,n in((c,"pc"),(m,"tel")): g.on("pageerror",lambda e,n=n:errs.append((n,str(e)))); g.on("console",lambda x,n=n:errs.append((n,x.text)) if x.type=="error" and "fonts" not in x.text and "ERR_" not in x.text else None)
  shot=lambda g,n:g.screenshot(path=OUT+f"e_{n}.png")
  c.goto(URL+"/app"); shot(c,"1"); c.click("[data-a=connect]"); c.wait_for_selector(".qr"); shot(c,"2")
  pair=c.evaluate("JSON.parse(localStorage['pv:pair'])")
  m.goto(f"{URL}/phone.html#pair={pair['c']}.{pair['k']}"); shot(m,"3"); ok("esleme anahtari adres cubugundan silindi","pair" not in m.url)
  m.click("[data-a=make]"); w=[re.sub(r"^\d+","",x) for x in m.locator(".words li").all_inner_texts()]; w=[x.strip() for x in w]; shot(m,"4"); ok("24 kelime",len(w)==24)
  m.click("[data-a=written]"); m.fill("[name=w4]","yanlis"); m.fill("[name=w13]",w[12]); m.fill("[name=w21]",w[20]); m.click("form button"); ok("yanlis kelime gecmiyor","kontrol" in m.inner_text("h1").lower())
  m.fill("[name=w4]",w[3]); m.click("form button"); m.fill("[name=p]","dogru parola 1"); m.fill("[name=q]","dogru parola 1"); shot(m,"5"); m.click("form button"); m.wait_for_selector("[data-screen=home]"); 
  raw=m.evaluate("JSON.stringify(localStorage)"); ok("kelimeler telefonda acik durmuyor",not any(f" {w[i]} {w[i+1]} " in raw for i in range(23)) and "box" in raw)
  c.wait_for_selector("[data-f=open]"); c.fill("[name=limit]","10"); c.fill("[name=first]","240"); shot(c,"6"); c.click("form button")
  m.wait_for_selector("[data-screen=ask]"); shot(m,"7"); m.fill("[name=p]","dogru parola 1"); m.click("form button"); m.wait_for_selector("[data-screen=done]")
  c.wait_for_selector(".big",timeout=30000); ok("kasa acildi, 240 QMS","240" in c.inner_text(".big")); shot(c,"8"); m.click("[data-a=home]")
  def send(a): c.fill("[name=to]",FRIEND); c.fill("[name=amount]",a); c.click("form button")
  f0=bal(FRIEND); send("4"); until(c,"document.querySelector('.big')?.innerText.includes('236')"); ok("4 QMS telefonsuz gitti",abs(bal(FRIEND)-f0-4)<1e-9)
  send("50"); m.wait_for_selector("[data-screen=ask]"); shot(m,"9"); shot(c,"10"); time.sleep(.8); t=m.inner_text(".view header")+m.inner_text(".glass").replace("\n"," "); ok("telefon tutari ve aliciyi gosteriyor","50 QMS" in t and FRIEND in t.replace("\n",""))
  time.sleep(2.5); ok("onaysiz para cikmadi",abs(bal(FRIEND)-f0-4)<1e-9)
  m.fill("[name=p]","yanlis parola"); m.click("form button"); until(m,"document.querySelector('.err').textContent"); ok("yanlis parola imzalamiyor","yanl" in m.inner_text(".err"))
  m.fill("[name=p]","dogru parola 1"); m.click("form button"); m.wait_for_selector("[data-screen=done]"); time.sleep(.8); shot(m,"11")
  until(c,"document.querySelector('.big')?.innerText.includes('186')"); ok("onayli 50 QMS gitti",abs(bal(FRIEND)-f0-54)<1e-9); shot(c,"12"); m.click("[data-a=home]")
  send("100"); m.wait_for_selector("[data-screen=ask]"); m.click("[data-a=no]"); until(c,"document.body.innerText.includes('reddedildi')"); ok("reddedilen 100 QMS kasada",abs(bal(FRIEND)-f0-54)<1e-9)
  send("60"); m.wait_for_selector("[data-screen=ask]"); c.click("[data-a=cancel]"); m.wait_for_selector("[data-screen=home]",timeout=8000); ok("geri cekilen istek telefondan silindi",True)
  c.click("[data-a=freeze]"); c.wait_for_selector("[data-a=thaw]",timeout=30000); send("1"); m.wait_for_selector("[data-screen=ask]"); ok("donmusken 1 QMS bile telefona soruyor",True); m.click("[data-a=no]"); time.sleep(1.6)
  c.click("[data-a=thaw]"); m.wait_for_selector("[data-screen=ask]"); m.fill("[name=p]","dogru parola 1"); m.click("form button"); c.wait_for_selector("[data-a=freeze]",timeout=30000); ok("cozme icin iki anahtar",True); m.click("[data-a=home]")
  c.click("[data-a=limit]"); c.fill("[name=amount]","20"); c.click("form button"); m.wait_for_selector("[data-screen=ask]"); m.fill("[name=p]","dogru parola 1"); m.click("form button"); until(c,"document.body.innerText.includes('/ 20')"); ok("sinir telefonla yukseldi",True); m.click("[data-a=home]")
  # a second phone with another key, and the first phone restored from its 24 words
  x=b.new_context(viewport={"width":390,"height":780},locale="en-US").new_page(); x.goto(f"{URL}/phone.html#pair={pair['c']}.{pair['k']}"); x.click("[data-a=restore]"); x.fill("textarea"," ".join(w)); x.click("form button"); x.fill("[name=p]","baska parola"); x.fill("[name=q]","baska parola"); x.click("form button"); x.wait_for_selector("[data-screen=home]")
  send("30"); x.wait_for_selector("[data-screen=ask]"); x.fill("[name=p]","baska parola"); x.click("form button"); until(c,"document.querySelector('.big')?.innerText.includes('156')"); ok("24 kelimeyle yeni telefonda onay calisti",abs(bal(FRIEND)-f0-84)<1e-9)
  # the phone freezes by itself: first through the computer, then by a link somebody else's wallet sends
  x.close(); F="[data-f=freeze]"; P="dogru parola 1"
  m.click("[data-a=freeze]"); shot(m,"13"); m.fill(F+" [name=p]","yanlis parola"); m.click(F+" button"); until(m,"document.querySelector('.err')?.textContent"); ok("yanlis parola dondurmuyor","yanl" in m.inner_text(".err"))
  m.fill(F+" [name=p]",P); m.click(F+" button"); m.wait_for_selector("[data-screen=frozen]"); shot(m,"14"); c.wait_for_selector("[data-a=thaw]",timeout=30000); ok("telefon bilgisayar uzerinden dondurdu","Telefondan donduruldu" in c.inner_text("body"))
  def thaw(): c.click("[data-a=thaw]"); m.wait_for_selector("[data-screen=ask]"); m.fill("[name=p]",P); m.click("form button"); c.wait_for_selector("[data-a=freeze]",timeout=30000); m.click("[data-a=home]")
  thaw(); c.goto("about:blank"); m.evaluate("()=>{navigator.share=async d=>{window.gonderilen=d.url}}")
  m.click("[data-a=freeze]"); m.fill(F+" [name=p]",P); m.click(F+" button"); m.wait_for_selector("[data-screen=frozen]"); m.click("[data-a=share]"); link=m.evaluate("window.gonderilen"); m.click("[data-a=home]")
  oth=b.new_context(viewport={"width":1000,"height":700},locale="tr-TR"); oth.add_init_script(WALLET.replace(ME,OTHER)); o=oth.new_page(); o.on("pageerror",lambda e:errs.append(("yardimci",str(e)))); o.goto(link); shot(o,"15"); o.click("button:not([data-l])"); until(o,"document.querySelector('h1').innerText.includes('donduruldu')"); ok("baska bir cuzdan baglantiyla dondurdu",True)
  o.reload(); o.click("button:not([data-l])"); until(o,"document.querySelector('.err')?.textContent"); ok("ayni baglanti ikinci kez calismiyor","gerçekleşmedi" in o.inner_text(".err")); o.close()
  c.goto(URL+"/app"); c.click("[data-a=connect]"); c.wait_for_selector("[data-a=thaw]"); c.wait_for_selector("[data-a=move]"); thaw()
  # a new phone with a new key takes over
  c.click("[data-a=move]"); c.wait_for_selector(".qr svg"); shot(c,"16"); c.locator(".qr").screenshot(path=OUT+"qr.png"); import cv2; url,_,_=cv2.QRCodeDetector().detectAndDecode(cv2.resize(cv2.imread(OUT+"qr.png"),None,fx=3,fy=3)); ok("QR kodu okunuyor",url.startswith(URL+"/phone") and "#pair=" in url)
  y=b.new_context(viewport={"width":390,"height":780},locale="tr-TR").new_page(); y.on("pageerror",lambda e:errs.append(("yeni tel",str(e)))); y.goto(url); y.click("[data-a=make]"); w2=[re.sub(r"^\d+","",i).strip() for i in y.locator(".words li").all_inner_texts()]
  y.click("[data-a=written]"); [y.fill(f"[name=w{i}]",w2[i-1]) for i in (4,13,21)]; y.click("form button"); y.fill("[name=p]","yeni parola 22"); y.fill("[name=q]","yeni parola 22"); y.click("form button")
  y.wait_for_selector("[data-screen=ask]"); k1=y.inner_text(".code"); shot(y,"17"); ok("eski telefona daha soru gitmedi",m.locator("[data-screen=ask]").count()==0); y.fill("[name=p]","yeni parola 22"); y.click("form button"); y.wait_for_selector("[data-screen=done]")
  m.wait_for_selector("[data-screen=ask]"); k2=m.inner_text(".code"); shot(m,"18"); shot(c,"19"); ok("iki telefonda ayni kod "+k1,k1==k2 and len(k1)==19); m.fill("[name=p]",P); m.click("form button")
  until(c,"document.body.innerText.includes('Artık anahtar yeni telefon')"); y.click("[data-a=home]"); m.click("[data-a=home]"); shot(c,"20")
  send("30"); y.wait_for_selector("[data-screen=ask]"); ok("istek artik yalniz yeni telefona gidiyor",m.locator("[data-screen=ask]").count()==0); y.fill("[name=p]","yeni parola 22"); y.click("form button"); until(c,"document.querySelector('.big')?.innerText.includes('126')"); ok("yeni telefonun onayi gecti",abs(bal(FRIEND)-f0-114)<1e-9)
  ok("kenardan tasma yok",m.evaluate("document.documentElement.scrollWidth")<=390)
  print("tarayici hatalari:",errs[:6])
  b.close()
finally: srv.kill()
print("SONUC",len(fails),"kalan"); sys.exit(bool(fails))
