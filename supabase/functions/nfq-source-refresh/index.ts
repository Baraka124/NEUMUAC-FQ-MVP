// Monthly source refresh: newest official CFTR2 release (if not yet held) and the full ClinVar
// CFTR set become dated snapshots; changes go to nfq_reference.source_changes for review.
// The catalogue is never overwritten. Authorised by a single-use token issued by the database
// (public.nfq_refresh_token_issue('source_refresh')), sent in the x-nfq-refresh-token header.
// Body {"mode":"report"} builds the divergence report and attaches literature (chained after a full run).
// Body {"mode":"literature"} runs the monthly literature watch for the whole catalogue.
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

// Literature for report variants: papers naming the variant in title/abstract, CF/CFTR context,
// errata, retractions and animal-only studies excluded. Same rules as the dossier's Verify panel.
function reportNames(names: unknown): string[] {
  const out: string[] = [];
  for (const n of Array.isArray(names) ? names : []) {
    const t = String(n ?? "").trim();
    if (t.length < 4 || t.length > 60 || /^(p\.)?[\[(]?\?/.test(t) || /[";\[\]]/.test(t)) continue;
    if (!out.some(x => x.toLowerCase() === t.toLowerCase())) out.push(t);
    if (out.length >= 8) break;
  }
  return out;
}
async function attachLiterature(reportId: number) {
  const targets: { variantId: number; names: string[] }[] = await rpc("nfq_source_report_literature_targets", { p_report_id: reportId });
  const hits: Record<string, { ids: string[]; total: number; query: string }> = {};
  // Three searches per second (NCBI's limit without an API key), run concurrently in batches.
  const jobs = targets.map(t => ({ id: String(t.variantId), names: reportNames(t.names) })).filter(j => j.names.length);
  for (let i = 0; i < jobs.length; i += 3) {
    const started = Date.now();
    await Promise.all(jobs.slice(i, i + 3).map(async j => {
      const query = "(" + j.names.map(n => `"${n}"[tiab]`).join(" OR ") + ") AND (cystic fibrosis[tiab] OR CFTR[tiab])" +
        ' NOT ("published erratum"[pt] OR "retracted publication"[pt]) NOT (animals[mh] NOT humans[mh])';
      const s = await eutils("esearch.fcgi", { db: "pubmed", term: query, retmax: "5", sort: "relevance" });
      const ids = (s.esearchresult?.idlist ?? []).filter((x: string) => /^\d{1,12}$/.test(x));
      hits[j.id] = { ids, total: Number(s.esearchresult?.count) || 0, query };
    }));
    await sleep(Math.max(0, 1050 - (Date.now() - started)));
  }
  const all = [...new Set(Object.values(hits).flatMap(h => h.ids))];
  const meta: Record<string, unknown> = {};
  for (let i = 0; i < all.length; i += 150) {
    await sleep(360);
    const r = await eutils("esummary.fcgi", { db: "pubmed", id: all.slice(i, i + 150).join(",") });
    for (const id of all.slice(i, i + 150)) {
      const d = r.result?.[id];
      if (!d || d.error) continue;
      meta[id] = { pmid: id, title: String(d.title ?? "").slice(0, 600), journal: d.fulljournalname ?? d.source ?? null,
        year: Number(String(d.pubdate ?? "").slice(0, 4)) || null,
        pubTypes: Array.isArray(d.pubtype) ? d.pubtype.slice(0, 12) : [], url: `https://pubmed.ncbi.nlm.nih.gov/${id}/` };
    }
  }
  const literature: Record<string, unknown> = {};
  for (const [vid, h] of Object.entries(hits)) {
    literature[vid] = { total: h.total, searchUrl: "https://pubmed.ncbi.nlm.nih.gov/?term=" + encodeURIComponent(h.query),
      papers: h.ids.map(id => meta[id]).filter(Boolean) };
  }
  const n = await rpc("nfq_source_report_attach_literature", { p_report_id: reportId, p_literature: literature });
  return { variantsSearched: n, papers: all.length };
}

// Literature watch: one PubMed query for every CF/CFTR record added since the last run; records are
// parsed, cached and matched to catalogue names in the database (nfq_literature_watch_ingest).
async function literatureWatch() {
  const begin = await rpc("nfq_literature_watch_begin", {});
  if (!begin?.runId) return begin;
  const runId: number = begin.runId;
  try {
    const s = await eutils("esearch.fcgi", { db: "pubmed", term: begin.query, usehistory: "y", retmax: "0" });
    const found = Number(s.esearchresult?.count) || 0, webenv = s.esearchresult?.webenv, key = s.esearchresult?.querykey;
    const cap = Math.min(found, 5000);
    let papers = 0, hits = 0;
    for (let start = 0; start < cap; start += 200) {
      await sleep(400);
      const u = new URL("efetch.fcgi", EUTILS);
      u.search = new URLSearchParams({ db: "pubmed", query_key: key, WebEnv: webenv, retstart: String(start), retmax: "200",
        retmode: "xml", rettype: "abstract", tool: "neumuacfq" }).toString();
      let xml = "";
      for (let attempt = 0; attempt < 4; attempt++) {
        const r = await fetch(u, { headers: { "User-Agent": UA } });
        if (r.status === 429 || r.status >= 500) { await sleep(1500 * (attempt + 1)); continue; }
        if (!r.ok) throw new Error(`NCBI efetch ${r.status}`);
        xml = await r.text(); break;
      }
      if (!xml) throw new Error("NCBI efetch gave no response");
      const res = await rpc("nfq_literature_watch_ingest", { p_run_id: runId, p_xml: xml });
      papers += res.papers; hits += res.hits;
    }
    return await rpc("nfq_literature_watch_finish", { p_run_id: runId, p_found: found,
      p_error: found > cap ? `More than ${cap} records in the window; only the first ${cap} were read` : null });
  } catch (e) {
    await rpc("nfq_literature_watch_finish", { p_run_id: runId, p_found: null, p_error: String((e as Error).message) }).catch(() => null);
    throw e;
  }
}

Deno.serve(async (req: Request) => {
  const token = req.headers.get("x-nfq-refresh-token") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(token)) return Response.json({ error: "unauthorised" }, { status: 401 });
  const ok = await rpc("nfq_refresh_token_consume", { p_token: token, p_purpose: "source_refresh" }).catch(() => false);
  if (ok !== true) return Response.json({ error: "unauthorised" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const mode = body?.mode === "report" ? "report" : body?.mode === "literature" ? "literature" : "full";
  const result: Record<string, unknown> = { started_at: new Date().toISOString(), mode };
  if (mode === "literature") {
    try { result.literature = await literatureWatch(); } catch (e) { result.literature_error = String((e as Error).message); }
    return Response.json(result);
  }
  if (mode === "report") {
    try {
      const reportId: number = await rpc("nfq_source_refresh_report", {});
      result.report = reportId;
      result.literature = await attachLiterature(reportId);
    } catch (e) { result.report_error = String((e as Error).message); }
    return Response.json(result);
  }
  try { result.cftr2 = await refreshCftr2(); } catch (e) { result.cftr2_error = String((e as Error).message); }
  try { result.clinvar = await refreshClinvar(); } catch (e) { result.clinvar_error = String((e as Error).message); }
  try { result.finalize = await rpc("nfq_source_refresh_finalize", { p_clinvar_date: new Date().toISOString().slice(0, 10) }); }
  catch (e) { result.finalize_error = String((e as Error).message); }
  try { result.report_chained = await rpc("nfq_source_refresh_chain_report", {}); }
  catch (e) { result.report_chain_error = String((e as Error).message); }
  return Response.json(result);
});
