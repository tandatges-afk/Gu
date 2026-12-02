'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {appendCalendarBatch,emptyCalendar,fetchCalendarBatch,refreshCalendarPrefix,type CalendarApi,type CalendarSnapshot} from '@/lib/calendar-scroll';

type Feed={key:string;revision:string;snapshot:CalendarSnapshot;loading:boolean;stale:boolean;error:string};
type Session={key:string;revision:string;scope:string;controller:AbortController;snapshot:CalendarSnapshot;busy:boolean;stale:boolean};
const blank=(key:string,revision:string):Feed=>({key,revision,snapshot:emptyCalendar(),loading:true,stale:true,error:''});

export function useCalendarScroll(active:boolean,uid:string,scope:string,revision:string,api:CalendarApi){
 const key=JSON.stringify([uid,scope]);
 const [feed,setFeed]=useState<Feed>(()=>blank('',''));
 const [retry,setRetry]=useState(0);
 const session=useRef<Session|null>(null);
 const last=useRef<{key:string;snapshot:CalendarSnapshot}|null>(null);
 const sentinel=useRef<HTMLDivElement>(null);
 const publish=useCallback((s:Session,loading:boolean,error='')=>{
  if(session.current!==s||s.controller.signal.aborted)return;
  setFeed({key:s.key,revision:s.revision,snapshot:s.snapshot,loading,stale:s.stale,error});
 },[]);
 const load=useCallback(async(s:Session)=>{
  if(s.busy||s.controller.signal.aborted||(!s.stale&&!s.snapshot.hasMore))return;
  s.busy=true;publish(s,true);
  try{
   const next=s.stale?await refreshCalendarPrefix(api,s.scope,s.snapshot.pages,s.controller.signal):
    appendCalendarBatch(s.snapshot,await fetchCalendarBatch(api,s.scope,s.snapshot.pages+1,s.controller.signal));
   if(session.current!==s||s.controller.signal.aborted)return;
   s.snapshot=next;s.stale=false;last.current={key:s.key,snapshot:next};publish(s,false);
  }catch(e){
   if(session.current===s&&!s.controller.signal.aborted)publish(s,false,e instanceof Error?e.message:'Không tải được lịch thuê.');
  }finally{s.busy=false;}
 },[api,publish]);
 useEffect(()=>{
  if(!active){last.current=null;setFeed(blank('',''));return;}
  const snapshot=last.current?.key===key?last.current.snapshot:emptyCalendar();
  const s:Session={key,revision,scope,controller:new AbortController(),snapshot,busy:false,stale:true};
  session.current=s;publish(s,true);
  const timer=setTimeout(()=>void load(s),snapshot.pages?0:200);
  return()=>{clearTimeout(timer);s.controller.abort();if(session.current===s)session.current=null;};
 },[active,key,revision,scope,retry,load,publish]);
 const current=active&&feed.key===key?feed:blank(key,revision);
 const stale=current.stale||current.revision!==revision;
 const loading=current.loading||current.revision!==revision;
 const loadMore=useCallback(()=>{const s=session.current;if(active&&s?.key===key&&s.revision===revision)void load(s);},[active,key,revision,load]);
 useEffect(()=>{
  const node=sentinel.current;
  if(!active||!node||stale||loading||current.error||!current.snapshot.hasMore||typeof IntersectionObserver==='undefined')return;
  const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting))loadMore();},{rootMargin:'0px 0px 280px 0px'});
  observer.observe(node);return()=>observer.disconnect();
 },[active,stale,loading,current.error,current.snapshot.hasMore,current.snapshot.pages,loadMore]);
 return {...current.snapshot,loading,stale,error:current.error,sentinel,loadMore,restart:()=>setRetry(v=>v+1)};
}
