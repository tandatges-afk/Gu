import type {RentalOrder} from './types.ts';
import {DAY_MS,billableBlocks} from './hourly-pricing.ts';
import {isCameraCategory, CAMERA_TIERS} from './camera-rental.ts';
import {CLOTHING_PRICE_V3} from './rental-pricing-v3.ts';

/** The booked rental length follows the *actual physical pickup*.
 * Prepaid price and original appointment are kept in the order audit.
 * This is applied once, atomically, when the handover is confirmed.
 */
export function expectedReturnAfterHandover(
 order:Pick<RentalOrder,'pickupAt'|'scheduledPickupAt'|'returnAt'|'rentalDays'|'lines'|'rentalGroup'|'bookingKind'|'clothingPriceVersion'>,
 actualPickupAt:string
):string {
 const start=Date.parse(actualPickupAt);
 const bookedStart=Date.parse(order.scheduledPickupAt||order.pickupAt||'');
 const bookedEnd=Date.parse(order.returnAt||'');
 if(!Number.isFinite(start)||!Number.isFinite(bookedStart)||!Number.isFinite(bookedEnd)||bookedEnd<=bookedStart)
  throw new Error('Giờ thuê đã đặt không hợp lệ, cần kiểm tra lịch với Admin.');
 const billingStart=Math.min(start,bookedStart);
 const camera=order.rentalGroup==='CAMERA'||order.lines.some(line=>isCameraCategory(line.category||''));
 if(!camera&&order.clothingPriceVersion===CLOTHING_PRICE_V3&&order.bookingKind==='RESERVE'){
  billableBlocks(new Date(billingStart).toISOString(),order.returnAt!);
  return new Date(bookedEnd).toISOString();
 }
 let duration:number;
 if(camera){
  const hour=order.lines.find(line=>isCameraCategory(line.category||''))?.cameraPackageHours;
  if(!hour||!CAMERA_TIERS.includes(hour))throw new Error('Thiếu gói máy ảnh đã chốt, cần Admin kiểm tra.');
  duration=hour*3_600_000;
 }else{
  const days=typeof order.rentalDays==='number'&&Number.isInteger(order.rentalDays)&&order.rentalDays>=1?order.rentalDays:Math.ceil((bookedEnd-bookedStart)/DAY_MS);
  if(days<1||days>30)throw new Error('Số ngày thuê đã chốt không hợp lệ.');
  duration=days*DAY_MS;
 }
 return new Date(billingStart+duration).toISOString();
}

/** Extend the contracted V3 reservation, not its first-day rate. Only extra
 * commenced 24h blocks are charged, preserving the already paid contract. */
export function earlyPickupQuote(order:RentalOrder,actualPickupAt:string){
 const end=expectedReturnAfterHandover(order,actualPickupAt);
 const planned=order.scheduledPickupAt||order.pickupAt!;
 const start=new Date(Math.min(Date.parse(planned),Date.parse(actualPickupAt))).toISOString();
 const enabled=order.clothingPriceVersion===CLOTHING_PRICE_V3&&order.bookingKind==='RESERVE'&&order.rentalGroup!=='CAMERA'&&!order.lines.some(l=>isCameraCategory(l.category||''));
 const extraBlocks=enabled?Math.max(0,billableBlocks(start,end)-billableBlocks(planned,order.returnAt!)):0;
 const extra=extraBlocks*10000*order.lines.length;
 if(!Number.isSafeInteger(order.total+extra)||order.total<0)throw Error('Giá thuê không hợp lệ.');
 return {end,start,extraBlocks,extra,total:order.total+extra,due:Math.max(0,order.total+extra-order.paid)};
}
