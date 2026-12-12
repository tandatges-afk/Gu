import type {BookingDraft} from '../components/GuV5Booking';
import type {RentalGroup} from './order-group';
export const MAX_DRAFTS=30;
const KEY='gu.booking.drafts.v2';
export type DraftEntry={id:string;group:RentalGroup;mode:'RESERVE'|'PICKUP';value:BookingDraft;updatedAt:string};
export type DraftStore={uid:string;entries:DraftEntry[]};
type StorageLike=Pick<Storage,'getItem'|'setItem'|'removeItem'>;
export function loadDraftStore(storage:StorageLike,uid:string|null):DraftStore|null{
 if(!uid){storage.removeItem(KEY);return null;}
 const raw=storage.getItem(KEY);
 if(raw){try{const v=JSON.parse(raw) as DraftStore;if(v.uid===uid&&Array.isArray(v.entries)&&v.entries.length<=MAX_DRAFTS&&v.entries.every(d=>d&&typeof d.id==='string'&&['CAMERA','CLOTHING'].includes(d.group)&&['RESERVE','PICKUP'].includes(d.mode)&&typeof d.updatedAt==='string'&&d.value&&Array.isArray(d.value.selected)&&d.value.selected.every(id=>typeof id==='string')&&['customerId','pickupAt','name','phone','note','returnOverride'].every(k=>typeof (d.value as unknown as Record<string,unknown>)[k]==='string')&&typeof d.value.quickCustomer==='boolean'&&typeof d.value.rentalDaysSelected==='number'&&['',3,6,24,48].includes(d.value.cameraPackageHours)&&['customerDisplayName','customerDisplayPhone','returnDisplay'].every(k=>{const x=(d.value as unknown as Record<string,unknown>)[k];return x===undefined||typeof x==='string';})&&(d.value.itemDisplayNames===undefined||(Array.isArray(d.value.itemDisplayNames)&&d.value.itemDisplayNames.every(x=>typeof x==='string')))))return v;}catch{/* discard malformed or other-user data */}}
 storage.removeItem(KEY);return {uid,entries:[]};
}
export function writeDraftStore(storage:StorageLike,store:DraftStore){if(store.entries.length===0)storage.removeItem(KEY);else storage.setItem(KEY,JSON.stringify(store));}
export function saveDraftEntry(entries:DraftEntry[],entry:DraftEntry):DraftEntry[]{
 if(entries.length>=MAX_DRAFTS&&!entries.some(d=>d.id===entry.id))return entries;
 return [entry,...entries.filter(d=>d.id!==entry.id)];
}
export function removeDraftEntry(entries:DraftEntry[],id:string):DraftEntry[]{return entries.filter(d=>d.id!==id);}
