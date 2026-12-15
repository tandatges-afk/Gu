import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const page=readFileSync('src/app/page.tsx','utf8');
const css=readFileSync('src/app/gu-redesign.css','utf8');
const globalCss=readFileSync('src/app/globals.css','utf8');
const nav=page.split('<nav className="gu-main-bottom-nav"')[1].split('</nav>')[0];
const quick=page.split('<div className="gu-bottom-quick-view">')[1].split('</div>')[0];
const action=page.split('const openMobileQuickView=')[1].split('const orderViews:')[0];
test('mobile native quick selector preserves the five existing navigation buttons',()=>{
 assert.equal((nav.match(/<button type="button"/g)||[]).length,5);
 assert.match(quick,/aria-label="Xem nhanh lịch và đơn thuê" value="" disabled=\{!data\}/);
 for(const [value,label] of [['RENTED','ĐƠN ĐANG THUÊ'],['OVERDUE','ĐƠN TRỄ HẸN'],['ISSUES','ĐƠN XỬ LÝ'],['CLOSE','CHỐT ĐƠN'],['CALENDAR','TẤT CẢ LỊCH THUÊ']])assert.ok(quick.includes(`<option value="${value}">${label}</option>`));
 assert.match(quick,/onChange=\{e=>openMobileQuickView\(e.currentTarget.value\)\}/);
 assert.match(nav,/openBooking\('PICKUP'\)/);
});
test('mobile quick view routes through existing filtered order views and preserves admin-only close',()=>{
 assert.ok(action.includes("if(view==='CLOSE'&&data.me.role!=='admin')return"));
 assert.ok(quick.includes(`data?.me.role==='admin'&&<option value="CLOSE">`));
 assert.ok(action.includes("if(view==='OVERDUE')openTaskOrders('OVERDUE')"));
 assert.ok(action.includes("view==='RENTED'||view==='ISSUES'||view==='CLOSE')openOrderView(view)"));
 assert.ok(action.includes("setPage('calendar')"));
 for(const setter of ['setCalendarCategory','setCalendarStatus','setCalendarCreator'])assert.ok(action.includes(`${setter}('ALL')`));
 assert.ok(action.includes("setCalendarQuery('')"));
 assert.ok(action.includes('setCalendarStart(vietnamToday())'));
});
test('mobile quick selector fits the drawer and preserves bottom safe-area spacing',()=>{
 assert.match(css,/\.gu-bottom-quick-view\{display:none\}/);
 assert.match(css,/\.shell \.sidebar \.gu-bottom-quick-view\{display:flex/);
 assert.match(css,/min-height:44px/);
 assert.match(css,/padding-bottom:calc\(125px \+ env\(safe-area-inset-bottom,0px\)\)/);
});

test('quick view stays in the mobile drawer and bottom tabs only contain five actions',()=>{
 assert.ok(page.indexOf('<aside className={') < page.indexOf('<div className=\"gu-bottom-quick-view\">'));
 assert.ok(page.indexOf('<div className=\"gu-bottom-quick-view\">') < page.indexOf('<nav className=\"navigation\"'));
 assert.ok(page.indexOf('<div className=\"gu-bottom-quick-view\">') < page.indexOf('<nav className=\"gu-main-bottom-nav\"'));
 assert.doesNotMatch(nav,/gu-bottom-quick-view/);
 assert.match(page,/window\.addEventListener\('scroll',onScroll,\{passive:true\}\)/);
 assert.match(page,/if\(y<48\|\|delta < -5\)setBottomNavHidden\(false\)/);
 assert.match(page,/else if\(delta>7\)setBottomNavHidden\(true\)/);
 assert.match(page,/data-hidden=\{bottomNavHidden\?'true':undefined\}/);
 assert.match(css,/\.gu-main-bottom-nav\[data-hidden=\"true\"\]/);
 assert.match(globalCss,/\.gu-desktop-create\{display:none!important\}/);
 assert.equal((page.match(/className="gu-mobile-create"/g)||[]).length,1);
 assert.match(page,/gu-overview-booking-tools[\s\S]*?gu-desktop-create/);
 assert.match(page,/page==='orders'[\s\S]*?gu-desktop-create/);
});
