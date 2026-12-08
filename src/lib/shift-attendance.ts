import {addShiftDays,isoWeekMonday,shiftSlots,shiftStartMillis,vnDate,SHIFT_GRACE_MINUTES,seatDeadline,type ShiftWeekRecord,type ShiftSeat} from './shift-schedule.ts';
/** One observed minute per authenticated staff and assigned slot, never grace or early access. */
export type AttendanceRecord={uid:string;name:string;slotKey:string;month:string;minutes:number[]};
export function attendanceMonth(month:string,now:Date){
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)||month<'2000-01'||month>vnDate(now).slice(0,7))throw Error('Tháng chấm công không hợp lệ.');
 const first=month+'-01',weeks:string[]=[];
 for(let w=isoWeekMonday(first);w.slice(0,7)<=month;w=addShiftDays(w,7))weeks.push(w);
 return weeks;
}
export function regularMinute(now:Date,slot:{date:string;start:string;end:string}){
 const t=now.getTime(),start=shiftStartMillis(slot.date,slot.start),end=shiftStartMillis(slot.date,slot.end);
 return t>=start&&t<end?Math.floor((t-start)/60_000):null;
}
export function observedMinutes(previous:unknown,minute:number){
 if(!Number.isInteger(minute)||minute<0||minute>=300)throw Error('Phút chấm công không hợp lệ.');
 const old=Array.isArray(previous)?previous.filter(x=>Number.isInteger(x)&&x>=0&&x<300) as number[]:[];
 return [...new Set([...old,minute])].sort((a,b)=>a-b);
}
export function approvedExtraMinutes(slot:{date:string;end:string},seat:ShiftSeat){
 if(!seat.extendedUntil)return 0;
 return Math.max(0,Math.floor((seatDeadline(slot,seat)-shiftStartMillis(slot.date,slot.end))/60_000)-SHIFT_GRACE_MINUTES);
}
export function attendanceSummary(month:string,now:Date,weeks:ShiftWeekRecord[],observations:AttendanceRecord[],staff:{uid:string;name:string}[]){
 const rows=new Map(staff.map(s=>[s.uid,{uid:s.uid,name:s.name,scheduledShifts:0,scheduledMinutes:0,attendedShifts:0,regularMinutes:0,approvedOvertimeMinutes:0}]));
 const row=(uid:string,name:string)=>{let r=rows.get(uid);if(!r){r={uid,name,scheduledShifts:0,scheduledMinutes:0,attendedShifts:0,regularMinutes:0,approvedOvertimeMinutes:0};rows.set(uid,r);}return r;};
 for(const week of weeks)for(const slot of shiftSlots(week.weekStart)){
  if(!slot.date.startsWith(month+'-')||shiftStartMillis(slot.date,slot.start)>now.getTime())continue;
  for(const seat of week.seats?.[slot.key]||[]){
   const r=row(seat.uid,seat.name);
   if(shiftStartMillis(slot.date,slot.end)<=now.getTime()){r.scheduledShifts++;r.scheduledMinutes+=(shiftStartMillis(slot.date,slot.end)-shiftStartMillis(slot.date,slot.start))/60_000;}
   r.approvedOvertimeMinutes+=approvedExtraMinutes(slot,seat);
  }
 }
 const seen=new Set<string>();
 for(const a of observations){
  if(a.month!==month||!a.slotKey.startsWith(month+'-')||seen.has(a.uid+'|'+a.slotKey))continue;
  const date=a.slotKey.slice(0,10),slot=shiftSlots(isoWeekMonday(date)).find(s=>s.key===a.slotKey);
  if(!slot)continue;
  const duration=(shiftStartMillis(slot.date,slot.end)-shiftStartMillis(slot.date,slot.start))/60_000;
  const minutes=new Set((a.minutes||[]).filter(m=>Number.isInteger(m)&&m>=0&&m<duration)).size;
  if(!minutes)continue;
  seen.add(a.uid+'|'+a.slotKey);const r=row(a.uid,a.name);r.attendedShifts++;r.regularMinutes+=minutes;
 }
 return [...rows.values()].sort((a,b)=>a.name.localeCompare(b.name,'vi'));
}
