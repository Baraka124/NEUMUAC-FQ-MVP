// Nightly source watch: reads the official feeds behind each decision and reports what they say
// today to public.nfq_source_watch_record, which confirms unchanged sources and opens alerts for
// revised ones. Nothing in the rule data is changed here.
//  * EMA medicines file: latest procedure affecting the product information, per product.
//  * EMA DHPC file: safety letters to healthcare professionals naming a CFTR modulator.
//  * openFDA: effective date of each US label.
//  * Ministry of Health (CIPM): each new session's agreements, read for the CF medicines
//    (body {"mode":"cipm"}, one session per call).
//  * ClinicalTrials.gov (body {"mode":"trials"}): studies naming a CFTR variant, for the trial watch.
// Authorised by a single-use token from public.nfq_refresh_token_issue('source_watch').
// Body {"mode":"probe"} returns what each feed holds for the watched products, without recording.
// Body {"mode":"swiss-doc","url":...} returns the text of a Swissmedic / FOPH document, without recording.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { extractText, getDocumentProxy } from "npm:unpdf@0.12.1";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const UA = "NeumuacFQ-source-watch/1.0 (CHUAC research)";
const EMA_MEDICINES = "https://www.ema.europa.eu/en/documents/report/medicines-output-medicines_json-report_en.json";
const EMA_DHPC = "https://www.ema.europa.eu/en/documents/report/dhpc-output-json-report_en.json";
const CIPM_INDEX = [
  "https://www.sanidad.gob.es/areas/farmacia/precios/comisionInteministerial/acuerdosNotasInformativas/home.htm",
  "https://www.sanidad.gob.es/areas/farmacia/precios/comisionInteministerial/home.htm",
];
const SUBSTANCES = ["ivacaftor", "elexacaftor", "tezacaftor", "lumacaftor", "vanzacaftor", "deutivacaftor"];
const PRODUCTS = ["kaftrio", "alyftrek", "kalydeco", "symkevi", "orkambi"];

type Watch = { key: string; watch: "ema" | "fda" | "cipm"; watchId: string; url: string; session: number | null };

async function rpc(fn: string, args: Record<string, unknown>) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, { method: "POST",
    headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify(args) });
  const text = await r.text();
  if (!r.ok) throw new Error(`${fn} failed: ${r.status} ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : null;
}
async function getJson(url: string) {
  const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" } });
  if (!r.ok) throw new Error(`${url} answered ${r.status}`);
  return await r.json();
}
const rows = (j: unknown): Record<string, unknown>[] => {
  if (Array.isArray(j)) return j as Record<string, unknown>[];
  if (j && typeof j === "object") for (const v of Object.values(j as Record<string, unknown>)) if (Array.isArray(v) && v.length && typeof v[0] === "object") return v as Record<string, unknown>[];
  return [];
};
const field = (o: Record<string, unknown>, part: string) => {
  for (const [k, v] of Object.entries(o)) if (k.toLowerCase().includes(part) && typeof v === "string" && v.trim()) return v.trim();
  return null;
};
/** "18/03/2026", "2026-03-18", "18 March 2026" or "20260318" to 2026-03-18. */
export function isoDay(s: string | null): string | null {
  if (!s) return null;
  let m = s.match(/(\d{4})-(\d{2})-(\d{2})/); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{4})(\d{2})(\d{2})$/); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/); if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  const d = Date.parse(s); return Number.isNaN(d) ? null : new Date(d).toISOString().slice(0, 10);
}

async function ema(watch: Watch[], probe: boolean) {
  const list = rows(await getJson(EMA_MEDICINES));
  const out = [];
  for (const w of watch.filter(x => x.watch === "ema")) {
    const hit = list.find(o => (field(o, "name_of_medicine") ?? field(o, "name") ?? "").toLowerCase() === w.watchId.toLowerCase()
      && !/veterinary/i.test(field(o, "category") ?? ""));
    if (!hit) { out.push({ key: w.key, error: "not found in the EMA medicines file" }); continue; }
    const proc = field(hit, "latest_procedure_affecting_product_information");
    const value = proc?.match(/[A-Z]+\/\d+|[A-Z]{2,}\d+|EMEA\/H\/C\/\S+/)?.[0] ?? proc;
    out.push({ key: w.key, value, issuedOn: isoDay(field(hit, "last_updated_date")), url: field(hit, "medicine_url") ?? w.url,
      ...(probe ? { raw: Object.fromEntries(Object.entries(hit).filter(([k]) => /name|procedure|revision|updated|url|status/.test(k))) } : {}) });
  }
  return out;
}

async function dhpc(probe: boolean) {
  const list = rows(await getJson(EMA_DHPC));
  const since = Date.now() - 400 * 86400000;
  const hits = list.filter(o => SUBSTANCES.some(s => JSON.stringify(o).toLowerCase().includes(s)));
  const letters = hits.map(o => {
    const issued = isoDay(field(o, "first_published") ?? field(o, "date"));
    const subs = SUBSTANCES.filter(s => JSON.stringify(o).toLowerCase().includes(s)).join(", ");
    return { title: field(o, "title") ?? field(o, "name") ?? "Safety letter", url: field(o, "url"), issuedOn: issued, substances: subs };
  }).filter(l => l.url && (!l.issuedOn || Date.parse(l.issuedOn) >= since));
  return probe ? { total: list.length, matching: hits.length, sample: hits.slice(0, 2), letters } : letters;
}

async function fda(watch: Watch[]) {
  const out = [];
  for (const w of watch.filter(x => x.watch === "fda")) {
    try {
      const j = await getJson(`https://api.fda.gov/drug/label.json?search=openfda.brand_name:%22${encodeURIComponent(w.watchId)}%22&limit=5`);
      const res = (j.results ?? []) as Record<string, unknown>[];
      const newest = res.map(r => String(r.effective_time ?? "")).filter(Boolean).sort().pop();
      if (!newest) { out.push({ key: w.key, error: "no openFDA label" }); continue; }
      out.push({ key: w.key, value: isoDay(newest), issuedOn: isoDay(newest), url: w.url });
    } catch (e) { out.push({ key: w.key, error: String((e as Error).message) }); }
    await new Promise(r => setTimeout(r, 300));
  }
  return out;
}

