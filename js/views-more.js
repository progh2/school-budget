// 가상 계획 · 공문/증빙 · 에듀파인 대조 · 비목 검증 · AI 입력 · 설정
import { store, state, views, actions, sum, ef, $, esc, won, parseWon, today, fsize, D, byId, projName, itemLabel, short, badge, can, toast, fail,
  render, go, table, opt, projOptions, codeOptions, itemOptions, openModal, openForm, attachIcons, latestSnapshot } from './core.js?v=2';
import { wishFit } from './calc.js?v=2';
import { checkCode, CODE_GROUPS } from './costcodes.js?v=2';
import { parseEdufine, groupOf, groupLabel, norm, tagOf } from './edufine.js?v=2';
import { PROVIDERS, getAI, setAI, hasAI, callAI, extractJSON, fileToB64 } from './ai.js?v=2';
import { openAdjEditor } from './views-main.js?v=2';
import { CONFIG } from './config.js?v=2';

const extra = () => store.settings.extraCodes || [];
const head = (title, tools = '', sub = '') => `<div class="page-head"><div><h2>${title}</h2>${sub ? `<p class="mute">${sub}</p>` : ''}</div><div class="toolbar">${tools}</div></div>`;
const addBtn = (act, label) => (can() ? `<button class="btn primary" data-act="${act}">＋ ${label}</button>` : '');

/* ───────────── 가상 계획 ───────────── */
views.wishes = () => {
  const d = D(), fit = wishFit(d, sum);
  const order = { 대기: 0, 보류: 1, 채택: 2 };
  const list = [...d.wishes].sort((a, b) => (order[a.status] ?? 0) - (order[b.status] ?? 0) || (a.priority || 9) - (b.priority || 9));
  const rows = list.map((w) => {
    const f = fit.get(w.id);
    const st = w.status === '채택' ? badge('채택됨', 'ok') : w.status === '보류' ? badge('보류', 'mute') : f?.fits ? badge('지금 실행 가능', 'ok') : badge(`${won(f?.short)}원 부족`, 'warn');
    return `<tr class="click" data-act="wishEdit" data-id="${w.id}"><td class="num">${w.priority || ''}</td><td><b>${esc(w.title)}</b>${w.basis ? `<br><small class="mute">${esc(w.basis)}</small>` : ''}</td>
      <td>${w.projectId ? esc(projName(w.projectId)) : '<span class="mute">재원 미정</span>'}</td><td>${esc(w.costCode || '')}</td><td class="num"><b>${won(w.amount)}</b></td><td>${st}</td>
      <td>${w.status === '대기' && can() ? `<button class="btn sm" data-act="wishAdopt" data-id="${w.id}">채택</button>` : ''}</td></tr>`;
  });
  const free = d.projects.map((p) => `<span class="chip">${esc(p.name)} <b>${won(sum.projects.get(p.id).free)}원</b></span>`).join('');
  return head('가상 계획', addBtn('wishEdit', '가상 계획'), '지금은 예산이 없어 못 하지만 돈이 남으면 하고 싶은 일을 우선순위와 함께 적어 둡니다.')
    + `<div class="card"><h3>사업별 여유액</h3><p>${free || '<span class="mute">사업이 없습니다.</span>'}</p>
      <p class="note">여유액 = "집행 완료"로 표시한 산출내역의 남은 잔액 + 사업 총액 중 아직 항목에 배정하지 않은 금액. 우선순위가 높은(숫자가 작은) 계획부터 여유액을 채워 실행 가능 여부를 표시합니다. [채택]하면 새 산출내역과 경정(또는 추경) 초안이 "작성 중" 상태로 만들어집니다.</p></div>`
    + `<div class="card">${table([{ h: '순위', num: 1 }, { h: '하고 싶은 일' }, { h: '재원 사업' }, { h: '예상 비목' }, { h: '예상 금액', num: 1 }, { h: '상태' }, { h: '' }], rows, { empty: '가상 계획이 없습니다.' })}</div>`;
};
actions.wishEdit = ({ id }) => {
  const w = id ? byId('wishes', id) : null;
  openForm({
    title: w ? '가상 계획 수정' : '가상 계획 등록', values: w || { priority: 3, status: '대기', projectId: state.proj },
    fields: [
      { key: 'title', label: '하고 싶은 일', required: true, cls: 'full' },
      { key: 'projectId', label: '재원으로 쓸 사업', type: 'select', options: projOptions(w ? w.projectId : state.proj, '미정') },
      { key: 'costCode', label: '예상 비목', type: 'select', options: codeOptions(w?.costCode) },
      { key: 'amount', label: '예상 금액', type: 'money', required: true },
      { key: 'priority', label: '우선순위 (1이 가장 먼저)', type: 'select', options: ['1', '2', '3', '4', '5'] },
      { key: 'basis', label: '산출근거', cls: 'full', placeholder: '예: 45,000원 × 20개' },
      { key: 'status', label: '상태', type: 'select', options: ['대기', '보류', '채택'] },
      { key: 'memo', label: '메모', type: 'textarea', cls: 'full' },
    ],
    onSave: (v) => store.save('wishes', { ...(w || {}), ...v, priority: Number(v.priority) }),
    onDelete: w && (async () => { if (!confirm('이 가상 계획을 삭제할까요?')) return false; await store.remove('wishes', w.id); }),
  });
};
actions.wishAdopt = ({ id }) => {
  const w = byId('wishes', id);
  if (!w.projectId) return toast('먼저 이 계획의 "재원으로 쓸 사업"을 정하세요.', 'err');
  const sib = D().items.filter((i) => i.projectId === w.projectId);
  const p = sum.projects.get(w.projectId);
  openForm({
    title: '가상 계획 채택', saveLabel: '산출내역과 변경 초안 만들기',
    values: { name: w.title, costCode: w.costCode, amount: w.amount, sub: sib[0]?.sub, detail: sib[0]?.detail },
    fields: [
      { type: 'html', html: `<p class="note">${esc(projName(w.projectId))}의 여유액은 <b>${won(p.free)}원</b>입니다 (집행 완료 잔액 ${won(p.doneFree)}원 + 미배정 ${won(Math.max(p.unassigned, 0))}원).</p>` },
      { key: 'sub', label: '세부사업', list: sib.map((i) => i.sub) }, { key: 'detail', label: '세부항목', list: sib.map((i) => i.detail) },
      { key: 'costCode', label: '원가통계비목', type: 'select', options: codeOptions(w.costCode), required: true },
      { key: 'name', label: '산출내역', required: true },
      { key: 'amount', label: '채택 금액', type: 'money', required: true },
    ],
    onSave: async (v) => {
      const itemId = await store.save('items', { projectId: w.projectId, sub: v.sub, detail: v.detail, costCode: v.costCode, name: v.name, plan: 0, basis: w.basis || '', memo: '가상 계획에서 채택' });
      const lines = [{ itemId, delta: v.amount }];
      let need = v.amount;
      const done = D().items.filter((i) => i.projectId === w.projectId && i.done).map((i) => ({ i, bal: sum.items.get(i.id)?.balance || 0 })).filter((x) => x.bal > 0).sort((a, b) => b.bal - a.bal);
      for (const { i, bal } of done) { if (need <= 0) break; const take = Math.min(bal, need); lines.push({ itemId: i.id, delta: -take }); need -= take; }
      const type = need === 0 ? '예산경정' : '추가경정';
      const adjId = await store.save('adjustments', { type, title: `가상 계획 채택: ${v.name}`, date: today(), status: '작성 중', projectId: w.projectId, lines,
        memo: need > 0 ? `집행 완료 잔액으로 채우지 못한 ${won(need)}원은 미배정액(또는 추가 재원)에서 증액하는 것으로 잡았습니다.` : '집행 완료 항목의 잔액을 감액해 재원으로 잡았습니다.' });
      await store.save('wishes', { ...w, status: '채택', itemId, adjId });
      toast('산출내역과 예산 변경 초안을 만들었습니다. 내용을 확인하고 "확정"으로 바꾸세요.');
      state.view = 'adjust';
      setTimeout(() => { render(); const a = byId('adjustments', adjId); if (a) openAdjEditor(a); }, 400);
    },
  });
};

