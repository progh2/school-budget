// 대시보드 · 사업/초기 계획 · 예산 변경 · 입금 · 지출
import { store, state, views, actions, sum, ef, $, esc, won, parseWon, today, pct, D, byId, projName, itemLabel, short, badge, can, toast, fail,
  render, go, table, opt, projOptions, codeOptions, itemOptions, openModal, openForm, docsPick, readDocsPick, attachIcons, exportXlsx } from './core.js?v=2';
import { monthly, wishFit, adjTotals, fiscalMonths } from './calc.js?v=2';
import { checkCode } from './costcodes.js?v=2';
import { groupOf } from './edufine.js?v=2';

const extra = () => store.settings.extraCodes || [];
const bar = (p, over) => `<div class="bar ${over ? 'over' : ''}" title="${p}%"><i style="width:${Math.min(100, Math.max(0, p))}%"></i></div>`;
const head = (title, tools = '', sub = '') => `<div class="page-head"><div><h2>${title}</h2>${sub ? `<p class="mute">${sub}</p>` : ''}</div><div class="toolbar">${tools}</div></div>`;
const addBtn = (act, label, data = '') => (can() ? `<button class="btn primary" data-act="${act}" ${data}>＋ ${label}</button>` : '');
const spentLabel = () => (state.basis === 'ef' ? '집행(에듀파인 품의액)' : '지출(앱 기록)');

/* ───────────── 점검 알림 ───────────── */
export function issues() {
  const out = [];
  const d = D();
  for (const it of d.items) {
    const r = sum.items.get(it.id);
    if (r.balance < 0) out.push({ lv: 'err', text: `잔액 초과: ${projName(it.projectId)} › ${short(it.name)} (${won(r.balance)}원)`, view: 'projects', proj: it.projectId });
  }
  for (const p of d.projects) {
    const r = sum.projects.get(p.id);
    if (p.total > 0 && r.current > p.total) out.push({ lv: 'err', text: `배정 초과: ${p.name} — 항목 합계가 사업 총액보다 ${won(r.current - p.total)}원 많습니다.`, view: 'projects', proj: p.id });
    if (r.deposits > 0 && r.spent > r.deposits) out.push({ lv: 'warn', text: `입금 부족: ${p.name} — 집행액이 입금액보다 ${won(r.spent - r.deposits)}원 많습니다.`, view: 'deposits' });
  }
  for (const a of d.adjustments) {
    if (a.type === '예산경정' && adjTotals(a).net !== 0) out.push({ lv: 'warn', text: `경정 불균형: "${a.title}" — 증액과 감액의 합이 0이 아닙니다 (${won(adjTotals(a).net)}원).`, view: 'adjust' });
    if (a.status !== '확정') out.push({ lv: 'info', text: `작성 중인 예산 변경: "${a.title}" — 확정해야 예산현액에 반영됩니다.`, view: 'adjust' });
  }
  const bad = d.items.filter((it) => ['warn', 'error'].includes(checkCode(it.name, it.costCode, { extra: extra() }).level)).length;
  if (bad) out.push({ lv: 'warn', text: `원가통계비목 확인 필요 ${bad}건`, view: 'check' });
  if (ef.snap) {
    const diff = d.items.filter((it) => { const e = ef.byItem.get(it.id); return e && (e.current !== sum.items.get(it.id).current || e.codeDiff); }).length;
    if (diff) out.push({ lv: 'warn', text: `에듀파인 현액과 다른 항목 ${diff}건`, view: 'edufine' });
  }
  const fit = [...wishFit(d, sum).values()].filter((x) => x.fits).length;
  if (fit) out.push({ lv: 'ok', text: `지금 여유액으로 실행할 수 있는 가상 계획 ${fit}건`, view: 'wishes' });
  return out;
}
actions.jump = ({ view, proj }) => { if (proj) state.proj = proj; go(view); };

