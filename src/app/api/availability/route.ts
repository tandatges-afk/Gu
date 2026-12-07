import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/firebase-admin';
import {localDateTimeToISO} from '@/lib/hourly-pricing';
import {intervalRefs,checkIntervalAvailability,simpleId} from '@/lib/v5-server';
import { staffUser, handleError, jsonBody,ApiError } from '@/lib/http';
import { assertItems, rentalRequest, requiredSlots } from '@/lib/booking-server';
import { InventoryItem } from '@/lib/types';
import { vietnamToday } from '@/lib/rental';
export const runtime = 'nodejs';

export async function POST(req:NextRequest) {
  try {
    await staffUser(req);
    const body=await jsonBody(req);
    if(body.mode==='HOURLY'){
      const ids=body.itemIds;
      if(!Array.isArray(ids)||ids.length<1||ids.length>12||ids.some(id=>typeof id!=='string'||!simpleId(id))||new Set(ids).size!==ids.length)throw new ApiError(400,'Danh sách sản phẩm không hợp lệ.');
      const from=localDateTimeToISO(String(body.pickupAt||'')),to=localDateTimeToISO(String(body.returnAt||''));
      await db().runTransaction(async tx=>{
        const items=await Promise.all(ids.map(id=>tx.get(db().collection('items').doc(id))));
        if(items.some(s=>!s.exists||s.data()?.archivedAt||['MAINTENANCE','MISSING'].includes(s.data()?.status)))throw new ApiError(409,'Sản phẩm đang xử lý, thất lạc hoặc không còn trong kho.');
        await checkIntervalAvailability(tx,intervalRefs(ids,from,to));
      });
      return NextResponse.json({available:true},{headers:{'Cache-Control':'no-store'}});
    }
    const parsed=rentalRequest(body);
    const snapshots=await db().getAll(...parsed.itemIds.map(id=>db().collection('items').doc(id)));
    const items=snapshots.map(s=>s.exists?({id:s.id,...s.data()} as InventoryItem):null);
    if (items.some(x=>!x)) return NextResponse.json({available:false,conflicts:[],reason:'Có sản phẩm không tồn tại.'});
    const existing=items as InventoryItem[];
    const blocked=existing.filter(x=>Boolean(x.archivedAt)||x.status==='LAUNDRY'||x.status==='MAINTENANCE'||x.status==='MISSING'||!(x.replacementValue>0)||(x.status==='RENTED' && !!x.expectedReturnDate && x.expectedReturnDate<vietnamToday()));
    const refs=requiredSlots(existing,parsed.pickupDate,parsed.returnDate);
    const occupied=await db().getAll(...refs.map(x=>x.ref));
    const timed=await db().getAll(...refs.map(x=>db().collection('v5DayIntervals').doc(x.item.id+'_'+x.day)));
    const conflicts=occupied.flatMap((s,i)=>s.exists||(timed[i].data()?.entries||[]).length?[{itemId:refs[i].item.id,sku:refs[i].item.sku,date:refs[i].day}]:[]);
    return NextResponse.json({available:!blocked.length&&!conflicts.length,conflicts,reason:blocked.length?'Không thể cho thuê (giặt/bảo trì/thất lạc/chưa định giá): '+blocked.map(x=>x.sku).join(', '):''});
  } catch(e){return handleError(e);}
}
