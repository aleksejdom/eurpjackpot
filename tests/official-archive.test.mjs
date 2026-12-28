import test from "node:test";
import assert from "node:assert/strict";
import {deflateRawSync} from "node:zlib";
import {readZipText,parseOfficialArchive} from "../lib/official-archive.ts";
function zip(name,text,method=8){
 const raw=Buffer.from(text,"latin1"),data=method===8?deflateRawSync(raw):raw,n=Buffer.from(name);
 const local=Buffer.alloc(30);local.writeUInt32LE(0x04034b50,0);local.writeUInt16LE(method,8);
 local.writeUInt32LE(data.length,18);local.writeUInt32LE(raw.length,22);local.writeUInt16LE(n.length,26);
 const central=Buffer.alloc(46);central.writeUInt32LE(0x02014b50,0);central.writeUInt16LE(method,10);
 central.writeUInt32LE(data.length,20);central.writeUInt32LE(raw.length,24);central.writeUInt16LE(n.length,28);
 const offset=local.length+n.length+data.length;
 const end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(1,8);end.writeUInt16LE(1,10);
 end.writeUInt32LE(central.length+n.length,12);end.writeUInt32LE(offset,16);
 return Buffer.concat([local,n,data,central,n,end]);
}
const rows=Array.from({length:110},(_,i)=>{
 const d=new Date("2022-04-01T12:00:00Z");d.setUTCDate(d.getUTCDate()+i*7);
 return `${d.getUTCDate()} ${d.getUTCMonth()+1} ${d.getUTCFullYear()}  1 5 7 15 19  1 11`;
});
const text=["Eurojackpot Archiv","Tag Monat Jahr Zahlen","22 3 2022 1 2 3 4 5 6 7",...rows,"25 12 2026  44 34 49 29 8  6 2","29 12 2026"].join("\r\n");
test("reads the official archive, compressed or stored",()=>{
 for(const method of [8,0]){
  const draws=parseOfficialArchive(readZipText(zip("eurojackpot.txt",text,method)));
  assert.equal(draws.length,111);
  assert.deepEqual(draws[0],{date:"2026-12-25",main_numbers:[44,34,49,29,8],euro_numbers:[6,2]});
 }
});
test("rejects broken archives instead of importing partial data",()=>{
 assert.throws(()=>readZipText(Buffer.from("<html>403</html>")));
 assert.throws(()=>readZipText(zip("readme.pdf",text)));
 assert.throws(()=>parseOfficialArchive("25 12 2026 44 34 49 29 8 6 2"));
});
