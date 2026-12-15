import {root, home, onLeave, get, set, toast, esc} from './common.js?v=feb4d98a3374';
import {Unzip, UnzipInflate} from './fflate.js?v=feb4d98a3374';

const maxBook = 450 * 1024 * 1024;
const txtName = 'animal_escape.txt';
const entryName = /^(?:chapters\.txt|(?:scan|text)-\d{2}\.html|cues-\d{2}\.json|audio-\d{2}\.m4a|pages\/\d{3}\.jpg)$/;
const two = value => String(value).padStart(2, '0');
const clock = s => Math.floor(s / 60) + ':' + two(Math.floor(s % 60));

function validText(text) {
  if (!text.trim() || text.length > 300000) throw Error('请选择非空、30 万字以内的 UTF-8 TXT 文件');
  return text;
}

async function titlesFrom(manifest) {
  if (!manifest || manifest.size > 32768) throw Error('书包缺少有效的 chapters.txt');
  const titles = (await manifest.text()).split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  if (!titles.length || titles.length > 100) throw Error('目录应有 1 至 100 章');
  return titles;
}

// Decompress in chunks. Large recordings are stored as Blobs, never base64 or localStorage.
async function unpack(file, signal, progress) {
  if (file.size > maxBook) throw Error('书包不能超过 450 MB');
  const files = new Map();
  let size = 0;
  const zip = new Unzip(entry => {
    const name = entry.name;
    if (name === 'pages/') return;
    if (!entryName.test(name) || files.has(name)) throw Error('书包文件名无效或重复');
    const type = name.endsWith('.jpg') ? 'image/jpeg' : name.endsWith('.m4a') ? 'audio/mp4' : 'text/plain';
    const chunks = [];
    entry.ondata = (error, chunk, final) => {
      if (error) throw error;
      size += chunk.length;
      if (size > maxBook) throw Error('书包展开后超过 450 MB');
      chunks.push(chunk);
      if (final) files.set(name, new Blob(chunks, {type}));
    };
    entry.start();
  });
  zip.register(UnzipInflate);
  const block = 128 * 1024;
  for (let i = 0; i < file.size; i += block) {
    if (signal.aborted) throw Error('已取消');
    const data = await file.slice(i, i + block).arrayBuffer();
    zip.push(new Uint8Array(data), i + block >= file.size);
    progress(Math.floor(100 * (i + data.byteLength) / file.size));
  }
  const titles = await titlesFrom(files.get('chapters.txt'));
  titles.forEach((title, i) => {
    if (!files.has('text-' + two(i) + '.html') && !files.has('scan-' + two(i) + '.html'))
      throw Error('书包缺页，' + title);
  });
  return {files, titles};
}

// A single transaction replaces the previous import only after the new file has been validated.
function savedBook(replacement) {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('schulte-reading-v1', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('books');
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction('books', replacement ? 'readwrite' : 'readonly');
      const shelf = tx.objectStore('books');
      const request = replacement ? shelf.put(replacement, 'current') : shelf.get('current');
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
      db.close();
    };
  });
}

async function androidFile(name, signal) {
  if (window.isAndroidApp !== true || !(entryName.test(name) || name === txtName)) return null;
  try {
    const res = await fetch('./local-book/' + name, {cache: 'no-store', signal});
    return res.status === 200 ? await res.blob() : null;
  } catch { return null; }
}

async function legacyBook(signal) {
  const manifest = await androidFile('chapters.txt', signal);
  if (manifest) return {titles: await titlesFrom(manifest)};
  const txt = await androidFile(txtName, signal);
  return txt ? {text: validText(await txt.text())} : null;
}

