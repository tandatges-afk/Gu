import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registrationPeriod,vnDate,isoWeekMonday,shiftSlots,uniqueSelections,currentStaffAccess,applyStaffPreference,requestedSeats,replaceAssignedSlot,swapAssignedSlots,extendAssignedSlot,overtimeAlerts,rosterStats,type ShiftWeekRecord} from '../src/lib/shift-schedule.ts';
const monday='2026-10-26';
const ids=shiftSlots(monday).filter(s=>s.id==='S1').slice(0,5).map(s=>s.key);
const at=(x:string)=>new Date(x);
test('VN timezone and Monday across Sunday night',()=>{
 assert.equal(vnDate(at('2026-10-25T17:10:00Z')),'2026-10-26');
 assert.equal(isoWeekMonday('2026-10-25'),'2026-10-19');
 assert.equal(isoWeekMonday('2026-10-26'),'2026-10-26');
 assert.equal(shiftSlots(monday).length,21);
});
test('Sunday registration window 12:00 inclusive and 23:00 exclusive',()=>{
 assert.equal(registrationPeriod(at('2026-10-25T04:59:59Z')).isOpen,false);
 assert.equal(registrationPeriod(at('2026-10-25T05:00:00Z')).isOpen,true);
 assert.equal(registrationPeriod(at('2026-10-25T12:59:59Z')).isOpen,true);
 assert.equal(registrationPeriod(at('2026-10-25T13:00:00Z')).isOpen,true);
 assert.equal(registrationPeriod(at('2026-10-25T15:59:59Z')).isOpen,true);
 assert.equal(registrationPeriod(at('2026-10-25T16:00:00Z')).isOpen,false);
 assert.equal(registrationPeriod(at('2026-10-25T12:00:00Z')).weekStart,monday);
 assert.equal(registrationPeriod(at('2026-10-25T15:59:59Z')).weekStart,monday);
 assert.equal(registrationPeriod(at('2026-10-25T16:00:00Z')).weekStart,'2026-11-02');
 assert.equal(registrationPeriod(at('2026-10-25T15:59:59Z')).closesAt,'2026-10-25T23:00:00+07:00');
 assert.equal(registrationPeriod(at('2026-10-25T16:00:00Z')).opensAt,'2026-11-01T12:00:00+07:00');
 assert.equal(registrationPeriod(at('2026-12-06T21:48:00+07:00')).weekStart,'2026-12-07');
 assert.equal(registrationPeriod(at('2026-12-06T21:48:00+07:00')).isOpen,true);
 assert.equal(registrationPeriod(at('2026-10-20T00:00:00Z')).weekStart,monday);
});
test('minimum five DISTINCT work days (not five shifts in same day)',()=>{
 assert.deepEqual(uniqueSelections(ids,monday),ids);
 assert.throws(()=>uniqueSelections(shiftSlots(monday).slice(0,5).map(s=>s.key),monday),/ít nhất 5/);
 assert.throws(()=>uniqueSelections([...ids,ids[0]],monday),/trùng/);
 assert.throws(()=>uniqueSelections([...ids,'2026-11-02_S1'],monday),/ngoài tuần/);
});
const staff=(uid:string)=>({uid,name:uid.toUpperCase(),registeredAt:'2026-10-25T05:00:00Z'});
const slots=shiftSlots(monday);
const record=(seats:ShiftWeekRecord['seats']):ShiftWeekRecord=>({weekStart:monday,seats});
test('any number of preferences, only official assignments permit access; legacy seats preserved',()=>{
 const old=record({[ids[0]]:[staff('a'),staff('b')]});
 let requests=requestedSeats(old);
 for(const uid of ['a','b','c','d'])requests=applyStaffPreference({weekStart:monday,requests,uid,name:uid.toUpperCase(),slotIds:ids,now:'2026-10-25T05:00:00Z'});
 assert.equal(requests[ids[0]].length,4);assert.equal(old.seats[ids[0]].length,2);
 assert.equal(currentStaffAccess(at('2026-10-26T02:00Z'),'c',{...old,requests}).canWork,false);
 assert.equal(currentStaffAccess(at('2026-10-26T02:00Z'),'a',{...old,requests}).canWork,true);
 assert.ok(rosterStats(requests,monday).every(x=>x.days===5&&x.compliant));
});
test('admin assigns at most two different members, atomic swap retains capacity and clears old extensions',()=>{
 const now=at('2026-10-25T05:00Z');
 const old=record({[slots[0].key]:[staff('a'),staff('c')],[slots[1].key]:[staff('b')]});
 assert.throws(()=>replaceAssignedSlot(old,slots[0].key,[staff('a'),staff('b'),staff('c')],now));
 assert.throws(()=>replaceAssignedSlot(old,slots[0].key,[staff('a'),staff('a')],now));
 const moved=swapAssignedSlots(old,{key:slots[0].key,uid:'a'},{key:slots[1].key,uid:'b'},now);
 assert.deepEqual(moved[slots[0].key].map(m=>m.uid),['b','c']);assert.deepEqual(moved[slots[1].key].map(m=>m.uid),['a']);
 assert.equal(old.seats[slots[0].key][0].uid,'a');
 assert.throws(()=>swapAssignedSlots(old,{key:slots[0].key,uid:'a'},{key:slots[1].key,uid:'c'},now));
 assert.throws(()=>replaceAssignedSlot(old,slots[0].key,[],at('2026-10-26T06:00Z')));
});
test('early 15 minutes, overtime alert at +15, server access stops at +30',()=>{
 const r=record({[slots[0].key]:[staff('a')],[slots[2].key]:[staff('a')]});
 const access=(time:string)=>currentStaffAccess(at('2026-10-26T'+time+'Z'),'a',r);
 assert.equal(access('00:44:59').canWork,false);assert.equal(access('00:45:00').early,true);
 assert.equal(access('01:00:00').canWork,true);assert.equal(access('06:00:00').grace,true);
 assert.equal(access('06:14:59').overtime,false);assert.equal(access('06:15:00').overtime,true);
 assert.equal(access('06:29:59').canWork,true);assert.equal(access('06:30:00').canWork,false);
 assert.equal(access('09:44:59').canWork,false);assert.equal(access('09:45:00').early,true);
 assert.equal(access('15:30:00').canWork,false);
});
test('consecutive assigned shifts take precedence over grace, no false overtime',()=>{
 const r=record({[slots[0].key]:[staff('a')],[slots[1].key]:[staff('a')]});
 const access=(time:string)=>currentStaffAccess(at('2026-10-26T'+time+'Z'),'a',r);
 assert.equal(access('05:59:59').canWork,true);assert.equal(access('06:00:00').activeSlot,slots[1].key);
 assert.equal(access('06:15:00').overtime,false);assert.equal(access('10:29:59').canWork,true);assert.equal(access('10:30:00').canWork,false);
});
test('extension only for notified overtime, affects one employee, cumulative cap, no expired resurrection',()=>{
 const key=slots[0].key,now=at('2026-10-26T06:20Z');
 const a={...staff('a'),overtimeNotifiedAt:'2026-10-26T06:15:00Z'};
 const r=record({[key]:[a,staff('b')]});
 assert.equal(overtimeAlerts(now,r).length,1);
 assert.throws(()=>extendAssignedSlot(r,key,'b',30,now));
 assert.throws(()=>extendAssignedSlot(r,key,'a',30,at('2026-10-26T06:30Z')));
 assert.throws(()=>extendAssignedSlot(r,key,'a',30,at('2026-10-26T06:14Z')));
 const extended={...r,seats:extendAssignedSlot(r,key,'a',30,now)};
 assert.equal(currentStaffAccess(at('2026-10-26T06:45Z'),'a',extended).canWork,true);
 assert.equal(currentStaffAccess(at('2026-10-26T06:45Z'),'b',extended).canWork,false);
 assert.equal(currentStaffAccess(at('2026-10-26T07:00Z'),'a',extended).canWork,false);
 const capped={...extended,seats:extendAssignedSlot(extended,key,'a',60,now)};
 assert.equal(currentStaffAccess(now,'a',capped).allowedUntil,'2026-10-26T08:00:00.000Z');
 assert.throws(()=>extendAssignedSlot(capped,key,'a',15,now));
 assert.equal(overtimeAlerts(at('2026-10-26T08:00Z'),capped)[0].active,false);
});
test('requests-only record and empty weeks cannot grant access or crash admin alerts',()=>{
 const r={weekStart:monday,requests:{[slots[0].key]:[staff('a')]}} as ShiftWeekRecord;
 assert.equal(currentStaffAccess(at('2026-10-26T02:00Z'),'a',r).canWork,false);
 assert.deepEqual(overtimeAlerts(at('2026-10-26T02:00Z'),r),[]);
});

test('registration reconciles future slots; admin actions and notifications use authenticated server guards',()=>{
 const route=readFileSync('src/app/api/shifts/route.ts','utf8');
 const put=route.split('export async function PUT')[1].split('export async function POST')[0];
 assert.match(put,/me.role!=='staff'/);assert.match(put,/reconcileRoster\(record,requests,checkTime\)/);assert.match(put,/tx.set\(ref,\{weekStart:period.weekStart,requests,\.\.\.reconciled,rosterRevision:/);
 const post=route.split('export async function POST')[1];assert.match(post,/me.role!=='admin'/);assert.match(post,/runTransaction/);assert.match(post,/input.revision!==record.rosterRevision/);
 const session=readFileSync('src/app/api/v5/session/route.ts','utf8');assert.match(session,/const me=await staffUser\(req\)/);assert.match(session,/!shift.overtime/);assert.match(session,/SHIFT_OVERTIME_NOTICE/);
 const guard=readFileSync('src/lib/http.ts','utf8');assert.match(guard,/!options\?\.allowSchedule&&!shift.canWork/);
});
