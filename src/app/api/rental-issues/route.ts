import {NextRequest,NextResponse} from 'next/server';
import {db} from '@/lib/firebase-admin';
import {staffUser,handleError,ApiError} from '@/lib/http';
export const runtime='nodejs';
export async function GET(req:NextRequest){
 try{
  await staffUser(req);
  const cursor=req.nextUrl.searchParams.get('cursor')||'';
  const state=req.nextUrl.searchParams.get('state')==='RESOLVED'?'RESOLVED':'PENDING';
  if(cursor&&!/^[a-zA-Z0-9_-]{20,150}$/.test(cursor))throw new ApiError(400,'Mã trang không hợp lệ.');
  let query=db().collection('rentalIssues').where('state','==',state).orderBy('state').limit(51);
  if(cursor){const last=await db().collection('rentalIssues').doc(cursor).get();if(!last.exists||last.data()?.state!==state)throw new ApiError(409,'Danh sách đã thay đổi, tải lại.');query=query.startAfter(last);}
  const snap=await query.get();const docs=snap.docs.slice(0,50);
  return NextResponse.json({issues:docs.map(d=>({id:d.id,...d.data()})),cursor:snap.size>50?docs.at(-1)?.id:null},{headers:{'Cache-Control':'private,no-store'}});
 }catch(e){return handleError(e);}
}
