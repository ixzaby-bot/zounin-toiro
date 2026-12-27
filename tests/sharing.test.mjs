import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {shareText,sharePayload,intentUrl,publicUrl} from '../js/sharing.js';

const best={recipe:{prefecture:'京都府',name:'白味噌の雑煮'},percent:86};
test('X intent preserves real names, percent, newlines, hashtags and canonical URL',()=>{
  const text=shareText({best});
  const url=new URL(intentUrl(text));
  assert.equal(url.pathname,'/intent/tweet');
  assert.match(text,/\n【京都府・白味噌の雑煮】と一致度86％！/);
  assert.match(text,/#雑煮ン十色 #うちのお雑煮/);
  assert.equal(url.searchParams.get('text'),text);
  assert.equal(url.searchParams.get('url'),publicUrl);
  assert.equal(url.hash,'');
});
test('reference scores take precedence over original and regional verdicts',()=>{
  assert.match(shareText({best,original:true}),/オリジナル雑煮/);
  for(const flag of ['insufficient','limitedPerfect'])
    assert.doesNotMatch(shareText({best:{...best,[flag]:true},original:true}),/京都|％|オリジナル/);
  assert.doesNotMatch(shareText(),/undefined|一致度/);
});
test('postcard hashtag follows year without disclosing custom text',()=>{
  assert.match(shareText({year:'２０２８年'}),/#2028年/);
  for(const year of ['', '家族の名前', '2027年 自宅'])
    assert.doesNotMatch(shareText({year}),/家族|自宅|#\d/);
});
test('native sharing prefers PNG and supports files-only or unsupported browsers',()=>{
  const file=new File(['sample'],'sample.png',{type:'image/png'});
  const api={share(){},canShare:()=>true};
  assert.deepEqual(sharePayload(api,file,'文'),{files:[file],text:'文\n\n'+publicUrl});
  api.canShare=data=>!data.text;
  assert.deepEqual(sharePayload(api,file,'文'),{files:[file]});
  assert.equal(sharePayload({},file,'文'),null);
  api.canShare=()=>false;
  assert.equal(sharePayload(api,file,'文'),null);
});
test('social metadata points to bundled 1200x630 artwork',()=>{
  const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  for(const key of ['og:title','og:description','og:image','og:url','og:type','twitter:title','twitter:description','twitter:image','twitter:card'])
    assert.ok(html.includes('"'+key+'" content="'));
  assert.equal(html.split(publicUrl+'assets/title/ogp.png').length,3);
  const image=readFileSync(new URL('../assets/title/ogp.png',import.meta.url));
  assert.deepEqual([image.readUInt32BE(16),image.readUInt32BE(20)],[1200,630]);
});

test('both screens use a single native share action alongside save',()=>{
  const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  assert.equal(html.match(/class="share-image"/g).length,1);
  assert.doesNotMatch(html,/class="share-x"/);
  assert.match(html,/class="open-x"/);
  assert.doesNotMatch(html,/class="share-hint"/);
  assert.match(html,/<details class="x-web" hidden>/);
  assert.match(html,/<details class="share-draft" hidden>/);
  for(const id of ['bowl-share','card-share','png','postcard-save'])assert.ok(html.includes('id="'+id+'"'));
});

test('ingredient requests use a respondent link and editable X intent without auto-posting',()=>{
  const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  const main=readFileSync(new URL('../js/main.js',import.meta.url),'utf8');
  assert.match(main,/https:\/\/docs\.google\.com\/forms\/d\/e\/[\w-]+\/viewform/);
  assert.doesNotMatch(main+html,/request-preview|forms\/d\/[^']+\/preview/);
  assert.equal(html.match(/class="request-open"/g).length,2);
  for(const id of ['request-form','request-x']) assert.ok(html.includes('id="'+id+'" target="_blank" rel="noopener noreferrer"'));
  assert.ok(main.includes('#雑煮ン十色 #具材リクエスト'));
});
