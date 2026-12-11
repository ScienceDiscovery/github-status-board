import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../static/app.js',import.meta.url),'utf8');
const start=source.indexOf('  function hbExtractBackendData('),end=source.indexOf('  function hbDemoOverlay(',start);
const extract=new Function('summaryColumn','beijingParts','scoreDay',source.slice(start,end)+';return hbExtractBackendData;')(
 (t,l,f)=>t.columns?.find(c=>c.label?.toLowerCase()===l.toLowerCase())?.key||f,
 s=>({day:String(s||'').slice(0,10)}),s=>String(s||'').slice(0,10));
const table=(run,day,group,rows,branch='main')=>({run_id:run,created_at:day,branch,table:{group:{key:group},rows}});
test('latest Nightly retains Release DA scores, history and branch isolation',()=>{
 const release=table(1,'2026-12-09','release',[{case:'da-1-1',score:'83',status:'passed'}]);
 const daily=table(2,'2026-12-10','daily',[{case:'DRB-58',score:'0.6',status:'passed'}]);
 const old=table(0,'2026-12-08','release',[{case:'da-1-1',score:'70',status:'passed'}]);
 const other=table(3,'2026-12-11','release',[{case:'da-1-1',score:'99',status:'passed'}],'backend/hyperbot');
 const d=extract({summary_tables:[daily,release,other],summary_table_history:[release,old]},'main');
 assert.equal(d.cases.get('da-1-1').score,83);
 assert.equal(d.cases.get('da-1-1').run_id,1);
 assert.deepEqual(d.cases.get('da-1-1').points.map(p=>p.score),[70,83]);
 assert.equal(d.cases.get('DRB-58').score,60);
 assert.equal(d.delivery.total,2);
 const hyper=extract({summary_tables:[other,daily,release]},'backend/hyperbot');
 assert.equal(hyper.cases.get('da-1-1').score,99);
 assert.equal(hyper.cases.has('DRB-58'),false);
});
test('missing DA score is not invented and non-Release DA is ignored',()=>{
 const d=extract({summary_tables:[table(1,'2026-12-09','release',[{case:'da-1-1',score:'n/a'}]),table(2,'2026-12-10','daily',[{case:'da-1-1',score:'99'}])]},'main');
 assert.equal(d.cases.get('da-1-1').score,null);
});
