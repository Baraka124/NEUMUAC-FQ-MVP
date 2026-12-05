#!/usr/bin/env python3
"""Swiss column source: Swissmedic AIPS (information for healthcare professionals, XML download).

Downloads the AIPS XML published by Swissmedic/Refdata (terms allow export and further use),
keeps the German professional information (Fachinformation) of the CFTR modulators, and writes:
  out/aips_cf.json   one record per product: title, authorisation numbers, holder, the indication
                     paragraph, every table as rows of cell texts, and the variant names found in
                     the responsive-mutation tables, with their counts.
Nothing is written to the database here; the result is reviewed and imported by migration.
Standard library only.
"""
import html, http.cookiejar, io, json, os, re, sys, urllib.parse, urllib.request, zipfile
import xml.etree.ElementTree as ET
from html.parser import HTMLParser

START = os.environ.get("AIPS_URL", "https://download.swissmedicinfo.ch/")
PRODUCTS = ["Alyftrek", "Trikafta", "Kalydeco", "Orkambi", "Symdeko", "Symkevi"]
UA = "NeumuacFQ-swiss-import/1.0 (CHUAC research)"
OUT = os.environ.get("OUT_DIR", "out")

jar = http.cookiejar.CookieJar()
opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
opener.addheaders = [("User-Agent", UA), ("Accept-Language", "de-CH,de;q=0.9,en;q=0.8")]

def log(*a): print(*a, file=sys.stderr, flush=True)

def forms(page: str):
    """ASP.NET pages: hidden fields and submit buttons of the first form."""
    m = re.search(r"<form[^>]*action=\"([^\"]*)\"[^>]*>([\s\S]*?)</form>", page, re.I)
    if not m: return None, {}, []
    action, body = html.unescape(m.group(1)), m.group(2)
    fields, buttons = {}, []
    for inp in re.finditer(r"<input[^>]*>", body, re.I):
        tag = inp.group(0)
        name = re.search(r"name=\"([^\"]+)\"", tag); typ = re.search(r"type=\"([^\"]+)\"", tag, re.I)
        val = re.search(r"value=\"([^\"]*)\"", tag)
        if not name: continue
        t = (typ.group(1).lower() if typ else "text")
        if t == "hidden": fields[html.unescape(name.group(1))] = html.unescape(val.group(1)) if val else ""
        elif t == "submit": buttons.append((html.unescape(name.group(1)), html.unescape(val.group(1)) if val else ""))
    return action, fields, buttons

def download() -> bytes:
    """Follow the terms-of-use form (accept, then download) until a zip arrives."""
    url, data = START, None
    for hop in range(6):
        req = urllib.request.Request(url, data=data)
        with opener.open(req, timeout=600) as r:
            ctype = r.headers.get("Content-Type", ""); disp = r.headers.get("Content-Disposition", "")
            body = r.read()
            log(f"hop {hop}: {r.geturl()} {r.status} {ctype} {disp} {len(body)} bytes")
            if body[:2] == b"PK": return body
            page = body.decode("utf-8", "replace")
            action, fields, buttons = forms(page)
            log("  buttons:", buttons, " fields:", list(fields)[:8])
            if not buttons: raise SystemExit("no button to press on " + r.geturl())
            # Prefer accept / download buttons.
            pick = next((b for b in buttons if re.search(r"ok|yes|accept|akzept|download|herunter|ja", b[0] + b[1], re.I)), buttons[0])
            fields[pick[0]] = pick[1]
            url = urllib.parse.urljoin(r.geturl(), action or r.geturl())
            data = urllib.parse.urlencode(fields).encode()
    raise SystemExit("the AIPS download did not start")

