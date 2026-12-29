# Approving with the phone's own lock. A virtual authenticator stands in for Face ID: it recognises its owner, or refuses.
import os, re, subprocess, sys, time
from playwright.sync_api import sync_playwright
OUT=os.environ.get("SHOTS","/tmp/quold-shots/"); os.makedirs(OUT,exist_ok=True); PORT="4183"; URL=f"http://localhost:{PORT}"
ME="0x90F79bf6EB2c4f870365E785982E1f101E93b906"; FRIEND="0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC"
WALLET="""window.ethereum={request:async({method,params=[]})=>{if(method==='eth_requestAccounts'||method==='eth_accounts')return['%s'];
 const r=await(await fetch('http://127.0.0.1:8599',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})})).json();if(r.error)throw Object.assign(new Error(r.error.message),{code:r.error.code});return r.result},on(){}}"""%ME
srv=subprocess.Popen(["node","server/serve.mjs"],env={**os.environ,"PORT":PORT}); time.sleep(1); fails=[]
def until(g,js,secs=40):
  for _ in range(secs*4):
    if g.evaluate(js): return
    time.sleep(.25)
  g.screenshot(path=OUT+"yuz-hata.png"); raise SystemExit("ZAMAN ASIMI "+js)
ok=lambda n,c:(print(("GECTI " if c else "KALDI ")+n,flush=True), None if c else fails.append(n))
def lock(ctx,g,prf=True):
  s=ctx.new_cdp_session(g); s.send("WebAuthn.enable"); a=s.send("WebAuthn.addVirtualAuthenticator",{"options":{"protocol":"ctap2","ctap2Version":"ctap2_1","transport":"internal","hasResidentKey":True,"hasUserVerification":True,"hasPrf":prf,"isUserVerified":True,"automaticPresenceSimulation":True}})["authenticatorId"]
  return lambda yes:s.send("WebAuthn.setUserVerified",{"authenticatorId":a,"isUserVerified":yes})
IPHONE="Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1"
def key(m,p):
  m.click("[data-a=make]"); w=[re.sub(r"^\d+","",x).strip() for x in m.locator(".words li").all_inner_texts()]; m.click("[data-a=written]")
  [m.fill(f"[name=w{i}]",w[i-1]) for i in (4,13,21)]; m.click("form button"); m.fill("[name=p]",p); m.fill("[name=q]",p); m.click("form button")
def push(g,far=1.0,box=".keyway .key"):
  """A finger puts the key into its slot, or lets go of it part of the way."""
  g.wait_for_selector(box); time.sleep(.2); k=g.locator(box).bounding_box(); w=g.locator(".keyway").bounding_box()["width"]; x,y=k["x"]+k["width"]*.4,k["y"]+k["height"]/2; s=g.context.new_cdp_session(g)
  t=lambda kind,at=None:s.send("Input.dispatchTouchEvent",{"type":kind,"touchPoints":[{"x":at,"y":y}] if at is not None else []})
  t("touchStart",x)
  for i in range(1,17): t("touchMove",x+w*.4657*far*i/16); time.sleep(.012)
  t("touchEnd")
