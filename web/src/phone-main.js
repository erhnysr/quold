import { brand } from "./brand.js";
import { net, pairFromHash, store } from "./core.js";
import { mountPhone } from "./phone.js";
import { httpRelay } from "./relay.js";

const fromCode = () => { const p = pairFromHash(location.hash); if (p) { store.set("phonepair", p); history.replaceState(null, "", location.pathname); } return !!p; };
fromCode();
const phone = mountPhone(document.getElementById("phone"), {
  where: { chainId: net.id, vault: net.vault },
  connect: (pair, on, state) => httpRelay(pair, "phone", on, state),
  pairing: () => store.get("phonepair"),
  top: brand(),
});
addEventListener("hashchange", () => fromCode() && phone.restart());
