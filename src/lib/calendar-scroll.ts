import type {InventoryItem,RentalOrder} from './types.ts';
import {mergeInventoryPages} from './inventory-scroll.ts';

export type CalendarApi=<T>(path:string,init?:RequestInit)=>Promise<T>;
export type CalendarBatch={items:InventoryItem[];orders:RentalOrder[];page:number;total:number;totalPages:number;hasMore:boolean};
export type CalendarSnapshot={items:InventoryItem[];orders:RentalOrder[];pages:number;total:number;totalPages:number;hasMore:boolean};
export const emptyCalendar=():CalendarSnapshot=>({items:[],orders:[],pages:0,total:0,totalPages:1,hasMore:false});

/** Do not publish a product page until its authorized booking detail request succeeds. */
export async function fetchCalendarBatch(api:CalendarApi,scope:string,requested:number,signal:AbortSignal):Promise<CalendarBatch>{
 const params=new URLSearchParams(scope);params.set('page',String(requested));
 const r=await api<{results:InventoryItem[];page:number;total:number;totalPages:number;hasMore:boolean}>('calendar/page?'+params,{signal});
 signal.throwIfAborted();
 if(!Array.isArray(r.results)||r.results.length>30||new Set(r.results.map(i=>i.id)).size!==r.results.length||
    !Number.isInteger(r.total)||r.total<0||!Number.isInteger(r.totalPages)||r.totalPages<1||
    r.page!==Math.min(requested,r.totalPages)||r.hasMore!==(r.page<r.totalPages))throw Error('Dữ liệu lịch không hợp lệ. Hãy tải lại lịch.');
 const ids=r.results.map(i=>i.id);
 if(!ids.every(id=>/^[a-zA-Z0-9]{10,64}$/.test(id)))throw Error('Mã sản phẩm lịch không hợp lệ.');
 const start=params.get('start')||'';
 const details=ids.length?await api<{orders:RentalOrder[];start:string}>('calendar?'+new URLSearchParams({start,ids:ids.join(',')}),{signal}):{orders:[],start};
 signal.throwIfAborted();
 if(details.start!==start||!Array.isArray(details.orders))throw Error('Chi tiết lịch không hợp lệ. Hãy thử lại.');
 return {items:r.results,orders:details.orders,page:r.page,total:r.total,totalPages:r.totalPages,hasMore:r.hasMore};
}

/** Server ranks the full inventory before slicing. Detect observable offset drift instead of silently skipping rows. */
export function appendCalendarBatch(current:CalendarSnapshot,batch:CalendarBatch):CalendarSnapshot{
 const seen=new Set(current.items.map(i=>i.id));
 if(batch.page!==current.pages+1||(current.pages>0&&(batch.total!==current.total||batch.totalPages!==current.totalPages||batch.items.some(i=>seen.has(i.id)))))
  throw Error('Danh sách lịch đã thay đổi. Hãy tải lại lịch để cập nhật thứ tự.');
 const items=[...current.items,...batch.items];
 if(items.length>batch.total||(!batch.hasMore&&items.length!==batch.total))throw Error('Danh sách lịch chưa đầy đủ. Hãy tải lại lịch.');
 return {items,orders:mergeInventoryPages(current.orders,batch.orders),pages:batch.page,total:batch.total,totalPages:batch.totalPages,hasMore:batch.hasMore};
}

/** Rebuild the loaded prefix on refresh, including bookings, rather than dropping back to page one. */
export async function refreshCalendarPrefix(api:CalendarApi,scope:string,target:number,signal:AbortSignal):Promise<CalendarSnapshot>{
 let snapshot=emptyCalendar();
 for(let page=1;page<=Math.max(1,target);page++){
  signal.throwIfAborted();
  snapshot=appendCalendarBatch(snapshot,await fetchCalendarBatch(api,scope,page,signal));
  if(!snapshot.hasMore)break;
 }
 return snapshot;
}
