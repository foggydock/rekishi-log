// ログアウトは、この端末だけを対象にする。
// 引数なし（既定）だと、同じアカウントの他の端末や、同じログインを使う他のアプリまでログアウトされる。
const {readFileSync} = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const html = readFileSync('index.html', 'utf8');
const start = html.indexOf("$('#btn-logout').onclick");
assert.ok(start >= 0, 'ログアウトボタンの処理がある');
const code = html.slice(start, html.indexOf('};', start) + 2);

const calls = [];
const button = {};
const ctx = vm.createContext({
  $: s => { assert.equal(s, '#btn-logout'); return button; },
  supa: { auth: { signOut: async opts => { calls.push(opts); return { error: null }; } } },
});
vm.runInContext(code, ctx);

(async () => {
  await button.onclick();
  assert.equal(calls.length, 1, 'ボタン1回でログアウトを1回だけ頼む');
  assert.equal(calls[0]?.scope, 'local', 'この端末だけをログアウトする');
  // ほかの場所でも、全端末をログアウトする呼び出し（引数なし）を使わない
  const args = [...html.matchAll(/\.signOut\(([^)]*)\)/g)].map(m => m[1].replace(/\s+/g, ''));
  assert.ok(args.length >= 1 && args.every(a => a === "{scope:'local'}"), 'すべてのログアウトがこの端末だけ: ' + args.join(' | '));
  console.log('PASS: logout signs out only this device (scope: local)');
})().catch(e => { console.error(e); process.exitCode = 1; });