// Parse into an inert template, then construct a fresh document fragment from text and
// approved local page numbers. No imported element, handler, style or URL enters the page.
async function pageContent(html, read, url) {
  const template = document.createElement('template');
  template.innerHTML = html;
  const body = document.createDocumentFragment();
  const images = [];
  function visit(node) {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.data.replace(/\s+/g, ' ');
      if (text.trim()) body.append(text);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    if (/^(SCRIPT|STYLE|NOSCRIPT|IFRAME|OBJECT|TITLE|TEMPLATE|SVG|MATH)$/i.test(node.nodeName)) return;
    if (node.nodeName === 'IMG') {
      const name = (node.getAttribute('src') || '').replace(/^\.\//, '');
      if (!/^pages\/\d{3}\.jpg$/.test(name)) return;
      const img = document.createElement('img');
      img.loading = 'lazy';
      img.alt = node.getAttribute('alt') || '原书扫描页';
      body.append(img);
      images.push([name, img]);
      return;
    }
    const block = /^(P|DIV|H[1-6]|LI|SECTION|ARTICLE|TR|BR)$/.test(node.nodeName);
    if (block && body.lastChild && body.lastChild.nodeName !== 'BR') body.append(document.createElement('br'));
    for (const child of node.childNodes) visit(child);
    if (block && node.nodeName !== 'BR') body.append(document.createElement('br'));
  }
  for (const node of template.content.childNodes) visit(node);
  for (const [name, img] of images) {
    const blob = await read(name);
    if (blob) img.src = url(blob);
  }
  return body;
}

async function readCues(file) {
  if (!file || file.size > 1024 * 1024) return null;
  try {
    const {text, cues} = JSON.parse(await file.text());
    if (!Array.isArray(cues) || !cues.length || typeof text !== 'string') return null;
    let lastTime = -1, lastEnd = 0;
    for (const [time, start, end] of cues) {
      if (![time, start, end].every(Number.isInteger) || time <= lastTime ||
          start < lastEnd || end <= start || end > text.length) return null;
      lastTime = time;
      lastEnd = end;
    }
    return {text, cues};
  } catch { return null; }
}

// Cue times use milliseconds, character offsets use UTF-16 positions like the Android reader.
function synchronizedPage(page, {text, cues}) {
  let tail = 0, active = -1;
  const elements = cues.map(([, start, end]) => {
    const span = document.createElement('span');
    span.textContent = text.slice(start, end);
    page.append(text.slice(tail, start), span);
    tail = end;
    return span;
  });
  page.append(text.slice(tail));
  return (seconds, center = false) => {
    let low = 0, high = cues.length;
    while (low + 1 < high) {
      const mid = Math.floor((low + high) / 2);
      if (cues[mid][0] <= seconds * 1000) low = mid;
      else high = mid;
    }
    if (low === active && !center) return;
    if (active >= 0) elements[active].classList.remove('rd-now');
    active = low;
    const current = elements[active];
    current.classList.add('rd-now');
    page.scrollTo({top: current.offsetTop - page.clientHeight / 3, behavior: center ? 'auto' : 'smooth'});
  };
}

export async function reading() {
  root.innerHTML = `<section class="rd">
    <div class="rd-top"><button data-home>‹ 首页</button><h2>课外阅读</h2>
      <button data-import class="primary">导入本书</button>
      <input type="file" accept=".txt,.zip,text/plain,application/zip" hidden>
    </div>
    <div class="rd-content">
      <div class="rd-intro">
        <img src="./cover.jpg" alt="动物大逃亡封面">
        <div><h2>动物大逃亡</h2><p>米拉·洛贝 著　郑高凤 译　新蕾出版社</p>
          <p>动物们为了自由离开动物园。到了外面，它们会遇见什么，又会去哪里？</p>
          <div class="rd-links">
            <a href="https://ireader.com.cn/index.php?ca=bookdetail.index&amp;bid=11685275" target="_blank" rel="noopener noreferrer">掌阅电子版 ↗</a>
            <a href="https://ireader.com.cn/index.php?ca=Chapter.Index&amp;bid=11685275&amp;cid=3" target="_blank" rel="noopener noreferrer">试读第一章 · 动物园 ↗</a>
          </div>
          <p>可导入 UTF-8 TXT 正文或本书的 ZIP 书包。文件只保存在这台设备。</p>
        </div>
      </div>
    </div>
  </section>`;
  const $ = selector => root.querySelector('.rd ' + selector);
  const content = $('.rd-content');
  const input = $('input'), openFile = $('[data-import]');
  const controller = new AbortController();
  const signal = controller.signal;
  const urls = [];
  let generation = 0, track, chapter = 0;

  function save() {
    if (track?.readyState) set('position' + chapter, Math.round(track.currentTime * 1000));
  }
  function pause() {
    track?.pause();
    save();
  }
  function release() {
    generation++;
    if (track) {
      pause();
      track.removeAttribute('src');
      track.load();
      track = null;
    }
    while (urls.length) URL.revokeObjectURL(urls.pop());
  }
  function hidden() { if (document.hidden) pause(); }
  document.addEventListener('visibilitychange', hidden);
  window.addEventListener('pagehide', pause);
  onLeave(() => {
    controller.abort();
    release();
    document.removeEventListener('visibilitychange', hidden);
    window.removeEventListener('pagehide', pause);
  });
  $('[data-home]').onclick = () => home();

  function display(book) {
    release();
    openFile.textContent = '更换书目';
    if (book.text) {
      $('.rd-top h2').textContent = book.title || '动物大逃亡';
      content.innerHTML = '<article class="rd-page"></article>';
      $('.rd-page').textContent = book.text;
      return;
    }
    const titles = book.titles;
    $('.rd-top h2').textContent = '动物大逃亡';
    content.innerHTML = `<div class="rd-layout">
      <nav>${titles.map((name, i) => `<button data-ch="${i}">${esc(name)}</button>`).join('')}</nav>
      <div class="rd-main">
        <select aria-label="目录">${titles.map((name, i) => `<option value="${i}">${esc(name)}</option>`).join('')}</select>
        <div class="rd-controls">
          <div class="rd-audio" hidden><button data-play class="primary">播放朗读</button>
            <input type="range" min="0" max="1" step="0.1" value="0" aria-label="朗读进度">
            <time></time></div>
          <button data-view hidden>看原书</button>
        </div>
        <article class="rd-page"></article>
      </div>
    </div>`;
    const entries = [...content.querySelectorAll('[data-ch]')];
    const select = $('select'), toggle = $('[data-view]'), transport = $('.rd-audio');
    const button = $('[data-play]'), seek = $('.rd-audio input'), time = $('time');
    const page = $('.rd-page');
    let scans = false;
    const read = name => book.files ? book.files.get(name) : androidFile(name, signal);

    async function load(index, nextTrack = null) {
      release();
      const token = generation;
      const current = () => token === generation;
      const url = blob => {
        if (!current()) return '';
        const src = URL.createObjectURL(blob);
        urls.push(src);
        return src;
      };
      for (const [i, entry] of entries.entries()) entry.setAttribute('aria-current', i === index);
      entries[index].scrollIntoView({block: 'nearest'});
      select.value = String(index);
      chapter = index;
      set('chapter', index);
      const suffix = two(index);
      page.textContent = '正在打开…';
      transport.hidden = toggle.hidden = true;
      const [text, scan, cues, audio] = await Promise.all([
        read('text-' + suffix + '.html'), read('scan-' + suffix + '.html'),
        Promise.resolve(read('cues-' + suffix + '.json')).then(readCues), nextTrack || read('audio-' + suffix + '.m4a')
      ]);
      if (!current()) return;
      let sync, view = 0;
      // Reuse page images when moving between the scanned and synchronized versions.
      const rendered = new Map();
      async function render() {
        const id = ++view;
        const original = (!text || scans) && scan;
        toggle.hidden = !(text && scan);
        toggle.textContent = original ? '看文字' : '看原书';
        page.replaceChildren();
        page.scrollTop = 0;
        sync = null;
        if (!original && cues) {
          sync = synchronizedPage(page, cues);
          sync(track?.currentTime || 0, true);
        } else if (original || text) {
          const file = original || text;
          if (!rendered.has(file)) rendered.set(file, file.text().then(html => pageContent(html, read, url)));
          const nodes = await rendered.get(file);
          if (current() && id === view) page.replaceChildren(nodes.cloneNode(true));
        } else page.textContent = '本章书页暂时无法打开。';
      }
      toggle.onclick = () => { scans = !scans; render(); };
      await render();
      if (!current() || !audio) return;
      transport.hidden = false;
      const voice = new Audio(url(audio));
      track = voice;
      voice.preload = 'metadata';
      seek.value = 0;
      seek.disabled = true;
      time.textContent = '';
      button.textContent = '播放朗读';
      const playVoice = () => voice.play().catch(() => {
        if (current()) toast('朗读未开始，请再点一次播放');
      });
      function update(center = false) {
        if (!current() || !Number.isFinite(voice.duration)) return;
        seek.value = voice.currentTime;
        time.textContent = clock(voice.currentTime) + ' / ' + clock(voice.duration);
        sync?.(voice.currentTime, center);
      }
      button.onclick = () => voice.paused ? playVoice() : pause();
      seek.oninput = () => { voice.currentTime = Number(seek.value); update(true); };
      seek.onchange = save;
      voice.onloadedmetadata = () => {
        if (!current()) return;
        seek.max = voice.duration;
        seek.disabled = false;
        const saved = get('position' + index, 0) / 1000;
        if (!nextTrack && saved > 0 && saved < voice.duration) voice.currentTime = saved;
        update(true);
      };
      let lastSaved = 0;
      voice.ontimeupdate = () => {
        update();
        if (current() && !voice.paused && Math.abs(voice.currentTime - lastSaved) >= 15) {
          lastSaved = voice.currentTime;
          save();
        }
      };
      voice.onplay = () => {
        if (!current()) return;
        button.textContent = '暂停朗读';
        update(true);
      };
      voice.onpause = () => { if (current()) button.textContent = '播放朗读'; };
      voice.onerror = () => {
        if (!current()) return;
        transport.hidden = true;
        toast('这一章的朗读文件无法播放');
      };
      voice.onended = async () => {
        if (!current()) return;
        voice.currentTime = 0;
        save();
        if (index + 1 < titles.length) {
          const next = await read('audio-' + two(index+1) + '.m4a');
          if (next && current() && !document.hidden) load(index + 1, next);
        }
      };
      if (nextTrack && !document.hidden) playVoice();
    }
    entries.forEach((entry, i) => entry.onclick = () => { if (chapter !== i) load(i); });
    select.onchange = () => load(Number(select.value));
    load(Math.max(0, Math.min(titles.length - 1, get('chapter', 1))));
  }

  openFile.onclick = () => { pause(); input.click(); };
  input.onchange = async () => {
    const file = input.files[0];
    if (!file) return;
    input.value = '';
    const previous = openFile.textContent;
    openFile.disabled = true;
    let book;
    try {
      if (/\.txt$/i.test(file.name)) {
        if (file.size > 1200003) throw Error('TXT 正文不能超过 30 万字');
        const text = new TextDecoder('utf-8', {fatal: true}).decode(await file.arrayBuffer());
        book = {text: validText(text), title: file.name.slice(0, -4)};
      } else if (/\.zip$/i.test(file.name)) {
        book = await unpack(file, signal, percent => { openFile.textContent = '导入中 ' + percent + '%'; });
      } else throw Error('请选择 TXT 文件或 ZIP 书包');
      if (signal.aborted) return;
      await savedBook(book);
      if (signal.aborted) return;
      release();
      if (book.titles) {
        set('chapter', 0);
        book.titles.forEach((_, i) => set('position' + i, 0));
      }
      display(book);
    } catch (error) {
      openFile.textContent = previous;
      if (!signal.aborted) toast(book ? '无法保存书目，请检查设备存储空间' :
        error instanceof TypeError ? '请使用 UTF-8 编码的 TXT 文件' : '导入失败，' + error.message);
    } finally { openFile.disabled = false; }
  };

  openFile.disabled = true;
  try {
    const book = await savedBook().catch(() => null) || await legacyBook(signal);
    if (book && !signal.aborted) display(book);
  } catch { if (!signal.aborted) toast('本机书目读取失败，可重新导入'); }
  finally { openFile.disabled = false; }
}
