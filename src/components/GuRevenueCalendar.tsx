'use client';
import {useEffect,useState} from 'react';
import {ChevronLeft,ChevronRight} from 'lucide-react';
import type {ApiCall} from './GuExtras';
import {money} from '@/lib/rental';
type Row={date:string;amount:number;payments:number};
export function GuRevenueCalendar({api,today}:{api:ApiCall;today:string}){
 const [month,setMonth]=useState(today.slice(0,7));const [selected,setSelected]=useState(today);
 const [result,setResult]=useState<{month:string;rows:Row[];note:string}|null>(null);const [error,setError]=useState('');const [retry,setRetry]=useState(0);
 useEffect(()=>{let live=true;setError('');setResult(null);api<{rows:Row[];note:string}>('reports?month='+encodeURIComponent(month)).then(r=>{if(live)setResult({...r,month});}).catch(e=>{if(live)setError(e instanceof Error?e.message:'Không tải được báo cáo.');});return()=>{live=false;};},[api,month,retry]);
 const first=new Date(month+'-01T00:00:00Z');const start=(first.getUTCDay()+6)%7;const last=new Date(first);last.setUTCMonth(last.getUTCMonth()+1);last.setUTCDate(0);
 const count=last.getUTCDate();const rows=result?.month===month?result.rows:null;const daily=new Map((rows||[]).map(r=>[r.date,r]));
 const chooseMonth=(value:string)=>{if(!/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(value))return;setMonth(value);setSelected(value===today.slice(0,7)?today:value+'-01');};
 const move=(step:number)=>{const d=new Date(first);d.setUTCMonth(d.getUTCMonth()+step);chooseMonth(d.toISOString().slice(0,7));};
 const selectedRow=daily.get(selected);
 return <section className="panel gu-revenue-calendar"><div className="panel-heading"><div><h3>Doanh thu theo ngày</h3><p>Tiền thực thu theo ngày giao dịch, không gồm cọc chưa khấu trừ.</p></div></div>
  <div className="gu-revenue-month"><button className="btn btn-white" type="button" aria-label="Tháng trước" onClick={()=>move(-1)}><ChevronLeft size={18}/></button><label>Tháng <input type="month" value={month} onChange={e=>chooseMonth(e.target.value)}/></label><button className="btn btn-white" type="button" aria-label="Tháng sau" onClick={()=>move(1)}><ChevronRight size={18}/></button><button type="button" className="btn btn-white" onClick={()=>chooseMonth(today.slice(0,7))}>Tháng này</button></div>
  {error?<div className="inline-alert" role="alert">{error} <button type="button" onClick={()=>setRetry(x=>x+1)}>Thử lại</button></div>:!rows?<p role="status">Đang tải doanh thu…</p>:<><p><b>Tổng tháng: {money(rows.reduce((s,r)=>s+r.amount,0))}</b></p><div className="gu-revenue-grid">{['T2','T3','T4','T5','T6','T7','CN'].map(day=><span key={day} className="gu-revenue-weekday">{day}</span>)}{Array.from({length:start},(_,i)=><span key={'blank'+i}/>)}{Array.from({length:count},(_,i)=>{const day=month+'-'+String(i+1).padStart(2,'0');const r=daily.get(day);return <button type="button" key={day} aria-pressed={selected===day} aria-label={day+' '+money(r?.amount||0)} onClick={()=>setSelected(day)}><strong>{i+1}</strong><small>{money(r?.amount||0)}</small></button>;})}</div><div className="gu-revenue-selected"><strong>{selected.split('-').reverse().join('/')}</strong><span>Doanh thu: <b>{money(selectedRow?.amount||0)}</b></span><span>Lượt thu ghi nhận: {selectedRow?.payments||0}</span></div><p className="table-sub">{result?.note} Ngày không có bản ghi hiển thị 0đ; không suy diễn dữ liệu chưa được nhập.</p></>}
 </section>;
}
