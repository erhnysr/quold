// The computer side: shows the vault, spends small amounts alone and asks the phone for everything else.
import { formatEther, getAddress, isAddress, keccak256, parseEther } from "viem";
import { esc, net, newId, newPair, store, t } from "./core.js";
import { room } from "./room.js";
import { ICE, MARK, PHONE, number } from "./signs.js";
import { reasonOf } from "./chain.js";

export const why = (r) => ({
  Declined: t("You declined it in your wallet.", "Cüzdanında reddettin."),
  Rejected: t("Rejected on the phone. Nothing left the vault.", "Telefondan reddedildi. Kasadan para çıkmadı."),
  OtherOwner: t("This phone protects a different wallet.", "Bu telefon başka bir cüzdanı koruyor."),
  NoGas: t("Not enough QMS in your wallet for this and the network fee.", "Cüzdanında bu tutar ve ağ ücreti için yeterli QMS yok."),
  NeedsPhone: t("This is over today's allowance. The phone has to approve it.", "Bugünkü harçlığı aşıyor. Telefonun onaylaması gerekiyor."),
  IsFrozen: t("The vault is frozen. Payments need the phone.", "Kasa donmuş. Ödeme için telefon gerekiyor."),
  BadPhoneSignature: t("This is not the phone that protects the vault.", "Kasayı koruyan telefon bu değil."),
  BadDeadline: t("The approval ran out. Ask again.", "Onayın süresi doldu. Yeniden iste."),
  BadAmount: t("The vault does not hold that much.", "Kasada o kadar para yok."),
  PaymentFailed: t("The recipient did not accept the payment.", "Alıcı ödemeyi kabul etmedi."),
  Kept: t("Rejected on the new phone. Your old phone is still the key.", "Yeni telefondan reddedildi. Anahtar hâlâ eski telefonun."),
  Late: t("The phone did not answer in 10 minutes. Nothing left the vault.", "Telefon 10 dakika içinde yanıt vermedi. Kasadan para çıkmadı."),
  Offline: t("No connection to the phone. Try again.", "Telefona bağlanılamıyor. Tekrar dene."),
})[r] ?? t("It did not go through. Nothing changed.", "İşlem gerçekleşmedi. Hiçbir şey değişmedi.");

