// Carries sealed messages between the two devices. It never sees what is in them.
import { open, seal } from "./core.js";

const other = { computer: "phone", phone: "computer" };

/** Over the network. What was posted before this device joined is skipped: whatever is still open is asked again after `hello`.
 * `onMessage` gets opened messages; anything that does not open is dropped. */
export function httpRelay(pair, side, onMessage, onState = () => {}) {
  let after = 0, stop = false, joined = false, last = Date.now(), timer, ready;
  const first = new Promise((r) => (ready = r));
  const url = `/api/relay/${pair.c}`;
  const poll = async () => {
    try {
      const r = await fetch(`${url}?from=${other[side]}&after=${after}`, { cache: "no-store" });
      if (!r.ok) throw 0;
      onState(true);
      for (const m of await r.json()) {
        after = Math.max(after, m.n);
        if (!joined) continue;
        let msg;
        try { msg = await open(pair, other[side], m.box); } catch { continue; }
        last = Date.now();
        if (!stop) onMessage(msg);
      }
      if (!joined) { joined = true; ready(); }
    } catch { onState(false); }
    if (!stop) timer = setTimeout(poll, document.hidden ? 5000 : Date.now() - last < 18e4 ? 1200 : 3000);
  };
  poll();
  return {
    async send(msg) {
      await first; last = Date.now();
      const r = await fetch(`${url}?from=${side}`, { method: "POST", body: await seal(pair, side, msg) });
      if (!r.ok) throw Object.assign(new Error("relay"), { reason: "Offline" });
    },
    close() { stop = true; clearTimeout(timer); },
  };
}

/** Inside one page, for the demo. Same sealing, no network. */
export function pageRelay() {
  const inbox = { computer: [], phone: [] };
  return (pair, side, onMessage) => {
    const get = async (box) => onMessage(await open(pair, other[side], box));
    inbox[side].push(get);
    return {
      async send(msg) { const box = await seal(pair, side, msg); setTimeout(() => inbox[other[side]].forEach((f) => f(box)), 250); },
      close() { inbox[side] = inbox[side].filter((f) => f !== get); },
    };
  };
}
