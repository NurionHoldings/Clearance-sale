export function isRetailViewer(viewer) {
  return viewer?.role === 'retail' && viewer?.status === 'active';
}

export function priceKindOf(viewer) {
  return isRetailViewer(viewer) ? 'wholesale' : 'general';
}

export function wholesaleTerms(listing) {
  const wholesalePrice = Number(listing.wholesalePrice);
  const wholesaleMinQty = Number(listing.wholesaleMinQty);
  if (!Number.isSafeInteger(wholesalePrice) || wholesalePrice < 1) return null;
  if (!Number.isSafeInteger(wholesaleMinQty) || wholesaleMinQty < 2) return null;
  if (!(wholesalePrice < listing.price)) return null;
  return { wholesalePrice, wholesaleMinQty };
}

export function publicListing(listing, viewer) {
  const terms = wholesaleTerms(listing);
  const retail = isRetailViewer(viewer) && terms;
  const price = retail ? terms.wholesalePrice : listing.price;
  const out = {
    ...listing,
    generalPrice: listing.price,
    price,
    priceKind: retail ? 'wholesale' : 'general',
    minOrderQty: retail ? terms.wholesaleMinQty : 1
  };
  if (retail) {
    out.wholesalePrice = terms.wholesalePrice;
    out.wholesaleMinQty = terms.wholesaleMinQty;
  } else {
    delete out.wholesalePrice;
    delete out.wholesaleMinQty;
  }
  return out;
}

export function orderTerms(listing, viewer, qty) {
  const view = publicListing(listing, viewer);
  const quantity = Number(qty);
  if (!Number.isSafeInteger(quantity) || quantity < 1) {
    return { error: '주문 수량을 확인하세요.' };
  }
  if (view.priceKind === 'wholesale' && quantity < view.minOrderQty) {
    return { error: '도매 주문은 ' + view.minOrderQty + '개 이상이어야 합니다.' };
  }
  if (view.priceKind !== 'wholesale' && quantity > 20) {
    return { error: '일반 주문 수량은 20개까지입니다.' };
  }
  if (view.priceKind === 'wholesale' && quantity > 200) {
    return { error: '도매 주문 수량은 200개까지입니다.' };
  }
  return { price: view.price, priceKind: view.priceKind, minOrderQty: view.minOrderQty, qty: quantity };
}

export function priceLabel(listing) {
  return listing.priceKind === 'wholesale' ? '도매가' : '일반가';
}
