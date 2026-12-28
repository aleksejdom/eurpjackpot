import {inflateRawSync} from "node:zlib";
import {MIN_DRAW_DATE,validDraw,type DrawRecord} from "./draw-sources.ts";

const MAX_TEXT_BYTES=20*1024*1024;

/** Minimal reader for the first Eurojackpot .txt entry of a ZIP file. */
export function readZipText(zip:Buffer):string{
 let end=-1;
 for(let i=zip.length-22;i>=0&&i>=zip.length-22-65535;i--)
  if(zip.readUInt32LE(i)===0x06054b50){end=i;break;}
 if(end<0)throw Error("LOTTO-Bayern-Archiv ist keine gültige ZIP-Datei");
 const entries:Array<{name:string;method:number;size:number;offset:number}>=[];
 let p=zip.readUInt32LE(end+16);
 for(let i=0;i<zip.readUInt16LE(end+10);i++){
  if(p+46>zip.length||zip.readUInt32LE(p)!==0x02014b50)throw Error("LOTTO-Bayern-Archiv ist beschädigt");
  const nameLength=zip.readUInt16LE(p+28);
  entries.push({
   name:zip.toString("latin1",p+46,p+46+nameLength),
   method:zip.readUInt16LE(p+10),size:zip.readUInt32LE(p+20),offset:zip.readUInt32LE(p+42)
  });
  p+=46+nameLength+zip.readUInt16LE(p+30)+zip.readUInt16LE(p+32);
 }
 const texts=entries.filter(e=>/\.txt$/i.test(e.name));
 const entry=texts.find(e=>/eurojackpot/i.test(e.name))||texts[0];
 if(!entry||entry.offset+30>zip.length||zip.readUInt32LE(entry.offset)!==0x04034b50)
  throw Error("LOTTO-Bayern-Archiv enthält keine Textdatei");
 const start=entry.offset+30+zip.readUInt16LE(entry.offset+26)+zip.readUInt16LE(entry.offset+28);
 const data=zip.subarray(start,start+entry.size);
 if(entry.method===0)return data.toString("latin1");
 if(entry.method===8)return inflateRawSync(data,{maxOutputLength:MAX_TEXT_BYTES}).toString("latin1");
 throw Error("LOTTO-Bayern-Archiv nutzt eine unbekannte Komprimierung");
}

/** Rows start with "day month year", followed by 5 main and 2 euro numbers.
 * Headings and rows without complete, valid numbers are skipped.
 */
export function parseOfficialArchive(text:string):DrawRecord[]{
 const byDate=new Map<string,DrawRecord>();
 for(const raw of text.split(/\r?\n/)){
  const line=raw.trim();
  if(!/^\d{1,2}\s+\d{1,2}\s+\d{4}\b/.test(line))continue;
  const t=line.match(/\d+/g)!;
  if(t.length<10)continue;
  const date=t[2]+"-"+t[1].padStart(2,"0")+"-"+t[0].padStart(2,"0");
  if(date<MIN_DRAW_DATE)continue;
  const numbers=t.slice(3,10).map(Number);
  const draw={date,main_numbers:numbers.slice(0,5),euro_numbers:numbers.slice(5)};
  if(validDraw(draw))byDate.set(date,draw);
 }
 if(byDate.size<100)throw Error("LOTTO-Bayern-Archiv ist unvollständig oder hat ein neues Format");
 return [...byDate.values()].sort((a,b)=>b.date.localeCompare(a.date));
}
