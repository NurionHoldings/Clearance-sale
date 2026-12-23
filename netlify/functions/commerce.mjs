import {getDatabase} from '@netlify/database';
import {getUser} from '@netlify/identity';
import {createCommerce} from './_commerce/service.mjs';
import {commerceHTTP} from './_commerce/http.mjs';
import {actorFromUser} from './_ops/http.mjs';
let commerce;
export default commerceHTTP({
 getActor:async()=>actorFromUser(await getUser()),
 service:()=>commerce??=createCommerce(getDatabase().pool)
});
export const config={path:['/commerce-api','/commerce-api/*'],rateLimit:{action:'rate_limit',aggregateBy:'ip',windowSize:60,windowLimit:120}};
