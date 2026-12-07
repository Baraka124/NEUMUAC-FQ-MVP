// Evidence requests worker: researches the (variant, module) pairs that requests are waiting for and
// stores each result in the shared, dated cache (public.nfq_evidence_store). Started by cron
// (nfq_audit.evidence_dispatch) only when work is waiting; authorised by a single-use database token.
//   papers  - PubMed: the variant's names in title/abstract, CF/CFTR context, errata, retractions and
//             animal-only studies excluded (the same rules as the literature watch).
//   records - Europe PMC records outside PubMed (preprints and other sources), same name rule.
//   trials  - ClinicalTrials.gov studies naming the variant, cystic fibrosis condition.
// A hit is kept only when one of the variant's names appears as a whole token in what the source
// returns (title or abstract; for trials title, summary or eligibility), so a search engine's loose
// matching never puts an unrelated record in a dossier.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const EUTILS = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/";
const EPMC = "https://www.ebi.ac.uk/europepmc/webservices/rest/search";
const CTGOV = "https://clinicaltrials.gov/api/v2/studies";
const UA = "NeumuacFQ-evidence-worker/1.0 (CHUAC research)";
const BUDGET_MS = 120_000;
const KEEP = 30;
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

type Work = { variantId: number; module: "papers" | "records" | "trials"; legacyName: string; names: string[] };

async function rpc(fn: string, args: Record<string, unknown>) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, { method: "POST",
    headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify(args) });
  const text = await r.text();
  if (!r.ok) throw new Error(`${fn} failed: ${r.status} ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : null;
}

async function getJson(url: URL, tries = 4): Promise<any> {
  for (let attempt = 0; attempt < tries; attempt++) {
    const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" } });
    if (r.status === 429 || r.status >= 500) { await sleep(1200 * (attempt + 1)); continue; }
    if (!r.ok) throw new Error(`${url.host} ${r.status}`);
    return await r.json();
  }
  throw new Error(`${url.host} did not answer`);
}
async function getText(url: URL, tries = 4): Promise<string> {
  for (let attempt = 0; attempt < tries; attempt++) {
    const r = await fetch(url, { headers: { "User-Agent": UA } });
    if (r.status === 429 || r.status >= 500) { await sleep(1200 * (attempt + 1)); continue; }
    if (!r.ok) throw new Error(`${url.host} ${r.status}`);
    return await r.text();
  }
  throw new Error(`${url.host} did not answer`);
}

// --- Name matching -------------------------------------------------------------------------------
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export function matchName(names: string[], ...texts: (string | null | undefined)[]): string | null {
  const hay = texts.filter(Boolean).join(" \n ");
  if (!hay) return null;
  for (const n of [...names].sort((a, b) => b.length - a.length)) {
    if (new RegExp(`(^|[^A-Za-z0-9])${esc(n)}($|[^A-Za-z0-9])`, "i").test(hay)) return n;
  }
  return null;
}
const quoted = (names: string[]) => names.map(n => `"${n.replace(/"/g, "")}"`);

// --- PubMed --------------------------------------------------------------------------------------
const decode = (s: string) => s.replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
  .replace(/&apos;/g, "'").replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d))).replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const tag = (xml: string, t: string) => { const m = xml.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`)); return m ? decode(m[1]) : null; };
const tags = (xml: string, t: string) => [...xml.matchAll(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`, "g"))].map(m => decode(m[1]));

type PubRecord = { pmid: string; title: string; abstract: string; journal: string | null; year: number | null; pubTypes: string[];
  doi: string | null; pmcid: string | null; authors: string | null };
