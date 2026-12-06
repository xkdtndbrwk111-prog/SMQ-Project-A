import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const src=readFileSync('UsageRollupU3S.gs','utf8');
const sha=s=>createHash('sha256').update(s,'utf8').digest('hex');
const f=new Function('Utilities',src+'\nreturn {snapshot:smqUsageBuildRawSnapshotU3S_,verify:smqUsageVerifyGenerationU3S_,ensure:smqUsageEnsureSheetU3S_,next:smqUsageNextGenerationSeqU3S_,headers:SMQ_USAGE_TOTALS_HEADERS_U3S};')({
 computeDigest:(_,s)=>Array.from(createHash('sha256').update(s,'utf8').digest()),DigestAlgorithm:{SHA_256:1},Charset:{UTF_8:1}
});
const row=(id,team,ids,rev)=>[id,'2026-12-05T01:00:00Z','2026-12-05',team===1?'SOLO':'TEAM','PUBLIC','5','수학','',ids.join(' + '),String(ids.length),String(team),ids.join('|'),'APPROVED:'+rev,'A1',JSON.stringify(ids.map(id=>'1. '+id))];
const sheet=rows=>({getLastRow:()=>rows.length+1,getLastColumn:()=>15,getRange:()=>({getValues:()=>rows,getDisplayValues:()=>rows})});
test('actual SHA-256, seven-team count, multiple selections and stable IDs across source revisions',()=>{
 const rows=[row('a',7,['math5-s2-u4'],'a'.repeat(12)),row('b',2,['math5-s2-u4','math5-s2-u5'],'b'.repeat(12)),row('c',1,['math5-s2-u5'],'b'.repeat(12))];
 const s=f.snapshot(sheet(rows),'2026-12-05',4);
 assert.equal(s.sourceEventCount,3);assert.equal(s.sourceLegacyEventCount,0);
 assert.equal(s.totals.team7Count,1);assert.equal(s.totals.team2Count,1);
 assert.equal(s.totals.teamCount,2);assert.equal(s.sourceEventIdDigest,sha('["a","b","c"]'));
 assert.match(s.sourceContentDigest,/^[a-f0-9]{64}$/);
 assert.equal(s.sourceContentDigest,f.snapshot(sheet(rows.slice().reverse()),'2026-12-05',4).sourceContentDigest);
 assert.equal(s.dimensions.filter(d=>d.dimension==='CARTRIDGE').reduce((n,d)=>n+d.count,0),4);
 const t=s.totals;
 const totals=[['2026-12-05',1,'g','U3S1_ROLLUP_V1',t.eventCount,t.soloCount,t.teamCount,t.team2Count,t.team3Count,t.team4Count,t.team5Count,t.team6Count,'created',t.team7Count]];
 const dims=s.dimensions.map(d=>['2026-12-05',1,'g','U3S1_ROLLUP_V1',d.dimension,d.dimensionKey,d.displayLabel,d.count,'created']);
 assert.ok(f.verify(sheet(totals),sheet(dims),'2026-12-05','g',s).ok);
 totals[0][13]=0;assert.equal(f.verify(sheet(totals),sheet(dims),'2026-12-05','g',s).ok,false);
});
test('legacy totals header upgraded without shifting createdAt; refuses occupied N',()=>{
 const mock=(occupied)=>{const headers=f.headers.slice(0,13);const writes=[];const sh={getLastRow:()=>2,getLastColumn:()=>13,getRange:(r,c,n,w)=>({getDisplayValues:()=>r===1?[headers]:[[occupied]],setValue:v=>{headers[c-1]=v;writes.push([r,c,v]);}})};return {ss:{getSheetByName:()=>sh},headers,writes}};
 const a=mock('');f.ensure(a.ss,'USAGE_DAILY_TOTALS',f.headers);assert.equal(a.headers[12],'createdAt');assert.deepEqual(a.writes,[[1,14,'team7Count']]);
 const b=mock('not empty');assert.throws(()=>f.ensure(b.ss,'USAGE_DAILY_TOTALS',f.headers),/TEAM7_COLUMN_OCCUPIED/);assert.equal(b.writes.length,0);
});

test('generation reservation skips orphan totals and dimension rows after manifest loss',()=>{
 const rowsSheet=rows=>({getLastRow:()=>rows.length+1,getRange:()=>({getValues:()=>rows})});
 const empty=rowsSheet([]),date='2026-12-05';
 const orphanDim=rowsSheet([[date,1,'20261205-g000001']]);
 assert.equal(f.next(empty,date,empty,orphanDim),2);
 const orphanTotals=rowsSheet([[date,4,'20261205-g000004']]);
 const manifest=rowsSheet([[date,2,'20261205-g000002'],['2026-12-04',999,'20261204-g000999']]);
 assert.equal(f.next(manifest,date,orphanTotals,orphanDim),5);
 const idAhead=rowsSheet([[date,1,'20261205-g000008']]);
 assert.equal(f.next(manifest,date,orphanTotals,idAhead),9);
 const malformed=rowsSheet([[date,2,'20261205-gbad']]);
 assert.throws(()=>f.next(empty,date,empty,malformed),/GENERATION_ID_INVALID/);
});
