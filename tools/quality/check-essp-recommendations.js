'use strict';
// Loads the actual HF request and store modules without accessing any browser session.
// Node 18+. Use --live only for an explicitly authorized deployment smoke test.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert').strict;
const babel = require('babel-core');
const live = process.argv.includes('--live');
const root = path.resolve(__dirname, '../..');
function load(file, deps, globals) {
  const body = babel.transform(fs.readFileSync(path.join(root, file), 'utf8'), { babelrc: false, filename: file }).code;
  const mod = { exports: {} };
  const env = Object.assign({ module: mod, exports: mod.exports, console, setTimeout, clearTimeout, require(name) {
    return Object.prototype.hasOwnProperty.call(deps, name) ? deps[name] : require(name);
  } }, globals || {});
  vm.runInNewContext(body, env, { filename: file });
  return mod.exports.default || mod.exports;
}
const settings = load('src/config.js', {});
const demo = live ? process.env.GALAXY_SMOKE_USERNAME : 'fixture-user';
if (!demo) throw new Error('Set GALAXY_SMOKE_USERNAME to a known public test profile.');
const fixture = ['owner/repo-a', 'other/repo-b', 'third/repo-c'];
let mode = 'normal', original = [], pointed = null, requested = 0, fallback = 0;
const endpoint = 'https://ai-supplychain.x-lab.info/recommend';
class Transport {
  constructor() { this.headers={}; this.stopped=false; }
  open(method, url) { assert.equal(method, 'POST'); assert.equal(url, endpoint); this.url=url; }
  setRequestHeader(k,v) { this.headers[k]=v; }
  abort() { this.stopped=true; }
  send(body) {
    const request = JSON.parse(body);
    assert.deepEqual(request, {username: demo, limit: 16});
    assert.deepEqual(this.headers, {'Content-Type':'application/json'});
    requested++;
    if (mode==='timeout') return;
    const send = (status, rows) => {
      if (this.stopped) return;
      this.status=status; this.responseText=JSON.stringify({recommendations: rows});
      this.readyState=4; this.onreadystatechange();
    };
    if (mode==='failure') return setTimeout(()=>send(503,[]),1);
    if (mode==='empty') return setTimeout(()=>send(200,[]),1);
    if (mode==='later') return setTimeout(()=>send(200,original),30);
    if (mode==='duplicates') return setTimeout(()=>send(200,[original[0],original[0],demo+'/own-model','bad/c/d','absent/model',original[1]]),1);
    if(!live) { original=fixture; return setTimeout(()=>send(200,original),1); }
    fetch(this.url,{method:'POST',body,headers:this.headers}).then(async res=>{
      assert.equal(res.status,200);
      assert.equal(res.headers.get('x-galaxy-recommender'),'ESSP-hf1');
      original=(await res.json()).recommendations;
      assert.equal(original.length,16);
      send(res.status, original);
    }).catch(e=>{console.error(e);this.onerror();});
  }
}
const client = load('src/galaxy/service/hfApiClient.js', {'../../config.js':settings},{XMLHttpRequest:Transport});
const classify = load('src/galaxy/utils/hfDomainClassifier.js', {});
async function exercise() {
  const labels=live?await (await fetch('https://ai-supplychain.x-lab.info/api/my_model_galaxy/v1_updated_links/labels.json')).json():fixture;
  const hits=new Map(labels.map((label,id)=>[label,id]));
  hits.set(demo+'/own-model',labels.length);
  const events=new Proxy({}, {get:(o,k)=>k==="__esModule"?false:o[k]||(o[k]={on(){},fire(v){if(k==='selectNode')pointed=v;}})});
  const graph={
    getNodeInfo:()=>({in:1,out:2}),getRawData:()=>({labels}),
    getNodeData:(i)=>({author:i===labels.length?demo:labels[i].split('/')[0],tags:['transformers'],likes:1})
  };
  // The authentication boundary is a deterministic fixture. Only the username goes to the actual API.
  client.verifyAccessToken=async()=>({username:demo,authMethod:'fixture'});
  client.fetchTrendingModels=async()=>[];
  client.fetchUserHfActivity=async()=>[];
  const store=load('src/galaxy/store/hfAccountStore.js',{
    '../service/appEvents.js':events, '../service/hfApiClient.js':client,
    '../utils/hfDomainClassifier.js':classify,
    '../service/recommendationEngine.js':{computeRecommendations(){fallback++;return [{name:'fallback/model'}];}},
    './sceneStore.js':{getGraph:()=>graph,getNodeIdByModelId:k=>hits.get(k)}
  });
  assert.equal(await store.loginWithToken('test-only-no-credentials'),true);
  const items=await store.syncRecommendations();
  assert.equal(requested,1);assert.equal(fallback,0);
  assert.equal(items.length,live?16:3);
  assert.equal(new Set(original.map(x=>x.toLowerCase())).size,original.length);
  assert.deepEqual(Array.from(items,i=>i.name),original);
  for (const item of items) {
    assert(item.inGalaxy && item.nodeId>=0);
    assert.equal(labels[item.nodeId],item.name);
    assert.equal(item.hfUrl,'https://huggingface.co/'+item.name);
    if (store.jumpToRecommendedItem) {
      assert(store.jumpToRecommendedItem(item));assert.equal(pointed,item.nodeId);
    }
  }
  mode='duplicates';
  const dedup=await store.refreshRecommendations(true);
  assert.deepEqual(Array.from(dedup,i=>i.name),original.slice(0,2));
  for(mode of ['failure','empty','timeout']) {
    const result=await store.refreshRecommendations(true);
    assert.equal(result[0].name,'fallback/model');
  }
  assert.equal(fallback,3);
  mode='later';const late=store.refreshRecommendations(true);store.logout();await late;
  assert.equal(store.getState().recommendations.length,0);
  console.log('PASS',JSON.stringify({live,models:items.length,labels:labels.length,ordered:true,nodeSelection:pointed!==null,offlineCases:fallback,staleResponseIgnored:true}));
}
exercise().catch(e=>{console.error(e);process.exitCode=1;});
