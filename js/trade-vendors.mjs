export const tradeVendors = Object.freeze([
  { code: 'fashion', sellerId: 's-fashion', name: '패션 입점 판매자', trade: 'wholesale' },
  { code: 'outdoor', sellerId: 's-outdoor', name: '아웃도어 입점 판매자', trade: 'wholesale' },
  { code: 'shoes', sellerId: 's-shoes', name: '신발 입점 판매자', trade: 'wholesale' },
  { code: 'accessories', sellerId: 's-accessories', name: '잡화 입점 판매자', trade: 'wholesale' },
  { code: 'jewelry', sellerId: 's-jewelry', name: '주얼리 입점 판매자', trade: 'wholesale' },
  { code: 'farm', sellerId: 's-farm', name: '농산 입점 판매자', trade: 'wholesale' },
  { code: 'industry', sellerId: 's-industry', name: '공산품 입점 판매자', trade: 'wholesale' },
  { code: 'appliances', sellerId: 's-appliances', name: '리퍼가전 입점 판매자', trade: 'wholesale' },
  { code: 'dapanda', sellerId: 'platform', name: '(주)포시즌프로방스', trade: 'direct' }
]);

export function vendorByCode(code) {
  return tradeVendors.find((v) => v.code === code) || null;
}

export function vendorBySellerId(sellerId) {
  return tradeVendors.find((v) => v.sellerId === sellerId) || null;
}

export function wholesalePath(code) {
  return '/wholesale/?vendor=' + encodeURIComponent(code);
}

export function wholesaleJoinPath(code) {
  return code ? '/join/wholesale/?vendor=' + encodeURIComponent(code) : '/join/wholesale/';
}

export function retailJoinPath(code) {
  return code ? '/join/retail/?vendor=' + encodeURIComponent(code) : '/join/retail/';
}
