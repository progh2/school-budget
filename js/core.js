// 공용 상태·도구·모달·폼
import { createStore } from './store.js?v=2';
import { summarize, fiscalYearOf } from './calc.js?v=2';
import { matchItems, stripTag } from './edufine.js?v=2';
import { CODE_GROUPS, isKnownCode } from './costcodes.js?v=2';

export const store = createStore();
export const state = {
  view: 'dashboard',
  year: fiscalYearOf(new Date()),
  basis: localStorage.getItem('budget.basis') || 'app',
  proj: '',
  f: {}, // 화면별 필터
};
export const views = {};
export const actions = {};
export let sum = null; // summarize() 결과
export let ef = { snap: null, rows: [], byItem: new Map(), used: new Set() };

/* ── 작은 도구 ── */
export const $ = (s, el = document) => el.querySelector(s);
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const won = (n) => Math.round(n || 0).toLocaleString('ko-KR');
export const parseWon = (s) => { const n = Number(String(s ?? '').replace(/[^\d.-]/g, '')); return Number.isFinite(n) ? Math.round(n) : 0; };
export const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
export const pct = (a, b) => (b > 0 ? Math.round((a / b) * 1000) / 10 : 0);
export const fsize = (n) => (n > 1048576 ? (n / 1048576).toFixed(1) + 'MB' : Math.max(1, Math.round(n / 1024)) + 'KB');
export const D = () => store.data;
export const byId = (col, id) => D()[col].find((x) => x.id === id);
export const projName = (id) => byId('projects', id)?.name || '(사업 없음)';
export const itemLabel = (it) => (it ? `${it.costCode} · ${stripTag(it.name)}` : '(삭제된 항목)');
export const short = (name) => stripTag(name);
export const badge = (text, kind = 'mute') => `<span class="badge ${kind}">${esc(text)}</span>`;
export const can = () => store.canWrite;

export function toast(msg, kind = 'ok') {
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.textContent = msg;
  $('#toasts').append(el);
  setTimeout(() => el.remove(), kind === 'err' ? 7000 : 3200);
}
export const fail = (e) => { console.error(e); toast(e?.code === 'permission-denied' ? '권한이 없습니다. (읽기 전용이거나 등록되지 않은 계정)' : e?.message || String(e), 'err'); };

export function latestSnapshot() {
  return [...D().snapshots].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))[0] || null;
}
let efCache = { id: null, rows: [] };
function refreshEf() {
  const snap = latestSnapshot();
  if (!snap) { ef = { snap: null, rows: [], byItem: new Map(), used: new Set() }; return; }
  if (efCache.id !== snap.id) { try { efCache = { id: snap.id, rows: JSON.parse(snap.rowsJson || '[]') }; } catch { efCache = { id: snap.id, rows: [] }; } }
  ef = { snap, rows: efCache.rows, ...matchItems(D().items, efCache.rows) };
}

export function render() {
  if (!store.user) return;
  refreshEf();
  sum = summarize(D(), { basis: state.basis, efByItem: ef.byItem });
  if (state.proj && !byId('projects', state.proj)) state.proj = '';
  document.querySelectorAll('#nav [data-view]').forEach((b) => b.classList.toggle('on', b.dataset.view === state.view));
  $('#main').innerHTML = (views[state.view] || views.dashboard)();
}
export function go(view) { state.view = view; render(); window.scrollTo(0, 0); }

