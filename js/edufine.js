// K-에듀파인 "사업관리카드(현액)" 엑셀 읽기와 앱 항목 대조

export const norm = (s) => String(s ?? '').replace(/\s+/g, '');
export const tagOf = (name) => (String(name || '').match(/^\s*\[([^\]]+)\]/) || [])[1] || '';
export const stripTag = (name) => String(name || '').replace(/^\s*\[[^\]]+\]\s*/, '');
/** 관리 묶음: 산출내역 앞의 [태그]가 있으면 태그별, 없으면 세부사업|세부항목별 */
export const groupOf = (r) => { const t = tagOf(r.name); return t ? 'tag:' + norm(t) : 'grp:' + norm(r.sub) + '|' + norm(r.detail); };
export const groupLabel = (r) => { const t = tagOf(r.name); return t ? `[${t}]` : `${r.sub} › ${r.detail}`; };

const num = (v) => { const n = Number(String(v ?? '').replace(/,/g, '')); return Number.isFinite(n) ? n : 0; };
const isTotal = (v) => /^\[.*계\s*\]$/.test(String(v ?? '').trim());

const HEADERS = { sub: '세부사업', detail: '세부항목', code: '원가통계비목', name: '산출내역', budget: '예산액', change: '증감액', current: '예산현액',
  pumui: '지출품의액', wonin: '원인행위액', balance: '예산잔액', gyeol: '지출결의액', paid: '지급액', owner: '세부항목담당자' };

export function parseEdufine(XLSX, buf) {
  const wb = XLSX.read(buf, { type: 'array' });
  for (const sn of wb.SheetNames) {
    const aoa = XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, defval: null, raw: true });
    const hi = aoa.findIndex((r) => r && r.some((c) => norm(c) === '세부사업') && r.some((c) => norm(c).startsWith('원가통계비목')));
    if (hi < 0) continue;
    const head = aoa[hi].map(norm);
    const col = {};
    for (const [k, h] of Object.entries(HEADERS)) col[k] = head.findIndex((c) => c.startsWith(h));
    const missing = ['sub', 'detail', 'code', 'name', 'current'].filter((k) => col[k] < 0);
    if (missing.length) throw new Error('필수 열을 찾지 못했습니다: ' + missing.map((k) => HEADERS[k]).join(', '));
    const rows = [];
    let sub = '', detail = '';
    for (const r of aoa.slice(hi + 1)) {
      if (!r) continue;
      const g = (k) => (col[k] >= 0 ? r[col[k]] : null);
      if ([g('sub'), g('detail'), g('code'), g('name')].some(isTotal)) continue;
      if (g('sub')) sub = String(g('sub')).trim();
      if (g('detail')) detail = String(g('detail')).trim();
      if (!g('code') || !g('name')) continue;
      rows.push({ sub, detail, code: String(g('code')).trim(), name: String(g('name')).trim(), budget: num(g('budget')), change: num(g('change')), current: num(g('current')),
        pumui: num(g('pumui')), wonin: num(g('wonin')), balance: num(g('balance')), gyeol: num(g('gyeol')), paid: num(g('paid')), owner: String(g('owner') ?? '') });
    }
    if (!rows.length) throw new Error('산출내역 행이 없습니다.');
    return { rows, total: rows.reduce((s, r) => s + r.current, 0) };
  }
  throw new Error('"세부사업 · 세부항목 · 원가통계비목 · 산출내역" 머리글이 있는 시트를 찾지 못했습니다. 에듀파인의 사업관리카드(현액) 엑셀 파일인지 확인하세요.');
}

const baseKey = (o) => norm(o.sub) + '|' + norm(o.detail) + '|' + norm(o.name);

/** 앱 항목과 에듀파인 행을 짝짓는다. 반환: byItem(Map itemId→행+codeDiff), used(Set 행 인덱스) */
export function matchItems(items, rows) {
  const full = new Map(), loose = new Map();
  rows.forEach((r, i) => {
    const b = baseKey(r);
    (full.get(b + '|' + norm(r.code)) || full.set(b + '|' + norm(r.code), []).get(b + '|' + norm(r.code))).push(i);
    (loose.get(b) || loose.set(b, []).get(b)).push(i);
  });
  const used = new Set(), byItem = new Map();
  const take = (list) => (list || []).find((i) => !used.has(i));
  const pending = [];
  for (const it of items) {
    const i = take(full.get(baseKey(it) + '|' + norm(it.costCode)));
    if (i == null) { pending.push(it); continue; }
    used.add(i); byItem.set(it.id, { ...rows[i], codeDiff: false });
  }
  for (const it of pending) {
    const i = take(loose.get(baseKey(it)));
    if (i == null) continue;
    used.add(i); byItem.set(it.id, { ...rows[i], codeDiff: true });
  }
  return { byItem, used };
}
