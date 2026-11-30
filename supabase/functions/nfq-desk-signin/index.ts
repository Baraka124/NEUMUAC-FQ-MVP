// Sign in with neumDESK. Verifies the short-lived assertion neumDESK signed for its signed-in user
// (HS256 with the shared secret NFQ_DESK_SHARED_SECRET; iss "neumdesk", aud "neumuacfq", <= 5 min,
// nonce echoing the one neumuacFQ generated), refuses a reused jti, resolves the linked account and
// returns a one-time sign-in token hash. Linking never grants a research role.
// Body: {assertion, nonce}. Optional Authorization: the current neumuacFQ session (Connect flow).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SECRET = Deno.env.get("NFQ_DESK_SHARED_SECRET") ?? "";
const ORIGINS = ["https://fq.neumact.org", "http://127.0.0.1:5173", "http://localhost:5173"];

function cors(req: Request) {
  const o = req.headers.get("origin") ?? "";
  return { "Access-Control-Allow-Origin": ORIGINS.includes(o) ? o : ORIGINS[0], "Vary": "Origin",
    "Access-Control-Allow-Headers": "authorization, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
}
const b64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), c => c.charCodeAt(0));

async function verify(token: string): Promise<Record<string, unknown> | null> {
  const parts = token.split(".");
  if (parts.length !== 3 || token.length > 4000) return null;
  let header: Record<string, unknown>;
  try { header = JSON.parse(new TextDecoder().decode(b64url(parts[0]))); } catch { return null; }
  if (header.alg !== "HS256") return null;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const ok = await crypto.subtle.verify("HMAC", key, b64url(parts[2]), new TextEncoder().encode(parts[0] + "." + parts[1]));
  if (!ok) return null;
  try { return JSON.parse(new TextDecoder().decode(b64url(parts[1]))); } catch { return null; }
}
async function rpc(fn: string, args: Record<string, unknown>) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, { method: "POST",
    headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify(args) });
  const text = await r.text();
  return { ok: r.ok, body: text ? JSON.parse(text) : null };
}
async function currentUser(req: Request): Promise<string | null> {
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!token || token.split(".").length !== 3) return null;
  const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${token}` } });
  if (!r.ok) return null;
  const u = await r.json().catch(() => null);
  return typeof u?.id === "string" && u.role === "authenticated" ? u.id : null;
}

Deno.serve(async (req: Request) => {
  const h = cors(req);
  const reply = (status: number, body: unknown) => Response.json(body, { status, headers: h });
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
  if (req.method !== "POST") return reply(405, { outcome: "error" });
  if (SECRET.length < 32) return reply(503, { outcome: "not_configured" });
  const body = await req.json().catch(() => ({}));
  const assertion = typeof body?.assertion === "string" ? body.assertion : "";
  const nonce = typeof body?.nonce === "string" ? body.nonce : "";
  const c = await verify(assertion);
  const now = Math.floor(Date.now() / 1000);
  if (!c || c.iss !== "neumdesk" || c.aud !== "neumuacfq" || typeof c.sub !== "string" || typeof c.email !== "string"
      || typeof c.jti !== "string" || typeof c.exp !== "number" || typeof c.iat !== "number"
      || c.exp < now || c.exp - c.iat > 300 || c.iat > now + 30 || !nonce || c.nonce !== nonce) {
    return reply(401, { outcome: "invalid_assertion" });
  }
  const user = await currentUser(req);
  const used = await rpc("nfq_desk_assertion_use", { p_jti: c.jti, p_desk_user_id: c.sub, p_outcome: user ? "connect" : "signin" });
  if (!used.ok) return reply(409, { outcome: "assertion_reused" });
  const res = await rpc("nfq_desk_resolve", { p_desk_user_id: c.sub, p_email: c.email, p_current_user: user });
  if (!res.ok) return reply(500, { outcome: "error" });
  const outcome = res.body?.outcome;
  if (outcome !== "signed_in" && outcome !== "linked") {
    return reply(200, { outcome, deskEmail: outcome === "no_account" ? c.email : undefined, deskName: typeof c.name === "string" ? c.name : undefined });
  }
  if (user) return reply(200, { outcome });   // Connect flow: already signed in, nothing more to issue
  const g = await fetch(`${SUPABASE_URL}/auth/v1/admin/generate_link`, { method: "POST",
    headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ type: "magiclink", email: res.body.email }) });
  const link = await g.json().catch(() => null);
  const tokenHash = link?.hashed_token ?? link?.properties?.hashed_token;
  if (!g.ok || typeof tokenHash !== "string") return reply(500, { outcome: "error" });
  return reply(200, { outcome, tokenHash, email: res.body.email });
});
