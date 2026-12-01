/**
 * Designed PDF output for ExportDocument. Loaded on demand (dynamic import) so the
 * app bundle does not carry pdf-lib. Layout: letterhead on page 1, running header on
 * later pages, wrapped tables whose header repeats on each page, clickable links,
 * "Page x of y" and the research footnote on every page.
 */
import {PDFDocument,PDFName,PDFString,rgb,type PDFFont,type PDFImage,type PDFPage,type RGB} from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import {saveBlob} from './save';
// Bundled as hashed build assets so they ship with every deploy (the publish step copies assets/).
import interRegularUrl from '../assets/fonts/Inter-Regular.ttf?url';
import interSemiBoldUrl from '../assets/fonts/Inter-SemiBold.ttf?url';
import interItalicUrl from '../assets/fonts/Inter-Italic.ttf?url';
import lockupUrl from '../assets/brand/neumuacfq-lockup.png';
const LOCKUP_W=150,LOCKUP_RATIO=156/1234;
import {DEFAULT_FOOTNOTE,plain,safeFilename,type Block,type ExportDocument,type Inline,type MetaItem,type Span} from './model';

export interface PdfAssets{readonly regular:Uint8Array;readonly semibold:Uint8Array;readonly italic:Uint8Array;readonly logo?:Uint8Array|null}

const C={ink:hex('#14233c'),ink2:hex('#465973'),ink3:hex('#687b92'),line:hex('#e2e7ee'),lineStrong:hex('#c9d2de'),
 brand:hex('#2979ff'),link:hex('#2b66bb'),zebra:hex('#f6f8fb'),noteInfo:hex('#eef4ff'),noteCaution:hex('#fdf3e6'),caution:hex('#a15c07')};
function hex(h:string):RGB{const n=parseInt(h.slice(1),16);return rgb((n>>16&255)/255,(n>>8&255)/255,(n&255)/255);}

const A4={w:595.28,h:841.89};
const M={x:50,top:54,bottom:58};
interface Fonts{regular:PDFFont;semibold:PDFFont;italic:PDFFont}
interface Run{text:string;font:PDFFont;size:number;color:RGB;href?:string|undefined;width:number}
type Line={runs:Run[];width:number};

