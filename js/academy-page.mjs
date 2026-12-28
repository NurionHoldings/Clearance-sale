import {getJSON, postJSON} from './checkout.mjs';
import {hallReturnNav} from './hall-chrome.mjs';
import {displayPhotoCaption} from './photo-library.mjs';

const TRACKS = {all: '전체', host: '라이브 진행', ops: '방송 운영', studio: '스튜디오 실습'};
const count = document.querySelector('#sm-count');
const notice = document.querySelector('#sm-empty');
const listBox = document.querySelector('#sm-products');
const listView = document.querySelector('#sm-list-view');
const detailView = document.querySelector('#sm-detail-view');
const returnBox = document.querySelector('#sm-return');
const trackSelect = document.querySelector('#sm-track');
const tabs = [...document.querySelectorAll('[data-track]')];
const won = n => Number(n || 0).toLocaleString('ko-KR') + '원';
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let courses = [];

function selectedTrack() {
  const track = new URLSearchParams(location.search).get('track');
  return Object.hasOwn(TRACKS, track) ? track : 'all';
}
function courseId() {
  return new URLSearchParams(location.search).get('course') || '';
}
function listURL(track = selectedTrack()) {
  return location.pathname + (track !== 'all' ? '?track=' + encodeURIComponent(track) : '');
}
function detailURL(id, track = selectedTrack()) {
  const params = new URLSearchParams();
  if (track !== 'all') params.set('track', track);
  params.set('course', id);
  return location.pathname + '?' + params.toString();
}
function lastEnrollment() {
  try { return JSON.parse(sessionStorage.getItem('academy-last') || 'null'); }
  catch { return null; }
}
function visibleCourses(track = selectedTrack()) {
  return courses.filter(item => track === 'all' || item.track === track);
}

function enrollmentHTML(row) {
  return `<section class="checkout-result" aria-live="polite"><h3>수강 접수 · 결제 직전</h3>
  <p>접수번호 ${esc(row.id)}</p>
  <p>${esc(row.title)}</p>
  <p><strong>결제 예정 금액 ${won(row.quoteWon)}</strong></p>
  <p>${esc(row.scheduleNote || '일정 확인 대기')}</p>
  <p class="notice">결제대행사 연결 전입니다. 이 접수는 정원 예약만 되었고 결제완료로 처리하지 않습니다.</p>
  ${row.lookupToken ? `<p class="muted">조회 확인값 ${esc(row.lookupToken)}</p>` : ''}
  </section>`;
}

function renderList() {
  const track = selectedTrack();
  if (trackSelect) trackSelect.value = track;
  tabs.forEach(tab => tab.setAttribute('aria-pressed', String(tab.dataset.track === track)));
  const list = visibleCourses(track);
  count.textContent = '등록 과정 ' + list.length + '개';
  notice.textContent = (track === 'all' ? '전체 과정' : TRACKS[track]) + (list.length ? ' — 공개된 과정입니다.' : ' — 현재 등록된 공개 과정이 없습니다.');
  document.querySelector('#sm-results .sm-empty').hidden = list.length > 0;
  listBox.innerHTML = list.map(item => `<a class="sm-product" href="${esc(detailURL(item.id, track))}" data-course="${esc(item.id)}"><figure><img src="../assets/photos/${esc(item.photoKey)}.webp" alt="" width="640" height="640"></figure><div><span class="muted">${esc(displayPhotoCaption(item.photoCaption))}</span><strong>${esc(item.title)}</strong><span>${esc(item.trackLabel)}</span><span>${won(item.tuitionWon)} · 남은 정원 ${item.available}명</span></div></a>`).join('');
}

async function loadCourses() {
  try {
    const data = await getJSON('/academy-api/courses');
    courses = data.courses || [];
  } catch (err) {
    courses = [];
    notice.textContent = err.message;
  }
}

function currentCourse(id) {
  return courses.find(c => c.id === id) || (lastEnrollment()?.course?.id === id ? lastEnrollment().course : null);
}

