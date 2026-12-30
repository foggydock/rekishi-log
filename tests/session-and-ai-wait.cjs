const {readFileSync} = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const html = readFileSync('index.html','utf8');
const slice = (from, to) => html.slice(html.indexOf(from), html.indexOf(to));
const el = () => ({textContent:'', innerHTML:'', hidden:false, disabled:false, style:{}, classList:{add(){},remove(){},contains:()=>false}});

(async()=>{
  // 再試行中の表示は、処理ごとに渡した表示先だけに出す
  {
    const ctx = vm.createContext({});
    vm.runInContext(slice('// 再試行中の案内は', '// Supabase通信を'), ctx);
    let updateMessage='', geoMessage='';
    ctx.retryNote(msg=>{ updateMessage=msg; }, '通信を再試行中…');
    ctx.retryNote(msg=>{ geoMessage=msg; }, '混雑のため再試行中…');
    assert.equal(updateMessage, '通信を再試行中…', '更新処理は更新用の表示先だけを使う');
    assert.equal(geoMessage, '混雑のため再試行中…', '座標処理は座標用の表示先だけを使う');
  }

  // AIの返事を待つのをやめる・時間切れでやめる。同時に動く別のAI処理は止めない
  {
    const code = slice('const sleep =', '// PostgRESTはデフォルトで').replace('const AI_WAIT_MS = 160000;', 'const AI_WAIT_MS = 50;');
    let mode = 'hang', calls = 0;
    const pending = [];
    const ctx = vm.createContext({
      setTimeout, clearTimeout, Promise, Error, AbortController, console:{error(){}},
      $:()=>({disabled:false}),
      supa:{functions:{invoke:(_name, {body, signal})=>{
        calls++;
        if(mode==='ok') return Promise.resolve({data:{candidates:[]}, error:null});
        // 実物と同じく、止められると「送信失敗」のエラーを返す。manual は手で返事を返す
        return new Promise(r=>{
          if(mode==='manual') pending.push({prompt:body.prompt, reply:()=>r({data:{reply:body.prompt}, error:null})});
          signal.addEventListener('abort', ()=>r({data:null, error:{message:'Failed to send a request to the Edge Function'}}), {once:true});
        });
      }}}
    });
    vm.runInContext(code, ctx);
    const waitingCalls = () => vm.runInContext('aiCalls.size', ctx);
    mode = 'ok';
    assert.deepEqual(await ctx.geminiCall('p', {}), {candidates:[]}, '返事のデータをそのまま返す');
    assert.equal(waitingCalls(), 0, '返事が来たら待っている一覧から外す');

    mode = 'hang'; calls = 0;
    const ctl = new AbortController();
    const waiting = ctx.geminiCall('p', {}, undefined, ctl);
    assert.equal(waitingCalls(), 1);
    ctl.abort();
    await assert.rejects(waiting, e => e._aiStopped && /待つのをやめました/.test(e.message));
    assert.equal(calls, 1, 'やめたら再試行しない');
    assert.equal(waitingCalls(), 0);

    calls = 0;
    await assert.rejects(ctx.geminiCall('p', {}), e => e._aiStopped && /秒以上なかったため/.test(e.message));
    assert.equal(calls, 1, '時間切れでも再試行しない');

    // 記録の更新と座標付けが同時に動いても、「待つのをやめる」は記録の更新だけを止める
    const ctx2 = vm.createContext({...ctx});
    vm.runInContext(code.replace('const AI_WAIT_MS = 50;', 'const AI_WAIT_MS = 5000;'), ctx2);
    const waiting2 = () => vm.runInContext('aiCalls.size', ctx2);
    mode = 'manual';
    const updateCtl = new AbortController();
    const updateCall = ctx2.geminiCall('更新', {}, undefined, updateCtl);
    const geoCall = ctx2.geminiCall('座標', {});
    assert.equal(waiting2(), 2);
    pending.find(p=>p.prompt==='座標').reply();          // 座標付けが先に終わっても
    assert.deepEqual(await geoCall, {reply:'座標'});
    assert.equal(waiting2(), 1, '記録の更新はまだ止められる');
    updateCtl.abort();                                     // 「待つのをやめる」
    await assert.rejects(updateCall, e => e._aiStopped);
    // ログアウトでは、待っているAI処理をすべて止める
    const update2 = ctx2.geminiCall('更新2', {}, undefined, new AbortController());
    const geo2 = ctx2.geminiCall('座標2', {});
    assert.equal(waiting2(), 2);
    vm.runInContext('aiCalls.forEach(c=>c.abort())', ctx2);
    await assert.rejects(update2, e => e._aiStopped);
    await assert.rejects(geo2, e => e._aiStopped);
    assert.equal(waiting2(), 0);
  }

  // 編集画面：AIが付けた種類（役職など）を選択肢に残し、保存中の二重送信を防ぐ
  {
    const els = {};
    let updates=0, resolveUpdate, timelines=0;
    const ctx = vm.createContext({
      $:s=>(els[s] ??= el()), esc:s=>String(s??'').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),
      commonsSearchUrl:()=>'#', editValues:()=>'', closeDetail(){}, openDetail(){}, validCoord:()=>null,
      norm:s=>String(s??'').trim(), safeHttpUrl:()=>true, alert(){}, loadTimeline(){ timelines++; },
      currentUid:'test-user', allItems:[], reviewItemId:null, renderReview(){},
      supa:{from:()=>({update:()=>({eq:()=>({eq:()=>({select:()=>({maybeSingle:()=>{
        updates++; return new Promise(resolve=>{ resolveUpdate=()=>resolve({data:{id:3,name:'項目'},error:null}); });
      }})})})})})}
    });
    vm.runInContext(slice('function openEdit(item){', 'let detailReturnFocus = null;'), ctx);
    ctx.openEdit({id:1, name:'奉行', type:'役職'});
    assert.match(els['#sheet'].innerHTML, /<option value="役職" selected>役職<\/option>/, '既存の種類を選んだ状態で開く');
    ctx.openEdit({id:2, name:'x', type:'<b>城</b>'});
    assert.doesNotMatch(els['#sheet'].innerHTML, /<b>城<\/b>/, '種類の文字をそのままHTMLにしない');
    ctx.openEdit({id:3, name:'x', type:'人物'});
    assert.equal((els['#sheet'].innerHTML.match(/<option/g)||[]).length, 10, '決まった種類なら選択肢は10個のまま');
    for(const id of ['#e-name','#e-aliases','#e-polities','#e-year','#e-lat','#e-lng','#e-portrait-image','#e-portrait-source','#e-portrait-credit','#e-portrait-license','#e-type','#e-theme','#e-region','#e-era']) (els[id] ??= el()).value='';
    els['#e-name'].value='項目';
    const first = els['#e-save'].onclick();
    const second = els['#e-save'].onclick();
    assert.equal(updates, 1, '保存中にもう一度押しても更新を増やさない');
    assert.equal(els['#e-save'].disabled, true, '保存中はボタンを無効化する');
    assert.equal(els['#e-save'].textContent, '保存しています…');
    resolveUpdate();
    await Promise.all([first, second]);
    assert.equal(timelines, 1, '成功後の読み直しも1回だけ行う');
    assert.equal(els['#e-save'].disabled, false, '保存後はボタンを戻す');
  }

  // ログイン状態：同じ人の再確認では読み直さず、ログアウト・切替では前の人の内容を消す
  {
    let handler, cleanups = 0, cleared = 0, view = 'record';
    const loaded = [];
    const els = {};
    const ctx = vm.createContext({
      $:s=>(els[s] ??= el()), localStorage:{setItem(){}},
      authScreen:{classList:{add(){}, remove(){}}},
      supa:{auth:{onAuthStateChange:cb=>{ handler = cb; }}},
      loadView(v){ loaded.push(v); }, activeView:()=>view, cleanupOldEntries(){ cleanups++; },
      aiCalls:new Set(), allItems:[{id:'a'}], factCounts:{a:1}, factTextsByItem:{a:'前の人の知識'}, itemCacheOwnerId:'u1',
      lastUpdate:{born:[],grew:[]}, focusMapItemId:null, reviewItemId:'a', searchQuery:'q',
      refreshItemNumbers(){}, updateFreshToggle(){ ctx.freshToggleUpdated = (ctx.freshToggleUpdated||0)+1; },
      hideResult(){}, closeDetail(){}, destroyMap(){}, updateSearchResult(){}
    });
    vm.runInContext('let currentUid = null;\n' + slice('// ログアウト・別アカウントへの切替時に、前の利用者の内容を', "$('#au-form').onsubmit"), ctx);
    const origClear = ctx.clearUserScopedState;
    ctx.clearUserScopedState = ()=>{ cleared++; origClear(); };
    vm.runInContext('clearUserScopedState = this.clearUserScopedState', ctx);
    const aiCtl = new AbortController();
    ctx.aiCalls.add(aiCtl);
    const session = id => ({user:{id, email:id+'@example.test'}});
    handler('INITIAL_SESSION', session('u1'));
    assert.deepEqual(loaded, ['record'], '開いているタブ（記録）を読み込む'); assert.equal(cleanups, 1);
    handler('SIGNED_IN', session('u1'));        // アプリに戻るたびに届く
    handler('TOKEN_REFRESHED', session('u1'));
    assert.equal(loaded.length, 1, '同じ利用者なら振り返りを選び直さない');
    assert.equal(cleared, 0);
    view = 'timeline';                          // 年表を開いたままログアウトする
    handler('SIGNED_OUT', null);
    assert.equal(cleared, 1, 'ログアウトで前の利用者の内容を消す');
    assert.equal(aiCtl.signal.aborted, true, '待っているAI処理を止める');
    assert.equal(vm.runInContext('allItems.length', ctx), 0);
    assert.equal(vm.runInContext('Object.keys(factTextsByItem).length', ctx), 0, '前の人の知識の文も消す');
    assert.equal(vm.runInContext('itemCacheOwnerId', ctx), null);
    assert.equal(vm.runInContext('lastUpdate', ctx), null);
    assert.equal(vm.runInContext('reviewItemId', ctx), null, '前の人の振り返りの項目を覚えたままにしない');
    assert.equal(ctx.freshToggleUpdated, 1, '「新着だけ」の件数を前の人のまま残さない');
    assert.equal(els['#who'].textContent, '');
    handler('SIGNED_IN', session('u2'));
    assert.deepEqual(loaded, ['record', 'timeline'], 'ログインし直したら、開いている年表を読み込む（空のままにしない）');
    vm.runInContext("allItems=[{id:'b'}]", ctx);
    view = 'settings';
    handler('SIGNED_IN', session('u3'));        // ログアウトを挟まない切替
    assert.equal(cleared, 2); assert.equal(vm.runInContext('allItems.length', ctx), 0);
    assert.deepEqual(loaded, ['record', 'timeline', 'settings'], '設定を開いていれば設定を読み込む');
  }
  console.log('PASS: retry notes stay with their operation, AI wait cancel/timeout stops only its own call, edit save is single-flight, login switch clears and reloads the open tab, same-user recheck does not reload');
})();
