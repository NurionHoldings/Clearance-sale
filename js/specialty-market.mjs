// Specialty halls: luxury and returns. Public listings require inspection approval.
export const markets = Object.freeze({
  luxury: {
    id: 'luxury',
    route: 'luxury',
    title: '중고명품관',
    categories: {all:'전체',bags:'명품가방',watches:'시계',jewelry:'주얼리',clothing:'의류·신발',accessories:'지갑·잡화'},
    states: {all:'전체 상태',unused:'미사용',excellent:'매우 양호',good:'사용 흔적',worn:'상태 확인 필요'},
    photoKeys: {bags:'bag',watches:'watch',jewelry:'jewelry',clothing:'fashion',accessories:'bag'}
  },
  returns: {
    id: 'returns',
    route: 'return-market',
    title: '반품마켓',
    categories: {all:'전체',fashion:'패션·잡화',home:'생활·주방',electronics:'가전·디지털',furniture:'가구·인테리어',other:'기타'},
    states: {all:'전체 상태',S:'S · 미개봉',A:'A · 단순 개봉',B:'B · 사용 흔적',C:'C · 재상품화 필요',X:'X · 판매 불가'},
    photoKeys: {fashion:'fashion',home:'kitchen',electronics:'appliances',furniture:'furniture',other:'tools'}
  }
});

export function filters(market, params) {
  const config = markets[market];
  if (!config) throw new TypeError('Unknown market');
  const cat = params.get('category'), state = params.get('state');
  return {
    category: Object.hasOwn(config.categories, cat) ? cat : 'all',
    state: Object.hasOwn(config.states, state) ? state : 'all'
  };
}

export function assessReadiness(market, item = {}) {
  if (!Object.hasOwn(markets, market)) return {ready: false, reasons: ['지원하지 않는 전문관']};
  const reasons = [];
  if (item.supplyApproved !== true || item.saleRights !== true) reasons.push('공급 및 처분권 확인');
  if (item.inspectionApproved !== true) reasons.push('실물 검수 승인');
  if (item.disclosureApproved !== true) reasons.push('상태 고지 승인');
  if (!Number.isSafeInteger(item.price) || item.price <= 0) reasons.push('확정 판매가격');
  if (!Number.isSafeInteger(item.quantity) || item.quantity <= 0) reasons.push('확인된 재고');
  if (item.riskFlag !== false) reasons.push('위조·리콜·안전·위생 위험 해소');
  if (market === 'luxury' && (item.authenticity !== 'confirmed' || item.humanApproval !== true || item.quantity !== 1)) reasons.push('단품 전문 감정·승인');
  if (market === 'returns' && !['S', 'A', 'B'].includes(item.grade)) reasons.push('판매 가능 등급 재검수');
  return {ready: reasons.length === 0, reasons};
}

export function visibleListings(market, selection, records = []) {
  return records.filter(item => item.market === market && assessReadiness(market, item).ready &&
    (selection.category === 'all' || item.category === selection.category) &&
    (selection.state === 'all' || item.state === selection.state));
}

export function soldListings(market, selection, records = []) {
  return records.filter(item => item.market === market && item.sold === true &&
    (selection.category === 'all' || item.category === selection.category) &&
    (selection.state === 'all' || item.state === selection.state));
}

export function luxuryBoard(params) {
  return params.get('board') === 'sold' ? 'sold' : 'sale';
}

export function photoCaption(item) {
  return item?.actualPhoto === true ? '등록 사진 · 실제 상품 여부는 검수 기록을 따름' : '연출 이미지 · 실제 상품 사진 아님';
}
