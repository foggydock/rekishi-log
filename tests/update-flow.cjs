// 「更新する」の流れ：待っている間に書いた文章を消さない／同じ項目を二重に数えない／
// 消えた項目を「育った」と数えない／「待つのをやめる」は記録の更新のAI処理だけを止める
const {readFileSync} = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const html = readFileSync('index.html', 'utf8');
const helpers = html.slice(html.indexOf('const sleep ='), html.indexOf('/* ---------- 古い元テキストの自動削除'));
const handler = html.slice(html.indexOf('let updateAiCall = null;'), html.indexOf('\nfunction setLoading(on){'));
assert(helpers && handler.includes("$('#btn-update').onclick"), '更新の処理が見つかりません');

function makeSupa(db){
  const run = q => {
    const rows = db[q.table] ||= [];
    if(q.op==='insert'){
      const row = {id: db.nextId++, ...q.payload};
      rows.push(row);
      return {data: q.single ? row : [row], error:null};
    }
    if(q.op==='update'){
      const hit = rows.filter(r=>String(r.id)===String(q.filters.id));
      hit.forEach(r=>Object.assign(r, q.payload));
      return {data: hit.map(r=>({id:r.id})), error:null};
    }
    throw new Error('想定外の操作');
  };
  return {from(table){
    const q = {table, filters:{}};
    const api = {
      insert(row){ q.op='insert'; q.payload=row; return api; },
      update(patch){ q.op='update'; q.payload=patch; return api; },
      eq(k,v){ q.filters[k]=v; return api; },
      select(){ return api; },
      single(){ q.single=true; return api; },
      then(res, rej){ return Promise.resolve().then(()=>run(q)).then(res, rej); }
    };
    return api;
  }};
}

async function run({text='今日の文字起こし', existing=[], dbItems=existing.map(i=>({...i})), aiItems, duringAi}={}){
  const els = {};
  const el = () => ({value:'', textContent:'', innerHTML:'', hidden:true, disabled:false, addEventListener(){}});
  const $ = s => (els[s] ??= el());
  $('#raw').value = text;
  const db = {nextId:1000, hist_items:dbItems, hist_facts:[], hist_entries:[]};
  const removed = [];
  let result = null, shown = null, aiCtl = null;
  const ctx = vm.createContext({
    setTimeout, clearTimeout, Promise, Error, AbortController, console:{error(){}},
    $, norm:s=>(s||'').trim(), currentUid:'owner', confirm:()=>true,
    localStorage:{removeItem:k=>removed.push(k), setItem(){}, getItem(){ return null; }}, DRAFT_KEY:'raw_draft', updateDraftBadge(){},
    supa:makeSupa(db), lastUpdate:null,
    findDuplicateEntry:async()=>null,
    fetchTimelineItems:async()=>[], applyTimelineData(){},
    showUpdateResult:(g,b,failed)=>{ result = {g, b, failed:[...failed]}; }, showResult:(m)=>{ shown = m; }, hideResult(){}, setLoading(){}
  });
  vm.runInContext(helpers + '\n' + handler, ctx);
  // AIの代わり。待っている間の操作は duringAi で再現する
  ctx.extractItems = async (_raw, _existing, _onRetry, ctl) => {
    aiCtl = ctl;
    if(duringAi) await duringAi({$, ctl});
    return {items: aiItems, summaryShown: new Set()};
  };
  // 本物の取得処理の代わり（関数の宣言は上の実行で上書きされるため、実行後に差し替える）
  ctx.fetchAllRows = async()=>[];
  ctx.fetchAllItems = async()=>existing.map(i=>({...i}));
  await $('#btn-update').onclick();
  return {els, db, removed, result, shown, aiCtl, ctx};
}

(async()=>{
  // 通常：保存したら入力欄と下書きを消す
  let r = await run({aiItems:[{name:'架空の人物', type:'人物', new_fact:'事実A'}]});
  assert.equal(r.els['#raw'].value, '');
  assert.deepEqual(r.removed, ['raw_draft']);
  assert.deepEqual(r.result, {g:0, b:1, failed:[]});

  // 待っている間に次の文章を貼った：保存したのは押した時点の文章だけなので、次の文章は消さない
  r = await run({aiItems:[{name:'架空の人物', type:'人物', new_fact:'事実A'}], duringAi:({$})=>{ $('#raw').value = '次に貼った文章'; }});
  assert.equal(r.els['#raw'].value, '次に貼った文章');
  assert.deepEqual(r.removed, [], '下書きも残す');
  assert.equal(r.db.hist_entries[0].raw_text, '今日の文字起こし', '保存したのは押した時点の文章');

  // AIが同じ項目を2回返しても、「生まれた」「育った」は1回だけ数える（知識は2件とも残す）
  r = await run({aiItems:[{name:'架空の城', type:'地域', new_fact:'事実1'}, {name:'架空の城', type:'地域', new_fact:'事実2'}]});
  assert.deepEqual(r.result, {g:0, b:1, failed:[]});
  assert.equal(r.db.hist_facts.length, 2);
  assert.equal(r.db.hist_items.filter(i=>i.name==='架空の城').length, 1);

  // 既存の項目が、別の画面・端末で削除・統合されていた：育ったと数えず、知識も保存しない
  const gone = {id:5, name:'消えた項目', type:'人物', summary:'要約'};
  const kept = {id:6, name:'残る項目', type:'人物', summary:'要約'};
  r = await run({existing:[gone, kept], dbItems:[{...kept}],
    aiItems:[{name:'消えた項目', new_fact:'宙に浮く事実'}, {name:'残る項目', new_fact:'育つ事実'}]});
  assert.deepEqual(r.result, {g:1, b:0, failed:['消えた項目']});
  assert.deepEqual(r.db.hist_facts.map(f=>f.fact_text), ['育つ事実']);

  // 「待つのをやめる」は、この更新が待っているAI処理を止める。止めた後は止め先を残さない
  r = await run({aiItems:[], duringAi:({$, ctl})=>{
    assert.equal($('#btn-cancel-ai').hidden, false, '待っている間だけボタンを出す');
    $('#btn-cancel-ai').onclick();
    assert.equal(ctl.signal.aborted, true);
  }});
  assert.equal(r.els['#btn-cancel-ai'].hidden, true);
  assert.equal(vm.runInContext('updateAiCall', r.ctx), null);
  console.log('PASS: update keeps text typed while waiting, counts each item once, does not count vanished items, and cancel stops only its own AI call');
})().catch(e=>{ console.error(e); process.exitCode = 1; });