// The tables of a US label (openFDA SPL), as rows of cell texts: the responsive-variant lists are
// read from here, so a new label can be compared with the list the platform holds.
export function tableRows(html: string): string[][] {
  return [...html.matchAll(/<tr[\s\S]*?<\/tr>/gi)].map(r => [...r[0].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)]
    .map(c => c[1].replace(/<[^>]+>/g, " ").replace(/&nbsp;|&#160;/g, " ").replace(/&gt;/g, ">").replace(/&lt;/g, "<").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim())
    .filter(Boolean)).filter(r => r.length);
}
async function fdaTables(brand: string) {
  const j = await getJson(`https://api.fda.gov/drug/label.json?search=openfda.brand_name:%22${encodeURIComponent(brand)}%22&limit=5`);
  const res = ((j.results ?? []) as Record<string, unknown>[]).sort((x, y) => String(y.effective_time ?? "").localeCompare(String(x.effective_time ?? "")));
  const label = res[0]; if (!label) throw new Error("no openFDA label for " + brand);
  const tables: Record<string, string[][][]> = {};
  for (const [k, v] of Object.entries(label)) if (k.endsWith("_table") && Array.isArray(v)) tables[k] = v.map(h => tableRows(String(h)));
  return { brand, effectiveTime: label.effective_time, version: label.version, setId: label.set_id, tables };
}

// ClinicalTrials.gov: cystic fibrosis studies updated in the last three years, with the CFTR
// variant names found in their title, keywords and eligibility criteria. F508del is left out: the
// studies enrolling it are the standard modulator programme. Names are resolved in the database.
const VARIANT_RE = [
  /\b[ACDEFGHIKLMNPQRSTVWY]\d{1,4}(?:[ACDEFGHIKLMNPQRSTVWYX]|del|dup|fs)\b/g,
  /\b\d{2,4}[+-]\d+(?:kb)?[ACGT](?:->|>|\u2192)[ACGT]\b/g,
  /\bc\.\d+(?:[+-]\d+)?(?:_\d+(?:[+-]\d+)?)?(?:[ACGT]>[ACGT]|del[ACGT]*|dup[ACGT]*|ins[ACGT]+)/g,
];
export function variantNames(text: string): string[] {
  const out = new Set<string>();
  for (const re of VARIANT_RE) for (const m of text.matchAll(re)) out.add(m[0].replace(/>|\u2192/g, "->").replace(/c\.(.*)->/, "c.$1>"));
  out.delete("F508del");
  return [...out].slice(0, 40);
}
async function trials() {
  const since = new Date(Date.now() - 3 * 365 * 86400000).toISOString().slice(0, 10);
  const fields = "NCTId,BriefTitle,OverallStatus,Phase,LeadSponsorName,InterventionName,StartDate,LastUpdatePostDate,ResultsFirstPostDate,Keyword,EligibilityCriteria";
  const studies: Record<string, unknown>[] = [];
  let token = "";
  for (let page = 0; page < 10; page++) {
    const u = new URL("https://clinicaltrials.gov/api/v2/studies");
    u.searchParams.set("query.cond", "cystic fibrosis");
    u.searchParams.set("filter.advanced", `AREA[LastUpdatePostDate]RANGE[${since},MAX]`);
    u.searchParams.set("fields", fields); u.searchParams.set("pageSize", "200");
    if (token) u.searchParams.set("pageToken", token);
    const j = await getJson(u.toString());
    for (const st of (j.studies ?? []) as Record<string, any>[]) {
      const ps = st.protocolSection ?? {};
      const text = [ps.identificationModule?.briefTitle, ...(ps.conditionsModule?.keywords ?? []), ps.eligibilityModule?.eligibilityCriteria].filter(Boolean).join(" \n ");
      const names = variantNames(text);
      if (!names.length) continue;
      studies.push({ nctId: ps.identificationModule?.nctId, title: ps.identificationModule?.briefTitle, status: ps.statusModule?.overallStatus,
        phases: ps.designModule?.phases ?? [], sponsor: ps.sponsorCollaboratorsModule?.leadSponsor?.name ?? null,
        interventions: (ps.armsInterventionsModule?.interventions ?? []).map((i: any) => i?.name).filter(Boolean).slice(0, 6),
        start: ps.statusModule?.startDateStruct?.date ?? null, lastUpdate: isoDay(ps.statusModule?.lastUpdatePostDateStruct?.date ?? null),
        resultsPosted: isoDay(ps.statusModule?.resultsFirstPostDateStruct?.date ?? null), names });
    }
    token = j.nextPageToken ?? ""; if (!token) break;
  }
  return studies;
}

// Recent agreements are named Acuerdos_CIPM_<session>.pdf with a three-digit session number,
// sometimes with a trailing "-" or "_"; older files carry a date prefix and another numbering.
export function cipmSessions(html: string, base: string) {
  const seen = new Map<number, string>();
  for (const m of html.matchAll(/href="([^"]*\/Acuerdos_CIPM_(\d{3})[-_]?\.pdf)"/gi)) {
    const n = Number(m[2]); if (!seen.has(n)) seen.set(n, new URL(m[1], base).toString());
  }
  return [...seen].map(([session, href]) => ({ session, href })).sort((a, b) => b.session - a.session);
}

