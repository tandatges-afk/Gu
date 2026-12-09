'use client';
import {useRef,useState,type PointerEvent} from 'react';
import {validateImageSource} from '@/lib/mobile-images';
import styles from './GuVisualFinder.module.css';
type Point={x:number;y:number};
const clamp=(n:number)=>Math.max(0,Math.min(1,n));
export function GuVisualCrop({file,preview,onCrop,onClose}:{file:File;preview:string;onCrop:(file:File)=>void;onClose:()=>void}){
 const image=useRef<HTMLImageElement>(null);const anchor=useRef<Point|null>(null);
 const [rect,setRect]=useState({x:0.12,y:0.12,w:0.76,h:0.76});const [busy,setBusy]=useState(false);const [error,setError]=useState('');
 const point=(e:PointerEvent<HTMLDivElement>):Point=>{const r=image.current!.getBoundingClientRect();return{x:clamp((e.clientX-r.left)/r.width),y:clamp((e.clientY-r.top)/r.height)};};
 const update=(a:Point,b:Point)=>setRect({x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),w:Math.abs(a.x-b.x),h:Math.abs(a.y-b.y)});
 const apply=async()=>{setError('');setBusy(true);try{
  const reason=validateImageSource(file.type,file.size);if(reason)throw Error(reason);
  const im=image.current;if(!im?.naturalWidth||!im.naturalHeight)throw Error('Ảnh chưa sẵn sàng.');
  const w=Math.round(rect.w*im.naturalWidth),h=Math.round(rect.h*im.naturalHeight);if(w<48||h<48)throw Error('Vùng chọn quá nhỏ. Khoanh sát toàn bộ trang phục.');
  const c=document.createElement('canvas');const scale=Math.min(1,1600/Math.max(w,h));c.width=Math.round(w*scale);c.height=Math.round(h*scale);const ctx=c.getContext('2d');if(!ctx)throw Error('Không thể cắt ảnh.');
  ctx.drawImage(im,Math.round(rect.x*im.naturalWidth),Math.round(rect.y*im.naturalHeight),w,h,0,0,c.width,c.height);
  const blob=await new Promise<Blob|null>(resolve=>c.toBlob(resolve,'image/jpeg',0.86));if(!blob)throw Error('Không thể xuất vùng ảnh.');
  onCrop(new File([blob],file.name.replace(/\.[^.]+$/,'')+'-crop.jpg',{type:'image/jpeg'}));
 }catch(e){setError(e instanceof Error?e.message:'Không thể cắt ảnh.');}finally{setBusy(false);}};
 return <section className={styles.cropPanel}><strong>Khoanh vùng trang phục</strong><p>Kéo một khung quanh món đồ. Bỏ nền, tóc và viền màn hình nếu có.</p><div className={styles.cropStage} onPointerDown={e=>{if(busy||!image.current?.naturalWidth||e.button!==0)return;anchor.current=point(e);e.currentTarget.setPointerCapture(e.pointerId);update(anchor.current,anchor.current);}} onPointerMove={e=>{if(anchor.current)update(anchor.current,point(e));}} onPointerUp={e=>{if(anchor.current){update(anchor.current,point(e));anchor.current=null;}}} onPointerCancel={()=>{anchor.current=null;}}><img ref={image} src={preview} alt="Ảnh để khoanh vùng" draggable={false}/><div className={styles.cropBox} style={{left:rect.x*100+'%',top:rect.y*100+'%',width:rect.w*100+'%',height:rect.h*100+'%'}}/></div><div className={styles.actions}><button className="btn btn-white" type="button" onClick={onClose} disabled={busy}>Hủy</button><button className="btn btn-dark" type="button" onClick={()=>void apply()} disabled={busy||rect.w<.04||rect.h<.04}>Dùng vùng đã chọn</button></div>{error&&<p role="alert">{error}</p>}</section>;
}
