import "server-only";
import {Pool} from "pg";
let pool:Pool|undefined;
/** One shared PostgreSQL pool for the whole app instead of one per module. */
export function getPool():Pool{
 if(!pool){
  // Only warn: "next build" loads this module without a database.
  if(!process.env.DATABASE_URL)console.warn("DATABASE_URL ist nicht konfiguriert");
  pool=new Pool({connectionString:process.env.DATABASE_URL,max:8,idleTimeoutMillis:30000,connectionTimeoutMillis:10000});
  // Without a listener, a dropped idle connection would crash the process.
  pool.on("error",error=>console.error("PostgreSQL idle connection lost:",error.message));
 }
 return pool;
}