class Tables(HTMLParser):
    """Rows of cell texts for every table, plus the paragraphs (for the indication)."""
    def __init__(self):
        super().__init__(); self.tables, self.paras = [], []; self._t = []; self._row = None; self._cell = None; self._p = None
    def handle_starttag(self, tag, attrs):
        if tag == "table": self._t.append([])
        elif tag == "tr" and self._t: self._row = []
        elif tag in ("td", "th") and self._row is not None: self._cell = []
        elif tag == "p" and self._cell is None: self._p = []
        elif tag == "br":
            if self._cell is not None: self._cell.append(" ")
    def handle_endtag(self, tag):
        if tag in ("td", "th") and self._cell is not None and self._row is not None:
            self._row.append(re.sub(r"\s+", " ", "".join(self._cell)).strip()); self._cell = None
        elif tag == "tr" and self._row is not None and self._t:
            if any(self._row): self._t[-1].append(self._row)
            self._row = None
        elif tag == "table" and self._t: self.tables.append(self._t.pop())
        elif tag == "p" and self._p is not None:
            t = re.sub(r"\s+", " ", "".join(self._p)).strip()
            if t: self.paras.append(t)
            self._p = None
    def handle_data(self, d):
        if self._cell is not None: self._cell.append(d)
        elif self._p is not None: self._p.append(d)

# A CFTR variant name as the labels print it (legacy, protein or splice notation, complex with ";").
VARIANT = re.compile(r"^(?:[ACDEFGHIKLMNPQRSTVWY]\d{1,4}(?:[ACDEFGHIKLMNPQRSTVWYX]|del|dup|fs)?[A-Za-z0-9]*|\d{2,5}(?:[+-]\d+(?:kb)?)?[ACGT]?(?:->|→|>)[ACGT]|\d{2,5}(?:[+-]\d+)?(?:ins|del|dup)[ACGT0-9]*|\d+del\d+|5T;TG1[23]|F508del|[A-Z]\d+.*;.*)$")
def names_in(tables):
    out = []
    for t in tables:
        flat = [c for row in t for c in row]
        cand = [c.strip(" *†‡§¶") for c in flat]
        hits = [c for c in cand if c and VARIANT.match(c)]
        if len(hits) >= 10: out.extend(hits)   # a mutation table, not a PK or AE table
    seen, uniq = set(), []
    for n in out:
        k = n.replace("→", "->")
        if k not in seen: seen.add(k); uniq.append(n)
    return uniq

def main():
    os.makedirs(OUT, exist_ok=True)
    blob = download()
    z = zipfile.ZipFile(io.BytesIO(blob))
    xml_name = max((n for n in z.namelist() if n.lower().endswith(".xml")), key=lambda n: z.getinfo(n).file_size)
    log("xml:", xml_name, z.getinfo(xml_name).file_size, "bytes")
    found = []
    with z.open(xml_name) as f:
        for ev, el in ET.iterparse(f, events=("end",)):
            if el.tag.split("}")[-1] != "medicalInformation": continue
            typ, lang = el.get("type"), el.get("lang")
            title = (el.findtext("{*}title") or el.findtext("title") or "").strip()
            if typ == "fi" and lang == "de" and any(p.lower() in title.lower() for p in PRODUCTS):
                content = el.findtext("{*}content") or el.findtext("content") or ""
                p = Tables(); p.feed(content)
                names = names_in(p.tables)
                ind = next((x for x in p.paras if re.search(r"zystische[rn]? Fibrose|CF\)", x)), None)
                found.append({"title": title, "authNrs": (el.findtext("{*}authNrs") or el.findtext("authNrs") or "").strip(),
                              "holder": (el.findtext("{*}authHolder") or el.findtext("authHolder") or "").strip(),
                              "indication": ind, "variantCount": len(names), "variants": names,
                              "tables": [t for t in p.tables if len(t) <= 400][:40]})
                log(f"  {title}: {len(names)} variant names in mutation tables")
            el.clear()
    json.dump({"source": START, "xml": xml_name, "products": found}, open(os.path.join(OUT, "aips_cf.json"), "w"), ensure_ascii=False, indent=1)
    log("products:", len(found))
    if not found:
        raw = z.read(xml_name)
        log("HEAD:", raw[:1500].decode("utf-8", "replace"))
        tags = {}
        for ev, el in ET.iterparse(io.BytesIO(raw), events=("start",)):
            k = el.tag.split("}")[-1]; tags[k] = tags.get(k, 0) + 1
        log("TAGS:", sorted(tags.items(), key=lambda x: -x[1])[:30])
        i = raw.find(b"Alyftrek")
        log("ALYFTREK CONTEXT:", raw[max(0, i - 1500):i + 500].decode("utf-8", "replace") if i >= 0 else "not found")
        raise SystemExit("no CFTR modulator found in the AIPS XML")

if __name__ == "__main__":
    main()
