import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const page=readFileSync('src/app/page.tsx','utf8');
const css=readFileSync('src/app/gu-redesign.css','utf8');
const nav=page.split('<nav className="gu-main-bottom-nav"')[1].split('</nav>')[0];
const action=page.split('const openMobileQuickView=')[1].split('const orderViews:')[0];
test('mobile native quick selector preserves the five existing navigation buttons',()=>{
 assert.equal((nav.match(/<button type="button"/g)||[]).length,5);
 assert.match(nav,/aria-label="Xem nhanh lịch và đơn thuê" value="" disabled=\{!data\}/);
 for(const [value,label] of [['RENTED','ĐƠN ĐANG THUÊ'],['OVERDUE','ĐƠN TRỄ HẸN'],['ISSUES','ĐƠN XỬ LÝ'],['CLOSE','CHỐT ĐƠN'],['CALENDAR','TẤT CẢ LỊCH THUÊ']])assert.ok(nav.includes(`<option value="${value}">${label}</option>`));
 assert.match(nav,/onChange=\{e=>openMobileQuickView\(e.currentTarget.value\)\}/);
 assert.match(nav,/openBooking\('PICKUP'\)/);
});
test('mobile quick view routes through existing filtered order views and preserves admin-only close',()=>{
 assert.ok(action.includes("if(view==='CLOSE'&&data.me.role!=='admin')return"));
 assert.ok(nav.includes(`data?.me.role==='admin'&&<option value="CLOSE">`));
 assert.ok(action.includes("if(view==='OVERDUE')openTaskOrders('OVERDUE')"));
 assert.ok(action.includes("view==='RENTED'||view==='ISSUES'||view==='CLOSE')openOrderView(view)"));
 assert.ok(action.includes("setPage('calendar')"));
 for(const setter of ['setCalendarCategory','setCalendarStatus','setCalendarCreator'])assert.ok(action.includes(`${setter}('ALL')`));
 assert.ok(action.includes("setCalendarQuery('')"));
 assert.ok(action.includes('setCalendarStart(vietnamToday())'));
});
test('mobile selector spans five columns and reserves room for safe area and create button',()=>{
 assert.match(css,/\.gu-bottom-quick-view\{display:none\}/);
 assert.match(css,/\.shell \.gu-bottom-quick-view\{grid-column:1\/-1;display:flex/);
 assert.match(css,/min-height:44px/);
 assert.match(css,/padding-bottom:calc\(185px \+ env\(safe-area-inset-bottom,0px\)\)/);
});