class Layout{
 pages:PDFPage[]=[];page!:PDFPage;y=0;W:number;H:number;
 constructor(readonly pdf:PDFDocument,readonly f:Fonts,readonly doc:ExportDocument,readonly landscape:boolean,readonly logo:PDFImage|null,readonly chars:Set<number>){
  this.W=landscape?A4.h:A4.w;this.H=landscape?A4.w:A4.h;
 }
 get contentW(){return this.W-2*M.x;}
 get bottom(){return M.bottom;}
 newPage(){
  this.page=this.pdf.addPage([this.W,this.H]);this.pages.push(this.page);
  if(this.pages.length===1)this.letterhead();else this.runningHeader();
 }
 ensure(h:number){if(this.y-h<this.bottom)this.newPage();}
 clean(s:string){let o='';for(const ch of s.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g,' ').replace(/\t/g,'  ')){const cp=ch.codePointAt(0)!;o+=this.chars.has(cp)||ch==='\n'?ch:'?';}return o;}
 text(s:string,x:number,y:number,font:PDFFont,size:number,color:RGB){const t=this.clean(s);if(t)this.page.drawText(t,{x,y,font,size,color});}
 width(s:string,font:PDFFont,size:number){return font.widthOfTextAtSize(this.clean(s),size);}
 rule(y:number,color=C.line,thickness=0.6,x1=M.x,x2=this.W-M.x){this.page.drawLine({start:{x:x1,y},end:{x:x2,y},thickness,color});}

 letterhead(){
  const top=this.H-M.top+14;let x=M.x;
  // The signature lockup (1234×156) is the letterhead; the plain name is only a fallback if the image fails.
  if(this.logo)this.page.drawImage(this.logo,{x,y:top-19,width:LOCKUP_W,height:LOCKUP_W*LOCKUP_RATIO});
  else this.text('neumuacFQ',x,top-5,this.f.semibold,11.5,C.ink);
  const right=this.doc.kind.toUpperCase();
  this.text(right,this.W-M.x-this.width(right,this.f.semibold,7.5),top-5,this.f.semibold,7.5,C.brand);
  const when='Generated '+fmtDate(this.doc.generatedAt);
  this.text(when,this.W-M.x-this.width(when,this.f.regular,7.5),top-16,this.f.regular,7.5,C.ink3);
  this.page.drawRectangle({x:M.x,y:top-27,width:this.contentW,height:1.6,color:C.brand});
  this.y=top-56;
 }
 runningHeader(){
  const top=this.H-M.top+14;
  let x=M.x;
  if(this.logo){const w=74;this.page.drawImage(this.logo,{x,y:top-8,width:w,height:w*LOCKUP_RATIO});x+=w+10;}
  const left=(this.logo?'':'neumuacFQ · ')+this.doc.title;
  this.text(truncate(left,this,this.f.semibold,8,this.contentW*0.7-(x-M.x)),x,top-6,this.f.semibold,8,C.ink2);
  const r=this.doc.kind;this.text(r,this.W-M.x-this.width(r,this.f.regular,8),top-6,this.f.regular,8,C.ink3);
  this.rule(top-13,C.lineStrong,0.6);
  this.y=top-34;
 }

 /** Break inline spans into lines that fit `maxW`. Long tokens (URLs, HGVS) break by character. */
 wrap(spans:Inline,maxW:number,size:number,base:{font?:PDFFont;color?:RGB}={}):Line[]{
  const lines:Line[]=[];let cur:Run[]=[];let w=0;
  const push=()=>{while(cur.length&&/^\s+$/.test(cur[cur.length-1]!.text)){w-=cur.pop()!.width;}lines.push({runs:cur,width:w});cur=[];w=0;};
  for(const s of spans){
   const font=s.strong?this.f.semibold:(base.font??this.f.regular);
   const color=s.href?C.link:(base.color??C.ink);
   for(const part of this.clean(s.text).split('\n').flatMap((p,i)=>i?['\n',p]:[p])){
    if(part==='\n'){push();continue;}
    for(const tok of part.split(/(\s+)/)){
     if(!tok)continue;
     const space=/^\s+$/.test(tok);if(space&&!cur.length)continue;
     const tw=font.widthOfTextAtSize(space?' ':tok,size);
     if(w+tw<=maxW||space){cur.push({text:space?' ':tok,font,size,color,href:s.href,width:tw});w+=tw;continue;}
     if(tw<=maxW){push();cur.push({text:tok,font,size,color,href:s.href,width:tw});w=tw;continue;}
     // Long tokens (URLs, HGVS) break after / _ . - first, then by character.
     for(const piece of tok.split(/(?<=[\/_.:;,=&?-])/)){
      const pw=font.widthOfTextAtSize(piece,size);
      if(w+pw<=maxW){cur.push({text:piece,font,size,color,href:s.href,width:pw});w+=pw;continue;}
      if(pw<=maxW){push();cur.push({text:piece,font,size,color,href:s.href,width:pw});w=pw;continue;}
      let chunk='';
      for(const ch of piece){
       const cw=font.widthOfTextAtSize(chunk+ch,size);
       if(w+cw>maxW&&(chunk||cur.length)){if(chunk){const c=font.widthOfTextAtSize(chunk,size);cur.push({text:chunk,font,size,color,href:s.href,width:c});w+=c;}push();chunk=ch;}
       else chunk+=ch;
      }
      if(chunk){const c=font.widthOfTextAtSize(chunk,size);cur.push({text:chunk,font,size,color,href:s.href,width:c});w+=c;}
     }
    }
   }
  }
  if(cur.length||!lines.length)push();
  return lines;
 }
 drawLine(line:Line,x:number,y:number,align:'left'|'right'='left',boxW=0){
  let cx=align==='right'?x+boxW-line.width:x;
  for(const r of line.runs){
   if(r.text.trim())this.page.drawText(r.text,{x:cx,y,font:r.font,size:r.size,color:r.color});
   if(r.href){
    this.page.drawLine({start:{x:cx,y:y-1.4},end:{x:cx+r.width,y:y-1.4},thickness:0.4,color:C.link});
    if(r.text.trim())this.link(r.href,cx,y-2.5,r.width,r.size+3);
   }
   cx+=r.width;
  }
 }
 link(url:string,x:number,y:number,w:number,h:number){
  if(!/^https:\/\//.test(url))return;
  const annot=this.pdf.context.obj({Type:'Annot',Subtype:'Link',Rect:[x,y,x+w,y+h],Border:[0,0,0],
   A:{Type:'Action',S:'URI',URI:PDFString.of(url)}});
  this.page.node.addAnnot(this.pdf.context.register(annot));
 }

 paragraph(text:Inline,o:{size?:number;color?:RGB;font?:PDFFont;indent?:number;gapAfter?:number}={}){
  const size=o.size??9.5,lead=size*1.42,indent=o.indent??0;
  const lines=this.wrap(text,this.contentW-indent,size,{color:o.color??C.ink,...(o.font?{font:o.font}:{})});
  for(const l of lines){this.ensure(lead);this.drawLine(l,M.x+indent,this.y-size);this.y-=lead;}
  this.y-=o.gapAfter??6;
 }
 title(){
  const lines=this.wrap([{text:this.doc.title}],this.contentW,19,{font:this.f.semibold});
  for(const l of lines){this.drawLine(l,M.x,this.y-19);this.y-=24;}
  if(this.doc.subtitle){this.y-=2;this.paragraph([{text:this.doc.subtitle}],{size:10.5,color:C.ink2,gapAfter:4});}
  this.y-=6;
 }
 meta(items:readonly MetaItem[]){
  if(!items.length)return;
  const cols=this.landscape?4:3,gap=16,cw=(this.contentW-gap*(cols-1))/cols;
  this.rule(this.y,C.line);this.y-=10;
  for(let i=0;i<items.length;i+=cols){
   const row=items.slice(i,i+cols).map(it=>({label:it.label.toUpperCase(),lines:this.wrap(it.value,cw,9,{font:this.f.regular})}));
   const h=10+Math.min(4,Math.max(...row.map(r=>r.lines.length)))*12.4+8;
   this.ensure(h);
   row.forEach((r,j)=>{
    const x=M.x+j*(cw+gap);
    this.text(truncate(r.label,this,this.f.semibold,6.8,cw),x,this.y-7,this.f.semibold,6.8,C.ink3);
    r.lines.slice(0,4).forEach((l,k)=>this.drawLine(l,x,this.y-20-k*12.4));
   });
   this.y-=h;
  }
  this.rule(this.y+3,C.line);this.y-=14;
 }
 heading(level:1|2|3,text:string){
  // Keep a heading with what follows: never strand it at the foot of a page.
  const size=level===3?10.5:13;const need=size+(level===3?95:120);
  this.ensure(need);
  this.y-=level===3?6:12;
  const lines=this.wrap([{text}],this.contentW,size,{font:this.f.semibold});
  for(const l of lines){this.drawLine(l,M.x,this.y-size);this.y-=size*1.35;}
  if(level!==3){this.rule(this.y+1,C.line,0.6);this.y-=8;}else this.y-=3;
 }
 list(items:readonly Inline[],ordered:boolean){
  const size=9.5,lead=size*1.42,indent=16;
  items.forEach((it,i)=>{
   const lines=this.wrap(it,this.contentW-indent,size);
   this.ensure(lead);
   const mark=ordered?(i+1)+'.':'•';
   this.text(mark,M.x+(ordered?0:4),this.y-size,ordered?this.f.regular:this.f.semibold,size,ordered?C.ink3:C.brand);
   for(const l of lines){this.ensure(lead);this.drawLine(l,M.x+indent,this.y-size);this.y-=lead;}
   this.y-=2;
  });
  this.y-=5;
 }
 note(text:Inline,tone:'info'|'caution'){
  const size=8.8,lead=size*1.45,pad=9;
  const lines=this.wrap(text,this.contentW-2*pad-4,size,{color:C.ink2});
  const h=lines.length*lead+2*pad-2;
  this.ensure(Math.min(h,120));
  const startY=this.y;
  this.page.drawRectangle({x:M.x,y:startY-h,width:this.contentW,height:h,color:tone==='caution'?C.noteCaution:C.noteInfo});
  this.page.drawRectangle({x:M.x,y:startY-h,width:2.4,height:h,color:tone==='caution'?C.caution:C.brand});
  let y=startY-pad;
  for(const l of lines){this.drawLine(l,M.x+pad+4,y-size+1);y-=lead;}
  this.y=startY-h-10;
 }
 table(block:Extract<Block,{type:'table'}>){
  const size=8.2,head=6.9,lead=size*1.38,padX=5,padY=4.2;
  const cols=block.columns;const n=cols.length;if(!n)return;
  const W=this.contentW;
  // Natural widths from content (capped) and minimums from the longest word.
  const sample=block.rows.slice(0,400);
  const desired=cols.map((c,i)=>{
   const hw=Math.max(...c.label.toUpperCase().split(/\s+/).map(w=>this.width(w,this.f.semibold,head)));
   const cw=Math.max(0,...sample.map(r=>this.width(plain(r[i]??[]),this.f.regular,size)));
   return Math.min(Math.max(hw,cw)+2*padX+1,W*0.45);
  });
  const minW=cols.map((c,i)=>{
   const words=[c.label.toUpperCase(),...sample.flatMap(r=>plain(r[i]??[]).split(/\s+/))];
   const longest=Math.max(...words.map(w=>this.width(w,c.label.toUpperCase()===w?this.f.semibold:this.f.regular,c.label.toUpperCase()===w?head:size)));
   return Math.min(longest+2*padX,W/n*1.6,desired[i]!);
  });
  let widths:number[];
  const sumD=desired.reduce((a,b)=>a+b,0),sumM=minW.reduce((a,b)=>a+b,0);
  if(sumD<=W)widths=desired.map(d=>d*W/sumD);
  else if(sumM>=W)widths=minW.map(m=>m*W/sumM);
  else{const extra=W-sumM,flex=sumD-sumM;widths=minW.map((m,i)=>m+(desired[i]!-m)*extra/flex);}
  const xs=widths.reduce<number[]>((a,w,i)=>(a.push(i?a[i-1]!+widths[i-1]!:M.x),a),[]);

  const headLines=cols.map((c,i)=>this.wrap([{text:c.label.toUpperCase()}],widths[i]!-2*padX,head,{font:this.f.semibold,color:C.ink3}));
  const headH=Math.max(...headLines.map(l=>l.length))*head*1.35+2*padY+1;
  const drawHead=()=>{
   headLines.forEach((ls,i)=>ls.forEach((l,k)=>this.drawLine(l,xs[i]!+padX,this.y-padY-head-k*head*1.35,cols[i]!.align??'left',widths[i]!-2*padX)));
   this.y-=headH;this.rule(this.y,C.ink,0.9,M.x,M.x+W);
  };
  if(block.caption){this.ensure(headH+lead*3+16);this.paragraph([{text:block.caption,strong:true}],{size:9,gapAfter:4});}
  this.ensure(headH+lead+2*padY);drawHead();
  block.rows.forEach((row,ri)=>{
   let cells=cols.map((_,i)=>this.wrap(row[i]??[],widths[i]!-2*padX,size));
   while(cells.some(c=>c.length)){
    const avail=this.y-this.bottom-2*padY;
    const fit=Math.floor(avail/lead);
    const need=Math.max(1,...cells.map(c=>c.length));
    if(fit<Math.min(need,3)){this.newPage();drawHead();continue;}
    const take=Math.min(need,fit);
    const h=take*lead+2*padY;
    if(ri%2===1)this.page.drawRectangle({x:M.x,y:this.y-h,width:W,height:h,color:C.zebra});
    cells.forEach((c,i)=>c.slice(0,take).forEach((l,k)=>this.drawLine(l,xs[i]!+padX,this.y-padY-size+0.5-k*lead,cols[i]!.align??'left',widths[i]!-2*padX)));
    this.y-=h;this.rule(this.y,C.line,0.5,M.x,M.x+W);
    cells=cells.map(c=>c.slice(take));
   }
  });
  this.y-=14;
 }
 footers(){
  const total=this.pages.length;const note=this.doc.footnote??DEFAULT_FOOTNOTE;
  this.pages.forEach((p,i)=>{
   this.page=p;const y=M.bottom-26;
   this.rule(y+12,C.line,0.6);
   const pg=`Page ${i+1} of ${total}`;
   this.text(truncate(note,this,this.f.regular,7,this.contentW-80),M.x,y,this.f.regular,7,C.ink3);
   this.text(pg,this.W-M.x-this.width(pg,this.f.semibold,7.2),y,this.f.semibold,7.2,C.ink2);
   const st=this.doc.stamp;
   if(st){
    const code=st.code?'Verify '+st.code+' · ':'';
    const line=code+'Data: '+st.versions;
    this.text(truncate(line,this,this.f.regular,6.6,this.contentW),M.x,y-10,this.f.regular,6.6,C.ink3);
    if(st.code&&st.verifyUrl){const w=this.width(code,this.f.regular,6.6);
     this.page.node.addAnnot(this.pdf.context.register(this.pdf.context.obj({Type:'Annot',Subtype:'Link',Rect:[M.x,y-12,M.x+w,y-3],Border:[0,0,0],A:{Type:'Action',S:'URI',URI:PDFString.of(st.verifyUrl)}})));}
   }
  });
 }
}
function truncate(s:string,l:Layout,font:PDFFont,size:number,max:number){
 if(l.width(s,font,size)<=max)return s;let t=s;
 while(t.length>1&&l.width(t+'…',font,size)>max)t=t.slice(0,-1);
 return t+'…';
}
function fmtDate(iso:string){const d=new Date(iso);return Number.isNaN(d.getTime())?iso:d.toLocaleString('en-GB',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',timeZoneName:'short'});}

export function chooseLandscape(doc:ExportDocument):boolean{
 if(doc.orientation==='landscape')return true;if(doc.orientation==='portrait')return false;
 return doc.blocks.some(b=>b.type==='table'&&b.columns.length>=7);
}

export async function renderPdf(doc:ExportDocument,assets:PdfAssets):Promise<Uint8Array>{
 const pdf=await PDFDocument.create();
 pdf.registerFontkit(fontkit);
 const f:Fonts={regular:await pdf.embedFont(assets.regular,{subset:true}),semibold:await pdf.embedFont(assets.semibold,{subset:true}),italic:await pdf.embedFont(assets.italic,{subset:true})};
 const chars=new Set<number>(f.regular.getCharacterSet());
 const logo=assets.logo?await pdf.embedPng(assets.logo).catch(()=>null):null;
 pdf.setTitle(doc.title);pdf.setSubject(doc.kind);pdf.setAuthor('neumuacFQ');pdf.setCreator('neumuacFQ');pdf.setProducer('neumuacFQ document engine');
 pdf.setCreationDate(new Date(doc.generatedAt));pdf.setLanguage('en');pdf.setKeywords(['CFTR','neumuacFQ',doc.kind]);
 pdf.catalog.set(PDFName.of('ViewerPreferences'),pdf.context.obj({DisplayDocTitle:true}));
 const L=new Layout(pdf,f,doc,chooseLandscape(doc),logo,chars);
 L.newPage();L.title();L.meta(doc.meta);
 for(const b of doc.blocks){
  if(b.type==='heading')L.heading(b.level,b.text);
  else if(b.type==='paragraph')L.paragraph(b.text,b.tone==='muted'?{color:C.ink3}:{});
  else if(b.type==='meta')L.meta(b.items);
  else if(b.type==='list')L.list(b.items,!!b.ordered);
  else if(b.type==='note')L.note(b.text,b.tone);
  else if(b.type==='table')L.table(b);
 }
 L.footers();
 return pdf.save();
}

/* ---------- browser helpers ---------- */
let assetCache:Promise<PdfAssets>|null=null;
export function loadPdfAssets():Promise<PdfAssets>{
 return assetCache??=(async()=>{
  const get=async(u:string)=>{const r=await fetch(u,{cache:'force-cache'});if(!r.ok)throw new Error('Font unavailable');return new Uint8Array(await r.arrayBuffer());};
  const [regular,semibold,italic]=await Promise.all([interRegularUrl,interSemiBoldUrl,interItalicUrl].map(get));
  return {regular:regular!,semibold:semibold!,italic:italic!,logo:await lockupImage(lockupUrl)};
 })().catch(e=>{assetCache=null;throw e;});
}
/** The signature lockup is never modified: it is downscaled in memory (aspect kept) for embedding. */
async function lockupImage(src:string):Promise<Uint8Array|null>{
 try{
  const img=new Image();img.decoding='async';img.src=src;await img.decode();
  const c=document.createElement('canvas');c.width=900;c.height=Math.round(900*img.naturalHeight/img.naturalWidth);const ctx=c.getContext('2d');if(!ctx)return null;
  ctx.imageSmoothingQuality='high';ctx.drawImage(img,0,0,c.width,c.height);
  const blob=await new Promise<Blob|null>(res=>c.toBlob(res,'image/png'));
  return blob?new Uint8Array(await blob.arrayBuffer()):null;
 }catch{return null;}
}
export async function downloadPdf(doc:ExportDocument):Promise<string>{
 const bytes=await renderPdf(doc,await loadPdfAssets());
 const name=safeFilename(doc.filename)+'.pdf';
 saveBlob(new Blob([bytes as BlobPart],{type:'application/pdf'}),name);
 return name;
}
export type {Span};
