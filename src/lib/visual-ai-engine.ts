/** Server-side, localhost only. V4 is opt-in; a valid empty result never triggers fallback. */
export const V4_MODEL='gu-fashionclip-symmetric-v4-pilot1';
export type VisualHit={id:string;score:number;referenceCount?:number};
export type VisualEngine='FASHION_V4'|'CLIP';
type Result={ready:true;engine:VisualEngine;hits:VisualHit[]}|{ready:false;hits:[]};
type Options={v4Enabled:boolean;clipPort:number;token:string;category:string;type:string;image:Uint8Array;fetcher?:typeof fetch};
export async function searchVisualEngines(o:Options):Promise<Result>{
 const fetcher=o.fetcher??fetch;
 const attempts:{engine:VisualEngine;port:number;timeout:number}[]=o.v4Enabled?
  [{engine:'FASHION_V4',port:3396,timeout:8000},{engine:'CLIP',port:o.clipPort,timeout:10000}]:
  [{engine:'CLIP',port:o.clipPort,timeout:20000}];
 for(const a of attempts){
  if(!Number.isInteger(a.port)||a.port<1024||a.port>65535||(a.engine==='CLIP'&&a.port===3396))continue;
  try{
   const raw=await fetcher(`http://127.0.0.1:${a.port}/search`,{
    method:'POST',headers:{'Content-Type':o.type,'X-GU-Visual-Token':o.token,'X-GU-Category':encodeURIComponent(o.category)},
    body:new Uint8Array(o.image),signal:AbortSignal.timeout(a.timeout),cache:'no-store',redirect:'error'
   });
   if(!raw.ok){if(raw.status===400||raw.status===413||raw.status===415)return {ready:false,hits:[]};continue;}
   const p=await raw.json() as {ready?:boolean;model?:string;hits?:unknown[]};
   if(p?.ready!==true||!Array.isArray(p.hits)||(a.engine==='FASHION_V4'&&p.model!==V4_MODEL))continue;
   const hits:VisualHit[]=[];const seen=new Set<string>();
   for(const value of p.hits){
    const h=value as Partial<VisualHit>|null;
    if(!h||typeof h.id!=='string'||!/^[A-Za-z0-9_-]{10,128}$/.test(h.id)||typeof h.score!=='number'||!Number.isFinite(h.score)||h.score< -1||h.score>1||seen.has(h.id))continue;
    seen.add(h.id);hits.push({id:h.id,score:h.score,referenceCount:h.referenceCount});
    if(hits.length===(o.v4Enabled?5:8))break;
   }
   // Malformed non-empty worker response is not a genuine empty result.
   if(p.hits.length&&!hits.length)continue;
   return {ready:true,engine:a.engine,hits};
  }catch{/* unavailable or malformed: try the next local engine */}
 }
 return {ready:false,hits:[]};
}
