import assert from 'node:assert/strict';
import test from 'node:test';
import { z } from 'zod';
import { profileCsv } from '../src/lib/profile.ts';
import { applyCapitalizationDecisions, suggestCapitalization } from '../src/lib/capitalization.ts';
import { extractCandidates, validateCandidates, validateResult, responseSchema, semanticCorrections } from '../src/lib/semantic.ts';
import { createSemanticService, semanticConfig } from '../src/lib/semantic-service.ts';
import { prepareCsvExport } from '../src/lib/csv-export.ts';
import { POST } from '../src/app/api/semantic/route.ts';
const data = { headers:['company','email'], rows:[['IBM','a@example.com'],['International Business Machines','b@example.com'],['IBM','c@example.com']] };
function candidatesFor(data) { const index=[]; profileCsv(data,index); return { index, candidates:extractCandidates(data.headers,index) }; }
const { candidates } = candidatesFor(data);
const rule = { type:'semantic_normalization',columnId:'c0',variantIds:['v0'],targetId:'v1',reason:'Established organization abbreviation.' };
const result = {suggestions:[rule]};
const config = {key:'test',model:'gemini-3.5-flash-lite',input:6000,output:2048,candidates:60,rpm:2,tpm:12000,rpd:20};
test('candidate extraction reuses row indexes, excludes contact data and retains dissimilar aliases',()=>{
  const {index,candidates}=candidatesFor(data);
  assert.deepEqual(candidates.columns[0].values.map(v=>v.value),['IBM','International Business Machines']);
  assert.equal(candidates.columns.length,1);
  assert.equal(JSON.stringify(candidates).includes('rows'),false);
  assert.deepEqual(index[0].get('IBM'),[1,3]);
  assert.deepEqual(validateCandidates(candidates),candidates);
  assert.throws(()=>validateCandidates({columns:[{...candidates.columns[0],context:'email'}]}));
  assert.throws(()=>validateCandidates({columns:[{...candidates.columns[0],values:[{id:'v0',value:'a@example.com',count:1},{id:'v1',value:'safe',count:1}]}]}));
});
test('candidate metadata reflects approved deterministic corrections',()=>{
  const input={headers:['company'],rows:[['IBM'],['ibm'],['International Business Machines']]};
  const suggestions=suggestCapitalization(profileCsv(input).capitalization);
  const working=applyCapitalizationDecisions(input,suggestions,{[suggestions[0].id]:{status:'accepted',target:'IBM'}});
  assert.equal(candidatesFor(working).candidates.columns[0].values[0].count,2);
});
test('Zod schema and local ownership validation reject invented/conflicting mappings',()=>{
  assert.equal(z.toJSONSchema(responseSchema).type,'object');
  assert.deepEqual(validateResult(result,candidates),result);
  for(const invalid of [null,{}, {suggestions:[{...rule,type:'missing'}]}, {suggestions:[{...rule,columnId:'c1'}]}, {suggestions:[{...rule,targetId:'unknown'}]}, {suggestions:[{...rule,variantIds:['v0','v0']}]}, {suggestions:[rule,rule]}, {suggestions:[rule,{...rule,variantIds:['v1'],targetId:'v0'}]}]) assert.throws(()=>validateResult(invalid,candidates));
  assert.deepEqual(validateResult({suggestions:[]},candidates),{suggestions:[]});
});
test('large full-dataset acceptance streams corrections; rejection and reversal preserve original and export',()=>{
  const input={headers:['company'],rows:Array.from({length:5000},(_,i)=>[i===4999?'International Business Machines':'IBM'])};
  input.rows.forEach(Object.freeze); Object.freeze(input.rows);
  const {index,candidates}=candidatesFor(input);
  const edits=semanticCorrections(candidates,result,index,[0]);
  assert.strictEqual(edits.suggestions[0].variants[1].rows,index[0].get('IBM'));
  const working=applyCapitalizationDecisions(input,edits.suggestions,edits.decisions);
  assert.equal(working.rows[4998][0],'International Business Machines');
  assert.equal(input.rows[4998][0],'IBM');
  assert.strictEqual(working.rows[4999],input.rows[4999]);
  const rejected=semanticCorrections(candidates,result,index,[]);
  assert.equal(applyCapitalizationDecisions(input,rejected.suggestions,rejected.decisions).rows[0][0],'IBM');
  assert.ok(prepareCsvExport(working,'review.csv',false).text.includes('International Business Machines'));
  assert.throws(()=>semanticCorrections(candidates,result,[],[0]));
});
test('validated cache suppresses regeneration and expires',async()=>{
  let calls=0,now=0;
  const service=createSemanticService(async()=>{calls++;return result;},()=>now);
  await service(candidates,config); await service(candidates,config);
  assert.equal(calls,1);
  now=3600001; await service(candidates,config); assert.equal(calls,2);
  await assert.rejects(service(candidates,{...config,input:1}),/limit/);
});
test('ambiguous aliases may return empty; malformed outputs are not cached',async()=>{
  const ambiguous=candidatesFor({headers:['brand'],rows:[['Apple'],['Apple Records'],['Apple Inc.']]}).candidates;
  assert.deepEqual(await createSemanticService(async()=>({suggestions:[]}))(ambiguous,config),{suggestions:[]});
  let calls=0; const service=createSemanticService(async()=>{calls++;return {};});
  await assert.rejects(service(candidates,config)); await assert.rejects(service(candidates,config)); assert.equal(calls,2);
});
test('quota, local budgets, concurrency and bounded recoverable retries',async()=>{
  let calls=0;
  const quota=createSemanticService(async()=>{calls++;throw {status:429};});
  await assert.rejects(quota(candidates,config),/quota/); assert.equal(calls,1);
  const retry=createSemanticService(async()=>{if(++calls===2) throw {status:503}; return result;},Date.now,async()=>{});
  await retry(candidates,config); assert.equal(calls,3);
  for(const limits of [{rpm:1},{rpd:1},{tpm:1}]) {
    const service=createSemanticService(async()=>{throw {status:503};},Date.now,async()=>{});
    await assert.rejects(service(candidates,{...config,...limits}),/budget/);
  }
  let resolve; const service=createSemanticService(()=>new Promise(r=>{resolve=r;}));
  const pending=service(candidates,config);
  await assert.rejects(service(candidates,config),/running/);
  resolve(result); await pending;
});
test('feature disabled without operator eligibility and restricted to configured Flash-Lite',()=>{
  assert.throws(()=>semanticConfig({}),/disabled/);
  assert.throws(()=>semanticConfig({SEMANTIC_ENABLED:'true',SEMANTIC_ELIGIBLE:'true',GEMINI_API_KEY:'test',GEMINI_MODEL:'paid-pro'}),/Flash-Lite/);
});
test('HTTP boundary fails closed for eligibility, origin, regions, oversized and malformed candidates',async()=>{
  const names=['SEMANTIC_ENABLED','SEMANTIC_ELIGIBLE','GEMINI_API_KEY','GEMINI_MODEL','VERCEL','SEMANTIC_ALLOWED_COUNTRIES'];
  const old=names.map(name=>process.env[name]);
  const request=(body,origin='http://localhost:3047',country='BR')=>new Request('http://localhost:3047/api/semantic',{method:'POST',headers:{'Content-Type':'application/json',origin,'x-vercel-ip-country':country},body:typeof body==='string'?body:JSON.stringify(body)});
  try {
    process.env.SEMANTIC_ENABLED='false';
    assert.equal((await POST(request(candidates))).status,503);
    assert.equal((await POST(request(candidates,'https://other.example'))).status,403);
    process.env.SEMANTIC_ENABLED='true';process.env.SEMANTIC_ELIGIBLE='true';process.env.GEMINI_API_KEY='test';process.env.GEMINI_MODEL=config.model;
    process.env.VERCEL='1';process.env.SEMANTIC_ALLOWED_COUNTRIES='BR,GB';
    assert.equal((await POST(request(candidates,undefined,'GB'))).status,403);
    assert.equal((await POST(request(candidates,undefined,''))).status,403);
    assert.equal((await POST(request('x'.repeat(24001)))).status,413);
    assert.equal((await POST(request({columns:[]}))).status,400);
  } finally { names.forEach((name,i)=>{if(old[i]===undefined)delete process.env[name];else process.env[name]=old[i];}); }
});
