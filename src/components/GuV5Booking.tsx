'use client';
import {useEffect,useMemo,useRef,useState,type FormEvent} from 'react';
import {ProductImage,type ApiCall} from './GuExtras';
import {GuSecureUpload} from './GuSecureUpload';
import {billableBlocks,localDateTimeToISO} from '@/lib/hourly-pricing';
import {clothingPriceSnapshot} from '@/lib/rental-pricing-v3';
import {rentalCharge,chosenCameraPackageSnapshot,cameraBasePrice,isCameraCategory,isCameraModel,CAMERA_TIERS,type CameraPackageHours} from '@/lib/camera-rental';
import type {InventoryItem,Customer,RentalOrder} from '@/lib/types';
import {money} from '@/lib/rental';
import {matchesProductSearch} from '@/lib/product-search';
import {vietnamToday} from '@/lib/rental';
import {GuVNDateTimeInput} from './GuVNDateTimeInput';
import {productGroup,type RentalGroup} from '@/lib/order-group';
import ui from './GuV5Booking.module.css';
const localInput=(d:Date)=>new Date(d.getTime()+7*3600000).toISOString().slice(0,16);
function initialTimes(day?:string,endDay?:string,startHour?:string,endHour?:string){
 const now=localInput(new Date(Date.now()+5*60000));
 const pickup=day&&/^\d{4}-\d{2}-\d{2}$/.test(day)?day+'T'+(startHour||now.slice(11)):now;
 const next=endDay&&/^\d{4}-\d{2}-\d{2}$/.test(endDay)?new Date(endDay+'T00:00:00Z'):new Date(pickup+':00Z');
 next.setUTCDate(next.getUTCDate()+1);
 return {pickup,returnAt:next.toISOString().slice(0,10)+'T'+(endHour||pickup.slice(11))};
}
const digits=(s:string)=>s.replace(/\D/g,'').replace(/^84(?=\d{9}$)/,'0');
function addPackageHours(pickup:string,hours:number):string{
 const date=new Date(pickup+':00Z');
 if(!Number.isFinite(date.getTime()))return pickup;
 return new Date(date.getTime()+hours*3600000).toISOString().slice(0,16);
}
export type BookingDraft={customerId:string;selected:string[];pickupAt:string;name:string;phone:string;note:string;quickCustomer:boolean;cameraPackageHours:CameraPackageHours|'';rentalDaysSelected:number;returnOverride:string;customerDisplayName?:string;customerDisplayPhone?:string;returnDisplay?:string;itemDisplayNames?:string[]};
export function GuV5Booking({items,customers,api,initial,onClose,onSuccess,onCustomerCreated,onCreated,mode='RESERVE',rentalGroup,draft,onSaveDraft,availableCategories=[]}:{items:InventoryItem[];customers:Customer[];api:ApiCall;initial:{customerId:string;itemIds:string[];note:string;pickupDate?:string;returnDate?:string;pickupHour?:string;returnHour?:string};onClose:()=>void;onSuccess:(message:string)=>Promise<void>;onCustomerCreated:()=>Promise<void>;onCreated?:(id:string)=>void;mode?:'RESERVE'|'PICKUP';rentalGroup:RentalGroup;draft?:BookingDraft;onSaveDraft?:(value:BookingDraft)=>void;availableCategories?:string[]}){
 const [customerId,setCustomerId]=useState(draft?.customerId??initial.customerId);
 const [selected,setSelected]=useState<string[]>((draft?.selected??initial.itemIds).filter(id=>{const item=items.find(i=>i.id===id);return !item||productGroup(item.category)===rentalGroup;}));
 const [pickupAt,setPickupAt]=useState(()=>draft?.pickupAt??initialTimes(initial.pickupDate,initial.returnDate,initial.pickupHour,initial.returnHour).pickup);
 const [query,setQuery]=useState('');const [category,setCategory]=useState('ALL');const [searched,setSearched]=useState<InventoryItem[]>([]);const [selectedRecords,setSelectedRecords]=useState<InventoryItem[]>([]);const [people,setPeople]=useState<Customer[]>([]);const [name,setName]=useState(draft?.name??'');const [phone,setPhone]=useState(draft?.phone??'');const [note,setNote]=useState(draft?.note??initial.note);
 const [error,setError]=useState('');const [busy,setBusy]=useState(false);
 const [quickCustomer,setQuickCustomer]=useState(draft?.quickCustomer??false);
 const [showPhoneSuggestions,setShowPhoneSuggestions]=useState(false);
 const [paymentDraftId]=useState(()=>crypto.randomUUID());
 const [createRequestId]=useState(()=>crypto.randomUUID());
 const [reservationProofId,setReservationProofId]=useState('');
 const [cameraPackageHours,setCameraPackageHours]=useState<CameraPackageHours|''>(draft?.cameraPackageHours??'');
 const [rentalDaysSelected,setRentalDaysSelected]=useState(draft?.rentalDaysSelected??1);
 const [returnOverride,setReturnOverride]=useState(draft?.returnOverride??'');
 const available=[...new Map([...items,...searched,...selectedRecords].map(i=>[i.id,i])).values()];
 useEffect(()=>{const missing=selected.filter(id=>![...items,...searched,...selectedRecords].some(i=>i.id===id));
  if(!missing.length)return;let cancelled=false;
  void api<{results:InventoryItem[]}>('catalog?kind=items&ids='+encodeURIComponent(missing.slice(0,30).join(',')))
   .then(r=>{if(!cancelled)setSelectedRecords(old=>[...old,...r.results]);}).catch(e=>{if(!cancelled)setError(e instanceof Error?e.message:'Không đọc được món đã chọn.');});
  return()=>{cancelled=true;};
 },[selected,items,searched,selectedRecords,api]);
 const cameraItems=selected.map(id=>available.find(i=>i.id===id)).filter((i):i is InventoryItem=>Boolean(i&&isCameraCategory(i.category)));
 // Load a group-scoped first page, not the arbitrary first N items of the whole shop.
 useEffect(()=>{let cancelled=false;void api<{results:InventoryItem[]}>('catalog?kind=items&rentalGroup='+rentalGroup+'&size=50')
  .then(r=>{if(!cancelled)setSearched(old=>[...new Map([...old,...r.results].map(i=>[i.id,i])).values()]);}).catch(()=>{});
 return()=>{cancelled=true;};},[api,rentalGroup]);
 // Derive the deadline synchronously from the current pickup and rental package.
 // This prevents a stale returnAt from being displayed/submitted on mobile after date changes.
 const rentalHours=rentalGroup==='CAMERA'?Number(cameraPackageHours||0):rentalDaysSelected*24;
 const returnAt=useMemo(()=>rentalHours?addPackageHours(pickupAt,rentalHours):'', [pickupAt,rentalHours]);
 const scheduledReturnAt=returnOverride||returnAt;
 const returnIssue=useMemo(()=>{
  if(!returnOverride)return '';
  try{
   const minutes=(Date.parse(localDateTimeToISO(returnOverride))-Date.parse(localDateTimeToISO(pickupAt)))/60000;
   if(!Number.isFinite(minutes)||minutes<=0)return 'Giờ trả phải sau giờ nhận.';
   if(rentalGroup==='CAMERA'&&minutes>Number(cameraPackageHours)*60)return 'Giờ trả vượt gói máy ảnh. Hãy chọn gói thuê dài hơn.';
   if(rentalGroup==='CLOTHING'&&minutes>30*24*60)return 'Trang phục chỉ được đặt tối đa 30 ngày.';
   return '';
  }catch{return 'Ngày giờ trả chưa hợp lệ.';}
 },[pickupAt,returnOverride,rentalGroup,cameraPackageHours]);
 const changeReturn=(next:string)=>{
  setReturnOverride(next);
  if(rentalGroup==='CLOTHING'){
   try{const blocks=billableBlocks(localDateTimeToISO(pickupAt),localDateTimeToISO(next));
    setRentalDaysSelected(blocks);
   }catch{/* Keep invalid draft visible for correction; submit is blocked. */}
  }
 };
 const visible=available.filter(i=>!i.archivedAt&&productGroup(i.category)===rentalGroup&&(category==='ALL'||i.category===category)&&(!query||matchesProductSearch([i.name,i.hangerCode||'',i.category].join(' '),query)));
 useEffect(()=>{
 let cancelled=false;const timer=setTimeout(()=>{void api<{results:InventoryItem[]}>('catalog?kind=items&q='+encodeURIComponent(query.trim())+'&size=50&rentalGroup='+rentalGroup+'&category='+encodeURIComponent(category)).then(res=>{if(!cancelled)setSearched(res.results);}).catch(()=>{if(!cancelled)setSearched([]);});},350);
 return()=>{cancelled=true;clearTimeout(timer);};},[query,api,rentalGroup,category]);
 useEffect(()=>{if(phone.trim().length<3){setPeople([]);return;}let cancelled=false;const timer=setTimeout(()=>{void api<{customers:Customer[]}>('customers?phone='+encodeURIComponent(digits(phone))).then(r=>{if(!cancelled)setPeople(r.customers);}).catch(()=>{if(!cancelled)setPeople([]);});},400);return()=>{cancelled=true;clearTimeout(timer);};},[phone,api,quickCustomer]);
 const blocks=useMemo(()=>{try{return billableBlocks(localDateTimeToISO(pickupAt),localDateTimeToISO(scheduledReturnAt));}catch{return 0;}},[pickupAt,scheduledReturnAt]);
 const [checkingItem,setCheckingItem]=useState('');
 const availabilityScope=useRef('');
 availabilityScope.current=pickupAt+'|'+scheduledReturnAt;
 const chooseItem=async(item:InventoryItem)=>{
  if(selected.includes(item.id)){setSelected(v=>v.filter(x=>x!==item.id));return;}
  if(checkingItem||busy)return;
  if(selected.length>=12){setError('Tối đa 12 sản phẩm mỗi đơn.');return;}
  const checkReturn=scheduledReturnAt||(rentalGroup==='CAMERA'?addPackageHours(pickupAt,3):'');
  if(!checkReturn){setError('Chọn thời gian thuê hợp lệ trước.');return;}
  const scope=availabilityScope.current;setCheckingItem(item.id);setError('');
  try{await api('availability',{method:'POST',body:JSON.stringify({mode:'HOURLY',itemIds:[item.id],pickupAt,returnAt:checkReturn})});if(scope!==availabilityScope.current){setError('Thời gian thuê vừa thay đổi, chọn lại sản phẩm.');return;}setSelected(v=>v.includes(item.id)?v:[...v,item.id]);}
  catch(e){setError(e instanceof Error?e.message:'Không kiểm tra được lịch sản phẩm.');}
  finally{setCheckingItem('');}
 };
 const pricedLine=(item:InventoryItem)=>{
  const from=localDateTimeToISO(pickupAt),to=localDateTimeToISO(scheduledReturnAt);
  if(!isCameraCategory(item.category))return rentalCharge({...item,...clothingPriceSnapshot(item)},from,to);
  if(!isCameraModel(item.cameraModel))throw Error('Máy ảnh chưa có mẫu máy hợp lệ.');
  const snapshot=chosenCameraPackageSnapshot(item.cameraModel,from,to,cameraPackageHours);
  return rentalCharge({...item,...snapshot},from,to);
 };
 const quoteError=selected.some(id=>{const item=available.find(x=>x.id===id);if(!item||!blocks)return false;try{pricedLine(item);return false;}catch{return true;}});
 const total=selected.reduce((sum,id)=>{const item=available.find(x=>x.id===id);try{return sum+(item&&blocks?pricedLine(item):0);}catch{return sum;}},0);
 const needsPrepay=pickupAt.slice(0,10)>vietnamToday()||mode==='RESERVE';
 const incomplete=returnIssue||((!customerId&&!quickCustomer)?'Chưa chọn khách hàng.':quickCustomer&&(!name.trim()||digits(phone).length!==10)?'Cần nhập tên và số điện thoại đủ 10 số cho khách mới.':!selected.length?'Chưa chọn sản phẩm.':selected.some(id=>!available.some(item=>item.id===id))?'Đang tải thông tin sản phẩm đã chọn.':selected.some(id=>available.some(item=>item.id===id&&productGroup(item.category)!==rentalGroup))?'Đơn đang chứa sản phẩm khác loại. Hãy tạo đơn riêng.':!blocks?'Ngày giờ thuê chưa hợp lệ.':cameraItems.length&&!cameraPackageHours?'Chưa chọn gói thuê máy ảnh 3h/6h/24h/48h.':quoteError?'Không thể tính giá của ít nhất một sản phẩm.':needsPrepay&&!reservationProofId?'Chưa tải ảnh chứng từ thanh toán thành công.':'');
 const submit=async(e:FormEvent)=>{e.preventDefault();if(busy||checkingItem)return;setError('');
  const fields=Array.from((e.currentTarget as HTMLFormElement).querySelectorAll('.gu-vn-datetime'));
  if(fields.some((group,index)=>{const parts=group.querySelector<HTMLElement>('.gu-vn-date-parts');const clock=group.querySelector<HTMLElement>('.gu-vn-clock');const expected=index===0?pickupAt:scheduledReturnAt;
   return !parts||parts.dataset.vnValid!=='true'||parts.dataset.vnIso!==expected.slice(0,10)||!clock||clock.dataset.vnValid!=='true'||clock.dataset.vnTime!==expected.slice(11,16);
  })){setError('Ngày giờ chưa hợp lệ. Kiểm tra ngày trong tháng, năm nhuận và giờ 24h.');return;}
  if(incomplete){setError(incomplete);return;}setBusy(true);try{let cid=customerId;
   if(quickCustomer)cid='QUICK_CUSTOMER';
   if(!cid||!selected.length||!blocks)throw Error('Chọn khách, sản phẩm và ngày giờ hợp lệ.');
   await api('availability',{method:'POST',body:JSON.stringify({mode:'HOURLY',itemIds:selected,pickupAt,returnAt:scheduledReturnAt})});
   if(needsPrepay&&!reservationProofId)throw Error('Cần chụp ảnh xác nhận tiền cọc/tiền thuê trước khi giữ lịch.');
   const r=await api<RentalOrder>('v5/orders',{method:'POST',body:JSON.stringify({customerId:cid,itemIds:selected,pickupAt,returnAt:scheduledReturnAt,note,createRequestId,bookingKind:needsPrepay?'RESERVE':'WALK_IN',reservationPaymentProofId:reservationProofId,paymentDraftId,rentalGroup,cameraPackageHours:cameraItems.length?cameraPackageHours:undefined,...(quickCustomer?{quickCustomer:{name:name.trim(),phone:digits(phone)}}:{})})});
   // A WALK_IN is only completed when HANDOVER succeeds. Until then the
   // order is a protected pending handover, not a future reservation.
   // Order is already committed on the server. A later refresh error must not
   // strand the walk-in without its handover screen or pretend POST failed.
   try{await onSuccess(needsPrepay?`Đã giữ lịch ${r.code}.`:`Đã lập phiếu ${r.code}. CẦN CHỤP BÀN GIAO để hoàn tất giao hàng.`);}
   catch(refreshError){console.error('Đơn đã lưu nhưng không thể làm mới danh sách',refreshError);}
   onCreated?.(r.id);
 }catch(e){setError(e instanceof Error?e.message:'Tạo đơn thất bại.');}finally{setBusy(false);}};
 return <form className={`modal-body ${ui.bookingForm}`} noValidate onSubmit={e=>void submit(e)}>
  <div className={ui.flowGuide} role="note" aria-label="Các bước tạo đơn">
   <strong>{needsPrepay?'Đặt trước · Giữ lịch':'Giao ngay · Chờ bàn giao'}</strong>
   <span>{needsPrepay?'1. Khách & sản phẩm  →  2. Thời gian & thanh toán  →  3. Xác nhận giữ lịch  →  4. Bàn giao khi khách đến':'1. Khách & sản phẩm  →  2. Thời gian & cọc  →  3. Chụp ảnh & xác nhận giao'}</span>
  </div>
  {error&&<div className="inline-alert danger-alert">{error}</div>}
  <section className={ui.section} aria-labelledby="gu-booking-customer-title">
   <div className={ui.sectionHeading}>
    <h3 id="gu-booking-customer-title">Khách hàng</h3>
    <button type="button" className={ui.quickAction} onClick={()=>{setQuickCustomer(v=>!v);setShowPhoneSuggestions(false);}}>
     {quickCustomer?'← Chọn khách có sẵn':'+ Thêm khách mới'}
    </button>
   </div>
   {!quickCustomer?<div className={ui.customerGrid}>
    <label className={ui.field}><span>Chọn khách hàng</span>
     <select className="input" value={customerId} onChange={e=>{setCustomerId(e.target.value);setQuickCustomer(false);}}>
      <option value="">Chọn khách đã có</option>
      {draft?.customerId===customerId&&customerId&&draft?.customerDisplayName&&!customers.some(c=>c.id===customerId)&&!people.some(c=>c.id===customerId)&&<option value={customerId}>{draft?.customerDisplayName} · {draft?.customerDisplayPhone}</option>}
      {[...customers,...people.filter(p=>!customers.some(x=>x.id===p.id))].map(c=><option key={c.id} value={c.id}>{c.name} · {c.phone}</option>)}
     </select>
    </label>
    <div className={`gu-customer-search-anchor ${ui.phoneAnchor}`}>
     <label className={ui.field}><span>Tìm theo số điện thoại</span>
      <input type="tel" autoComplete="off" className="input" value={phone} onFocus={()=>setShowPhoneSuggestions(true)} onBlur={()=>setTimeout(()=>setShowPhoneSuggestions(false),120)} onChange={e=>{setPhone(e.target.value);setCustomerId('');setShowPhoneSuggestions(true);}} placeholder="Nhập số điện thoại"/>
     </label>
     {showPhoneSuggestions&&phone.trim().length>=3&&people.length>0&&<div className="gu-v11-customer-results" role="listbox" aria-label="Gợi ý khách theo số điện thoại">{people.map(c=><button key={c.id} role="option" aria-selected={c.id===customerId} className={'gu-v11-customer-result '+(c.id===customerId?'chosen':'')} type="button" onMouseDown={e=>e.preventDefault()} onClick={()=>{setCustomerId(c.id);setPhone(c.phone);setQuickCustomer(false);setShowPhoneSuggestions(false);}}><strong>{c.name}</strong><span>{c.phone}</span></button>)}</div>}
    </div>
   </div>:<div className={ui.customerGrid}>
    <label className={ui.field}><span>Tên khách hàng</span><input required className="input" autoComplete="name" value={name} onChange={e=>setName(e.target.value)} placeholder="Họ và tên"/></label>
    <label className={ui.field}><span>Số điện thoại</span><input required type="tel" autoComplete="tel" className="input" value={phone} onChange={e=>setPhone(e.target.value)} placeholder="Số điện thoại"/></label>
   </div>}
  </section>
  <section className={ui.section} aria-labelledby="gu-booking-time-title">
   <div className={ui.sectionHeading}><h3 id="gu-booking-time-title">Thời gian thuê</h3></div>
   <div className={ui.dateGrid}>
    <div className={ui.field}><span>Nhận đồ</span><GuVNDateTimeInput required value={pickupAt} onChange={next=>{setPickupAt(next);setReturnOverride('');}} ariaLabel="Ngày giờ nhận đồ"/></div>
    <div className={ui.field}><span>Trả dự kiến (tự tính theo gói)</span>{scheduledReturnAt?<GuVNDateTimeInput value={scheduledReturnAt} onChange={changeReturn} ariaLabel="Giờ trả tự tính theo thời lượng thuê"/>:<div className="gu-vn-readonly-placeholder">Chọn gói thuê máy ảnh</div>}
     {returnOverride&&<button type="button" className={ui.resetReturn} onClick={()=>setReturnOverride('')}>Đặt lại theo gói thuê</button>}
     {returnIssue&&<p className="gu-vn-date-error" role="alert">{returnIssue}</p>}</div>
   </div>
   {rentalGroup==='CLOTHING'&&<label className={ui.field}><span>Thời lượng (mỗi ngày là 24 giờ liên tục)</span><select className="input" value={rentalDaysSelected} onChange={e=>{setRentalDaysSelected(Number(e.target.value));setReturnOverride('');}}>{Array.from({length:30},(_,i)=><option value={i+1} key={i+1}>{i+1} ngày ({(i+1)*24} giờ)</option>)}</select></label>}
   <p className={ui.empty}>Hạn trả mặc định tính theo gói thuê. Có thể cuộn để chỉnh giờ trả: trang phục tự tính lại số ngày; máy ảnh không được vượt gói đã chọn. Nhấn “Đặt lại theo gói thuê” để khôi phục. Khách đến muộn vẫn tính giờ thuê từ giờ hẹn; khách đến sớm tính từ giờ bàn giao thực tế. Hạn trả điều chỉnh theo quy tắc này và luôn kiểm tra trùng lịch.</p>
  </section>
  <section className={ui.section} aria-labelledby="gu-booking-product-title">
   <div className={ui.sectionHeading}><h3 id="gu-booking-product-title">Sản phẩm thuê</h3><select className="input" aria-label="Danh mục sản phẩm thuê" value={category} onChange={e=>setCategory(e.target.value)}><option value="ALL">Tất cả danh mục</option>{Array.from(new Set([...availableCategories.filter(c=>productGroup(c)===rentalGroup),...available.filter(i=>productGroup(i.category)===rentalGroup).map(i=>i.category)])).sort((a,b)=>a.localeCompare(b,'vi')).map(c=><option key={c}>{c}</option>)}</select><span className={ui.count}>{selected.length} đã chọn</span></div>
   <label className={ui.searchField}><span className={ui.srOnly}>Tìm sản phẩm theo tên hoặc mã</span><input aria-label={rentalGroup==='CAMERA'?'Tìm máy ảnh':'Tìm trang phục hoặc phụ kiện'} className="input" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Tìm sản phẩm theo tên hoặc mã…"/></label>
   <div className={`gu-v5-product-select ${ui.productList}`}>
    {visible.filter(i=>selected.includes(i.id)).concat(visible.filter(i=>!selected.includes(i.id))).slice(0,80).map(i=><button type="button" key={i.id} aria-pressed={selected.includes(i.id)} className={'gu-v5-product '+ui.productRow+' '+(selected.includes(i.id)?'gu-v5-selected '+ui.chosen:'')} disabled={Boolean(checkingItem)||busy} onClick={()=>void chooseItem(i)}><ProductImage paths={i.imagePaths}/><span><b>{i.name}</b><small>{i.hangerCode||i.sku} · {i.cameraSerial?'Serial '+i.cameraSerial+' · ':''}{i.category}</small></span><strong>{checkingItem===i.id?'Đang kiểm tra…':selected.includes(i.id)?'✓ Đã chọn':'Chọn'}</strong></button>)}
    {visible.length===0&&<p className={ui.empty}>Không tìm thấy sản phẩm phù hợp.</p>}
   </div>
  </section>
  {cameraItems.length>0&&<section className={`gu-camera-package-panel ${ui.packagePanel}`}><label className="form-field"><span>Chọn gói thuê máy ảnh (bắt buộc)</span><select className="input" value={cameraPackageHours} onChange={e=>{const hours=Number(e.target.value) as CameraPackageHours;if(!CAMERA_TIERS.includes(hours))return;setCameraPackageHours(hours);setReturnOverride('');}}><option value="">Chọn gói máy ảnh</option>{CAMERA_TIERS.map(hours=><option value={hours} key={hours}>Gói {hours} giờ</option>)}</select></label>
  {cameraPackageHours!==''&&cameraItems.map(item=>isCameraModel(item.cameraModel)?<p key={item.id} className="gu-camera-package-preview">{item.name} · {item.hangerCode||item.cameraSerial} · Gói {cameraPackageHours}h: {money(cameraBasePrice(item.cameraModel,cameraPackageHours))}. Quá hạn thực tế: +10.000đ mỗi giờ trễ bắt đầu.</p>:<p key={item.id} className="field-error">{item.name} chưa có mẫu máy hợp lệ.</p>)}</section>}
  {quoteError&&<div className="inline-alert danger-alert">Có sản phẩm không đủ thông tin để tính giá. Kiểm tra mẫu máy ảnh hoặc khoảng giờ thuê.</div>}
  <div className={`booking-total ${ui.summary}`}><div><b>{selected.length} sản phẩm · {rentalGroup==='CAMERA'?(cameraPackageHours?`Gói máy ảnh ${cameraPackageHours} giờ`:'Chưa chọn gói máy ảnh'):`${blocks||'—'} chu kỳ 24 giờ`}</b></div><strong>{money(total)}</strong></div>
  {needsPrepay&&<section className={`gu-v52-prepay ${ui.prepay}`}><strong>ĐẶT TRƯỚC · THU TRƯỚC TIỀN THUÊ ĐỂ GIỮ LỊCH</strong><div className="booking-total"><span>Khách cần thanh toán ngay</span><strong>{money(total)}</strong></div>{rentalGroup==='CLOTHING'&&<p>Giá thuê: trang phục từ 50.000đ, phụ kiện từ 5.000đ đến 20.000đ cho 24 giờ đầu mỗi món. Khi khách đến lấy vẫn phải nhận thêm cọc tài sản 300.000đ/trang phục, 200.000đ/phụ kiện hoặc giữ CCCD. Cọc tài sản không phải tiền thuê.</p>}
<GuSecureUpload purpose="reservation" draftId={paymentDraftId} onUploaded={setReservationProofId} label="Chụp chứng từ tiền thuê đã nhận"/></section>}
  <label className={`${ui.field} ${ui.noteField}`}><span>Ghi chú đơn</span><input className="input" value={note} onChange={e=>setNote(e.target.value)}/></label>
  {incomplete&&<p className="gu-booking-blockers" role="status">{incomplete}</p>}
  <div className={`modal-actions ${ui.actions}`}>{onSaveDraft&&<button type="button" className="btn btn-white" disabled={busy||Boolean(checkingItem)||Boolean(reservationProofId)} onClick={()=>{const c=[...customers,...people].find(x=>x.id===customerId);onSaveDraft({customerId,selected,pickupAt,name,phone,note,quickCustomer,cameraPackageHours,rentalDaysSelected,returnOverride,customerDisplayName:quickCustomer?name:c?.name||(draft?.customerId===customerId?draft?.customerDisplayName:''),customerDisplayPhone:quickCustomer?phone:c?.phone||(draft?.customerId===customerId?draft?.customerDisplayPhone:''),returnDisplay:scheduledReturnAt,itemDisplayNames:selected.slice(0,3).map(id=>available.find(i=>i.id===id)?.name||id)});}}>{draft?'Cập nhật nháp':'Lưu nháp'}</button>}<button type="button" className="btn btn-white" onClick={onClose}>Đóng</button><button type="submit" className="btn btn-dark" disabled={busy||Boolean(checkingItem)}>{busy?'Đang tạo…':needsPrepay?'Thu tiền thuê & giữ lịch':'Tiếp tục · Chụp bàn giao'}</button></div>
 </form>;
}
