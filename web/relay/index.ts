// GET  ?channel=&from=&after=  -> the other side's sealed boxes, oldest first
// POST ?channel=&from=         -> leaves one sealed box
// Open to anyone on purpose: a channel is 128 random bits only the two devices know, and a box that was not sealed
// with their pairing key does not open.
const api = Deno.env.get("SUPABASE_URL") + "/rest/v1/rpc/";
const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const call = async (name: string, args: unknown) => {
  const r = await fetch(api + name, { method: "POST", headers: { apikey: key, authorization: "Bearer " + key, "content-type": "application/json" }, body: JSON.stringify(args) });
  if (!r.ok) throw new Error(name + " " + r.status);
  return r.json();
};
const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

Deno.serve(async (req) => {
  const q = new URL(req.url).searchParams;
  const channel = q.get("channel") ?? "", side = q.get("from") ?? "";
  if (!/^[\w-]{22}$/.test(channel) || !["computer", "phone"].includes(side)) return json(400);
  try {
    if (req.method === "GET") return json(200, await call("relay_read", { p_channel: channel, p_side: side, p_after: Math.max(0, Math.floor(Number(q.get("after")) || 0)) }));
    if (req.method !== "POST") return json(405);
    if (Number(req.headers.get("content-length")) > 20_000) return json(413);
    const box = await req.text();
    if (box.length > 16_384) return json(413);
    return json({ ok: 201, full: 503 }[await call("relay_post", { p_channel: channel, p_side: side, p_box: box }) as string] ?? 400);
  } catch (e) {
    console.error((e as Error).message);
    return json(503);
  }
});
