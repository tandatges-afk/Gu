import {NextRequest,NextResponse} from 'next/server';
import {db} from '@/lib/firebase-admin';
import {staffUser,handleError,ApiError,jsonBody} from '@/lib/http';
import {auditInTransaction} from '@/lib/audit';
import {activeRegistrationPeriod} from '@/lib/shift-registration-window';
import {effectiveRegistrationPeriod,upcomingRegistrationWeek,isoWeekMonday,vnDate,weekDays,shiftSlots,uniqueSelections,rosterStats,applyStaffPreference,requestedSeats,replaceAssignedSlot,swapAssignedSlots,extendAssignedSlot,overtimeAlerts,reconcileRoster,rosterMode,SHIFT_MAX_STAFF,type ShiftWeekRecord,type ShiftSeats,type ShiftSeat,type EarlyRegistrationWindow} from '@/lib/shift-schedule';
export const runtime='nodejs';
const noStore={'Cache-Control':'no-store'};
function cleanSeats(value:unknown,monday:string):ShiftSeats{
 const old=value&&typeof value==='object'&&!Array.isArray(value)?value as ShiftSeats:{};
 return Object.fromEntries(shiftSlots(monday).map(s=>[s.key,Array.isArray(old[s.key])?old[s.key].filter(p=>p&&typeof p.uid==='string'):[]]));
}
function readWeek(data:Record<string,unknown>|undefined,week:string):ShiftWeekRecord{
 const seats=cleanSeats(data?.seats,week);
 return {weekStart:week,seats,requests:data?.requests===undefined?undefined:cleanSeats(data.requests,week),rosterModes:Object.fromEntries(Object.entries((data?.rosterModes||{}) as Record<string,unknown>).filter(([,v])=>v==='AUTO'||v==='MANUAL')) as ShiftWeekRecord['rosterModes'],rosterRevision:Number(data?.rosterRevision)||0};
}
function validWeek(week:string){try{if(isoWeekMonday(week)!==week)throw Error();return week;}catch{throw new ApiError(400,'Tuần phải bắt đầu thứ Hai.');}}
export async function GET(req:NextRequest){
 try{
  const me=await staffUser(req,{allowSchedule:true});const now=new Date();const period=await activeRegistrationPeriod(now);
  const week=validWeek(new URL(req.url).searchParams.get('week')||(period.isOpen?period.weekStart:upcomingRegistrationWeek(now)));
  if(me.role!=='admin'&&week!==period.weekStart&&week!==upcomingRegistrationWeek(now)&&week!==isoWeekMonday(vnDate(now)))throw new ApiError(403,'Chỉ xem được lịch tuần hiện tại hoặc tuần sắp mở.');
  // Authenticated staff may read the current rota in registration-only mode. Work APIs remain gated.
  if(me.role!=='admin'&&!me.shift?.canWork&&!period.isOpen&&week!==isoWeekMonday(vnDate(now)))throw new ApiError(403,'Chưa mở đăng ký tuần sau.');
  const snap=await db().collection('shiftWeeks').doc(week).get();const record=readWeek(snap.data(),week);const seats=record.seats,requests=requestedSeats(record);
  const registered=rosterStats(requests,week),assigned=rosterStats(seats,week);
  const staffStats=me.role==='admin'?await db().collection('staff').where('role','in',['staff','staff_mobile']).limit(300).get():null;
  const allStats=staffStats?staffStats.docs.filter(d=>d.data().disabled!==true).map(d=>({...(registered.find(p=>p.uid===d.id)||{uid:d.id,name:String(d.data().name||'Nhân viên'),days:0,shifts:0,compliant:false}),assignedShifts:assigned.find(p=>p.uid===d.id)?.shifts||0})).sort((a,b)=>a.name.localeCompare(b.name,'vi')):undefined;
  return NextResponse.json({weekStart:week,weekEnd:weekDays(week)[6],period,rosterRevision:record.rosterRevision,slots:shiftSlots(week).map(s=>({...s,members:seats[s.key],remaining:Math.max(0,SHIFT_MAX_STAFF-seats[s.key].length),requestCount:requests[s.key].length,rosterMode:rosterMode(record,s.key),requests:me.role==='admin'?requests[s.key]:undefined})),selected:shiftSlots(week).filter(s=>requests[s.key].some(m=>m.uid===me.uid)).map(s=>s.key),stats:allStats,alerts:me.role==='admin'?overtimeAlerts(now,record):undefined,canEdit:me.role==='staff'&&period.isOpen&&week===period.weekStart},{headers:noStore});
 }catch(e){return handleError(e,'GET /api/shifts');}
}
export async function PUT(req:NextRequest){
 try{
  const me=await staffUser(req,{allowSchedule:true});if(me.role!=='staff')throw new ApiError(403,'Chỉ nhân viên đăng ký ca.');
  const now=new Date();const period=await activeRegistrationPeriod(now);
  if(!period.isOpen)throw new ApiError(403,'Chưa mở đăng ký ca hoặc Admin đã đóng đăng ký.');
  const input=await jsonBody(req);
  let selected:string[];try{selected=uniqueSelections(input.slotIds,period.weekStart);}catch(e){throw new ApiError(400,(e as Error).message);}
  const ref=db().collection('shiftWeeks').doc(period.weekStart);
  await db().runTransaction(async tx=>{
   const checkTime=new Date();
   const override=await tx.get(db().collection('shiftRegistrationWindows').doc(upcomingRegistrationWeek(checkTime)));
   const live=effectiveRegistrationPeriod(checkTime,override.exists?override.data() as EarlyRegistrationWindow:null);
   if(!live.isOpen||live.weekStart!==period.weekStart)throw new ApiError(403,'Đã đóng đăng ký ca.');
   const snap=await tx.get(ref),record=readWeek(snap.data(),period.weekStart);
   const requests=applyStaffPreference({weekStart:period.weekStart,requests:requestedSeats(record),uid:me.uid,name:me.name,slotIds:selected,now:now.toISOString()});
   // Auto-assign only future slots with exactly two preferences.
   const reconciled=reconcileRoster(record,requests,checkTime);
   tx.set(ref,{weekStart:period.weekStart,requests,...reconciled,rosterRevision:(record.rosterRevision||0)+1,updatedAt:now.toISOString()},{merge:true});
   auditInTransaction(tx,me,'SHIFT_WEEK_REGISTER','shiftWeeks',period.weekStart,`Đăng ký nguyện vọng ${selected.length} ca`,now.toISOString());
  });
  return NextResponse.json({ok:true,weekStart:period.weekStart,selected},{headers:noStore});
 }catch(e){return handleError(e,'PUT /api/shifts');}
}
/** Admin-controlled registration override scoped to the upcoming week. */
export async function POST(req:NextRequest){
 try{
  const me=await staffUser(req);if(me.role!=='admin')throw new ApiError(403,'Chỉ Admin được quản lý lịch ca.');
  const input=await jsonBody(req);
  const now=new Date();
  if(!['OPEN_EARLY','OPEN_REGISTRATION','CLOSE_REGISTRATION','AUTO_REGISTRATION'].includes(String(input.action))){
   if(!['ASSIGN','SWAP','EXTEND','SYNC_AUTO'].includes(String(input.action)))throw new ApiError(400,'Thao tác không hợp lệ.');
   const week=validWeek(String(input.weekStart||''));
   if(week!==isoWeekMonday(vnDate(now))&&week!==upcomingRegistrationWeek(now))throw new ApiError(400,'Chỉ sửa tuần hiện tại hoặc tuần sau.');
   const ref=db().collection('shiftWeeks').doc(week);
   await db().runTransaction(async tx=>{
    const snap=await tx.get(ref),record=readWeek(snap.data(),week);
    if(input.action!=='EXTEND'&&input.revision!==record.rosterRevision)throw new ApiError(409,'Lịch đã thay đổi. Hãy tải lại.');
    let seats:ShiftSeats;let detail:string;let rosterModes={...record.rosterModes};
    const member=async(uid:unknown):Promise<ShiftSeat>=>{
     if(typeof uid!=='string'||!uid||uid.length>128||uid.includes('/'))throw new ApiError(400,'Mã nhân viên không hợp lệ.');
     const staff=await tx.get(db().collection('staff').doc(uid));const data=staff.data();
     if(!staff.exists||data?.disabled===true||!['staff','staff_mobile'].includes(data?.role))throw new ApiError(400,'Nhân viên không hoạt động.');
     return {uid,name:String(data?.name||'Nhân viên'),registeredAt:now.toISOString()};
    };
    try{
     if(input.action==='SYNC_AUTO'){
      const synced=reconcileRoster(record,requestedSeats(record),new Date());seats=synced.seats;rosterModes=synced.rosterModes;detail='Đồng bộ các ca chưa được Admin chốt, đủ đúng hai người';
     }else if(input.action==='ASSIGN'){
      if(!Array.isArray(input.uids)||input.uids.length>SHIFT_MAX_STAFF)throw Error('Ca tối đa 2 nhân viên.');
      const members:ShiftSeat[]=[];for(const uid of input.uids)members.push(await member(uid));
      seats=replaceAssignedSlot(record,String(input.slotKey),members,new Date());rosterModes[String(input.slotKey)]='MANUAL';detail=String(input.slotKey)+': '+members.map(m=>m.uid).join(', ');
     }else if(input.action==='SWAP'){
      const a={key:String(input.slotA),uid:(await member(input.uidA)).uid},b={key:String(input.slotB),uid:(await member(input.uidB)).uid};
      seats=swapAssignedSlots(record,a,b,new Date());rosterModes[a.key]='MANUAL';rosterModes[b.key]='MANUAL';detail=`${a.key}/${a.uid} ↔ ${b.key}/${b.uid}`;
     }else{
      const uid=(await member(input.uid)).uid;
      seats=extendAssignedSlot(record,String(input.slotKey),uid,Number(input.minutes),new Date());detail=`${input.slotKey}/${uid}: +${input.minutes} phút`;
     }
    }catch(e){if(e instanceof ApiError)throw e;throw new ApiError(409,(e as Error).message);}
    tx.set(ref,{weekStart:week,seats,requests:requestedSeats(record),rosterModes,rosterRevision:(record.rosterRevision||0)+1,updatedAt:now.toISOString()},{merge:true});
    auditInTransaction(tx,me,'SHIFT_'+String(input.action),'shiftWeeks',week,detail,now.toISOString());
   });
   return NextResponse.json({ok:true},{headers:noStore});
  }
  const week=upcomingRegistrationWeek(now);
  const ref=db().collection('shiftRegistrationWindows').doc(week);
  const manual=input.action==='CLOSE_REGISTRATION'?'CLOSED':'OPEN';
  const window={weekStart:week,opensAt:now.toISOString(),closesAt:week+'T00:00:00+07:00',manual};
  await db().runTransaction(async tx=>{
   if(input.action==='AUTO_REGISTRATION')tx.delete(ref);
   else tx.set(ref,{...window,openedBy:me.uid,updatedAt:now.toISOString()});
   auditInTransaction(tx,me,'SHIFT_'+String(input.action),'shiftRegistrationWindows',week,`Admin ${input.action==='AUTO_REGISTRATION'?'khôi phục khung giờ tự động':manual==='OPEN'?'mở đăng ký':'đóng đăng ký'} tuần ${week}`,now.toISOString());
  });
  return NextResponse.json({ok:true},{headers:noStore});
 }catch(e){return handleError(e,'POST /api/shifts');}
}
