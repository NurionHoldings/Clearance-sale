import {getDatabase} from '@netlify/database';
import {getUser} from '@netlify/identity';
import {createAcademy} from './_academy/service.mjs';
import {academyHTTP} from './_academy/http.mjs';
import {actorFromUser} from './_ops/http.mjs';
let academy;
export default academyHTTP({
 getActor:async()=>actorFromUser(await getUser()),
 service:()=>academy??=createAcademy(getDatabase().pool)
});
export const config={path:['/academy-api','/academy-api/*'],rateLimit:{action:'rate_limit',aggregateBy:'ip',windowSize:60,windowLimit:120}};
