const {readFileSync} = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const html = readFileSync('index.html', 'utf8');
assert.match(html, /名前・説明・時代・地域・テーマ・積み重ねた事実で検索/, '検索欄が対象を案内する');
assert.match(html, /id="search-clear"/, '検索を消すボタンがある');
assert.match(html, /id="search-result"/, '検索件数を表示する場所がある');
assert.match(html, /\.search-hidden\{display:none!important\}/, '既存カードを隠す表示ルールがある');

const start = html.indexOf('function searchNorm(');
const end = html.indexOf('function updateSearchResult(', start);
assert(start >= 0 && end > start, '検索の処理が見つかりません');
// 積み重ねた事実（hist_facts）の内容は、年表の読み込み時に factTextsByItem へ項目ごとにまとめてある
const ctx = vm.createContext({factTextsByItem:{}});
vm.runInContext(html.slice(start, end), ctx);
const item = {id:1, name:'織田信長', summary:'戦国時代の武将', era_label:'安土桃山', region:'京都', theme:'天下統一', type:'人物'};
for(const query of ['織田', '戦国', '安土', '京都', '天下', '人物']){
  assert.equal(ctx.itemMatchesSearch(item, query), true, `${query} でも見つかる`);
}
assert.equal(ctx.itemMatchesSearch(item, '鎌倉'), false, '関係ない語では見つからない');

// 積み重ねた事実（hist_facts）の内容も検索対象になる
ctx.factTextsByItem[1] = '本能寺の変で討たれた';
assert.equal(ctx.itemMatchesSearch(item, '本能寺'), true, '積み重ねた事実の内容でも見つかる');
assert.equal(ctx.itemMatchesSearch({...item, id:2}, '本能寺'), false, '事実が無い項目では見つからない');

// ひらがな・カタカナ、全角・半角、大文字・小文字の違いを区別しない
const rome = {id:3, name:'ローマ帝国', summary:'COTEN RADIOで聴いた', type:'地域'};
for(const query of ['ろーま', 'ﾛｰﾏ', 'ローマ', 'coten', 'ＣＯＴＥＮ', 'Coten Radio']){
  assert.equal(ctx.itemMatchesSearch(rome, query), true, `${query} でも見つかる`);
}
// 空白（全角も）で区切った語は、すべてを含む項目だけ
assert.equal(ctx.itemMatchesSearch(rome, 'ろーま　帝国'), true, '複数の語をすべて含めば見つかる');
assert.equal(ctx.itemMatchesSearch(rome, 'ろーま 共和国'), false, '一部の語しか含まなければ見つからない');
assert.equal(ctx.itemMatchesSearch(rome, '  '), true, '空白だけなら絞り込まない');

assert.match(html, /else applySearchFilter\(\);/, '通常の一覧は入力時に再描画せず表示を切り替える');
console.log('PASS: timeline search covers item details and facts, ignores kana/width/case differences, and needs every word');
