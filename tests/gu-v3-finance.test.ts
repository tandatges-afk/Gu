import test from 'node:test';
import assert from 'node:assert/strict';
import {accessoryRate,clothingPriceSnapshot,v3BookedRent,v3FinalRent} from '../src/lib/rental-pricing-v3.ts';
import {rentalCharge} from '../src/lib/camera-rental.ts';
import {approvedLineQuote} from '../src/lib/v5-review-pricing.ts';
import {collateralReturnQuote} from '../src/lib/clothing-collateral.ts';
import {hasPendingIssues,resolveRentalIssue,totalIssueFees,type RentalIssue} from '../src/lib/rental-issues.ts';
import {cleanupAllowed} from '../src/lib/sensitive-evidence-rules.ts';
const start='2026-12-01T01:00:00Z';
const plus=(days:number,minutes=0)=>new Date(Date.parse(start)+days*86400000+minutes*60000).toISOString();
test('V3 first day and every extra booked day, no periodic base bump',()=>{
 const line=clothingPriceSnapshot({category:'Váy'});assert.equal(v3BookedRent(line,start,plus(5)),90000);assert.equal(v3BookedRent(line,start,plus(10)),140000);
 for(const rate of [5000,10000,15000,20000])assert.equal(v3BookedRent(clothingPriceSnapshot({category:'Phụ kiện',dailyRate:rate}),start,plus(2)),rate+10000);
 for(const rate of [0,5001,50000,'5000',null])assert.throws(()=>accessoryRate(rate));
});
test('V3 late day is 20k instead of 10k; existing first-day tolerance is retained',()=>{
 const line=clothingPriceSnapshot({category:'Váy'});
 assert.equal(v3FinalRent(line,start,plus(1),plus(1,10)),50000);
 assert.equal(v3FinalRent(line,start,plus(1),plus(1,11)),70000);
 assert.equal(v3FinalRent(line,start,plus(2),plus(2,1)),80000);
 assert.equal(v3FinalRent(line,start,plus(2),plus(3,1)),100000);
 assert.equal(v3FinalRent(line,start,plus(2),plus(1)),60000);
});
test('legacy lines and camera contracts still use existing tariffs',()=>{
 assert.equal(rentalCharge({category:'Váy'},start,plus(5)),130000);
 assert.equal(approvedLineQuote({category:'Váy'},start,plus(5)).amount,130000);
 assert.equal(rentalCharge({category:'Máy ảnh',cameraModel:'Canon EOS R50',cameraPackageHours:24,cameraPackageBasePrice:190000},start,plus(1)),190000);
 const line={category:'Phụ kiện',...clothingPriceSnapshot({category:'Phụ kiện',dailyRate:5000})};
 assert.equal(approvedLineQuote(line,start,plus(2,1),plus(2)).amount,35000);
});
test('upfront rent is not deducted from cash security twice; repair over security requires collection',()=>{
 const base={security:300000,rent:50000,paidRent:50000,kind:'CASH' as const};
 assert.deepEqual(collateralReturnQuote({...base,extras:80000}),{outstanding:80000,applied:80000,refund:220000,collect:0,returnId:false});
 assert.equal(collateralReturnQuote({...base,extras:400000}).collect,100000);
 assert.equal(collateralReturnQuote({...base,extras:400000,kind:'CCCD',security:0}).collect,400000);
});
test('issue cost is finalized exactly once; multiple unresolved items hold settlement',()=>{
 const cases:RentalIssue[]=[{itemId:'a',condition:'ISSUE',state:'PENDING',note:'lỗi'},{itemId:'b',condition:'MISSING',state:'PENDING',note:'thiếu'}];
 const one=resolveRentalIssue(cases,'a',80000,'sửa khóa','admin',start);
 assert.equal(totalIssueFees(one),80000);assert.equal(hasPendingIssues({rentalIssues:one}),true);
 assert.throws(()=>resolveRentalIssue(one,'a',90000,'lặp lại','admin',start));
 assert.throws(()=>resolveRentalIssue(one,'b',-1,'sai tiền','admin',start));
 const all=resolveRentalIssue(one,'b',400000,'đền bù','admin',start);
 assert.equal(totalIssueFees(all),480000);assert.equal(hasPendingIssues({rentalIssues:all}),false);
 assert.equal(cleanupAllowed({status:'RETURNED',returnedAt:start,rentalIssues:one},Date.parse(plus(10))),false);
});