try:
 with sync_playwright() as p:
  b=p.chromium.launch(); errs=[]
  pc=b.new_context(viewport={"width":1200,"height":860},locale="tr-TR"); pc.add_init_script(WALLET); c=pc.new_page(); c.on("pageerror",lambda e:errs.append("pc "+str(e)))
  ph=b.new_context(viewport={"width":390,"height":844},screen={"width":390,"height":844},locale="tr-TR",is_mobile=True,has_touch=True,user_agent=IPHONE); m=ph.new_page(); m.on("pageerror",lambda e:errs.append("tel "+str(e))); face=lock(ph,m)
  c.goto(URL+"/app"); c.click("[data-a=connect]"); c.wait_for_selector(".qr"); q=c.evaluate("JSON.parse(localStorage['pv:pair'])"); m.goto(f"{URL}/phone.html#pair={q['c']}.{q['k']}"); P="yedek parola 1"
  key(m,P); m.wait_for_selector("[data-screen=bio]"); ok("paroladan sonra Face ID soruluyor","Face ID" in m.inner_text("h1")); m.screenshot(path=OUT+"yuz-1.png")
  m.click("form button:not([type])"); m.wait_for_selector("[data-screen=home]"); k=m.evaluate("JSON.parse(localStorage['pv:key'])"); ok("Face ID acildi, parola yedekte","bio" in k and "salt" in k and "secret" not in k["bio"])
  c.wait_for_selector("[data-f=open]"); c.fill("[name=limit]","10"); c.fill("[name=first]","240"); c.click("form button"); m.wait_for_selector("[data-screen=ask]"); m.screenshot(path=OUT+"yuz-2.png"); ok("onayda parola sorulmuyor",m.locator("[name=p]").count()==0 and "Face ID ile onayla" in m.inner_text(".bot"))
  for w,h,ad in ((390,664,"iPhone"),(375,553,"iPhone SE")):
    m.set_viewport_size({"width":w,"height":h}); time.sleep(.3); m.screenshot(path=OUT+f"kisa-{w}.png"); u=m.locator(".pair").bounding_box(); ok(f"{ad} Safari yuksekliginde reddet dugmesi gorunuyor",u["y"]+u["height"]<=h and m.evaluate("document.documentElement.scrollHeight<=innerHeight"))
  m.set_viewport_size({"width":390,"height":844}); time.sleep(.3)
  push(m,.5); time.sleep(.5); ok("anahtar yarida birakilinca imza yok",m.locator("[data-screen=ask]").count()==1 and m.locator(".keyway.lit").count()==0)
  push(m); m.wait_for_selector("[data-screen=done]"); c.wait_for_selector(".big",timeout=30000); ok("Face ID imzasini gercek sozlesme kabul etti","240" in c.inner_text(".big")); m.click("[data-a=home]")
  def send(a): c.fill("[name=to]",FRIEND); c.fill("[name=amount]",a); c.click("form button")
  m.click("[data-a=freeze]"); m.screenshot(path=OUT+"yuz-4.png"); m.click("[data-f=freeze] button:not([type])"); m.wait_for_selector("[data-screen=frozen]"); c.wait_for_selector("[data-a=thaw]",timeout=30000); ok("Face ID ile dondurdu",True); m.click("[data-a=home]")
  m.reload(); m.wait_for_selector("[data-a=unbio]"); m.screenshot(path=OUT+"yuz-5.png"); m.click("[data-a=unbio]"); m.wait_for_selector("[data-a=bio]"); m.click("[data-a=bio]"); m.fill("[name=p]","yanlis"); m.click("form button:not([type])"); until(m,"document.querySelector('.err').textContent"); ok("yanlis parolayla Face ID acilmiyor","yanl" in m.inner_text(".err"))
  m.fill("[name=p]",P); m.click("form button:not([type])"); m.wait_for_selector("[data-a=unbio]"); ok("sonradan da acilabiliyor",True)
  # once refused, the authenticator locks itself, as a real phone does: from here on only the passcode helps
  send("50"); m.wait_for_selector("[data-screen=ask]"); face(False); push(m); until(m,"document.querySelector('.err').textContent",70); time.sleep(.6); m.set_viewport_size({"width":390,"height":664}); time.sleep(.3); m.evaluate("document.querySelector('.pair').scrollIntoView()"); time.sleep(.2); m.screenshot(path=OUT+"yuz-red.png"); u=m.locator(".pair").bounding_box(); ok("reddedilince kisa ekranda da dugmelere ulasiliyor",0<u["y"] and u["y"]+u["height"]<=664); ok("yuz tanimayinca anahtar geri geldi, dugme cikti",m.locator(".keyway.lit").count()==0 and m.locator(".tapped .tap").bounding_box()["height"]>40); ok("yuz tanimazsa imza yok: "+m.inner_text(".err"),"Onaylanmad" in m.inner_text(".err") and "240" in c.inner_text(".big"))
  m.click("[data-a=swap]"); m.screenshot(path=OUT+"yuz-3.png"); m.fill("[name=p]",P); m.click(".bot button:not([type])"); m.wait_for_selector("[data-screen=done]"); until(c,"document.querySelector('.big').innerText.includes('190')",30); ok("yedek parola calisiyor",True); m.click("[data-a=home]");
  t=c.inner_text(".past"); c.screenshot(path=OUT+"gecmis.png"); ok("hareketler listesi dogru",all(x in t for x in ("Donduruldu","telefon onayladı","50 QMS","Açıldı","240 QMS")) and c.locator(".past a").count()==3)
  c.reload(); c.click("[data-a=connect]"); c.wait_for_selector(".past"); ok("yenileyince hareketler duruyor",c.locator(".past li").count()==3)
  # a phone that hands the secret over only when asked a second time, and one that never does
  for ad,js,bek in (("iki dokunus","const o=navigator.credentials.create.bind(navigator.credentials);navigator.credentials.create=async a=>{const c=await o(a);const f=c.getClientExtensionResults.bind(c);c.getClientExtensionResults=()=>({prf:{enabled:true}});return c}","iki"),("desteksiz telefon","","yok")):
    x=b.new_context(viewport={"width":390,"height":780},locale="tr-TR",is_mobile=True,has_touch=True,user_agent=IPHONE); x.add_init_script(js or "0"); n=x.new_page(); n.on("pageerror",lambda e:errs.append(ad+str(e))); lock(x,n,bek=="iki"); n.goto(URL+"/phone.html"); key(n,P); n.wait_for_selector("[data-screen=bio]"); n.click("form button:not([type])")
    if bek=="iki": until(n,"document.body.innerText.includes('Bir kez daha')"); n.click("form button:not([type])"); n.wait_for_selector("[data-a=unbio]"); ok("ikinci dokunusla acildi",True)
    else: n.wait_for_selector("[data-screen=home]"); ok("desteklemeyen telefonda parola ile devam",n.locator("[data-a=bio]").count()==0)
    x.close()
  # Safari hands out the visible area as the screen size, so a tall phone looks short. The name has to come out right anyway.
  for ad,w,h,d,bek in (("Safari ekrani kisa bildirse de Face ID",375,609,3,"Face ID"),("iPhone SE'de Touch ID",375,553,2,"Touch ID")):
    x=b.new_context(viewport={"width":w,"height":h},screen={"width":w,"height":h},device_scale_factor=d,locale="tr-TR",is_mobile=True,has_touch=True,user_agent=IPHONE); n=x.new_page(); lock(x,n); n.goto(URL+"/phone.html"); key(n,P); n.wait_for_selector("[data-screen=bio]"); ok(ad+": "+n.inner_text("h1"),bek in n.inner_text("h1")); x.close()
  # the demo on the home page, the way its own text tells people to try it: 4, then 50, without typing an address
  x=b.new_context(viewport={"width":390,"height":664},locale="en-US",is_mobile=True,has_touch=True,user_agent=IPHONE); n=x.new_page(); n.on("pageerror",lambda e:errs.append("ana sayfa "+str(e))); n.goto(URL+"/#try"); D="#demo-vault "; big=f"document.querySelector('{D}.big')?.innerText.includes('%s')"
  def pay(a): n.fill(D+"[name=amount]",a); n.click(D+"form button")
  until(n,big%"240"); pay("4"); until(n,big%"236"); ok("denemede 4 QMS telefonsuz gitti",n.locator("#demo-phone [data-a=no]").count()==0)
  pay("50"); until(n,"!!document.querySelector('#demo-phone [data-a=no]')",8); time.sleep(1.2); n.screenshot(path=OUT+"deneme-1.png"); push(n,box="#demo-phone .keyway .key"); until(n,big%"186",15); ok("denemede ardindan 50 QMS telefona sordu ve anahtarla gitti",True); time.sleep(1.6); n.screenshot(path=OUT+"deneme-2.png")
  pay("50"); until(n,"!!document.querySelector('#demo-phone [data-a=no]')",8); n.click("#demo-phone [data-a=no]"); until(n,"document.querySelector('#demo-vault').innerText.includes('Nothing left')",8); ok("denemede reddedince para kasada","186" in n.inner_text(D+".big")); x.close()
  ok("sayfa hatasi yok "+str(errs[:3]),not errs); b.close()
finally: srv.kill()
print("SONUC",len(fails),"kalan"); sys.exit(bool(fails))
