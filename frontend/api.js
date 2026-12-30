// Base URL and legacy full Chat Completions URL share one routing rule.
export function apiURLs(value) {
  const u = new URL(value.trim());
  if (u.protocol !== 'https:' || u.username || u.password || u.search || u.hash)
    throw Error('请使用不含用户名、密码、查询参数或片段的 HTTPS 地址');
  let path = u.pathname.replace(/\/+$/, '').replace(/\/chat\/completions$/, '');
  if (!path) path = '/v1';
  return { chat: u.origin + path + '/chat/completions', models: u.origin + path + '/models' };
}
// Use provider extensions only on the documented official endpoint/models.
export function jsonResponseOptions(settings) {
  const url = new URL(apiURLs(settings.endpoint).chat);
  return url.hostname === 'api.deepseek.com' && ['deepseek-flash', 'deepseek-v4-pro'].includes(settings.model)
    ? { response_format: { type: 'json_object' } } : {};
}
export function transcriptionOptions(settings) {
  // Transcription does not need DeepSeek's default high-effort solving pass;
  // it can exhaust the output budget before the copied answer reaches JSON.
  const options = jsonResponseOptions(settings);
  return options.response_format ? { ...options, reasoning_effort: 'low' } : {};
}
export function validateJSONRequest(body) {
  if (body?.response_format?.type !== 'json_object') return;
  // DeepSeek JSON mode requires a literal JSON instruction in the messages:
  // https://api-docs.deepseek.com/guides/json_mode/
  const text = (body.messages || []).map(message => typeof message.content === 'string' ? message.content : Array.isArray(message.content) ? message.content.filter(part => part.type === 'text').map(part => part.text).join(' ') : '').join(' ');
  if (!/json/i.test(text)) throw Error('请求格式有误：缺少 JSON 输出指令，请更新应用后重试');
}
let sequence = 0;
const session = Array.from(crypto.getRandomValues(new Uint32Array(2))).join('-');
const pending = new Map();
window.nativeAPI = raw => {
  let result;
  try { result = JSON.parse(raw); } catch { return; }
  const entry = pending.get(result.id);
  if (!entry) return;
  if (result.event) { entry.progress(result); return; }
  pending.delete(result.id); entry.cleanup();
  result.error ? entry.reject(Error(result.error)) : entry.resolve(result.data);
};
export function apiRequest(endpoint, body, { signal, onProgress = () => {}, images = [] } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException('已取消', 'AbortError'));
    try { validateJSONRequest(body); } catch (e) { reject(e); return; }
    if (!window.Native?.apiRequest) return reject(Error('请在新版 Android 安装包中使用此功能'));
    const id = 'api-' + session + '-' + ++sequence;
    const stop = error => {
      if (!pending.delete(id)) return;
      cleanup();
      try { window.Native?.cancelAPI?.(id); } catch { /* Local cancellation still completes if the bridge has gone away. */ }
      reject(error);
    };
    const abort = () => stop(new DOMException('已取消', 'AbortError'));
    let timer;
    const resetTimeout = () => { clearTimeout(timer); timer = setTimeout(() => stop(Error('超过 150 秒未收到新内容，请检查网络后重试')), 150000); };
    const deadline = setTimeout(() => stop(Error('本次请求已超过 10 分钟，已停止接收，请重试')), 600000);
    const cleanup = () => { clearTimeout(timer); clearTimeout(deadline); signal?.removeEventListener('abort', abort); };
    const progress = event => {
      resetTimeout();
      try { onProgress(event); } catch (e) { stop(e); }
    };
    pending.set(id, { resolve, reject, cleanup, progress });
    resetTimeout();
    signal?.addEventListener('abort', abort, { once: true });
    try { window.Native.apiRequest(JSON.stringify({ id, endpoint, images, ...(body ? { body } : {}) })); }
    catch (e) { cleanup(); pending.delete(id); reject(e); }
  });
}
export async function fetchModels(endpoint) {
  const result = await apiRequest(apiURLs(endpoint).models);
  if (!Array.isArray(result.data)) throw Error('服务未返回有效的模型列表，可手动填写模型 ID');
  return [...new Set(result.data.map(x => x.id).filter(x => typeof x === 'string' && x.trim()))].sort();
}
export async function probeModel(endpoint, model, onText) {
  const url = apiURLs(endpoint).chat;
  const body = messages => ({ model, messages, stream: false });
  const text = await apiRequest(url, body([{ role: 'user', content: '请只回复：连接成功' }]));
  if (!text.choices?.[0]?.message?.content?.trim()) throw Error('接口未返回有效的文本回复');
  onText();
  // The random code exists only in pixels, so accepting image syntax alone is not a pass.
  const bytes = crypto.getRandomValues(new Uint32Array(1));
  const code = String(100000 + bytes[0] % 900000);
  const canvas = document.createElement('canvas'); canvas.width = 480; canvas.height = 160;
  const ctx = canvas.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 480, 160);
  ctx.fillStyle = '#000'; ctx.font = 'bold 72px monospace'; ctx.fillText(code, 90, 105);
  try {
    const result = await apiRequest(url, body([{ role: 'user', content: [
      { type: 'text', text: '读出图片中的六位数字，只回复数字。' },
      { type: 'image_url', image_url: { url: canvas.toDataURL('image/png') } },
    ] }]));
    const reply = result.choices?.[0]?.message?.content || '';
    return reply.trim() === code
      ? { vision: true, visionStatus: 'supported', probeMessage: '连接成功，识图测试通过' }
      : { vision: false, visionStatus: 'unconfirmed', probeMessage: '文本连接成功；未正确识别测试图片，识图能力未确认，可重试' };
  } catch (e) {
    return { vision: false, visionStatus: 'unconfirmed', probeMessage: '文本连接成功；识图探测未完成：' + e.message };
  }
}