/* ───────────── 공문 · 증빙 ───────────── */
function fileUses() {
  const m = new Map();
  const add = (id, label) => m.set(id, [...(m.get(id) || []), label]);
  for (const d of D().docs) for (const id of d.fileIds || []) add(id, `공문 ${d.docNo || d.title}`);
  for (const e of D().expenses) for (const id of e.fileIds || []) add(id, `지출 ${e.date} ${e.title}`);
  return m;
}
const docLinks = (id) => ['deposits', 'expenses', 'adjustments'].reduce((n, c) => n + D()[c].filter((x) => (x.docIds || []).includes(id)).length, 0);
views.docs = () => {
  const q = state.f.docQ || '';
  const docs = D().docs.filter((d) => !q || `${d.docNo} ${d.title} ${d.sender}`.includes(q)).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const rows = docs.map((d) => `<tr class="click" data-act="docEdit" data-id="${d.id}"><td>${esc(d.date || '')}</td><td>${esc(d.docNo || '')}</td><td><b>${esc(d.title)}</b><br><small class="mute">${esc(d.sender || '')}</small> <small>${attachIcons({ fileIds: d.fileIds })}</small></td>
    <td>${badge(d.kind || '기타', 'mute')}</td><td>${d.projectId ? esc(projName(d.projectId)) : ''}</td><td class="num">${docLinks(d.id) || ''}</td></tr>`);
  const uses = fileUses();
  const files = [...D().files].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  const frows = files.map((f) => `<tr><td><button class="linkish" data-act="openFile" data-id="${f.id}">📎 ${esc(f.name)}</button></td><td class="num">${fsize(f.size)}</td><td>${esc((f.createdAt || '').slice(0, 10))}</td>
    <td>${uses.get(f.id) ? esc(uses.get(f.id).join(' / ')) : badge('연결 없음', 'warn')}</td><td>${can() ? `<button class="btn sm danger" data-act="fileDel" data-id="${f.id}">삭제</button>` : ''}</td></tr>`);
  return head('공문 · 증빙', `<input type="search" placeholder="문서번호·제목 검색" value="${esc(q)}" data-change="setF" data-key="docQ">${addBtn('docEdit', '공문')}`, '교부·계획·정산 공문을 등록해 두면 입금·지출·예산 변경에서 골라 연결할 수 있습니다.')
    + `<div class="card"><h3>공문</h3>${table([{ h: '일자' }, { h: '문서번호' }, { h: '제목 · 파일' }, { h: '구분' }, { h: '사업' }, { h: '연결', num: 1 }], rows, { empty: '등록된 공문이 없습니다.' })}</div>`
    + `<div class="card"><h3>올린 파일 전체</h3>${table([{ h: '파일' }, { h: '크기', num: 1 }, { h: '올린 날' }, { h: '연결된 곳' }, { h: '' }], frows, { empty: '올린 파일이 없습니다.' })}</div>`;
};
actions.docEdit = ({ id }) => {
  const d = id ? byId('docs', id) : null;
  openForm({
    title: d ? '공문 수정' : '공문 등록', values: d || { date: today(), kind: '교부', projectId: state.proj }, wide: true,
    fields: [
      { key: 'docNo', label: '문서번호', placeholder: '예: 진로직업교육과-1234' },
      { key: 'date', label: '시행(접수)일', type: 'date' },
      { key: 'title', label: '제목', required: true, cls: 'full' },
      { key: 'kind', label: '구분', type: 'select', options: ['교부', '계획', '예산 변경', '품의', '정산', '안내', '기타'] },
      { key: 'sender', label: '발신 기관(부서)' },
      { key: 'projectId', label: '관련 사업', type: 'select', options: projOptions(d ? d.projectId : state.proj, '없음') },
      { key: 'fileIds', label: '공문 파일(본문·붙임)', type: 'files' },
      { key: 'memo', label: '메모', type: 'textarea', cls: 'full' },
    ],
    onSave: (v) => store.save('docs', { ...(d || {}), ...v }),
    onDelete: d && (async () => { if (!confirm('이 공문 기록을 삭제할까요? 연결된 입금·지출의 연결 표시도 사라집니다. (파일은 남습니다)')) return false; await store.remove('docs', d.id); }),
  });
};
actions.fileDel = async ({ id }) => {
  const f = byId('files', id);
  if (!confirm(`"${f.name}" 파일을 완전히 삭제할까요? 되돌릴 수 없습니다.`)) return;
  await store.removeFile(f).catch(fail);
};

