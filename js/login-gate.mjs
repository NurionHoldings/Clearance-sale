import { refreshTradeSession } from './trade-session.mjs';

const GATE_KEY = 'dapanda-login-gate-v1';
const dialog = document.querySelector('#loginGate');

function marked() {
  try { return sessionStorage.getItem(GATE_KEY) === '1'; } catch { return false; }
}

function markDone() {
  try { sessionStorage.setItem(GATE_KEY, '1'); } catch {}
}

function closeGate() {
  markDone();
  if (dialog?.open) dialog.close();
}

async function maybeShowGate() {
  if (!dialog || marked()) return;
  const intro = document.querySelector('#dapandaEntry');
  if (intro?.open) return;
  const account = await refreshTradeSession();
  if (account.role === 'general' || account.role === 'retail') {
    markDone();
    return;
  }
  // 비회원은 진입영상 다음 홈을 바로 둘러본다. 로그인 창·가격 정책은 그대로 둔다.
  markDone();
}

dialog?.querySelector('[data-login-browse]')?.addEventListener('click', closeGate);
dialog?.addEventListener('cancel', (event) => {
  event.preventDefault();
  closeGate();
});
document.addEventListener('dapanda-intro-closed', () => { maybeShowGate(); });
maybeShowGate();
