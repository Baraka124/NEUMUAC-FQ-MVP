/**
 * One document model for every export. Each export is previewed as a typeset page
 * and saved as a designed PDF; the original data file (CSV, Markdown, JSON) stays
 * available as a secondary download for analysis tools.
 */
export interface Span{readonly text:string;readonly href?:string;readonly strong?:boolean}
export type Inline=readonly Span[];
export interface MetaItem{readonly label:string;readonly value:Inline}
export interface TableColumn{readonly label:string;readonly align?:'left'|'right'}
export type Block=
 |{readonly type:'heading';readonly level:1|2|3;readonly text:string}
 |{readonly type:'paragraph';readonly text:Inline;readonly tone?:'muted'}
 |{readonly type:'meta';readonly items:readonly MetaItem[]}
 |{readonly type:'list';readonly items:readonly Inline[];readonly ordered?:boolean}
 |{readonly type:'table';readonly columns:readonly TableColumn[];readonly rows:readonly (readonly Inline[])[];readonly caption?:string}
 |{readonly type:'note';readonly text:Inline;readonly tone:'info'|'caution'};
export interface DataFile{readonly filename:string;readonly mime:string;readonly content:string;readonly label:string}
export interface ExportDocument{
 /** Short kind shown above the title, e.g. "Batch variant lookup". */
 readonly kind:string;
 readonly title:string;
 readonly subtitle?:string;
 readonly generatedAt:string;
 readonly meta:readonly MetaItem[];
 readonly blocks:readonly Block[];
 /** Base filename without extension, used for the PDF. */
 readonly filename:string;
 readonly dataFile?:DataFile;
 readonly orientation?:'portrait'|'landscape'|'auto';
 readonly footnote?:string;
 /** Data versions and, when issued, the verification code printed on every page. */
 readonly stamp?:{readonly versions:string;readonly code?:string;readonly verifyUrl?:string};
}

export const DEFAULT_FOOTNOTE='Research information from neumuacFQ. Not clinically validated; not a clinical report.';
const URL_RE=/(https:\/\/[^\s<>()]+[^\s<>().,;:!?'"])/g;

/** Plain text to spans, turning https URLs into links. */
export function inline(text:string|number|null|undefined,opts:{strong?:boolean}={}):Inline{
 const s=text===null||text===undefined?'':String(text);
 const out:Span[]=[];let last=0;
 for(const m of s.matchAll(URL_RE)){
  const i=m.index??0;if(i>last)out.push(span(s.slice(last,i),opts));
  out.push({text:m[0],href:m[0],...(opts.strong?{strong:true}:{})});last=i+m[0].length;
 }
 if(last<s.length||!out.length)out.push(span(s.slice(last),opts));
 return Object.freeze(out);
}
const span=(text:string,o:{strong?:boolean})=>o.strong?{text,strong:true}:{text};
export const plain=(i:Inline)=>i.map(s=>s.text).join('');
export function safeFilename(base:string):string{
 return base.normalize('NFKD').replace(/[^\w.-]+/g,'-').replace(/-+/g,'-').replace(/^-|-$/g,'').slice(0,120)||'neumuacFQ-export';
}
export function nowIso():string{return new Date().toISOString();}
