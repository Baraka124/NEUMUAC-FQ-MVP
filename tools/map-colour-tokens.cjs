// One-off migration used for "Style foundation 4/n" (design tokens). Kept for re-runs on new files.
// Role-aware literal colour -> design token mapper. Usage: node map.cjs <appDir> [--write] [--threshold=0.05]
const fs=require('fs'),path=require('path');
const app=process.argv[2];const WRITE=process.argv.includes('--write');
const TH=+(process.argv.find(a=>a.startsWith('--threshold='))||'=0.05').split('=')[1];
const postcss=require(path.join(app,'node_modules/postcss'));
const tok=fs.readFileSync(path.join(app,'src/design-tokens.css'),'utf8');
const blocks=tok.split(/html:has/);const parseVars=s=>Object.fromEntries([...s.matchAll(/--(nfq-[\w-]+):(#[0-9a-f]{6})/g)].map(m=>[m[1],m[2]]));
const light=parseVars(blocks[0]);const mid={...light,...parseVars(blocks[1])};
const ROLE={
 text:['nfq-ink','nfq-ink-2','nfq-ink-3','nfq-on-accent','nfq-side-text','nfq-side-muted','nfq-accent-text','nfq-accent-deep','nfq-success','nfq-warning','nfq-danger','nfq-side'],
 surface:['nfq-canvas','nfq-paper','nfq-sunken','nfq-hover','nfq-side','nfq-side-raised','nfq-brand','nfq-accent-text','nfq-accent-soft','nfq-success-soft','nfq-warning-soft','nfq-danger-soft','nfq-ink','nfq-success','nfq-danger','nfq-line','nfq-line-strong'],
 line:['nfq-line','nfq-line-strong','nfq-brand','nfq-accent-text','nfq-focus','nfq-success','nfq-warning','nfq-danger','nfq-ink-3','nfq-paper','nfq-ink','nfq-side','nfq-side-raised'],
};
function role(prop){prop=prop.toLowerCase();
 if(/^(color|caret-color|-webkit-text-fill-color)$/.test(prop))return'text';
 if(/^(background|background-color|background-image|fill)$/.test(prop))return'surface';
 if(/^(border|outline|stroke|box-shadow|text-decoration|column-rule|accent-color)/.test(prop))return'line';
 return null;}
const lin=c=>(c/=255)<=0.04045?c/12.92:((c+0.055)/1.055)**2.4;
function ok(h){const[r,g,b]=[1,3,5].map(i=>lin(parseInt(h.slice(i,i+2),16)));
 const l=Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b),m=Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b),s=Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b);
 return[.2104542553*l+.793617785*m-.0040720468*s,1.9779984951*l-2.428592205*m+.4505937099*s,.0259040371*l+.7827717662*m-.808675766*s];}
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
function norm(lit){lit=lit.toLowerCase();let m;
 if((m=lit.match(/^#([0-9a-f]{3})$/)))return'#'+[...m[1]].map(c=>c+c).join('');
 if((m=lit.match(/^#([0-9a-f]{6})$/)))return lit;
 if(lit==='white')return'#ffffff';if(lit==='black')return'#000000';
 if((m=lit.match(/^rgb\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)\s*\)$/)))return'#'+m.slice(1).map(n=>(+n).toString(16).padStart(2,'0')).join('');
 return null;}
const LIT=/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b|\brgb\(\s*\d+[\s,]+\d+[\s,]+\d+\s*\)|\bwhite\b/g;
const stats={mapped:0,kept:0,byToken:{},far:{}};
const SIDE=['nfq-side','nfq-side-raised','nfq-side-text','nfq-side-muted','nfq-brand','nfq-on-accent','nfq-line-strong'];
const SIDE_SEL=/(sidebar|workspace-nav|staff-access-link|staff-link|nav-glyph|nav-name)/;
function mapDecl(decl,midnight,sidebar){
 if(decl.prop.startsWith('--'))return; // custom property definitions handled separately below
 const r=role(decl.prop);if(!r)return;
 const pal=midnight?mid:light;
 decl.value=decl.value.replace(LIT,(lit,off,str)=>{
  if(/url\(/.test(str))return lit;
  const h=norm(lit);if(!h)return lit;
  let best=null,bd=9;for(const t of (sidebar?SIDE.filter(x=>x!=='nfq-line-strong'||r==='line'):ROLE[r].filter(x=>!x.startsWith('nfq-side')))){const d=dist(ok(h),ok(pal[t]));if(d<bd){bd=d;best=t}}
  if(bd>TH&&r==='text'&&!sidebar){ // text fallback: tinted greys by lightness, tinted inks by hue family
   const o=ok(h),C=Math.hypot(o[1],o[2]);
   if(C<0.07&&(midnight?o[0]>0.45:o[0]<0.8)){bd=0;best=['nfq-ink','nfq-ink-2','nfq-ink-3'].reduce((x,y)=>Math.abs(ok(pal[y])[0]-o[0])<Math.abs(ok(pal[x])[0]-o[0])?y:x);}
   else{for(const t of ['nfq-accent-text','nfq-accent-deep','nfq-success','nfq-warning','nfq-danger']){const d2=dist(o,ok(pal[t]));if(d2<0.12&&d2<bd+0.12){if(bd>TH||d2<bd){bd=d2<=TH?d2:0;best=t}}}}
  }
  if(bd<=TH){stats.mapped++;stats.byToken[best]=(stats.byToken[best]||0)+1;return`var(--${best})`}
  stats.kept++;const k=`${r}:${h}`;stats.far[k]=(stats.far[k]||0)+1;return lit;});
}
function processCss(css,file){
 const root=postcss.parse(css,{from:file});
 root.walkDecls(decl=>{
  let p=decl.parent,sel='';while(p){if(p.selector)sel+=' '+p.selector;if(p.type==='atrule')sel+=' @'+p.params;p=p.parent}
  const own=decl.parent&&decl.parent.selector||'';mapDecl(decl,/midnight/.test(sel),SIDE_SEL.test(own)&&!/(^|[\s>+~,(])main\b|\.(page|workspace-frame|mobile-nav)\b/.test(own));
 });
 return root.toString();
}
const files=[];(function walk(d){for(const n of fs.readdirSync(d)){const p=path.join(d,n);if(fs.statSync(p).isDirectory())walk(p);else if(/\.(css|vue)$/.test(n)&&!/design-tokens\.css$/.test(n))files.push(p)}})(path.join(app,'src'));
let changedFiles=0;
for(const f of files){const src=fs.readFileSync(f,'utf8');let out;
 if(f.endsWith('.css'))out=processCss(src,f);
 else out=src.replace(/(<style[^>]*>)([\s\S]*?)(<\/style>)/g,(_,a,b,c)=>a+processCss(b,f)+c);
 if(out!==src){changedFiles++;if(WRITE)fs.writeFileSync(f,out)}}
const far=Object.entries(stats.far).sort((a,b)=>b[1]-a[1]);
console.log(JSON.stringify({threshold:TH,files:files.length,changedFiles,mapped:stats.mapped,kept:stats.kept,distinctKept:far.length,byToken:Object.fromEntries(Object.entries(stats.byToken).sort((a,b)=>b[1]-a[1])),topKept:far.slice(0,25)},null,0));
