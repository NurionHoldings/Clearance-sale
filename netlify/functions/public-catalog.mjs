import { getDatabase } from '@netlify/database';
import { publicCatalogHTTP } from './_ops/catalog.mjs';

export default publicCatalogHTTP(() => getDatabase().pool);
export const config = { path: ['/catalog-api', '/catalog-api/quote', '/catalog-api/photo/*', '/catalog-api/vendor/*'] };
