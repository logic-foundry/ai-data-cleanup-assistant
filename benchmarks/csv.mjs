// Run with node --expose-gc benchmarks/csv.mjs [--baseline]. No AI/network requests.
import { performance } from 'node:perf_hooks';
import Papa from 'papaparse';
const baseline = process.argv.includes('--baseline');
const root = baseline ? '../tmp/refactor-baseline/' : '../src/lib/';
const { profileCsv } = await import(root + 'profile.ts');
const { applyCapitalizationDecisions, suggestCapitalization } = await import(root + 'capitalization.ts');
const { extractCandidates } = await import(root + 'semantic.ts');
const { prepareCsvExport } = await import(root + 'csv-export.ts');
const workflow = baseline ? null : await import('../src/lib/review-workflow.ts');
function measure(run) {
  run();
  const samples = [];
  for (let i = 0; i < 3; i++) {
    global.gc?.();
    const start = performance.now();
    run();
    samples.push(performance.now() - start);
  }
  return +samples.sort((a,b)=>a-b)[1].toFixed(2);
}
const results=[];
for (const count of [4000,10000,50000]) {
  for (const width of [10,50]) {
    const data = { headers: ['id','company',...Array.from({length:width-2},(_,i)=>`column${i}`)], rows: Array.from({length:count},(_,i)=>[String(i),'IBM',...Array.from({length:width-2},(_,c)=>`value${c}-${i%100}`)]) };
    data.rows[count-1][1]='ibm';
    const index=[]; const profile=profileCsv(data,index);
    const suggestions=suggestCapitalization(profile.capitalization);
    const decisions=Object.fromEntries(suggestions.map(s=>[s.id,{status:'accepted',target:s.recommendedValue}]));
    const working=applyCapitalizationDecisions(data,suggestions,decisions);
    const rawCsv=Papa.unparse([data.headers,...data.rows]);
    const fullCount=()=>{let n=0;working.rows.forEach((r,i)=>r.forEach((v,c)=>{if(v!==data.rows[i][c])n++;}));return n;};
    results.push({rows:count,columns:width,
      rawParseMs:measure(()=>Papa.parse(rawCsv,{dynamicTyping:false})),
      profileMs:measure(()=>profileCsv(data,[])),
      initialReviewMs:measure(()=>{
        if(workflow){const analysis=workflow.analyzeCsv(data);workflow.localReview(data,analysis,suggestions,{});}
        else {profileCsv(data);const current=applyCapitalizationDecisions(data,suggestions,{});profileCsv(current,[]);}
      }),
      sparseApplyMs:measure(()=>applyCapitalizationDecisions(data,suggestions,decisions)),
      changedCountMs:measure(()=>workflow?workflow.countChangedCells(data,working):fullCount()),
      candidatesMs:measure(()=>extractCandidates(data.headers,index)),
      exportMs:measure(()=>prepareCsvExport(working,'benchmark.csv')),
    });
  }
}
console.log(JSON.stringify({baseline,node:process.version,samples:3,results},null,2));
