// 순수 계산 로직 (화면·저장소와 무관)

export const fiscalYearOf = (d) => (d.getMonth() + 1 >= 3 ? d.getFullYear() : d.getFullYear() - 1);
export const fiscalMonths = (y) => [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 1, 2].map((m) => `${m >= 3 ? y : y + 1}-${String(m).padStart(2, '0')}`);

/**
 * 항목·사업별 집계
 *  plan     초기 계획(본예산)
 *  adj      확정된 예산 변경(추경·경정 등) 합
 *  draft    작성 중인 예산 변경 합 (현액에 미반영)
 *  current  예산현액 = plan + adj
 *  spent    집행액 — basis 'app': 앱에 기록한 지출 / 'ef': 에듀파인 지출품의액(매칭된 항목만)
 *  balance  잔액 = current - spent
 *  free     여유액 = 집행 완료로 표시한 항목의 남은 잔액 + 사업 총액 중 아직 항목에 배정하지 않은 금액
 */
export function summarize(d, { basis = 'app', efByItem = new Map() } = {}) {
  const items = new Map();
  for (const it of d.items) items.set(it.id, { plan: it.plan || 0, adj: 0, draft: 0, appSpent: 0, paid: 0, n: 0 });
  for (const a of d.adjustments) {
    for (const l of a.lines || []) {
      const r = items.get(l.itemId);
      if (!r) continue;
      if (a.status === '확정') r.adj += l.delta || 0; else r.draft += l.delta || 0;
    }
  }
  for (const e of d.expenses) {
    const r = items.get(e.itemId);
    if (!r) continue;
    r.appSpent += e.amount || 0; r.n++;
    if (e.stage === '지급완료') r.paid += e.amount || 0;
  }
  for (const [id, r] of items) {
    r.ef = efByItem.get(id) || null;
    r.spent = basis === 'ef' && r.ef ? r.ef.pumui : r.appSpent;
    r.current = r.plan + r.adj;
    r.balance = r.current - r.spent;
  }

  const blank = () => ({ plan: 0, adj: 0, draft: 0, current: 0, spent: 0, balance: 0, deposits: 0, doneFree: 0, unassigned: 0, free: 0, cash: 0, count: 0 });
  const projects = new Map();
  for (const p of d.projects) projects.set(p.id, blank());
  for (const it of d.items) {
    const p = projects.get(it.projectId), r = items.get(it.id);
    if (!p) continue;
    p.plan += r.plan; p.adj += r.adj; p.draft += r.draft; p.current += r.current; p.spent += r.spent; p.count++;
    if (it.done && r.balance > 0) p.doneFree += r.balance;
  }
  for (const dep of d.deposits) { const p = projects.get(dep.projectId); if (p) p.deposits += dep.amount || 0; }
  const total = blank();
  for (const pr of d.projects) {
    const p = projects.get(pr.id);
    p.balance = p.current - p.spent;
    p.unassigned = pr.total > 0 ? pr.total - p.current : 0;
    p.free = p.doneFree + Math.max(p.unassigned, 0);
    p.cash = p.deposits - p.spent;
    for (const k of Object.keys(total)) total[k] += p[k];
  }
  return { items, projects, total };
}

/** 가상 계획(희망 목록)이 현재 여유액으로 실행 가능한지 — 사업별로 우선순위 순서대로 채워 본다 */
export function wishFit(d, sum) {
  const out = new Map();
  const remain = new Map([...sum.projects].map(([id, p]) => [id, p.free]));
  let anyRemain = sum.total.free;
  const list = d.wishes.filter((w) => w.status === '대기').sort((a, b) => (a.priority || 9) - (b.priority || 9) || (a.amount || 0) - (b.amount || 0));
  for (const w of list) {
    const avail = w.projectId ? remain.get(w.projectId) ?? 0 : anyRemain;
    const fits = (w.amount || 0) <= avail && (w.amount || 0) > 0;
    out.set(w.id, { fits, avail, short: Math.max((w.amount || 0) - avail, 0) });
    if (fits) {
      if (w.projectId) remain.set(w.projectId, avail - w.amount);
      anyRemain -= w.amount;
    }
  }
  return out;
}

/** 회계연도 월별 입금·지출·집행 예정 */
export function monthly(d, sum, year, projectId = '') {
  const months = fiscalMonths(year);
  const rows = new Map(months.map((m) => [m, { month: m, dep: 0, exp: 0, plan: 0 }]));
  const inP = (pid) => !projectId || pid === projectId;
  for (const x of d.deposits) if (inP(x.projectId)) { const r = rows.get((x.date || '').slice(0, 7)); if (r) r.dep += x.amount || 0; }
  for (const x of d.expenses) if (inP(x.projectId)) { const r = rows.get((x.date || '').slice(0, 7)); if (r) r.exp += x.amount || 0; }
  for (const it of d.items) {
    if (!inP(it.projectId) || !it.due) continue;
    const r = rows.get(it.due);
    if (r) r.plan += sum.items.get(it.id)?.current || 0;
  }
  return [...rows.values()];
}

/** 예산 변경 1건의 증액·감액·순증감 */
export function adjTotals(a) {
  let up = 0, down = 0;
  for (const l of a.lines || []) { if (l.delta > 0) up += l.delta; else down += l.delta; }
  return { up, down, net: up + down };
}