/* ───────────── 대시보드 ───────────── */
function chart(rows) {
  const W = 760, H = 210, L = 8, B = 26, T = 10;
  const max = Math.max(1, ...rows.flatMap((r) => [r.dep, r.exp, r.plan]));
  const gw = (W - L * 2) / rows.length, bw = Math.min(18, gw / 3.2);
  const y = (v) => T + (H - T - B) * (1 - v / max);
  const g = rows.map((r, i) => {
    const x = L + gw * i + gw / 2;
    const b = (v, dx, cls) => (v > 0 ? `<rect class="${cls}" x="${(x + dx).toFixed(1)}" y="${y(v).toFixed(1)}" width="${bw}" height="${(H - B - y(v)).toFixed(1)}" rx="2"><title>${r.month} ${cls === 'c-dep' ? '입금' : '지출'} ${won(v)}원</title></rect>` : '');
    const pl = r.plan > 0 ? `<line class="c-plan" x1="${x - bw - 3}" x2="${x + bw + 3}" y1="${y(r.plan).toFixed(1)}" y2="${y(r.plan).toFixed(1)}"><title>${r.month} 집행 예정 ${won(r.plan)}원</title></line>` : '';
    return b(r.dep, -bw - 1, 'c-dep') + b(r.exp, 1, 'c-exp') + pl + `<text x="${x}" y="${H - 8}" text-anchor="middle">${Number(r.month.slice(5))}월</text>`;
  }).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="월별 입금·지출 막대그래프"><line class="axis" x1="${L}" x2="${W - L}" y1="${H - B}" y2="${H - B}"/>${g}</svg>
    <div class="legend"><span><i class="c-dep"></i>입금</span><span><i class="c-exp"></i>지출(앱 기록)</span><span><i class="c-plan"></i>집행 예정(산출내역의 예정월)</span><span class="mute">최대 ${won(max)}원</span></div>`;
}

views.dashboard = () => {
  const d = D(), t = sum.total;
  if (!d.projects.length) {
    return head(`${state.year}학년도 예산 현황`) + `<div class="card empty big"><h3>아직 등록된 사업이 없습니다</h3>
      <p>가장 빠른 시작은 에듀파인의 <b>사업관리카드(현액)</b> 엑셀 파일을 올리는 것입니다. 산출내역 앞의 <code>[◆통합-마이스터]</code> 같은 태그별로 사업과 항목이 만들어집니다.</p>
      <p class="toolbar center"><button class="btn primary" data-act="jump" data-view="edufine">에듀파인 엑셀 올리기</button><button class="btn" data-act="jump" data-view="projects">직접 사업 등록</button>
      ${store.mode === 'local' ? '<button class="btn" data-act="seedDemo">체험용 예시 자료 넣기</button>' : ''}</p></div>`;
  }
  const tile = (label, v, subt = '', cls = '') => `<div class="tile ${cls}"><span>${label}</span><b>${won(v)}<small>원</small></b><em>${subt}</em></div>`;
  const iss = issues();
  const prows = d.projects.map((p) => {
    const r = sum.projects.get(p.id), rate = pct(r.spent, r.current);
    return `<tr class="click" data-act="jump" data-view="projects" data-proj="${p.id}"><td><b>${esc(p.name)}</b> ${p.planLocked ? badge('계획 확정', 'info') : ''}<br><small class="mute">${esc(p.dept || '')} ${esc(p.manager || '')}</small></td>
      <td class="num">${won(r.current)}</td><td class="num">${won(r.deposits)}</td><td class="num">${won(r.spent)}</td><td class="num ${r.balance < 0 ? 'neg' : ''}">${won(r.balance)}</td>
      <td class="num">${won(r.free)}</td><td class="rate">${bar(rate, rate > 100)}<small>${rate}%</small></td></tr>`;
  });
  const m = monthly(d, sum, state.year);
  const ym = today().slice(0, 7);
  const due = d.items.filter((it) => it.due && it.due <= ym && !it.done && sum.items.get(it.id).balance > 0).sort((a, b) => a.due.localeCompare(b.due)).slice(0, 8);
  return head(`${state.year}학년도 예산 현황`, '', `${state.year}.3.1. ~ ${state.year + 1}.2.말 · 집행 기준: ${state.basis === 'ef' ? '에듀파인 지출품의액' : '앱에 기록한 지출'}`)
    + `<div class="tiles">${tile('예산현액', t.current, `초기 계획 ${won(t.plan)} · 변경 ${t.adj >= 0 ? '+' : ''}${won(t.adj)}`)}${tile('입금(교부)', t.deposits, `현액 대비 ${pct(t.deposits, t.current)}%`)}
      ${tile(spentLabel(), t.spent, `집행률 ${pct(t.spent, t.current)}%`)}${tile('잔액', t.balance, `입금 기준 잔액 ${won(t.cash)}`, t.balance < 0 ? 'bad' : '')}${tile('여유액', t.free, '가상 계획에 쓸 수 있는 금액', 'accent')}</div>`
    + (iss.length ? `<div class="card"><h3>확인할 일</h3><ul class="issues">${iss.map((i) => `<li class="${i.lv}"><button class="linkish" data-act="jump" data-view="${i.view}" data-proj="${i.proj || ''}">${esc(i.text)}</button></li>`).join('')}</ul></div>` : '')
    + `<div class="card"><h3>사업별 현황</h3>${table([{ h: '사업' }, { h: '예산현액', num: 1 }, { h: '입금', num: 1 }, { h: '집행', num: 1 }, { h: '잔액', num: 1 }, { h: '여유액', num: 1 }, { h: '집행률' }], prows)}</div>`
    + `<div class="card"><h3>월별 입금·지출</h3>${chart(m)}</div>`
    + (due.length ? `<div class="card"><h3>예정월이 지났거나 이번 달인 미집행 항목</h3>${table([{ h: '예정월' }, { h: '사업' }, { h: '산출내역' }, { h: '잔액', num: 1 }],
      due.map((it) => `<tr class="click" data-act="jump" data-view="projects" data-proj="${it.projectId}"><td>${esc(it.due)}</td><td>${esc(projName(it.projectId))}</td><td>${esc(itemLabel(it))}</td><td class="num">${won(sum.items.get(it.id).balance)}</td></tr>`))}</div>` : '');
};

/* ───────────── 사업 · 초기 계획 ───────────── */
views.projects = () => {
  const d = D();
  if (!state.proj && d.projects.length) state.proj = d.projects[0].id;
  const p = byId('projects', state.proj);
  const tools = `${d.projects.length ? `<select data-change="setProj">${projOptions(state.proj)}</select>` : ''}${p && can() ? `<button class="btn" data-act="projEdit" data-id="${p.id}">사업 정보</button>` : ''}${addBtn('projEdit', '사업')}`;
  if (!p) return head('사업 · 초기 계획', tools) + `<div class="empty">사업을 등록하거나 [에듀파인 대조]에서 현액 엑셀을 가져오세요.</div>`;
  const r = sum.projects.get(p.id);
  const items = d.items.filter((i) => i.projectId === p.id).sort((a, b) => (a.sub + a.detail).localeCompare(b.sub + b.detail, 'ko') || (a.costCode || '').localeCompare(b.costCode || '', 'ko') || a.name.localeCompare(b.name, 'ko'));
  let last = '';
  const rows = [];
  for (const it of items) {
    const g = `${it.sub || '(세부사업 미지정)'} › ${it.detail || '(세부항목 미지정)'}`;
    if (g !== last) { rows.push(`<tr class="grp"><td colspan="9">${esc(g)}</td></tr>`); last = g; }
    const x = sum.items.get(it.id), ck = checkCode(it.name, it.costCode, { extra: extra() });
    rows.push(`<tr class="click" data-act="itemEdit" data-id="${it.id}"><td>${esc(it.costCode || '')} ${ck.level === 'error' ? badge('비목 오류', 'err') : ck.level === 'warn' ? badge('확인', 'warn') : ''}</td>
      <td>${esc(short(it.name))}${it.basis ? `<br><small class="mute">${esc(it.basis)}</small>` : ''}</td><td class="num">${won(x.plan)}</td>
      <td class="num ${x.adj < 0 ? 'neg' : ''}">${x.adj ? (x.adj > 0 ? '+' : '') + won(x.adj) : ''}${x.draft ? `<br><small class="mute">작성 중 ${x.draft > 0 ? '+' : ''}${won(x.draft)}</small>` : ''}</td>
      <td class="num"><b>${won(x.current)}</b></td><td class="num">${won(x.spent)}</td><td class="num ${x.balance < 0 ? 'neg' : ''}">${won(x.balance)}</td>
      <td>${esc(it.due || '')}</td><td>${it.done ? badge('집행 완료', 'ok') : x.spent > 0 ? badge('집행 중', 'info') : ''}</td></tr>`);
  }
  const foot = `<tr><td colspan="2">합계 (${items.length}개 항목)</td><td class="num">${won(r.plan)}</td><td class="num">${r.adj ? (r.adj > 0 ? '+' : '') + won(r.adj) : ''}</td><td class="num">${won(r.current)}</td><td class="num">${won(r.spent)}</td><td class="num">${won(r.balance)}</td><td colspan="2"></td></tr>`;
  const info = [p.total > 0 ? `사업 총액 ${won(p.total)}원 · 미배정 ${won(r.unassigned)}원` : '', `입금 ${won(r.deposits)}원`, `여유액 ${won(r.free)}원`, p.efKey ? `에듀파인 묶음 ${esc(p.efKey.replace(/^(tag|grp):/, ''))}` : ''].filter(Boolean).join(' · ');
  return head('사업 · 초기 계획', tools)
    + `<div class="card"><div class="page-head"><div><h3>${esc(p.name)} ${p.planLocked ? badge('계획 확정', 'info') : badge('계획 작성 중', 'warn')}</h3><p class="mute">${info}</p>${p.memo ? `<p class="mute">${esc(p.memo)}</p>` : ''}</div>
      <div class="toolbar">${can() ? `<button class="btn" data-act="planLock" data-id="${p.id}">${p.planLocked ? '계획 확정 해제' : '초기 계획 확정'}</button>` : ''}<button class="btn" data-act="itemsXlsx" data-id="${p.id}">엑셀 내보내기</button>${addBtn('itemEdit', '산출내역')}</div></div>
      ${p.planLocked ? '' : '<p class="note">초기 계획을 작성하는 단계입니다. 확정하면 계획액이 잠기고, 이후 금액 변경은 [예산 변경]의 추경·경정으로만 반영됩니다.</p>'}
      ${table([{ h: '원가통계비목' }, { h: '산출내역' }, { h: '초기 계획', num: 1 }, { h: '변경', num: 1 }, { h: '예산현액', num: 1 }, { h: '집행', num: 1 }, { h: '잔액', num: 1 }, { h: '예정월' }, { h: '상태' }], rows, { foot, empty: '산출내역을 추가하세요.' })}</div>`;
};
actions.setProj = (_, el) => { state.proj = el.value; render(); };

actions.projEdit = ({ id }) => {
  const p = id ? byId('projects', id) : null;
  openForm({
    title: p ? '사업 정보' : '사업 등록', values: p || {},
    fields: [
      { key: 'name', label: '사업명', required: true, placeholder: '예: 마이스터고 운영비' },
      { key: 'kind', label: '구분', type: 'select', options: ['통합(기본운영비 배분)', '목적사업비', '성립전예산', '수익자부담', '기타'] },
      { key: 'total', label: '사업 총액(교부 예정액)', type: 'money', hint: '입력하면 항목에 배정하지 않은 금액을 여유액으로 계산합니다. 모르면 비워 두세요.' },
      { key: 'dept', label: '담당 부서' }, { key: 'manager', label: '담당자' },
      { key: 'efKey', label: '에듀파인 묶음 키', hint: '에듀파인에서 가져온 사업은 자동으로 채워집니다. 예: tag:◆통합-마이스터', cls: 'full' },
      { key: 'memo', label: '메모', type: 'textarea', cls: 'full' },
    ],
    onSave: async (v) => { const nid = await store.save('projects', { ...(p || {}), ...v }); state.proj = nid; },
    onDelete: p && (async () => {
      if (D().items.some((i) => i.projectId === p.id) || D().deposits.some((x) => x.projectId === p.id)) { toast('산출내역이나 입금 기록이 남아 있어 삭제할 수 없습니다.', 'err'); return false; }
      if (!confirm(`"${p.name}" 사업을 삭제할까요?`)) return false;
      await store.remove('projects', p.id);
    }),
  });
};
actions.planLock = async ({ id }) => {
  const p = byId('projects', id);
  if (!p.planLocked && !confirm('초기 계획을 확정할까요?\n확정 후에는 계획액을 직접 고칠 수 없고, 추경·경정으로만 바꿀 수 있습니다.')) return;
  await store.save('projects', { ...p, planLocked: !p.planLocked, planLockedAt: p.planLocked ? null : today() }).catch(fail);
};

actions.itemEdit = ({ id }) => {
  const it = id ? byId('items', id) : null;
  const pid = it?.projectId || state.proj;
  const p = byId('projects', pid);
  if (!p) return toast('먼저 사업을 선택하세요.', 'err');
  const sib = D().items.filter((i) => i.projectId === pid);
  const locked = !!p.planLocked;
  openForm({
    title: it ? '산출내역 수정' : '산출내역 추가', values: it || { plan: locked ? 0 : '', sub: sib[0]?.sub, detail: sib[0]?.detail }, wide: true,
    fields: [
      { key: 'sub', label: '세부사업', list: sib.map((i) => i.sub), placeholder: '예: 전문 교과활동' },
      { key: 'detail', label: '세부항목', list: sib.map((i) => i.detail), placeholder: '예: 전문교과운영' },
      { key: 'costCode', label: '원가통계비목', type: 'select', options: codeOptions(it?.costCode), required: true },
      { key: 'name', label: '산출내역', required: true, placeholder: '에듀파인 산출내역명과 똑같이 적으면 자동 대조됩니다', after: '<div class="hint-line" data-hint></div>' },
      { key: 'plan', label: '초기 계획액', type: 'money', disabled: locked, hint: locked ? '계획이 확정되어 잠겼습니다. 금액은 [예산 변경]에서 바꾸세요.' : '' },
      { key: 'due', label: '집행 예정월', type: 'month' },
      { key: 'basis', label: '산출근거', placeholder: '예: 50,000원 × 20명 × 2회', cls: 'full' },
      { key: 'owner', label: '담당자' },
      { key: 'done', label: '집행 완료 — 남은 잔액을 여유액(가상 계획 재원)으로 계산', type: 'checkbox', cls: 'full' },
      { key: 'memo', label: '메모', type: 'textarea', cls: 'full' },
    ],
    onInput: (form) => {
      const ck = checkCode(form.elements.name.value, form.elements.costCode.value, { extra: extra() });
      const el = $('[data-hint]', form);
      el.className = 'hint-line ' + ck.level;
      el.textContent = ck.level === 'warn' ? `확인 필요: ${ck.msg} → ${ck.suggest} 검토` : ck.level === 'error' && form.elements.costCode.value ? ck.msg : ck.level === 'ok' ? '규칙상 적합: ' + ck.msg : '';
    },
    onSave: async (v) => { if (locked) v.plan = it?.plan || 0; await store.save('items', { ...(it || {}), ...v, projectId: pid }); },
    onDelete: it && (async () => {
      if (D().expenses.some((e) => e.itemId === it.id) || D().adjustments.some((a) => (a.lines || []).some((l) => l.itemId === it.id))) { toast('지출 또는 예산 변경 기록이 연결되어 있어 삭제할 수 없습니다.', 'err'); return false; }
      if (!confirm('이 산출내역을 삭제할까요?')) return false;
      await store.remove('items', it.id);
    }),
  });
};
actions.itemsXlsx = ({ id }) => {
  const p = byId('projects', id);
  const aoa = [['세부사업', '세부항목', '원가통계비목', '산출내역', '산출근거', '초기 계획', '변경', '예산현액', '집행', '잔액', '예정월', '집행 완료', '담당자']];
  for (const it of D().items.filter((i) => i.projectId === id)) { const x = sum.items.get(it.id); aoa.push([it.sub, it.detail, it.costCode, it.name, it.basis, x.plan, x.adj, x.current, x.spent, x.balance, it.due, it.done ? 'Y' : '', it.owner]); }
  exportXlsx(`${state.year}_${p.name}_산출내역.xlsx`, '산출내역', aoa);
};

/* ───────────── 예산 변경 (추경 · 경정) ───────────── */
const ADJ_TYPES = ['추가경정', '예산경정', '성립전예산', '이월', '기타'];
views.adjust = () => {
  const list = [...D().adjustments].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const rows = list.map((a) => {
    const t = adjTotals(a);
    return `<tr class="click" data-act="adjEdit" data-id="${a.id}"><td>${esc(a.date || '')}</td><td>${badge(a.type, a.type === '예산경정' ? 'info' : 'mute')}</td><td><b>${esc(a.title)}</b><br><small>${attachIcons(a)}</small></td>
      <td>${esc(a.projectId ? projName(a.projectId) : '여러 사업')}</td><td class="num">${t.up ? '+' + won(t.up) : ''}</td><td class="num neg">${t.down ? won(t.down) : ''}</td><td class="num"><b>${t.net > 0 ? '+' : ''}${won(t.net)}</b></td>
      <td>${a.status === '확정' ? badge('확정', 'ok') : badge('작성 중', 'warn')} ${a.type === '예산경정' && t.net !== 0 ? badge('불균형', 'err') : ''}</td></tr>`;
  });
  return head('예산 변경', addBtn('adjEdit', '예산 변경'), '추가경정(증감), 예산경정(항목 간 이동), 성립전예산을 기록합니다. "확정"한 변경만 예산현액에 반영됩니다.')
    + `<div class="card">${table([{ h: '일자' }, { h: '구분' }, { h: '제목' }, { h: '사업' }, { h: '증액', num: 1 }, { h: '감액', num: 1 }, { h: '순증감', num: 1 }, { h: '상태' }], rows, { empty: '예산 변경 기록이 없습니다.' })}</div>`;
};

export function openAdjEditor(a, preset) {
  const ro = !can();
  const draft = { projectId: a?.projectId ?? preset?.projectId ?? state.proj ?? '', lines: new Map((a?.lines || preset?.lines || []).map((l) => [l.itemId, l.delta])) };
  const v = { type: a?.type || preset?.type || '추가경정', title: a?.title || preset?.title || '', date: a?.date || today(), status: a?.status || '작성 중', memo: a?.memo || preset?.memo || '' };
  const applied = new Map(a?.status === '확정' ? (a.lines || []).map((l) => [l.itemId, l.delta]) : []);
  const m = openModal({ title: a ? '예산 변경 수정' : '예산 변경 등록', wide: true, body: `<div class="form">
    <div class="f"><label><span>구분</span><select name="type">${ADJ_TYPES.map((t) => opt(t, t, v.type)).join('')}</select></label></div>
    <div class="f"><label><span>일자</span><input type="date" name="date" value="${esc(v.date)}"></label></div>
    <div class="f full"><label><span>제목 <i>*</i></span><input name="title" value="${esc(v.title)}" placeholder="예: 제1회 추가경정 / 실습재료비 → 강사료 경정"></label></div>
    <div class="f"><label><span>대상 사업</span><select name="projectId">${projOptions(draft.projectId, '여러 사업(전체 항목 표시)')}</select></label></div>
    <div class="f"><label><span>상태</span><select name="status">${opt('작성 중', '작성 중 (현액에 미반영)', v.status)}${opt('확정', '확정 (현액에 반영)', v.status)}</select></label></div>
    <div class="f full"><div class="lbl">관련 공문</div>${docsPick('docIds', a?.docIds || [])}</div>
    <div class="f full"><label><span>메모</span><textarea name="memo" rows="2">${esc(v.memo)}</textarea></label></div>
    <div class="f full"><div class="lbl">항목별 증감액 <small class="mute">증액은 양수, 감액은 음수(-)로 입력</small></div><div data-lines></div><div class="adj-foot" data-foot></div></div>
    <div class="form-actions">${a && !ro ? '<button type="button" class="btn danger" data-x="del">삭제</button>' : ''}<span class="sp"></span>${ro ? '' : '<button type="button" class="btn" data-x="newItem">＋ 새 산출내역</button>'}<button type="button" class="btn" data-x="cancel">${ro ? '닫기' : '취소'}</button>${ro ? '' : '<button type="button" class="btn primary" data-x="save">저장</button>'}</div></div>` });
  const q = (n) => $(`[name="${n}"]`, m.el);
  const base = (id) => (sum.items.get(id)?.current || 0) - (applied.get(id) || 0);
  const foot = () => {
    let up = 0, down = 0; const bad = [];
    for (const [id, dl] of draft.lines) { if (dl > 0) up += dl; else down += dl; if (dl && base(id) + dl < (sum.items.get(id)?.spent || 0)) bad.push(short(byId('items', id)?.name)); }
    const net = up + down, type = q('type').value;
    $('[data-foot]', m.el).innerHTML = `<span>증액 <b>+${won(up)}</b></span><span>감액 <b class="neg">${won(down)}</b></span><span>순증감 <b>${net > 0 ? '+' : ''}${won(net)}</b></span>`
      + (type === '예산경정' && net !== 0 ? `<span class="hint-line warn">경정은 증액과 감액의 합이 0이어야 합니다.</span>` : '')
      + (bad.length ? `<span class="hint-line error">변경 후 현액이 이미 집행한 금액보다 작아지는 항목: ${esc(bad.join(', '))}</span>` : '');
  };
  const draw = () => {
    const pid = q('projectId').value;
    const items = D().items.filter((i) => !pid || i.projectId === pid || draft.lines.has(i.id));
    $('[data-lines]', m.el).innerHTML = table([{ h: '산출내역' }, { h: '변경 전 현액', num: 1 }, { h: '집행', num: 1 }, { h: '증감액', num: 1 }, { h: '변경 후', num: 1 }],
      items.map((i) => `<tr><td>${pid ? '' : `<small class="mute">${esc(projName(i.projectId))}</small><br>`}${esc(itemLabel(i))}</td><td class="num">${won(base(i.id))}</td><td class="num">${won(sum.items.get(i.id)?.spent)}</td>
        <td class="num"><input class="money" data-line="${i.id}" inputmode="numeric" value="${draft.lines.get(i.id) ? won(draft.lines.get(i.id)) : ''}" placeholder="0"${ro ? ' disabled' : ''}></td><td class="num after">${won(base(i.id) + (draft.lines.get(i.id) || 0))}</td></tr>`),
      { empty: '이 사업에 산출내역이 없습니다.' });
    foot();
  };
  m.el.addEventListener('input', (e) => {
    const id = e.target.dataset.line;
    if (!id) return;
    const neg = e.target.value.trim().startsWith('-'), digits = e.target.value.replace(/\D/g, '');
    e.target.value = (neg ? '-' : '') + (digits ? Number(digits).toLocaleString('ko-KR') : '');
    const dl = parseWon(e.target.value);
    if (dl) draft.lines.set(id, dl); else draft.lines.delete(id);
    e.target.closest('tr').querySelector('.after').textContent = won(base(id) + dl);
    foot();
  });
  q('projectId').onchange = draw; q('type').onchange = foot;
  $('[data-x=cancel]', m.el).onclick = m.close;
  const ni = $('[data-x=newItem]', m.el);
  if (ni) ni.onclick = () => { const pid = q('projectId').value; if (!pid) return toast('새 산출내역을 넣을 사업을 먼저 고르세요.', 'err'); state.proj = pid; toast('산출내역을 추가한 뒤 이 창에서 증액을 입력하세요.'); actions.itemEdit({}); const t = setInterval(() => { if (document.querySelectorAll('.modal-bg').length === 1) { clearInterval(t); draw(); } }, 300); };
  const del = $('[data-x=del]', m.el);
  if (del) del.onclick = async () => { if (!confirm('이 예산 변경 기록을 삭제할까요? 확정된 변경이면 예산현액이 되돌아갑니다.')) return; await store.remove('adjustments', a.id).catch(fail); m.close(); };
  const save = $('[data-x=save]', m.el);
  if (save) save.onclick = async () => {
    const title = q('title').value.trim();
    if (!title) return toast('제목을 입력하세요.', 'err');
    const lines = [...draft.lines].filter(([, dl]) => dl).map(([itemId, delta]) => ({ itemId, delta }));
    if (!lines.length) return toast('증감액을 하나 이상 입력하세요.', 'err');
    const net = lines.reduce((s, l) => s + l.delta, 0);
    if (q('type').value === '예산경정' && net !== 0 && !confirm(`경정인데 증액과 감액의 합이 0이 아닙니다 (${won(net)}원). 그래도 저장할까요?`)) return;
    try {
      await store.save('adjustments', { ...(a || {}), type: q('type').value, title, date: q('date').value, status: q('status').value, projectId: q('projectId').value, memo: q('memo').value.trim(), docIds: readDocsPick(m.el, 'docIds'), lines });
      m.close(); toast('저장했습니다.');
    } catch (e) { fail(e); }
  };
  draw();
}
actions.adjEdit = ({ id }) => openAdjEditor(id ? byId('adjustments', id) : null);

/* ───────────── 입금 ───────────── */
views.deposits = () => {
  const f = state.f.dep || '';
  const list = D().deposits.filter((x) => !f || x.projectId === f).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const rows = list.map((x) => `<tr class="click" data-act="depEdit" data-id="${x.id}"><td>${esc(x.date || '')}</td><td>${esc(projName(x.projectId))}</td><td>${badge(x.kind || '교부', 'mute')}</td><td>${esc(x.title || '')}<br><small>${attachIcons(x)}</small></td><td class="num ${x.amount < 0 ? 'neg' : ''}"><b>${won(x.amount)}</b></td></tr>`);
  const total = list.reduce((s, x) => s + (x.amount || 0), 0);
  return head('입금', `<select data-change="setF" data-key="dep">${projOptions(f, '전체 사업')}</select>${addBtn('depEdit', '입금')}`, '교육청 교부금·전입금 등 들어온 돈을 날짜별로 기록하고 교부 공문과 연결합니다. 반납은 음수로 입력합니다.')
    + `<div class="card">${table([{ h: '일자' }, { h: '사업' }, { h: '구분' }, { h: '내용 · 관련 공문' }, { h: '금액', num: 1 }], rows, { empty: '입금 기록이 없습니다.', foot: `<tr><td colspan="4">합계 (${list.length}건)</td><td class="num">${won(total)}</td></tr>` })}</div>`;
};
actions.setF = ({ key }, el) => { state.f[key] = el.value; render(); };
actions.depEdit = ({ id }) => {
  const x = id ? byId('deposits', id) : null;
  if (!D().projects.length) return toast('먼저 사업을 등록하세요.', 'err');
  openForm({
    title: x ? '입금 수정' : '입금 등록', values: x || { date: today(), projectId: state.f.dep || state.proj || D().projects[0].id, kind: '교부' },
    fields: [
      { key: 'projectId', label: '사업', type: 'select', options: projOptions(x?.projectId || state.f.dep || state.proj), required: true },
      { key: 'date', label: '입금일', type: 'date', required: true },
      { key: 'kind', label: '구분', type: 'select', options: ['교부', '추가 교부', '전입', '이월', '반납', '기타'] },
      { key: 'amount', label: '금액', type: 'money', neg: true, required: true },
      { key: 'title', label: '내용', placeholder: '예: 1차 교부(50%)', cls: 'full' },
      { key: 'docIds', label: '관련 공문', type: 'docs' },
      { key: 'memo', label: '메모', type: 'textarea', cls: 'full' },
    ],
    onSave: (v) => store.save('deposits', { ...(x || {}), ...v }),
    onDelete: x && (async () => { if (!confirm('이 입금 기록을 삭제할까요?')) return false; await store.remove('deposits', x.id); }),
  });
};

/* ───────────── 지출 ───────────── */
const STAGES = ['품의', '원인행위', '지급완료'];
function expList() {
  const f = state.f;
  return D().expenses.filter((x) => (!f.expProj || x.projectId === f.expProj) && (!f.expMonth || (x.date || '').startsWith(f.expMonth))
    && (!f.expQ || `${x.title} ${x.vendor} ${itemLabel(byId('items', x.itemId))}`.includes(f.expQ))).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
}
views.expenses = () => {
  const f = state.f, list = expList();
  const rows = list.map((x) => `<tr class="click" data-act="expEdit" data-id="${x.id}"><td>${esc(x.date || '')}</td><td>${esc(projName(x.projectId))}<br><small class="mute">${esc(itemLabel(byId('items', x.itemId)))}</small></td>
    <td><b>${esc(x.title || '')}</b>${x.vendor ? `<br><small class="mute">${esc(x.vendor)}</small>` : ''}<br><small>${attachIcons(x)}</small></td><td>${badge(x.stage || '품의', x.stage === '지급완료' ? 'ok' : 'info')}</td><td class="num"><b>${won(x.amount)}</b></td></tr>`);
  const total = list.reduce((s, x) => s + (x.amount || 0), 0);
  const tools = `<select data-change="setF" data-key="expProj">${projOptions(f.expProj, '전체 사업')}</select>
    <select data-change="setF" data-key="expMonth">${opt('', '전체 기간', f.expMonth)}${fiscalMonths(state.year).map((m) => opt(m, m, f.expMonth)).join('')}</select>
    <input type="search" placeholder="적요·거래처 검색" value="${esc(f.expQ || '')}" data-change="setF" data-key="expQ">
    <button class="btn" data-act="expXlsx">엑셀 내보내기</button>${can() ? '<button class="btn" data-act="aiEntry">AI로 입력</button>' : ''}${addBtn('expEdit', '지출')}`;
  return head('지출', tools, '시기별 출금을 기록하고 품의 공문·증빙 파일(PDF·엑셀)을 연결합니다.')
    + (state.basis === 'ef' ? '<p class="note">지금은 집행 기준이 "에듀파인 품의액"입니다. 이 화면의 지출 기록은 증빙 관리와 월별 그래프에 쓰이고, 잔액 계산에는 에듀파인 금액이 쓰입니다.</p>' : '')
    + `<div class="card">${table([{ h: '일자' }, { h: '사업 · 산출내역' }, { h: '적요 · 증빙' }, { h: '단계' }, { h: '금액', num: 1 }], rows, { empty: '지출 기록이 없습니다.', foot: `<tr><td colspan="4">합계 (${list.length}건)</td><td class="num">${won(total)}</td></tr>` })}</div>`;
};
actions.expEdit = ({ id }) => {
  const x = id ? byId('expenses', id) : null;
  if (!D().items.length) return toast('먼저 사업과 산출내역을 등록하세요.', 'err');
  const pid = x?.projectId || state.f.expProj || state.proj || D().projects[0].id;
  openForm({
    title: x ? '지출 수정' : '지출 등록', values: x || { date: today(), stage: '품의' }, wide: true,
    fields: [
      { key: 'projectId', label: '사업', type: 'select', options: projOptions(pid), required: true, onChange: (form, v) => { form.elements.itemId.innerHTML = itemOptions(v, ''); } },
      { key: 'itemId', label: '산출내역', type: 'select', options: itemOptions(pid, x?.itemId), required: true, after: '<div class="hint-line" data-hint></div>' },
      { key: 'date', label: '일자', type: 'date', required: true },
      { key: 'amount', label: '금액', type: 'money', required: true },
      { key: 'title', label: '적요', required: true, placeholder: '예: 3D프린터 필라멘트 구입', cls: 'full' },
      { key: 'vendor', label: '거래처' },
      { key: 'stage', label: '단계', type: 'select', options: STAGES },
      { key: 'docIds', label: '관련 공문(품의 등)', type: 'docs' },
      { key: 'fileIds', label: '사용 근거 · 증빙 파일', type: 'files' },
      { key: 'memo', label: '메모', type: 'textarea', cls: 'full' },
    ],
    onInput: (form) => {
      const it = byId('items', form.elements.itemId.value), el = $('[data-hint]', form);
      if (!it) { el.textContent = ''; return; }
      const r = sum.items.get(it.id), amt = parseWon(form.elements.amount.value), left = r.balance + (x && x.itemId === it.id && state.basis === 'app' ? x.amount : 0) - amt;
      const ck = checkCode(form.elements.title.value, it.costCode, { extra: extra() });
      el.className = 'hint-line ' + (left < 0 ? 'error' : ck.level === 'warn' ? 'warn' : '');
      el.textContent = `저장 후 잔액 ${won(left)}원` + (left < 0 ? ' — 예산을 초과합니다.' : '') + (ck.level === 'warn' ? ` · 비목 확인: ${ck.msg}` : '');
    },
    onSave: (v) => store.save('expenses', { ...(x || {}), ...v }),
    onDelete: x && (async () => { if (!confirm('이 지출 기록을 삭제할까요? (첨부 파일은 [공문·증빙]에 남습니다)')) return false; await store.remove('expenses', x.id); }),
  });
};
actions.expXlsx = () => {
  const aoa = [['일자', '사업', '원가통계비목', '산출내역', '적요', '거래처', '금액', '단계', '관련 공문', '증빙 파일', '메모']];
  for (const x of expList()) {
    const it = byId('items', x.itemId);
    aoa.push([x.date, projName(x.projectId), it?.costCode, it?.name, x.title, x.vendor, x.amount, x.stage, (x.docIds || []).map((i) => byId('docs', i)?.docNo).filter(Boolean).join(', '), (x.fileIds || []).map((i) => byId('files', i)?.name).filter(Boolean).join(', '), x.memo]);
  }
  exportXlsx(`${state.year}_지출내역.xlsx`, '지출', aoa);
};

/* ───────────── 체험용 예시 자료 ───────────── */
actions.seedDemo = async () => {
  const y = state.year, ym = (m) => `${m >= 3 ? y : y + 1}-${String(m).padStart(2, '0')}`;
  const pid = await store.save('projects', { name: '마이스터고 운영비 (예시)', kind: '통합(기본운영비 배분)', total: 30000000, dept: '기획부', efKey: 'tag:◆통합-마이스터', planLocked: true });
  const mk = (detail, costCode, name, plan, due, more = {}) => ({ projectId: pid, sub: '전문 교과활동', detail, costCode, name: '[◆통합-마이스터]' + name, plan, due: ym(due), ...more });
  const ids = await store.saveMany('items', [
    mk('전문교과운영', '교육운영비', '전공동아리실습재료비', 6000000, 4, { basis: '500,000원 × 12개 동아리' }),
    mk('전문교과운영', '운영수당', 'IT캠프강사료', 4000000, 7, { basis: '200,000원 × 4시간 × 5회' }),
    mk('전문교과운영', '일반수용비', '입학설명회홍보물제작비', 5000000, 9, { done: true }),
    mk('전문교과운영', '일반수용비', '그래픽SW사용료', 9000000, 3),
    mk('전문교과운영', '여비', '산업체현장연수여비', 1500000, 8),
    mk('전문교과운영', '일반업무추진비', '교육과정협의회비', 1200000, 5),
    mk('전문교과운영', '일반수용비', '실습실노트북구입비', 2400000, 10),
  ]);
  const did = await store.save('docs', { docNo: '진로직업교육과-1234', title: `${y}년 마이스터고 운영비 교부 알림`, date: `${y}-03-10`, kind: '교부', sender: '서울특별시교육청', projectId: pid });
  await store.saveMany('deposits', [
    { projectId: pid, date: `${y}-03-12`, kind: '교부', amount: 15000000, title: '1차 교부(50%)', docIds: [did] },
    { projectId: pid, date: `${y}-08-20`, kind: '추가 교부', amount: 15000000, title: '2차 교부(50%)' },
  ]);
  const e = (i, m, dd, amount, title, vendor, stage = '지급완료') => ({ projectId: pid, itemId: ids[i], date: `${ym(m)}-${dd}`, amount, title, vendor, stage });
  await store.saveMany('expenses', [e(3, 3, '20', 8400000, '그래픽 SW 연간 사용료', '○○소프트'), e(0, 4, '15', 2300000, '아두이노 키트 외 실습재료', '△△전자'), e(0, 6, '03', 1850000, '3D프린터 필라멘트', '□□테크'),
    e(1, 7, '25', 3200000, 'IT캠프 강사료(4회)', '외부강사'), e(2, 9, '10', 3900000, '입학설명회 리플릿 인쇄', '◇◇기획'), e(5, 5, '14', 280000, '교육과정협의회', '학교 앞 식당'), e(4, 11, '28', 420000, '산업체 현장연수 출장', '', '품의')]);
  await store.save('adjustments', { type: '예산경정', title: '강사료 잔액 → 실습재료비 경정', date: `${y}-10-05`, status: '확정', projectId: pid, lines: [{ itemId: ids[1], delta: -500000 }, { itemId: ids[0], delta: 500000 }] });
  await store.saveMany('wishes', [
    { projectId: pid, title: '실습실 모니터암 20개', amount: 900000, costCode: '일반수용비', priority: 1, status: '대기', basis: '45,000원 × 20개' },
    { projectId: pid, title: 'AI 수업용 GPU 클라우드 크레딧', amount: 1500000, costCode: '일반수용비', priority: 2, status: '대기' },
    { projectId: pid, title: '전공 심화 도서 구입', amount: 800000, costCode: '도서구입비', priority: 3, status: '대기' },
  ]);
  state.proj = pid;
  toast('예시 자료를 넣었습니다.');
};