// One session per call: the edge runtime allows about 2 s of CPU, enough to read one agreements
// PDF. The scheduler calls this mode several times a night until every new session is read.
/** Reads one agreements PDF: the CF medicines it names, or null if its text could not be read
 *  (too short, or missing the words every CIPM agreement carries). */
export function namedIn(t: string): string[] | null {
  if (t.length < 200 || !/(acuerdo|precio|financiaci)/.test(t)) return null;
  return [...PRODUCTS, ...SUBSTANCES].filter(p => t.includes(p)).map(p => p[0].toUpperCase() + p.slice(1));
}
async function readSession(href: string): Promise<string[] | null> {
  try {
    const buf = new Uint8Array(await (await fetch(href, { headers: { "User-Agent": UA } })).arrayBuffer());
    const { text } = await extractText(await getDocumentProxy(buf), { mergePages: true });
    return namedIn((Array.isArray(text) ? text.join(" ") : text).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""));
  } catch { return null; }
}

async function cipm(watch: Watch[], probe: boolean, only?: number) {
  const w = watch.find(x => x.watch === "cipm"); if (!w) return null;
  let html = "", base = "";
  for (const u of CIPM_INDEX) { const r = await fetch(u, { headers: { "User-Agent": UA } }); if (r.ok) { html = await r.text(); base = u; break; } }
  if (!html) throw new Error("CIPM index not reachable");
  const links = cipmSessions(html, base);
  if (!links.length) throw new Error("no CIPM agreements found on the index page");
  if (only) { const l = links.find(x => x.session === only); return l ? { session: only, url: l.href, named: await readSession(l.href) } : null; }
  const known = w.session ?? Number(w.watchId);
  const next = links.filter(l => l.session > known).pop();
  if (!next) return { session: known, url: w.url, named: [], remaining: 0 };
  const named = await readSession(next.href);
  return { session: next.session, url: next.href, named, title: `CIPM session ${next.session} published`,
    remaining: links.filter(l => l.session > next.session).length, ...(probe ? { base, links: links.length } : {}) };
}

