// Fetches the official CFTR2 variant list after accepting the CFTR2 site usage agreement
// (accepted on behalf of the NeumuacFQ project owner, 2026-11-29). Read-only: returns data,
// writes nothing. Steps: probe -> list links on the variant list history page;
// list?file=URL -> download that CFTR2 file and return its rows as JSON.
// Ingest with public.nfq_cftr2_ingest(<pg_net response id>, <release date>).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import * as XLSX from "npm:xlsx@0.18.5";

const BASE = "https://cftr2.org";
const UA = "NeumuacFQ-CFTR2-verification/1.0 (CHUAC research)";

function collectCookies(res: Response, jar: Map<string, string>) {
  const raw = (res.headers as any).getSetCookie?.() ?? [];
  for (const c of raw) {
    const [pair] = c.split(";");
    const i = pair.indexOf("=");
    if (i > 0) jar.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
  }
}
const cookieHeader = (jar: Map<string, string>) => [...jar].map(([k, v]) => k + "=" + v).join("; ");

async function session(): Promise<Map<string, string>> {
  const jar = new Map<string, string>();
  const home = await fetch(BASE + "/", { headers: { "User-Agent": UA } });
  collectCookies(home, jar);
  const html = await home.text();
  const build = html.match(/name="form_build_id" value="([^"]+)"/)?.[1];
  if (!build) throw new Error("CFTR2 agreement form not found");
  const body = new URLSearchParams({ education: "1", individual: "1", discuss: "1", privacy: "1",
    form_build_id: build, form_id: "cftr2_agreement_form", op: "Accept" });
  const post = await fetch(BASE + "/", { method: "POST", redirect: "manual",
    headers: { "User-Agent": UA, "Content-Type": "application/x-www-form-urlencoded", Cookie: cookieHeader(jar) }, body });
  collectCookies(post, jar);
  await post.body?.cancel();
  return jar;
}

Deno.serve(async (req: Request) => {
  const url = new URL(req.url);
  const step = url.searchParams.get("step") ?? "probe";
  try {
    const jar = await session();
    const headers = { "User-Agent": UA, Cookie: cookieHeader(jar) };
    if (step === "probe") {
      const page = url.searchParams.get("page") ?? "/mutations_history";
      if (!/^\/[A-Za-z0-9_\/-]*$/.test(page)) return Response.json({ error: "bad page" }, { status: 400 });
      const r = await fetch(BASE + page, { headers });
      const html = await r.text();
      const links = [...html.matchAll(/href="([^"]+)"[^>]*>([^<]{0,120})</g)].map(m => ({ href: m[1], text: m[2].trim() }))
        .filter(l => /xls|csv|history|variant|mutation/i.test(l.href + l.text));
      const gated = /cftr2-agreement-form/.test(html);
      return Response.json({ status: r.status, gated, cookies: [...jar.keys()], links: links.slice(0, 80) });
    }
    if (step === "list") {
      const file = url.searchParams.get("file") ?? "";
      const target = new URL(file, BASE);
      if (target.hostname !== "cftr2.org" || !/\.(xlsx|xls|csv)$/i.test(target.pathname)) return Response.json({ error: "file must be a CFTR2 spreadsheet" }, { status: 400 });
      const r = await fetch(target, { headers });
      if (!r.ok) return Response.json({ error: "download failed", status: r.status }, { status: 502 });
      const buf = new Uint8Array(await r.arrayBuffer());
      const wb = XLSX.read(buf, { type: "array" });
      const sheets = wb.SheetNames.map(name => ({ name, rows: XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: false, defval: null }) }));
      return Response.json({ file: target.toString(), bytes: buf.length, sheets });
    }
    return Response.json({ error: "unknown step" }, { status: 400 });
  } catch (e) {
    return Response.json({ error: String((e as Error).message ?? e) }, { status: 502 });
  }
});