/* ───────────── 에듀파인 대조 ───────────── */
views.edufine = () => {
  const d = D(), snap = ef.snap;
  const up = can() ? `<label class="btn primary">현액 엑셀 올리기<input type="file" accept=".xlsx,.xls" hidden data-change="efUpload"></label>` : '';
  if (!snap) return head('에듀파인 대조', up) + `<div class="card empty big"><h3>사업관리카드(현액) 엑셀을 올려 주세요</h3><p>K-에듀파인 › 학교회계 › 예산 › 사업관리카드(현액) 화면에서 내려받은 엑셀 파일을 그대로 올리면 됩니다.<br>머리글이 <code>세부사업 · 세부항목 · 원가통계비목 · 산출내역 · 예산액 · 증감액 · 예산현액 …</code> 인 파일입니다.</p></div>`;
  const managed = new Set(d.projects.map((p) => p.efKey).filter(Boolean));
  // 묶음 목록
  const groups = new Map();
  ef.rows.forEach((r, i) => { const k = groupOf(r); const g = groups.get(k) || groups.set(k, { key: k, label: groupLabel(r), n: 0, sum: 0, fresh: 0 }).get(k); g.n++; g.sum += r.current; if (!ef.used.has(i)) g.fresh++; });
  const gl = [...groups.values()].sort((a, b) => b.sum - a.sum);
  const gRow = (g) => `<label class="grow"><input type="checkbox" name="efGroup" value="${esc(g.key)}"${g.fresh ? '' : ' disabled'}> <span>${esc(g.label)}</span> ${managed.has(g.key) ? badge('관리 중', 'ok') : ''}
    <small class="mute">${g.n}개 항목 · ${won(g.sum)}원${g.fresh && g.fresh < g.n ? ` · 새 항목 ${g.fresh}개` : g.fresh ? '' : ' · 모두 가져옴'}</small></label>`;
  const tagged = gl.filter((g) => g.key.startsWith('tag:')), plain = gl.filter((g) => g.key.startsWith('grp:'));
  // 대조표
  const only = state.f.efOnly ?? '1';
  const rows = [];
  let nDiff = 0;
  for (const it of d.items) {
    const e = ef.byItem.get(it.id), x = sum.items.get(it.id);
    const p = byId('projects', it.projectId);
    if (!e && !p?.efKey) continue;
    let st = badge('일치', 'ok'), bad = false;
    if (!e) { st = badge('앱에만 있음', 'warn'); bad = true; }
    else if (e.current !== x.current) { st = badge('현액 다름', 'err'); bad = true; }
    else if (e.codeDiff) { st = badge(`비목 다름 (에듀파인: ${e.code})`, 'warn'); bad = true; }
    else if (state.basis === 'app' && e.pumui !== x.appSpent) { st = badge('집행액 다름', 'info'); }
    if (bad) nDiff++;
    if (only === '1' && !bad) continue;
    rows.push(`<tr><td><small class="mute">${esc(projName(it.projectId))}</small><br>${esc(short(it.name))}</td><td>${esc(it.costCode)}</td><td class="num">${won(x.current)}</td><td class="num">${e ? won(e.current) : '-'}</td>
      <td class="num ${e && e.current !== x.current ? 'neg' : ''}">${e ? won(e.current - x.current) : ''}</td><td class="num">${won(x.appSpent)}</td><td class="num">${e ? won(e.pumui) : '-'}</td><td class="num">${e ? won(e.wonin) : '-'}</td><td class="num">${e ? won(e.paid) : '-'}</td><td>${st}</td></tr>`);
  }
  let nNew = 0;
  ef.rows.forEach((r, i) => {
    if (ef.used.has(i) || !managed.has(groupOf(r))) return;
    nNew++; nDiff++;
    rows.push(`<tr><td><small class="mute">${esc(groupLabel(r))}</small><br>${esc(short(r.name))}</td><td>${esc(r.code)}</td><td class="num">-</td><td class="num">${won(r.current)}</td><td class="num"></td><td class="num">-</td><td class="num">${won(r.pumui)}</td><td class="num">${won(r.wonin)}</td><td class="num">${won(r.paid)}</td><td>${badge('에듀파인에만 있음', 'warn')}</td></tr>`);
  });
  const snaps = [...d.snapshots].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  return head('에듀파인 대조', up, `최근 파일: ${esc(snap.fileName)} (${esc((snap.createdAt || '').slice(0, 10))} 올림 · ${snap.count}개 산출내역 · 현액 합계 ${won(snap.total)}원)`)
    + `<div class="card"><div class="page-head"><h3>앱과 에듀파인 비교 ${nDiff ? badge(`다른 항목 ${nDiff}건`, 'err') : badge('모두 일치', 'ok')}</h3><div class="toolbar">
        <select data-change="setF" data-key="efOnly">${opt('1', '다른 항목만', only)}${opt('0', '전체 보기', only)}</select>
        ${can() && nNew ? `<button class="btn" data-act="efImportManaged">에듀파인에만 있는 ${nNew}건 가져오기</button>` : ''}${can() ? `<button class="btn" data-act="efSync">현액·비목을 에듀파인에 맞추기</button>` : ''}</div></div>
      ${table([{ h: '산출내역' }, { h: '비목' }, { h: '앱 현액', num: 1 }, { h: '에듀파인 현액', num: 1 }, { h: '차이', num: 1 }, { h: '앱 지출', num: 1 }, { h: '품의액', num: 1 }, { h: '원인행위액', num: 1 }, { h: '지급액', num: 1 }, { h: '상태' }], rows,
    { empty: managed.size || d.items.length ? '다른 항목이 없습니다.' : '아직 관리 중인 사업이 없습니다. 아래에서 가져올 묶음을 고르세요.' })}</div>`
    + (can() ? `<div class="card"><div class="page-head"><div><h3>에듀파인에서 사업·산출내역 가져오기</h3><p class="mute">산출내역 앞의 [태그]별로 한 사업이 됩니다. 예산액은 초기 계획으로, 증감액은 확정된 예산 변경으로 들어갑니다.</p></div>
        <div class="toolbar"><button class="btn primary" data-act="efImport">선택한 묶음 가져오기</button></div></div>
      <div class="groups">${tagged.map(gRow).join('')}</div>
      ${plain.length ? `<details><summary>태그가 없는 항목 (세부사업 › 세부항목별, ${plain.length}묶음)</summary><div class="groups">${plain.map(gRow).join('')}</div></details>` : ''}</div>` : '')
    + `<div class="card"><h3>올린 파일 기록</h3>${table([{ h: '올린 날' }, { h: '파일' }, { h: '산출내역 수', num: 1 }, { h: '현액 합계', num: 1 }, { h: '' }],
      snaps.map((s, i) => `<tr><td>${esc((s.createdAt || '').slice(0, 16).replace('T', ' '))}</td><td>${esc(s.fileName)} ${i === 0 ? badge('대조 기준', 'ok') : ''}</td><td class="num">${s.count}</td><td class="num">${won(s.total)}</td><td>${can() ? `<button class="btn sm danger" data-act="efSnapDel" data-id="${s.id}">삭제</button>` : ''}</td></tr>`))}</div>`;
};
actions.efUpload = async (_, el) => {
  const file = el.files[0];
  if (!file) return;
  try {
    const { rows, total } = parseEdufine(window.XLSX, new Uint8Array(await file.arrayBuffer()));
    await store.save('snapshots', { fileName: file.name, date: today(), count: rows.length, total, rowsJson: JSON.stringify(rows) });
    toast(`${rows.length}개 산출내역을 읽었습니다.`);
  } catch (e) { fail(e); }
  el.value = '';
};
actions.efSnapDel = async ({ id }) => { if (confirm('이 파일 기록을 삭제할까요?')) await store.remove('snapshots', id).catch(fail); };

