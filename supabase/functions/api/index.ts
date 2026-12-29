import { createClient } from "npm:@supabase/supabase-js@2";

// 비밀번호는 Supabase의 비밀 값(CREW_PIN)에만 있고 코드에는 없다.
const secrets = Deno.env.get("SUPABASE_SECRET_KEYS");
const key = (secrets && JSON.parse(secrets)["default"]) || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const db = createClient(Deno.env.get("SUPABASE_URL")!, key, { auth: { persistSession: false } });

const ORIGINS = ["https://tjsong1214.github.io", "http://localhost:8000"];
const GOAL_M = 30000, GOAL_REWARD = 10000, DAY = 86400000, KST = 9 * 3600000;

class Fail extends Error {
  constructor(public status: number, public code: string) { super(code); }
}
// deno-lint-ignore no-explicit-any
const ok = <T>(r: { data: T; error: any }): NonNullable<T> => {
  if (r.error) { console.error(r.error); throw new Fail(500, "server"); }
  return r.data as NonNullable<T>;
};
const hash = async (s: string) =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))]
    .map((b) => b.toString(16).padStart(2, "0")).join("");

// 날짜는 모두 한국 시간. 'YYYY-MM-DD'를 UTC 자정으로 다뤄 계산한다.
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const parse = (d: string) => Date.parse(d + "T00:00:00Z");
const monday = (ms: number) => { const d = Math.floor(ms / DAY) * DAY; return d - ((new Date(d).getUTCDay() + 6) % 7) * DAY; };
const kstNow = () => Date.now() + KST;

async function settings() {
  return ok(await db.from("settings").select("start_on, invite_hash").single());
}
async function checkInvite(invite: unknown) {
  const s = await settings();
  if (typeof invite !== "string" || !s.invite_hash || (await hash(invite)) !== s.invite_hash) throw new Fail(403, "invite");
}
async function me(req: Request) {
  const token = req.headers.get("x-device-token");
  if (!token) throw new Fail(401, "device");
  const r = await db.from("devices").select("id, members!inner(id, name, is_admin)")
    .eq("token_hash", await hash(token)).is("revoked_at", null).maybeSingle();
  if (r.error) throw new Fail(500, "server");
  if (!r.data) throw new Fail(401, "device");
  await db.from("devices").update({ last_seen_at: new Date().toISOString() }).eq("id", r.data.id);
  return r.data.members as unknown as { id: number; name: string; is_admin: boolean };
}

async function names(body: Record<string, unknown>) {
  await checkInvite(body.invite);
  return { members: ok(await db.from("members").select("id, name").order("sort_order")) };
}

