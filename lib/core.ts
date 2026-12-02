import { createHmac, timingSafeEqual, scryptSync, randomBytes } from 'node:crypto';
export class HttpError extends Error { status: number; constructor(status:number,message:string){super(message);this.status=status;} }
export function assert(condition:unknown,status:number,message:string): asserts condition {if(!condition)throw new HttpError(status,message);}
export const uuidPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function uuid(value:unknown):string{assert(typeof value==='string'&&uuidPattern.test(value),400,'Invalid ID');return value.toLowerCase();}
export function seatIds(value:unknown):string[]{assert(Array.isArray(value)&&value.length>=1&&value.length<=8,400,'Choose 1–8 seats');const ids=value.map(uuid);assert(new Set(ids).size===ids.length,400,'Duplicate seat IDs');return ids.sort();}
export function sign(value:string,secret:string){return createHmac('sha256',secret).update(value).digest('hex');}
export function safeEqual(a:string,b:string){const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y);}
export function passwordHash(password:string){const salt=randomBytes(16).toString('hex');return `${salt}:${scryptSync(password,salt,64).toString('hex')}`;}
export function verifyPassword(password:string,hash:string){const [salt,digest]=hash.split(':');return !!salt&&!!digest&&safeEqual(scryptSync(password,salt,64).toString('hex'),digest);}
export function secret(name='APP_SECRET'){const s=process.env[name];if(!s||s.length<24)throw new Error(`${name} must be at least 24 characters`);return s;}
export function sessionToken(userId:string,now=Date.now()){const data=`${userId}.${now+8*3600_000}`;return `${data}.${sign(`session:${data}`,secret())}`;}
export function readSession(token:string,now=Date.now()){const [id,exp,mac,...rest]=token.split('.');if(rest.length||!id||!exp||!mac||!uuidPattern.test(id)||!Number.isFinite(Number(exp))||Number(exp)<=now)return null;return safeEqual(mac,sign(`session:${id}.${exp}`,secret()))?id:null;}
export function ticketToken(id:string){return `${id}.${sign(`ticket:${id}`,secret())}`;}
export function readTicket(token:string){const [id,mac,...rest]=token.split('.');if(rest.length||!id||!mac||!uuidPattern.test(id)||!safeEqual(mac,sign(`ticket:${id}`,secret())))throw new HttpError(400,'Invalid ticket');return id;}
export function verifyWebhook(raw:string,timestamp:string,signature:string,now=Date.now()){const t=Number(timestamp);return Number.isSafeInteger(t)&&Math.abs(now-t*1000)<=300_000&&safeEqual(signature,sign(`${timestamp}.${raw}`,secret('WEBHOOK_SECRET')));}
