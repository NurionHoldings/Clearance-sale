import {getDatabase} from '@netlify/database';
import {getUser} from '@netlify/identity';
import {createCommerce} from './_commerce/service.mjs';
import {commerceHTTP} from './_commerce/http.mjs';
import {createTrade} from './_trade/service.mjs';
import {actorFromUser} from './_ops/http.mjs';
let commerce,trade;
const pool=()=>getDatabase().pool;
export default commerceHTTP({
 getActor:async()=>actorFromUser(await getUser()),
 getViewer:async(req)=>(trade??=createTrade(pool())).session(req),
 service:()=>commerce??=createCommerce(pool())
});
export const config={path:['/commerce-api','/commerce-api/*'],rateLimit:{action:'rate_limit',aggregateBy:'ip',windowSize:60,windowLimit:120}};