function parsePubmed(xml: string): PubRecord[] {
  return [...xml.matchAll(/<PubmedArticle>([\s\S]*?)<\/PubmedArticle>/g)].map(([, a]) => {
    const pmid = a.match(/<PMID[^>]*>(\d+)<\/PMID>/)?.[1] ?? "";
    const year = Number(a.match(/<PubDate>[\s\S]*?<Year>(\d{4})<\/Year>/)?.[1] ?? a.match(/<MedlineDate>(\d{4})/)?.[1]) || null;
    const authors = [...a.matchAll(/<Author\b[^>]*>([\s\S]*?)<\/Author>/g)].flatMap(([, x]) => {
      const last = tag(x, "LastName") ?? tag(x, "CollectiveName");
      return last ? [last + (tag(x, "Initials") ? " " + tag(x, "Initials") : "")] : [];
    });
    return { pmid, title: tag(a, "ArticleTitle") ?? "", abstract: tags(a, "AbstractText").join(" "),
      journal: tag(a, "Title"), year, pubTypes: tags(a, "PublicationType").slice(0, 12),
      doi: a.match(/<ArticleId IdType="doi">([^<]+)<\/ArticleId>/)?.[1] ?? null,
      pmcid: a.match(/<ArticleId IdType="pmc">([^<]+)<\/ArticleId>/)?.[1] ?? null,
      authors: authors.length ? authors.slice(0, 3).join(", ") + (authors.length > 3 ? " et al." : "") : null };
  }).filter(r => /^[1-9]\d{0,11}$/.test(r.pmid));
}
function kindOf(pubTypes: string[]): string {
  const t = pubTypes.map(x => x.toLowerCase());
  if (t.includes("preprint")) return "preprint";
  if (t.some(x => x.includes("meta-analysis") || x.includes("systematic review"))) return "systematic review";
  if (t.some(x => x.includes("review"))) return "review";
  if (t.some(x => x.includes("clinical trial") || x.includes("randomized"))) return "clinical trial";
  if (t.some(x => x.includes("case reports"))) return "case report";
  if (t.some(x => x.includes("congress") || x.includes("abstract"))) return "conference abstract";
  return "article";
}

async function papers(jobs: Work[]) {
  const searched: { job: Work; ids: string[]; total: number; query: string }[] = [];
  for (let i = 0; i < jobs.length; i += 3) {
    const started = Date.now();
    await Promise.all(jobs.slice(i, i + 3).map(async job => {
      const query = "(" + quoted(job.names).map(n => `${n}[tiab]`).join(" OR ") + ") AND (cystic fibrosis[tiab] OR CFTR[tiab])" +
        ' NOT ("published erratum"[pt] OR "retracted publication"[pt]) NOT (animals[mh] NOT humans[mh])';
      const u = new URL("esearch.fcgi", EUTILS);
      u.search = new URLSearchParams({ db: "pubmed", term: query, retmax: "60", sort: "pub_date", retmode: "json", tool: "neumuacfq" }).toString();
      try {
        const s = await getJson(u);
        searched.push({ job, ids: (s.esearchresult?.idlist ?? []).filter((x: string) => /^[1-9]\d{0,11}$/.test(x)),
          total: Number(s.esearchresult?.count) || 0, query });
      } catch (e) {
        await rpc("nfq_evidence_store", { p_variant: job.variantId, p_module: "papers", p_payload: {}, p_records: [], p_error: String((e as Error).message) });
      }
    }));
    await sleep(Math.max(0, 1050 - (Date.now() - started)));
  }
  const all = [...new Set(searched.flatMap(s => s.ids))];
  const records = new Map<string, PubRecord>();
  for (let i = 0; i < all.length; i += 150) {
    await sleep(400);
    const u = new URL("efetch.fcgi", EUTILS);
    u.search = new URLSearchParams({ db: "pubmed", id: all.slice(i, i + 150).join(","), retmode: "xml", rettype: "abstract", tool: "neumuacfq" }).toString();
    for (const r of parsePubmed(await getText(u))) records.set(r.pmid, r);
  }
  for (const s of searched) {
    const items: Record<string, unknown>[] = [];
    let unverified = 0;
    for (const id of s.ids) {
      const r = records.get(id);
      if (!r) continue;
      const inTitle = matchName(s.job.names, r.title);
      const matched = inTitle ?? matchName(s.job.names, r.abstract);
      if (!matched) { unverified++; continue; }
      items.push({ pmid: id, matchedName: matched, inTitle: Boolean(inTitle), kind: kindOf(r.pubTypes) });
    }
    // Papers that name the variant in their title come first; within each group, newest first.
    // Preprints follow peer-reviewed papers of the same group.
    const rank = (x: Record<string, unknown>) => (x.inTitle ? 0 : 2) + (x.kind === "preprint" ? 1 : 0);
    items.splice(0, items.length, ...items.map((x, i) => ({ x, i })).sort((a, b) => rank(a.x) - rank(b.x) || a.i - b.i).map(o => o.x).slice(0, KEEP));
    const cited = items.map(x => records.get(String(x.pmid))!).map(r => ({ ...r, abstract: undefined }));
    await rpc("nfq_evidence_store", { p_variant: s.job.variantId, p_module: "papers", p_records: cited, p_error: null,
      p_payload: { total: s.total, shown: items.length, notConfirmed: unverified, names: s.job.names, query: s.query,
        searchUrl: "https://pubmed.ncbi.nlm.nih.gov/?term=" + encodeURIComponent(s.query) + "&sort=date", items } });
  }
}

