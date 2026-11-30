/** The single document preview: any export opens it instead of downloading straight away. */
import {shallowRef} from 'vue';
import {csvToBlocks,jsonToBlocks,markdownToDocument} from './convert';
import {DEFAULT_FOOTNOTE,inline,nowIso,type Block,type DataFile,type ExportDocument,type MetaItem} from './model';
import {saveBlob} from './save';
import {track} from '../services/usage';

export const previewDocument=shallowRef<ExportDocument|null>(null);
let returnFocus:HTMLElement|null=null;
export function openPreview(doc:ExportDocument):void{
 track('export_preview',{props:{kind:doc.kind}});
 returnFocus=document.activeElement instanceof HTMLElement?document.activeElement:null;
 previewDocument.value=doc;
}
export function closePreview():void{
 previewDocument.value=null;
 const el=returnFocus;returnFocus=null;
 if(el&&el.isConnected)window.setTimeout(()=>el.focus(),0);
}
export function downloadDataFile(file:DataFile):void{
 saveBlob(new Blob([file.content],{type:file.mime}),file.filename);
}

const MIME={csv:'text/csv;charset=utf-8',md:'text/markdown;charset=utf-8',json:'application/json;charset=utf-8'} as const;
const LABEL={csv:'CSV',md:'Markdown',json:'JSON'} as const;
export type DataKind=keyof typeof MIME;

export interface ExportInput{
 /** The exact data file as it was exported before (content and filename unchanged). */
 readonly content:string;readonly filename:string;readonly format:DataKind;
 readonly kind:string;
 /** Defaults to the Markdown title or the kind. */
 readonly title?:string;readonly subtitle?:string|null|undefined;
 readonly meta?:readonly MetaItem[];
 readonly intro?:readonly Block[];
 readonly orientation?:ExportDocument['orientation'];
 readonly footnote?:string;
}
const meta=(label:string,value:string|number)=>({label,value:inline(value)});
export {meta};

/** Build the document for an existing export, keeping its data file for download. */
export function exportDocument(input:ExportInput):ExportDocument{
 const base=input.filename.replace(/\.(csv|md|json)$/i,'');
 const dataFile:DataFile={filename:input.filename,mime:MIME[input.format],content:input.content,label:LABEL[input.format]};
 let title=input.title??input.kind;let blocks:Block[]=[];let docMeta:MetaItem[]=[...(input.meta??[])];
 if(input.format==='csv')blocks=csvToBlocks(input.content);
 else if(input.format==='md'){const d=markdownToDocument(input.content);if(!input.title&&d.title)title=d.title.replace(/^neumuacFQ\s*[—–-]\s*/i,'');docMeta=[...docMeta,...d.meta];blocks=[...d.blocks];}
 else{let parsed:unknown;try{parsed=JSON.parse(input.content);}catch{parsed=input.content;}blocks=jsonToBlocks(parsed);}
 return Object.freeze({kind:input.kind,title,...(input.subtitle?{subtitle:input.subtitle}:{}),generatedAt:nowIso(),meta:docMeta,
  blocks:[...(input.intro??[]),...blocks],filename:base,dataFile,orientation:input.orientation??'auto',footnote:input.footnote??DEFAULT_FOOTNOTE});
}
export function previewExport(input:ExportInput):void{openPreview(exportDocument(input));}
