import {billableBlocks,rentalKind,DAY_MS} from './hourly-pricing.ts';
export const CLOTHING_PRICE_V3='GU_CLOTHING_V3' as const;
export const ACCESSORY_RATES=[5000,10000,15000,20000] as const;
export type ClothingPricingSnapshot={clothingPriceVersion?:typeof CLOTHING_PRICE_V3;firstDayRate?:number};
export function accessoryRate(value:unknown):number {
 if(value===undefined)return 20000;
 if(typeof value!=='number'||!ACCESSORY_RATES.some(n=>n===value))throw Error('Giá phụ kiện phải là 5.000, 10.000, 15.000 hoặc 20.000đ.');
 return value;
}
export function clothingPriceSnapshot(item:{category?:string;dailyRate?:number}):Required<ClothingPricingSnapshot>{
 return {clothingPriceVersion:CLOTHING_PRICE_V3,firstDayRate:rentalKind(item.category||'')==='ACCESSORY'?accessoryRate(item.dailyRate):50000};
}
function firstRate(line:ClothingPricingSnapshot){
 const rate=line.firstDayRate;
 if(rate!==50000&&!ACCESSORY_RATES.some(n=>n===rate))throw Error('Thiếu bảng giá V3 đã chốt.');
 return rate!;
}
export function v3BookedRent(line:ClothingPricingSnapshot,start:string,end:string){return firstRate(line)+(billableBlocks(start,end)-1)*10000;}
/** The booked price is retained. Late blocks are calculated from the agreed deadline,
 * not from the original pickup date. Preserve the existing first-day ten-minute grace. */
export function v3FinalRent(line:ClothingPricingSnapshot&{lineTotal?:number},start:string,deadline:string,returned:string){
 const calculated=v3BookedRent(line,start,deadline);
 const booked=line.lineTotal===undefined?calculated:line.lineTotal;
 if(!Number.isSafeInteger(booked)||booked<firstRate(line))throw Error('Giá thuê đã chốt không hợp lệ.');
 const a=Date.parse(start),b=Date.parse(deadline),c=Date.parse(returned);
 if(!Number.isFinite(c)||c<=a)throw Error('Giờ trả không hợp lệ.');
 const grace=b-a===DAY_MS?10*60_000:0;
 const late=c<=b+grace?0:Math.ceil((c-b)/DAY_MS);
 return booked+late*20000;
}
