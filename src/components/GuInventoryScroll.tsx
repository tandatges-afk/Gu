'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import type {InventoryItem} from '@/lib/types';
import type {ApiCall} from './GuExtras';
import {inventoryNextCursor,mergeInventoryPages} from '@/lib/inventory-scroll';

type Scope={uid:string;query:string;status:string;category:string;reload:number};
type Feed={key:string;items:InventoryItem[];cursor:string|null;loaded:boolean;loading:boolean;error:string};
type Session={key:string;params:URLSearchParams;controller:AbortController;busy:boolean;loaded:boolean;cursor:string|null;seen:Set<string>};
const blank=(key:string):Feed=>({key,items:[],cursor:null,loaded:false,loading:true,error:''});
export function useInventoryScroll(active:boolean,scope:Scope,api:ApiCall){
 const {uid,query,status,category,reload}=scope;
 const key=JSON.stringify([uid,query.trim(),status,category,reload]);
 const [feed,setFeed]=useState<Feed>(()=>blank(''));
 const [restart,setRestart]=useState(0);
 const session=useRef<Session|null>(null);
 const sentinel=useRef<HTMLDivElement>(null);
 const load=useCallback(async(s:Session)=>{
  if(s.busy||s.controller.signal.aborted||(s.loaded&&!s.cursor))return;
  s.busy=true;
  const requested=s.cursor;
  const params=new URLSearchParams(s.params);
  if(requested)params.set('cursor',requested);
  setFeed(old=>old.key===s.key?{...old,loading:true,error:''}:old);
  try{
   const result=await api<{kind:string;results:InventoryItem[];cursor:string|null;hasMore:boolean}>('catalog?'+params.toString(),{signal:s.controller.signal});
   if(s.controller.signal.aborted||session.current!==s)return;
   if(result.kind!=='items'||!Array.isArray(result.results))throw Error('Dữ liệu kho không hợp lệ.');
   const next=inventoryNextCursor(result.cursor,result.hasMore,requested);
   if(result.hasMore&&(!next||s.seen.has(next)))throw Error('Danh sách đã thay đổi. Hãy tải lại danh sách.');
   if(next)s.seen.add(next);
   s.cursor=next;s.loaded=true;
   setFeed(old=>old.key===s.key?{key:s.key,items:mergeInventoryPages(requested?old.items:[],result.results),cursor:next,loaded:true,loading:false,error:''}:old);
  }catch(e){
   if(!s.controller.signal.aborted&&session.current===s)setFeed(old=>old.key===s.key?{...old,loading:false,error:e instanceof Error?e.message:'Không tải được danh sách kho.'}:old);
  }finally{s.busy=false;}
 },[api]);
 useEffect(()=>{
  if(!active)return;
  const params=new URLSearchParams({kind:'items',size:'40',status,category});
  if(query.trim())params.set('q',query.trim());
  const s:Session={key,params,controller:new AbortController(),busy:false,loaded:false,cursor:null,seen:new Set()};
  session.current=s;setFeed(blank(key));
  const timer=setTimeout(()=>void load(s),240);
  return()=>{clearTimeout(timer);s.controller.abort();if(session.current===s)session.current=null;};
 },[active,key,query,status,category,load,restart]);
 const current=active&&feed.key===key?feed:blank(key);
 const loadMore=useCallback(()=>{const s=session.current;if(active&&s?.key===key)void load(s);},[active,key,load]);
 useEffect(()=>{
  const node=sentinel.current;
  if(!active||!node||!current.loaded||!current.cursor||current.loading||current.error||typeof IntersectionObserver==='undefined')return;
  const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting))loadMore();},{rootMargin:'0px 0px 280px 0px'});
  observer.observe(node);return()=>observer.disconnect();
 },[active,current.loaded,current.cursor,current.loading,current.error,loadMore]);
 return {...current,sentinel,loadMore,restart:()=>setRestart(v=>v+1)};
}
