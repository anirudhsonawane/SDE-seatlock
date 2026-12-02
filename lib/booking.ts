import {pool,tx} from './db.ts';
import {assert,seatIds,uuid,HttpError} from './core.ts';
import type {PoolClient} from 'pg';
export const HOLD_SECONDS=300;
export async function createHold(user:string,event:string,input:unknown,seconds=HOLD_SECONDS){const ids=seatIds(input);return tx(async c=>{
 const e=await c.query('SELECT id,starts_at FROM events WHERE id=$1 AND starts_at>clock_timestamp()',[event]);assert(e.rowCount,404,'Event unavailable');
 // The immutable UUID order prevents competing multi-seat requests from deadlocking.
 await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,1))',[user]);
 const existing=await c.query("SELECT id FROM holds WHERE user_id=$1 AND status='active' AND expires_at>clock_timestamp()",[user]);assert(!existing.rowCount,409,'You already have an active reservation');
 const s=await c.query('SELECT * FROM seats WHERE event_id=$1 AND id=ANY($2::uuid[]) ORDER BY id FOR UPDATE',[event,ids]);
 assert(s.rowCount===ids.length,404,'Seat not found');
 const {rows:[clock]}=await c.query('SELECT clock_timestamp() AS now');
 assert(s.rows.every(x=>x.status==='available'||(x.status==='held'&&new Date(x.hold_until)<=new Date(clock.now))),409,'One or more seats are no longer available');
 assert(new Date(e.rows[0].starts_at)>new Date(clock.now),409,'Event has already started');
 const total=s.rows.reduce((n,x)=>n+x.price_paise,0);
 const {rows:[h]}=await c.query("INSERT INTO holds(user_id,event_id,expires_at,total_paise) VALUES($1,$2,LEAST(clock_timestamp()+$3*interval '1 second',$5::timestamptz),$4) RETURNING *",[user,event,seconds,total,e.rows[0].starts_at]);
 await c.query("UPDATE seats SET status='held',hold_id=$1,hold_until=$2 WHERE id=ANY($3::uuid[])",[h.id,h.expires_at,ids]);
 await c.query('INSERT INTO hold_seats(hold_id,seat_id,price_paise) SELECT $1,id,price_paise FROM seats WHERE id=ANY($2::uuid[])',[h.id,ids]);return h;
 });}
async function lockedSeats(c:PoolClient,hold:string){return (await c.query('SELECT s.* FROM seats s JOIN hold_seats hs ON hs.seat_id=s.id WHERE hs.hold_id=$1 ORDER BY s.id FOR UPDATE OF s',[hold])).rows;}
async function release(c:PoolClient,hold:string,status:'expired'|'cancelled'){await lockedSeats(c,hold);await c.query("UPDATE seats SET status='available',hold_id=NULL,hold_until=NULL WHERE hold_id=$1 AND status='held'",[hold]);await c.query('UPDATE holds SET status=$2 WHERE id=$1 AND status=\'active\'',[hold,status]);}
export async function cancelHold(user:string,id:string){return tx(async c=>{const {rows:[h]}=await c.query('SELECT * FROM holds WHERE id=$1 AND user_id=$2 FOR UPDATE',[id,user]);assert(h,404,'Hold not found');assert(h.status!=='booked',409,'Already booked');if(h.status==='active')await release(c,id,'cancelled');return {status:h.status==='active'?'cancelled':h.status};});}
export async function expireHolds(){return tx(async c=>{const {rows}=await c.query("SELECT id FROM holds WHERE status='active' AND expires_at<=clock_timestamp() ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED");for(const h of rows)await release(c,h.id,'expired');return rows.length;});}
export async function createPayment(user:string,hold:string,key:string){assert(typeof key==='string'&&key.length>=8&&key.length<=128,400,'Invalid Idempotency-Key');return tx(async c=>{
 // Serialize a customer's reuse of a key even when different holds are supplied.
 await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`${user}:${key}`]);
 const {rows:[prior]}=await c.query('SELECT * FROM payments WHERE user_id=$1 AND idempotency_key=$2',[user,key]);if(prior){assert(prior.hold_id===hold,409,'Idempotency key reused for another hold');return prior;}
 const {rows:[h]}=await c.query('SELECT * FROM holds WHERE id=$1 AND user_id=$2 FOR UPDATE',[hold,user]);assert(h,404,'Hold not found');
 const {rows:[existing]}=await c.query('SELECT * FROM payments WHERE hold_id=$1',[hold]);if(existing)throw new HttpError(409,'Payment already initialized; reuse its original key');
 const {rows:[clock]}=await c.query('SELECT clock_timestamp() AS now');assert(h.status==='active'&&new Date(h.expires_at)>new Date(clock.now),409,'Hold expired or cancelled');
 return (await c.query('INSERT INTO payments(hold_id,user_id,idempotency_key,amount_paise) VALUES($1,$2,$3,$4) RETURNING *',[hold,user,key,h.total_paise])).rows[0];
 });}
