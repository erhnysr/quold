# The whole path with two separate browsers, a real chain, the real verifier and the real relay.
import os, re, subprocess, sys, time
from playwright.sync_api import sync_playwright
OUT="/tmp/quold-shots/"; URL="http://127.0.0.1:4173"; ME="0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266"; FRIEND="0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC"
srv=subprocess.Popen(["node","server/serve.mjs"],env={**os.environ,"DIST":"/tmp/dist-local"}); time.sleep(1)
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
  send("50"); m.wait_for_selector("[data-screen=ask]"); shot(m,"9"); shot(c,"10"); t=m.inner_text(".top"); ok("telefon tutari ve aliciyi gosteriyor","50 QMS" in t and FRIEND in t.replace("\n",""))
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
  ok("kenardan tasma yok",m.evaluate("document.documentElement.scrollWidth")<=390)
  print("tarayici hatalari:",errs[:6])
  b.close()
finally: srv.kill()
print("SONUC",len(fails),"kalan"); sys.exit(bool(fails))
