/** GU staff rota. All boundaries are evaluated in Asia/Ho_Chi_Minh (+07, no DST).
 * Pure module: shared by server, React and Node tests.
 */
export const TIME_ZONE = 'Asia/Ho_Chi_Minh';
export const SHIFT_MAX_STAFF = 2;
export const MIN_WORK_DAYS = 5;
export const SHIFT_EARLY_MINUTES = 15;
export const SHIFT_GRACE_MINUTES = 30;
export const SHIFT_ALERT_MINUTES = 15;
export const SHIFT_MAX_EXTENSION_MINUTES = 120;
export const SHIFT_DEFS = [
  {id:'S1', label:'Ca sáng', start:'08:00', end:'13:00'},
  {id:'S2', label:'Ca trưa', start:'13:00', end:'17:00'},
  {id:'S3', label:'Ca tối', start:'17:00', end:'22:00'},
] as const;
export type ShiftId = typeof SHIFT_DEFS[number]['id'];
export type ShiftSeat = {uid:string;name:string;registeredAt:string;extendedUntil?:string;overtimeNotifiedAt?:string};
export type ShiftSeats = Record<string,ShiftSeat[]>;
export type ShiftWeekRecord = {weekStart:string;seats:ShiftSeats;requests?:ShiftSeats;rosterModes?:Record<string,'AUTO'|'MANUAL'>;rosterRevision?:number;updatedAt?:string};
const VN_OFFSET_MS = 7*60*60*1000;
const MS_DAY = 24*60*60*1000;
function dateUTC(day:string){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day))throw Error('Ngày lịch ca không hợp lệ.');
 const parsed=new Date(day+'T00:00:00.000Z');
 if(Number.isNaN(parsed.getTime())||parsed.toISOString().slice(0,10)!==day)throw Error('Ngày lịch ca không hợp lệ.');
 return parsed;
}
export function addShiftDays(day:string,days:number){return new Date(dateUTC(day).getTime()+days*MS_DAY).toISOString().slice(0,10);}
export function vnDate(now:Date){return new Date(now.getTime()+VN_OFFSET_MS).toISOString().slice(0,10);}
export function vnHourMinute(now:Date){return new Date(now.getTime()+VN_OFFSET_MS).toISOString().slice(11,16);}
export function isoWeekMonday(day:string){const dayNumber=dateUTC(day).getUTCDay();return addShiftDays(day,-((dayNumber+6)%7));}
export function weekDays(monday:string){if(isoWeekMonday(monday)!==monday)throw Error('Tuần phải bắt đầu vào thứ Hai.');return Array.from({length:7},(_,i)=>addShiftDays(monday,i));}
export function shiftSlotId(date:string,shiftId:ShiftId){return date+'_'+shiftId;}
export function shiftSlots(monday:string){return weekDays(monday).flatMap(date=>SHIFT_DEFS.map(s=>({date,...s,key:shiftSlotId(date,s.id)})));}
export function shiftStartMillis(date:string,hour:string){const [hh,mm]=hour.split(':').map(Number);return dateUTC(date).getTime()+((hh*60+mm)*60*1000)-VN_OFFSET_MS;}
export function registrationPeriod(now:Date){
 const today=vnDate(now);const weekday=dateUTC(today).getUTCDay();
 const thisSunday=addShiftDays(today,(7-weekday)%7);
 const mins=Number(vnHourMinute(now).slice(0,2))*60+Number(vnHourMinute(now).slice(3));
 const isOpen=weekday===0&&mins>=12*60&&mins<23*60;
 const sunday=weekday===0&&mins>=23*60?addShiftDays(today,7):thisSunday;
 const weekStart=addShiftDays(sunday,1);
 return {isOpen,weekStart,weekEnd:addShiftDays(weekStart,6),opensAt:sunday+'T12:00:00+07:00',closesAt:sunday+'T23:00:00+07:00'};
}
/** Admin can open registration early for the UPCOMING week, in exactly one 8-hour window. */
export type EarlyRegistrationWindow={weekStart:string;opensAt:string;closesAt:string;manual?:'OPEN'|'CLOSED'};
export function upcomingRegistrationWeek(now:Date){return addShiftDays(isoWeekMonday(vnDate(now)),7);}
export function earlyWindow(now:Date,weekStart:string):EarlyRegistrationWindow{
 if(weekStart!==upcomingRegistrationWeek(now))throw Error('Chỉ được mở sớm cho tuần sau.');
 return {weekStart,opensAt:now.toISOString(),closesAt:new Date(now.getTime()+8*60*60*1000).toISOString()};
}
export function effectiveRegistrationPeriod(now:Date,override?:EarlyRegistrationWindow|null){
 const normal=registrationPeriod(now);
 if(override?.manual&&override.weekStart===upcomingRegistrationWeek(now)){
  return {...normal,isOpen:override.manual==='OPEN',weekStart:override.weekStart,weekEnd:addShiftDays(override.weekStart,6),opensAt:override.opensAt,closesAt:override.closesAt,early:false,manual:override.manual};
 }
 if(override&&override.weekStart===upcomingRegistrationWeek(now)&&Date.parse(override.opensAt)<=now.getTime()&&now.getTime()<Date.parse(override.closesAt))
  return {...normal,isOpen:true,weekStart:override.weekStart,weekEnd:addShiftDays(override.weekStart,6),opensAt:override.opensAt,closesAt:override.closesAt,early:true,manual:undefined};
 return {...normal,early:false,manual:undefined};
}
export function uniqueSelections(ids:unknown,monday:string){
 if(!Array.isArray(ids)||ids.length>21||ids.some(v=>typeof v!=='string'))throw Error('Danh sách ca đăng ký không hợp lệ.');
 const slots=new Set(shiftSlots(monday).map(s=>s.key));
 const values=new Set(ids as string[]);
 if(values.size!==ids.length||[...values].some(id=>!slots.has(id)))throw Error('Danh sách ca trùng hoặc ngoài tuần đăng ký.');
 const days=new Set([...values].map(id=>id.slice(0,10)));
 if(days.size<MIN_WORK_DAYS)throw Error('Mỗi tuần phải đăng ký ít nhất 5 NGÀY khác nhau.');
 return [...values].sort();
}
export function myShifts(seats:ShiftSeats,uid:string,monday:string){
 return shiftSlots(monday).filter(s=>(seats[s.key]||[]).some(x=>x.uid===uid));
}
export function seatDeadline(slot:{date:string;end:string},seat:ShiftSeat){
 const end=shiftStartMillis(slot.date,slot.end);
 const limit=Math.min(end+SHIFT_MAX_EXTENSION_MINUTES*60_000,shiftStartMillis(addShiftDays(slot.date,1),'00:00'));
 const extended=Date.parse(seat.extendedUntil||'');
 return Math.max(end+SHIFT_GRACE_MINUTES*60_000,Number.isFinite(extended)?Math.min(extended,limit):0);
}
export function currentStaffAccess(now:Date,uid:string,record?:ShiftWeekRecord|null){
 const monday=isoWeekMonday(vnDate(now));
 const week=record?.weekStart===monday?record:null;
 const shifts=week?myShifts(week.seats||{},uid,monday):[];
 const t=now.getTime();
 const start=(s:typeof shifts[number])=>shiftStartMillis(s.date,s.start);
 const end=(s:typeof shifts[number])=>shiftStartMillis(s.date,s.end);
 const deadline=(s:typeof shifts[number])=>seatDeadline(s,week!.seats[s.key].find(m=>m.uid===uid)!);
 const current=shifts.find(s=>t>=start(s)&&t<end(s));
 const early=shifts.find(s=>t>=start(s)-SHIFT_EARLY_MINUTES*60_000&&t<start(s));
 const grace=shifts.filter(s=>t>=end(s)&&t<deadline(s)).sort((a,b)=>end(b)-end(a))[0];
 const slot=current||early||grace;
 const next=shifts.find(s=>start(s)>t);
 const overtime=Boolean(slot&&!current&&!early&&t>=end(slot)+SHIFT_ALERT_MINUTES*60_000);
 return {canWork:Boolean(slot),grace:Boolean(slot&&!current&&!early),early:Boolean(slot&&!current&&early),overtime,
   overtimeNotified:Boolean(slot&&week?.seats?.[slot.key]?.find(m=>m.uid===uid)?.overtimeNotifiedAt),
   activeSlot:slot?.key||null,shiftEndedAt:slot?new Date(end(slot)).toISOString():null,
   allowedUntil:slot?new Date(deadline(slot)).toISOString():null,
   nextSlot:next?{id:next.key,startAt:new Date(start(next)).toISOString()}:null,weekStart:monday};
}
export type ShiftOvertimeAlert={uid:string;name:string;slotKey:string;weekStart:string;label:string;endedAt:string;allowedUntil:string;notifiedAt:string;active:boolean};
export function overtimeAlerts(now:Date,record:ShiftWeekRecord):ShiftOvertimeAlert[]{
 return shiftSlots(record.weekStart).flatMap(slot=>(record.seats?.[slot.key]||[]).filter(m=>m.overtimeNotifiedAt).map(m=>({uid:m.uid,name:m.name,slotKey:slot.key,weekStart:record.weekStart,label:slot.date+' '+slot.label,endedAt:new Date(shiftStartMillis(slot.date,slot.end)).toISOString(),allowedUntil:new Date(seatDeadline(slot,m)).toISOString(),notifiedAt:m.overtimeNotifiedAt!,active:currentStaffAccess(now,m.uid,record).overtime&&currentStaffAccess(now,m.uid,record).activeSlot===slot.key})));
}
/** Legacy rosters remain authoritative; only the first new edit snapshots old preferences. */
export function requestedSeats(record:ShiftWeekRecord):ShiftSeats{return record.requests??record.seats;}
export function applyStaffPreference(input:{weekStart:string;requests:ShiftSeats;uid:string;name:string;slotIds:string[];now:string}){
 const selected=uniqueSelections(input.slotIds,input.weekStart);
 const next:ShiftSeats={};
 for(const slot of shiftSlots(input.weekStart)){
  const old=input.requests[slot.key]||[];
  const others=old.filter(m=>m.uid!==input.uid).map(({uid,name,registeredAt})=>({uid,name,registeredAt}));
  const previous=old.find(m=>m.uid===input.uid);
  next[slot.key]=selected.includes(slot.key)?[...others,{uid:input.uid,name:input.name,registeredAt:previous?.registeredAt||input.now}]:others;
 }
 return next;
}
/** Auto-confirm exactly two distinct preferences; never overwrite a manual/legacy
 * assignment or change a shift whose early-access window has started. */