async function importGroups(keys) {
  const todo = new Map();
  ef.rows.forEach((r, i) => { const k = groupOf(r); if (keys.has(k) && !ef.used.has(i)) (todo.get(k) || todo.set(k, []).get(k)).push(r); });
  let nItems = 0;
  for (const [k, rows] of todo) {
    let p = D().projects.find((x) => x.efKey === k);
    const pid = p ? p.id : await store.save('projects', { name: tagOf(rows[0].name) ? tagOf(rows[0].name).replace(/^[◆★■●▶]+/, '').replace(/^통합-/, '') : `${rows[0].sub} › ${rows[0].detail}`, kind: /목적/.test(k) ? '목적사업비' : '통합(기본운영비 배분)', efKey: k, planLocked: true, memo: `에듀파인 ${groupLabel(rows[0])} 에서 가져옴` });
    const ids = await store.saveMany('items', rows.map((r) => ({ projectId: pid, sub: r.sub, detail: r.detail, costCode: r.code, name: r.name, plan: r.budget, owner: '' })));
    const lines = rows.map((r, i) => ({ itemId: ids[i], delta: r.change })).filter((l) => l.delta);
    if (lines.length) await store.save('adjustments', { type: '기타', title: `에듀파인 증감액 반영 (${ef.snap.fileName})`, date: today(), status: '확정', projectId: pid, lines, memo: '가져오기 시점까지 에듀파인에 반영된 추경·경정 누계입니다.' });
    nItems += rows.length;
    state.proj = pid;
  }
  return nItems;
}
actions.efImport = async () => {
  const keys = new Set([...document.querySelectorAll('input[name=efGroup]:checked')].map((c) => c.value));
  if (!keys.size) return toast('가져올 묶음을 선택하세요.', 'err');
  try { const n = await importGroups(keys); toast(`${keys.size}개 사업, ${n}개 산출내역을 가져왔습니다.`); go('projects'); } catch (e) { fail(e); }
};
actions.efImportManaged = async () => {
  const keys = new Set(D().projects.map((p) => p.efKey).filter(Boolean));
  try { const n = await importGroups(keys); toast(`${n}개 산출내역을 가져왔습니다.`); } catch (e) { fail(e); }
};
actions.efSync = async () => {
  const lines = [], codes = [];
  for (const it of D().items) {
    const e = ef.byItem.get(it.id);
    if (!e) continue;
    const delta = e.current - sum.items.get(it.id).current;
    if (delta) lines.push({ itemId: it.id, delta });
    if (e.codeDiff) codes.push({ ...it, costCode: e.code });
  }
  if (!lines.length && !codes.length) return toast('맞출 항목이 없습니다.');
  if (!confirm(`에듀파인 기준으로 맞춥니다.\n· 현액 차이 ${lines.length}건 → "에듀파인 현액 맞춤" 예산 변경(확정) 1건으로 기록\n· 비목 차이 ${codes.length}건 → 산출내역의 비목 변경\n진행할까요?`)) return;
  try {
    if (lines.length) await store.save('adjustments', { type: '기타', title: `에듀파인 현액 맞춤 (${ef.snap.fileName})`, date: today(), status: '확정', projectId: '', lines, memo: '에듀파인 현액과 앱 현액의 차이를 한 번에 맞춘 기록입니다. 실제 추경·경정 내용으로 제목을 바꿔 두면 좋습니다.' });
    if (codes.length) await store.saveMany('items', codes);
    toast('에듀파인 기준으로 맞췄습니다.');
  } catch (e) { fail(e); }
};

