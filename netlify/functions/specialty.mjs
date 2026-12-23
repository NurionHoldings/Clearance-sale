import {getDatabase} from '@netlify/database';
import {getUser} from '@netlify/identity';
import {createSpecialty} from './_specialty/service.mjs';
import {specialtyHTTP} from './_specialty/http.mjs';
import {actorFromUser} from './_ops/http.mjs';
let specialty;
export default specialtyHTTP({
 getActor:async()=>actorFromUser(await getUser()),
 service:()=>specialty??=createSpecialty(getDatabase().pool)
});
export const config={path:['/specialty-api','/specialty-api/*'],rateLimit:{action:'rate_limit',aggregateBy:'ip',windowSize:60,windowLimit:120}};
