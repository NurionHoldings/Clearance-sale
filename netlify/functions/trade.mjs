import {getDatabase} from '@netlify/database';
import {getUser} from '@netlify/identity';
import {createTrade} from './_trade/service.mjs';
import {tradeHTTP} from './_trade/http.mjs';
import {actorFromUser} from './_ops/http.mjs';

let trade;
export default tradeHTTP({
  service: () => trade ??= createTrade(getDatabase().pool),
  getActor: async () => actorFromUser(await getUser())
});
export const config = {path: ['/trade-api', '/trade-api/*'], rateLimit: {action: 'rate_limit', aggregateBy: 'ip', windowSize: 60, windowLimit: 80}};