export async function finalizePayment(payment:string,eventId:string,amount:number){assert(typeof eventId==='string'&&eventId.length>0&&eventId.length<=200,400,'Invalid payment event');assert(Number.isSafeInteger(amount)&&amount>0,400,'Invalid amount');return tx(async c=>{
 const {rows:[p]}=await c.query('SELECT * FROM payments WHERE id=$1 FOR UPDATE',[payment]);assert(p,404,'Payment not found');assert(p.amount_paise===amount,400,'Amount mismatch');
 const recorded=await c.query('INSERT INTO payment_events(event_id,payment_id) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING event_id',[eventId,payment]);
 if(!recorded.rowCount){const {rows:[prior]}=await c.query('SELECT payment_id FROM payment_events WHERE event_id=$1',[eventId]);assert(prior.payment_id===payment,409,'Payment event ID reused');}
 if(p.status!=='pending')return {status:p.status,bookingId:(await c.query('SELECT id FROM bookings WHERE payment_id=$1',[payment])).rows[0]?.id??null};
 const {rows:[h]}=await c.query('SELECT * FROM holds WHERE id=$1 FOR UPDATE',[p.hold_id]);const seats=await lockedSeats(c,h.id);const {rows:[clock]}=await c.query('SELECT clock_timestamp() AS now');
 const valid=h.status==='active'&&new Date(h.expires_at)>new Date(clock.now)&&seats.length>0&&seats.every(s=>s.status==='held'&&s.hold_id===h.id&&new Date(s.hold_until)>new Date(clock.now));
 if(!valid){if(h.status==='active')await release(c,h.id,'expired');await c.query("UPDATE payments SET status='refund_required' WHERE id=$1",[payment]);return {status:'refund_required',bookingId:null};}
 const {rows:[b]}=await c.query('INSERT INTO bookings(hold_id,payment_id,user_id,event_id,total_paise) VALUES($1,$2,$3,$4,$5) RETURNING id',[h.id,p.id,p.user_id,h.event_id,p.amount_paise]);
 await c.query("UPDATE seats SET status='booked',hold_until=NULL WHERE hold_id=$1 AND status='held'",[h.id]);
 await c.query('INSERT INTO tickets(booking_id,seat_id) SELECT $1,seat_id FROM hold_seats WHERE hold_id=$2',[b.id,h.id]);
 await c.query("UPDATE holds SET status='booked' WHERE id=$1",[h.id]);await c.query("UPDATE payments SET status='succeeded' WHERE id=$1",[payment]);return {status:'succeeded',bookingId:b.id};
 });}
export async function scanTicket(id:string,admin:string,event:string){return tx(async c=>{const result=await c.query(`UPDATE tickets t SET scanned_at=clock_timestamp(),scanned_by=$2 FROM bookings b WHERE t.id=$1 AND t.booking_id=b.id AND b.event_id=$3 AND t.scanned_at IS NULL RETURNING t.id,t.scanned_at`,[id,admin,event]);if(result.rowCount)return {status:'accepted',...result.rows[0]};const {rows:[t]}=await c.query('SELECT t.scanned_at,b.event_id FROM tickets t JOIN bookings b ON b.id=t.booking_id WHERE t.id=$1',[id]);assert(t,404,'Ticket not found');assert(t.event_id===event,409,'Wrong event');return {status:'already_scanned',scanned_at:t.scanned_at};});}
export async function eventSeats(event:string){uuid(event);return (await pool.query(`SELECT id,label,price_paise,CASE WHEN status='held' AND hold_until<=clock_timestamp() THEN 'available' ELSE status END AS status FROM seats WHERE event_id=$1 ORDER BY label`,[event])).rows;}
