import {expireHolds} from '../lib/booking.ts';
import {pool} from '../lib/db.ts';
import {redisClient} from '../lib/redis.ts';
import {setTimeout as sleep} from 'node:timers/promises';
let running=true;process.on('SIGTERM',()=>{running=false;});process.on('SIGINT',()=>{running=false;});
console.log('Expiry worker running');
while(running){try{let total=0;while(running&&total<100){const n=await expireHolds();if(!n)break;total+=n;}if(total)console.log(JSON.stringify({event:'holds_expired',count:total}));try{const r=await redisClient();await r?.zRemRangeByScore('hold-expirations',0,Date.now());}catch{} }catch(e){console.error('Expiry sweep failed',e);}if(running)await sleep(2000);}
const r=await redisClient();if(r?.isOpen)await r.quit();await pool.end();
