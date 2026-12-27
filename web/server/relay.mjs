// The mailbox between a computer and a phone. It stores sealed boxes for a day and can read none of them.
// Whoever knows the 128-bit channel can post, but only a holder of the pairing key can write a box that opens.
const DAY = 864e5, MAX_BOX = 16_384, MAX_WAITING = 40, MAX_CHANNELS = 20_000;

export function createRelay({ now = Date.now } = {}) {
  const channels = new Map();
  const sweep = () => { for (const [c, ch] of channels) if (ch.at < now() - DAY) channels.delete(c); };
  return {
    size: () => channels.size,
    /** @returns {{status:number, body?:unknown}} */
    handle({ method, channel, from, after = 0, box }) {
      if (!/^[\w-]{22}$/.test(channel ?? "") || !["computer", "phone"].includes(from)) return { status: 400 };
      let ch = channels.get(channel);
      if (method === "GET") return { status: 200, body: (ch?.boxes ?? []).filter((b) => b.from === from && b.n > after && b.at > now() - DAY).map(({ n, box }) => ({ n, box })) };
      if (method !== "POST") return { status: 405 };
      if (typeof box !== "string" || box.length > MAX_BOX || !/^[\w-]{16}\.[\w-]+$/.test(box)) return { status: 400 };
      if (!ch) {
        if (channels.size >= MAX_CHANNELS) sweep();
        if (channels.size >= MAX_CHANNELS) return { status: 503 };
        channels.set(channel, (ch = { n: 0, boxes: [], at: 0 }));
      }
      ch.at = now();
      ch.boxes.push({ n: ++ch.n, from, box, at: now() });
      if (ch.boxes.length > MAX_WAITING) ch.boxes.shift();
      return { status: 201 };
    },
  };
}
