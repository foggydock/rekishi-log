// 取り込んだ名前が別の呼び名や表記違いでも、同じ項目にまとまることを確かめる。
const {readFileSync} = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const html = readFileSync('index.html', 'utf8');
const code = html.slice(html.indexOf('const looseName = '), html.indexOf('function mentionScore('));
const ctx = vm.createContext({ norm: s=>String(s??'').trim() });
vm.runInContext(code, ctx);

const items = [
  {id:1, name:'アウグストゥス', aliases:['オクタウィアヌス','オクタビアヌス']},
  {id:2, name:'コーポレートガバナンス'},
  {id:3, name:'カエサル', aliases:[]},
  {id:4, name:'ユリウス・カエサル', aliases:['カエサル']},
];
const index = ctx.buildNameIndex(items);
assert.equal(index.find('オクタビアヌス').id, 1, '別の呼び名で見つかる');
assert.equal(index.find('コーポレート・ガバナンス').id, 2, '中黒の違いは同じとみなす');
assert.equal(index.find('カエサル').id, 3, '名前そのものの一致を、別の呼び名より優先する');
assert.equal(index.find('ネロ'), undefined);
index.add({id:5, name:'ネロ'});
assert.equal(index.find('ネロ').id, 5, '取り込み中に作った項目も見つかる');
assert.match(html, /map_exclusion_reason,aliases'/, '取り込みで別の呼び名も読み込む');
console.log('PASS: imported names match aliases and notation variants');
