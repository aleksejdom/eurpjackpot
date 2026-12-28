import { NextResponse } from "next/server";
import {requireApiSession} from "@/lib/require-session";
import { getAllDraws, getMeta } from "@/lib/db";
import {expectedLatestDrawDate,drawStatus} from "@/lib/draw-sources";
import { syncDraws, isSyncDue } from "@/lib/sync";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(request:Request) {
  try {
    if(!(await requireApiSession())) return NextResponse.json({error:"Nicht angemeldet"},{status:401});
    const url=new URL(request.url);
    // Plain page views answer straight from the database. The client then
    // requests ?sync=1 in the background if needsSync is set.
    const refresh=url.searchParams.get("refresh")==="1"||(url.searchParams.get("sync")==="1"&&await isSyncDue());
    const result=refresh?await syncDraws():null;
    const [draws, lastSync, lastSource]=await Promise.all([getAllDraws(),getMeta("last_sync"),getMeta("last_source")]);
    const expectedDate=expectedLatestDrawDate(new Date());
    const latestDate=draws[0]?.date??null;
    const status=drawStatus(latestDate,new Date());
    const needsSync=!refresh&&await isSyncDue();
    return NextResponse.json({draws,lastSync,latestDate,expectedDate,stale:status!=="current",pending:status==="pending",needsSync,syncError:result?.error||(result&&!result.synced?result.notes:null)||null,source:lastSource||"Unbekannte Datenquelle"},{headers:{"Cache-Control":"no-store"}});
  } catch(e) {
    console.error("Eurojackpot database error", e);
    return NextResponse.json({draws:[],lastSync:null,syncError:"Datenbank nicht erreichbar oder nicht konfiguriert"},{status:500});
  }
}
