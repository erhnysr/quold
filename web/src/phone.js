// The second key. Shows what it is about to sign, computed from the very fields it signs.
import { bytesToHex, formatEther, keccak256 } from "viem";
import { checkRequest, cleanWords, codeOf, digest, entropyOf, esc, freezeToHash, keyOf, lock, newId, newWords, random, sign, store, t, unlock, wordsOk } from "./core.js";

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
    ask = r; screen = "ask"; draw();
  }

  const finish = (r, ok) => {
    handled.add(r.rid); save.set("handled", [...handled].slice(-200));
    if (r.kind === "Withdraw") {
      log = [{ n: formatEther(r.amount), ok }, ...log].slice(0, 20); save.set("log", log);
      if (ok && !known.includes(r.to)) { known.push(r.to); save.set("known", known); }
    }
  };

  async function approve(passcode) {
    const r = ask;
    if (r.deadline && Number(r.deadline) <= Date.now() / 1000) { screen = "late"; return draw(); }
    const k = demoKey ?? keyOf(await unlock(key, passcode));
    const { rid, kind, ...message } = r;
    if (kind === "Open") message.phoneKeyHash = keccak256(key.pk);
    const sig = sign(digest(kind, message, where), k.secretKey);
    if (!demoKey) k.secretKey.fill(0);
    await relay.send({ k: "yes", rid, sig, pk: key.pk });
    if (!owner) { owner = r.owner; save.set("owner", owner); }
    finish(r, true); screen = "done";
  }

  /** The one thing this phone may do by itself. The computer is asked to send it; the link lets any other wallet do so. */
  async function freeze(passcode) {
    const k = keyOf(await unlock(key, passcode));
    const f = { owner, id: newId(), deadline: BigInt(Math.floor(Date.now() / 1000) + 85_800) };
    f.sig = sign(digest("Freeze", f, where), k.secretKey); k.secretKey.fill(0);
    link = new URL("app.html" + freezeToHash(f), location.href).href; copied = false;
    relay?.send({ k: "freeze", ...f }).catch(() => {});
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
  const addr = (a) => `<code>${a.slice(0, 21)}<br>${a.slice(21)}</code>`;

  const screens = {
    welcome: () => `<div class="sheet">${top}<h1>${t("Make this phone your second key", "Bu telefonu ikinci anahtarın yap")}</h1>
      <p>${t("Your wallet stays as it is. When a lot of money is about to leave your vault, this phone asks you first.", "Cüzdanın aynı kalır. Kasandan büyük bir para çıkacağı zaman önce bu telefon sana sorar.")}</p>
      <div class="foot"><button data-a="make">${t("Create the key", "Anahtar oluştur")}</button><button class="text" data-a="restore">${t("I have 24 words", "24 kelimem var")}</button></div></div>`,
    words: () => `<div class="sheet"><h1>${t("Write these down", "Bunları yaz")}</h1><p>${t("On paper, in this order. They are the only way back if you lose this phone or its browser data is cleared, and nobody can send them to you again.", "Kâğıda, bu sırayla. Telefonun kaybolursa ya da tarayıcı verisi silinirse tek yol bunlar. Kimse sana yeniden gönderemez.")}</p>
      <ol class="words">${words.split(" ").map((w, i) => `<li><b>${i + 1}</b>${w}</li>`).join("")}</ol><div class="foot"><button data-a="written">${t("I wrote them down", "Yazdım")}</button></div></div>`,
    check: () => `<form class="sheet" data-f="check"><h1>${t("Check your paper", "Kâğıdını kontrol et")}</h1>
      ${[4, 13, 21].map((i) => `<label>${t(`Word ${i}`, `${i}. kelime`)}<input class="mono" name="w${i}" autocapitalize="none" autocomplete="off" spellcheck="false" required></label>`).join("")}
      <p class="err" role="alert"></p><div class="foot"><button>${t("Continue", "Devam et")}</button><button type="button" class="text" data-a="back">${t("Show the words again", "Kelimeleri tekrar göster")}</button></div></form>`,
    restore: () => `<form class="sheet" data-f="restore"><h1>${t("Enter your 24 words", "24 kelimeni gir")}</h1><label>${t("Words, with spaces between them", "Kelimeler, aralarında boşlukla")}<textarea name="words" autocapitalize="none" autocomplete="off" spellcheck="false" required></textarea></label>
      <p class="err" role="alert"></p><div class="foot"><button>${t("Continue", "Devam et")}</button><button type="button" class="text" data-a="welcome">${t("Back", "Geri")}</button></div></form>`,
    code: () => `<form class="sheet" data-f="code"><h1>${t("Choose a passcode", "Bir parola seç")}</h1><p>${t("You type it for every approval. It encrypts the key on this phone.", "Her onayda yazarsın. Telefondaki anahtarı bu parola şifreler.")}</p>
      <label>${t("At least 8 characters", "En az 8 karakter")}<input type="password" name="p" minlength="8" autocomplete="new-password" required></label><label>${t("Once more", "Bir daha yaz")}<input type="password" name="q" autocomplete="new-password" required></label>
      <p class="err" role="alert"></p><div class="foot"><button>${t("Save the key", "Anahtarı kaydet")}</button></div></form>`,
    home: () => `<div class="sheet">${top}<h1>${relay ? t("Nothing to approve", "Onay bekleyen yok") : t("Connect your vault", "Kasanı bağla")}</h1>
      <p>${relay ? (online ? t("Keep this page open. A request appears here by itself.", "Bu sayfayı açık tut. İstek gelince kendiliğinden görünür.") : t("No connection. Trying again.", "Bağlantı yok. Yeniden deneniyor.")) : t("Open your vault on a computer and scan the code there with this phone's camera.", "Kasanı bilgisayarda aç ve oradaki kodu bu telefonun kamerasıyla okut.")}</p>
      ${owner ? `<div><b>${t("Protects", "Koruduğu cüzdan")}</b><br>${addr(owner)}</div>` : ""}
      ${log.length ? `<ul class="log">${log.slice(0, 6).map((l) => `<li><span>${l.ok ? t("Approved", "Onayladın") : t("Rejected", "Reddettin")}</span><span>${dec(l.n)} QMS</span></li>`).join("")}</ul>` : ""}
      ${owner && !demo ? `<div class="foot"><button data-a="freeze">${t("Freeze the vault", "Kasayı dondur")}</button></div>` : ""}</div>`,
    ask: () => `<div class="lockup"><div class="top"><h1>${title(ask)}</h1><dl>
        ${ask.to ? `<dt>${t("To", "Alıcı")}</dt><dd>${addr(ask.to)}</dd>` : `<dt>${t("Wallet", "Cüzdan")}</dt><dd>${addr(ask.owner)}</dd>`}
        ${ask.kind === "Open" ? `<dt>${t("Without this phone, at most", "Bu telefon olmadan en fazla")}</dt><dd>${n(ask.dailyLimit)} ${t("a day", "günde")}</dd>` : ""}</dl>
        ${ask.kind === "ChangePhone" ? `<p class="code">${codeOf(ask.phoneKeyHash)}</p><p class="flag">${t("Approve only if both phones show this same code.", "Yalnızca iki telefonda da bu kod yazıyorsa onayla.")}</p>` : ""}
        ${ask.to && !known.includes(ask.to) ? `<p class="flag">${t("First time to this address", "Bu adrese ilk kez")}</p>` : ""}</div>
      <form class="bot" data-f="yes">${demo ? "" : `<label>${t("Passcode", "Parola")}<input type="password" name="p" autocomplete="current-password" required></label>`}<p class="err" role="alert"></p>
        <button>${t("Approve", "Onayla")}</button><button type="button" class="ghost" data-a="no">${t("Reject", "Reddet")}</button></form></div>`,
    done: () => `<div class="lockup shut"><div class="top"><h1>${ask.kind === "ChangePhone" && mine(ask) ? t("This phone signed", "Bu telefon imzaladı") : t("Both halves signed", "İki yarı da imzaladı")}</h1><dl><dt>${ask.kind === "ChangePhone" ? (mine(ask) ? t("Now approve on the old phone", "Şimdi eski telefondan onayla") : t("Once your computer finishes, the new phone is the key", "Bilgisayarın bitirince anahtar yeni telefon olur")) : ask.kind === "Withdraw" ? t("Your computer is sending", "Bilgisayarın gönderiyor") : t("Your computer finishes the rest", "Gerisini bilgisayarın tamamlıyor")}</dt><dd>${ask.amount ? n(ask.amount) : ""}</dd></dl></div><div class="bot"><button data-a="home" style="width:100%">${t("Done", "Tamam")}</button></div></div>`,
    freeze: () => `<div class="lockup"><div class="top"><h1>${t("Freeze the vault?", "Kasa dondurulsun mu?")}</h1><dl><dt>${t("Wallet", "Cüzdan")}</dt><dd>${addr(owner)}</dd></dl>
        <p class="flag">${t("After this every payment needs this phone. Unfreezing takes both keys.", "Bundan sonra her ödeme bu telefonu ister. Çözmek için iki anahtar gerekir.")}</p></div>
      <form class="bot" data-f="freeze"><label>${t("Passcode", "Parola")}<input type="password" name="p" autocomplete="current-password" required></label><p class="err" role="alert"></p>
        <button>${t("Freeze", "Dondur")}</button><button type="button" class="ghost" data-a="home">${t("Back", "Geri")}</button></form></div>`,
    frozen: () => `<div class="sheet"><h1>${t("Freeze signed", "Dondurma imzalandı")}</h1><p>${t("It still has to be sent. If your vault is open on the computer, confirm it there in your wallet.", "Şimdi gönderilmesi gerekiyor. Kasan bilgisayarda açıksa oradaki cüzdanından onayla.")}</p>
      <p>${t("Computer not at hand? Send this link to anyone with a wallet and some QMS. They only pay the network fee and cannot touch your money. It works for a day.", "Bilgisayar yanında değil mi? Bu bağlantıyı cüzdanında biraz QMS olan birine gönder. O yalnızca ağ ücretini öder, parana dokunamaz. Bir gün geçerli.")}</p>
      <div class="foot"><button data-a="share">${copied ? t("Link copied", "Bağlantı kopyalandı") : t("Send the link", "Bağlantıyı gönder")}</button><button class="text" data-a="home">${t("Done", "Tamam")}</button></div></div>`,
    late: () => `<div class="sheet"><h1>${t("This request ran out", "İsteğin süresi doldu")}</h1><p>${t("Nothing was signed. Ask again from your computer.", "Hiçbir şey imzalanmadı. Bilgisayarından yeniden iste.")}</p><div class="foot"><button data-a="home">${t("OK", "Tamam")}</button></div></div>`,
  };

  const acts = {
    make() { words = newWords(); screen = "words"; }, restore() { screen = "restore"; }, welcome() { screen = "welcome"; },
    written() { screen = "check"; }, back() { screen = "words"; }, home() { ask = null; link = ""; screen = "home"; hello(); }, freeze() { screen = "freeze"; },
    share() { if (navigator.share) navigator.share({ url: link }).catch(() => {}); else navigator.clipboard?.writeText(link).then(() => { copied = true; draw(); }, () => {}); },
    no() { finish(ask, false); relay.send({ k: "no", rid: ask.rid, why: "Rejected" }).catch(() => {}); ask = null; screen = "home"; },
  };
  const forms = {
    check: (f) => { const w = words.split(" "); if ([4, 13, 21].some((i) => cleanWords(f.get("w" + i)) !== w[i - 1])) return t("That does not match. Look at your paper again.", "Eşleşmiyor. Kâğıdına bir daha bak."); screen = "code"; },
    restore: (f) => { const w = cleanWords(f.get("words")); if (!wordsOk(w)) return t("These are not 24 valid words. Check the spelling and the order.", "Bunlar geçerli 24 kelime değil. Yazımı ve sırayı kontrol et."); words = w; screen = "code"; },
    code: async (f) => {
      if (f.get("p").length < 8) return t("Use at least 8 characters.", "En az 8 karakter kullan.");
      if (f.get("p") !== f.get("q")) return t("The two do not match.", "İkisi aynı değil.");
      const e = entropyOf(words); key = { ...(await lock(e, f.get("p"))), pk: bytesToHex(keyOf(e).publicKey) }; save.set("key", key); navigator.storage?.persist?.().catch(() => {}); words = null; screen = "home"; start();
    },
    yes: async (f) => {
      try { await approve(f.get("p")); } catch (e) { return e.reason === "Offline" ? t("No connection. Try again.", "Bağlantı yok. Tekrar dene.") : t("Wrong passcode. Nothing was signed.", "Parola yanlış. Hiçbir şey imzalanmadı."); }
    },
  };

  forms.freeze = async (f) => { try { await freeze(f.get("p")); } catch { return t("Wrong passcode. Nothing was signed.", "Parola yanlış. Hiçbir şey imzalanmadı."); } };

  function draw() { el.innerHTML = `<div class="phone" data-screen="${screen}">${screens[screen]()}</div>`; }
  el.addEventListener("click", (e) => { const a = e.target.closest("[data-a]")?.dataset.a; if (a) { acts[a](); draw(); } });
  el.addEventListener("submit", async (e) => {
    e.preventDefault(); if (sending) return; sending = true;
    const f = e.target, b = f.querySelector("button:not([type])"); b.disabled = true;
    const problem = await forms[f.dataset.f](new FormData(f)); sending = false;
    if (problem) { f.querySelector(".err").textContent = problem; b.disabled = false; } else draw();
  });
  addEventListener("lang", draw);
  start(); draw();
  return { restart: start, pk: key?.pk };
}
