import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzeCsv, localReview, countChangedCells } from '../src/lib/review-workflow.ts';
import { suggestCapitalization, capitalizationReviewCounts } from '../src/lib/capitalization.ts';
import { extractCandidates } from '../src/lib/semantic.ts';
import { createSemanticAnalyzer } from '../src/lib/semantic-budget.ts';

test('pending/rejected reviews reuse the upload analysis and immutable dataset',()=>{
  const data={headers:['id','company'],rows:[['1','IBM'],['2','ibm'],['3','International Business Machines']]};
  const analysis=analyzeCsv(data); const suggestions=suggestCapitalization(analysis.profile.capitalization);
  for(const decisions of [{},{[suggestions[0].id]:{status:'rejected'}}]){
    const review=localReview(data,analysis,suggestions,decisions);
    assert.strictEqual(review.data,data); assert.strictEqual(review.analysis,analysis);
    assert.equal(countChangedCells(data,review.data),0);
  }
});
test('review counts aggregate current groups only without counting unknown decisions',()=>{
  const data={headers:['value'],rows:[['One'],['one'],['Two'],['two'],['Three'],['three']]};
  const suggestions=suggestCapitalization(analyzeCsv(data).profile.capitalization);
  assert.deepEqual(capitalizationReviewCounts(suggestions,{[suggestions[0].id]:{status:'accepted',target:'One'},[suggestions[1].id]:{status:'rejected'},unknown:{status:'rejected'}}),{pending:1,accepted:1,rejected:1});
});
test('approved full-file edits rebuild analysis once, preserving originals and candidate frequencies',()=>{
  const data={headers:['id','company'],rows:Array.from({length:50000},(_,i)=>[String(i),i===49999?'ibm':'IBM'])};
  data.rows.forEach(Object.freeze); Object.freeze(data.rows);
  const analysis=analyzeCsv(data), suggestions=suggestCapitalization(analysis.profile.capitalization);
  const review=localReview(data,analysis,suggestions,{[suggestions[0].id]:{status:'accepted',target:'IBM'}});
  assert.equal(review.data.rows[49999][1],'IBM'); assert.equal(data.rows[49999][1],'ibm');
  assert.notStrictEqual(review.analysis,analysis);
  assert.strictEqual(review.data.rows[0],data.rows[0]);
  assert.equal(countChangedCells(data,review.data),1);
  assert.equal(review.analysis.index[1].get('IBM').length,50000);
  assert.equal(review.analysis.index[0],undefined); // no redundant ID index retained
});
test('changed-cell count skips shared wide rows and counts net values',()=>{
  const shared=new Proxy(['unchanged'],{get(target,key){if(key==='0')throw new Error('Shared cells must not be visited');return Reflect.get(target,key);}});
  const original={headers:['a','b'],rows:[shared,['a','b']]};
  assert.equal(countChangedCells(original,{headers:original.headers,rows:[shared,['a','B']]}),1);
  assert.equal(countChangedCells(original,{headers:original.headers,rows:[shared,['a','b']]}),0);
});
test('selective semantic indexing preserves candidate contents and order',()=>{
  const data={headers:['id','company','country'],rows:[['1','IBM','USA'],['2','International Business Machines','United States']]};
  const analysis=analyzeCsv(data);
  assert.deepEqual(extractCandidates(data.headers,analysis.index).columns.map(c=>c.context),['company','country']);
});
test('budget orchestration accepts an injected provider without loading SDK infrastructure',async()=>{
  const candidates={columns:[{columnId:'c0',context:'company',values:[{id:'v0',value:'IBM',count:1},{id:'v1',value:'International Business Machines',count:1}]}]};
  let calls=0;const analyze=createSemanticAnalyzer(async()=>{calls++;return {suggestions:[]};});
  const config={key:'dummy',model:'gemini-test',input:6000,output:2048,candidates:60,rpm:2,tpm:12000,rpd:20};
  await analyze(candidates,config);await analyze(candidates,config); assert.equal(calls,1);
});
