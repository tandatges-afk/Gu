import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {appendCalendarBatch,emptyCalendar,fetchCalendarBatch,refreshCalendarPrefix,type CalendarApi} from '../src/lib/calendar-scroll.ts';
import type {InventoryItem,RentalOrder} from '../src/lib/types.ts';
import {calendarSlotState} from '../src/lib/calendar-presentation.ts';
const start='2026-12-03';
const scope='start='+start+'&group=CLOTHING&category=ALL&status=ALL&creator=ALL&q=';
const rows=Array.from({length:61},(_,n)=>({id:'product'+String(n).padStart(4,'0'),name:'Item '+n,sku:'GU-'+n,category:'Áo dài',size:'',color:'',dailyRate:50000,bufferDays:0,replacementValue:500000,status:'AVAILABLE',createdAt:start} as InventoryItem));
const order={id:'order0000001',code:'BOOK-1',customerId:'customer001',customerName:'Test',customerPhone:'0000000000',pickupDate:start,returnDate:start,rentalDays:1,lines:[{itemId:rows[1].id,name:'A',sku:'A',size:'',dailyRate:50000,bufferDays:0,replacementValue:500000,lineTotal:50000},{itemId:rows[54].id,name:'B',sku:'B',size:'',dailyRate:50000,bufferDays:0,replacementValue:500000,lineTotal:50000}],total:100000,paid:0,depositDue:0,note:'',status:'RESERVED',createdAt:start,updatedAt:start,createdBy:'test',history:[]} as RentalOrder;
function fixture(failDetails=false,items=rows){
 const calls:string[]=[];
 const api:CalendarApi=async<T>(path:string,init?:RequestInit)=>{
  calls.push(path);init?.signal?.throwIfAborted();
  const [endpoint,query]=path.split('?');const params=new URLSearchParams(query);
  if(endpoint==='calendar/page'){
   const totalPages=Math.max(1,Math.ceil(items.length/25));const page=Math.min(Number(params.get('page')),totalPages);
   return {results:items.slice((page-1)*25,page*25),page,total:items.length,totalPages,hasMore:page<totalPages} as T;
  }
  if(failDetails)throw Error('detail unavailable');
  const ids=(params.get('ids')||'').split(',');assert.ok(ids.length<=30);
  return {start:params.get('start'),orders:order.lines.some(l=>ids.includes(l.itemId))?[order]:[]} as T;
 };
 return {api,calls};
}
test('calendar scroll loads 25+25+11 items and all booking details, including reserved item beyond row 50',async()=>{
 const {api,calls}=fixture();const signal=new AbortController().signal;
 let snapshot=emptyCalendar();
 for(let page=1;page<=3;page++)snapshot=appendCalendarBatch(snapshot,await fetchCalendarBatch(api,scope,page,signal));
 assert.equal(snapshot.items.length,61);assert.equal(snapshot.hasMore,false);assert.equal(snapshot.orders.length,1);
 assert.deepEqual(snapshot.items.map(i=>i.id),rows.map(i=>i.id));assert.equal(calls.length,6);
 assert.equal(calendarSlotState(rows[54],start,snapshot.orders,'2026-12-02').shown?.id,order.id);
});
test('booking request failure cannot publish products as empty calendar slots',async()=>{
 const {api}=fixture(true);
 await assert.rejects(fetchCalendarBatch(api,scope,1,new AbortController().signal),/detail unavailable/);
});
test('aborted calendar scope does not return stale data',async()=>{
 const controller=new AbortController();const {api}=fixture();controller.abort();
 await assert.rejects(fetchCalendarBatch(api,scope,1,controller.signal),{name:'AbortError'});
});
test('overlapping or shifted pages fail closed rather than show incomplete results',async()=>{
 const {api}=fixture();const signal=new AbortController().signal;
 const first=appendCalendarBatch(emptyCalendar(),await fetchCalendarBatch(api,scope,1,signal));
 const next=await fetchCalendarBatch(api,scope,2,signal);
 assert.throws(()=>appendCalendarBatch(first,{...next,items:[first.items[0],...next.items.slice(1)]}),/đã thay đổi/);
 assert.throws(()=>appendCalendarBatch(first,{...next,total:62}),/đã thay đổi/);
 assert.throws(()=>appendCalendarBatch(first,{...next,page:1}),/đã thay đổi/);
 assert.equal(first.items.length,25);
});
test('refresh keeps loaded prefix and handles a shorter or empty calendar safely',async()=>{
 const signal=new AbortController().signal;
 assert.equal((await refreshCalendarPrefix(fixture().api,scope,2,signal)).items.length,50);
 const shrunk=await refreshCalendarPrefix(fixture(false,rows.slice(0,28)).api,scope,3,signal);
 assert.equal(shrunk.items.length,28);assert.equal(shrunk.hasMore,false);
 const empty=await refreshCalendarPrefix(fixture(false,[]).api,scope,3,signal);
 assert.equal(empty.items.length,0);assert.equal(empty.hasMore,false);
});
test('both calendar views have scroll footer, retry, stale lock and clickable photo preview',()=>{
 const ui=readFileSync('src/app/page.tsx','utf8');const hook=readFileSync('src/components/GuCalendarScroll.tsx','utf8');
 assert.doesNotMatch(ui,/Phân trang lịch thuê|setCalendarPage/);
 assert.match(ui,/ref=\{calendarFeed.sentinel\}/);assert.match(ui,/onClick=\{calendarFeed.loadMore\}/);assert.match(ui,/onClick=\{calendarFeed.restart\}/);
 assert.match(ui,/className="calendar-item">\{renderCalendarPhoto\(item\)\}/);assert.match(ui,/className="gu-mobile-calendar-product">\{renderCalendarPhoto\(item\)\}/);
 assert.match(ui,/\{renderCalendarPhoto\(calendarProductPeek\)\}/);
 assert.match(ui,/\['calendar','camera-calendar','orders','reports'\]\.includes\(page\)\)\&\&productPreview\&\&<GuProductPhotoPreview/);
 assert.match(hook,/new IntersectionObserver/);assert.match(hook,/s\.busy/);assert.match(hook,/s\.controller\.abort\(\)/);assert.match(hook,/session\.current!==s/);
 assert.match(ui,/if\(calendarFeed\.stale\)return <button[^>]*disabled/);
});
