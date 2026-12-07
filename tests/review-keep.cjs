// 「今日の振り返り」は、表示中の項目がまだ対象なら入れ替えない（タブを切り替えて戻ったとき、
// 別の項目を削除・除外したとき）。表示中の項目が消えた・除外されたときだけ選び直す。
const {readFileSync} = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const html = readFileSync('index.html', 'utf8');
const code = html.slice(html.indexOf('function pickReview(){'), html.indexOf('let savingReviewSetting = false;'));
const wrap = {style:{}, innerHTML:''};
const ctx = vm.createContext({
  $:s=>s==='#review' ? wrap : {onclick:null}, esc:x=>String(x), itemNameHtml:i=>i.name, typeClass:()=>'',
  validCoord:()=>null, markReviewed(){}, openDetail(){}, deleteItem(){}, setReviewExcluded(){}, Math, Date,
  allItems: Array.from({length:30}, (_, k)=>({id:k+1, name:`項目${k+1}`, last_reviewed_at:null}))
});
vm.runInContext(code, ctx);

ctx.pickReview();
const shownId = vm.runInContext('reviewItemId', ctx);
const shownName = wrap.innerHTML.match(/rev-name">([^ <]+)/)[1];
for(let n=0; n<20; n++){
  ctx.keepOrPickReview();                    // 記録タブに戻るたびに呼ばれる
  assert.equal(vm.runInContext('reviewItemId', ctx), shownId, 'タブを切り替えて戻っても同じ項目のまま');
}
// 年表で読み直して項目のオブジェクトが入れ替わっても、同じ項目を新しい内容で出す
ctx.allItems = ctx.allItems.map(i=>String(i.id)===shownId ? {...i, name:i.name+'（編集後）'} : {...i});
ctx.keepOrPickReview();
assert.match(wrap.innerHTML, new RegExp(shownName+'（編集後）'));
// 別の項目を削除・除外しても入れ替えない
ctx.allItems = ctx.allItems.filter(i=>String(i.id)!==String(shownId==='1' ? 2 : 1));
ctx.allItems.find(i=>String(i.id)!==shownId).review_excluded = true;
ctx.keepOrPickReview();
assert.equal(vm.runInContext('reviewItemId', ctx), shownId);
// 表示中の項目を除外したら、別の項目を選ぶ
ctx.allItems.find(i=>String(i.id)===shownId).review_excluded = true;
ctx.keepOrPickReview();
assert.notEqual(vm.runInContext('reviewItemId', ctx), shownId);
// 表示中の項目を削除したら、別の項目を選ぶ
const second = vm.runInContext('reviewItemId', ctx);
ctx.allItems = ctx.allItems.filter(i=>String(i.id)!==second);
ctx.keepOrPickReview();
assert.notEqual(vm.runInContext('reviewItemId', ctx), second);
assert.ok(ctx.allItems.some(i=>String(i.id)===vm.runInContext('reviewItemId', ctx)));
console.log('PASS: the review card stays on the shown item until it is excluded, deleted, or the user moves on');
