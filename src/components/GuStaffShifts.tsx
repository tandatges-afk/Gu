'use client';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {CalendarClock,CheckCircle2,Clock3,LoaderCircle,RefreshCcw,Save,ShieldCheck,Users} from 'lucide-react';
import type {ShiftId,ShiftSeat,ShiftOvertimeAlert} from '@/lib/shift-schedule';
import {MIN_WORK_DAYS,SHIFT_MAX_STAFF,isoWeekMonday,vnDate,upcomingRegistrationWeek} from '@/lib/shift-schedule';
import {formatVNDateTime} from '@/lib/vn-datetime';

type Slot = {date:string;id:ShiftId;start:string;end:string;label:string;key:string;members:ShiftSeat[];remaining:number;requestCount:number;requests?:ShiftSeat[]};
type Week = {weekStart:string;weekEnd:string;slots:Slot[];selected:string[];canEdit:boolean;rosterRevision:number;alerts?:ShiftOvertimeAlert[];
 period:{isOpen:boolean;early?:boolean;manual?:'OPEN'|'CLOSED';weekStart:string;opensAt:string;closesAt:string};stats?:{uid:string;name:string;days:number;shifts:number;compliant:boolean;assignedShifts:number}[]};
type Caller=<T=unknown>(path:string,init?:RequestInit)=>Promise<T>;
const dayLabel=(date:string)=>new Date(date+'T00:00:00Z').toLocaleDateString('vi-VN',{weekday:'short',day:'2-digit',month:'2-digit',timeZone:'UTC'});
const prettyDateTime=(iso:string)=>formatVNDateTime(iso);
export function GuStaffShifts({api,isAdmin=false,registrationOnly=false,active=true}: {api:Caller;isAdmin?:boolean;registrationOnly?:boolean;active?:boolean}){
 const [week,setWeek]=useState<Week|null>(null);
 const [view,setView]=useState<'next'|'current'>('next');
 const [draft,setDraft]=useState<string[]>([]);
 const [assignment,setAssignment]=useState<{key:string;uids:string[]}|null>(null);
 const [swap,setSwap]=useState<{key:string;uid:string}[]>([]);
 const [loading,setLoading]=useState(true);
 const [saving,setSaving]=useState(false);
 const [opening,setOpening]=useState(false);
 const [error,setError]=useState('');
 const [message,setMessage]=useState('');
 const loadVersion=useRef(0);
 const load=useCallback(async()=>{
  const request=++loadVersion.current;
  setLoading(true);
  try{const requested=view==='current'?isoWeekMonday(vnDate(new Date())):upcomingRegistrationWeek(new Date());const response=await api<Week>('shifts'+(requested?'?week='+requested:''));if(request!==loadVersion.current)return;setWeek(response);setDraft(response.selected);setAssignment(null);setSwap([]);setError('');}
  catch(e){if(request===loadVersion.current){setWeek(null);setError(e instanceof Error?e.message:'Không thể tải lịch ca.');}}
  finally{if(request===loadVersion.current)setLoading(false);}
 },[api,view]);
 useEffect(()=>{if(active)void load();return()=>{loadVersion.current++;};},[load,active]);
 const selected=new Set(draft);
 const distinctDays=new Set(draft.map(id=>id.slice(0,10))).size;
 const changed=Boolean(week)&&([...week!.selected].sort().join('|')!==[...draft].sort().join('|'));
 const days=useMemo(()=>Array.from(new Set(week?.slots.map(s=>s.date)||[])),[week]);
 const toggle=(slot:Slot)=>{
  if(!week?.canEdit||isAdmin)return;
  setMessage('');setError('');
  if(selected.has(slot.key)){setDraft(draft.filter(x=>x!==slot.key));return;}
  setDraft([...draft,slot.key]);
 };
 const setRegistration=async(action:'OPEN_REGISTRATION'|'CLOSE_REGISTRATION'|'AUTO_REGISTRATION')=>{setOpening(true);setError('');setMessage('');try{await api('shifts',{method:'POST',body:JSON.stringify({action})});await load();setMessage('Đã cập nhật trạng thái đăng ký tuần sau.');}catch(e){setError(e instanceof Error?e.message:'Không cập nhật được đăng ký.');}finally{setOpening(false);}};
 const submit=async()=>{
  if(!week?.canEdit||saving||!changed)return;
  if(distinctDays<MIN_WORK_DAYS){setError('Bạn phải chọn ít nhất 5 ngày khác nhau trong tuần trước khi lưu.');return;}
  setSaving(true);setError('');setMessage('');
  try{await api('shifts',{method:'PUT',body:JSON.stringify({slotIds:draft})});
   await load();setMessage('Đã gửi nguyện vọng. Admin sẽ phân ca chính thức.');
  }catch(e){setError(e instanceof Error?e.message:'Không thể đăng ký ca.');await load();}
  finally{setSaving(false);}
 };
 const adminAction=async(payload:Record<string,unknown>)=>{
  if(!week||saving||!isAdmin)return;
  setSaving(true);setError('');setMessage('');
  try{await api('shifts',{method:'POST',body:JSON.stringify({...payload,weekStart:week.weekStart,revision:week.rosterRevision})});await load();setMessage('Đã cập nhật lịch chính thức.');}
  catch(e){setError(e instanceof Error?e.message:'Không thể cập nhật lịch.');}
  finally{setSaving(false);}
 };
 return <section className="gu-shifts-panel">
  <div className="gu-shifts-header"><div><div className="eyebrow">LỊCH LÀM VIỆC</div><h2><CalendarClock size={24}/> {isAdmin?'Phân ca tuần':'Đăng ký ca tuần'}</h2>
   <p>Ba ca/ngày: <b>08:00–13:00</b>, <b>13:00–17:00</b>, <b>17:00–22:00</b>. Mỗi ca chính thức tối đa {SHIFT_MAX_STAFF} nhân viên. Đăng ký nguyện vọng không giới hạn số người.</p></div>
   <div className="gu-shifts-header-buttons">
    {<><button className={'btn '+(view==='current'?'btn-dark':'btn-white')} type="button" onClick={()=>setView('current')}>Tuần này</button>
    <button className={'btn '+(view==='next'?'btn-dark':'btn-white')} type="button" onClick={()=>setView('next')}>Tuần sau</button></>}
    {isAdmin&&view==='next'&&<><button className="btn btn-dark" type="button" disabled={opening} onClick={()=>void setRegistration('OPEN_REGISTRATION')}>Mở đăng ký</button><button className="btn btn-white" type="button" disabled={opening} onClick={()=>void setRegistration('CLOSE_REGISTRATION')}>Đóng đăng ký</button><button className="btn btn-white" type="button" disabled={opening} onClick={()=>void setRegistration('AUTO_REGISTRATION')}>Theo giờ tự động</button></>}
    <button className="btn btn-white" type="button" onClick={()=>void load()} disabled={loading} aria-label="Tải lại lịch ca"><RefreshCcw size={16}/> Làm mới</button>
   </div></div>
  {loading&&<div className="center-screen"><LoaderCircle className="spin"/> Đang tải lịch…</div>}
  {week&&!loading&&<>
   <div className="gu-shifts-info"><Clock3 size={18}/><div><b>Tuần {dayLabel(week.weekStart)} – {dayLabel(week.weekEnd)}</b><span>{week.period.manual==='OPEN'?'Admin đang mở đăng ký tuần sau cho tới khi đóng hoặc hết tuần.':week.period.manual==='CLOSED'?'Admin đã đóng đăng ký tuần sau.':`Đăng ký tự động: ${prettyDateTime(week.period.opensAt)} đến trước ${prettyDateTime(week.period.closesAt)} (giờ Việt Nam).`}</span></div></div>
   {!isAdmin&&<p className="gu-shifts-rules"><ShieldCheck size={17}/>{week.canEdit?'Đang mở đăng ký nguyện vọng. Chọn ít nhất 5 ngày, Admin sẽ sắp ca.':'Ngoài giờ đăng ký, xem lịch đã được Admin phân công.'}</p>}
   {isAdmin&&<div className="gu-shifts-info"><div><b>Phân ca và đổi ca</b><p>Chọn Phân ca để sắp tối đa 2 người. Để đổi ca, đánh dấu hai nhân viên thuộc hai ca khác nhau trong tuần.</p><button className="btn btn-dark" type="button" disabled={saving||swap.length!==2||swap[0]?.key===swap[1]?.key||swap[0]?.uid===swap[1]?.uid} onClick={()=>{if(window.confirm('Xác nhận đổi hai ca chính thức?'))void adminAction({action:'SWAP',slotA:swap[0].key,uidA:swap[0].uid,slotB:swap[1].key,uidB:swap[1].uid});}}>Đổi ca ({swap.length}/2)</button></div></div>}
   <div className="gu-shifts-grid">
    {days.map(day=><div className="gu-shifts-day" key={day}><strong>{dayLabel(day)}</strong>
      {week.slots.filter(s=>s.date===day).map(s=>{
       const checked=selected.has(s.key);
       if(isAdmin)return <div key={s.key} className="gu-shifts-slot" style={{display:'grid',gap:6}}>
        <span className="gu-shifts-slot-title"><b>{s.label}</b><span>{s.start}–{s.end}</span></span>
        <small>Nguyện vọng ({s.requestCount}): {s.requests?.map(m=>m.name).join(' · ')||'Chưa có'}</small>
        <b>Chính thức ({s.members.length}/2)</b>
        {s.members.map(m=><label key={m.uid}><input type="checkbox" checked={swap.some(x=>x.key===s.key&&x.uid===m.uid)} disabled={saving} onChange={e=>setSwap(old=>e.target.checked?[...old,{key:s.key,uid:m.uid}].slice(-2):old.filter(x=>x.key!==s.key||x.uid!==m.uid))}/> {m.name}</label>)}
        <button type="button" className="btn btn-white" disabled={saving} onClick={()=>setAssignment({key:s.key,uids:s.members.map(m=>m.uid)})}>Phân ca</button>
        {assignment?.key===s.key&&<div style={{display:'grid',gap:6}}>{[0,1].map(i=><select key={i} className="input" aria-label={'Nhân viên '+(i+1)} value={assignment.uids[i]||''} onChange={e=>setAssignment(old=>{if(!old)return old;const uids=[old.uids[0]||'',old.uids[1]||''];uids[i]=e.target.value;return {...old,uids};})}><option value="">Chưa phân</option>{week.stats?.map(m=><option key={m.uid} value={m.uid}>{m.name}{s.requests?.some(r=>r.uid===m.uid)?' · Nguyện vọng':''}</option>)}</select>)}<button type="button" className="btn btn-dark" disabled={saving} onClick={()=>void adminAction({action:'ASSIGN',slotKey:s.key,uids:assignment.uids.filter(Boolean)})}>Lưu phân ca</button><button type="button" className="btn btn-white" onClick={()=>setAssignment(null)}>Hủy</button></div>}
       </div>;
       return <button type="button" key={s.key} className={'gu-shifts-slot'+(checked?' is-selected':'')}
         disabled={!week.canEdit||saving} aria-pressed={checked} onClick={()=>toggle(s)}>
        <span className="gu-shifts-slot-title"><b>{s.label}</b><span>{s.start}–{s.end}</span></span>
        <span className="gu-shifts-slot-meta">{checked?<><CheckCircle2 size={14}/> Đã chọn nguyện vọng</>:`${s.requestCount} nguyện vọng`}</span>
        {s.members.length>0&&<span className="gu-shifts-members">Chính thức: {s.members.map(m=>m.name).join(' · ')}</span>}
       </button>;
      })}
    </div>)}
   </div>
   {!isAdmin&&<div className="gu-shifts-footer"><div><b>{distinctDays}/7 ngày · {draft.length} ca</b><p>{distinctDays>=MIN_WORK_DAYS?'Đã đạt mức tối thiểu 5 ngày.':'Cần chọn thêm '+(MIN_WORK_DAYS-distinctDays)+' ngày.'}</p></div>
     {week.canEdit&&<button className="btn btn-dark" type="button" disabled={!changed||distinctDays<MIN_WORK_DAYS||saving} onClick={()=>void submit()}>{saving?<LoaderCircle size={16} className="spin"/>:<Save size={16}/>} Xác nhận đăng ký</button>}</div>}
   {isAdmin&&Boolean(week.alerts?.length)&&<div className="gu-shifts-stats"><h3>Thông báo kéo dài ca</h3>{week.alerts?.map(a=><div key={a.slotKey+a.uid} className="gu-shifts-info"><div><b>{a.name} · {a.label}</b><p>{a.active?'Đã báo kéo dài, còn quyền truy cập':'Không còn trong khung kéo dài của ca này'} · Hạn {prettyDateTime(a.allowedUntil)}</p>{a.active&&[15,30,60].map(minutes=><button key={minutes} className="btn btn-white" type="button" disabled={saving} onClick={()=>void adminAction({action:'EXTEND',slotKey:a.slotKey,uid:a.uid,minutes})}>+{minutes} phút</button>)}</div></div>)}</div>}
   {isAdmin&&<div className="gu-shifts-stats"><h3><Users size={19}/> Thống kê nhân viên đăng ký</h3>
    <p>Danh sách nhân viên đã đăng ký trong tuần, kiểm tra tối thiểu {MIN_WORK_DAYS} ngày. Hiển thị cả nhân viên chưa đăng ký; chỉ ca Admin phân mới cấp quyền làm việc.</p>
    <div className="table-wrap"><table><thead><tr><th>Nhân viên</th><th>Số ngày</th><th>Nguyện vọng</th><th>Ca đã phân</th><th>Đăng ký</th></tr></thead><tbody>
     {week.stats?.map(s=><tr key={s.uid}><td>{s.name}</td><td>{s.days}/7</td><td>{s.shifts}</td><td>{s.assignedShifts}</td><td>{s.compliant?'Đạt':'Thiếu ngày'}</td></tr>)}
     {!week.stats?.length&&<tr><td colSpan={5}>Chưa có nhân viên đăng ký.</td></tr>}
    </tbody></table></div></div>}
  </>}
  {error&&<div className="inline-alert danger-alert" role="alert">{error}</div>}
  {message&&<div className="inline-alert" role="status"><CheckCircle2 size={16}/>{message}</div>}
  {registrationOnly&&<p className="gu-shifts-notice">Bạn đang ở chế độ chỉ đăng ký ca. Không thể vào đơn thuê, kho hoặc dữ liệu khách hàng cho đến 15 phút trước ca đã được phân.</p>}
 </section>;
}
