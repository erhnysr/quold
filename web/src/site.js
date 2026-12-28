import { parseEther } from "viem";
import { brand } from "./brand.js";
import { demoChain } from "./chain.js";
import { net, newPair, t } from "./core.js";
import { langSwitch, pageWords } from "./lang.js";
import { openVault } from "./open-vault.js";
import { mountPhone } from "./phone.js";
import { pageRelay } from "./relay.js";
import { mountVault } from "./vault.js";

const $ = (i) => document.getElementById(i), calm = matchMedia("(prefers-reduced-motion:reduce)");
const ease = (x) => x * x * (3 - 2 * x), clamp = (x) => Math.max(0, Math.min(1, x));

// ---- words
pageWords();
let joined = false, broken = false;
const say = () => {
  $("w1").textContent = joined ? t("Two", "İki") : t("One", "Tek"); $("w2").textContent = joined ? t("will do", "yeter") : t("won’t do", "yetmez");
  $("w3").textContent = t(joined ? "keys" : "key", "anahtar");
  $("lock").querySelector(".lit>div>div>div").replaceChildren(...["header", "p", "h1"].map((q) => { const c = $("lock").querySelector(".l>" + q).cloneNode(true); if (q === "h1") { const d = document.createElement("div"); d.className = "big"; d.append(...c.childNodes); d.querySelectorAll("[id]").forEach((e) => e.removeAttribute("id")); return d; } if (q === "header") c.innerHTML = brand(); return c; }));
  $("join").textContent = joined ? t("Take it away", "Telefonu çıkar") : t("Add the phone", "Telefonu ekle");
  $("qh").textContent = broken ? t("Wallet broken, vault shut", "Cüzdan kırıldı, kasa kapalı") : t("A second key made for quantum", "Kuantuma karşı ikinci anahtar");
  $("qp").textContent = broken ? t("The phone half holds. Without its signature, nothing above the daily limit leaves.", "Telefon yarısı yerinde. O imza olmadan günlük sınırın üstünde para çıkmaz.")
    : t("Half of the lock is your wallet. The other half is an ML-DSA key on your phone, the NIST standard for signatures that quantum computers are not expected to break.", "Kilidin bir yarısı cüzdanın. Öbür yarısı telefonundaki ML-DSA anahtarı: kuantum bilgisayarların kırması beklenmeyen, NIST standardı bir imza.");
  $("break").textContent = broken ? t("Start over", "Başa dön") : t("Break the wallet", "Cüzdanı kır");
};
langSwitch($("lang")); addEventListener("lang", say); if (net.vault) { $("go").hidden = false; document.querySelectorAll(".contract").forEach((a) => { a.href = `${net.explorer}/address/${net.vault}`; }); } else document.querySelector("footer .contract").remove();
$("key").innerHTML = openVault.key.slice(2).match(/.{32}/g).map((r) => `<span>${r.match(/.{16}/g).map((q) => `<span>${q}</span>`).join("")}</span>`).join("");

// ---- the first screen is the lock: the halves meet, then light slides out of the seam. It runs on time, not on scroll,
// so it never waits for a finger: once by itself, on the first scroll if that comes sooner, and on the button.
{
  const box = $("lock"); let timer, played = false;
  const set = (on) => { played = true; box.classList.toggle("day", on); clearTimeout(timer); timer = setTimeout(() => { joined = on; say(); }, calm.matches ? 0 : 340); };
  const once = () => { if (!played && !calm.matches) set(true); };
  $("join").onclick = () => set(!box.classList.contains("day"));
  document.fonts.ready.then(() => setTimeout(once, 1600)); addEventListener("scroll", once, { passive: true, once: true });
}

