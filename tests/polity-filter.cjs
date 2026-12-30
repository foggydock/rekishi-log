const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const src = html.slice(html.indexOf('const POLITY_ORDER'), html.indexOf('function cardHtml(i){'));
const sel = {};
const ctx = { $: () => sel, esc: s => s, renderTimeline() {}, activePolity: 'すべて',
  allItems: [{ polities: ['薩摩藩', '明治政府'] }, { polities: ['朝廷'] }, { polities: [] }, {}] };
vm.createContext(ctx);
vm.runInContext(src + ';renderPolitySelect();', ctx);
const values = [...sel.innerHTML.matchAll(/value="([^"]+)"/g)].map(m => m[1]);
assert.deepStrictEqual(values, ['すべて', '朝廷', '明治政府', '薩摩藩']);
assert.match(html, /id="e-polities"/);
assert.match(html, /map_exclusion_reason,aliases,polities/);
console.log('PASS: polity filter lists names in era order and editable');