/* ───────────── 비목 검증 ───────────── */
const aiCheck = new Map(); // id → {verdict, suggest, reason}
function checkTargets() {
  const pf = state.f.ckProj || '';
  const out = [];
  for (const it of D().items) if (!pf || it.projectId === pf) out.push({ id: it.id, kind: '산출내역', projectId: it.projectId, name: it.name, code: it.costCode, amount: sum.items.get(it.id).current, basis: it.basis || '' });
  for (const e of D().expenses) { const it = byId('items', e.itemId); if (it && (!pf || e.projectId === pf)) out.push({ id: e.id, kind: '지출', projectId: e.projectId, name: e.title, code: it.costCode, amount: e.amount, basis: `산출내역: ${short(it.name)}` }); }
  return out;
}
views.check = () => {
  const only = state.f.ckOnly ?? '1';
  const all = checkTargets().map((t) => ({ ...t, ck: checkCode(t.name, t.code, { extra: extra() }), ai: aiCheck.get(t.id) }));
  const isBad = (t) => ['warn', 'error'].includes(t.ck.level) || (t.ai && t.ai.verdict !== '적합');
  const list = all.filter((t) => only === '0' || isBad(t));
  const rows = list.map((t) => {
    const lv = t.ck.level === 'error' ? badge('오류', 'err') : t.ck.level === 'warn' ? badge('확인 필요', 'warn') : t.ck.level === 'ok' ? badge('규칙상 적합', 'ok') : badge('해당 규칙 없음', 'mute');
    const sg = t.ck.suggest || (t.ai?.verdict !== '적합' ? t.ai?.suggest : '');
    const aiCell = t.ai ? `${badge('AI: ' + t.ai.verdict, t.ai.verdict === '적합' ? 'ok' : t.ai.verdict === '부적합' ? 'err' : 'warn')}<br><small>${esc(t.ai.reason || '')}${t.ai.suggest && t.ai.verdict !== '적합' ? ` → <b>${esc(t.ai.suggest)}</b>` : ''}</small>` : '';
    return `<tr><td>${badge(t.kind, 'mute')}</td><td><small class="mute">${esc(projName(t.projectId))}</small><br>${esc(short(t.name))}</td><td>${esc(t.code || '(없음)')}</td><td class="num">${won(t.amount)}</td>
      <td>${lv}<br><small>${esc(t.ck.msg)}${t.ck.suggest ? ` → <b>${esc(t.ck.suggest)}</b>` : ''}</small></td><td>${aiCell}</td>
      <td>${t.kind === '산출내역' && sg && sg !== t.code && can() ? `<button class="btn sm" data-act="applyCode" data-id="${t.id}" data-code="${esc(sg)}">${esc(sg)}(으)로 변경</button>` : ''}</td></tr>`;
  });
  const nBad = all.filter(isBad).length;
  return head('원가통계비목 검증', `<select data-change="setF" data-key="ckProj">${projOptions(state.f.ckProj, '전체 사업')}</select><select data-change="setF" data-key="ckOnly">${opt('1', '확인할 항목만', only)}${opt('0', '전체 보기', only)}</select>
      <button class="btn primary" data-act="aiVerify">AI 검증 (${all.length}건)</button>`,
    '산출내역·지출 이름과 비목이 어울리는지 규칙으로 먼저 걸러 내고, AI 키가 있으면 한 번 더 검토합니다.')
    + `<div class="card"><p class="note">규칙은 학교회계 예산편성 지침의 비목 설명을 바탕으로 한 1차 점검입니다. 최종 판단은 교육청 지침과 행정실 확인이 기준입니다. 전체 ${all.length}건 중 확인 필요 <b>${nBad}건</b>.</p>
      ${table([{ h: '종류' }, { h: '이름' }, { h: '현재 비목' }, { h: '금액', num: 1 }, { h: '규칙 점검' }, { h: 'AI 의견' }, { h: '' }], rows, { empty: '확인할 항목이 없습니다.' })}</div>`;
};
actions.applyCode = async ({ id, code }) => { const it = byId('items', id); if (it && confirm(`비목을 "${code}"(으)로 바꿀까요? 에듀파인의 비목도 같이 바꿔야 합니다.`)) await store.save('items', { ...it, costCode: code }).catch(fail); };
const codeGuide = () => CODE_GROUPS.map((g) => `[${g.group}] ` + g.codes.map(([c, d]) => (d ? `${c}(${d})` : c)).join(', ')).join('\n') + (extra().length ? `\n[학교 추가 비목] ${extra().join(', ')}` : '');
actions.aiVerify = async (_, el) => {
  if (!hasAI()) return toast('이 브라우저에 AI 키가 없습니다. [설정]에서 등록하세요.', 'err');
  const targets = checkTargets();
  if (!targets.length) return toast('검증할 항목이 없습니다.');
  if (targets.length > 150 && !confirm(`${targets.length}건을 AI로 검증합니다. 사업을 골라 범위를 줄일 수도 있습니다. 계속할까요?`)) return;
  el.disabled = true;
  try {
    for (let i = 0; i < targets.length; i += 40) {
      el.textContent = `AI 검증 중… ${Math.min(i + 40, targets.length)}/${targets.length}`;
      const part = targets.slice(i, i + 40);
      const text = await callAI({
        system: `너는 한국 공립학교 학교회계(K-에듀파인) 세출예산의 원가통계비목을 검토하는 전문가다. 각 항목의 이름·산출근거와 지정된 비목이 어울리는지 판정한다.\n사용할 수 있는 비목:\n${codeGuide()}\n\n출력은 JSON 배열만. 각 원소: {"id":"...","verdict":"적합"|"확인"|"부적합","suggest":"더 알맞은 비목명(없으면 빈 문자열)","reason":"한 문장 근거"}. 이름만으로 판단이 어려우면 "확인"으로 하고 무엇을 확인해야 하는지 적는다. 목록에 없는 비목은 제안하지 않는다.`,
        user: JSON.stringify(part.map((t) => ({ id: t.id, 종류: t.kind, 이름: t.name, 지정비목: t.code, 금액: t.amount, 근거: t.basis }))),
      });
      for (const r of extractJSON(text)) if (r?.id) aiCheck.set(r.id, { verdict: ['적합', '확인', '부적합'].includes(r.verdict) ? r.verdict : '확인', suggest: r.suggest || '', reason: r.reason || '' });
    }
    toast('AI 검증을 마쳤습니다.');
  } catch (e) { fail(e); }
  render();
};

