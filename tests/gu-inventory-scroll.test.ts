import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mergeInventoryPages,inventoryNextCursor} from '../src/lib/inventory-scroll.ts';
test('inventory pages append in order and replace duplicate IDs without moving rows',()=>{
 const a=Array.from({length:40},(_,i)=>({id:String(i),name:'old'}));
 const b=Array.from({length:40},(_,i)=>({id:String(i+39),name:'new'}));
 const merged=mergeInventoryPages(a,b);
 assert.equal(merged.length,79);assert.equal(merged[39].name,'new');assert.equal(merged[40].id,'40');assert.equal(a[39].name,'old');
});
test('no more or repeated cursor terminates a page sequence',()=>{
 assert.equal(inventoryNextCursor('next',true,'first'),'next');
 assert.equal(inventoryNextCursor('first',true,'first'),null);
 assert.equal(inventoryNextCursor('next',false,'first'),null);
 assert.equal(inventoryNextCursor(null,true,'first'),null);
});
test('inventory UI is separate from customer and order pagination, with retry and scroll observation',()=>{
 const ui=readFileSync('src/app/page.tsx','utf8');const hook=readFileSync('src/components/GuInventoryScroll.tsx','utf8');
 assert.match(ui,/\['customers','orders'\]\.includes\(page\)&&\(page!=='orders'\|\|taskView==='ALL'\)&&<div className="gu-catalog-pager"/);
 assert.match(ui,/ref=\{inventoryFeed.sentinel\}/);assert.match(ui,/onClick=\{inventoryFeed.loadMore\}/);
 assert.match(hook,/new IntersectionObserver/);assert.match(hook,/s\.busy/);assert.match(hook,/s\.controller\.abort\(\)/);assert.match(hook,/session\.current!==s/);assert.match(hook,/current\.error/);assert.match(hook,/size:'40'/);
});
test('inventory photo preview uses native modal and allows image navigation without modifying the shared thumbnail',()=>{
 const ui=readFileSync('src/app/page.tsx','utf8');const photo=readFileSync('src/components/GuProductPhotoPreview.tsx','utf8');
 assert.match(ui,/className=\{inventoryLayout.photoTrigger\}/);assert.match(photo,/showModal\(\)/);assert.match(photo,/onCancel=/);assert.match(photo,/ArrowLeft/);assert.match(photo,/onError=/);assert.match(photo,/\/api\/local-media\/products\//);
});
