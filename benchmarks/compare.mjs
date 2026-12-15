// Paired comparison against source snapshots in tmp/refactor-baseline.
import {performance} from 'node:perf_hooks';
import {writeFileSync} from 'node:fs';
import {profileCsv as beforeProfile} from '../tmp/refactor-baseline/profile.ts';
import {applyCapitalizationDecisions as beforeApply} from '../tmp/refactor-baseline/capitalization.ts';
import {profileCsv} from '../src/lib/profile.ts';
import {applyCapitalizationDecisions, suggestCapitalization} from '../src/lib/capitalization.ts';
import {analyzeCsv,localReview,countChangedCells} from '../src/lib/review-workflow.ts';
const results=[];
function paired(before,after){
  before();after();const samples=[[],[]];
  for(let i=0;i<5;i++)for(const which of i%2?[1,0]:[0,1]){
    global.gc?.();const start=performance.now();[before,after][which]();samples[which].push(performance.now()-start);
  }
  return samples.map(s=>+s.sort((a,b)=>a-b)[2].toFixed(2));
}
for(const rows of [4000,10000,50000])for(const columns of [10,50]){
  const data={headers:['id','company',...Array.from({length:columns-2},(_,i)=>`column${i}`)],rows:Array.from({length:rows},(_,i)=>[String(i),'IBM',...Array.from({length:columns-2},(_,c)=>`value${c}-${i%100}`)])};
  data.rows[rows-1][1]='ibm';
  const suggestions=suggestCapitalization(beforeProfile(data).capitalization);
  const decisions=Object.fromEntries(suggestions.map(s=>[s.id,{status:'accepted',target:s.recommendedValue}]));
  const working=applyCapitalizationDecisions(data,suggestions,decisions);
  const measured={rows,columns,
    profileMs:paired(()=>beforeProfile(data,[]),()=>profileCsv(data,[])),
    initialReviewMs:paired(()=>{beforeProfile(data);beforeProfile(beforeApply(data,suggestions,{}),[]);},()=>{const a=analyzeCsv(data);localReview(data,a,suggestions,{});}),
    changedCountMs:paired(()=>{let n=0;working.rows.forEach((r,i)=>r.forEach((v,c)=>{if(v!==data.rows[i][c])n++;}));return n;},()=>countChangedCells(data,working)),
  };results.push(measured);console.log(JSON.stringify(measured));
}
writeFileSync('tmp/refactor-paired.json',JSON.stringify({node:process.version,samples:5,results},null,2));
