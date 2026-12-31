const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const slice = (from, to) => html.slice(html.indexOf(from), html.indexOf(to));

// 知識の追加日：去年以前と書き出しには年を付ける
const ctx = vm.createContext({});
vm.runInContext(html.match(/function fmtDate\([\s\S]*?\n}/)[0], ctx);
const thisYear = new Date().getFullYear();
assert.equal(ctx.fmtDate(`${thisYear}-03-05T12:00:00`), '3月5日');
assert.equal(ctx.fmtDate(`${thisYear - 1}-03-05T12:00:00`), `${thisYear - 1}年3月5日`);
assert.equal(ctx.fmtDate(`${thisYear}-03-05T12:00:00`, true), `${thisYear}年3月5日`);

// 最近の取り込み：3日以内の項目を新しい順に。作られたばかりのものは「新」
const els = { '#recent': { innerHTML: '', querySelectorAll: () => [] } };
const ctx2 = vm.createContext({ $: s => els[s], esc: s => String(s).replace(/</g, '&lt;'), openDetail() {} });
vm.runInContext(slice('const RECENT_MS', 'function reviewReason('), ctx2);
const now = Date.now();
const ago = d => new Date(now - d * 86400000).toISOString();
const items = [
  { id: 1, name: '古い', updated_at: ago(5), created_at: ago(9) },
  { id: 2, name: '育った', updated_at: ago(1), created_at: ago(9) },
  { id: 3, name: '<新しい>', updated_at: ago(0.1), created_at: ago(0.1) },
];
const got = ctx2.recentItems(items, now);
assert.equal(got.map(x => x.item.id).join(), '3,2');
assert.equal(got.map(x => x.born).join(), 'true,false');
ctx2.allItems = items;
ctx2.renderRecent();
assert.match(els['#recent'].innerHTML, /（2件）/);
assert.match(els['#recent'].innerHTML, /新 &lt;新しい>/);
ctx2.allItems = [];
ctx2.renderRecent();
assert.equal(els['#recent'].innerHTML, '');
assert.match(html, /\$\('#recent'\)\.innerHTML = ''/, 'ログアウトで消す');
console.log('recent-and-dates: ok');