/* ── 표·선택 상자 ── */
export function table(cols, rows, { empty = '자료가 없습니다.', foot = '', cls = '' } = {}) {
  if (!rows.length) return `<div class="empty">${empty}</div>`;
  return `<div class="tw"><table class="t ${cls}"><thead><tr>${cols.map((c) => `<th class="${c.num ? 'num' : ''}">${esc(c.h)}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody>${foot ? `<tfoot>${foot}</tfoot>` : ''}</table></div>`;
}
export const opt = (v, l, sel) => `<option value="${esc(v)}"${String(v) === String(sel ?? '') ? ' selected' : ''}>${esc(l)}</option>`;
export const projOptions = (sel, allLabel) => (allLabel != null ? opt('', allLabel, sel) : '') + D().projects.map((p) => opt(p.id, p.name, sel)).join('');
export function codeOptions(sel) {
  const extra = store.settings.extraCodes || [];
  let h = opt('', '선택…', sel);
  for (const g of CODE_GROUPS) h += `<optgroup label="${esc(g.group)}">${g.codes.map(([c]) => opt(c, c, sel)).join('')}</optgroup>`;
  if (extra.length) h += `<optgroup label="학교 추가 비목">${extra.map((c) => opt(c, c, sel)).join('')}</optgroup>`;
  if (sel && !isKnownCode(sel, extra)) h += `<optgroup label="목록에 없음">${opt(sel, sel, sel)}</optgroup>`;
  else if (sel && !h.includes(` value="${esc(sel)}" selected`)) h += opt(sel, sel, sel);
  return h;
}
export const itemOptions = (projectId, sel) => opt('', '산출내역 선택…', sel) + D().items.filter((i) => i.projectId === projectId)
  .map((i) => opt(i.id, `${itemLabel(i)}  (잔액 ${won(sum.items.get(i.id)?.balance)}원)`, sel)).join('');

/* ── 모달 ── */
export function openModal({ title, body, wide = false }) {
  const bg = document.createElement('div');
  bg.className = 'modal-bg';
  bg.innerHTML = `<div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true"><header><h3>${esc(title)}</h3><button class="x" type="button" aria-label="닫기">×</button></header><div class="modal-body">${body}</div></div>`;
  document.body.append(bg);
  const close = () => { bg.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape' && document.querySelector('.modal-bg:last-of-type') === bg) close(); };
  document.addEventListener('keydown', onKey);
  $('.x', bg).onclick = close;
  return { el: bg, body: $('.modal-body', bg), close };
}

/* ── 공문·파일 선택 조각 (폼과 사용자 정의 편집기에서 공용) ── */
export function docsPick(name, selected = []) {
  const docs = [...D().docs].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  if (!docs.length) return `<div class="pick mute">등록된 공문이 없습니다. [공문·증빙]에서 먼저 등록하세요.</div>`;
  return `<div class="pick">${docs.map((d) => `<label><input type="checkbox" name="${name}" value="${esc(d.id)}"${selected.includes(d.id) ? ' checked' : ''}> <b>${esc(d.docNo || '')}</b> ${esc(d.title)} <small>${esc(d.date || '')}</small></label>`).join('')}</div>`;
}
export function filesPick(name, selected = []) {
  const cur = selected.map((id) => byId('files', id)).filter(Boolean);
  return `<div class="pick">${cur.map((f) => `<label><input type="checkbox" name="${name}" value="${esc(f.id)}" checked> ${esc(f.name)} <small>${fsize(f.size)}</small></label>`).join('')}
    <input type="file" name="${name}__new" multiple accept=".pdf,.xlsx,.xls,.csv,.hwp,.hwpx,.png,.jpg,.jpeg,.zip,.docx,.pptx">
    <small class="mute">PDF·엑셀·한글·이미지 등. 체크를 풀면 연결만 해제됩니다.</small></div>`;
}
export async function readFilesPick(root, name) {
  const ids = [...root.querySelectorAll(`input[type=checkbox][name="${name}"]:checked`)].map((c) => c.value);
  const input = root.querySelector(`input[name="${name}__new"]`);
  for (const file of input?.files || []) ids.push(await store.putFile(file));
  return ids;
}
export const readDocsPick = (root, name) => [...root.querySelectorAll(`input[type=checkbox][name="${name}"]:checked`)].map((c) => c.value);

export async function openFile(id) {
  const meta = byId('files', id);
  if (!meta) return toast('파일 정보를 찾을 수 없습니다.', 'err');
  const w = window.open('', '_blank');
  try {
    const url = await store.fileUrl(meta);
    const inline = /pdf|image/.test(meta.mime || '');
    if (inline && w) { w.location = url; return; }
    w?.close();
    const a = document.createElement('a');
    a.href = url; a.download = meta.name; a.target = '_blank';
    document.body.append(a); a.click(); a.remove();
  } catch (e) { w?.close(); fail(e); }
}
actions.openFile = ({ id }) => openFile(id);

export function attachIcons(o) {
  const docs = (o.docIds || []).map((id) => byId('docs', id)).filter(Boolean);
  const files = (o.fileIds || []).map((id) => byId('files', id)).filter(Boolean);
  return docs.map((d) => `<span class="chip" title="${esc(d.title)}">공문 ${esc(d.docNo || d.title.slice(0, 8))}</span>`).join('')
    + files.map((f) => `<button class="chip link" data-act="openFile" data-id="${esc(f.id)}" title="${esc(f.name)}">📎 ${esc(f.name.length > 14 ? f.name.slice(0, 12) + '…' : f.name)}</button>`).join('');
}

/* ── 범용 폼 ── */
function fieldHtml(f, v) {
  const req = f.required ? ' required' : '', dis = f.disabled ? ' disabled' : '';
  const hint = f.hint ? `<small class="mute">${f.hint}</small>` : '';
  let inner;
  switch (f.type) {
    case 'money': inner = `<input name="${f.key}" inputmode="numeric" data-money${f.neg ? ' data-neg' : ''} value="${v != null && v !== '' ? won(v) : ''}"${req}${dis} autocomplete="off">`; break;
    case 'select': inner = `<select name="${f.key}"${req}${dis}>${typeof f.options === 'string' ? f.options : f.options.map((o) => (typeof o === 'string' ? opt(o, o, v) : opt(o.v, o.l, v))).join('')}</select>`; break;
    case 'textarea': inner = `<textarea name="${f.key}" rows="${f.rows || 3}"${req}${dis} placeholder="${esc(f.placeholder || '')}">${esc(v ?? '')}</textarea>`; break;
    case 'checkbox': return `<label class="f check ${f.cls || ''}"><input type="checkbox" name="${f.key}"${v ? ' checked' : ''}${dis}> <span>${esc(f.label)}</span>${hint}</label>`;
    case 'docs': return `<div class="f full"><div class="lbl">${esc(f.label)}</div>${docsPick(f.key, v || [])}${hint}</div>`;
    case 'files': return `<div class="f full"><div class="lbl">${esc(f.label)}</div>${filesPick(f.key, v || [])}${hint}</div>`;
    case 'html': return `<div class="f full">${f.html}</div>`;
    default: {
      const list = f.list ? ` list="dl-${f.key}"` : '';
      inner = `<input name="${f.key}" type="${f.type || 'text'}" value="${esc(v ?? '')}"${req}${dis}${list} placeholder="${esc(f.placeholder || '')}" autocomplete="off">`
        + (f.list ? `<datalist id="dl-${f.key}">${[...new Set(f.list)].filter(Boolean).map((x) => `<option value="${esc(x)}">`).join('')}</datalist>` : '');
    }
  }
  return `<div class="f ${f.cls || ''}"><label><span>${esc(f.label)}${f.required ? ' <i>*</i>' : ''}</span>${inner}</label>${hint}${f.after || ''}</div>`;
}

export function openForm({ title, fields, values = {}, onSave, onDelete, onInput, saveLabel = '저장', wide = false }) {
  const ro = !can();
  const m = openModal({ title, wide, body: `<form class="form">${fields.map((f) => fieldHtml(f, values[f.key])).join('')}
    <div class="form-actions">${onDelete && !ro ? '<button type="button" class="btn danger" data-x="del">삭제</button>' : ''}<span class="sp"></span>
    <button type="button" class="btn" data-x="cancel">${ro ? '닫기' : '취소'}</button>${ro ? '' : `<button class="btn primary">${esc(saveLabel)}</button>`}</div></form>` });
  const form = $('form', m.el);
  form.addEventListener('input', (e) => {
    const t = e.target;
    if (t.dataset.money !== undefined) {
      const neg = t.dataset.neg !== undefined && t.value.trim().startsWith('-');
      const digits = t.value.replace(/\D/g, '');
      t.value = (neg ? '-' : '') + (digits ? Number(digits).toLocaleString('ko-KR') : '');
    }
    onInput?.(form, t);
  });
  form.addEventListener('change', (e) => { fields.find((f) => f.key === e.target.name)?.onChange?.(form, e.target.value); onInput?.(form, e.target); });
  $('[data-x=cancel]', form).onclick = m.close;
  const del = $('[data-x=del]', form);
  if (del) del.onclick = async () => { try { if ((await onDelete()) !== false) m.close(); } catch (e) { fail(e); } };
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('.btn.primary', form);
    btn.disabled = true; btn.textContent = '저장 중…';
    try {
      const v = {};
      for (const f of fields) {
        const el = form.elements[f.key];
        if (f.type === 'html') continue;
        if (f.type === 'money') v[f.key] = parseWon(el.value);
        else if (f.type === 'checkbox') v[f.key] = el.checked;
        else if (f.type === 'docs') v[f.key] = readDocsPick(form, f.key);
        else if (f.type === 'files') v[f.key] = await readFilesPick(form, f.key);
        else if (f.type === 'number') v[f.key] = Number(el.value) || 0;
        else v[f.key] = el.value.trim();
      }
      if ((await onSave(v)) !== false) m.close();
    } catch (err) { fail(err); }
    finally { btn.disabled = false; btn.textContent = saveLabel; }
  });
  onInput?.(form, null);
  setTimeout(() => form.querySelector('input:not([type=checkbox]):not([disabled]),select,textarea')?.focus(), 30);
  return { form, close: m.close };
}

export function exportXlsx(filename, sheetName, aoa) {
  const X = window.XLSX;
  const wb = X.utils.book_new();
  const ws = X.utils.aoa_to_sheet(aoa);
  ws['!cols'] = aoa[0].map((_, i) => ({ wch: Math.min(48, Math.max(8, ...aoa.map((r) => String(r[i] ?? '').length * 1.6))) }));
  X.utils.book_append_sheet(wb, ws, sheetName);
  X.writeFile(wb, filename);
}
