import { createClient } from "npm:@supabase/supabase-js@2";

// 휴대폰이 지난번에 본 뒤로 새로 기록된 정모를 알려준다. 등록된 기기만 볼 수 있다.
const secrets = Deno.env.get("SUPABASE_SECRET_KEYS");
const key = (secrets && JSON.parse(secrets)["default"]) || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const db = createClient(Deno.env.get("SUPABASE_URL")!, key, { auth: { persistSession: false } });

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const hash = async (s: string) =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))]
    .map((b) => b.toString(16).padStart(2, "0")).join("");

Deno.serve(async (req) => {
  try {
    if (req.method !== "POST") return reply(405, { error: "method" });
    const token = req.headers.get("x-device-token");
    if (!token) return reply(401, { error: "device" });
    const device = await db.from("devices").select("id").eq("token_hash", await hash(token)).is("revoked_at", null).maybeSingle();
    if (device.error) throw device.error;
    if (!device.data) return reply(401, { error: "device" });

    const after = (await req.json().catch(() => null))?.after;
    // 처음 묻는 휴대폰에는 예전 정모를 알리지 않는다.
    if (typeof after !== "string" || !/^\d{4}-\d{2}-\d{2}T[\d:.]+(Z|[+-]\d{2}:\d{2})$/.test(after) || Number.isNaN(Date.parse(after))) return reply(200, { after: new Date().toISOString(), meets: [] });
    const r = await db.from("meets").select("id, met_on, place, distance_m, created_at, meet_attendance(member_id)").gt("created_at", after).order("created_at").limit(5);
    if (r.error) throw r.error;
    return reply(200, {
      after: r.data.length ? r.data[r.data.length - 1].created_at : after,
      meets: r.data.map((m) => ({ id: m.id, met_on: m.met_on, place: m.place, distance_m: m.distance_m, count: m.meet_attendance.length })),
    });
  } catch (e) {
    console.error(e);
    return reply(500, { error: "server" });
  }
});
