import pg from 'pg';
import {readFile} from 'node:fs/promises';
import {scryptSync,randomBytes} from 'node:crypto';
const pool=new pg.Pool({connectionString:process.env.DATABASE_URL});
const hash=p=>{const salt=randomBytes(16).toString('hex');return `${salt}:${scryptSync(p,salt,64).toString('hex')}`;};
try{await pool.query(await readFile(new URL('../db/schema.sql',import.meta.url),'utf8'));if(process.env.SEED_DEMO==='true'){
 for(const [email,role] of [['demo@seatlock.test','customer'],['admin@seatlock.test','admin']])await pool.query('INSERT INTO users(email,password_hash,role) VALUES($1,$2,$3) ON CONFLICT(email) DO NOTHING',[email,hash('DemoPass123!'),role]);
 const c=await pool.connect();try{await c.query('BEGIN');await c.query('SELECT pg_advisory_xact_lock(723991)');if(!(await c.query('SELECT id FROM events LIMIT 1')).rowCount){for(const [title,venue,days,desc] of [['After Hours','The Grand Arena',14,'An evening of live music, lights and unforgettable performances.'],['The Final Set','City Stadium',21,'A premium live sports experience.'],['Design Forward','Convention Centre',30,'A gathering of creators and technology enthusiasts.']]){const {rows:[e]}=await c.query("INSERT INTO events(title,venue,starts_at,description) VALUES($1,$2,now()+$3*interval '1 day',$4) RETURNING id",[title,venue,days,desc]);for(let row=0;row<8;row++)for(let col=1;col<=12;col++)await c.query('INSERT INTO seats(event_id,label,price_paise) VALUES($1,$2,$3)',[e.id,`${String.fromCharCode(65+row)}${String(col).padStart(2,'0')}`,row<2?149900:row<5?99900:59900]);}}await c.query('COMMIT');}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}}
 console.log('Database initialized');}finally{await pool.end();}
