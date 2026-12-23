import { refreshTradeSession } from './trade-session.mjs';
const THEME_KEY = 'clearance-theme';
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function hallReturnNav(previousHref, homeHref = '../#/market') {
  return `<nav class="page-return-nav" aria-label="이전 화면 및 홈 이동"><a href="${esc(previousHref)}" data-page-previous>← 이전</a><a href="${esc(homeHref)}" data-page-home>홈가기</a></nav>`;
}

function preferredTheme() {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {}
  return 'dark';
}

function applyTheme(theme) {
  const dark = theme === 'dark';
  document.documentElement.classList.toggle('dark', dark);
  document.documentElement.dataset.appearance = theme;
  document.body.classList.toggle('dark', dark);
  document.getElementById('themeColor')?.setAttribute('content', dark ? '#0b0b0a' : '#f4f0e8');
  document.getElementById('themeBtn')?.setAttribute('aria-pressed', dark ? 'true' : 'false');
}

applyTheme(preferredTheme());
refreshTradeSession();
document.getElementById('themeBtn')?.addEventListener('click', () => {
  const next = document.documentElement.dataset.appearance === 'dark' ? 'light' : 'dark';
  try { localStorage.setItem(THEME_KEY, next); } catch {}
  applyTheme(next);
});
document.getElementById('replayDapandaIntro')?.addEventListener('click', () => {
  location.href = '../#/market';
});
document.querySelector('.footer-bottom a[href="#top"]')?.addEventListener('click', event => {
  event.preventDefault();
  window.scrollTo({top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'});
  document.querySelector('header .brand')?.focus({preventScroll: true});
});