// ---- a lock in square dots; the wallet half breaks, the phone half stays
{
  const box = $("quantum"), cv = box.querySelector("canvas"), x = cv.getContext("2d");
  let dots = [], W, H, cell, v = 0, to = 0, was, on = false;
  const paint = () => {
    x.clearRect(0, 0, W, H);
    for (const [a, b, s, left, dx, dy, wait] of dots) { const e = left ? ease(clamp((v - wait) / 0.65)) : 0, z = (left === null ? 0.2 : 0.3 + 0.62 * s) * cell * (1 - 0.62 * e);
      x.globalAlpha = left === null ? 0.5 : (0.35 + 0.65 * s) * (1 - 0.72 * e); x.fillStyle = left === null ? "#312566" : left ? "#fff" : "#957dff"; x.fillRect(a + (cell - z) / 2 + (dx || 0) * e, b + (cell - z) / 2 + (dy || 0) * e, z, z); }
    x.globalAlpha = 1;
  };
  const build = () => {
    W = box.clientWidth; H = box.clientHeight; const d = Math.min(devicePixelRatio, 2), tall = W <= 820; cv.width = W * d; cv.height = H * d; x.setTransform(d, 0, 0, d, 0, 0); cell = tall ? 7 : Math.max(8, Math.round(W / 140));
    const k = document.createElement("canvas"), nx = Math.ceil(W / cell), ny = Math.ceil(H / cell); k.width = nx; k.height = ny; const q = k.getContext("2d", { willReadFrequently: true });
    const S = tall ? Math.min(W * 0.76, H * 0.36) : Math.min(W * 0.4, H * 0.62), cx = (tall ? W * 0.5 : W * 0.74) / cell, top = (tall ? H - S * 1.3 - 12 : H * 0.5 - S * 0.62) / cell, s = S / cell;
    const sg = q.createLinearGradient(cx - s * 0.3, 0, cx + s * 0.3, 0); [[0, 0.55], [0.12, 1], [0.3, 0.5], [0.7, 0.5], [0.86, 1], [1, 0.4]].forEach(([p, g]) => sg.addColorStop(p, `rgb(${g * 255},${g * 255},${g * 255})`));
    q.strokeStyle = sg; q.lineWidth = s * 0.13; q.beginPath(); q.moveTo(cx - s * 0.27, top + s * 0.55); q.lineTo(cx - s * 0.27, top + s * 0.33); q.arc(cx, top + s * 0.33, s * 0.27, Math.PI, 0); q.lineTo(cx + s * 0.27, top + s * 0.55); q.stroke();
    const bg = q.createLinearGradient(cx - s * 0.5, top + s * 0.45, cx + s * 0.45, top + s * 1.25); bg.addColorStop(0, "#fff"); bg.addColorStop(0.45, "#b0b0b0"); bg.addColorStop(1, "#505050"); q.fillStyle = bg; q.fillRect(cx - s * 0.5, top + s * 0.48, s, s * 0.78); q.fillStyle = "#fff"; q.fillRect(cx - s * 0.5, top + s * 0.48, s, s * 0.035);
    q.fillStyle = "#000"; const w = Math.max(1.4, s * 0.026); q.fillRect(cx - w / 2, top, w, s * 0.72); q.fillRect(cx - w / 2, top + s * 0.72 - w / 2, s * 0.17, w); q.fillRect(cx + s * 0.17 - w, top + s * 0.72 - w / 2, w, s * 0.3); q.fillRect(cx - w / 2, top + s * 1.02 - w, s * 0.17, w); q.fillRect(cx - w / 2, top + s * 1.02 - w, w, s * 0.3);
    const p = q.getImageData(0, 0, nx, ny).data; dots = [];
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const g = p[(j * nx + i) * 4] / 255, tooth = i < cx + s * 0.17 - w / 2 && j > top + s * 0.72 && j < top + s * 1.02, a = Math.random() * 6.283, f = Math.random();
      if (g > 0.09) dots.push([i * cell, j * cell, g, i < cx || tooth, Math.cos(a) * (60 + f * W * 0.5) - W * 0.12, Math.sin(a) * (60 + f * H * 0.5), Math.random() * 0.35]); else if ((i * 7 + j * 13) % 5 === 0) dots.push([i * cell, j * cell, 0.12, null]); }
    paint();
  };
  const step = (n) => { v += Math.sign(to - v) * Math.min(Math.abs(to - v), Math.min(50, n - was) / 1300); was = n; paint(); if (v !== to) requestAnimationFrame(step); else on = false; };
  $("break").onclick = () => { broken = !broken; to = +broken; say(); if (calm.matches) { v = to; paint(); } else if (!on) { on = true; was = performance.now(); requestAnimationFrame(step); } };
  const ro = new ResizeObserver(build); ro.observe(box);
}
say();

// ---- the demo: the same vault and phone code as the product, on rules that run in this page
{
  const owner = "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed", friend = "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC", pair = newPair(), chain = demoChain(owner), wire = pageRelay();
  const V = $("demo-vault"), P = $("demo-phone");
  // On a small screen the two devices sit under each other, so the page moves to the one whose turn it is.
  const look = (el) => innerWidth <= 820 && el.scrollIntoView({ block: "center", behavior: calm.matches ? "auto" : "smooth" });
  const phone = mountPhone(P, { where: chain.where, demo: true, pairing: () => pair, connect: (p, on) => wire(p, "phone", (m) => { on(m); if (m.k === "ask") look(P); }) });
  chain.begin(phone.pk, parseEther("10"), parseEther("240"));
  const vault = mountVault(V, { chain, demo: pair, connect: (p, on) => wire(p, "computer", (m) => { on(m); if (m.k === "yes" || m.k === "no") setTimeout(() => look(V.querySelector(".vault .r")), 1100); }), pairUrl: () => "" });
  vault.connect().then(() => vault.fill("send", { to: friend, amount: "50" }));
}
