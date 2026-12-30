const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const src = (html.match(/const POLITY_ORDER = [^\n]+\n/)[0] + html.slice(html.indexOf('function renderPolitySelect(){'), html.indexOf('function cardHtml(i){')));
const sel = {};
const ctx = { $: () => sel, esc: s => s, renderTimeline() {}, activePolity: 'すべて',
  allItems: [{ polities: ['薩摩藩', '明治政府'] }, { polities: ['朝廷'] }, { polities: [] }, {}] };
vm.createContext(ctx);
vm.runInContext(src + ';renderPolitySelect();', ctx);
const values = [...sel.innerHTML.matchAll(/value="([^"]+)"/g)].map(m => m[1]);
assert.deepStrictEqual(values, ['すべて', '朝廷', '明治政府', '薩摩藩']);
assert.match(html, /id="e-polities"/);
assert.match(html, /map_exclusion_reason,aliases,polities/);
// 取り込み：決まった名前と藩だけを入れ、手で入れた値は変えない
vm.runInContext(html.match(/const POLITY_REGIONS = [^\n]+\n/)[0] + html.slice(html.indexOf('function aiPolities('), html.indexOf('// AIが返した1項目から')), ctx);
ctx.norm = v => (v || '').trim();
assert.deepStrictEqual([...ctx.aiPolities(['江戸幕府', '徳川の世', '薩摩藩', '江戸幕府'], '日本')], ['江戸幕府', '薩摩藩']);
assert.deepStrictEqual([...ctx.aiPolities(['清'], '中国')], ['清']);
assert.deepStrictEqual([...ctx.aiPolities(['清'], 'インド')], []);
assert.match(html, /polities: ex\.polities\?\.length \? ex\.polities :/);
console.log('PASS: polity filter lists names in era order and editable');