/* ───────────── AI로 지출 입력 ───────────── */
actions.aiEntry = () => {
  if (!hasAI()) return toast('이 브라우저에 AI 키가 없습니다. [설정]에서 등록하세요.', 'err');
  if (!D().items.length) return toast('먼저 사업과 산출내역을 등록하세요.', 'err');
  const pid0 = state.f.expProj || state.proj || D().projects[0].id;
  const m = openModal({ title: 'AI로 지출 입력', wide: true, body: `<div class="form">
    <div class="f"><label><span>사업</span><select name="pid">${projOptions(pid0)}</select></label></div>
    <div class="f"><label><span>자료 파일 (PDF · 이미지 · 엑셀 · CSV)</span><input type="file" name="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.xlsx,.xls,.csv"></label></div>
    <div class="f full"><label><span>붙여 넣을 내용</span><textarea name="text" rows="5" placeholder="품의 내용, 견적·영수증 내용, 카드 사용 내역, 메모 등을 그대로 붙여 넣으세요."></textarea></label></div>
    <label class="f check full"><input type="checkbox" name="attach" checked> <span>올린 파일을 저장하는 지출의 증빙으로 첨부</span></label>
    <div class="f full"><small class="mute">자료는 이 브라우저에서 설정한 AI 서비스로 직접 전송됩니다. 개인정보가 담긴 자료는 가린 뒤 사용하세요. AI가 뽑은 결과는 저장 전에 반드시 확인하세요.</small></div>
    <div class="form-actions"><span class="sp"></span><button type="button" class="btn" data-x="cancel">닫기</button><button type="button" class="btn primary" data-x="run">AI에게 맡기기</button></div>
    <div class="f full" data-out></div></div>` });
  const q = (n) => $(`[name="${n}"]`, m.el);
  $('[data-x=cancel]', m.el).onclick = m.close;
  let srcFile = null;
  $('[data-x=run]', m.el).onclick = async (ev) => {
    const btn = ev.target, pid = q('pid').value, file = q('file').files[0];
    let text = q('text').value.trim(), att = null;
    try {
      if (file) {
        if (/\.(xlsx|xls|csv)$/i.test(file.name)) {
          const wb = window.XLSX.read(new Uint8Array(await file.arrayBuffer()), { type: 'array' });
          text += '\n\n[첨부 표: ' + file.name + ']\n' + wb.SheetNames.map((n) => window.XLSX.utils.sheet_to_csv(wb.Sheets[n])).join('\n').slice(0, 30000);
        } else att = { mime: file.type || (/\.pdf$/i.test(file.name) ? 'application/pdf' : 'image/png'), b64: await fileToB64(file), name: file.name };
      }
      if (!text && !att) return toast('내용을 붙여 넣거나 파일을 고르세요.', 'err');
      btn.disabled = true; btn.textContent = 'AI가 읽는 중…';
      const items = D().items.filter((i) => i.projectId === pid);
      const out = await callAI({
        system: `너는 한국 학교회계 지출 기록을 정리하는 도우미다. 사용자가 준 자료(품의 내용, 견적서, 영수증, 사용 내역 표 등)에서 지출 건을 뽑아 JSON 배열만 출력한다.\n각 원소: {"date":"YYYY-MM-DD 또는 빈 문자열","title":"적요(무엇을 샀는지/했는지 짧게)","vendor":"거래처 또는 빈 문자열","amount":정수(원, 부가세 포함 합계),"itemId":"아래 산출내역 중 가장 알맞은 id 또는 빈 문자열","reason":"그 산출내역을 고른 이유 한 문장"}\n자료에 없는 값은 지어내지 말고 빈 문자열로 둔다. 한 문서가 한 건의 지출이면 품목을 나누지 말고 합계 한 건으로 만든다. 오늘 날짜: ${today()}`,
        user: `[이 사업의 산출내역]\n${items.map((i) => `${i.id} | ${i.costCode} | ${short(i.name)} | 잔액 ${sum.items.get(i.id).balance}원`).join('\n')}\n\n[자료]\n${text || '(첨부 파일 참고)'}`,
        file: att,
      });
      const drafts = extractJSON(out);
      if (!Array.isArray(drafts) || !drafts.length) throw new Error('AI가 지출 건을 찾지 못했습니다.');
      srcFile = file || null;
      $('[data-out]', m.el).innerHTML = `<h4>AI가 정리한 결과 — 확인하고 고친 뒤 저장하세요</h4>` + table([{ h: '' }, { h: '일자' }, { h: '적요 · 거래처' }, { h: '금액', num: 1 }, { h: '산출내역' }],
        drafts.map((x, i) => `<tr data-row="${i}"><td><input type="checkbox" data-k="on" checked></td><td><input type="date" data-k="date" value="${esc(/^\d{4}-\d{2}-\d{2}$/.test(x.date || '') ? x.date : today())}"></td>
          <td><input data-k="title" value="${esc(x.title || '')}"><input data-k="vendor" value="${esc(x.vendor || '')}" placeholder="거래처"><small class="mute">${esc(x.reason || '')}</small></td>
          <td class="num"><input class="money" data-k="amount" inputmode="numeric" value="${won(parseWon(x.amount))}"></td><td><select data-k="itemId">${itemOptions(pid, items.some((it) => it.id === x.itemId) ? x.itemId : '')}</select></td></tr>`))
        + `<div class="form-actions"><span class="sp"></span><button type="button" class="btn primary" data-x="saveDrafts">선택한 지출 저장</button></div>`;
      $('[data-x=saveDrafts]', m.el).onclick = async () => {
        const list = [];
        for (const tr of m.el.querySelectorAll('[data-row]')) {
          const g = (k) => tr.querySelector(`[data-k="${k}"]`);
          if (!g('on').checked) continue;
          if (!g('itemId').value) return toast('산출내역이 비어 있는 줄이 있습니다.', 'err');
          list.push({ projectId: pid, itemId: g('itemId').value, date: g('date').value, title: g('title').value.trim(), vendor: g('vendor').value.trim(), amount: parseWon(g('amount').value), stage: '품의', memo: 'AI 입력' });
        }
        if (!list.length) return toast('저장할 줄을 선택하세요.', 'err');
        try {
          if (srcFile && q('attach').checked) { const fid = await store.putFile(srcFile); list.forEach((x) => (x.fileIds = [fid])); }
          await store.saveMany('expenses', list);
          toast(`${list.length}건의 지출을 저장했습니다.`); m.close();
        } catch (e) { fail(e); }
      };
    } catch (e) { fail(e); }
    btn.disabled = false; btn.textContent = 'AI에게 맡기기';
  };
};

