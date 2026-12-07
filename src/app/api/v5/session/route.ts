import {NextRequest,NextResponse} from 'next/server';
import {staffUser,handleError,ApiError} from '@/lib/http';
import {db} from '@/lib/firebase-admin';
import {currentStaffAccess,isoWeekMonday,vnDate,overtimeAlerts,type ShiftWeekRecord} from '@/lib/shift-schedule';
import {auditInTransaction} from '@/lib/audit';
import {activeRegistrationPeriod} from '@/lib/shift-registration-window';
export async function GET(req:NextRequest){
 try{
  const user=await staffUser(req,{allowSchedule:true});
  const period=await activeRegistrationPeriod(new Date());
  const access=user.role==='admin'||user.shift?.canWork?'WORK':period.isOpen?'REGISTER':'DENIED';
  const monday=isoWeekMonday(vnDate(new Date()));
  const roster=user.role==='admin'?await db().collection('shiftWeeks').doc(monday).get():null;
  const alerts=roster?.exists?overtimeAlerts(new Date(),roster.data() as ShiftWeekRecord).filter(a=>a.active):[];
  return NextResponse.json({alerts,role:user.role,name:user.name,access,shift:user.shift||null,registration:period,
   message:access==='DENIED'?'Bạn chưa có ca làm ở thời điểm này. Chỉ có thể đăng ký ca trong thời gian được mở (Chủ nhật hoặc Admin mở sớm).':access==='REGISTER'?'Chỉ được truy cập màn đăng ký ca, không thể xử lý đơn và kho.':null},
   {headers:{'Cache-Control':'no-store'}});
 }catch(e){return handleError(e,'GET /api/v5/session');}
}

/** One persistent alert per assigned staff/slot, only for an authenticated active session. */
export async function POST(req:NextRequest){
 try{
  const me=await staffUser(req);const shift=me.shift;
  if(me.role!=='staff'||!shift?.canWork||!shift.overtime||!shift.activeSlot)throw new ApiError(403,'Không có ca đang kéo dài.');
  const key=shift.activeSlot,ref=db().collection('shiftWeeks').doc(shift.weekStart);
  const snap=await ref.get();const existing=snap.data() as ShiftWeekRecord|undefined;
  if(existing?.seats?.[key]?.find(m=>m.uid===me.uid)?.overtimeNotifiedAt)return NextResponse.json({ok:true});
  await db().runTransaction(async tx=>{
   const doc=await tx.get(ref),record=doc.data() as ShiftWeekRecord|undefined;
   const now=new Date(),access=currentStaffAccess(now,me.uid,record);
   if(!record||!access.overtime||access.activeSlot!==key)throw new ApiError(409,'Ca đã thay đổi.');
   const members=record.seats[key];const member=members.find(m=>m.uid===me.uid);
   if(!member||member.overtimeNotifiedAt)return;
   tx.set(ref,{seats:{...record.seats,[key]:members.map(m=>m.uid===me.uid?{...m,overtimeNotifiedAt:now.toISOString()}:m)}},{merge:true});
   auditInTransaction(tx,me,'SHIFT_OVERTIME_NOTICE','shiftWeeks',shift.weekStart,key,now.toISOString());
  });
  return NextResponse.json({ok:true},{headers:{'Cache-Control':'no-store'}});
 }catch(e){return handleError(e,'POST /api/v5/session');}
}
