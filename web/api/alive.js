// Called once a day so the free database behind the relay is not paused for being quiet. Also says whether it is up.
const relay = "https://vthmngelbzpypjpbxnss.supabase.co/functions/v1/relay?from=phone&channel=" + "alive".padEnd(22, "-");

export async function GET() {
  const r = await fetch(relay).catch(() => null);
  return Response.json({ relay: r?.ok ? "up" : "down" }, { status: r?.ok ? 200 : 503 });
}
