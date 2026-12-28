import test from "node:test";
import assert from "node:assert/strict";
import {parsePrimaryDraws,chooseFreshest,sourcesAgree,drawStatus,expectedLatestDrawDate} from "../lib/draw-sources.ts";
function legacy(date,main=[1,5,7,15,19],euro=[1,11]){return {date,main_numbers:main,euro_numbers:euro};}
const historical=Array.from({length:110},(_,i)=>{
 const d=new Date("2022-04-01T12:00:00Z");
 d.setUTCDate(d.getUTCDate()+i*7);
 return legacy(d.toISOString().slice(0,10));
});
test("chooses the newest usable source, never first success",()=>{
 const stale=historical;
 const fresh=[legacy("2026-11-20"),...historical];
 const selected=chooseFreshest([{source:"stale",draws:stale},{source:"fresh",draws:fresh}]);
 assert.equal(selected.source,"fresh");
 assert.equal(selected.latestDate,"2026-11-20");
});
test("rejects incomplete source and duplicate or wrong draw days",()=>{
 assert.throws(()=>parsePrimaryDraws({draws:[legacy("2026-11-20")]}));
 assert.throws(()=>parsePrimaryDraws({draws:[...historical,legacy("2026-11-19")]}));
 assert.throws(()=>parsePrimaryDraws({draws:[...historical,...historical]}));
});
test("Friday result is due on Saturday; not early on Friday",()=>{
 assert.equal(expectedLatestDrawDate(new Date("2026-11-21T09:00:00Z")),"2026-11-20");
 assert.equal(expectedLatestDrawDate(new Date("2026-11-20T19:00:00Z")),"2026-11-17");
 assert.equal(expectedLatestDrawDate(new Date("2026-11-20T22:00:00Z")),"2026-11-20");
 assert.equal(expectedLatestDrawDate(new Date("2026-11-17T19:00:00Z")),"2026-11-13");
});
test("a missing draw is pending for 24 hours, then overdue",()=>{
 const status=(latest,now)=>drawStatus(latest,new Date(now));
 assert.equal(status("2026-12-25","2026-12-26T00:18:00Z"),"current");
 assert.equal(status("2026-12-22","2026-12-26T00:18:00Z"),"pending"); // the run that used to fail
 assert.equal(status("2026-12-22","2026-12-26T16:20:00Z"),"pending");
 assert.equal(status("2026-12-22","2026-12-27T08:00:00Z"),"overdue");
 // Tuesday was never delivered: Friday's new deadline must not hide it.
 assert.equal(status("2026-12-18","2026-12-25T22:30:00Z"),"overdue");
 assert.equal(status(null,"2026-12-26T00:18:00Z"),"overdue");
});
test("detects contradicting archives regardless of number order",()=>{
 const a=[legacy("2026-11-20",[1,2,3,4,5],[1,2])];
 assert.equal(sourcesAgree(a,[legacy("2026-11-24"),legacy("2026-11-20",[5,4,3,2,1],[2,1])]),true);
 assert.equal(sourcesAgree(a,[legacy("2026-11-20",[1,2,3,4,6],[1,2])]),false);
});
