import "server-only";
import {getMeta,getLatestDrawDate,saveDraws} from "./db";
import {
 PRIMARY_DRAW_SOURCE,OFFICIAL_ARCHIVE_URL,parsePrimaryDraws,
 chooseFreshest,sourcesAgree,expectedLatestDrawDate,drawStatus,type DrawRecord
} from "./draw-sources";
import {readZipText,parseOfficialArchive} from "./official-archive";

export type SyncResult={
 synced:boolean;
 /** The due draw is not published yet, but still within the normal delay. */
 pending?:boolean;
 updated?:number;source?:string;latestDate?:string;expectedDate?:string;
 notes?:string;error?:string;
};
const RETRY_PAUSE_MS=5*60000;
let running:Promise<SyncResult>|null=null;
let lastAttempt=0;

async function download(url:string):Promise<Response>{
 const response=await fetch(url,{cache:"no-store",signal:AbortSignal.timeout(18000)});
 if(!response.ok)throw Error("HTTP "+response.status);
 return response;
}
async function loadPrimary():Promise<DrawRecord[]>{
 return parsePrimaryDraws(await (await download(process.env.EUROJACKPOT_SOURCE_URL||PRIMARY_DRAW_SOURCE)).json());
}
async function loadOfficial():Promise<DrawRecord[]>{
 const response=await download(process.env.EUROJACKPOT_ARCHIVE_URL||OFFICIAL_ARCHIVE_URL);
 return parseOfficialArchive(readZipText(Buffer.from(await response.arrayBuffer())));
}
const message=(error:unknown)=>error instanceof Error?error.message:String(error);

/** Whether a page view should trigger a sync (cheap: database reads only). */
export async function isSyncDue():Promise<boolean>{
 if(Date.now()-lastAttempt<RETRY_PAUSE_MS)return false;
 const [latest,previous]=await Promise.all([getLatestDrawDate(),getMeta("last_sync")]);
 if(!latest||latest<expectedLatestDrawDate(new Date())||!previous)return true;
 const hours=Math.max(1,Number(process.env.SYNC_INTERVAL_HOURS||6)||6);
 return Date.now()-new Date(previous).getTime()>=hours*3600000;
}

async function run():Promise<SyncResult>{
 const now=new Date(),expectedDate=expectedLatestDrawDate(now);
 let lastKnown:string|null=null;
 try{
  lastKnown=await getLatestDrawDate();
  const sources:Array<{source:string;draws:DrawRecord[]}>=[],failures:string[]=[];
  try{sources.push({source:"LOTTO Bayern / protomultix",draws:await loadPrimary()});}
  catch(error){failures.push("Primärquelle: "+message(error));}
  // The primary source is a copy that lags behind; ask the original archive
  // whenever the due draw is missing there.
  if(!sources.length||sources[0].draws[0].date<expectedDate){
   try{
    const draws=await loadOfficial();
    if(sources.length&&!sourcesAgree(sources[0].draws,draws))throw Error("widerspricht der Primärquelle");
    sources.push({source:"LOTTO Bayern (Originalarchiv)",draws});
   }catch(error){failures.push("Originalarchiv: "+message(error));}
  }
  const notes=failures.length?failures.join("; "):undefined;
  if(!sources.length){
   // A short outage is harmless while no stored draw is overdue.
   const known=drawStatus(lastKnown,now);
   if(known==="overdue")throw Error(notes);
   return {synced:false,pending:known==="pending",latestDate:lastKnown!,expectedDate,notes};
  }
  const best=chooseFreshest(sources);
  // Prevent an outdated source from replacing newer database results.
  const outdated=!!lastKnown&&best.latestDate<lastKnown;
  const latestDate=outdated?lastKnown!:best.latestDate;
  const updated=outdated?0:await saveDraws(best.draws,now.toISOString(),best.source);
  const status=drawStatus(latestDate,now);
  if(status==="overdue")
   throw Error("Ziehung überfällig: aktuellster Stand "+latestDate+", erwartet "+expectedDate+(notes?". "+notes:""));
  return {synced:!outdated,pending:status==="pending",updated,source:best.source,latestDate,expectedDate,notes};
 }catch(error){
  return {synced:false,latestDate:lastKnown||undefined,expectedDate,error:message(error)};
 }
}

export function syncDraws():Promise<SyncResult>{
 if(!running){
  lastAttempt=Date.now();
  running=run().finally(()=>{running=null;});
 }
 return running;
}