// Swiss sources (Swissmedic authorisation texts, FOPH/BAG lists), read only, for the Swiss column.
// Hosts are fixed so the mode cannot be pointed elsewhere.
const SWISS_HOSTS = new Set(["www.swissmedic.ch", "swissmedic.ch", "www.bag.admin.ch", "www.swissmedicinfo.ch", "swissmedicinfo.ch", "www.swissmedicinfo-pro.ch", "swissmedicinfo-pro.ch", "compendium.ch", "www.compendium.ch"]);
export function swissUrl(u: unknown): URL | null {
  if (typeof u !== "string" || u.length > 600) return null;
  try { const x = new URL(u); return x.protocol === "https:" && SWISS_HOSTS.has(x.hostname) ? x : null; } catch { return null; }
}
async function docText(u: URL) {
  const r = await fetch(u, { headers: { "User-Agent": UA, "Accept-Language": "de-CH,de;q=0.9,en;q=0.8" }, redirect: "follow" });
  if (!r.ok) throw new Error(`${u.hostname} answered ${r.status}`);
  const type = r.headers.get("content-type") ?? "";
  const buf = new Uint8Array(await r.arrayBuffer());
  const isPdf = type.includes("pdf") || (buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46);
  if (isPdf) {
    const doc = await getDocumentProxy(buf);
    const { text, totalPages } = await extractText(doc, { mergePages: false });
    const pages = (Array.isArray(text) ? text : [text]).map(t => String(t));
    return { url: r.url, type: "pdf", pages: totalPages, bytes: buf.length, text: pages.join("\n<<page>>\n").slice(0, 600000) };
  }
  const html = new TextDecoder().decode(buf);
  const links = [...new Set([...html.matchAll(/href="([^"]+)"/gi)].map(m => { try { return new URL(m[1].replace(/&amp;/g, "&"), r.url).toString(); } catch { return ""; } })
    .filter(h => /\.pdf|swissmedicinfo|compendium|ShowText|fachinformation|Fachinformation/i.test(h)))].slice(0, 200);
  const text = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<(td|th)[^>]*>/gi, "\t").replace(/<(br|p|tr|div|li|h\d)[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&gt;/g, ">").replace(/&lt;/g, "<").replace(/&rarr;/g, "→").replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n");
  return { url: r.url, type: "html", bytes: buf.length, links, text: text.slice(0, 600000) };
}

Deno.serve(async (req: Request) => {
  const token = req.headers.get("x-nfq-refresh-token") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(token)) return Response.json({ error: "unauthorised" }, { status: 401 });
  const ok = await rpc("nfq_refresh_token_consume", { p_token: token, p_purpose: "source_watch" }).catch(() => false);
  if (ok !== true) return Response.json({ error: "unauthorised" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const probe = body?.mode === "probe", onlyCipm = body?.mode === "cipm";
  const watch: Watch[] = await rpc("nfq_source_watch_list", {});
  const errors: string[] = [];
  const settle = async <T,>(name: string, f: () => Promise<T>) => { try { return await f(); } catch (e) { errors.push(`${name}: ${(e as Error).message}`); return null; } };
  if (body?.mode === "trials") {
    const st = await settle("ClinicalTrials.gov", () => trials());
    if (!st) return Response.json({ errors });
    const recorded = await rpc("nfq_trial_watch_record", { p: { studies: st, errors } });
    return Response.json({ recorded, studies: st.length, errors });
  }
  // A Swiss document's text ({"mode":"swiss-doc","url":"https://www.bag.admin.ch/..."}); read only, nothing recorded.
  if (body?.mode === "swiss-doc") { const u = swissUrl(body?.url); if (!u) return Response.json({ error: "only https Swissmedic / FOPH / swissmedicinfo addresses" }, { status: 400 });
    return Response.json(await settle("Swiss document", () => docText(u)) ?? { errors }); }
  // A US label's tables ({"mode":"fda-tables","brand":"KALYDECO"}); read only, nothing recorded.
  if (body?.mode === "fda-tables" && /^[A-Z]{3,20}$/.test(body?.brand ?? "")) return Response.json(await settle("FDA tables", () => fdaTables(body.brand)) ?? { errors });
  // Control: read a given session without recording ({"mode":"cipm-test","session":269}).
  if (body?.mode === "cipm-test" && Number.isInteger(body?.session)) return Response.json({ cipm: await settle("CIPM", () => cipm(watch, true, body.session)), errors });
  if (onlyCipm) {
    const c = await settle("CIPM", () => cipm(watch, false));
    const recorded = await rpc("nfq_source_watch_record", { p: { cipm: c, errors } });
    return Response.json({ recorded, cipm: c, errors });
  }
  // The feeds one after another, so the large EMA file is released before the next is read.
  const e = await settle("EMA", () => ema(watch, probe));
  const d = await settle("DHPC", () => dhpc(probe));
  const f = await settle("FDA", () => fda(watch));
  const products = [...(e ?? []), ...(f ?? [])] as Record<string, unknown>[];
  for (const p of products) if (p.error) errors.push(`${p.key}: ${p.error}`);
  if (probe) return Response.json({ products, letters: d, errors });
  const recorded = await rpc("nfq_source_watch_record", { p: { products: products.filter(p => !p.error), letters: d ?? [], errors } });
  return Response.json({ recorded, errors });
});
