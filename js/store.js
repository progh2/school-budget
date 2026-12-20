// 데이터 계층: Firebase(Firestore) 또는 체험 모드(localStorage/IndexedDB)
import { CONFIG } from './config.js?v=2';

export const COLS = ['projects', 'items', 'adjustments', 'deposits', 'expenses', 'wishes', 'docs', 'files', 'snapshots'];
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const clean = (o) => JSON.parse(JSON.stringify(o)); // undefined 제거

class Base {
  constructor() {
    this.data = Object.fromEntries(COLS.map((c) => [c, []]));
    this.members = [];
    this.settings = {};
    this.user = null;
    this.role = null;
    this.year = null;
    this.listeners = new Set();
    this.onError = () => {};
  }
  onChange(fn) { this.listeners.add(fn); }
  emit() { this.listeners.forEach((f) => f()); }
  get canWrite() { return this.role === 'admin' || this.role === 'editor'; }
  get isAdmin() { return this.role === 'admin'; }
  stamp(obj) {
    const o = clean(obj);
    const now = new Date().toISOString();
    if (!o.id) { o.id = uid(); o.createdAt = now; o.createdBy = this.user?.email || ''; }
    if (o.year == null) o.year = this.year;
    o.updatedAt = now;
    o.updatedBy = this.user?.email || '';
    return o;
  }
  checkSize(file) {
    if (file.size > CONFIG.maxFileMB * 1024 * 1024) throw new Error(`파일이 너무 큽니다 (${file.name}). ${CONFIG.maxFileMB}MB 이하만 올릴 수 있습니다.`);
  }
}

/* ───────────── 체험 모드 ───────────── */
function idbOp(mode, fn) {
  return new Promise((res, rej) => {
    const rq = indexedDB.open('budget-files', 1);
    rq.onupgradeneeded = () => rq.result.createObjectStore('blobs');
    rq.onerror = () => rej(rq.error);
    rq.onsuccess = () => {
      const tx = rq.result.transaction('blobs', mode);
      const r = fn(tx.objectStore('blobs'));
      tx.oncomplete = () => res(r?.result);
      tx.onerror = () => rej(tx.error);
    };
  });
}

class LocalBackend extends Base {
  mode = 'local';
  async init() {
    try { this.all = JSON.parse(localStorage.getItem('budget.local') || '{}'); } catch { this.all = {}; }
    this.settings = this.all._settings || {};
    this.members = this.all._members || [];
    this.user = { email: 'demo@local', name: '체험 사용자' };
    this.role = 'admin';
  }
  onAuth(cb) { cb(this.user); }
  async signIn() {}
  async signOut() {}
  persist() { localStorage.setItem('budget.local', JSON.stringify(this.all)); }
  setYear(y) {
    this.year = y;
    for (const c of COLS) this.data[c] = (this.all[c] || []).filter((d) => d.year === y);
    this.emit();
  }
  put(col, obj) {
    const o = this.stamp(obj);
    const arr = (this.all[col] ||= []);
    const i = arr.findIndex((d) => d.id === o.id);
    if (i >= 0) arr[i] = o; else arr.push(o);
    return o.id;
  }
  async save(col, obj) { const id = this.put(col, obj); this.persist(); this.setYear(this.year); return id; }
  async saveMany(col, list) { const ids = list.map((o) => this.put(col, o)); this.persist(); this.setYear(this.year); return ids; }
  async remove(col, id) {
    this.all[col] = (this.all[col] || []).filter((d) => d.id !== id);
    this.persist(); this.setYear(this.year);
  }
  async saveSettings(s) { this.settings = { ...this.settings, ...s }; this.all._settings = this.settings; this.persist(); this.emit(); }
  async saveMember(m) {
    this.members = [...this.members.filter((x) => x.email !== m.email), m];
    this.all._members = this.members; this.persist(); this.emit();
  }
  async removeMember(email) { this.members = this.members.filter((x) => x.email !== email); this.all._members = this.members; this.persist(); this.emit(); }
  async putFile(file) {
    this.checkSize(file);
    const id = uid();
    await idbOp('readwrite', (s) => s.put(file, id));
    return this.save('files', { id, createdAt: new Date().toISOString(), createdBy: this.user.email, name: file.name, size: file.size, mime: file.type || '', backend: 'local' });
  }
  async fileUrl(meta) {
    const blob = await idbOp('readonly', (s) => s.get(meta.id));
    if (!blob) throw new Error('파일을 찾을 수 없습니다.');
    return URL.createObjectURL(blob);
  }
  async removeFile(meta) { await idbOp('readwrite', (s) => s.delete(meta.id)); await this.remove('files', meta.id); }
  async wipe() { localStorage.removeItem('budget.local'); this.all = {}; this.settings = {}; this.members = []; this.setYear(this.year); }
}

