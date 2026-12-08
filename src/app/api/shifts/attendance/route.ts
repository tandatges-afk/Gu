import {NextRequest,NextResponse} from 'next/server';
import {db} from '@/lib/firebase-admin';
import {staffUser,handleError,ApiError} from '@/lib/http';
import {currentStaffAccess,isoWeekMonday,shiftSlots,vnDate,type ShiftWeekRecord} from '@/lib/shift-schedule';
import {attendanceMonth,attendanceSummary,regularMinute,observedMinutes,type AttendanceRecord} from '@/lib/shift-attendance';
export const runtime='nodejs';
const headers={'Cache-Control':'no-store'};
export async function GET(req:NextRequest){
 try{
  const me=await staffUser(req,{allowSchedule:true}),now=new Date();
  const month=new URL(req.url).searchParams.get('month')||vnDate(now).slice(0,7);
  let weeks:string[];try{weeks=attendanceMonth(month,now);}catch{throw new ApiError(400,'Tháng chấm công không hợp lệ.');}
  const store=db();
  let query=store.collection('shiftAttendance').where('month','==',month);
  if(me.role!=='admin')query=query.where('uid','==',me.uid);
  const [rosters,observations,staff]=await Promise.all([
   store.getAll(...weeks.map(w=>store.collection('shiftWeeks').doc(w))),query.get(),
   me.role==='admin'?store.collection('staff').where('role','in',['staff','staff_mobile']).limit(300).get():Promise.resolve(null)
  ]);
  const rows=attendanceSummary(month,now,rosters.filter(r=>r.exists).map(r=>({...r.data(),weekStart:r.id} as ShiftWeekRecord)),observations.docs.map(r=>r.data() as AttendanceRecord),staff?staff.docs.map(r=>({uid:r.id,name:String(r.data()?.name||'Nhân viên')})):[{uid:me.uid,name:me.name}]);
  return NextResponse.json({month,rows:me.role==='admin'?rows:rows.filter(r=>r.uid===me.uid)},{headers});
 }catch(e){return handleError(e,'GET /api/shifts/attendance');}
}
export async function POST(req:NextRequest){
 try{
  const me=await staffUser(req);
  if(me.role!=='staff')throw new ApiError(403,'Chỉ nhân viên được ghi nhận chấm công.');
  const now=new Date(),week=isoWeekMonday(vnDate(now)),key=me.shift?.activeSlot;
  const slot=shiftSlots(week).find(s=>s.key===key);
  if(!slot||regularMinute(now,slot)===null)return NextResponse.json({ok:true,recorded:false},{headers});
  const store=db(),ref=store.collection('shiftAttendance').doc(slot.key+'_'+me.uid);
  await store.runTransaction(async tx=>{
   const live=new Date(),roster=await tx.get(store.collection('shiftWeeks').doc(week));
   const access=currentStaffAccess(live,me.uid,roster.data() as ShiftWeekRecord|undefined),minute=regularMinute(live,slot);
   if(!access.canWork||access.activeSlot!==slot.key||minute===null)return;
   const old=await tx.get(ref),previous=old.data()?.minutes,minutes=observedMinutes(previous,minute);
   if(Array.isArray(previous)&&previous.includes(minute))return;
   tx.set(ref,{uid:me.uid,name:me.name,slotKey:slot.key,month:slot.date.slice(0,7),minutes});
  });
  return NextResponse.json({ok:true},{headers});
 }catch(e){return handleError(e,'POST /api/shifts/attendance');}
}
