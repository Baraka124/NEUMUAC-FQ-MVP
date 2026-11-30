/**
 * Converters from the existing export formats into document blocks. The data files
 * stay exactly as before; these only decide how they read on a page.
 */
import {inline,type Block,type Inline,type MetaItem,type Span,type TableColumn} from './model';

export const PREVIEW_ROW_LIMIT=3000;

/** RFC 4180 CSV (quoted fields, doubled quotes, CRLF), BOM tolerant. */
export function parseCsv(text:string):string[][]{
 const s=text.replace(/^﻿/,'');const rows:string[][]=[];let row:string[]=[];let field='';let q=false;
 for(let i=0;i<s.length;i++){
  const c=s[i]!;
  if(q){if(c==='"'){if(s[i+1]==='"'){field+='"';i++;}else q=false;}else field+=c;continue;}
  if(c==='"'&&field==='')q=true;
  else if(c===','){row.push(field);field='';}
  else if(c==='\n'||c==='\r'){if(c==='\r'&&s[i+1]==='\n')i++;row.push(field);rows.push(row);row=[];field='';}
  else field+=c;
 }
 if(field!==''||row.length){row.push(field);rows.push(row);}
 return rows.filter(r=>r.some(v=>v.trim()!==''));
}

/** Spreadsheet-injection guards prefix formulas with an apostrophe; show the value without it. */
const cell=(v:string)=>v.replace(/^'(?=[=+\-@\t\r])/,'');
/** A cell that is only a URL reads as a short link; the full address stays the target. */
export function shortUrl(u:string):string{return u.replace(/^https:\/\/(www\.)?/,'').replace(/\/$/,'');}
export function cellInline(v:string):Inline{const t=v.trim();return /^https:\/\/\S+$/.test(t)?[{text:shortUrl(t),href:t}]:inline(v);}
const numeric=(v:string)=>/^-?\d+(?:[.,]\d+)?%?$/.test(v.trim());
const HUMAN:Record<string,string>={id:'ID',url:'URL',pmid:'PMID',doi:'DOI',hgvs:'HGVS',cdna:'cDNA'};
export function humanLabel(key:string):string{
 const words=key.replace(/([a-z0-9])([A-Z])/g,'$1 $2').replace(/[_-]+/g,' ').trim().split(/\s+/);
 return words.map((w,i)=>HUMAN[w.toLowerCase()]??(i===0?w.charAt(0).toUpperCase()+w.slice(1):w.toLowerCase())).join(' ');
}

export function csvToBlocks(text:string,opts:{caption?:string}={}):Block[]{
 const rows=parseCsv(text);
 if(!rows.length)return [{type:'paragraph',text:inline('This export has no rows.'),tone:'muted'}];
 const header=rows[0]!;const body=rows.slice(1);
 const width=header.length;
 const columns:TableColumn[]=header.map((h,i)=>{
  const values=body.map(r=>r[i]??'').filter(v=>v.trim());
  return {label:humanLabel(h.trim()||'Column '+(i+1)),...(values.length&&values.every(numeric)?{align:'right' as const}:{})};
 });
 const shown=body.slice(0,PREVIEW_ROW_LIMIT).map(r=>Array.from({length:width},(_,i)=>cellInline(cell(r[i]??''))));
 const blocks:Block[]=[{type:'table',columns,rows:shown,...(opts.caption?{caption:opts.caption}:{})}];
 if(body.length>shown.length)blocks.push({type:'note',tone:'info',text:inline(`Showing the first ${shown.length.toLocaleString('en-GB')} of ${body.length.toLocaleString('en-GB')} rows. The data file contains every row.`)});
 return blocks;
}

/* ---------- Markdown (the subset the export generators write) ---------- */
function mdInline(src:string):Inline{
 const out:Span[]=[];
 const re=/\*\*(.+?)\*\*|\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g;let last=0;
 const push=(t:string,strong?:boolean)=>{if(t)out.push(...inline(unescape(t),strong?{strong:true}:{}));};
 for(const m of src.matchAll(re)){
  const i=m.index??0;push(src.slice(last,i));
  if(m[1]!==undefined)push(m[1],true);else out.push({text:unescape(m[2]!),href:m[3]!});
  last=i+m[0].length;
 }
 push(src.slice(last));
 return out.length?out:inline('');
}
const unescape=(s:string)=>s.replace(/\\([\\`*_{}[\]()#+\-.!|>])/g,'$1');
const META_LINE=/^([A-Z][A-Za-z0-9 ()/'’,-]{1,48}):\s+(\S.*)$/;

export interface MarkdownDocument{readonly title:string|null;readonly meta:readonly MetaItem[];readonly blocks:readonly Block[]}
/** Leading "Label: value" lines under the title become the document's meta block. */
export function markdownToDocument(md:string):MarkdownDocument{
 const lines=md.replace(/\r\n?/g,'\n').split('\n');
 let title:string|null=null;const meta:MetaItem[]=[];const blocks:Block[]=[];
 let para:string[]=[];let list:{ordered:boolean;items:Inline[]}|null=null;let table:string[][]|null=null;let pairs:MetaItem[]=[];
 let seenBody=false;
 const flushPara=()=>{if(para.length){blocks.push({type:'paragraph',text:mdInline(para.join(' '))});para=[];seenBody=true;}};
 const flushList=()=>{if(list){blocks.push({type:'list',ordered:list.ordered,items:list.items});list=null;seenBody=true;}};
 const flushTable=()=>{if(table&&table.length){const [h,...b]=table;blocks.push({type:'table',columns:h!.map(x=>({label:unescape(x)})),rows:b.map(r=>h!.map((_,i)=>mdInline(r[i]??'')))});seenBody=true;}table=null;};
 const flushPairs=()=>{
  if(!pairs.length)return;
  if(!seenBody&&!blocks.length)meta.push(...pairs);
  else if(pairs.length>1)blocks.push({type:'meta',items:pairs});
  else blocks.push({type:'paragraph',text:[{text:pairs[0]!.label+': ',strong:true},...pairs[0]!.value]});
  pairs=[];seenBody=true;
 };
 const flushAll=()=>{flushPara();flushList();flushTable();flushPairs();};
 for(const raw of lines){
  const line=raw.trimEnd();
  if(!line.trim()){flushAll();continue;}
  const h=/^(#{1,3})\s+(.*)$/.exec(line);
  if(h){flushAll();const level=h[1]!.length as 1|2|3;const text=unescape(h[2]!.trim());
   if(level===1&&title===null&&!blocks.length)title=text;else{blocks.push({type:'heading',level:level===1?2:level,text});seenBody=true;}continue;}
  if(/^\s*\|.*\|\s*$/.test(line)){
   flushPara();flushList();flushPairs();
   const cells=line.trim().slice(1,-1).split(/(?<!\\)\|/).map(c=>c.trim());
   if(cells.every(c=>/^:?-{2,}:?$/.test(c)))continue;
   (table??=[]).push(cells);continue;
  }
  flushTable();
  const li=/^\s*(?:([-*•])|(\d+)[.)])\s+(.*)$/.exec(line);
  if(li){flushPara();flushPairs();const ordered=!!li[2];if(list&&list.ordered!==ordered)flushList();(list??={ordered,items:[]}).items.push(mdInline(li[3]!));continue;}
  flushList();
  if(/^>\s?/.test(line)){flushPara();flushPairs();blocks.push({type:'note',tone:'info',text:mdInline(line.replace(/^>\s?/,''))});seenBody=true;continue;}
  if(/^-{3,}$/.test(line)){flushAll();continue;}
  const kv=META_LINE.exec(line);
  if(kv&&!para.length&&!/https?:$/.test(kv[1]!)){pairs.push({label:unescape(kv[1]!),value:mdInline(kv[2]!)});continue;}
  flushPairs();para.push(line.trim());
 }
 flushAll();
 return {title,meta,blocks};
}

/* ---------- JSON (portable scientific exports) ---------- */
const scalar=(v:unknown)=>v===null||['string','number','boolean'].includes(typeof v);
function fmt(v:unknown):string{
 if(v===null||v===undefined)return '—';
 if(typeof v==='boolean')return v?'Yes':'No';
 if(typeof v==='number')return Number.isInteger(v)?v.toLocaleString('en-GB'):String(v);
 if(typeof v==='string')return v;
 if(Array.isArray(v)&&v.every(scalar))return v.map(fmt).join(', ');
 const s=JSON.stringify(v);return s.length>240?s.slice(0,237)+'…':s;
}
export function jsonToBlocks(value:unknown,depth=0):Block[]{
 const blocks:Block[]=[];
 if(Array.isArray(value)){
  if(!value.length){blocks.push({type:'paragraph',text:inline('None recorded.'),tone:'muted'});return blocks;}
  if(value.every(scalar)){blocks.push({type:'list',items:value.map(v=>inline(fmt(v)))});return blocks;}
  const objs=value.filter((v):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v));
  const keys=[...new Set(objs.flatMap(o=>Object.keys(o)))];
  const simple=keys.filter(k=>objs.every(o=>scalar(o[k])||o[k]===undefined||(Array.isArray(o[k])&&(o[k] as unknown[]).every(scalar))));
  const cols=(simple.length?simple:keys).slice(0,8);
  blocks.push({type:'table',columns:cols.map(k=>({label:humanLabel(k)})),rows:objs.slice(0,PREVIEW_ROW_LIMIT).map(o=>cols.map(k=>cellInline(fmt(o[k]))))});
  const rest=keys.filter(k=>!cols.includes(k));
  if(rest.length)blocks.push({type:'note',tone:'info',text:inline('Further fields per row are in the data file: '+rest.map(humanLabel).join(', ')+'.')});
  return blocks;
 }
 if(typeof value==='object'&&value!==null){
  const entries=Object.entries(value as Record<string,unknown>);
  const sc=entries.filter(([,v])=>scalar(v)||(Array.isArray(v)&&v.every(scalar)&&v.length<=12));
  if(sc.length)blocks.push({type:'meta',items:sc.map(([k,v])=>({label:humanLabel(k),value:inline(fmt(v))}))});
  for(const [k,v] of entries){
   if(sc.some(([x])=>x===k))continue;
   blocks.push({type:'heading',level:depth===0?2:3,text:humanLabel(k)});
   if(depth>=2)blocks.push({type:'paragraph',text:inline(fmt(v))});else blocks.push(...jsonToBlocks(v,depth+1));
  }
  return blocks;
 }
 blocks.push({type:'paragraph',text:inline(fmt(value))});
 return blocks;
}
