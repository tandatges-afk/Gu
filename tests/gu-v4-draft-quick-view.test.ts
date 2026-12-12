import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const page=readFileSync('src/app/page.tsx','utf8');
const nav=page.split('<nav className="gu-main-bottom-nav"')[1].split('</nav>')[0];
const open=page.split('const openSavedDraft=')[1].split('// Reuse the existing')[0];
test('mobile draft shortcut always displays count and routes to the saved form',()=>{
 assert.ok(nav.includes('<option value="DRAFT">ĐƠN NHÁP ({hasSavedDraft?1:0})</option>'));
 assert.ok(nav.includes('Xem nhanh · Có 1 đơn nháp'));
 assert.ok(page.includes("if(view==='DRAFT'){openSavedDraft();return;}"));
 assert.ok(page.includes('Boolean(user&&savedDraft?.uid===user.uid)'));
});
test('resume draft restores original group and mode and checks current owner',()=>{
 assert.ok(open.includes('!user||!savedDraft||savedDraft.uid!==user.uid'));
 assert.ok(open.includes('Chưa có đơn nháp trong phiên này.'));
 for(const statement of ['setMobileNav(false)','setQuickOrderOpen(false)','setBookingMode(savedDraft.mode)','setBookingGroup(savedDraft.group)','setResumeDraft(true)',"openModal('booking')"])assert.ok(open.includes(statement));
 assert.ok(page.includes('draft={resumeDraft&&savedDraft&&savedDraft.uid===user?.uid?savedDraft.value:undefined}'));
});
test('overview and order management expose the same shortcut; session lifecycle stays unchanged',()=>{
 assert.equal((page.match(/onClick=\{openSavedDraft\}/g)||[]).length,3);
 assert.ok(page.includes('useEffect(()=>{setSavedDraft(null);setResumeDraft(false);},[user?.uid])'));
 assert.ok(page.includes('if(resumeDraft)setSavedDraft(null)'));
 assert.ok(page.includes('Thay thế đơn nháp đang lưu?'));
});
