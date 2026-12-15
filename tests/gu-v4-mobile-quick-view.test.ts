import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const page=readFileSync('src/app/page.tsx','utf8');
const css=readFileSync('src/app/gu-redesign.css','utf8');
const globalCss=readFileSync('src/app/globals.css','utf8');
const nav=page.split('<nav className="gu-main-bottom-nav"')[1].split('</nav>')[0];
const modal=page.split('{quickOrderOpen&&')[1].split('{captureId&&')[0];

test('FIX22 mobile bottom navigation contains six actions in the intended order',()=>{
  assert.equal((nav.match(/<button type="button"/g)||[]).length,6);
  const labels=['Hôm nay','Lịch thuê','Tạo đơn','Đơn thuê','Xem nhanh','Thêm'];
  let previous=-1;
  for(const label of labels){
    const index=nav.indexOf(label);
    assert.ok(index>previous,'Missing or incorrectly ordered nav item: '+label);
    previous=index;
  }
  assert.equal((page.match(/className="gu-mobile-create"/g)||[]).length,1);
  assert.match(nav,/onClick=\{\(\)=>setQuickOrderOpen\(true\)\}/);
  assert.match(nav,/aria-label="Xem nhanh đơn thuê"/);
});

test('quick view button opens the existing modal and retains existing actions',()=>{
  assert.match(modal,/aria-label="Xem nhanh đơn thuê"/);
  assert.match(modal,/onClick=\{openSavedDraft\}/);
  assert.match(modal,/orderViews\.map/);
  assert.match(modal,/openTaskOrders\('OVERDUE'\)/);
  assert.match(modal,/setPage\('calendar'\)/);
  assert.match(page,/data\?\.me\.role==='admin'\?\[\{view:'CLOSE'/);
  assert.match(page,/const openOrderView=\(view:OrderView\)/);
  assert.match(page,/const openTaskOrders=\(view:'PICKUP_TODAY'\|'RETURN_TODAY'\|'OVERDUE'\)/);
});

test('obsolete sidebar quick selector and handler are removed',()=>{
  assert.doesNotMatch(page,/gu-bottom-quick-view/);
  assert.doesNotMatch(page,/openMobileQuickView/);
  assert.match(page,/className="gu-main-bottom-nav"/);
  assert.match(page,/role="dialog"[^>]*aria-modal="true"[^>]*aria-label="Xem nhanh đơn thuê"/);
});

test('six-column mobile nav and safe-area spacing are retained',()=>{
  assert.match(globalCss,/\.gu-main-bottom-nav\{[^}]*grid-template-columns:repeat\(6,minmax\(0,1fr\)\)/);
  assert.match(globalCss,/\.shell \.gu-main-bottom-nav\{[^}]*grid-template-columns:repeat\(6,minmax\(0,1fr\)\)/);
  assert.match(css,/padding-bottom:calc\(125px \+ env\(safe-area-inset-bottom,0px\)\)/);
  assert.match(globalCss,/\.gu-main-bottom-nav\[data-hidden="true"\]/);
});

test('bottom nav scroll hide/show and desktop create isolation are preserved',()=>{
  assert.match(page,/window\.addEventListener\('scroll',onScroll,\{passive:true\}\)/);
  assert.match(page,/if\(y<48\|\|delta < -5\)setBottomNavHidden\(false\)/);
  assert.match(page,/else if\(delta>7\)setBottomNavHidden\(true\)/);
  assert.match(page,/data-hidden=\{bottomNavHidden\?'true':undefined\}/);
  assert.match(globalCss,/\.gu-desktop-create\{display:none!important\}/);
  assert.match(page,/gu-overview-booking-tools[\s\S]*?gu-desktop-create/);
  assert.match(page,/page==='orders'[\s\S]*?gu-desktop-create/);
});
