import test from 'node:test';
import assert from 'node:assert/strict';
import {earlyPickupQuote,expectedReturnAfterHandover} from '../src/lib/handover-return-time.ts';
import {v3FinalRent,CLOTHING_PRICE_V3} from '../src/lib/rental-pricing-v3.ts';
import {buildSubstringCatalogQuery,orderViewPredicate} from '../src/lib/pg-catalog-search.ts';
import type {RentalOrder} from '../src/lib/types.ts';
const planned='2026-12-14T03:00:00.000Z',end='2026-12-19T03:00:00.000Z',early='2026-12-09T03:00:00.000Z';
const order={bookingKind:'RESERVE',rentalGroup:'CLOTHING',clothingPriceVersion:CLOTHING_PRICE_V3,pickupAt:planned,returnAt:end,rentalDays:5,total:90000,paid:90000,lines:[{category:'Áo dài',clothingPriceVersion:CLOTHING_PRICE_V3,firstDayRate:50000,lineTotal:90000}]} as RentalOrder;
test('V3 early handover preserves original return and charges only five extra days',()=>{
 const q=earlyPickupQuote(order,early);assert.equal(q.end,end);assert.equal(q.extraBlocks,5);assert.equal(q.extra,50000);assert.equal(q.total,140000);assert.equal(q.due,50000);
 assert.equal(v3FinalRent({...order.lines[0],lineTotal:q.total},early,end,end),140000);
});
test('V3 on-time or late pickup does not change the reservation or charge again',()=>{
 for(const actual of [planned,'2026-12-15T03:00:00.000Z']){const q=earlyPickupQuote(order,actual);assert.equal(q.end,end);assert.equal(q.extra,0);assert.equal(q.due,0);}
});
test('V3 early pickup uses actual duration, multiple lines, and rejects over 30 days',()=>{
 const q=earlyPickupQuote({...order,lines:[...order.lines,...order.lines],total:180000,paid:180000},early);assert.equal(q.due,100000);
 assert.throws(()=>expectedReturnAfterHandover(order,'2026-11-01T03:00:00.000Z'));
});
test('order view filtering precedes pagination and preserves staff history restriction',()=>{
 const {sql,params}=buildSubstringCatalogQuery({kind:'orders',term:'',take:40,orderView:'HELD',activeOrdersOnly:true});assert.match(sql,/WALK_IN/);assert.match(sql,/status' IN/);assert.match(sql,/adminArchivedAt/);assert.match(sql,/LIMIT \$4/);assert.equal(params.at(-1),41);assert.match(orderViewPredicate('ISSUES'),/PENDING/);assert.throws(()=>orderViewPredicate('DROP TABLE'));
});
