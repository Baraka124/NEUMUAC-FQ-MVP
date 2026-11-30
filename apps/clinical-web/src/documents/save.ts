/** Save a Blob as a file through a temporary object URL. */
export function saveBlob(blob:Blob,filename:string):void{
 const url=URL.createObjectURL(blob);
 try{const a=document.createElement('a');a.href=url;a.download=filename;a.rel='noopener';document.body.appendChild(a);a.click();a.remove();}
 finally{window.setTimeout(()=>URL.revokeObjectURL(url),10000);}
}
