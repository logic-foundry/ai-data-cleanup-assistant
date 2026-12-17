import assert from 'node:assert/strict';
import test from 'node:test';
import Papa from 'papaparse';
import {profileCsv} from '../src/lib/profile.ts';
import {createDuplicateReview,decideDuplicate,duplicatePreviewRows} from '../src/lib/duplicates.ts';
import {prepareCsvExport} from '../src/lib/csv-export.ts';
const original={headers:['id','name'],rows:[['001','Tom'],['001',' tom '],['002','Ann'],['002','ANN'],['003','Other'],['','']]};
test('preview pages cover every retained row, including a partial final page',()=>{
  const review=createDuplicateReview(43,[]);
  assert.deepEqual(duplicatePreviewRows(review,20,0),Array.from({length:20},(_,i)=>i+1));
  assert.deepEqual(duplicatePreviewRows(review,20,20),Array.from({length:20},(_,i)=>i+21));
  assert.deepEqual(duplicatePreviewRows(review,20,40),[41,42,43]);
  assert.deepEqual(duplicatePreviewRows(review,20,43),[]);
  assert.deepEqual(duplicatePreviewRows(review,0,20),[]);
  for(const offset of [-1,0.5,NaN,Infinity,Number.MAX_SAFE_INTEGER+1]) assert.throws(()=>duplicatePreviewRows(review,20,offset),RangeError);
});

test('preview offsets count retained rows across blocks and duplicate undo',()=>{
  const group={rows:Array.from({length:513},(_,i)=>i+1),match:'exact'};
  const review=createDuplicateReview(550,[group]);
  decideDuplicate(review,group,'accepted');
  assert.deepEqual(duplicatePreviewRows(review,3,1),[514,515,516]);
  assert.deepEqual(duplicatePreviewRows(review,20,20),Array.from({length:18},(_,i)=>i+533));
  decideDuplicate(review,group);
  assert.deepEqual(duplicatePreviewRows(review,3,510),[511,512,513]);
});

test('late preview pages skip whole blocks instead of checking preceding rows',()=>{
  const review=createDuplicateReview(50000,[]);
  let checks=0;
  review.excluded.has=()=>{checks++;return false;};
  assert.deepEqual(duplicatePreviewRows(review,20,49980),Array.from({length:20},(_,i)=>i+49981));
  assert.ok(checks<=256);
});
function setup(data=original){const profile=profileCsv(data);return {profile,review:createDuplicateReview(data.rows.length,profile.duplicates)};}
test('keeps first current row including whitespace/case; excludes only copies across all columns',()=>{
  const snapshot=structuredClone(original); const {profile,review}=setup();
  decideDuplicate(review,profile.duplicates[0],'accepted');
  assert.deepEqual([...review.excluded],[2]);assert.deepEqual(duplicatePreviewRows(review,20),[1,3,4,5,6]);
  assert.deepEqual(original,snapshot);
  const exported=Papa.parse(prepareCsvExport(original,'sample.csv',false,review.excluded).text).data;
  assert.deepEqual(exported,[original.headers,...original.rows.filter((_,i)=>i!==1)]);
});
test('independent group acceptance, idempotence, rejection and review-again restore stable IDs',()=>{
  const {profile,review}=setup();const [a,b]=profile.duplicates;const set=review.excluded;
  decideDuplicate(review,a,'accepted');decideDuplicate(review,a,'accepted');decideDuplicate(review,b,'accepted');
  assert.strictEqual(review.excluded,set);assert.equal(review.excluded.size,2);
  decideDuplicate(review,a); assert.deepEqual([...review.excluded],[4]);
  decideDuplicate(review,a,'rejected');assert.deepEqual(duplicatePreviewRows(review,2),[1,2]);
  decideDuplicate(review,b,'rejected');assert.equal(review.excluded.size,0);
  assert.deepEqual(duplicatePreviewRows(review,20),[1,2,3,4,5,6]);
});
test('50,000 rows: decisions need only group IDs; preview skips dense excluded blocks',()=>{
  const data={headers:['value'],rows:Array.from({length:50000},(_,i)=>[i===49999?'Other':'same'])};
  const {profile,review}=setup(data);const references=data.rows.slice();
  decideDuplicate(review,profile.duplicates[0],'accepted');assert.equal(review.excluded.size,49998);
  let checks=0;const has=review.excluded.has.bind(review.excluded);review.excluded.has=id=>{checks++;return has(id);};
  assert.deepEqual(duplicatePreviewRows(review,20),[1,50000]);assert.ok(checks<=512,`visited ${checks} row IDs`);
  assert.ok(data.rows.every((row,i)=>row===references[i]));
  const exported=Papa.parse(prepareCsvExport(data,'large.csv',false,review.excluded).text).data;
  assert.deepEqual(exported,[['value'],['same'],['Other']]);
  decideDuplicate(review,profile.duplicates[0]);assert.equal(review.excluded.size,0);
});
test('different IDs and entirely blank rows are preserved; empty groups and invalid preview sizes',()=>{
  const data={headers:['id','value'],rows:[['1','same'],['2','same'],['',''],['','']]};
  const {profile,review}=setup(data);assert.equal(profile.duplicates.length,0);
  assert.deepEqual(duplicatePreviewRows(review,0),[]);assert.throws(()=>duplicatePreviewRows(review,-1));
  assert.deepEqual(duplicatePreviewRows(createDuplicateReview(0,[]),20),[]);
});
test('changed cell data starts a fresh review and stale groups cannot be applied',()=>{
  const {profile,review}=setup();decideDuplicate(review,profile.duplicates[0],'accepted');
  const fresh=setup().review;assert.equal(fresh.excluded.size,0);
  assert.throws(()=>decideDuplicate(fresh,profile.duplicates[0],'accepted'),/stale/);
});
test('spreadsheet protection counts only retained cells; original export behavior remains available',()=>{
  const data={headers:['value'],rows:[['=SUM(A1)'],['=SUM(A1)'],['safe']]};
  const {profile,review}=setup(data);decideDuplicate(review,profile.duplicates[0],'accepted');
  assert.equal(prepareCsvExport(data,'test.csv',true,review.excluded).protectedCells,1);
  assert.equal(prepareCsvExport(data,'test.csv',true).protectedCells,2);
});
