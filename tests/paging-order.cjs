// ページ送りで全件を取るとき、並びが一意でないと、同じ値の行がページの境目で重複・欠落しうる
// （PostgreSQLでは、LIMIT/OFFSETの組み合わせごとに同じ値の行の順番が変わりうる）。
// fetchAllRows は指定した並びの最後に必ず id を加え、書き出しで知識を取りこぼさないことを確かめる。
const {readFileSync} = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const html = readFileSync('index.html', 'utf8');
const code = html.slice(html.indexOf('const sleep ='), html.indexOf('/* ---------- 下書き自動保存'));

// 同じ値の行の順番を、ページ（OFFSET）ごとに変えて返す偽のデータベース
function makeSupa(rows, requests){
  return {from(){
    const orders = [];
    let range;
    const q = {
      select(){ return q; }, eq(){ return q; }, in(){ return q; },
      order(col, {ascending=true}={}){ orders.push([col, ascending]); return q; },
      range(from, to){ range = [from, to]; return q; },
      then(res, rej){
        requests.push(orders.map(([c,a])=>`${c}.${a?'asc':'desc'}`).join(','));
        const seed = range[0] + 7;
        const tieBreak = r => ((r.id * 2654435761 + seed * 40503) >>> 0) % 1000003;   // ページごとに変わる順番
        const sorted = [...rows].sort((x, y)=>{
          for(const [c, asc] of orders){
            if(x[c] < y[c]) return asc ? -1 : 1;
            if(x[c] > y[c]) return asc ? 1 : -1;
          }
          return tieBreak(x) - tieBreak(y);
        });
        return Promise.resolve({data:sorted.slice(range[0], range[1]+1), error:null}).then(res, rej);
      }
    };
    return q;
  }};
}

(async()=>{
  // 3日間に2500件の知識（同じ追加日が多い）
  const facts = Array.from({length:2500}, (_, k)=>({id:k+1, added_date:`2026-10-0${1+(k%3)}`, fact_text:`知識${k+1}`}));
  const requests = [];
  const ctx = vm.createContext({setTimeout, clearTimeout, Promise, Error, AbortController, console:{error(){}}, $:()=>({}),
    supa:makeSupa(facts, requests)});
  vm.runInContext(code, ctx);

  // 書き出しと同じ並び（追加日）で全件を取る
  const got = await ctx.fetchAllRows('hist_facts', '*', q=>q.order('added_date',{ascending:true}));
  assert.ok(requests.every(r=>r==='added_date.asc,id.asc'), '並びの最後に id を加える: '+requests[0]);
  assert.equal(got.length, 2500);
  assert.equal(new Set(got.map(f=>f.id)).size, 2500, '重複も欠落もない');

  // 並びを指定しないときも id で並べる
  requests.length = 0;
  await ctx.fetchAllRows('hist_items', 'id');
  assert.deepEqual([...new Set(requests)], ['id.asc']);

  // 参考：id を加えないと、この偽のデータベースでは重複・欠落が起きる（テスト自体が意味を持つことの確認）
  let all = [];
  for(let from=0; ; from+=1000){
    const q = makeSupa(facts, []).from().select('*').order('added_date',{ascending:true}).range(from, from+999);
    const {data} = await q;
    all = all.concat(data);
    if(data.length < 1000) break;
  }
  assert.ok(new Set(all.map(f=>f.id)).size < 2500, '追加日だけの並びでは取りこぼしが起きうる');

  // 重複確認の記録さがしも、日時と id で並べる
  assert.match(html, /\.order\('created_at',\{ascending:false\}\)\.order\('id',\{ascending:false\}\)\.range\(/);
  console.log('PASS: paged fetches always end the order with id, so rows with the same date are neither duplicated nor dropped');
})().catch(e=>{ console.error(e); process.exitCode = 1; });
