// 起動に必要なライブラリと、手元の確認用サーバーの設定を確かめる
const {readFileSync} = require('node:fs');
const assert = require('node:assert/strict');

const html = readFileSync('index.html', 'utf8');
// jsDelivr が自動生成する .min.js は作り直されるとハッシュが合わず、アプリが起動しなくなる。
// パッケージに入っている supabase.js を、版を固定して integrity 付きで読み込む。
const tag = html.match(/<script src="https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js@[^"]+"[^>]*><\/script>/);
assert.ok(tag, 'Supabaseのライブラリを読み込んでいる');
assert.match(tag[0], /@supabase\/supabase-js@\d+\.\d+\.\d+\/dist\/umd\/supabase\.js"/, '版を固定し、パッケージ内のファイルを指定する');
assert.doesNotMatch(tag[0], /\.min\.js/, '自動生成の .min.js を使わない');
assert.match(tag[0], /integrity="sha384-[A-Za-z0-9+/=]{64}"/, 'integrity で改ざんを検知する');
assert.match(tag[0], /crossorigin="anonymous"/);

// 確認用サーバーは、このPCからだけ開けるようにする（同じWi-Fiの他の機器から .git などを取らせない）
const launch = JSON.parse(readFileSync('.claude/launch.json', 'utf8'));
for(const c of launch.configurations){
  if(c.runtimeExecutable==='python3' && c.runtimeArgs.includes('http.server')){
    const i = c.runtimeArgs.indexOf('--bind');
    assert.ok(i>=0 && c.runtimeArgs[i+1]==='127.0.0.1', `${c.name} は 127.0.0.1 だけで待ち受ける`);
  }
}
console.log('PASS: Supabase library is a pinned package file with SRI, and the local preview server listens only on 127.0.0.1');
