import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {describe,expect,it} from 'vitest';
import {PDFDocument,PDFName} from 'pdf-lib';
import {csvToBlocks,humanLabel,jsonToBlocks,markdownToDocument,parseCsv,PREVIEW_ROW_LIMIT} from './convert';
import {inline,plain,safeFilename,type ExportDocument} from './model';
import {chooseLandscape,renderPdf} from './pdf';

const font=(n:string)=>new Uint8Array(readFileSync(resolve(__dirname,'../../public/fonts/pdf/'+n)));
const assets={regular:font('Inter-Regular.ttf'),semibold:font('Inter-SemiBold.ttf'),italic:font('Inter-Italic.ttf')};
const base:Omit<ExportDocument,'blocks'>={kind:'Test export',title:'ΔF508 review → summary',generatedAt:'2026-11-30T10:00:00Z',meta:[{label:'Variant',value:inline('F508del')}],filename:'t'};

describe('document converters',()=>{
 it('parses RFC 4180 CSV with quotes, doubled quotes, CRLF and BOM',()=>{
  expect(parseCsv('﻿a,b\r\n"x, y","say ""hi"""\r\n\r\n3,\n')).toEqual([['a','b'],['x, y','say "hi"'],['3','']]);
 });
 it('turns CSV into a table: readable labels, numeric alignment, short links, formula guard removed',()=>{
  const [t]=csvToBlocks('variant_id,legacyName,source_url,note\n7,F508del,https://www.ncbi.nlm.nih.gov/clinvar/variation/7105/,\'=SUM(A1)\n');
  expect(t).toMatchObject({type:'table',columns:[{label:'Variant ID',align:'right'},{label:'Legacy name'},{label:'Source URL'},{label:'Note'}]});
  if(t?.type!=='table')throw new Error();
  expect(t.rows[0]![2]).toEqual([{text:'ncbi.nlm.nih.gov/clinvar/variation/7105',href:'https://www.ncbi.nlm.nih.gov/clinvar/variation/7105/'}]);
  expect(plain(t.rows[0]![3]!)).toBe('=SUM(A1)');
 });
 it('caps the preview and says so',()=>{
  const csv='a\n'+Array.from({length:PREVIEW_ROW_LIMIT+5},(_,i)=>i).join('\n');
  const blocks=csvToBlocks(csv);
  expect(blocks[1]).toMatchObject({type:'note'});
 });
 it('reads export Markdown: title, leading meta, headings, lists, escapes and links',()=>{
  const d=markdownToDocument('# neumuacFQ — Packet\n\nVariant record: 18\nStatus: Review only\n\n## Fields\n- Conflict #3: protein\\_name\n- See https://pubmed.ncbi.nlm.nih.gov/1/\n\nPlain text\ncontinues here.\n\n| A | B |\n|---|---|\n| 1 | **two** |\n');
  expect(d.title).toBe('neumuacFQ — Packet');
  expect(d.meta.map(m=>m.label)).toEqual(['Variant record','Status']);
  expect(d.blocks.map(b=>b.type)).toEqual(['heading','list','paragraph','table']);
  const list=d.blocks[1];if(list?.type!=='list')throw new Error();
  expect(plain(list.items[0]!)).toBe('Conflict #3: protein_name');
  expect(list.items[1]!.some(s=>s.href==='https://pubmed.ncbi.nlm.nih.gov/1/')).toBe(true);
  expect(plain((d.blocks[2] as unknown as {text:Parameters<typeof plain>[0]}).text)).toBe('Plain text continues here.');
 });
 it('lays out JSON exports as meta, tables and sections',()=>{
  const b=jsonToBlocks({schemaVersion:1,variantId:'18',items:[{pmid:'1',title:'A'},{pmid:'2',title:'B'}],nested:{ok:true}});
  expect(b.map(x=>x.type)).toEqual(['meta','heading','table','heading','meta']);
  expect(humanLabel('sourceSnapshotSha256')).toBe('Source snapshot sha256');
 });
 it('keeps filenames safe',()=>{expect(safeFilename('neumuacFQ ΔF508 / report?')).toBe('neumuacFQ-F508-report');});
});

describe('PDF renderer',()=>{
 it('renders a designed, paginated, linked PDF with document metadata',async()=>{
  const rows=Array.from({length:120},(_,i)=>[inline(i),inline('c.1521_1523delCTT'),[{text:'pubmed',href:'https://pubmed.ncbi.nlm.nih.gov/'+(i+1)+'/'}]]);
  const bytes=await renderPdf({...base,blocks:[{type:'heading',level:2,text:'Section'},{type:'paragraph',text:inline('Text with ★★☆☆ and a control\u0007char.')},
   {type:'table',columns:[{label:'N',align:'right'},{label:'cDNA'},{label:'Link'}],rows},{type:'note',tone:'caution',text:inline('Caution note.')}]},assets);
  const pdf=await PDFDocument.load(bytes);
  expect(pdf.getPageCount()).toBeGreaterThan(2);
  expect(pdf.getTitle()).toBe(base.title);
  expect(pdf.getAuthor()).toBe('neumuacFQ');
  const annots=pdf.getPages().reduce((n,p)=>n+(p.node.Annots()?.size()??0),0);
  expect(annots).toBe(120);
  expect(pdf.catalog.get(PDFName.of('ViewerPreferences'))).toBeTruthy();
 });
 it('turns wide tables landscape unless the document says otherwise',()=>{
  const wide={...base,blocks:[{type:'table' as const,columns:Array.from({length:8},(_,i)=>({label:'c'+i})),rows:[]}]};
  expect(chooseLandscape(wide)).toBe(true);
  expect(chooseLandscape({...wide,orientation:'portrait'})).toBe(false);
  expect(chooseLandscape({...base,blocks:[]})).toBe(false);
 });
});
