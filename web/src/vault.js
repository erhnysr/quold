// The computer side: shows the vault, spends small amounts alone and asks the phone for everything else.
import { formatEther, getAddress, isAddress, parseEther } from "viem";
import { esc, net, newId, newPair, store, t } from "./core.js";
import { reasonOf } from "./chain.js";

const why = (r) => ({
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
  Late: t("The phone did not answer in 10 minutes. Nothing left the vault.", "Telefon 10 dakika içinde yanıt vermedi. Kasadan para çıkmadı."),
  Offline: t("No connection to the phone. Try again.", "Telefona bağlanılamıyor. Tekrar dene."),
})[r] ?? t("It did not go through. Nothing changed.", "İşlem gerçekleşmedi. Hiçbir şey değişmedi.");

export function mountVault(el, { chain, connect, pairUrl, demo = false, qr }) {
  let me, v, coins = 0n, pair = demo || store.get("pair"), relay, phonePk, wait = null, busy = "", note = "", form = "send", draft = {}, again;

  const q = (x) => esc((+formatEther(x)).toLocaleString(document.documentElement.lang, { maximumFractionDigits: 4 }));
  const load = async () => { [v, coins] = await Promise.all([chain.vaultOf(me), chain.walletBalance(me)]); };
  const amount = (s) => { try { const n = parseEther(String(s).trim().replace(",", ".")); return n > 0n ? n : null; } catch { return null; } };

  function link() {
    if (!pair) { pair = newPair(); store.set("pair", pair); }
    relay?.close(); relay = connect(pair, onMessage); relay.send({ k: "who" }).catch(() => {});
  }
  async function onMessage(m) {
    if (m?.k === "hello" && /^0x[0-9a-f]{2624}$/.test(m.pk)) { const first = phonePk !== m.pk; phonePk = m.pk; if (first) draw(); if (wait) relay.send({ k: "ask", r: wait.r }).catch(() => {}); }
    if (!wait || m?.rid !== wait.r.rid) return;
    const w = wait;
    if (m.k === "no") { stop(); note = why(m.why === "OtherOwner" ? "OtherOwner" : "Rejected"); return draw(); }
    if (m.k === "yes" && /^0x[0-9a-f]{4840}$/.test(m.sig)) { stop(); await run(t("Confirm in your wallet", "Cüzdanından onayla"), () => w.then(m.sig), w.ok); }
  }
  const stop = () => { clearTimeout(again); wait = null; };
  /** Asks the phone; `then` gets its signature. */
  function ask(r, then, ok) {
    wait = { r: { ...r, rid: newId().toString(36), owner: me }, then, ok }; note = "";
    const post = () => relay.send({ k: "ask", r: wait.r }).catch(() => { stop(); note = why("Offline"); draw(); });
    post(); again = setTimeout(() => { stop(); note = why("Late"); draw(); }, 6e5); draw();
  }
  async function run(label, f, ok) {
    busy = label; note = ""; draw();
    try { const hash = await f(); await load(); draft = {}; form = "send"; note = ok + (hash ? ` <a href="${esc(net.explorer)}/tx/${esc(hash)}" target="_blank" rel="noopener">${t("See the transaction", "İşlemi gör")}</a>` : ""); }
    catch (e) { note = why(reasonOf(e)); await load().catch(() => {}); }
    busy = ""; draw();
  }
  const soon = () => ({ id: newId(), deadline: BigInt(Math.floor(Date.now() / 1000) + 600) });

  const submit = {
    open(f) {
      const limit = amount(f.get("limit")) ?? (f.get("limit").trim() === "0" ? 0n : null), first = amount(f.get("first"));
      if (limit === null || !first) return t("Enter both amounts.", "İki tutarı da yaz.");
      ask({ kind: "Open", dailyLimit: limit }, (sig) => chain.send("open", [phonePk, limit, sig], first), t("Your vault is open.", "Kasan açıldı."));
    },
    send(f) {
      const to = f.get("to").trim(), n = amount(f.get("amount"));
      if (!isAddress(to)) return t("That is not a valid address.", "Bu geçerli bir adres değil.");
      if (!n) return t("Enter an amount above zero.", "Sıfırdan büyük bir tutar yaz.");
      if (n > v.balance) return why("BadAmount");
      const a = getAddress(to), sent = `${q(n)} QMS ${t("sent.", "gönderildi.")}`;
      if (n <= v.available) return void run(t("Confirm in your wallet", "Cüzdanından onayla"), () => chain.send("spend", [a, n]), sent);
      if (!phonePk) return t("Connect your phone first.", "Önce telefonunu bağla.");
      const s = soon(); ask({ kind: "Withdraw", to: a, amount: n, ...s }, (sig) => chain.send("withdraw", [me, a, n, s.id, s.deadline, "0x", sig]), sent);
    },
    add(f) { const n = amount(f.get("amount")); if (!n) return t("Enter an amount above zero.", "Sıfırdan büyük bir tutar yaz."); run(t("Confirm in your wallet", "Cüzdanından onayla"), () => chain.send("deposit", [me], n), `${q(n)} QMS ${t("added.", "eklendi.")}`); },
    limit(f) {
      const raw = f.get("amount").trim(), n = raw === "0" ? 0n : amount(raw), ok = t("Limit changed.", "Sınır değişti.");
      if (n === null) return t("Enter an amount.", "Bir tutar yaz."); if (n === v.dailyLimit) return t("That is already the limit.", "Sınır zaten bu.");
      if (n < v.dailyLimit) return void run(t("Confirm in your wallet", "Cüzdanından onayla"), () => chain.send("lowerLimit", [n]), ok);
      if (!phonePk) return t("Connect your phone first.", "Önce telefonunu bağla.");
      const s = soon(); ask({ kind: "RaiseLimit", dailyLimit: n, ...s }, (sig) => chain.send("raiseLimit", [me, n, s.id, s.deadline, "0x", sig]), ok);
    },
  };
  const acts = {
    async connect() { try { me = getAddress(await chain.connect()); await load(); link(); } catch (e) { note = why(reasonOf(e)); } },
    send() { form = "send"; note = ""; }, add() { form = "add"; note = ""; }, limit() { form = "limit"; note = ""; },
    cancel() { relay.send({ k: "cancel", rid: wait.r.rid }).catch(() => {}); stop(); note = t("Request withdrawn.", "İstek geri çekildi."); },
    freeze() { run(t("Confirm in your wallet", "Cüzdanından onayla"), () => chain.send("freeze", []), t("Frozen. Every payment now needs the phone.", "Donduruldu. Artık her ödeme telefon istiyor.")); },
    thaw() { if (!phonePk) return (note = t("Connect your phone first.", "Önce telefonunu bağla.")); const s = soon(); ask({ kind: "Unfreeze", ...s }, (sig) => chain.send("unfreeze", [me, s.id, s.deadline, "0x", sig]), t("The vault is open for small payments again.", "Kasa küçük ödemelere yeniden açık.")); },
    repair() { pair = newPair(); store.set("pair", pair); phonePk = null; link(); },
  };

  const field = (name, label, extra = "") => `<label>${label}<input name="${name}" value="${esc(draft[name] ?? "")}" autocomplete="off" ${extra}></label>`;
  const num = 'inputmode="decimal" required';
  const left = () => {
    if (!me) return `<h2>${t("Your vault opens with two keys", "Kasan iki anahtarla açılır")}</h2><p>${t("Start with the wallet you already use.", "Zaten kullandığın cüzdanla başla.")}</p><div><button data-a="connect">${t("Connect wallet", "Cüzdanı bağla")}</button></div>`;
    if (!v.opened) return `<h2>${phonePk ? t("Set the daily allowance", "Günlük harçlığı belirle") : t("Now connect your phone", "Şimdi telefonunu bağla")}</h2>${phonePk
      ? `<form data-f="open">${field("limit", t("Without the phone, at most (QMS a day)", "Telefon olmadan en fazla (günde QMS)"), num)}${field("first", t("Put into the vault now (QMS)", "Kasaya şimdi konacak (QMS)"), num)}<p>${t("In your wallet", "Cüzdanında")}: ${q(coins)} QMS</p><p class="err" role="alert"></p><div><button ${wait || busy ? "disabled" : ""}>${t("Open the vault", "Kasayı aç")}</button></div></form>`
      : `<p>${t("Scan the code with your phone's camera and create the second key there.", "Kodu telefonunun kamerasıyla okut ve ikinci anahtarı orada oluştur.")}</p>`}`;
    const used = v.dailyLimit > v.available ? v.dailyLimit - v.available : 0n, pct = v.dailyLimit ? Number((used * 100n) / v.dailyLimit) : 100, off = wait || busy ? "disabled" : "";
    return `<div class="big">${q(v.balance)} <small>QMS</small></div>
      <div><div class="row"><b>${v.frozen ? t("Frozen: every payment needs the phone", "Donmuş: her ödeme telefon ister") : t("Left today without the phone", "Bugün telefonsuz kalan")}</b><b>${v.frozen ? "" : `${q(v.available)} / ${q(v.dailyLimit)} QMS`}</b></div><div class="bar"><i style="width:${v.frozen ? 0 : 100 - pct}%"></i></div></div>
      ${form === "send" ? `<form data-f="send">${field("to", t("Recipient", "Alıcı"), 'class="mono" spellcheck="false" placeholder="0x…" required')}${field("amount", t("Amount (QMS)", "Tutar (QMS)"), num)}<p class="err" role="alert"></p><div><button ${off}>${t("Send", "Gönder")}</button></div></form>`
        : form === "add" ? `<form data-f="add">${field("amount", t("Add to the vault (QMS)", "Kasaya ekle (QMS)"), num)}<p class="err" role="alert"></p><div><button ${off}>${t("Add money", "Para ekle")}</button></div></form>`
        : `<form data-f="limit">${field("amount", t("New daily allowance (QMS)", "Yeni günlük harçlık (QMS)"), num)}<p>${t("Lowering it takes your wallet. Raising it also takes the phone.", "Düşürmek için cüzdanın yeter. Yükseltmek için telefon da gerekir.")}</p><p class="err" role="alert"></p><div><button ${off}>${t("Change the limit", "Sınırı değiştir")}</button></div></form>`}
      <div class="acts">${form !== "send" ? `<button class="text" data-a="send">${t("Send", "Gönder")}</button>` : ""}${form !== "add" ? `<button class="text" data-a="add">${t("Add money", "Para ekle")}</button>` : ""}${form !== "limit" ? `<button class="text" data-a="limit">${t("Change the limit", "Sınırı değiştir")}</button>` : ""}<button class="text" data-a="${v.frozen ? "thaw" : "freeze"}" ${off}>${v.frozen ? t("Unfreeze", "Donmayı çöz") : t("Freeze the vault", "Kasayı dondur")}</button></div>`;
  };
  const right = () => {
    const say = note ? `<p class="state" role="status">${note}</p>` : "";
    if (!me) return say;
    if (busy) return `<h2>${busy}</h2><p>${t("Then wait a few seconds for the network.", "Sonra ağ için birkaç saniye bekle.")}</p>`;
    if (wait) return `<h2>${t("Look at your phone", "Telefonuna bak")}</h2><p>${t("It is asking you to approve. The request runs out in 10 minutes.", "Onayını istiyor. İsteğin süresi 10 dakikada dolar.")}</p><div><button class="ghost" data-a="cancel">${t("Withdraw the request", "İsteği geri çek")}</button></div>`;
    if (phonePk) return `${say}<h2>${t("Phone connected", "Telefon bağlı")}</h2><p>${t("Anything over the allowance is shown there first.", "Harçlığı aşan her şey önce orada görünür.")}</p>${demo ? "" : `<div><button class="text" data-a="repair">${t("Connect again", "Yeniden bağla")}</button></div>`}`;
    return `${say}<h2>${t("Scan with your phone", "Telefonunla okut")}</h2>${qr ? `<div class="qr">${qr(pairUrl(pair))}</div><p>${t("The code holds the key to this connection. Do not share a picture of it.", "Kod bu bağlantının anahtarını taşır. Resmini kimseyle paylaşma.")}</p>` : ""}`;
  };
  function draw() { el.innerHTML = `<div class="vault ${wait || !phonePk ? "apart" : ""}"><div class="l">${left()}</div><div class="r">${right()}</div></div>`; }
  el.addEventListener("click", async (e) => { const a = e.target.closest("[data-a]")?.dataset.a; if (a) { await acts[a](); draw(); } });
  el.addEventListener("input", (e) => { draft[e.target.name] = e.target.value; });
  el.addEventListener("submit", (e) => { e.preventDefault(); const bad = submit[e.target.dataset.f](new FormData(e.target)); if (bad) e.target.querySelector(".err").textContent = bad; });
  addEventListener("lang", draw); draw();
  return { connect: () => acts.connect().then(draw), fill(f, d) { form = f; draft = { ...d }; draw(); }, submit: () => el.querySelector("form")?.requestSubmit(), get state() { return v; } };
}