/* ───────────── Firebase ───────────── */
const FB_VER = '10.14.1';
const fbUrl = (m) => `https://www.gstatic.com/firebasejs/${FB_VER}/firebase-${m}.js`;

class FireBackend extends Base {
  mode = 'firebase';
  unsubs = [];
  async init() {
    const [app, auth, fs] = await Promise.all([import(fbUrl('app')), import(fbUrl('auth')), import(fbUrl('firestore'))]);
    this.A = auth; this.F = fs;
    this.app = app.initializeApp(CONFIG.firebase);
    this.auth = auth.getAuth(this.app);
    this.db = fs.getFirestore(this.app);
  }
  onAuth(cb) {
    const { F } = this;
    this.A.onAuthStateChanged(this.auth, async (u) => {
      if (!u) {
        this.user = null; this.role = null; this.stop();
        const denied = this.denied; this.denied = null;
        cb(null, denied);
        return;
      }
      const email = (u.email || '').toLowerCase();
      let role = null, reason = null;
      const domainOk = CONFIG.allowedDomains.some((d) => email.endsWith('@' + d.toLowerCase()));
      if (!u.emailVerified || !domainOk) reason = 'domain';
      else if (CONFIG.ownerEmails.map((e) => e.toLowerCase()).includes(email)) role = 'admin';
      else {
        try {
          const snap = await F.getDoc(F.doc(this.db, 'members', email));
          role = snap.exists() ? snap.data().role : null;
        } catch { role = null; }
        if (!role) reason = 'member';
      }
      if (reason) {
        this.denied = { reason, email };
        await this.A.signOut(this.auth);
        return;
      }
      this.user = { email, name: u.displayName || email };
      this.role = role;
      this.unsubs.push(
        F.onSnapshot(F.collection(this.db, 'members'), (s) => { this.members = s.docs.map((d) => ({ email: d.id, ...d.data() })); this.soon(); }, (e) => this.onError(e)),
        F.onSnapshot(F.doc(this.db, 'meta', 'settings'), (s) => { this.settings = s.data() || {}; this.soon(); }, (e) => this.onError(e)),
      );
      cb(this.user);
    });
  }
  async signIn() {
    const { A } = this;
    let p;
    if (CONFIG.authProvider === 'microsoft') {
      p = new A.OAuthProvider('microsoft.com');
      p.setCustomParameters({ prompt: 'select_account' });
    } else {
      p = new A.GoogleAuthProvider();
      p.setCustomParameters({ prompt: 'select_account', ...(CONFIG.allowedDomains.length === 1 ? { hd: CONFIG.allowedDomains[0] } : {}) });
    }
    try { await A.signInWithPopup(this.auth, p); }
    catch (e) {
      if (e.code === 'auth/popup-blocked') await A.signInWithRedirect(this.auth, p);
      else if (e.code !== 'auth/popup-closed-by-user' && e.code !== 'auth/cancelled-popup-request') throw e;
    }
  }
  async signOut() { await this.A.signOut(this.auth); }
  stop() { this.unsubs.forEach((u) => u()); this.unsubs = []; this.yearUnsubs?.forEach((u) => u()); this.yearUnsubs = []; }
  soon() { clearTimeout(this._t); this._t = setTimeout(() => this.emit(), 30); }
  setYear(y) {
    const { F } = this;
    this.year = y;
    this.yearUnsubs?.forEach((u) => u());
    for (const c of COLS) this.data[c] = [];
    this.yearUnsubs = COLS.map((c) => F.onSnapshot(
      F.query(F.collection(this.db, c), F.where('year', '==', y)),
      (s) => { this.data[c] = s.docs.map((d) => ({ ...d.data(), id: d.id })); this.soon(); },
      (e) => this.onError(e),
    ));
    this.emit();
  }
  async save(col, obj) {
    const o = this.stamp(obj);
    const { id, ...rest } = o;
    await this.F.setDoc(this.F.doc(this.db, col, id), rest);
    return id;
  }
  async saveMany(col, list) {
    const { F } = this;
    const ids = [];
    for (let i = 0; i < list.length; i += 400) {
      const b = F.writeBatch(this.db);
      for (const obj of list.slice(i, i + 400)) {
        const { id, ...rest } = this.stamp(obj);
        b.set(F.doc(this.db, col, id), rest);
        ids.push(id);
      }
      await b.commit();
    }
    return ids;
  }
  async remove(col, id) { await this.F.deleteDoc(this.F.doc(this.db, col, id)); }
  async saveSettings(s) { await this.F.setDoc(this.F.doc(this.db, 'meta', 'settings'), clean(s), { merge: true }); }
  async saveMember(m) {
    const email = m.email.trim().toLowerCase();
    await this.F.setDoc(this.F.doc(this.db, 'members', email), { role: m.role, name: m.name || '', addedBy: this.user.email, addedAt: new Date().toISOString() });
  }
  async removeMember(email) { await this.F.deleteDoc(this.F.doc(this.db, 'members', email)); }

