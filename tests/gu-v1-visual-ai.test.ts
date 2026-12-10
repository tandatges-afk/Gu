import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';

const root=resolve('.');
const read=(p:string)=>readFileSync(resolve(root,p),'utf8');

test('GU v1 keeps the existing image finder layout and filters; AI only runs on search',()=>{
 const ui=read('src/components/GuVisualFinder.tsx');
 assert.match(ui,/Danh mục cần tìm/);
 assert.match(ui,/Tất cả danh mục/);
 assert.match(ui,/Tìm sản phẩm/);
 assert.match(ui,/v5\/visual-ai-search/);
 assert.match(ui,/rankVisualCandidates/); // existing fallback
 assert.doesNotMatch(ui,/GU AI Search|Tìm kiếm bằng AI/);
});
test('GU v1 AI route authenticates staff, limits photo bytes, uses localhost only, filters archived and category',()=>{
 const api=read('src/app/api/v5/visual-ai-search/route.ts');
 for(const fragment of ['staffUser(req)','boundedUploadBytes(req)',"s.data()?.category===category","!s.data()?.archivedAt",'GU_VISUAL_AI_ENABLED']) assert.ok(api.includes(fragment),fragment);
 assert.match(read('src/lib/visual-ai-engine.ts'),/127\.0\.0\.1:/);
 assert.doesNotMatch(api+read('src/lib/visual-ai-engine.ts'),/res\.cloudinary|fetch(?:er)?\(\s*['"`]https:\/\//);
});
test('GU v1 separate AI worker uses pretrained CLIP and indexes ONLY product images',()=>{
 const worker=read('visual-ai/worker.py');
 assert.match(worker,/CLIPModel\.from_pretrained/);
 assert.match(worker,/CLIPProcessor\.from_pretrained/);
 assert.match(worker,/gu_visual_ai_index/);
 assert.match(worker,/127\.0\.0\.1/);
 assert.match(worker,/products\//);
 assert.match(worker,/if category != 'ALL' and cat != category/);
 assert.match(worker,/target_regions/);
 assert.doesNotMatch(worker,/customer.*photo.*save/);
});
test('GU v1 version is public-facing 1.0.0 without altering old business IDs',()=>{
 assert.equal(JSON.parse(read('package.json')).version,'1.0.0');
});

test('AI ranking does not force category quotas or imply an uncalibrated match',()=>{
 const ui=read('src/components/GuVisualFinder.tsx');
 const worker=read('visual-ai/worker.py');
 const api=read('src/app/api/v5/visual-ai-search/route.ts');
 assert.match(ui,/if\(ai.ready\)aiRanked=ai.hits/);
 assert.match(ui,/if\(!aiRanked.length\)/);
 assert.match(ui,/AI chưa sẵn sàng/);
 assert.doesNotMatch(ui,/món vượt ngưỡng tương đồng/);
 assert.doesNotMatch(worker,/by_cat/);
 assert.match(worker,/GU_VISUAL_AI_MIN_SCORE/);
 assert.match(worker,/reference_counts\[item_id\]/);
 assert.match(api,/referenceCount/);
});

import {searchVisualEngines,V4_MODEL} from '../src/lib/visual-ai-engine.ts';
const h={id:'test_product_001',score:.76,referenceCount:1};
const good={ready:true,model:V4_MODEL,hits:[h]};
function probe(responses:unknown[],v4Enabled=true){
 const calls:string[]=[];
 const fetcher:typeof fetch=async (url,init)=>{
  calls.push(String(url));assert.equal((init?.headers as Record<string,string>)['X-GU-Visual-Token'],'test');
  const v=responses.shift();if(v instanceof Error)throw v;
  return v instanceof Response?v:Response.json(v);
 };
 return {calls,result:searchVisualEngines({v4Enabled,clipPort:3395,token:'test',type:'image/jpeg',category:'ALL',image:new Uint8Array(100),fetcher})};
}
test('V4 opt-in selects V4 and reports engine',async()=>{const p=probe([good]);assert.deepEqual(await p.result,{ready:true,engine:'FASHION_V4',hits:[h]});assert.deepEqual(p.calls,['http://127.0.0.1:3396/search']);});
test('V4 unavailable, wrong model or invalid JSON falls back to CLIP',async()=>{for(const first of [new Error('timeout'),{ready:false,hits:[]},{...good,model:'wrong'},new Response('not json'),new Response('',{status:503}),{...good,hits:[null]}]){const p=probe([first,{ready:true,hits:[h]}]);assert.equal((await p.result as {engine?:string}).engine,'CLIP');assert.equal(p.calls.length,2);}});
test('V4 valid empty result does not fallback',async()=>{const p=probe([{...good,hits:[]}]);assert.deepEqual(await p.result,{ready:true,engine:'FASHION_V4',hits:[]});assert.equal(p.calls.length,1);});
test('V4 disabled uses CLIP only; both failures return unavailable',async()=>{const p=probe([{ready:true,hits:[h]}],false);assert.equal((await p.result as {engine?:string}).engine,'CLIP');assert.equal(p.calls.length,1);const q=probe([new Error('offline'),new Error('offline')]);assert.deepEqual(await q.result,{ready:false,hits:[]});});
test('V4 rejects invalid and duplicate hits and limits to five',async()=>{const p=probe([{...good,hits:[null,h,h,...Array.from({length:9},(_,i)=>({...h,id:'test_product_'+(100+i)}))]}]);assert.equal((await p.result).hits.length,5);});
test('V4 route is explicitly production-only, keeps authorization and labels engine',()=>{const api=read('src/app/api/v5/visual-ai-search/route.ts');assert.match(api,/GU_VISUAL_AI_V4_ENABLED==='true'&&process.env.APP_URL==='https:\/\/guthuedo.io.vn'/);assert.match(api,/engine:payload.engine/);assert.match(read('src/components/GuVisualFinder.tsx'),/FashionCLIP V4/);});