// --- Europe PMC (records outside PubMed) ---------------------------------------------------------
async function records(jobs: Work[]) {
  for (const job of jobs) {
    const query = "(" + quoted(job.names).join(" OR ") + ') AND (CFTR OR "cystic fibrosis") NOT SRC:MED';
    const u = new URL(EPMC);
    u.search = new URLSearchParams({ query, format: "json", resultType: "core", pageSize: "40", sort: "P_PDATE_D desc" }).toString();
    try {
      const d = await getJson(u);
      const items: Record<string, unknown>[] = [];
      let unverified = 0;
      for (const r of d.resultList?.result ?? []) {
        const title = String(r.title ?? "").replace(/<[^>]+>/g, "");
        const inTitle = matchName(job.names, title);
        const matched = inTitle ?? matchName(job.names, String(r.abstractText ?? "").replace(/<[^>]+>/g, ""));
        if (!matched) { unverified++; continue; }
        const types: string[] = r.pubTypeList?.pubType ?? [];
        items.push({ id: String(r.id ?? ""), source: String(r.source ?? ""), title: title.slice(0, 600),
          journal: r.journalInfo?.journal?.title ?? r.bookOrReportDetails?.publisher ?? null,
          year: Number(r.pubYear) || null, date: r.firstPublicationDate ?? null, doi: r.doi ?? null,
          authors: r.authorString ? String(r.authorString).slice(0, 200) : null,
          kind: r.source === "PPR" ? "preprint" : kindOf(types), openAccess: r.isOpenAccess === "Y",
          matchedName: matched, inTitle: Boolean(inTitle),
          url: r.doi ? `https://doi.org/${r.doi}` : `https://europepmc.org/article/${r.source}/${r.id}` });
      }
      items.sort((a, b) => Number(b.inTitle) - Number(a.inTitle));
      items.splice(KEEP);
      await rpc("nfq_evidence_store", { p_variant: job.variantId, p_module: "records", p_records: [], p_error: null,
        p_payload: { total: Number(d.hitCount) || 0, shown: items.length, notConfirmed: unverified, query,
          searchUrl: "https://europepmc.org/search?query=" + encodeURIComponent(query), items } });
    } catch (e) {
      await rpc("nfq_evidence_store", { p_variant: job.variantId, p_module: "records", p_payload: {}, p_records: [], p_error: String((e as Error).message) });
    }
    await sleep(250);
  }
}

