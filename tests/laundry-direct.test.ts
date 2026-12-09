import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {postReturnStockStatus} from '../src/lib/rental.ts';
test('đã trả đủ đồ quay thẳng về kho, kể cả cờ giặt cũ',()=>{
 assert.equal(postReturnStockStatus({requiresLaundry:true},'OK'),'AVAILABLE');
});
test('đồ không yêu cầu giặt quay về sẵn sàng sau kiểm nhận',()=>{
 assert.equal(postReturnStockStatus({requiresLaundry:false},'OK'),'AVAILABLE');
});
test('thiếu sản phẩm luôn ưu tiên trạng thái thất lạc',()=>{
 assert.equal(postReturnStockStatus({requiresLaundry:true},'MISSING'),'MISSING');
});
test('sản phẩm cũ có ngày đệm cũng về kho sau trả',()=>{
 assert.equal(postReturnStockStatus({bufferDays:1},'OK'),'AVAILABLE');
});

test('normal clothing return can omit photos only when explicitly confirmed; damage remains blocked',()=>{
 const route=readFileSync('src/app/api/v5/orders/[id]/route.ts','utf8');
 const capture=readFileSync('src/components/GuOrderCapture.tsx','utf8');
 assert.match(route,/normalWithoutPhotos=orderGroup\(order\)==='CLOTHING'&&p.condition==='OK'&&p.confirmedNormal===true/);
 assert.match(capture,/orderGroup\(order\)==='CLOTHING'&&conditions\[itemId\]==='OK'/);
 assert.match(route,/condition==='ISSUE'\?'MAINTENANCE':'AVAILABLE'/);
 assert.match(route,/\['AVAILABLE','MAINTENANCE','MISSING'\]\.includes\(disposition\)/);
});
