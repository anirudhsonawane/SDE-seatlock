import pg from 'pg';
import type { PoolClient } from 'pg';
const globalDb=globalThis as typeof globalThis & { seatlockPool?:pg.Pool };
export const pool=globalDb.seatlockPool??new pg.Pool({connectionString:process.env.DATABASE_URL,max:15,connectionTimeoutMillis:5000,idleTimeoutMillis:30000});
if(process.env.NODE_ENV!=='production')globalDb.seatlockPool=pool;
export async function tx<T>(fn:(c:PoolClient)=>Promise<T>):Promise<T>{const c=await pool.connect();try{await c.query('BEGIN');await c.query("SET LOCAL lock_timeout = '5s'");const result=await fn(c);await c.query('COMMIT');return result;}catch(e){await c.query('ROLLBACK').catch(()=>{});throw e;}finally{c.release();}}