// --- ClinicalTrials.gov --------------------------------------------------------------------------
const OPEN = ["RECRUITING", "NOT_YET_RECRUITING", "ENROLLING_BY_INVITATION", "ACTIVE_NOT_RECRUITING"];
async function trials(jobs: Work[]) {
  for (const job of jobs) {
    const term = quoted(job.names).join(" OR ");
    const u = new URL(CTGOV);
    u.search = new URLSearchParams({ "query.cond": "cystic fibrosis", "query.term": term, pageSize: "50", format: "json" }).toString();
    try {
      const d = await getJson(u);
      const items: Record<string, unknown>[] = [];
      let unverified = 0;
      for (const st of d.studies ?? []) {
        const p = st.protocolSection ?? {};
        const nct = p.identificationModule?.nctId;
        if (!/^NCT\d{8}$/.test(String(nct))) continue;
        const title = p.identificationModule?.briefTitle ?? "";
        const matched = matchName(job.names, title, p.descriptionModule?.briefSummary, p.eligibilityModule?.eligibilityCriteria,
          (p.conditionsModule?.keywords ?? []).join(" "));
        if (!matched) { unverified++; continue; }
        const status = p.statusModule?.overallStatus ?? "UNKNOWN";
        items.push({ nctId: nct, title: String(title).slice(0, 400), status, open: OPEN.includes(status),
          phases: p.designModule?.phases ?? [], sponsor: p.sponsorCollaboratorsModule?.leadSponsor?.name ?? null,
          interventions: (p.armsInterventionsModule?.interventions ?? []).map((x: any) => x.name).filter(Boolean).slice(0, 6),
          start: p.statusModule?.startDateStruct?.date ?? null, lastUpdate: p.statusModule?.lastUpdatePostDateStruct?.date ?? null,
          resultsPosted: p.statusModule?.resultsFirstPostDateStruct?.date ?? null, matchedName: matched,
          url: `https://clinicaltrials.gov/study/${nct}` });
      }
      items.sort((a, b) => Number(b.open) - Number(a.open) || String(b.lastUpdate ?? "").localeCompare(String(a.lastUpdate ?? "")));
      await rpc("nfq_evidence_store", { p_variant: job.variantId, p_module: "trials", p_records: [], p_error: null,
        p_payload: { total: Number(d.totalCount ?? items.length + unverified) || 0, shown: items.length, notConfirmed: unverified,
          open: items.filter(x => x.open).length,
          searchUrl: "https://clinicaltrials.gov/search?cond=cystic%20fibrosis&term=" + encodeURIComponent(term), items } });
    } catch (e) {
      await rpc("nfq_evidence_store", { p_variant: job.variantId, p_module: "trials", p_payload: {}, p_records: [], p_error: String((e as Error).message) });
    }
    await sleep(300);
  }
}

Deno.serve(async (req: Request) => {
  const token = req.headers.get("x-nfq-refresh-token") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(token)) return Response.json({ error: "unauthorised" }, { status: 401 });
  const ok = await rpc("nfq_refresh_token_consume", { p_token: token, p_purpose: "evidence_worker" }).catch(() => false);
  if (ok !== true) return Response.json({ error: "unauthorised" }, { status: 401 });
  const started = Date.now();
  const done: Record<string, number> = { papers: 0, records: 0, trials: 0 };
  const errors: string[] = [];
  while (Date.now() - started < BUDGET_MS) {
    const work: Work[] = (await rpc("nfq_evidence_work", { p_limit: 12 })) ?? [];
    if (!work.length) break;
    const valid = work.filter(w => Array.isArray(w.names) && w.names.length);
    for (const w of work.filter(w => !(Array.isArray(w.names) && w.names.length))) {
      await rpc("nfq_evidence_store", { p_variant: w.variantId, p_module: w.module, p_records: [], p_error: null,
        p_payload: { total: 0, shown: 0, notConfirmed: 0, items: [], note: "No searchable name for this variant" } });
    }
    const by = (m: Work["module"]) => valid.filter(w => w.module === m);
    await Promise.all([
      papers(by("papers")).then(() => { done.papers += by("papers").length; }).catch(e => errors.push("papers: " + (e as Error).message)),
      records(by("records")).then(() => { done.records += by("records").length; }).catch(e => errors.push("records: " + (e as Error).message)),
      trials(by("trials")).then(() => { done.trials += by("trials").length; }).catch(e => errors.push("trials: " + (e as Error).message)),
    ]);
    await rpc("nfq_evidence_finalize", {}).catch(() => null);
  }
  return Response.json({ done, errors, ms: Date.now() - started });
});