async function login(body: Record<string, unknown>, req: Request) {
  await checkInvite(body.invite);
  const crewPin = Deno.env.get("CREW_PIN");
  if (!crewPin || !/^\d{6}$/.test(crewPin)) throw new Fail(503, "pin_not_set");
  const member = Number(body.member_id);
  if (!Number.isInteger(member) || member < 1 || member > 9) throw new Fail(400, "input");

  // 먼저 실패로 적고 나서 센다. 동시에 여러 번 시도해도 제한을 넘지 못한다.
  const client = await hash((req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim());
  const attempt = ok(await db.from("login_attempts").insert({ client_hash: client, member_id: member, succeeded: false }).select("id").single());
  const since = new Date(Date.now() - 15 * 60000).toISOString();
  const count = async (col: string, v: string | number) => {
    const r = await db.from("login_attempts").select("id", { count: "exact", head: true }).eq(col, v).eq("succeeded", false).gte("attempted_at", since);
    if (r.error) throw new Fail(500, "server");
    return r.count ?? 0;
  };
  if ((await count("client_hash", client)) > 5 || (await count("member_id", member)) > 10) throw new Fail(429, "wait");
  if ((await hash(String(body.pin ?? ""))) !== (await hash(crewPin))) throw new Fail(403, "pin");

  const token = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const made = await db.from("devices").insert({ member_id: member, kind: "app", token_hash: await hash(token) });
  await db.from("login_attempts").update({ succeeded: true }).eq("id", attempt.id);
  if (made.error) throw new Fail(made.error.code === "23505" ? 409 : 500, made.error.code === "23505" ? "taken" : "server");
  return { token };
}

async function week(body: Record<string, unknown>, req: Request) {
  const user = await me(req);
  const first = monday(parse((await settings()).start_on));
  const today = Math.floor(kstNow() / DAY) * DAY;
  const current = Math.max(first, monday(today));
  let start = current;
  if (body.week !== undefined) {
    if (typeof body.week !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(body.week)) throw new Fail(400, "input");
    start = monday(parse(body.week));
    if (Number.isNaN(start) || start < first || start > current) throw new Fail(400, "input");
  }
  const [members, runs, meets, settled, samples] = await Promise.all([
    db.from("members").select("id, name, recovery_from, recovery_to").order("sort_order").then(ok),
    db.from("runs").select("member_id, started_at, distance_m, source").is("deleted_at", null)
      .gte("started_at", new Date(start - KST).toISOString()).lt("started_at", new Date(start + 7 * DAY - KST).toISOString()).then(ok),
    db.from("meets").select("reward, meet_attendance(member_id)").gte("met_on", iso(start)).lt("met_on", iso(start + 7 * DAY)).then(ok),
    db.from("settlements").select("status, settlement_items(member_id, total)").eq("week_start", iso(start)).maybeSingle()
      .then((r) => { if (r.error) throw new Fail(500, "server"); return r.data; }),
    db.from("runs").select("id", { count: "exact", head: true }).eq("source", "sample").then((r) => { if (r.error) throw new Fail(500, "server"); return (r.count ?? 0) > 0; }),
  ]);
  const rows = members.map((m) => {
    const days = [0, 0, 0, 0, 0, 0, 0];
    for (const r of runs) if (r.member_id === m.id) days[Math.floor((Date.parse(r.started_at) + KST - start) / DAY)] += r.distance_m;
    const total = days.reduce((a, b) => a + b, 0);
    let reward = total >= GOAL_M ? GOAL_REWARD : 0;
    for (const x of meets) if (x.meet_attendance.some((a) => a.member_id === m.id)) reward += x.reward;
    if (settled?.status === "confirmed") reward = settled.settlement_items.find((i) => i.member_id === m.id)?.total ?? 0;
    // 부상 회복 기간이 이 주와 하루라도 겹치면 표시한다.
    const recovering = !!m.recovery_from && m.recovery_from <= iso(start + 6 * DAY) && (!m.recovery_to || m.recovery_to >= iso(start));
    return { id: m.id, name: m.name, days, reward, recovering, sample: runs.some((r) => r.member_id === m.id && r.source === "sample") };
  });
  return {
    me: { id: user.id, admin: user.is_admin }, first: iso(first), current: iso(current), start: iso(start),
    today: iso(today), confirmed: settled?.status === "confirmed", samples, rows,
  };
}

Deno.serve(async (req) => {
  const origin = req.headers.get("origin") ?? "";
  const headers: Record<string, string> = {
    "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "vary": "origin",
    "access-control-allow-origin": ORIGINS.includes(origin) ? origin : ORIGINS[0],
    "access-control-allow-headers": "content-type, x-device-token", "access-control-allow-methods": "POST, OPTIONS",
  };
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  try {
    if (req.method !== "POST") throw new Fail(405, "method");
    const body = await req.json().catch(() => { throw new Fail(400, "input"); });
    if (!body || typeof body !== "object") throw new Fail(400, "input");
    const actions: Record<string, (b: Record<string, unknown>, r: Request) => Promise<unknown>> = { names, login, week };
    const run = Object.hasOwn(actions, String(body.action)) ? actions[String(body.action)] : null;
    if (!run) throw new Fail(404, "action");
    return new Response(JSON.stringify(await run(body, req)), { headers });
  } catch (e) {
    const f = e instanceof Fail ? e : new Fail(500, "server");
    if (!(e instanceof Fail)) console.error(e);
    return new Response(JSON.stringify({ error: f.code }), { status: f.status, headers });
  }
});
