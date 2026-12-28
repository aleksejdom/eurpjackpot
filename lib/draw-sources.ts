export type DrawRecord={date:string;main_numbers:number[];euro_numbers:number[]};
export const PRIMARY_DRAW_SOURCE="https://raw.githubusercontent.com/protomultix/eurojackpot-api/main/public/api/draws.json";
export const OFFICIAL_ARCHIVE_URL="https://www.lotto-bayern.de/static/gamebroker_2/de/download_files/archiv_eurojackpot.zip";
export const MIN_DRAW_DATE="2022-03-25";
export function validDraw(value:unknown):value is DrawRecord{
 if(!value||typeof value!=="object")return false;
 const draw=value as Partial<DrawRecord>;
 if(typeof draw.date!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(draw.date)||draw.date<MIN_DRAW_DATE)return false;
 const d=new Date(draw.date+"T00:00:00Z");
 if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==draw.date)return false;
 if(![2,5].includes(d.getUTCDay()))return false;
 const main=draw.main_numbers,euro=draw.euro_numbers;
 return Array.isArray(main)&&main.length===5&&main.every(n=>Number.isInteger(n)&&n>=1&&n<=50)&&new Set(main).size===5
  &&Array.isArray(euro)&&euro.length===2&&euro.every(n=>Number.isInteger(n)&&n>=1&&n<=12)&&new Set(euro).size===2;
}
export function parsePrimaryDraws(payload:unknown):DrawRecord[]{
 const obj=payload&&typeof payload==="object"?payload as Record<string,unknown>:null;
 const rows=Array.isArray(payload)?payload:obj?.draws;
 if(!Array.isArray(rows)||rows.length<100)throw Error("Primärquelle enthält kein gültiges Ziehungsarchiv");
 const dates=new Set<string>(),result:DrawRecord[]=[];
 for(const row of rows){
  if(!validDraw(row))throw Error("Primärquelle enthält ungültige Ziehungen");
  if(dates.has(row.date))throw Error("Primärquelle enthält doppelte Ziehungsdaten");
  dates.add(row.date);result.push({date:row.date,main_numbers:row.main_numbers,euro_numbers:row.euro_numbers});
 }
 return result.sort((a,b)=>b.date.localeCompare(a.date));
}
const numbersKey=(d:DrawRecord)=>[...d.main_numbers].sort((a,b)=>a-b).join()+"+"+[...d.euro_numbers].sort((a,b)=>a-b).join();
/** Two archives may differ in length, but never in the numbers of a shared draw. */
export function sourcesAgree(a:DrawRecord[],b:DrawRecord[]):boolean{
 const known=new Map(a.map(d=>[d.date,numbersKey(d)]));
 return b.every(d=>!known.has(d.date)||known.get(d.date)===numbersKey(d));
}
export function chooseFreshest(
 sources:Array<{source:string;draws:DrawRecord[]}>
):{source:string;draws:DrawRecord[];latestDate:string}{
 const valid=sources.filter(x=>x.draws.length>0);
 if(!valid.length)throw Error("Keine gültige Ziehungsdatenquelle verfügbar");
 valid.sort((a,b)=>b.draws[0].date.localeCompare(a.draws[0].date)||b.draws.length-a.draws.length);
 return {...valid[0],latestDate:valid[0].draws[0].date};
}
function berlinDate(now:Date){
 const parts=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Berlin",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",hourCycle:"h23"}).formatToParts(now);
 const get=(type:string)=>parts.find(p=>p.type===type)?.value||"";
 return {date:get("year")+"-"+get("month")+"-"+get("day"),hour:Number(get("hour"))};
}
/** A draw becomes due at 23:00 Berlin time; prior to this point a
 * still-unpublished Tuesday/Friday result must not count as an outage.
 */
export function expectedLatestDrawDate(now:Date):string{
 const local=berlinDate(now),candidate=new Date(local.date+"T12:00:00Z");
 const dow=candidate.getUTCDay();
 if((dow===2||dow===5)&&local.hour<23)candidate.setUTCDate(candidate.getUTCDate()-1);
 while(![2,5].includes(candidate.getUTCDay()))candidate.setUTCDate(candidate.getUTCDate()-1);
 return candidate.toISOString().slice(0,10);
}
const GRACE_MS=24*3600000;
/** "pending": the missing draw is less than 24 h past due (sources publish with
 * a delay). "overdue": something is actually broken. Judged by the OLDEST
 * missing draw, so a skipped Tuesday is not hidden by Friday's fresh deadline.
 */
export function drawStatus(latest:string|null,now:Date):"current"|"pending"|"overdue"{
 if(!latest)return "overdue";
 if(latest>=expectedLatestDrawDate(now))return "current";
 const missing=new Date(latest+"T22:00:00Z");
 do missing.setUTCDate(missing.getUTCDate()+1);while(![2,5].includes(missing.getUTCDay()));
 return now.getTime()-missing.getTime()<GRACE_MS?"pending":"overdue";
}
