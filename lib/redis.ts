import {createClient} from 'redis';
let client:ReturnType<typeof createClient>|undefined;
let pending:Promise<unknown>|undefined;
export async function redisClient(){if(!process.env.REDIS_URL)return null;if(!client){client=createClient({url:process.env.REDIS_URL,socket:{connectTimeout:1500,reconnectStrategy:false}});client.on('error',()=>{});}
 if(!client.isReady){try{pending??=client.connect().finally(()=>{pending=undefined;});await pending;}catch{client=undefined;return null;}}return client??null;}
export async function notifyHold(id:string,expires:string){try{const r=await redisClient();await r?.zAdd('hold-expirations',{score:new Date(expires).getTime(),value:id});}catch{/* DB expiry sweep is authoritative */}}
export async function rateLimit(key:string,max:number,seconds:number){try{const r=await redisClient();if(!r)return true;const count=await r.eval("local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],ARGV[1]) end; return n",{keys:[`rl:${key}`],arguments:[String(seconds)]});return Number(count)<=max;}catch{return true;}}