/* ───────────── 설정 ───────────── */
views.settings = () => {
  const ai = getAI() || { provider: 'anthropic' };
  const pv = PROVIDERS[ai.provider] || PROVIDERS.anthropic;
  const mrows = store.members.map((m) => `<tr><td>${esc(m.email)}</td><td>${esc(m.name || '')}</td><td>${badge({ admin: '관리자', editor: '편집', viewer: '보기 전용' }[m.role] || m.role, m.role === 'viewer' ? 'mute' : 'info')}</td><td>${store.isAdmin ? `<button class="btn sm danger" data-act="memberDel" data-id="${esc(m.email)}">삭제</button>` : ''}</td></tr>`);
  return head('설정')
    + `<div class="card"><h3>AI 키 <small class="mute">— 이 브라우저에만 저장</small></h3>
      <p class="note">키는 이 기기·이 브라우저의 저장소(localStorage)에만 보관하고, 서버(Firestore)나 다른 사용자에게 전달하지 않습니다. 다른 컴퓨터나 휴대폰에서 쓰려면 그 기기에서 다시 등록해야 합니다. 공용 PC에서는 사용 후 [키 삭제]를 누르세요.</p>
      <div class="form" data-ai>
        <div class="f"><label><span>서비스</span><select name="provider" data-change="aiProvider">${Object.entries(PROVIDERS).map(([k, p]) => opt(k, p.label, ai.provider)).join('')}</select></label></div>
        <div class="f"><label><span>모델 이름</span><input name="model" value="${esc(ai.model ?? pv.model)}" placeholder="${esc(pv.model || '예: gpt-… / 학교 LiteLLM의 모델 별칭')}"></label></div>
        <div class="f full"><label><span>API 키</span><input name="key" type="password" value="${esc(ai.key || '')}" autocomplete="off" placeholder="${ai.key ? '' : '등록된 키 없음'}"></label></div>
        ${ai.provider === 'openai' ? `<div class="f full"><label><span>Base URL</span><input name="baseUrl" value="${esc(ai.baseUrl || pv.baseUrl)}" placeholder="https://api.openai.com/v1"></label><small class="mute">학교 LiteLLM 서버를 쓰려면 그 주소(예: https://…/v1)와 발급한 키를 넣으세요. 서버가 이 사이트 주소에서 오는 요청(CORS)을 허용해야 합니다.</small></div>` : ''}
        <div class="form-actions"><span>${hasAI() ? badge('키 등록됨', 'ok') : badge('키 없음', 'mute')}</span><span class="sp"></span><button class="btn danger" data-act="aiClear">키 삭제</button><button class="btn" data-act="aiTest">연결 테스트</button><button class="btn primary" data-act="aiSave">저장</button></div>
      </div></div>`
    + `<div class="card"><h3>사용자 관리</h3>
      ${store.mode === 'local' ? '<p class="note">체험 모드에서는 로그인 없이 이 브라우저에만 저장됩니다. Firebase를 연결하면 여기서 등록한 학교 이메일 계정만 로그인할 수 있습니다.</p>' : `<p class="note">허용 도메인: <b>${esc(CONFIG.allowedDomains.join(', '))}</b> · 최초 관리자: ${esc(CONFIG.ownerEmails.join(', '))}. 아래에 등록한 학교 계정만 로그인해 자료를 볼 수 있습니다.</p>`}
      ${table([{ h: '이메일' }, { h: '이름' }, { h: '권한' }, { h: '' }], mrows, { empty: '등록된 사용자가 없습니다.' })}
      ${store.isAdmin ? `<div class="form" data-member><div class="f"><label><span>학교 이메일</span><input name="email" type="email" placeholder="teacher@${esc(CONFIG.allowedDomains[0])}"></label></div><div class="f"><label><span>이름</span><input name="name"></label></div>
        <div class="f"><label><span>권한</span><select name="role">${opt('editor', '편집 (등록·수정 가능)')}${opt('viewer', '보기 전용')}${opt('admin', '관리자 (사용자 관리 포함)')}</select></label></div><div class="form-actions"><span class="sp"></span><button class="btn primary" data-act="memberAdd">사용자 추가</button></div></div>` : ''}</div>`
    + `<div class="card"><h3>원가통계비목 추가</h3><p class="note">기본 목록에 없는 비목을 한 줄에 하나씩 적으면 선택 목록과 검증에 포함됩니다.</p>
      <div class="form"><div class="f full"><textarea name="extraCodes" rows="3" ${store.isAdmin ? '' : 'disabled'}>${esc(extra().join('\n'))}</textarea></div>${store.isAdmin ? '<div class="form-actions"><span class="sp"></span><button class="btn primary" data-act="codesSave">저장</button></div>' : ''}</div>
      <details><summary>기본 비목 목록 보기</summary>${CODE_GROUPS.map((g) => `<p><b>${esc(g.group)}</b><br>${g.codes.map(([c, dsc]) => `<span class="chip" title="${esc(dsc)}">${esc(c)}</span>`).join(' ')}</p>`).join('')}</details></div>`
    + `<div class="card"><h3>백업</h3><p class="note">${state.year}학년도 자료(파일 본문 제외)를 JSON으로 내려받거나 되돌립니다.</p>
      <div class="toolbar"><button class="btn" data-act="backup">백업 파일 내려받기</button>${store.isAdmin ? '<label class="btn">백업 파일 불러오기<input type="file" accept=".json" hidden data-change="restore"></label>' : ''}
      ${store.mode === 'local' ? '<button class="btn" data-act="seedDemo">체험용 예시 자료 넣기</button><button class="btn danger" data-act="wipe">체험 자료 모두 지우기</button>' : ''}</div></div>`
    + `<div class="card"><h3>접속 정보</h3><p class="mute">${store.mode === 'local' ? '체험 모드 (Firebase 미연결)' : 'Firebase 연결됨'} · ${esc(store.user?.email || '')} · 권한 ${esc(store.role || '')} · 파일 저장 방식 ${esc(CONFIG.fileBackend)}</p></div>`;
};
const aiForm = () => { const r = $('[data-ai]'); const g = (n) => $(`[name="${n}"]`, r)?.value.trim() || ''; return { provider: g('provider'), model: g('model'), key: g('key'), baseUrl: g('baseUrl') }; };
actions.aiProvider = (_, el) => { const cur = getAI() || {}; setAI({ ...cur, provider: el.value, model: PROVIDERS[el.value].model, baseUrl: PROVIDERS[el.value].baseUrl }); render(); };
actions.aiSave = () => { const v = aiForm(); if (!v.key) return toast('API 키를 입력하세요.', 'err'); setAI(v); toast('이 브라우저에 저장했습니다.'); render(); };
actions.aiClear = () => { setAI(null); toast('이 브라우저의 AI 키를 지웠습니다.'); render(); };
actions.aiTest = async (_, el) => {
  const v = aiForm(); if (!v.key) return toast('API 키를 입력하세요.', 'err');
  setAI(v); el.disabled = true; el.textContent = '확인 중…';
  try { const out = await callAI({ system: '지시한 말만 짧게 답한다.', user: '"연결됨"이라고만 답해.' }); toast('연결 성공: ' + out.trim().slice(0, 40)); } catch (e) { fail(e); }
  render();
};
actions.memberAdd = async () => {
  const r = $('[data-member]'), g = (n) => $(`[name="${n}"]`, r).value.trim();
  const email = g('email').toLowerCase();
  if (!/^[^@\s]+@[^@\s]+$/.test(email)) return toast('이메일을 확인하세요.', 'err');
  if (store.mode !== 'local' && !CONFIG.allowedDomains.some((d) => email.endsWith('@' + d.toLowerCase()))) return toast(`허용 도메인(${CONFIG.allowedDomains.join(', ')})의 이메일만 등록할 수 있습니다.`, 'err');
  await store.saveMember({ email, name: g('name'), role: g('role') }).then(() => toast('추가했습니다.')).catch(fail);
};
actions.memberDel = async ({ id }) => { if (confirm(`${id} 사용자를 삭제할까요?`)) await store.removeMember(id).catch(fail); };
actions.codesSave = async () => { const list = $('[name=extraCodes]').value.split('\n').map((s) => s.trim()).filter(Boolean); await store.saveSettings({ extraCodes: [...new Set(list)] }).then(() => toast('저장했습니다.')).catch(fail); };
actions.backup = () => {
  const { files, ...rest } = D();
  const blob = new Blob([JSON.stringify({ app: 'school-budget', year: state.year, exportedAt: new Date().toISOString(), data: rest }, null, 1)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `예산관리_${state.year}_백업_${today()}.json`; a.click();
};
actions.restore = async (_, el) => {
  const file = el.files[0]; if (!file) return;
  try {
    const j = JSON.parse(await file.text());
    if (j.app !== 'school-budget' || !j.data) throw new Error('이 앱의 백업 파일이 아닙니다.');
    if (!confirm(`${j.year}학년도 백업을 불러옵니다. 같은 자료는 백업 내용으로 덮어씁니다. 진행할까요?`)) return;
    for (const [col, list] of Object.entries(j.data)) if (Array.isArray(list) && list.length && D()[col]) await store.saveMany(col, list);
    toast('백업을 불러왔습니다.');
  } catch (e) { fail(e); }
  el.value = '';
};
actions.wipe = async () => { if (confirm('이 브라우저의 체험 자료를 모두 지울까요?')) { await store.wipe(); toast('지웠습니다.'); } };
