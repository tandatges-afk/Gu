'use client';
import {useEffect,useRef,useState} from 'react';
import {ChevronLeft,ChevronRight,X} from 'lucide-react';
import styles from './GuInventoryTable.module.css';
export function previewableProductPhotos(paths?:string[]){
 return (paths||[]).filter(url=>url.startsWith('/api/local-media/products/')||url.startsWith('https://res.cloudinary.com/'));
}
export function GuProductPhotoPreview({name,paths,onClose}:{name:string;paths:string[];onClose:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null);
 const [index,setIndex]=useState(0);
 const [failed,setFailed]=useState(false);
 const move=(direction:number)=>{setFailed(false);setIndex(i=>(i+direction+paths.length)%paths.length);};
 useEffect(()=>{
  const node=dialog.current;
  const focused=document.activeElement instanceof HTMLElement?document.activeElement:null;
  if(node&&!node.open)node.showModal();
  return()=>{if(node?.open)node.close();focused?.focus({preventScroll:true});};
 },[]);
 return <dialog ref={dialog} className={styles.photoDialog} aria-label={'Ảnh sản phẩm '+name} onCancel={e=>{e.preventDefault();onClose();}} onClick={e=>{if(e.target===e.currentTarget)onClose();}} onKeyDown={e=>{if(paths.length>1&&(e.key==='ArrowLeft'||e.key==='ArrowRight')){e.preventDefault();move(e.key==='ArrowLeft'?-1:1);}}}>
  <div className={styles.photoContent}>
   <header className={styles.photoHeader}><div><strong>{name}</strong><small>{index+1} / {paths.length} ảnh</small></div><button type="button" autoFocus className={styles.photoControl} aria-label="Đóng ảnh" onClick={onClose}><X size={22}/></button></header>
   <div className={styles.photoStage}>{failed?<p role="status">Không thể tải ảnh này.</p>:<img key={paths[index]} src={paths[index]} alt={`${name} — ảnh ${index+1}`} referrerPolicy="no-referrer" onError={()=>setFailed(true)}/>}</div>
   {paths.length>1&&<footer className={styles.photoNav}><button type="button" className={styles.photoControl} aria-label="Ảnh trước" onClick={()=>move(-1)}><ChevronLeft size={22}/></button><span>{index+1} / {paths.length}</span><button type="button" className={styles.photoControl} aria-label="Ảnh tiếp theo" onClick={()=>move(1)}><ChevronRight size={22}/></button></footer>}
  </div>
 </dialog>;
}
