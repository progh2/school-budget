// 시작점: 로그인 처리, 공통 틀, 이벤트 연결
import { CONFIG } from './config.js?v=2';
import { store, state, actions, render, go, $, esc, opt, toast, fail } from './core.js?v=2';
import { fiscalYearOf } from './calc.js?v=2';
import './views-main.js?v=2';
import './views-more.js?v=2';

const NAV = [['dashboard', '대시보드'], ['projects', '사업 · 초기 계획'], ['adjust', '예산 변경'], ['deposits', '입금'], ['expenses', '지출'], ['wishes', '가상 계획'], ['docs', '공문 · 증빙'], ['edufine', '에듀파인 대조'], ['check', '비목 검증'], ['settings', '설정']];

function shell() {
  const now = fiscalYearOf(new Date());
  const years = []; for (let y = now + 1; y >= now - 4; y--) years.push(y);
  $('#nav').innerHTML = `<div class="brand"><b>예산 관리</b><small>${esc(CONFIG.schoolName)}</small></div>` + NAV.map(([v, l]) => `<button data-view="${v}">${l}</button>`).join('');
  $('#top').innerHTML = `<label>회계연도 <select id="yearSel">${years.map((y) => opt(y, y + '학년도', state.year)).join('')}</select></label>
    <label>집행 기준 <select id="basisSel">${opt('app', '앱에 기록한 지출', state.basis)}${opt('ef', '에듀파인 품의액', state.basis)}</select></label><span class="sp"></span>
    <span class="who">${esc(store.user.name)} ${store.canWrite ? '' : '<span class="badge mute">보기 전용</span>'}</span>${store.mode === 'firebase' ? '<button class="btn sm" id="logout">로그아웃</button>' : ''}`;
  $('#banner').innerHTML = store.mode === 'local' ? '<div class="banner">체험 모드 — 자료가 이 브라우저에만 저장됩니다. 학교 계정 로그인과 공동 작업은 <code>js/config.js</code>에 Firebase 설정을 넣으면 켜집니다. (README 참고)</div>' : '';
  $('#yearSel').onchange = (e) => { state.year = Number(e.target.value); store.setYear(state.year); };
  $('#basisSel').onchange = (e) => { state.basis = e.target.value; localStorage.setItem('budget.basis', state.basis); render(); };
  const lo = $('#logout'); if (lo) lo.onclick = () => store.signOut();
}

document.addEventListener('click', (e) => {
  const nav = e.target.closest('#nav [data-view]');
  if (nav) return go(nav.dataset.view);
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const fn = actions[el.dataset.act];
  if (fn) Promise.resolve().then(() => fn(el.dataset, el, e)).catch(fail);
});
document.addEventListener('change', (e) => {
  const el = e.target.closest('[data-change]');
  if (!el) return;
  const fn = actions[el.dataset.change];
  if (fn) Promise.resolve().then(() => fn(el.dataset, el, e)).catch(fail);
});

const DENY = {
  domain: (email) => `${email} 계정은 사용할 수 없습니다. 학교 이메일(@${CONFIG.allowedDomains.join(', @')}) 계정으로 로그인하세요.`,
  member: (email) => `${email} 계정은 아직 등록되지 않았습니다. 예산 담당 관리자에게 사용자 등록을 요청하세요.`,
};

async function boot() {
  store.onError = fail;
  store.onChange(render);
  try { await store.init(); }
  catch (e) { $('#loginMsg').textContent = 'Firebase를 불러오지 못했습니다. 네트워크와 js/config.js 설정을 확인하세요. (' + e.message + ')'; $('#login').hidden = false; return; }
  $('#loginTitle').textContent = CONFIG.schoolName + ' 예산 관리';
  $('#loginBtn').onclick = () => store.signIn().catch((e) => { $('#loginMsg').textContent = '로그인하지 못했습니다: ' + (e.message || e.code); });
  store.onAuth((user, denied) => {
    if (user) {
      $('#login').hidden = true; $('#app').hidden = false;
      shell(); store.setYear(state.year);
    } else {
      $('#app').hidden = true; $('#login').hidden = false;
      $('#loginMsg').textContent = denied ? DENY[denied.reason](denied.email) : '';
    }
  });
}
boot();
