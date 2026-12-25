import index from './shelf-index.js?v=47a8eccb6ecd';

// Separate from learning progress, which can be exported and shared.
const storageKey = 'summer.private-shelf.v1';
async function decrypt(key, bytes, label) {
  const algorithm = {
    name: 'AES-GCM', iv: bytes.subarray(0, 12),
    additionalData: new TextEncoder().encode(label)
  };
  return crypto.subtle.decrypt(algorithm, key, bytes.subarray(12));
}

export async function connectShelf(input) {
  const code = input.trim().toLowerCase();
  if (!crypto.subtle) throw Error('请用正式网址打开书架');
  if (!/^[a-f0-9]{32}$/.test(code)) throw Error('请输入完整的 32 位书架码');
  const bytes = Uint8Array.from(code.match(/../g), hex => parseInt(hex, 16));
  const key = await crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['decrypt']);
  const encrypted = Uint8Array.from(atob(index), char => char.charCodeAt(0));
  const data = await decrypt(key, encrypted, 'shelf-v1').catch(() => {
    throw Error('书架码不匹配，请核对后重试');
  });
  const entries = JSON.parse(new TextDecoder().decode(data));
  for (const book of entries) book.id = 'book:' + book.grade + ':' + book.title;
  try { localStorage.setItem(storageKey, code); }
  catch { throw Error('无法保存书架码，请允许此网站存储数据'); }
  return {entries, key};
}

export async function savedShelf() {
  try {
    const code = localStorage.getItem(storageKey);
    if (code) return await connectShelf(code);
  } catch { /* Allow reconnecting without affecting existing offline books. */ }
}

async function downloadPart(token, key, signal) {
  for (let attempt = 0; ; attempt++) {
    const timeout = new AbortController();
    const cancel = () => timeout.abort();
    if (signal.aborted) throw Error('已停止');
    signal.addEventListener('abort', cancel);
    const timer = setTimeout(cancel, 90000);
    try {
      const response = await fetch('./vault/' + token + '.bin', {
        cache: 'no-store', signal: timeout.signal, credentials: 'omit'
      });
      if (!response.ok) throw Error();
      return await decrypt(key, new Uint8Array(await response.arrayBuffer()), token);
    } catch {
      if (signal.aborted || attempt || !navigator.onLine)
        throw Error('下载中断，请检查网络后重试');
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
    }
  }
}

export async function downloadBook(entry, key, signal, progress) {
  const parts = [];
  let received = 0;
  for (const token of entry.parts) {
    const part = await downloadPart(token, key, signal);
    parts.push(new Blob([part]));
    received += part.byteLength;
    progress(received / entry.size);
  }
  if (received !== entry.size) throw Error('下载不完整，请重试');
  return new File(parts, entry.title + '.zip');
}