export function mountVault(el, { chain, connect, pairUrl, demo = false, qr, top = "" }) {
  let me, v, coins = 0n, pair = demo || store.get("pair"), relay, phonePk, wait = null, busy = "", note = "", form = "send", draft = {}, again, move = null, past = [], signed = false, glow;
  const R = room(el);

  const q = (x) => esc((+formatEther(x)).toLocaleString(document.documentElement.lang, { maximumFractionDigits: 4 }));
  const load = async () => { [v, coins] = await Promise.all([chain.vaultOf(me), chain.walletBalance(me)]); };
  /** Money can arrive while the person is elsewhere, at the faucet for one. Looks again when they come back. */
  async function fresh() {
    if (!v || busy || document.hidden) return;
    const seen = () => [v.balance, v.available, v.dailyLimit, v.frozen, v.opened, coins].join(), before = seen();
    await load().catch(() => {});
    if (busy || seen() === before) return;
    const at = el.contains(document.activeElement) && document.activeElement.name; draw();
    if (at) el.querySelector(`[name="${at}"]`)?.focus();
  }
  /** What was done from this computer. The network's own server only looks back a few minutes, so it is kept here. */
  const kept = () => `past:${me}`;
  const did = (what, hash) => { past = [{ ...what, hash, at: Date.now() }, ...past].slice(0, 30); if (!demo) store.set(kept(), past); };
  const amount = (s) => { try { const n = parseEther(String(s).trim().replace(",", ".")); return n > 0n ? n : null; } catch { return null; } };

  function link() {
    if (!pair) { pair = newPair(); store.set("pair", pair); }
    relay?.close(); relay = connect(pair, onMessage); relay.send({ k: "who" }).catch(() => {});
  }
  async function onMessage(m) {
    if (m?.k === "hello" && /^0x[0-9a-f]{2624}$/.test(m.pk)) { const first = phonePk !== m.pk; phonePk = m.pk; if (first) draw(); if (wait) relay.send({ k: "ask", r: wait.r }).catch(() => {}); }
    if (m?.k === "freeze") return frozenByPhone(m);
    if (!wait || m?.rid !== wait.r.rid) return;
    const w = wait; clearTimeout(glow);
    if (m.k === "no") { stop(); endMove(); note = why(m.why === "OtherOwner" ? "OtherOwner" : "Rejected"); return draw(); }
    if (m.k === "yes" && /^0x[0-9a-f]{4840}$/.test(m.sig)) { stop(); signed = true; relay.send({ k: "cancel", rid: m.rid }).catch(() => {}); await run(t("Confirm in your wallet", "Cüzdanından onayla"), () => w.then(m.sig), w.ok, w.what); }
  }
  const stop = () => { clearTimeout(again); wait = null; };
  /** The phone signed a freeze by itself; this wallet sends it. */
  function frozenByPhone(m) {
    if (m.owner !== me || !v?.opened || v.frozen || typeof m.id !== "bigint" || typeof m.deadline !== "bigint" || !/^0x[0-9a-f]{4840}$/.test(m.sig)) return;
    if (busy) return void setTimeout(() => frozenByPhone(m), 1500);
    run(t("Your phone wants to freeze the vault. Confirm in your wallet", "Telefonun kasayı dondurmak istiyor. Cüzdanından onayla"), () => chain.send("freezeByPhone", [me, m.id, m.deadline, m.sig]), t("Frozen from the phone. Every payment now needs it.", "Telefondan donduruldu. Artık her ödeme telefon istiyor."), { k: "freeze" });
  }

  // Moving to a new phone: the new one signs first, then the old one, over the same words. Both show the code of the
  // new key, so this computer cannot slip in a key of its own.
  function endMove() { if (!move) return; if (move.r) move.relay.send({ k: "cancel", rid: move.r.rid }).catch(() => {}); const r = move.relay; move = null; setTimeout(() => r.close(), 1500); }
  function onNewPhone(m) {
    if (!move || move.sig) return;
    if (m?.k === "hello" && /^0x[0-9a-f]{2624}$/.test(m.pk)) {
      if (m.pk === phonePk) { endMove(); note = t("That is the phone that already protects the vault.", "Bu, kasayı zaten koruyan telefon."); return draw(); }
      if (move.pk !== m.pk) Object.assign(move, { pk: m.pk, r: { kind: "ChangePhone", owner: me, phoneKeyHash: keccak256(m.pk), id: newId(), deadline: BigInt(Math.floor(Date.now() / 1000) + 1800), rid: newId().toString(36) } });
      move.relay.send({ k: "ask", r: move.r }).catch(() => {}); return draw();
    }
    if (!move.r || m?.rid !== move.r.rid) return;
    if (m.k === "no") { endMove(); note = why(m.why === "OtherOwner" ? "OtherOwner" : "Kept"); return draw(); }
    if (m.k === "yes" && /^0x[0-9a-f]{4840}$/.test(m.sig)) {
      move.sig = m.sig; const { pk, sig, r, pair: next } = move, { kind, phoneKeyHash, id, deadline } = r;
      ask({ kind, phoneKeyHash, id, deadline }, async (old) => {
        const hash = await chain.send("changePhone", [me, pk, sig, id, deadline, "0x", old]);
        move.relay.close(); move = null; pair = next; store.set("pair", pair); phonePk = pk; link(); return hash;
      }, t("The new phone is the key now. The old one no longer opens anything.", "Artık anahtar yeni telefon. Eskisi hiçbir şey açamaz."), { k: "phone" });
    }
  }
  /** Asks the phone; `then` gets its signature. */
  function ask(r, then, ok, what) {
    wait = { r: { ...r, rid: newId().toString(36), owner: me }, then, ok, what }; note = "";
    const post = () => relay.send({ k: "ask", r: wait.r }).catch(() => { stop(); endMove(); note = why("Offline"); draw(); });
    post(); again = setTimeout(() => { stop(); endMove(); note = why("Late"); draw(); }, 6e5); draw();
  }
  async function run(label, f, ok, what) {
    busy = label; note = ""; draw();
    try { const hash = await f(); did(what, hash); await load(); draft = demo ? { to: draft.to } : {}; form = "send"; note = ok + (hash ? ` <a href="${esc(net.explorer)}/tx/${esc(hash)}" target="_blank" rel="noopener">${t("See the transaction", "İşlemi gör")}</a>` : ""); }
    catch (e) { signed = false; endMove(); note = why(reasonOf(e)); await load().catch(() => {}); }
    busy = ""; if (signed) glow = setTimeout(() => { signed = false; scene(); }, 2200); draw(); // the light stays a moment, then the dial goes back
  }
  const soon = () => ({ id: newId(), deadline: BigInt(Math.floor(Date.now() / 1000) + 600) });

  const submit = {
    open(f) {
      const limit = amount(f.get("limit")) ?? (f.get("limit").trim() === "0" ? 0n : null), first = amount(f.get("first"));
      if (limit === null || !first) return t("Enter both amounts.", "İki tutarı da yaz.");
      ask({ kind: "Open", dailyLimit: limit }, (sig) => chain.send("open", [phonePk, limit, sig], first), t("Your vault is open.", "Kasan açıldı."), { k: "open", n: q(first) });
    },
    send(f) {
      const to = f.get("to").trim(), n = amount(f.get("amount"));
      if (!isAddress(to)) return t("That is not a valid address.", "Bu geçerli bir adres değil.");
      if (!n) return t("Enter an amount above zero.", "Sıfırdan büyük bir tutar yaz.");
      if (n > v.balance) return why("BadAmount");
      const a = getAddress(to), sent = `${q(n)} QMS ${t("sent.", "gönderildi.")}`;
      if (n <= v.available) return void run(t("Confirm in your wallet", "Cüzdanından onayla"), () => chain.send("spend", [a, n]), sent, { k: "sent", n: q(n), to: a });
      if (!phonePk) return t("Connect your phone first.", "Önce telefonunu bağla.");
      const s = soon(); ask({ kind: "Withdraw", to: a, amount: n, ...s }, (sig) => chain.send("withdraw", [me, a, n, s.id, s.deadline, "0x", sig]), sent, { k: "both", n: q(n), to: a });
    },
    add(f) { const n = amount(f.get("amount")); if (!n) return t("Enter an amount above zero.", "Sıfırdan büyük bir tutar yaz."); run(t("Confirm in your wallet", "Cüzdanından onayla"), () => chain.send("deposit", [me], n), `${q(n)} QMS ${t("added.", "eklendi.")}`, { k: "add", n: q(n) }); },
    limit(f) {
      const raw = f.get("amount").trim(), n = raw === "0" ? 0n : amount(raw), ok = t("Limit changed.", "Sınır değişti.");
      if (n === null) return t("Enter an amount.", "Bir tutar yaz."); if (n === v.dailyLimit) return t("That is already the limit.", "Sınır zaten bu.");
      if (n < v.dailyLimit) return void run(t("Confirm in your wallet", "Cüzdanından onayla"), () => chain.send("lowerLimit", [n]), ok, { k: "limit", n: q(n) });
      if (!phonePk) return t("Connect your phone first.", "Önce telefonunu bağla.");
      const s = soon(); ask({ kind: "RaiseLimit", dailyLimit: n, ...s }, (sig) => chain.send("raiseLimit", [me, n, s.id, s.deadline, "0x", sig]), ok, { k: "limit", n: q(n) });
    },
  };
  const acts = {
    async connect() { try { me = getAddress(await chain.connect()); past = (!demo && store.get(kept())) || []; await load(); link(); } catch (e) { note = why(reasonOf(e)); } },
    send() { form = "send"; note = ""; }, add() { form = "add"; note = ""; }, limit() { form = "limit"; note = ""; },
    cancel() { relay.send({ k: "cancel", rid: wait.r.rid }).catch(() => {}); stop(); endMove(); note = t("Request cancelled.", "İstekten vazgeçildi."); },
    freeze() { run(t("Confirm in your wallet", "Cüzdanından onayla"), () => chain.send("freeze", []), t("Frozen. Every payment now needs the phone.", "Donduruldu. Artık her ödeme telefon istiyor."), { k: "freeze" }); },
    thaw() { if (!phonePk) return (note = t("Connect your phone first.", "Önce telefonunu bağla.")); const s = soon(); ask({ kind: "Unfreeze", ...s }, (sig) => chain.send("unfreeze", [me, s.id, s.deadline, "0x", sig]), t("The vault is open for small payments again.", "Kasa küçük ödemelere yeniden açık."), { k: "thaw" }); },
    move() { note = ""; move = { pair: newPair() }; move.relay = connect(move.pair, onNewPhone); move.relay.send({ k: "who" }).catch(() => {}); },
    unmove() { endMove(); note = t("Your old phone is still the key.", "Anahtar hâlâ eski telefonun."); },
    repair() { pair = newPair(); store.set("pair", pair); phonePk = null; link(); },
  };

  const field = (name, label, extra = "") => `<label class="field">${label}<input name="${name}" value="${esc(draft[name] ?? "")}" autocomplete="off" ${extra}></label>`;
  const num = 'inputmode="decimal" required';
  const history = () => {
    const name = { open: t("Opened", "Açıldı"), sent: t("Sent", "Gönderildi"), both: t("Sent, phone approved", "Gönderildi, telefon onayladı"), add: t("Added", "Eklendi"), limit: t("New limit", "Yeni sınır"), freeze: t("Frozen", "Donduruldu"), thaw: t("Unfrozen", "Donma çözüldü"), phone: t("New phone", "Yeni telefon") };
    const when = (at) => new Date(at).toLocaleString(document.documentElement.lang, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
    const row = (p) => `<li><span><b>${name[p.k]}</b>${p.to ? ` <code>${esc(p.to.slice(0, 6))}…${esc(p.to.slice(-4))}</code>` : ""}<br><small>${when(p.at)}</small></span><span>${p.n ? `${esc(p.n)} QMS` : ""}${p.hash ? ` <a href="${esc(net.explorer)}/tx/${esc(p.hash)}" target="_blank" rel="noopener">${t("See", "Gör")}</a>` : ""}</span></li>`;
    return past.length ? `<div class="past"><h3>${t("Done from this computer", "Bu bilgisayardan yapılanlar")}</h3><ul class="log">${past.slice(0, 5).map(row).join("")}</ul></div>` : "";
  };
  const left = () => {
    if (!me) return `<h2>${t("Your vault opens with two keys", "Kasan iki anahtarla açılır")}</h2><p>${t("Start with the wallet you already use.", "Zaten kullandığın cüzdanla başla.")}</p><div><button class="main" data-a="connect">${t("Connect wallet", "Cüzdanı bağla")}</button></div>`;
    if (!v.opened) return `<h2>${phonePk ? t("Set the daily allowance", "Günlük harçlığı belirle") : t("Now connect your phone", "Şimdi telefonunu bağla")}</h2>${phonePk
      ? `<form data-f="open">${field("limit", t("Without the phone, at most (QMS a day)", "Telefon olmadan en fazla (günde QMS)"), num)}${field("first", t("Put into the vault now (QMS)", "Kasaya şimdi konacak (QMS)"), num)}<p>${t("In your wallet", "Cüzdanında")}: ${q(coins)} QMS.${coins < parseEther("0.01") ? ` <a href="${esc(net.faucet)}" target="_blank" rel="noopener">${t("Get free test coins", "Bedava test parası al")}</a>` : ""}</p><p class="err" role="alert"></p><div><button class="main" ${wait || busy ? "disabled" : ""}>${t("Open the vault", "Kasayı aç")}</button></div></form>`
      : `<p>${t("Scan the code with your phone's camera and create the second key there.", "Kodu telefonunun kamerasıyla okut ve ikinci anahtarı orada oluştur.")}</p>`}`;
    const used = v.dailyLimit > v.available ? v.dailyLimit - v.available : 0n, pct = v.dailyLimit ? Number((used * 100n) / v.dailyLimit) : 100, off = wait || busy ? "disabled" : "";
    return `<div class="big">${q(v.balance)} <small>QMS</small></div>
      <div><div class="row"><b>${v.frozen ? t("Frozen: every payment needs the phone", "Donmuş: her ödeme telefon ister") : t("Left today without the phone", "Bugün telefonsuz kalan")}</b><b>${v.frozen ? "" : `${q(v.available)} / ${q(v.dailyLimit)} QMS`}</b></div><div class="bar"><i style="width:${v.frozen ? 0 : 100 - pct}%"></i></div></div>
      ${form === "send" ? `<form data-f="send">${field("to", t("Recipient", "Alıcı"), 'class="mono" spellcheck="false" placeholder="0x…" required')}${field("amount", t("Amount (QMS)", "Tutar (QMS)"), num)}<p class="err" role="alert"></p><div><button class="main" ${off}>${t("Send", "Gönder")}</button></div></form>`
        : form === "add" ? `<form data-f="add">${field("amount", t("Add to the vault (QMS)", "Kasaya ekle (QMS)"), num)}<p class="err" role="alert"></p><div><button class="main" ${off}>${t("Add money", "Para ekle")}</button></div></form>`
        : `<form data-f="limit">${field("amount", t("New daily allowance (QMS)", "Yeni günlük harçlık (QMS)"), num)}<p>${t("Lowering it takes your wallet. Raising it also takes the phone.", "Düşürmek için cüzdanın yeter. Yükseltmek için telefon da gerekir.")}</p><p class="err" role="alert"></p><div><button class="main" ${off}>${t("Change the limit", "Sınırı değiştir")}</button></div></form>`}
      <div class="acts">${form !== "send" ? `<button class="text" data-a="send">${t("Send", "Gönder")}</button>` : ""}${form !== "add" ? `<button class="text" data-a="add">${t("Add money", "Para ekle")}</button>` : ""}${form !== "limit" ? `<button class="text" data-a="limit">${t("Change the limit", "Sınırı değiştir")}</button>` : ""}<button class="text" data-a="${v.frozen ? "thaw" : "freeze"}" ${off}>${v.frozen ? t("Unfreeze", "Donmayı çöz") : t("Freeze the vault", "Kasayı dondur")}</button></div>${history()}`;
  };
  const right = () => {
    const say = note ? `<p class="state" role="status">${note}</p>` : "";
    if (!me) return say;
    if (busy) return `<h2>${busy}</h2><p>${t("Then wait a few seconds for the network.", "Sonra ağ için birkaç saniye bekle.")}</p>`;
    if (move && !move.sig) return move.pk
      ? `<h2>${t("Approve on the new phone", "Yeni telefondan onayla")}</h2><p>${t("Keep the old one at hand. It will ask next and must show the same code.", "Eskisi elinin altında olsun. Sıra ona gelecek ve aynı kodu göstermeli.")}</p><div><button class="soft" data-a="unmove">${t("Cancel", "Vazgeç")}</button></div>`
      : `<h2>${t("Scan with the new phone", "Yeni telefonla okut")}</h2><div class="qr">${qr(pairUrl(move.pair))}</div><p>${t("Then create a new key there. You need the old phone too, right after.", "Sonra orada yeni bir anahtar oluştur. Hemen ardından eski telefon da gerekecek.")}</p><div><button class="soft" data-a="unmove">${t("Cancel", "Vazgeç")}</button></div>`;
    if (wait && move) return `<h2>${t("Now the old phone", "Şimdi eski telefon")}</h2><p>${t("Approve there only if both phones show the same code.", "Yalnızca iki telefonda da aynı kod yazıyorsa onayla.")}</p><div><button class="soft" data-a="cancel">${t("Cancel", "Vazgeç")}</button></div>`;
    if (wait) return `<h2>${t("Look at your phone", "Telefonuna bak")}</h2><p>${t("It is asking you to approve. The request runs out in 10 minutes.", "Onayını istiyor. İsteğin süresi 10 dakikada dolar.")}</p><div><button class="soft" data-a="cancel">${t("Cancel", "Vazgeç")}</button></div>`;
    if (phonePk) return `${say}<h2>${t("Phone connected", "Telefon bağlı")}</h2><p>${t("Anything over the allowance is shown there first.", "Harçlığı aşan her şey önce orada görünür.")}</p>${demo ? "" : `<div class="acts">${v.opened ? `<button class="text" data-a="move">${t("Move to a new phone", "Yeni telefona geç")}</button>` : ""}<button class="text" data-a="repair">${t("Connect again", "Yeniden bağla")}</button></div>`}`;
    return `${say}<h2>${t("Scan with your phone", "Telefonunla okut")}</h2>${qr ? `<div class="qr">${qr(pairUrl(pair))}</div><p>${t("The code holds the key to this connection. Do not share a picture of it.", "Kod bu bağlantının anahtarını taşır. Resmini kimseyle paylaşma.")}</p>` : ""}`;
  };
  /** The dial says how the vault stands: quiet, waiting for the phone, open for this one payment, or frozen shut. */
  function scene() {
    const r = wait?.r ?? move?.r, code = me && !busy && qr && (move ? !move.pk : !wait && !phonePk); R.stage.hidden = !!code; if (code) return;
    if (signed) return R.way.mode("open");
    if (r) { const x = r.amount ?? r.dailyLimit; R.way.show(x !== undefined ? number(q(x), r.amount ? "QMS" : t("QMS a day", "QMS / gün")) : { Unfreeze: ICE, ChangePhone: PHONE }[r.kind] ?? MARK); return R.way.mode("wait"); }
    if (v?.frozen) { R.way.show(ICE); return R.way.mode("open", { cold: true }); }
    R.way.show(MARK); R.way.mode("rest", { live: !!phonePk });
  }
  function draw() { R.l.innerHTML = top + left(); R.say.innerHTML = right(); scene(); }
  el.addEventListener("click", async (e) => { const a = e.target.closest("[data-a]")?.dataset.a; if (a) { await acts[a](); draw(); } });
  el.addEventListener("input", (e) => { draft[e.target.name] = e.target.value; });
  el.addEventListener("submit", (e) => { e.preventDefault(); const bad = submit[e.target.dataset.f](new FormData(e.target)); if (bad) e.target.querySelector(".err").textContent = bad; });
  addEventListener("lang", draw); addEventListener("focus", fresh); document.addEventListener("visibilitychange", fresh); draw();
  return { connect: () => acts.connect().then(draw), fill(f, d) { form = f; draft = { ...d }; draw(); }, submit: () => el.querySelector("form")?.requestSubmit(), get state() { return v; } };
}
