import { createClient } from "npm:@supabase/supabase-js@2";

// 휴대폰이 보낸 가민 달리기를 저장한다. 같은 달리기는 시작 시각으로 구분해 한 번만 센다.
const secrets = Deno.env.get("SUPABASE_SECRET_KEYS");
const key = (secrets && JSON.parse(secrets)["default"]) || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const db = createClient(Deno.env.get("SUPABASE_URL")!, key, { auth: { persistSession: false } });
const DAY = 86400000, KST = 9 * 3600000;

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const hash = async (s: string) =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))]
    .map((b) => b.toString(16).padStart(2, "0")).join("");
/** 한국 시간으로 그 기록이 속한 주의 월요일 */
const weekOf = (ms: number) => {
  const d = Math.floor((ms + KST) / DAY) * DAY;
  return new Date(d - ((new Date(d).getUTCDay() + 6) % 7) * DAY).toISOString().slice(0, 10);
};

Deno.serve(async (req) => {
  try {
    if (req.method !== "POST") return reply(405, { error: "method" });
    const token = req.headers.get("x-device-token");
    if (!token) return reply(401, { error: "device" });
    const device = await db.from("devices").select("id, member_id").eq("token_hash", await hash(token)).is("revoked_at", null).maybeSingle();
    if (device.error) throw device.error;
    if (!device.data) return reply(401, { error: "device" });
    const member = device.data.member_id;

    const body = await req.json().catch(() => null);
    const now = Date.now(), from = Date.parse(body?.from);
    if (!Array.isArray(body?.runs) || body.runs.length > 200 || !(from > now - 40 * DAY && from < now)) return reply(400, { error: "input" });

    // 가민과 직접 연결한 사람은 가민이 보낸 기록만 쓴다. 두 번 세거나 서로 지우지 않게 한다.
    const linked = await db.from("garmin_links").select("member_id").eq("member_id", member).maybeSingle();
    if (linked.error) throw linked.error;
    if (linked.data) {
      await db.from("devices").update({ last_seen_at: new Date(now).toISOString() }).eq("id", device.data.id);
      return reply(200, { saved: 0 });
    }

    const locked = await db.from("settlements").select("week_start").eq("status", "confirmed");
    if (locked.error) throw locked.error;
    const closed = new Set(locked.data.map((x) => x.week_start));

    const rows = new Map<string, Record<string, unknown>>();
    for (const r of body.runs) {
      const t = Date.parse(r?.started_at), m = r?.distance_m, s = r?.duration_s;
      if (!(t >= from && t <= now) || !Number.isInteger(m) || m <= 0 || m > 300000 || !Number.isInteger(s) || s <= 0) return reply(400, { error: "input" });
      if (closed.has(weekOf(t))) continue; // 확정한 주는 바꾸지 않는다
      const id = String(Math.floor(t / 1000));
      rows.set(id, { member_id: member, source: "garmin", external_id: id, started_at: new Date(t).toISOString(), distance_m: m, duration_s: s, updated_at: new Date(now).toISOString(), deleted_at: null });
    }
    if (rows.size) {
      const saved = await db.from("runs").upsert([...rows.values()], { onConflict: "member_id,source,external_id" });
      if (saved.error) throw saved.error;
    }
    // 가민에서 지운 달리기는 여기서도 뺀다. 아무것도 안 왔을 때는 오류일 수 있어 건드리지 않는다.
    if (body.runs.length) {
      const old = await db.from("runs").select("id, external_id, started_at").eq("member_id", member).eq("source", "garmin").is("deleted_at", null).gte("started_at", new Date(from).toISOString());
      if (old.error) throw old.error;
      const gone = old.data.filter((x) => !rows.has(x.external_id) && !closed.has(weekOf(Date.parse(x.started_at)))).map((x) => x.id);
      if (gone.length) {
        const cut = await db.from("runs").update({ deleted_at: new Date(now).toISOString() }).in("id", gone);
        if (cut.error) throw cut.error;
      }
    }
    await db.from("devices").update({ last_seen_at: new Date(now).toISOString() }).eq("id", device.data.id);
    return reply(200, { saved: rows.size });
  } catch (e) {
    console.error(e);
    return reply(500, { error: "server" });
  }
});