export function reconcileRoster(record:ShiftWeekRecord,requests:ShiftSeats,now:Date){
 const seats={...record.seats},rosterModes={...record.rosterModes};
 for(const slot of shiftSlots(record.weekStart)){
  const old=seats[slot.key]||[];
  if(!rosterModes[slot.key]&&old.length)rosterModes[slot.key]='MANUAL';
  if(rosterModes[slot.key]==='MANUAL'||now.getTime()>=shiftStartMillis(slot.date,slot.start)-SHIFT_EARLY_MINUTES*60_000)continue;
  const wanted=[...new Map((requests[slot.key]||[]).map(m=>[m.uid,m])).values()];
  seats[slot.key]=wanted.length===SHIFT_MAX_STAFF?wanted.map(m=>old.find(o=>o.uid===m.uid)||{uid:m.uid,name:m.name,registeredAt:m.registeredAt}):[];
  rosterModes[slot.key]='AUTO';
 }
 return {seats,rosterModes};
}
export function rosterMode(record:ShiftWeekRecord,key:string){
 return record.rosterModes?.[key]||((record.seats[key]||[]).length?'MANUAL':'AUTO');
}
export function replaceAssignedSlot(record:ShiftWeekRecord,key:string,members:ShiftSeat[],now:Date){
 const slot=shiftSlots(record.weekStart).find(s=>s.key===key);
 if(!slot||now.getTime()>=shiftStartMillis(slot.date,slot.end))throw Error('Không thể sửa ca đã kết thúc hoặc không hợp lệ.');
 if(members.length>SHIFT_MAX_STAFF||new Set(members.map(m=>m.uid)).size!==members.length)throw Error('Ca tối đa 2 nhân viên khác nhau.');
 const old=record.seats[key]||[];
 return {...record.seats,[key]:members.map(m=>old.find(x=>x.uid===m.uid)||{uid:m.uid,name:m.name,registeredAt:m.registeredAt})};
}
export function swapAssignedSlots(record:ShiftWeekRecord,a:{key:string;uid:string},b:{key:string;uid:string},now:Date){
 if(a.key===b.key||a.uid===b.uid)throw Error('Chọn hai ca và hai nhân viên khác nhau.');
 const left=record.seats[a.key]||[],right=record.seats[b.key]||[];
 const x=left.find(m=>m.uid===a.uid),y=right.find(m=>m.uid===b.uid);
 if(!x||!y||left.some(m=>m.uid===b.uid)||right.some(m=>m.uid===a.uid))throw Error('Lịch đã thay đổi hoặc nhân viên bị trùng ca.');
 const fresh=(m:ShiftSeat)=>({uid:m.uid,name:m.name,registeredAt:now.toISOString()});
 const seats=replaceAssignedSlot(record,a.key,left.map(m=>m.uid===a.uid?fresh(y):m),now);
 return replaceAssignedSlot({...record,seats},b.key,right.map(m=>m.uid===b.uid?fresh(x):m),now);
}
export function extendAssignedSlot(record:ShiftWeekRecord,key:string,uid:string,minutes:number,now:Date){
 const slot=shiftSlots(record.weekStart).find(s=>s.key===key);
 const seat=record.seats[key]?.find(m=>m.uid===uid);
 const access=currentStaffAccess(now,uid,record);
 if(!slot||!seat||!access.overtime||access.activeSlot!==key||!seat.overtimeNotifiedAt||![15,30,60].includes(minutes))throw Error('Chỉ gia hạn ca đang kéo dài đã báo Admin; chọn 15, 30 hoặc 60 phút.');
 const end=shiftStartMillis(slot.date,slot.end),limit=Math.min(end+SHIFT_MAX_EXTENSION_MINUTES*60_000,shiftStartMillis(addShiftDays(slot.date,1),'00:00'));
 const previous=seatDeadline(slot,seat),until=Math.min(previous+minutes*60_000,limit);
 if(until<=previous)throw Error('Ca đã đạt giới hạn gia hạn 120 phút sau giờ kết thúc.');
 return {...record.seats,[key]:record.seats[key].map(m=>m.uid===uid?{...m,extendedUntil:new Date(until).toISOString()}:m)};
}
export function rosterStats(seats:ShiftSeats,monday:string){
 const stats=new Map<string,{name:string;days:Set<string>;shifts:number}>();
 for(const slot of shiftSlots(monday))for(const member of seats[slot.key]||[]){
  const st=stats.get(member.uid)||{name:member.name,days:new Set<string>(),shifts:0};
  st.days.add(slot.date);st.shifts++;stats.set(member.uid,st);
 }
 return [...stats.entries()].map(([uid,x])=>({uid,name:x.name,days:x.days.size,shifts:x.shifts,compliant:x.days.size>=MIN_WORK_DAYS})).sort((a,b)=>a.name.localeCompare(b.name,'vi'));
}
