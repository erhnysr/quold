// Opened from a link the owner's phone made: any wallet can send the freeze it carries.
import { reasonOf } from "./chain.js";
import { esc, net, t } from "./core.js";
import { room } from "./room.js";
import { ICE } from "./signs.js";
import { why } from "./vault.js";

export function mountFreeze(el, { chain, freeze: f, top }) {
  let busy = false, done = "", note = "";
  const { l, way } = room(el);
  const draw = () => {
    l.innerHTML = `${top}<h1>${done ? t("The vault is frozen", "Kasa donduruldu") : t("Freeze this vault?", "Bu kasa dondurulsun mu?")}</h1><p><code>${esc(f.owner)}</code></p>
      <p>${done ? t("Every payment now needs the owner's phone.", "Artık her ödeme sahibinin telefonunu istiyor.") : t("The owner's phone signed this. Your wallet only sends it and pays the network fee. It cannot move the money.", "Bunu kasa sahibinin telefonu imzaladı. Senin cüzdanın yalnızca gönderir ve ağ ücretini öder. Paraya dokunamaz.")}</p>
      <p class="err" role="alert">${note}</p>
      <div>${done ? `<a class="btn main" href="${esc(net.explorer)}/tx/${esc(done)}" target="_blank" rel="noopener">${t("See the transaction", "İşlemi gör")}</a>` : `<button class="main" ${busy ? "disabled" : ""}>${busy ? t("Confirm in your wallet", "Cüzdanından onayla") : t("Send the freeze", "Dondurmayı gönder")}</button>`}</div>`;
    way.show(ICE); way.mode(done ? "open" : busy ? "wait" : "hold", { cold: true });
  };
  el.addEventListener("click", async (e) => {
    if (busy || !e.target.closest("button")) return;
    busy = true; note = ""; draw();
    try { await chain.connect(); done = await chain.send("freezeByPhone", [f.owner, f.id, f.deadline, f.sig]); } catch (x) { note = why(reasonOf(x)); }
    busy = false; draw();
  });
  addEventListener("lang", draw); draw();
}