  async storage() {
    if (!this.S) { this.S = await import(fbUrl('storage')); this.bucket = this.S.getStorage(this.app); }
    return this.S;
  }
  async putFile(file) {
    this.checkSize(file);
    const { F } = this;
    const id = uid();
    const meta = { id, createdAt: new Date().toISOString(), createdBy: this.user.email, name: file.name, size: file.size, mime: file.type || '' };
    if (CONFIG.fileBackend === 'storage') {
      const S = await this.storage();
      const path = `files/${id}/${file.name}`;
      await S.uploadBytes(S.ref(this.bucket, path), file, { contentType: file.type || undefined });
      return this.save('files', { ...meta, backend: 'storage', path });
    }
    const buf = new Uint8Array(await file.arrayBuffer());
    const size = 700 * 1024;
    const n = Math.max(1, Math.ceil(buf.length / size));
    for (let i = 0; i < n; i++) {
      await F.setDoc(F.doc(this.db, 'files', id, 'chunks', String(i)), { i, data: F.Bytes.fromUint8Array(buf.slice(i * size, (i + 1) * size)) });
    }
    return this.save('files', { ...meta, backend: 'firestore', chunks: n });
  }
  async fileUrl(meta) {
    const { F } = this;
    if (meta.backend === 'storage') {
      const S = await this.storage();
      return S.getDownloadURL(S.ref(this.bucket, meta.path));
    }
    const snap = await F.getDocs(F.collection(this.db, 'files', meta.id, 'chunks'));
    const parts = snap.docs.map((d) => d.data()).sort((a, b) => a.i - b.i).map((d) => d.data.toUint8Array());
    if (!parts.length) throw new Error('파일 내용을 찾을 수 없습니다.');
    return URL.createObjectURL(new Blob(parts, { type: meta.mime || 'application/octet-stream' }));
  }
  async removeFile(meta) {
    const { F } = this;
    if (meta.backend === 'storage') {
      const S = await this.storage();
      await S.deleteObject(S.ref(this.bucket, meta.path)).catch(() => {});
    } else {
      const snap = await F.getDocs(F.collection(this.db, 'files', meta.id, 'chunks'));
      for (const d of snap.docs) await F.deleteDoc(d.ref);
    }
    await this.remove('files', meta.id);
  }
}

export function createStore() {
  return CONFIG.firebase ? new FireBackend() : new LocalBackend();
}
