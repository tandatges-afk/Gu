import {productSearchText} from './product-search.ts';
/** Accent-insensitive substring search without PostgreSQL extensions.
 * Only validated field names are included in SQL; all user inputs are bound.
 * Stable ID keyset pagination avoids silently skipping identical names.
 */
export const VN_SEARCH_FROM='àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ';
export const VN_SEARCH_TO='aaaaaaaaaaaaaaaaaeeeeeeeeeeeiiiiiooooooooooooooooouuuuuuuuuuuyyyyyd';
export type SubstringKind='items'|'customers'|'orders';
export function buildSubstringCatalogQuery(input:{kind:SubstringKind;term:string;take:number;afterId?:string;mode?:string;status?:string;category?:string;rentalGroup?:string;activeOrdersOnly?:boolean;orderView?:string;orderStatus?:string}){
 const {kind,term,take,afterId,mode='',status='ALL',category='ALL',rentalGroup='ALL'}=input;
 if(!Number.isInteger(take)||take<1||take>50)throw Error('Page size invalid');
 if(afterId&&!/^[\w-]{1,128}$/.test(afterId))throw Error('Cursor invalid');
 const normalized=productSearchText(term);
 const digits=term.replace(/\D/g,'');
 const code=term.toLowerCase().replace(/[^a-z0-9-]/g,'');
 const params:unknown[]=[kind,VN_SEARCH_FROM,VN_SEARCH_TO];
 const bind=(v:unknown)=>{params.push(v);return '$'+params.length;};
 // Normalize Vietnamese chars before comparing. Numeric code searches are
 // combined with name search unless the caller explicitly requests code-only.
 const fields=kind==='orders'?"data->>'customerName',data->>'code'":kind==='items'?"data->>'name',data->>'size',data->>'color',data->>'category'":"data->>'name'";
 const folded=`translate(lower(concat_ws(' ',${fields})), $2, $3)`;
 let filter='collection=$1';
 if(kind==='orders'){
  filter+=" AND coalesce(data->>'adminArchivedAt','')=''";
  if(!term)filter+=' AND $2::text IS NOT NULL AND $3::text IS NOT NULL';
 }
 const needles:string[]=[];
 if(mode!=='code'&&normalized)needles.push(`${folded} LIKE ${bind('%'+normalized+'%')}`);
 if(kind==='items'&&code)needles.push(`lower(coalesce(data->>'hangerCode','')) LIKE ${bind('%'+code+'%')}`);
 if(kind==='customers'&&digits)needles.push(`regexp_replace(coalesce(data->>'phone',''),'[^0-9]','','g') LIKE ${bind('%'+digits+'%')}`);
 if(kind==='orders'){
  if(code)needles.push(`lower(coalesce(data->>'code','')) LIKE ${bind('%'+code+'%')}`);
  if(digits)needles.push(`regexp_replace(coalesce(data->>'customerPhone',''),'[^0-9]','','g') LIKE ${bind('%'+digits+'%')}`);
  if(input.activeOrdersOnly)filter+=" AND data->>'status' IN ('RESERVED','PICKED_UP')";
  const view=input.orderView||'ALL';
  if(input.orderStatus&&input.orderStatus!=='ALL'){if(!['RESERVED','PICKED_UP','RETURNED','CANCELLED','VOIDED'].includes(input.orderStatus))throw Error('Invalid order status');filter+=` AND data->>'status'=${bind(input.orderStatus)}`;}
  if(view!=='ALL')filter+=' AND ('+orderViewPredicate(view)+')';
  if(rentalGroup!=='ALL')filter+=` AND data->>'rentalGroup'=${bind(rentalGroup)}`;
 }
 if(!needles.length){if(term||kind!=='orders')filter+=' AND FALSE';}else filter+=' AND ('+needles.join(' OR ')+')';
 if(kind==='items'){
  filter+=" AND NOT (data ? 'archivedAt' AND coalesce(data->>'archivedAt','') NOT IN ('','null'))";
  if(status!=='ALL')filter+=` AND data->>'status'=${bind(status)}`;
  if(category!=='ALL')filter+=` AND data->>'category'=${bind(category)}`;
  if(rentalGroup!=='ALL'){
   const cam="(coalesce(data->>'category','') ~* '(máy[[:space:]]*ảnh|may[[:space:]]*anh|camera)' AND coalesce(data->>'category','') !~* '(phụ[[:space:]]*kiện|phu[[:space:]]*kien|accessor)')";
   filter+=' AND '+(rentalGroup==='CAMERA'?cam:'NOT '+cam);
  }
 }
 if(afterId)filter+=` AND id > ${bind(afterId)}`;
 const sql=`SELECT id,data FROM gu_documents WHERE ${filter} ORDER BY id ASC LIMIT ${bind(take+1)}`;
 return {sql,params};
}

export const ORDER_VIEWS=['ALL','HELD','WALK_IN','RENTED','ISSUES','CLOSE','RETURNED'] as const;
export type OrderView=typeof ORDER_VIEWS[number];
export function orderViewPredicate(view:string):string{
 const pendingIssue="EXISTS (SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(data->'rentalIssues')='array' THEN data->'rentalIssues' ELSE '[]'::jsonb END) AS issue WHERE issue->>'state'='PENDING')";
 switch(view){
 case 'HELD':return "data->>'status'='RESERVED' AND coalesce(data->>'bookingKind','')<>'WALK_IN'";
 case 'WALK_IN':return "data->>'status'='RESERVED' AND data->>'bookingKind'='WALK_IN'";
 case 'RENTED':return "data->>'status'='PICKED_UP'";
 case 'ISSUES':return "data->>'status' IN ('PICKED_UP','RETURNED') AND ("+pendingIssue+" OR data->>'returnStage'='AWAITING_ADMIN')";
 case 'CLOSE':return "data->>'status'='RETURNED' AND NOT ("+pendingIssue+") AND (data->>'photoReviewStatus'='PENDING' OR (coalesce(data->>'hadHandoverDeposit','false')='true' AND coalesce(data->>'collateralReturnedAt','')='') OR coalesce(data->>'refundPending','0') ~ '^[1-9][0-9]*$' OR coalesce(data->>'cameraLateFeePending','false')='true' OR (CASE WHEN jsonb_typeof(data->'total')='number' THEN (data->>'total')::numeric ELSE 0 END)+(CASE WHEN jsonb_typeof(data->'compensationTotal')='number' THEN (data->>'compensationTotal')::numeric ELSE 0 END)+(CASE WHEN jsonb_typeof(data->'otherFeeTotal')='number' THEN (data->>'otherFeeTotal')::numeric ELSE 0 END)+(CASE WHEN jsonb_typeof(data->'lateFeeTotal')='number' THEN (data->>'lateFeeTotal')::numeric ELSE 0 END)>(CASE WHEN jsonb_typeof(data->'paid')='number' THEN (data->>'paid')::numeric ELSE 0 END))";
 case 'RETURNED':return "data->>'status'='RETURNED'";
 case 'ALL':return 'TRUE';
 default:throw Error('Invalid order view');
 }
}
