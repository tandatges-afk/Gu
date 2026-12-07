export type RentalIssue={itemId:string;condition:'ISSUE'|'MISSING';state:'PENDING'|'RESOLVED';note:string;fee?:number;resolution?:string;resolvedAt?:string;resolvedBy?:string};
export function hasPendingIssues(order:{rentalIssues?:readonly RentalIssue[]}){return Boolean(order.rentalIssues?.some(x=>x.state==='PENDING'));}
export function issueFee(value:unknown):number{if(typeof value!=='number'||!Number.isSafeInteger(value)||value<0||value>100_000_000)throw Error('Chi phí xử lý không hợp lệ.');return value;}
export function resolveRentalIssue(issues:readonly RentalIssue[],itemId:string,fee:unknown,note:string,actor:string,at:string):RentalIssue[]{
 if(!issues.some(x=>x.itemId===itemId&&x.state==='PENDING'))throw Error('Hồ sơ không hợp lệ hoặc đã xử lý.');
 if(note.trim().length<3||note.length>300)throw Error('Lý do xử lý không hợp lệ.');
 const amount=issueFee(fee);
 return issues.map(x=>x.itemId===itemId?{...x,state:'RESOLVED',fee:amount,resolution:note.trim(),resolvedBy:actor,resolvedAt:at}:x);
}
export function totalIssueFees(issues:readonly RentalIssue[]){return issues.reduce((sum,x)=>sum+(x.state==='RESOLVED'?issueFee(x.fee):0),0);}
