import {getDatabase} from '@netlify/database';
import {getUser} from '@netlify/identity';
import {createAmart} from './_amart/service.mjs';
import {amartHTTP} from './_amart/http.mjs';
import {actorFromUser} from './_ops/http.mjs';
let amart;
export default amartHTTP({
 getActor:async()=>actorFromUser(await getUser()),
 service:()=>amart??=createAmart(getDatabase().pool)
});
export const config={path:['/amart-api','/amart-api/*'],rateLimit:{action:'rate_limit',aggregateBy:'ip',windowSize:60,windowLimit:120}};
