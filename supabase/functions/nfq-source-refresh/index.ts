// Monthly source refresh: newest official CFTR2 release (if not yet held) and the full ClinVar
// CFTR set become dated snapshots; changes go to nfq_reference.source_changes for review.
// The catalogue is never overwritten. Authorised by a single-use token issued by the database
// (public.nfq_refresh_token_issue('source_refresh')), sent in the x-nfq-refresh-token header.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import * as XLSX from "npm:xlsx@0.18.5";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const CFTR2 = "https://cftr2.org";
const EUTILS = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/";
const UA = "NeumuacFQ-source-refresh/1.0 (CHUAC research)";
const MONTHS = ["january","february","march","april","may","june","july","august","september","october","november","december"];
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

async function rpc(fn: string, args: Record<string, unknown>) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, { method: "POST",
    headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify(args) });
  const text = await r.text();
  if (!r.ok) throw new Error(`${fn} failed: ${r.status} ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : null;
}

function cookies(res: Response, jar: Map<string, string>) {
  for (const c of (res.headers as any).getSetCookie?.() ?? []) {
    const [pair] = c.split(";"); const i = pair.indexOf("=");
    if (i > 0) jar.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
  }
}
const cookieHeader = (jar: Map<string, string>) => [...jar].map(([k, v]) => `${k}=${v}`).join("; ");

// CFTR2 usage agreement accepted on the project owner's instruction (2026-11-29).
async function cftr2Session() {
  const jar = new Map<string, string>();
  const home = await fetch(CFTR2 + "/", { headers: { "User-Agent": UA } });
  cookies(home, jar);
  const build = (await home.text()).match(/name="form_build_id" value="([^"]+)"/)?.[1];
  if (!build) throw new Error("CFTR2 agreement form not found");
  const post = await fetch(CFTR2 + "/", { method: "POST", redirect: "manual",
    headers: { "User-Agent": UA, "Content-Type": "application/x-www-form-urlencoded", Cookie: cookieHeader(jar) },
    body: new URLSearchParams({ education: "1", individual: "1", discuss: "1", privacy: "1", form_build_id: build,
      form_id: "cftr2_agreement_form", op: "Accept" }) });
  cookies(post, jar); await post.body?.cancel();
  return { "User-Agent": UA, Cookie: cookieHeader(jar) };
}

function releaseDate(file: string): string | null {
  const m = decodeURIComponent(file).match(/CFTR2_(\d{1,2})([A-Za-z]+)(\d{4})/);
  if (!m) return null;
  const month = MONTHS.indexOf(m[2].toLowerCase());
  return month < 0 ? null : `${m[3]}-${String(month + 1).padStart(2, "0")}-${m[1].padStart(2, "0")}`;
}

async function refreshCftr2() {
  const headers = await cftr2Session();
  const html = await (await fetch(CFTR2 + "/mutations_history", { headers })).text();
  const files = [...html.matchAll(/href="(https:\/\/cftr2\.org\/sites\/default\/files\/CFTR2_[^"]+\.xlsx)"/g)]
    .map(m => ({ url: m[1], date: releaseDate(m[1]) })).filter(f => f.date).sort((a, b) => b.date!.localeCompare(a.date!));
  if (!files.length) throw new Error("No CFTR2 release files found");
  const newest = files[0];
  const held: string | null = await rpc("nfq_source_latest_snapshot", { p_source: "cftr2" });
  if (held && held >= newest.date!) return { newest: newest.date, ingested: 0, note: "already held" };
  const buf = new Uint8Array(await (await fetch(newest.url, { headers })).arrayBuffer());
  const wb = XLSX.read(buf, { type: "array" });
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, defval: null });
  const n = await rpc("nfq_cftr2_ingest_rows", { p_rows: rows, p_release: newest.date, p_file: newest.url });
  return { newest: newest.date, ingested: n };
}

async function eutils(path: string, params: Record<string, string>) {
  const u = new URL(path, EUTILS);
  u.search = new URLSearchParams({ ...params, retmode: "json", tool: "neumuacfq" }).toString();
  for (let attempt = 0; attempt < 4; attempt++) {
    const r = await fetch(u, { headers: { "User-Agent": UA } });
    if (r.status === 429) { await sleep(1500 * (attempt + 1)); continue; }
    if (!r.ok) throw new Error(`NCBI ${path} ${r.status}`);
    return await r.json();
  }
  throw new Error("NCBI rate limit persisted");
}

async function refreshClinvar() {
  const s = await eutils("esearch.fcgi", { db: "clinvar", term: "CFTR[gene]", usehistory: "y", retmax: "0" });
  const count = Number(s.esearchresult.count), webenv = s.esearchresult.webenv, key = s.esearchresult.querykey;
  let ingested = 0;
  for (let start = 0; start < count; start += 500) {
    await sleep(400);
    const page = await eutils("esummary.fcgi", { db: "clinvar", query_key: key, WebEnv: webenv, retstart: String(start), retmax: "500" });
    ingested += await rpc("nfq_clinvar_ingest_result", { p_result: page.result });
  }
  return { count, ingested };
}

Deno.serve(async (req: Request) => {
  const token = req.headers.get("x-nfq-refresh-token") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(token)) return Response.json({ error: "unauthorised" }, { status: 401 });
  const ok = await rpc("nfq_refresh_token_consume", { p_token: token, p_purpose: "source_refresh" }).catch(() => false);
  if (ok !== true) return Response.json({ error: "unauthorised" }, { status: 401 });
  const result: Record<string, unknown> = { started_at: new Date().toISOString() };
  try { result.cftr2 = await refreshCftr2(); } catch (e) { result.cftr2_error = String((e as Error).message); }
  try { result.clinvar = await refreshClinvar(); } catch (e) { result.clinvar_error = String((e as Error).message); }
  try { result.finalize = await rpc("nfq_source_refresh_finalize", { p_clinvar_date: new Date().toISOString().slice(0, 10) }); }
  catch (e) { result.finalize_error = String((e as Error).message); }
  return Response.json(result);
});
