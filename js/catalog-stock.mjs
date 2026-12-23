import { liveListings } from './catalog.mjs';
import { getJSON } from './checkout.mjs';
import { publicListing } from './trade-pricing.mjs';
import { currentAccount } from './trade-session.mjs';

let overlay = null;

export async function refreshCatalogStock() {
  try {
    const data = await getJSON('/commerce-api/catalog');
    overlay = Object.fromEntries((data.products || []).map((p) => [p.id, p]));
  } catch {
    overlay = null;
  }
}

export function withLiveStock(listing) {
  const live = overlay?.[listing.id];
  const base = live
    ? { ...listing, ...live, qtyOnHand: live.qtyOnHand, qtyReserved: live.qtyReserved }
    : publicListing(listing, currentAccount());
  return base;
}

export function liveCatalogListings() {
  return liveListings().map(withLiveStock);
}
