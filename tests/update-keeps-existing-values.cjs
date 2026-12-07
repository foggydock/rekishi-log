// 記録の更新で、既存の項目の値（手で直した値・確認した座標・積み重ねた要約）をAIの返事で消さないことを確かめる
const {readFileSync} = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const html = readFileSync('index.html', 'utf8');
const code = html.slice(html.indexOf('const sleep ='), html.indexOf('/* ---------- 古い元テキストの自動削除'));
let lastPrompt = '';
const ctx = vm.createContext({
  setTimeout, clearTimeout, Promise, Error, AbortController, console:{error(){}},
  norm:s=>(s||'').trim(), $:()=>({}),
  supa:{functions:{invoke:async(_name, {body})=>{
    lastPrompt = body.prompt;
    return {data:{candidates:[{content:{parts:[{text:JSON.stringify({items:[]})}]}}]}, error:null};
  }}}
});
vm.runInContext(code, ctx);

(async()=>{
  // ---- 新しい項目は、AIの値をそのまま使う
  let f = ctx.aiItemFields({name:' 架空の城 ', type:'地域', sort_year:'1600', era_label:'江戸時代', region:'架空国', theme:'城郭',
    lat:35.123456, lng:139.5, new_fact:'事実', updated_summary:'要約'}, undefined, new Set());
  assert.equal(f.name, '架空の城'); assert.equal(f.type, '地域'); assert.equal(f.sort_year, 1600);
  assert.equal(f.era_label, '江戸時代'); assert.equal(f.theme, '城郭'); assert.equal(f.lat, 35.1235); assert.equal(f.summary, '要約');
  f = ctx.aiItemFields({name:'架空の人', type:'', sort_year:null, new_fact:'事実だけ'}, undefined, new Set());
  assert.equal(f.type, 'その他'); assert.equal(f.sort_year, null); assert.equal(f.summary, '事実だけ');

  // ---- 既存の項目：手で直した値は、AIがその日の文脈で返した値に置き換えない
  const ex = {id:7, name:'架空藩', type:'役職', sort_year:1603, era_label:'江戸時代初期', region:'架空国', theme:'藩政',
    lat:36.5, lng:138.25, summary:'これまでの要約。', portrait_image_url:'https://example.test/a.jpg', portrait_credit:'所蔵先'};
  const ai = {name:'架空藩', type:'地域', sort_year:1600, era_label:'戦国時代', region:'別の国', theme:'キリスト教史',
    lat:10, lng:20, new_fact:'新しい事実。', updated_summary:'今日のテキストだけの要約。'};
  f = ctx.aiItemFields(ai, ex, new Set());
  assert.equal(f.name, '架空藩'); assert.equal(f.type, '役職'); assert.equal(f.sort_year, 1603);
  assert.equal(f.era_label, '江戸時代初期'); assert.equal(f.region, '架空国'); assert.equal(f.theme, '藩政');
  assert.equal(f.lat, 36.5); assert.equal(f.lng, 138.25, '確認して保存した座標をAIの座標で上書きしない');
  assert.equal(f.portrait_image_url, 'https://example.test/a.jpg'); assert.equal(f.portrait_credit, '所蔵先');
  assert.equal(f.summary, 'これまでの要約。', 'AIに見せていない要約は書き換えない');

  // 今の要約をAIに見せた項目は、AIが統合した要約にする。返事に要約が無ければ今の要約を残す
  f = ctx.aiItemFields(ai, ex, new Set(['7']));
  assert.equal(f.summary, '今日のテキストだけの要約。');
  f = ctx.aiItemFields({...ai, updated_summary:''}, ex, new Set(['7']));
  assert.equal(f.summary, 'これまでの要約。', '要約が返ってこなくても、事実だけで要約を置き換えない');

  // 空いている欄だけ、AIの値で埋める（名前の大文字・小文字も既存のまま）
  const blank = {id:8, name:'Rome', type:'地域', sort_year:null, era_label:'', region:'', theme:'', lat:null, lng:null, summary:''};
  f = ctx.aiItemFields({...ai, name:'rome'}, blank, new Set());
  assert.equal(f.name, 'Rome'); assert.equal(f.sort_year, 1600); assert.equal(f.era_label, '戦国時代');
  assert.equal(f.lat, 10); assert.equal(f.lng, 20); assert.equal(f.summary, '今日のテキストだけの要約。', '要約が空なら新しく作る');
  // 西暦0年は「不明」と区別して残す
  f = ctx.aiItemFields({...ai, sort_year:1}, {...blank, sort_year:0}, new Set());
  assert.equal(f.sort_year, 0);
  // 地図の対象外にした項目には、AIの座標を付けない
  f = ctx.aiItemFields(ai, {...blank, map_exclusion_reason:'範囲が広すぎる'}, new Set());
  assert.equal(f.lat, null); assert.equal(f.lng, null);

  // ---- プロンプト：名前がはっきり出てくる項目から順に、今の要約を見せる
  const existing = [
    {id:1, name:'架空太郎', summary:'太郎の要約。\n二行目。'},
    {id:2, name:'架空次郎左衛門', summary:'次郎の要約。'},        // 「次郎」だけが出てくる（名前の一部）
    {id:3, name:'関係ない項目', summary:'出てこない。'},
    {id:4, name:'要約なし', summary:''}
  ];
  let r = await ctx.extractItems('今日は架空太郎と次郎の話。要約なしも出てくる。', existing, undefined, new AbortController());
  assert.deepEqual([...r.summaryShown].sort(), ['1','2']);
  assert.match(lastPrompt, /- 架空太郎\n  今の要約：太郎の要約。 二行目。/, '要約は1行にまとめて名前の下に添える');
  assert.match(lastPrompt, /- 架空次郎左衛門\n  今の要約：次郎の要約。/);
  assert.match(lastPrompt, /- 要約なし\n/);
  assert.doesNotMatch(lastPrompt, /関係ない項目/, '出てこない項目はリストに入れない');
  assert.ok(lastPrompt.indexOf('架空太郎') < lastPrompt.indexOf('架空次郎左衛門'), '名前全体が出てくる項目を先に並べる');
  assert.match(lastPrompt, /「今の要約」があれば、その内容を残したまま new_fact を統合して書き直す/);

  // 件数と文字数に上限を設ける（プロンプトの肥大化と、サーバーの文字数上限を避ける）
  const many = Array.from({length:60}, (_, k)=>({id:100+k, name:`架空項目${String(k).padStart(2,'0')}`, summary:'要約'.repeat(20)}));
  const text = many.map(i=>i.name).join('、');
  r = await ctx.extractItems(text, many, undefined, new AbortController());
  assert.equal(r.summaryShown.size, 40, '要約を見せるのは40件まで');
  const long = 'あ'.repeat(108000) + many.map(i=>i.name).join('、');
  r = await ctx.extractItems(long, many, undefined, new AbortController());
  assert.equal(r.summaryShown.size, 0, '文字起こしが長いときは要約を添えない（サーバーの上限を超えないように）');
  assert.ok(lastPrompt.length < 120000);

  // 1文字の名前（「唐」など）は、名前そのものが出てくるときだけ候補にする
  assert.ok(ctx.mentionScore('唐', '唐の都') > 100);
  assert.equal(ctx.mentionScore('唐', '漢の都'), 0);
  assert.equal(ctx.mentionScore('織田信長', '信長が'), 2);
  console.log('PASS: AI updates keep edited values, verified coordinates and unseen summaries; prompt shows summaries of the clearest matches within limits');
})().catch(e=>{ console.error(e); process.exitCode = 1; });
