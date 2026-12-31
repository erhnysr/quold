// The second key. Shows what it is about to sign, computed from the very fields it signs.
import { bytesToHex, formatEther, keccak256 } from "viem";
import { bioAsk, bioLock, bioMake, bioName, bioOpen, bioReady, checkRequest, cleanWords, codeOf, digest, entropyOf, esc, freezeToHash, keyOf, lock, newId, newWords, random, sign, store, t, unlock, wordsOk } from "./core.js";
import { dial } from "./dial.js";
import { listen, tapFeel } from "./feel.js";
import { ground } from "./room.js";
import { CHECK, HANDS, ICE, MARK, OWNER, PHONE, number } from "./signs.js";

/**
 * @param el where to draw
 * @param where { chainId, vault } this phone signs for; never taken from a message
 * @param connect (onMessage, onState) => relay, or null when there is no pairing yet
 * @param demo keeps the key in memory and skips words and passcode
 */
export function mountPhone(el, { where, connect, pairing, demo = false, top = "" }) {
  const save = demo ? { get: () => null, set() {}, del() {} } : store;
  let key = save.get("key"); // { salt, iv, box, pk }
  let owner = save.get("owner");
  let log = save.get("log") ?? [];
  let known = save.get("known") ?? [];
  let handled = new Set(save.get("handled") ?? []);
  let screen = key ? "home" : "welcome";
  let words, ask, relay, online = true, demoKey, sending = false, link = "", copied = false;
  let canBio = false, typed = false, spare = null, half = null; // spare: the entropy, only between choosing a passcode and the next screen

  if (demo) { demoKey = keyOf(random(32)); key = { pk: bytesToHex(demoKey.publicKey) }; screen = "home"; }

  const hello = () => relay?.send({ k: "hello", pk: key.pk }).catch(() => {});
  const start = () => {
    relay?.close();
    relay = pairing() ? connect(pairing(), onMessage, (ok) => { if (ok !== online) { online = ok; if (screen === "home") draw(); } }) : null;
    if (key) hello();
  };

  function onMessage(m) {
    if (m?.k === "who") return hello();
    if (m?.k === "cancel") { handled.add(m.rid); if (screen === "ask" && ask.rid === m.rid) { ask = null; screen = "home"; draw(); } return; }
    if (m?.k !== "ask" || !key || handled.has(m.r?.rid)) return;
    const r = checkRequest(m.r);
    if (!r || (screen === "ask" && ask.rid === r.rid)) return;
    if (owner && r.owner !== owner) return relay.send({ k: "no", rid: r.rid, why: "OtherOwner" });
    if (screen === "ask") return; // one at a time; the computer asks again
    ask = r; typed = false; screen = "ask"; draw();
  }

  const finish = (r, ok) => {
    handled.add(r.rid); save.set("handled", [...handled].slice(-200));
    if (r.kind === "Withdraw") {
      log = [{ n: formatEther(r.amount), ok }, ...log].slice(0, 20); save.set("log", log);
      if (ok && !known.includes(r.to)) { known.push(r.to); save.set("known", known); }
    }
  };

  /** The key's entropy, by the phone's own lock or by the passcode, whichever the form holds. */
  const entropy = (f) => (f.has("p") ? unlock(key, f.get("p")) : bioOpen(key.bio));
  const refused = (f, e) => (e.reason === "Offline" ? t("No connection. Try again.", "Bağlantı yok. Tekrar dene.")
    : f.has("p") ? t("Wrong passcode. Nothing was signed.", "Parola yanlış. Hiçbir şey imzalanmadı.")
    : t(`Not confirmed. Try again, or use your passcode.`, `Onaylanmadı. Yeniden dene ya da parolanı yaz.`));
  /** What stands between a request and the signature: the phone's lock when it is set up, the passcode otherwise. */
  const byLock = () => demo || (key.bio && !typed);

  async function approve(f) {
    const r = ask;
    if (r.deadline && Number(r.deadline) <= Date.now() / 1000) { screen = "late"; return; }
    const k = demoKey ?? keyOf(await entropy(f));
    const { rid, kind, ...message } = r;
    if (kind === "Open") message.phoneKeyHash = keccak256(key.pk);
    const sig = sign(digest(kind, message, where), k.secretKey);
    if (!demoKey) k.secretKey.fill(0);
    await relay.send({ k: "yes", rid, sig, pk: key.pk });
    if (!owner) { owner = r.owner; save.set("owner", owner); }
    finish(r, true); screen = "done";
  }

  /** The one thing this phone may do by itself. The computer is asked to send it; the link lets any other wallet do so. */
  async function freeze(f) {
    const k = keyOf(await entropy(f));
    const z = { owner, id: newId(), deadline: BigInt(Math.floor(Date.now() / 1000) + 85_800) };
    z.sig = sign(digest("Freeze", z, where), k.secretKey); k.secretKey.fill(0);
    link = new URL("app.html" + freezeToHash(z), location.href).href; copied = false;
    relay?.send({ k: "freeze", ...z }).catch(() => {});
    screen = "frozen";
  }

  const mine = (r) => r.phoneKeyHash === keccak256(key.pk);
  const dec = (s) => esc(String(s).replace(".", t(".", ","))), n = (x) => dec(formatEther(x)) + " QMS";
  const title = (r) => ({
    Withdraw: () => t(`Send ${n(r.amount)}?`, `${n(r.amount)} gönderilsin mi?`),
    Open: () => t("Protect this vault?", "Bu kasa korunsun mu?"),
    RaiseLimit: () => t(`Raise the limit to ${n(r.dailyLimit)}?`, `Sınır ${n(r.dailyLimit)} olsun mu?`),
    Unfreeze: () => t("Unfreeze the vault?", "Kasanın donması çözülsün mü?"),
    ChangePhone: () => (mine(r) ? t("Make this phone the key?", "Anahtar bu telefon olsun mu?") : t("Move to a new phone?", "Yeni telefona geçilsin mi?")),
  })[r.kind]();
  /** What stands on the dial's glass: the number this is about, or a sign. */
  const glass = (r) => { const x = r.amount ?? r.dailyLimit; if (x === undefined) return { Unfreeze: ICE, ChangePhone: PHONE }[r.kind] ?? MARK; const s = dec(formatEther(x)); return number(s, r.amount ? "QMS" : t("QMS a day", "QMS / gün")); };
  /** An address with the ends people compare standing out. */
  const ends = (a) => `<code><b>${a.slice(0, 6)}</b>${a.slice(6, 21)}<br>${a.slice(21, -4)}<b>${a.slice(-4)}</b></code>`, brief = (a) => `<code><b>${a.slice(0, 6)}</b>…<b>${a.slice(-4)}</b></code>`;
  const whose = () => `<p>${ask.to ? t("To", "Alıcı") : t("Wallet", "Cüzdan")}${ask.to && !known.includes(ask.to) ? `<em>${t("First time", "İlk kez")}</em>` : ""}</p>${ends(ask.to ?? ask.owner)}`;
  const question = () => `<h1>${ask.kind === "Withdraw" ? t("Send this?", "Gönderilsin mi?") : title(ask)}</h1>${ask.kind === "ChangePhone" ? `<p>${t("Approve only if both phones show this same code.", "Yalnızca iki telefonda da bu kod yazıyorsa onayla.")}</p><strong class="code">${codeOf(ask.phoneKeyHash)}</strong>` : whose()}${ask.kind === "Open" ? `<p>${t(`Without this phone, at most ${n(ask.dailyLimit)} a day`, `Bu telefon olmadan günde en fazla ${n(ask.dailyLimit)}`)}</p>` : ""}`;
  const answer = () => `<h1>${t("Approved", "Onaylandı")}</h1><p>${ask.kind === "Withdraw" ? t(`Your computer is sending ${n(ask.amount)}`, `Bilgisayarın ${n(ask.amount)} gönderiyor`)
    : ask.kind === "ChangePhone" ? (mine(ask) ? t("Now approve on the old phone", "Şimdi eski telefondan onayla") : t("Once your computer finishes, the new phone is the key", "Bilgisayarın bitirince anahtar yeni telefon olur")) : t("Your computer finishes the rest", "Gerisini bilgisayarın tamamlıyor")}</p>`;

  const err = '<p class="err" role="alert"></p>', pass = (name = "p", label = t("Passcode", "Parola"), kind = "current-password", more = "") => `<label class="field">${label}<input type="password" name="${name}" autocomplete="${kind}" ${more}required></label>`;
  const main = (label, a = "") => `<button class="main"${a && ` type="button" data-a="${a}"`}>${label}</button>`, calmly = (label, a) => `<button type="button" class="soft" data-a="${a}">${label}</button>`, quiet = (label, a) => `<button type="button" class="quiet" data-a="${a}">${label}</button>`;
  const withLock = (en, tr) => (key.bio && !typed && !demo ? t(`${en} with ${bioName()}`, `${bioName()} ile ${tr.toLocaleLowerCase("tr")}`) : t(en, tr));
  const swapLock = () => (key.bio && !demo ? quiet(typed ? t(`Use ${bioName()}`, `${bioName()} kullan`) : t("Use the passcode", "Parolayla yap"), "swap") : "");
  const words12 = () => `<ol class="words">${words.split(" ").map((w, i) => `<li><b>${i + 1}</b>${w}</li>`).join("")}</ol>`;

  /**
   * Every screen is the same room. `glass` puts the dial in it and says what stands on it; `body` is there instead of the dial.
   * `step` is how far the setup is, `form` the form this is.
   */
  const screens = {
    welcome: () => ({ glass: MARK, head: `${top}<h1>${t("Make this phone your second key", "Bu telefonu ikinci anahtarın yap")}</h1><p>${t("Your wallet stays as it is. When a lot of money is about to leave your vault, this phone asks you first.", "Cüzdanın aynı kalır. Kasandan büyük bir para çıkacağı zaman önce bu telefon sana sorar.")}</p>`,
      foot: main(t("Create the key", "Anahtar oluştur"), "make") + quiet(t("I have 24 words", "24 kelimem var"), "restore") }),
    words: () => ({ step: 1, head: `<h1>${t("Write these down", "Bunları yaz")}</h1><p>${t("On paper, in this order. They are the only way back if you lose this phone or its browser data is cleared, and nobody can send them to you again.", "Kâğıda, bu sırayla. Telefonun kaybolursa ya da tarayıcı verisi silinirse tek yol bunlar. Kimse sana yeniden gönderemez.")}</p>`,
      body: words12(), foot: main(t("I wrote them down", "Yazdım"), "written") }),
    check: () => ({ step: 2, form: "check", head: `<h1>${t("Check your paper", "Kâğıdını kontrol et")}</h1><p>${t("Three words from your list, to be sure it is right.", "Doğru yazdığından emin olmak için listenden üç kelime.")}</p>`,
      body: [4, 13, 21].map((i) => `<label class="field">${t(`Word ${i}`, `${i}. kelime`)}<input class="mono" name="w${i}" autocapitalize="none" autocorrect="off" autocomplete="off" spellcheck="false" required></label>`).join(""),
      foot: err + main(t("Continue", "Devam et")) + quiet(t("Show the words again", "Kelimeleri tekrar göster"), "back") }),
    restore: () => ({ step: 2, form: "restore", head: `<h1>${t("Enter your 24 words", "24 kelimeni gir")}</h1><p>${t("In the order on your paper, with spaces between them.", "Kâğıdındaki sırayla, aralarında boşluk bırakarak.")}</p>`,
      body: `<label class="field">${t("Words", "Kelimeler")}<textarea name="words" autocapitalize="none" autocorrect="off" autocomplete="off" spellcheck="false" required></textarea></label>`, foot: err + main(t("Continue", "Devam et")) + quiet(t("Back", "Geri"), "welcome") }),
    code: () => ({ step: 3, form: "code", head: `<h1>${t("Choose a passcode", "Bir parola seç")}</h1><p>${t("It encrypts the key on this phone, and you type it to approve.", "Telefondaki anahtarı bu parola şifreler, onaylarken bunu yazarsın.")}</p>`,
      body: pass("p", t("At least 8 characters", "En az 8 karakter"), "new-password", 'minlength="8" ') + pass("q", t("Once more", "Bir daha yaz"), "new-password"), foot: err + main(t("Save the key", "Anahtarı kaydet")) }),
    bio: () => ({ step: spare || half ? 4 : 0, form: "bio", glass: OWNER, head: `<h1>${t(`Approve with ${bioName()}?`, `${bioName()} ile onayla`)}</h1><p>${half ? t("Almost done. Confirm once more.", "Az kaldı. Bir kez daha onayla.") : t("Then you do not type the passcode for every approval. The passcode keeps working.", "Her onayda parola yazmazsın. Parolan yine geçerli kalır.")}</p>`,
      foot: (half || spare ? "" : pass()) + err + main(half ? t("Confirm", "Onayla") : t("Turn it on", "Aç")) + quiet(t("Keep using the passcode", "Parolayla devam et"), "home") }),
    home: () => ({ glass: MARK, live: !!relay && online, head: `${top}<h1>${relay ? t("Nothing to approve", "Onay bekleyen yok") : t("Connect your vault", "Kasanı bağla")}</h1><p>${relay ? (online ? t("Keep this page open. A request appears here by itself.", "Bu sayfayı açık tut. İstek gelince kendiliğinden görünür.") : t("No connection. Trying again.", "Bağlantı yok. Yeniden deneniyor.")) : t("Open your vault on a computer and scan the code there with this phone's camera.", "Kasanı bilgisayarda aç ve oradaki kodu bu telefonun kamerasıyla okut.")}</p>`,
      foot: `${owner || log.length ? `<ul class="log">${owner ? `<li><span>${t("Protects", "Koruduğu cüzdan")}</span>${brief(owner)}</li>` : ""}${log.slice(0, 3).map((l) => `<li><span>${l.ok ? t("Approved", "Onayladın") : t("Rejected", "Reddettin")}</span><b>${dec(l.n)} QMS</b></li>`).join("")}</ul>` : ""}${demo ? "" : (owner ? calmly(t("Freeze the vault", "Kasayı dondur"), "freeze") : "") + (key.bio ? quiet(t("Ask for the passcode again", `${bioName()} onayını kapat`), "unbio") : canBio ? quiet(t(`Approve with ${bioName()}`, `${bioName()} ile onayla`), "bio") : "")}` }),
    ask: () => ({ form: "yes", glass: glass(ask), mode: byLock() ? "ask" : "hold", head: question(),
      foot: byLock() ? `${err}<p class="hint">${t("Turn the dial to approve", "Onaylamak için kadranı çevir")}</p><button class="main tap">${withLock("Approve", "Onayla")}</button>${calmly(t("Reject", "Reddet"), "no")}${swapLock()}`
        : pass() + err + main(t("Approve", "Onayla")) + `<div class="pair">${calmly(t("Reject", "Reddet"), "no")}${swapLock()}</div>` }),
    done: () => ({ glass: CHECK, mode: "open", head: answer(), foot: main(t("Done", "Tamam"), "home") }),
    freeze: () => ({ form: "freeze", glass: ICE, mode: "hold", cold: true, head: `<h1>${t("Freeze the vault?", "Kasa dondurulsun mu?")}</h1><p>${t("After this every payment needs this phone. Unfreezing takes both keys.", "Bundan sonra her ödeme bu telefonu ister. Çözmek için iki anahtar gerekir.")}</p>`,
      foot: (byLock() ? "" : pass()) + err + main(withLock("Freeze", "Dondur")) + `<div class="pair">${calmly(t("Back", "Geri"), "home")}${swapLock()}</div>` }),
    frozen: () => ({ glass: ICE, mode: "open", cold: true, head: `<h1>${t("Freeze signed", "Dondurma imzalandı")}</h1><p>${t("It still has to be sent. If your vault is open on the computer, confirm it there in your wallet.", "Şimdi gönderilmesi gerekiyor. Kasan bilgisayarda açıksa oradaki cüzdanından onayla.")}</p>`,
      foot: `<p class="note">${t("Computer not at hand? Send this link to anyone with a wallet and some QMS. They only pay the network fee and cannot touch your money. It works for a day.", "Bilgisayar yanında değil mi? Bu bağlantıyı cüzdanında biraz QMS olan birine gönder. O yalnızca ağ ücretini öder, parana dokunamaz. Bir gün geçerli.")}</p>${main(copied ? t("Link copied", "Bağlantı kopyalandı") : t("Send the link", "Bağlantıyı gönder"), "share")}${quiet(t("Done", "Tamam"), "home")}` }),
    late: () => ({ glass: HANDS, head: `<h1>${t("This request ran out", "İsteğin süresi doldu")}</h1><p>${t("Nothing was signed. Ask again from your computer.", "Hiçbir şey imzalanmadı. Bilgisayarından yeniden iste.")}</p>`, foot: main(t("OK", "Tamam"), "home") }),
  };

  const acts = {
    make() { words = newWords(); screen = "words"; }, restore() { screen = "restore"; }, welcome() { screen = "welcome"; },
    written() { screen = "check"; }, back() { screen = "words"; }, home() { ask = null; link = ""; spare = half = null; typed = false; screen = "home"; hello(); }, freeze() { typed = false; screen = "freeze"; },
    swap() { typed = !typed; }, bio() { screen = "bio"; }, unbio() { delete key.bio; save.set("key", key); },
    share() { if (navigator.share) navigator.share({ url: link }).catch(() => {}); else navigator.clipboard?.writeText(link).then(() => { copied = true; draw(); }, () => {}); },
    no() { finish(ask, false); relay.send({ k: "no", rid: ask.rid, why: "Rejected" }).catch(() => {}); ask = null; typed = false; screen = "home"; },
  };
  const forms = {
    check: (f) => { const w = words.split(" "); if ([4, 13, 21].some((i) => cleanWords(f.get("w" + i)) !== w[i - 1])) return t("That does not match. Look at your paper again.", "Eşleşmiyor. Kâğıdına bir daha bak."); screen = "code"; },
    restore: (f) => { const w = cleanWords(f.get("words")); if (!wordsOk(w)) return t("These are not 24 valid words. Check the spelling and the order.", "Bunlar geçerli 24 kelime değil. Yazımı ve sırayı kontrol et."); words = w; screen = "code"; },
    code: async (f) => {
      if (f.get("p").length < 8) return t("Use at least 8 characters.", "En az 8 karakter kullan.");
      if (f.get("p") !== f.get("q")) return t("The two do not match.", "İkisi aynı değil.");
      const e = entropyOf(words); key = { ...(await lock(e, f.get("p"))), pk: bytesToHex(keyOf(e).publicKey) }; save.set("key", key); navigator.storage?.persist?.().catch(() => {}); words = null; screen = canBio ? "bio" : "home"; spare = canBio ? e : null; start();
    },
    yes: async (f) => {
      try { await approve(f); } catch (e) { return refused(f, e); }
    },
    bio: async (f) => {
      try { spare ??= await unlock(key, f.get("p")); } catch { return t("Wrong passcode.", "Parola yanlış."); }
      try {
        const b = half ?? (await bioMake()), secret = b.secret ?? (half ? await bioAsk(b) : null);
        if (!secret) { half = b; return; } // some phones hand the secret over only on a second, separate tap
        key.bio = { id: b.id, salt: b.salt, ...(await bioLock(secret, spare)) }; save.set("key", key); acts.home();
      } catch (e) { if (e.reason === "NoPrf") { canBio = false; acts.home(); return; } return t("It was not turned on. Try again.", "Açılamadı. Yeniden dene."); }
    },
  };

  forms.freeze = async (f) => { try { await freeze(f); } catch (e) { return refused(f, e); } };

  // One room for the whole phone: the ground and the dial stay, only the words around them change.
  el.innerHTML = `<div class="phone">${ground}<i class="steps" aria-hidden="true"></i></div>`;
  const room = el.firstElementChild, steps = room.querySelector(".steps"), still = matchMedia("(prefers-reduced-motion:reduce)");
  let view = null;
  /** Something around the dial changes size: it glides to its new place instead of jumping there. */
  const glide = (change) => {
    const was = way.set.isConnected && way.set.getBoundingClientRect(); change(); if (!was || still.matches) return;
    const now = way.set.getBoundingClientRect(), x = was.x + was.width / 2 - now.x - now.width / 2, y = was.y + was.height / 2 - now.y - now.height / 2, k = was.width / now.width;
    if (Math.abs(x) + Math.abs(y) > 0.5 || Math.abs(k - 1) > 0.002) way.set.animate([{ transform: `translate(${x}px,${y}px) scale(${k})` }, { transform: "none" }], { duration: 560, easing: "cubic-bezier(.22,1,.36,1)" });
  };
  // The dial is at its end: ask for the phone's lock at once. In the demo there is none, so the light gets its moment first.
  const press = () => { const f = view.dataset.f === "yes" && view; if (f) f.requestSubmit(f.querySelector(".tap")); };
  const shut = () => (demo ? setTimeout(press, 520) : press());
  const buttons = () => view.querySelectorAll("button").forEach(tapFeel);
  let way = null;
  function draw(fresh = true) {
    const s = screens[screen](), old = view, before = room.dataset.screen, head = old?.querySelector("header").offsetHeight;
    view = document.createElement(s.form ? "form" : "div"); view.className = "view"; if (s.form) view.dataset.f = s.form; room.dataset.screen = screen;
    view.innerHTML = `<header>${s.head}</header>${s.glass ? '<div class="stage"></div>' : `<div class="body">${s.body}</div>`}<div class="foot">${s.foot}</div>`;
    if (before === "ask" && screen === "done") view.firstElementChild.style.minHeight = `${head}px`; // the question becomes the answer in place
    steps.classList.toggle("on", !!s.step); if (s.step) steps.style.setProperty("--p", `${s.step * 25}%`);
    if (old && fresh && screen !== before && !still.matches) {
      room.querySelectorAll(".out").forEach((x) => x.remove()); view.classList.add("in"); old.classList.add("out");
      setTimeout(() => { old.inert = true; [old, ...old.querySelectorAll("[data-a],[data-f]")].forEach((x) => { delete x.dataset.a; delete x.dataset.f; }); }); // after this click has been heard by everyone
      setTimeout(() => old.remove(), 260); const gone = view; setTimeout(() => gone.classList.remove("in"), 900); old.before(view);
    } else if (old) { old.hidden = true; old.before(view); setTimeout(() => old.remove()); } else room.append(view); // gone only after the tap on it has run its course
    buttons(); if (!s.glass) return;
    way ??= dial(room.querySelector(".sun")); const place = () => { const st = view.querySelector(".stage"); if (st.moveBefore && way.set.isConnected) st.moveBefore(way.set, null); else st.append(way.set); }, had = way.set.isConnected && !!way.set.closest(".view");
    if (had) glide(place); else { place(); if (old && !still.matches) way.set.animate([{ opacity: 0, scale: 0.9 }, { opacity: 1, scale: 1 }], { duration: 620, easing: "cubic-bezier(.22,1,.36,1)" }); }
    way.show(s.glass); way.here(); way.mode(s.mode ?? "rest", { shut, cold: s.cold, live: s.live });
  }
  el.addEventListener("click", (e) => {
    listen(); const l = e.target.closest(".tapf"), b = e.target.closest("button"); if (l && e.target !== l) return; // the switch's own click, right after the finger's
    const a = b?.dataset.a; if (a) { acts[a](); draw(); } else if (l && b?.form && !b.disabled) b.form.requestSubmit(b); // under a label a button does not send its form by itself
  });
  el.addEventListener("touchstart", () => {}, { passive: true }); // Safari shows a pressed button only on a page that listens for touches
  el.addEventListener("submit", async (e) => {
    e.preventDefault(); if (sending || !e.target.dataset.f) return; sending = true;
    const f = e.target, b = f.querySelector("button:not([type])"), turns = b.classList.contains("tap"); b.disabled = true; if (turns) way.go();
    const problem = await forms[f.dataset.f](new FormData(f)); sending = false;
    if (!problem) return draw();
    const show = () => { f.querySelector(".err").textContent = problem; if (turns) f.classList.add("tapped"); }; b.disabled = false; if (turns) way.back(); if (f.querySelector(".set")) glide(show); else show();
  });
  addEventListener("lang", () => draw(false));
  if (!demo) bioReady().then((y) => { canBio = y; if (y && screen === "home") draw(false); });
  start(); draw(false);
  return { restart: start, pk: key?.pk };
}
