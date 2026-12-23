import { liveListings } from './catalog.mjs';
import { getJSON } from './checkout.mjs';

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
  if (!live) return listing;
  return { ...listing, qtyOnHand: live.qtyOnHand, qtyReserved: live.qtyReserved };
}

export function liveCatalogListings() {
  return liveListings().map(withLiveStock);
}
