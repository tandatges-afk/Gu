'use client';
import {uploadImageToApi} from '@/lib/upload-client';
import {formatVNDateTime} from '@/lib/vn-datetime';
import {useEffect,useState, type FormEvent} from 'react';
import {clientAuth} from '@/lib/firebase-client';
import {money} from '@/lib/rental';
import type {StaffProfile,AuditRecord} from '@/lib/types';
import {Camera,Image as ImageIcon,Images,LoaderCircle,Plus,ShieldCheck,UserX,UserCheck,RefreshCw,ArrowUp} from 'lucide-react';
import {useRef} from 'react';
import {preparePhonePhoto,validateImageSelection,MAX_IMAGES} from '@/lib/mobile-images';
import {thumbCloudinaryUrl} from '@/lib/cloudinary-images';
export type ApiCall = <T=unknown>(path:string,init?:RequestInit)=>Promise<T>;
/**
 * Fit the complete garment inside its slot, independent of photo orientation.
 * Shared by inventory, rental calendar, booking picker, and return details.
 */
export function ProductImage({paths,className='product-photo'}:{paths?:string[];className?:string}){
  const url=paths?.[0]||'';
  const fallbackClassName=['photo-fallback',className==='product-photo'?'':className].filter(Boolean).join(' ');
  const imageUrl=url.startsWith('/api/local-media/products/')?url:
    url.startsWith('https://res.cloudinary.com/')?thumbCloudinaryUrl(url,className.includes('detail')?1024:360):'';
  return imageUrl?
    <img src={imageUrl} alt="Ảnh sản phẩm" className={className} loading="lazy" decoding="async" referrerPolicy="no-referrer"/>:
    <span className={fallbackClassName} role="img" aria-label="Chưa có ảnh sản phẩm"><ImageIcon size={21}/></span>;
}
/** GU Mobile v3: explicit Camera and Library actions instead of an ambiguous file picker. */
export function ImageUploader({paths,onChange,disabled,onUploading}:{paths:string[];onChange:(p:string[])=>void;disabled?:boolean;onUploading?:(value:boolean)=>void}){
  const [uploading,setUploading]=useState(false);
  const [error,setError]=useState('');
  const cameraInput=useRef<HTMLInputElement>(null);
  const libraryInput=useRef<HTMLInputElement>(null);
  const send=async(files:FileList|null)=>{
    if(!files?.length||disabled||uploading)return;
    setError('');
    const selected=Array.from(files);
    const validation=validateImageSelection(paths.length,selected.length);
    if(validation){setError(validation);return;}
    setUploading(true);onUploading?.(true);
    const uploaded=[...paths];
    try{
      const user=clientAuth().currentUser;
      if(!user)throw new Error('Hãy đăng nhập trước khi tải ảnh.');
      for(const original of selected){
        const file=await preparePhonePhoto(original);
        const body=await uploadImageToApi('/api/uploads',file,await user.getIdToken(),{purpose:'product'});
        if(typeof body.path!=='string')throw Error('Phản hồi ảnh không có đường dẫn.');
        uploaded.push(body.path);
        onChange([...uploaded]);
      }
    }catch(e){setError(e instanceof Error?e.message:'Không thể tải ảnh lên VPS.');}
    finally{setUploading(false);onUploading?.(false);}
  };
  return <div className="uploader gu-v3-uploader">
    <div className="upload-gallery">{paths.map((path,index)=><div key={path} className="upload-tile gu-v3-tile">
      <ProductImage paths={[path]} className="product-photo"/>
      {index===0&&<span className="gu-cover-badge">Ảnh bìa</span>}
      <div className="gu-tile-actions">
        {index>0&&<button type="button" className="gu-tile-tool" disabled={disabled||uploading} onClick={()=>onChange([path,...paths.filter(x=>x!==path)])} aria-label={`Đặt ảnh ${index+1} làm ảnh bìa`} title="Đặt làm ảnh bìa"><ArrowUp size={15}/></button>}
        <button className="gu-tile-tool gu-tile-remove" type="button" disabled={disabled||uploading} onClick={()=>onChange(paths.filter(x=>x!==path))} aria-label={`Xóa ảnh ${index+1}`} title="Xóa ảnh khỏi sản phẩm">×</button>
      </div>
    </div>)}</div>
    <div className="gu-photo-actions">
      <button className="btn btn-white gu-photo-action" type="button" disabled={disabled||uploading||paths.length>=MAX_IMAGES} onClick={()=>libraryInput.current?.click()}><Images size={19}/> Chọn từ thư viện</button>
      <button className="btn btn-dark gu-photo-action" type="button" disabled={disabled||uploading||paths.length>=MAX_IMAGES} onClick={()=>cameraInput.current?.click()}><Camera size={19}/> Chụp ảnh</button>
      <input ref={libraryInput} className="gu-file-input" type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif" multiple disabled={disabled||uploading||paths.length>=MAX_IMAGES} onChange={e=>{void send(e.target.files);e.target.value='';}} aria-label="Chọn ảnh từ thư viện"/>
      <input ref={cameraInput} className="gu-file-input" type="file" accept="image/*" capture="environment" disabled={disabled||uploading||paths.length>=MAX_IMAGES} onChange={e=>{void send(e.target.files);e.target.value='';}} aria-label="Chụp ảnh bằng camera"/>
    </div>
    {uploading&&<p className="gu-uploading" role="status"><LoaderCircle size={16} className="spin"/> Đang tối ưu và tải ảnh… Đợi hoàn thành trước khi lưu sản phẩm.</p>}

    {error&&<p className="field-error" role="alert">{error}</p>}
  </div>;
}
export function AdminStaffPanel({api}:{api:ApiCall}){
  const [members,setMembers]=useState<StaffProfile[]>([]);
  const [form,setForm]=useState({name:'',username:'',password:'',role:'staff'});
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [success,setSuccess]=useState('');
  const load=async()=>{try{setMembers((await api<{staff:StaffProfile[]}>('staff')).staff);}catch(e){setError(e instanceof Error?e.message:'Không thể tải nhân viên.');}};
  useEffect(()=>{void load();},[]); // fetch on mount; manual reload below
  const create=async(e:FormEvent)=>{
    e.preventDefault();setError('');setSuccess('');setBusy(true);
    try{await api('staff',{method:'POST',body:JSON.stringify(form)});setSuccess(`Đã tạo tài khoản ${form.username}. Hãy gửi mật khẩu ban đầu riêng cho nhân viên, không chia sẻ công khai.`);setForm({name:'',username:'',password:'',role:'staff'});await load();}
    catch(e){setError(e instanceof Error?e.message:'Không thể tạo tài khoản.');}
    finally{setBusy(false);}
  };
  const toggle=async(m:StaffProfile)=>{
    if(!confirm(`${m.disabled?'Mở':'Khóa'} tài khoản ${m.username||m.email}?`))return;
    setBusy(true);setError('');setSuccess('');
    try{await api('staff/'+m.uid,{method:'PATCH',body:JSON.stringify({disabled:!m.disabled})});setSuccess('Đã cập nhật trạng thái tài khoản.');await load();}
    catch(e){setError(e instanceof Error?e.message:'Không thể cập nhật tài khoản.');}
    finally{setBusy(false);}
  };
  return <><div className="page-intro"><div><div className="eyebrow">ACCESS CONTROL</div><h1>Quản lý nhân viên</h1></div><button className="btn btn-white" onClick={()=>void load()}><RefreshCw size={16}/> Làm mới</button></div>{error&&<div className="inline-alert danger-alert">{error}</div>}{success&&<div className="inline-alert success-alert">{success}</div>}<div className="extras-grid"><section className="panel extras-panel"><h3>Cấp tài khoản mới</h3><form className="extras-form" onSubmit={e=>void create(e)}><label>Họ tên<input required className="input" value={form.name} maxLength={100} onChange={e=>setForm({...form,name:e.target.value})}/></label><label>Tên đăng nhập<input required type="text" autoCapitalize="none" spellCheck={false} minLength={3} maxLength={32} pattern="[a-zA-Z0-9][a-zA-Z0-9._-]{2,31}" className="input" value={form.username} onChange={e=>setForm({...form,username:e.target.value})}/></label><label>Mật khẩu ban đầu (tối thiểu 6 ký tự)<input required minLength={6} maxLength={128} type="password" autoComplete="new-password" className="input" value={form.password} onChange={e=>setForm({...form,password:e.target.value})}/></label><label>Giao diện và quyền<select className="input" value={form.role} onChange={e=>setForm({...form,role:e.target.value})}><option value="staff">Nhân viên · Dùng trên PC và điện thoại</option></select></label><button disabled={busy} className="btn btn-dark"><Plus size={17}/> Cấp tài khoản nhân viên</button></form></section><section className="panel extras-panel"><h3>Tài khoản đã cấp ({members.length})</h3><div className="staff-members">{members.map(m=><div className="staff-member" key={m.uid}><div><strong>{m.name}</strong><small>{m.username||m.email} · {m.role==='admin'?'Admin':'Nhân viên'}</small><small>{m.disabled?'Đã khóa':'Đang hoạt động'}</small></div>{m.role!=='admin'&&<button className={'btn '+(m.disabled?'btn-white':'btn-danger')} disabled={busy} onClick={()=>void toggle(m)}>{m.disabled?<><UserCheck size={16}/> Mở</>:<><UserX size={16}/> Khóa</>}</button>}</div>)}</div></section></div></>;
}
const auditLabels:Record<string,string>={V5_ORDER_CREATE:'Tạo đơn thuê',V5_HANDOVER:'Bàn giao sản phẩm',V5_HANDOVER_EXTRA:'Bàn giao thêm sản phẩm',V5_RECEIVE:'Nhận trả sản phẩm',V5_APPROVE_RETURN:'Duyệt trả hàng',V5_REVIEW_PHOTOS:'Hậu kiểm ảnh',V5_VOID:'Hủy hiệu lực đơn',V5_CANCEL:'Hủy đơn',V5_PAY:'Thu tiền',V5_EXTEND:'Gia hạn thuê',V5_ADD_ITEMS:'Thêm sản phẩm vào đơn',V5_RESOLVE_ISSUE:'Chốt chi phí xử lý sản phẩm',V5_RETURN_COLLATERAL:'Hoàn tiền cọc/CCCD',V5_REFUND_RETURN:'Hoàn tiền khi trả',V5_REFUND_RESERVATION:'Hoàn tiền đặt lịch',V5_APPLY_SURCHARGE:'Ghi nhận phụ phí',V5_AUTO_RESOLVE_CAMERA_LATE:'Quyết toán phí trễ máy ảnh',V5_FINALIZE_LEGACY_RETURN:'Hoàn tất đơn trả cũ',V5_ARCHIVE_COMPLETED:'Lưu trữ đơn hoàn tất',SHIFT_SYNC_AUTO:'Đồng bộ ca đủ 2 người',SHIFT_ASSIGN:'Phân ca',SHIFT_SWAP:'Đổi ca',SHIFT_EXTEND:'Gia hạn ca',SHIFT_WEEK_REGISTER:'Đăng ký nguyện vọng',SHIFT_OPEN_REGISTRATION:'Mở đăng ký ca',SHIFT_CLOSE_REGISTRATION:'Đóng đăng ký ca',SHIFT_AUTO_REGISTRATION:'Khôi phục giờ tự động',SHIFT_OPEN_EARLY:'Mở đăng ký ca',SHIFT_OVERTIME_NOTICE:'Cảnh báo kéo dài ca'};
export function AuditPanel({api}:{api:ApiCall}){
  const [logs,setLogs]=useState<AuditRecord[]>([]);
  const [cursor,setCursor]=useState<string|null>(null);
  const [loadingMore,setLoadingMore]=useState(false);
  const [error,setError]=useState('');
  const [search,setSearch]=useState('');
  const [sort,setSort]=useState('time');
  const load=async(next?:string)=>{try{const page=await api<{logs:AuditRecord[];cursor:string|null}>('audit'+(next?'?cursor='+encodeURIComponent(next):''));setLogs(prev=>next?[...prev,...page.logs]:page.logs);setCursor(page.cursor);setError('');}catch(e){setError(e instanceof Error?e.message:'Không thể tải log.');}};
  useEffect(()=>{void load();},[]);
  const filtered=logs.filter(l=>[l.actorName,l.action,auditLabels[l.action],l.detail,l.entityId,l.customerName,l.customerPhone].join(' ').toLocaleLowerCase('vi-VN').includes(search.toLocaleLowerCase('vi-VN'))).sort((a,b)=>sort==='name'?a.actorName.localeCompare(b.actorName,'vi')||b.createdAt.localeCompare(a.createdAt):sort==='name-desc'?b.actorName.localeCompare(a.actorName,'vi')||b.createdAt.localeCompare(a.createdAt):b.createdAt.localeCompare(a.createdAt));
  return <><div className="page-intro"><div><div className="eyebrow">ACTIVITY AUDIT</div><h1>Nhật ký thao tác</h1></div><button className="btn btn-white" onClick={()=>void load()}><RefreshCw size={16}/> Làm mới</button></div><div className="panel extras-panel"><div className="audit-tools"><input className="input" placeholder="Tìm nhân viên, thao tác, mã đơn…" value={search} onChange={e=>setSearch(e.target.value)}/><select className="input" aria-label="Sắp xếp nhật ký đã tải" value={sort} onChange={e=>setSort(e.target.value)}><option value="time">Mới nhất</option><option value="name">Nhân viên A–Z</option><option value="name-desc">Nhân viên Z–A</option></select><span><ShieldCheck size={16}/> Chỉ Admin xem được · sắp xếp các dòng đã tải</span></div>{error&&<p className="field-error">{error}</p>}<div className="table-wrap"><table><thead><tr><th>THỜI GIAN</th><th>NGƯỜI THAO TÁC</th><th>HÀNH ĐỘNG</th><th>ĐỐI TƯỢNG</th><th>CHI TIẾT</th></tr></thead><tbody>{filtered.map(l=><tr key={l.id}><td>{formatVNDateTime(l.createdAt)}</td><td><strong>{l.actorName}</strong><div className="table-sub">{l.actorRole==='admin'?'Admin':'Nhân viên'}</div></td><td>{auditLabels[l.action]||l.action}</td><td>{l.customerName||l.entityType}<div className="table-sub">{l.customerPhone||l.entityId.slice(0,12)+'…'}</div></td><td>{l.detail}</td></tr>)}{!filtered.length&&<tr><td colSpan={5}>Chưa có nhật ký phù hợp trong trang đã tải.</td></tr>}</tbody></table></div>{cursor&&<button className="btn btn-white" disabled={loadingMore} onClick={()=>{setLoadingMore(true);void load(cursor).finally(()=>setLoadingMore(false));}}>{loadingMore?'Đang tải…':'Tải thêm 100 nhật ký'}</button>}</div></>;
}
export function AmountDue({rent,compensation,paid}:{rent:number;compensation?:number;paid:number}){
  return <>{money(Math.max(0,rent+(compensation||0)-paid))}</>;
}
