import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadDraftStore,writeDraftStore,saveDraftEntry,removeDraftEntry,MAX_DRAFTS,type DraftEntry} from '../src/lib/booking-drafts.ts';

const page=readFileSync('src/app/page.tsx','utf8');
const form=readFileSync('src/components/GuV5Booking.tsx','utf8');

const entry=(id:string):DraftEntry=>({
  id,
  group:'CLOTHING',
  mode:'RESERVE',
  updatedAt:'2026-12-12T00:00:00Z',
  value:{
    customerId:'c',
    selected:['i'],
    pickupAt:'2026-12-12T10:00',
    name:'',
    phone:'',
    note:id,
    quickCustomer:false,
    cameraPackageHours:'',
    rentalDaysSelected:1,
    returnOverride:''
  }
});

const memory=()=>{
  const m=new Map<string,string>();
  return {
    getItem:(k:string)=>m.get(k)??null,
    setItem:(k:string,v:string)=>{m.set(k,v)},
    removeItem:(k:string)=>{m.delete(k)}
  };
};

test('four drafts coexist, editing one replaces only itself, deleting one leaves the others',()=>{
  let a:DraftEntry[]=[];
  for(const id of ['1','2','3','4'])a=saveDraftEntry(a,entry(id));
  assert.deepEqual(a.map(d=>d.id),['4','3','2','1']);
  a=saveDraftEntry(a,{...entry('2'),mode:'PICKUP'});
  assert.equal(a.length,4);
  assert.equal(a[0].mode,'PICKUP');
  a=removeDraftEntry(a,'3');
  assert.deepEqual(a.map(d=>d.id),['2','4','1']);
});

test('same-tab refresh restores draft data, switching user or logout removes it',()=>{
  const st=memory();
  writeDraftStore(st,{uid:'a',entries:[entry('1'),entry('2')]});
  assert.equal(loadDraftStore(st,'a')?.entries.length,2);
  assert.deepEqual(loadDraftStore(st,'b')?.entries,[]);
  assert.deepEqual(loadDraftStore(st,'a')?.entries,[]);
  writeDraftStore(st,{uid:'a',entries:[entry('3')]});
  assert.equal(loadDraftStore(st,null),null);
  assert.deepEqual(loadDraftStore(st,'a')?.entries,[]);
});

test('maximum drafts cannot silently replace others',()=>{
  const a=Array.from({length:MAX_DRAFTS},(_,i)=>entry(String(i)));
  assert.equal(saveDraftEntry(a,entry('new')),a);
  assert.equal(saveDraftEntry(a,entry('1')).length,MAX_DRAFTS);
});

test('draft count actions open the shared draft list modal on overview, orders and quick view',()=>{
  assert.ok(page.includes('const draftCount=savedDrafts.length'));
  assert.ok(page.includes('const openSavedDraft=()=>{'));
  assert.ok(page.includes("openModal('drafts')"));
  assert.ok(page.includes("modal==='drafts'"));
  assert.ok(page.includes('savedDrafts.map(entry=>'));
  assert.equal((page.match(/onClick=\{openSavedDraft\}/g)||[]).length,3);
  assert.ok(page.includes('Đơn nháp ({draftCount})'));
  assert.ok(page.includes('Đơn nháp ({draftCount})</button>'));
});

test('open and delete target only selected draft; successful order consumes only its draft',()=>{
  assert.ok(page.includes('setEditingDraftId(entry.id)'));
  assert.ok(page.includes('draft={savedDraft?.value}'));
  assert.ok(page.includes('removeDraftEntry(savedDrafts,id)'));
  assert.ok(page.includes('removeDraftEntry(savedDrafts,editingDraftId)'));
  assert.ok(page.includes('setEditingDraftId(null);const actualMode'));
  assert.ok(page.includes("window.confirm('Xóa đơn nháp này? Không ảnh hưởng các đơn khác.')"));
  assert.ok(form.includes('customerDisplayName:quickCustomer?name'));
  assert.ok(form.includes('returnDisplay:scheduledReturnAt'));
});
