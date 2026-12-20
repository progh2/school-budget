// AI 호출 — 키는 이 브라우저(localStorage)에만 저장하며 서버(Firestore)로 보내지 않습니다.
const KEY = 'budget.ai';

export const PROVIDERS = {
  anthropic: { label: 'Anthropic (Claude)', model: 'claude-sonnet-5-5', baseUrl: '' },
  openai: { label: 'OpenAI 호환 (OpenAI · LiteLLM 등)', model: '', baseUrl: 'https://api.openai.com/v1' },
  gemini: { label: 'Google Gemini', model: 'gemini-2.5-flash', baseUrl: '' },
};

export const getAI = () => { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; } };
export const setAI = (v) => (v ? localStorage.setItem(KEY, JSON.stringify(v)) : localStorage.removeItem(KEY));
export const hasAI = () => !!getAI()?.key;

export const fileToB64 = (file) => new Promise((res, rej) => {
  const fr = new FileReader();
  fr.onload = () => res(String(fr.result).split(',')[1]);
  fr.onerror = () => rej(fr.error);
  fr.readAsDataURL(file);
});

/** @param {{system:string, user:string, file?:{mime:string,b64:string,name:string}}} p */
export async function callAI({ system, user, file }) {
  const c = getAI();
  if (!c?.key) throw new Error('이 브라우저에 AI 키가 등록되어 있지 않습니다. [설정]에서 등록하세요.');
  const model = c.model || PROVIDERS[c.provider]?.model;
  if (!model) throw new Error('[설정]에서 AI 모델 이름을 입력하세요.');
  const isPdf = file?.mime === 'application/pdf';
  let url, headers, body, pick;

  if (c.provider === 'anthropic') {
    url = 'https://api.anthropic.com/v1/messages';
    headers = { 'x-api-key': c.key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' };
    const content = [];
    if (file) content.push({ type: isPdf ? 'document' : 'image', source: { type: 'base64', media_type: file.mime, data: file.b64 } });
    content.push({ type: 'text', text: user });
    body = { model, max_tokens: 8000, system, messages: [{ role: 'user', content }] };
    pick = (j) => (j.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
  } else if (c.provider === 'gemini') {
    url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    headers = { 'x-goog-api-key': c.key };
    const parts = [];
    if (file) parts.push({ inline_data: { mime_type: file.mime, data: file.b64 } });
    parts.push({ text: user });
    body = { systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts }] };
    pick = (j) => (j.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
  } else {
    url = (c.baseUrl || PROVIDERS.openai.baseUrl).replace(/\/+$/, '') + '/chat/completions';
    headers = { Authorization: 'Bearer ' + c.key };
    const content = [{ type: 'text', text: user }];
    if (file) content.push(isPdf
      ? { type: 'file', file: { filename: file.name, file_data: `data:${file.mime};base64,${file.b64}` } }
      : { type: 'image_url', image_url: { url: `data:${file.mime};base64,${file.b64}` } });
    body = { model, messages: [{ role: 'system', content: system }, { role: 'user', content: file ? content : user }] };
    pick = (j) => j.choices?.[0]?.message?.content || '';
  }

  let res;
  try { res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) }); }
  catch (e) { throw new Error('AI 서버에 연결하지 못했습니다. 주소(Base URL)와 네트워크, 서버의 CORS 허용 여부를 확인하세요. (' + e.message + ')'); }
  const text = await res.text();
  if (!res.ok) throw new Error(`AI 호출 실패 (${res.status}): ${text.slice(0, 300)}`);
  let j; try { j = JSON.parse(text); } catch { throw new Error('AI 응답을 해석하지 못했습니다.'); }
  const out = pick(j);
  if (!out) throw new Error('AI가 빈 응답을 돌려주었습니다.');
  return out;
}

/** 응답 텍스트에서 JSON(배열/객체)만 꺼낸다 */
export function extractJSON(text) {
  const t = String(text).replace(/```(?:json)?/gi, '');
  const s = t.search(/[\[{]/);
  if (s < 0) throw new Error('AI 응답에 JSON이 없습니다.');
  const open = t[s], close = open === '[' ? ']' : '}';
  const e = t.lastIndexOf(close);
  if (e <= s) throw new Error('AI 응답의 JSON이 완결되지 않았습니다.');
  return JSON.parse(t.slice(s, e + 1));
}
