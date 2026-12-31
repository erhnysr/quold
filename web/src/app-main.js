import qrcode from "qrcode-generator";
import { brand } from "./brand.js";
import { liveChain } from "./chain.js";
import { freezeFromHash, net, pairToHash, t } from "./core.js";
import { mountFreeze } from "./freeze.js";
import { langSwitch } from "./lang.js";
import { httpRelay } from "./relay.js";
import { room } from "./room.js";
import { MARK } from "./signs.js";
import { mountVault } from "./vault.js";

const el = document.getElementById("vault");
const sw = document.createElement("div"); document.body.append(sw); langSwitch(sw);
const qr = (text) => { const q = qrcode(0, "M"); q.addData(text); q.make(); return q.createSvgTag({ scalable: true, margin: 0 }); };
const tell = (html) => { const { l, way } = room(el); l.innerHTML = brand("./") + html; way.show(MARK); way.mode("rest"); };
if (!net.vault) tell(`<h1>${t("Not on the network yet", "Henüz ağda değil")}</h1>`);
else if (!window.ethereum) tell(`<h1>${t("Open this page in a browser with a wallet", "Bu sayfayı cüzdanı olan bir tarayıcıda aç")}</h1><p>${t("On a computer, one with a wallet extension such as MetaMask. On a phone, the browser inside your wallet app.", "Bilgisayarda MetaMask gibi bir cüzdan eklentisi olan tarayıcı, telefonda cüzdan uygulamasının içindeki tarayıcı.")}</p>`);
else if (freezeFromHash(location.hash)) mountFreeze(el, { chain: liveChain(window.ethereum), freeze: freezeFromHash(location.hash), top: brand("./") });
else {
  mountVault(el, { chain: liveChain(window.ethereum), connect: (pair, on) => httpRelay(pair, "computer", on), pairUrl: (p) => new URL("phone.html" + pairToHash(p), location.href).href, qr, top: brand("./") });
  window.ethereum.on?.("accountsChanged", () => location.reload());
  window.ethereum.on?.("chainChanged", () => location.reload());
}
addEventListener("hashchange", () => location.reload());
