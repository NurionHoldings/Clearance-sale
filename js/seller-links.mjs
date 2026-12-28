// Accept only a canonical merchant UUID; static vendor codes are not account identifiers.
export const isMerchantId = value => typeof value==='string' &&
  /^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value);
export const sellerShopPath = value => isMerchantId(value) ? '/seller-shop/?sellerId='+encodeURIComponent(value.toLowerCase()) : null;
export const sellerLoginPath = value => isMerchantId(value) ? '/operations.html?returnSellerId='+encodeURIComponent(value.toLowerCase()) : '/operations.html';
export function ownerReturnPath(value, overview) {
  const path=sellerShopPath(value);
  if(!path || !overview?.actor?.id || !overview.actor.verified || overview.actor.admin) return null;
  const owns=overview.merchants?.some(m=>isMerchantId(m.id)&&m.id.toLowerCase()===value.toLowerCase()&&m.owner_id===overview.actor.id&&m.verified===true);
  return owns?path:null;
}
