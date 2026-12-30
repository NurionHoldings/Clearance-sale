import { getJSON, postJSON } from './checkout.mjs';
import { priceLabel } from './trade-pricing.mjs';

let account = { role: 'guest', status: 'guest', priceKind: 'general' };

export function currentAccount() {
  return account;
}

export function accountLabel(row = account) {
  if (row.role === 'retail' && row.status === 'active') return (row.businessName || '소매 사업자') + ' · 도매가';
  if (row.role === 'retail' && row.status === 'pending') return (row.businessName || '소매 사업자') + ' · 승인 대기';
  if (row.role === 'general') return '일반 회원 · 일반가';
  return '로그인';
}

export async function refreshTradeSession() {
  try {
    const data = await getJSON('/trade-api/session');
    account = data.account || account;
  } catch {
    account = { role: 'guest', status: 'guest', priceKind: 'general' };
  }
  paintAccountLinks();
  return account;
}

export function paintAccountLinks() {
  const label = accountLabel();
  document.querySelectorAll('[data-trade-account]').forEach((el) => {
    el.textContent = label;
    el.setAttribute('href', el.dataset.tradeAccount || 'account.html');
  });
  document.querySelectorAll('[data-price-banner]').forEach((el) => {
    el.textContent = account.priceKind === 'wholesale'
      ? '소매 사업자 로그인 · 도매수량과 도매가를 표시합니다.'
      : account.role === 'retail' && account.status === 'pending'
        ? '사업자 승인 대기 중입니다. 승인 전에는 일반가격을 표시합니다.'
        : account.role === 'general'
          ? '일반 회원 로그인 · 일반가격을 표시합니다.'
          : '일반 고객에게는 일반가격을 표시합니다. 소매 사업자로 로그인하면 도매수량과 도매가가 표시됩니다.';
  });
}

export function listingPriceNote(listing) {
  if (listing.priceKind === 'wholesale') {
    return priceLabel(listing) + ' · 도매수량 ' + listing.wholesaleMinQty + '개 이상';
  }
  return '일반가';
}

export async function loginTrade(body) {
  const data = await postJSON('/trade-api/login', body);
  account = data.account;
  paintAccountLinks();
  return account;
}

export async function signupGeneral(body) {
  const data = await postJSON('/trade-api/signup-general', body);
  account = data.account;
  paintAccountLinks();
  return account;
}

export async function signupRetail(body) {
  const data = await postJSON('/trade-api/signup-retail', body);
  account = data.account;
  paintAccountLinks();
  return account;
}

export async function logoutTrade() {
  const data = await postJSON('/trade-api/logout', {});
  account = data.account;
  paintAccountLinks();
  return account;
}
