// A vault whose wallet key is public. Every attempt here is put to the real contract as the real owner: would you let
// this through? The answer comes back from the network, so nobody needs coins, or a wallet, to try.
import { bytesToHex, createPublicClient, formatEther, http, keccak256 } from "viem";
import { brand } from "./brand.js";
import { abi, reasonOf } from "./chain.js";
import { digest, esc, keyOf, net, newId, random, sign, t } from "./core.js";
import { dial } from "./dial.js";
import { langSwitch, pageWords } from "./lang.js";
import { openVault } from "./open-vault.js";
import { MARK, number } from "./signs.js";

const $ = (i) => document.getElementById(i), { key, owner } = openVault;
const pub = createPublicClient({ transport: http(net.rpc) }), where = { chainId: net.id, vault: net.vault };
let v = null, busy = "", copied = false; const answers = {};
const box = document.querySelector(".rob"), way = dial(box.querySelector(".sun"), { quiet: true }); box.querySelector(".stage").append(way.set); way.here();

const fresh = () => ({ id: newId(), deadline: BigInt(Math.floor(Date.now() / 1000) + 600) });
const stranger = () => { const k = keyOf(random(32)); return { pk: bytesToHex(k.publicKey), sign: (hash) => sign(hash, k.secretKey) }; };
const to = "0x" + bytesToHex(random(20)).slice(2); // the thief's empty pocket
const tries = {
  spend: () => ["spend", [to, v.balance]],
  forge: () => { const s = stranger(), m = { owner, to, amount: v.balance, ...fresh() }; return ["withdraw", [owner, to, m.amount, m.id, m.deadline, "0x", s.sign(digest("Withdraw", m, where))]]; },
  swap: () => { const s = stranger(), m = { owner, phoneKeyHash: keccak256(s.pk), ...fresh() }, sig = s.sign(digest("ChangePhone", m, where)); return ["changePhone", [owner, s.pk, sig, m.id, m.deadline, "0x", sig]]; },
};
const label = () => ({
  spend: [t("Send it with the key", "Anahtarla gönder"), t("The key alone, the whole balance.", "Yalnızca anahtar, paranın tamamı.")],
  forge: [t("Fake the phone’s signature", "Telefonun imzasını taklit et"), t("A signature from another phone key.", "Başka bir telefon anahtarından imza.")],
  swap: [t("Put in your own phone", "Kendi telefonunu tak"), t("Replace the second key with yours.", "İkinci anahtarı seninkiyle değiştir.")],
});
const said = (r) => ({ NeedsPhone: t("Refused. The phone has to sign.", "Reddedildi. Telefonun imzalaması gerek."), BadPhoneSignature: t("Refused. That is not the phone’s signature.", "Reddedildi. Bu imza o telefonun değil."), IsFrozen: t("Refused. Somebody froze the vault.", "Reddedildi. Biri kasayı dondurmuş."), BadAmount: t("The vault is empty.", "Kasa boş.") })[r]
  ?? t("The network did not answer. Try again.", "Ağdan yanıt gelmedi. Yeniden dene.");

async function load() {
  const [, frozen, balance] = await pub.readContract({ address: net.vault, abi, functionName: "vaultOf", args: [owner] });
  const changed = !v || v.balance !== balance || v.frozen !== frozen; v = { frozen, balance }; if (changed) draw();
}
async function attempt(k) {
  busy = k; delete answers[k]; draw();
  try {
    if (!v) await load();
    await new Promise((r) => setTimeout(r, 30)); // let the button change before the key is made
    const [functionName, args] = tries[k](), blockNumber = await pub.getBlockNumber();
    try { await pub.simulateContract({ address: net.vault, abi, functionName, args, account: owner, blockNumber }); answers[k] = { open: true }; }
    catch (e) { answers[k] = { why: reasonOf(e), blockNumber }; }
  } catch { answers[k] = { why: "Unknown" }; }
  busy = ""; draw();
  if (answers[k].why !== "Unknown" && !answers[k].open) way.refuse(); // it gives a little and falls back
}
function draw() {
  const sum = v && esc((+formatEther(v.balance)).toLocaleString(document.documentElement.lang, { maximumFractionDigits: 4 }));
  $("still").innerHTML = `<b id="money">${v ? `${sum} QMS` : "…"}</b> ${!v ? t("Asking the network.", "Ağa soruluyor.") : v.balance ? t("in test coins, still in the vault.", "test parası, hâlâ kasada.") : t("The vault is empty.", "Kasa boş.")}`;
  way.show(v ? number(sum, "QMS") : MARK); way.mode(Object.values(answers).some((a) => a.open) ? "open" : v?.frozen ? "open" : busy ? "wait" : "hold", { cold: v?.frozen });
  $("copy").textContent = copied ? t("Copied", "Kopyalandı") : t("Copy the key", "Anahtarı kopyala");
  $("tries").innerHTML = Object.entries(label()).map(([k, [name, how]]) => { const a = answers[k];
    return `<li><button type="button" data-k="${k}" ${busy ? "disabled" : ""}><span>${name}</span><span>${busy === k ? t("Asking", "Soruluyor") : a ? t("Again", "Tekrar") : t("Try", "Dene")}</span></button>
      <p role="status">${!a ? how : a.open ? t("It went through! Please tell us how: x.com/erhnyasar", "Geçti! Nasıl yaptığını bize yaz: x.com/erhnyasar") : `<b>${said(a.why)}</b>${a.blockNumber ? ` <code>${esc(a.why)}, ${t("block", "blok")} ${a.blockNumber}</code>` : ""}`}</p></li>`; }).join("");
}

for (const e of document.querySelectorAll(".mark")) e.innerHTML = brand("./");
$("key").innerHTML = key.slice(2).match(/.{16}/g).map((q) => `<span>${q}</span>`).join("");
$("copy").onclick = () => navigator.clipboard?.writeText(key).then(() => { copied = true; draw(); setTimeout(() => { copied = false; draw(); }, 2000); }, () => getSelection().selectAllChildren($("key")));
$("tries").onclick = (e) => { const k = e.target.closest("[data-k]")?.dataset.k; if (k && !busy) attempt(k); };
for (const [i, x] of Object.entries({ contract: net.vault, wallet: owner, rpc: net.rpc, chain: net.id })) $(i).textContent = x;
$("contract").href = `${net.explorer}/address/${net.vault}`; $("wallet").href = `${net.explorer}/address/${owner}`; $("proof").href = `${net.explorer}/tx/${openVault.proof}`;
langSwitch($("lang")); pageWords(); addEventListener("lang", draw); draw();
const watch = () => { if (!document.hidden) load().catch(() => {}); }; watch(); setInterval(watch, 15_000); document.addEventListener("visibilitychange", watch);