async function renderDetail(id) {
  const item = currentCourse(id);
  const track = selectedTrack();
  returnBox.innerHTML = hallReturnNav(listURL(track));
  if (!item) {
    detailView.innerHTML = `<div class="sm-empty"><h1 tabindex="-1">과정을 찾을 수 없습니다.</h1><p>공개 과정 목록에서 다시 선택해 주세요.</p><a class="sm-btn" href="${esc(listURL(track))}">과정 목록으로</a></div>`;
    return;
  }
  detailView.innerHTML = `<nav class="sm-crumb" aria-label="현재 위치"><a href="../#/market">홈</a> / <a href="${esc(listURL('all'))}">라이브아카데미</a> / <a href="${esc(listURL(item.track))}">${esc(item.trackLabel)}</a> / ${esc(item.title)}</nav>
  <article class="sm-detail-layout">
    <figure class="sm-detail-gallery"><img src="../assets/photos/${esc(item.photoKey)}.webp" alt="${esc(item.title)}" width="640" height="640"><figcaption>${esc(displayPhotoCaption(item.photoCaption))}</figcaption></figure>
    <section class="sm-detail-copy">
      <p class="sm-eyebrow">라이브아카데미 · 과정 상세</p>
      <h1 tabindex="-1">${esc(item.title)}</h1>
      <p class="sm-detail-price"><strong>${won(item.tuitionWon)}</strong> <span>수강료</span></p>
      <p>${esc(item.summary)}</p>
      <dl class="sm-detail-facts">
        <div><dt>과정 구분</dt><dd>${esc(item.trackLabel)}</dd></div>
        <div><dt>남은 정원</dt><dd>${item.available}명</dd></div>
        <div><dt>진행 안내</dt><dd>수강 접수 후 운영자가 일정을 확인합니다. 결제대행사 연결 전입니다.</dd></div>
      </dl>
      <div id="smCheckout"></div>
      <div id="smOrder"></div>
      <p class="notice">수강 접수 후 일정 확인과 결제 직전 단계까지 진행합니다. 결제대행사 연결 전이라 결제완료로 처리하지 않습니다.</p>
    </section>
  </article>`;
  const box = detailView.querySelector('#smCheckout');
  const out = detailView.querySelector('#smOrder');
  const saved = lastEnrollment();
  if (saved?.id && saved?.token && saved.courseId === item.id) {
    try {
      const row = await getJSON('/academy-api/enrollments/' + saved.id + '?token=' + encodeURIComponent(saved.token));
      out.innerHTML = enrollmentHTML(row);
      box.innerHTML = '<p class="notice">수강을 접수했습니다. ' + esc(row.scheduleNote || '일정 확인 대기') + '</p>';
      return;
    } catch {}
  }
  if (item.available < 1) {
    box.innerHTML = '<p class="notice">남은 정원이 없어 수강을 접수할 수 없습니다.</p>';
    return;
  }
  box.innerHTML = `<form id="academyCheckout" class="checkout-form">
    <div class="fields"><label>신청자<input name="applicantName" maxlength="40" required></label><label>휴대전화<input name="phone" maxlength="20" required placeholder="01012345678"></label></div>
    <label class="check"><input name="consent" type="checkbox" required> 수강 안내를 위한 연락 정보 이용에 동의합니다. <a href="/privacy.html">개인정보처리방침</a> · <a href="/terms.html">이용약관</a></label>
    <p><button class="primary" type="submit">수강 접수</button></p>
    <p class="muted">수강 접수 후 일정 확인과 결제 예정 금액을 확인합니다. 결제대행사 연결 전이라 결제는 진행하지 않습니다.</p>
  </form>`;
  box.querySelector('#academyCheckout').addEventListener('submit', async e => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      const row = await postJSON('/academy-api/enrollments', {
        courseId: item.id,
        applicantName: f.get('applicantName'),
        phone: f.get('phone'),
        consent: f.get('consent') === 'on'
      });
      sessionStorage.setItem('academy-last', JSON.stringify({id: row.id, token: row.lookupToken, courseId: item.id, course: {...item, available: Math.max(0, item.available - 1)}}));
      await loadCourses();
      await renderDetail(item.id);
    } catch (err) {
      out.innerHTML = '<p class="notice">' + esc(err.message) + '</p>';
    }
  });
}

async function render() {
  const id = courseId();
  if (id) {
    listView.hidden = true;
    detailView.hidden = false;
    await renderDetail(id);
    detailView.querySelector('h1')?.focus({preventScroll: true});
    return;
  }
  listView.hidden = false;
  detailView.hidden = true;
  detailView.replaceChildren();
  returnBox.innerHTML = hallReturnNav('../#/market');
  renderList();
}

function update(track, scroll = false) {
  history.pushState(null, '', listURL(track) + (scroll ? '#catalog' : ''));
  render();
  if (scroll) document.querySelector('#catalog')?.scrollIntoView({block: 'start'});
}

trackSelect?.addEventListener('change', () => update(trackSelect.value));
tabs.forEach(tab => tab.addEventListener('click', () => update(tab.dataset.track, true)));
document.querySelector('#sm-reset')?.addEventListener('click', () => update('all'));
listBox.addEventListener('click', event => {
  const link = event.target.closest('[data-course]');
  if (!link) return;
  event.preventDefault();
  history.pushState(null, '', link.getAttribute('href'));
  render();
});
window.addEventListener('popstate', () => { render(); });
await loadCourses();
await render();
