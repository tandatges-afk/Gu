import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {reconcileRoster,shiftSlots,currentStaffAccess,type ShiftWeekRecord,extendAssignedSlot} from '../src/lib/shift-schedule.ts';
import {attendanceMonth,attendanceSummary,regularMinute,observedMinutes,approvedExtraMinutes} from '../src/lib/shift-attendance.ts';
const weekStart='2026-12-07',slot=shiftSlots(weekStart)[0],key=slot.key;
const member=(uid:string)=>({uid,name:uid,registeredAt:'2026-12-06T12:00:00+07:00'});
const [a,b,c,d,e]=['a','b','c','d','e'].map(member);
const before=new Date('2026-12-06T13:00:00+07:00');
const rec:ShiftWeekRecord={weekStart,seats:{}};
test('auto roster confirms exactly two, clears automatic seats for one or three or more, then re-confirms',()=>{
 const pair=reconcileRoster(rec,{[key]:[a,b]},before);assert.deepEqual(pair.seats[key],[a,b]);
 for(const people of [[],[a],[a,b,c],[a,b,c,d],[a,b,c,d,e]]){
  const result=reconcileRoster({...rec,...pair},{[key]:people},before);assert.deepEqual(result.seats[key],[]);
  assert.deepEqual(reconcileRoster({...rec,...result},{[key]:[b,c]},before).seats[key],[b,c]);
 }
 assert.equal(currentStaffAccess(new Date('2026-12-07T08:00:00+07:00'),'a',{...rec,...pair}).canWork,true);
 assert.equal(reconcileRoster(rec,{[key]:[a,a]},before).seats[key].length,0);
});
test('manual and legacy confirmed assignments and started early-access windows stay intact',()=>{
 for(const modes of [undefined,{[key]:'MANUAL' as const}]){
  assert.deepEqual(reconcileRoster({...rec,seats:{[key]:[a,b]},rosterModes:modes},{[key]:[a,b,c]},before).seats[key],[a,b]);
 }
 const auto=reconcileRoster(rec,{[key]:[a,b]},before);
 assert.deepEqual(reconcileRoster({...rec,...auto},{[key]:[a,b,c]},new Date('2026-12-07T07:45:00+07:00')).seats[key],[a,b]);
 assert.deepEqual(reconcileRoster({...rec,rosterModes:{[key]:'MANUAL'}},{[key]:[a,b]},before).seats[key],undefined);
});
test('attendance regular minute excludes early, late and grace and deduplicates devices',()=>{
 const minute=(t:string)=>regularMinute(new Date('2026-12-07T'+t+'+07:00'),slot);
 assert.equal(minute('07:59:59'),null);assert.equal(minute('08:00:00'),0);assert.equal(minute('12:59:59'),299);assert.equal(minute('13:00:00'),null);assert.equal(minute('13:29:59'),null);
 assert.deepEqual(observedMinutes([2,2,1],2),[1,2]);assert.deepEqual(observedMinutes([2,2,1],3),[1,2,3]);
});
test('approved extension counts only added minutes, not the 30-minute grace',()=>{
 const notified={...a,overtimeNotifiedAt:'2026-12-07T13:15:00+07:00'};
 const r={...rec,seats:{[key]:[notified,b]}};
 assert.equal(approvedExtraMinutes(slot,notified),0);
 const seats=extendAssignedSlot(r,key,'a',15,new Date('2026-12-07T13:20:00+07:00'));
 assert.equal(approvedExtraMinutes(slot,seats[key][0]),15);assert.equal(approvedExtraMinutes(slot,seats[key][1]),0);
 const seats2=extendAssignedSlot({...r,seats},key,'a',60,new Date('2026-12-07T13:25:00+07:00'));
 assert.equal(approvedExtraMinutes(slot,seats2[key][0]),75);
});
test('monthly totals separate scheduled and observed work; legacy records not invented, month uses Vietnam date',()=>{
 const now=new Date('2026-12-08T08:00:00+07:00');
 assert.equal(attendanceMonth('2026-12',now)[0],'2026-11-30');assert.throws(()=>attendanceMonth('2027-01',now));
 const first=shiftSlots('2026-11-30')[0];
 const rows=attendanceSummary('2026-12',now,[{weekStart:'2026-11-30',seats:{[first.key]:[a]}},{weekStart,seats:{[key]:[{...a,extendedUntil:'2026-12-07T13:45:00+07:00'},b]}}],[{uid:'a',name:'a',slotKey:key,month:'2026-12',minutes:[0,1,1,300]}],[a,b]);
 assert.deepEqual(rows[0],{uid:'a',name:'a',scheduledShifts:1,scheduledMinutes:300,attendedShifts:1,regularMinutes:2,approvedOvertimeMinutes:15});
 assert.equal(rows[1].scheduledShifts,1);assert.equal(rows[1].attendedShifts,0);assert.equal(rows[1].regularMinutes,0);
});
test('attendance API has staff identity, server time, transaction and own-only access',()=>{
 const route=readFileSync('src/app/api/shifts/attendance/route.ts','utf8');
 assert.match(route,/query=query.where\('uid','==',me.uid\)/);assert.match(route,/rows.filter\(r=>r.uid===me.uid\)/);
 assert.match(route,/const me=await staffUser\(req\)/);assert.match(route,/regularMinute\(live,slot\)/);assert.match(route,/runTransaction/);assert.doesNotMatch(route,/jsonBody/);
});
