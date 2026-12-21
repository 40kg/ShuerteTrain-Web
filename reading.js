import {root, home, onLeave, get, set, toast, esc} from './common.js?v=a986754750ae';
import {Unzip, UnzipInflate} from './fflate.js?v=a986754750ae';

import {savedShelf, connectShelf, downloadBook} from './shelf.js?v=a986754750ae';

const maxBook = 450 * 1024 * 1024;
const txtName = 'animal_escape.txt';
const entryName = /^(?:chapters\.txt|(?:scan|text)-\d{2}\.html|cues-\d{2}\.json|audio-\d{2}\.m4a|pages\/\d{3}\.jpg)$/;
const legacyTitle = '动物大逃亡';
const previewId = 'animal-escape-preview';
const animalPreview = {title: legacyTitle, titles: ['书籍介绍'], preview: true};
const two = value => String(value).padStart(2, '0');
const clock = s => Math.floor(s / 60) + ':' + two(Math.floor(s % 60));
const bookTitle = title => !title || title === '动物大逃亡·离线书包' || title === 'animal_escape' ? legacyTitle : title;
const statusLabel = {reading: '正在读', done: '已读完'};
const statusKey = id => 'reading.status.' + id;
const readStatus = id => get(statusKey(id), {total: 0, entries: []});

function shelfStatus(id) {
  if (get('reading.finished.' + id, false)) return 'done';
  const {total, entries} = readStatus(id);
  if (!entries.length) return '';
  return entries.length === total && entries.every(([, status]) => status === 'done') ? 'done' : 'reading';
}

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
  const names = new Set();
  let size = 0;
  const zip = new Unzip(entry => {
    const webp = /^pages\/\d{3}\.webp$/.test(entry.name);
    const name = webp ? entry.name.replace('.webp', '.jpg') : entry.name;
    if (name === 'pages/') return;
    if (!(entryName.test(name) || name === 'book.json') || names.has(name)) throw Error('书包文件名无效或重复');
    names.add(name);
    const type = webp ? 'image/webp' : name.endsWith('.jpg') ? 'image/jpeg' : name.endsWith('.m4a') ? 'audio/mp4' : 'text/plain';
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
  const manifest = files.get('book.json');
  if (manifest && manifest.size > 4096) throw Error('书目信息过长');
  const metadata = manifest ? JSON.parse(await manifest.text()) : {};
  const title = typeof metadata?.title === 'string' ? metadata.title.trim() : '';
  return {
    files, titles, title: bookTitle((title || file.name.slice(0, -4)).slice(0, 120)),
    grade: [1, 2].includes(metadata?.grade) ? metadata.grade : 0,
    synthetic: metadata?.audio === 'synthetic'
  };
}

// Keep the v1 record at "current", including its existing chapter and playback keys.
// The catalog avoids loading book pages and recordings when opening the shelf.
function bookStorage(id, replacement) {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('schulte-reading-v1', 2);
    req.onupgradeneeded = event => {
      if (event.oldVersion === 0) req.result.createObjectStore('books');
      req.result.createObjectStore('catalog', {keyPath: 'id'});
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(Error('请关闭其他正在阅读的网页后重试'));
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction(['books', 'catalog'], replacement ? 'readwrite' : 'readonly');
      const books = tx.objectStore('books');
      const catalog = tx.objectStore('catalog');
      let request;
      if (replacement) {
        books.put(replacement, id);
        const {title, grade, files, synthetic} = replacement;
        request = catalog.put({id, title, grade, synthetic,
          audio: !!files && [...files.keys()].some(name => name.startsWith('audio-'))});
      } else request = id ? books.get(id) : catalog.getAll();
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
    <div class="rd-top"><button data-home>‹ 首页</button><button data-shelf hidden>‹ 书架</button><h2>课外阅读</h2>
      <button data-import class="primary">导入书目</button>
      <input type="file" accept=".txt,.zip,text/plain,application/zip" multiple hidden>
    </div>
    <div class="rd-content"></div>
  </section>`;
  const $ = selector => root.querySelector('.rd ' + selector);
  const content = $('.rd-content');
  const input = $('input'), openFile = $('[data-import]'), shelfButton = $('[data-shelf]');
  const heading = $('.rd-top h2');
  const controller = new AbortController();
  const signal = controller.signal;
  const urls = [];
  let generation = 0, track, chapter = 0;
  let progressPrefix = '', catalog = [], current, shelf;

  let savePage, scrollTimer;
  function save() {
    savePage?.();
    if (track?.readyState) set(progressPrefix + 'position' + chapter, Math.round(track.currentTime * 1000));
  }
  function pause() {
    track?.pause();
    save();
  }
  function release() {
    clearTimeout(scrollTimer);
    savePage?.();
    savePage = null;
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
  shelfButton.onclick = () => showShelf();

  function showShelf() {
    release();
    set('reading.open', '');
    shelfButton.hidden = true;
    heading.textContent = '课外阅读';
    const books = [...catalog];
    const currentTitle = current && bookTitle(current.title);
    if (currentTitle && !books.some(book => bookTitle(book.title) === currentTitle)) {
      books.unshift({id: 'current', title: currentTitle});
    }
    const missing = shelf?.entries.filter(entry => !books.some(book =>
      book.id === entry.id || (entry.title === legacyTitle && bookTitle(book.title) === legacyTitle))) || [];
    books.push(...missing);
    if (!books.some(book => bookTitle(book.title) === legacyTitle)) {
      books.unshift({id: previewId, title: legacyTitle, preview: true});
    }
    const literacy = get('reading.literacy', 300);
    // Match downloaded books to the same estimates as their online copies.
    const levels = new Map(shelf?.entries.map(entry => [entry.title, entry]));
    function difficulty(book) {
      const level = levels.get(bookTitle(book.title));
      if (!level?.literacy) return Infinity;
      // Beyond the child's current vocabulary, give extra weight to unfamiliar words.
      return level.effort * 65 + level.literacy * 0.2 + Math.max(0, level.literacy - literacy);
    }
    books.sort((a, b) => difficulty(a) - difficulty(b) ||
      (levels.get(a.title)?.literacy || 0) - (levels.get(b.title)?.literacy || 0) ||
      a.id.localeCompare(b.id, 'zh-CN'));
    const mb = bytes => Math.ceil(bytes / 1000000) + ' MB';
    content.innerHTML = `<div class="rd-shelf">
      ${shelf ? `<div class="rd-download">
        <span role="status">已离线保存 ${shelf.entries.length - missing.length} / ${shelf.entries.length} 本</span>
        ${missing.length ? `<button class="primary" data-all>全部离线下载 · ${mb(missing.reduce((n,b) => n+b.size,0))}</button>
          <button data-stop hidden>停止下载</button>` : ''}
        </div>` : `<details class="rd-connect">
          <summary>连接书架</summary>
          <p>首次使用请用相机扫描专属二维码，或在这里粘贴书架码。</p>
          <form><input type="password" aria-label="书架码" placeholder="32 位书架码" autocomplete="off" required>
            <button class="primary">连接</button></form>
        </details>`}
      ${levels.size ? `<form class="rd-level">
        <label>孩子认识约 <input type="number" name="count" min="0" max="10000" required value="${literacy}"> 个字</label>
        <button>重新排序</button>
        <small>从易到难 · 结合识字量、篇幅和句式估算，未评级的书排在最后</small>
      </form>` : ''}
      <div class="rd-books">
        ${books.map((book, i) => {
          const status = shelfStatus(book.id);
          return `<button data-book="${esc(book.id)}">
            <span class="rd-line"><b>第 ${i + 1} 本</b>
            <small class="rd-status" data-status="${status}">${statusLabel[status] || '未读'}</small></span>
            <strong>${esc(bookTitle(book.title))}</strong>
            ${status === 'reading' ? `<small>续读 · 第 ${get(book.id === 'current' ? 'chapter' : 'reading.' + book.id + '.chapter', 0) + 1} 节</small>` : ''}
            ${book.preview ? '<small>试读</small>' :
              book.audio ? `<small>${book.synthetic ? '合成朗读' : '有朗读'}</small>` : ''}
            ${book.parts ? `<small>下载阅读 · ${mb(book.size)}</small>` : shelf ? '<small class="rd-ready">可离线阅读</small>' : ''}</button>`;
        }).join('')}
      </div>
      <p class="rd-hint">${shelf ? '离线书籍保存在当前浏览器。下载时请保持此页打开，停止后可继续下载剩余书籍。' :
        '支持批量导入 ZIP 书包和 UTF-8 TXT。导入的书目只保存在此浏览器或 App。'}</p>
    </div>`;
    const levelForm = $('.rd-level');
    if (levelForm) levelForm.onsubmit = event => {
      event.preventDefault();
      set('reading.literacy', levelForm.elements.count.valueAsNumber);
      showShelf();
    };
    const form = $('.rd-connect form');
    if (form) form.onsubmit = async event => {
      event.preventDefault();
      try {
        const library = await connectShelf(form.querySelector('input').value);
        if (signal.aborted) return;
        shelf = library;
        showShelf();
      } catch (error) { toast(error.message); }
    };
    if ($('[data-all]')) $('[data-all]').onclick = () => download(missing, false);
    content.querySelectorAll('[data-book]').forEach(button => {
      button.onclick = () => {
        const entry = missing.find(book => book.id === button.dataset.book);
        if (entry) download([entry], true);
        else openBook(button.dataset.book);
      };
    });
    content.scrollTop = 0;
  }

  async function download(queue, openAfter) {
    const job = new AbortController();
    const stop = () => job.abort();
    signal.addEventListener('abort', stop);
    const status = $('.rd-download span');
    const stopButton = $('[data-stop]');
    stopButton.onclick = stop;
    stopButton.hidden = false;
    $('[data-all]').hidden = true;
    openFile.disabled = true;
    $('.rd-level button').disabled = true;
    content.querySelectorAll('[data-book]').forEach(button => { button.disabled = true; });
    content.scrollTop = 0;
    try {
      for (const [i, entry] of queue.entries()) {
        if (job.signal.aborted) break;
        const report = percent => {
          status.textContent = `${i + 1}/${queue.length} · ${entry.title} · ${Math.floor(percent)}%`;
        };
        report(0);
        const file = await downloadBook(entry, shelf.key, job.signal, fraction => report(90 * fraction));
        const book = await unpack(file, job.signal, percent => report(90 + percent / 10));
        if (book.title !== entry.title || book.grade !== entry.grade) throw Error('书目不匹配，请更新网页');
        if (job.signal.aborted) break;
        await bookStorage(entry.id, book);
        catalog.push({id:entry.id, title:entry.title, grade:entry.grade, audio:entry.audio, synthetic:entry.synthetic});
      }
    } catch (error) {
      if (!job.signal.aborted) toast(error.name === 'QuotaExceededError' ? '设备存储空间不足' : error.message);
    } finally {
      signal.removeEventListener('abort', stop);
      if (!signal.aborted) {
        openFile.disabled = false;
        if (openAfter && !job.signal.aborted && catalog.some(b => b.id === queue[0].id)) await openBook(queue[0].id);
        else showShelf();
      }
    }
  }

  async function openBook(id) {
    const token = ++generation;
    try {
      const book = id === previewId ? animalPreview : id === 'current' ? current : await bookStorage(id);
      if (token !== generation) return;
      if (book) display(book, id);
      else showShelf();
    } catch {
      if (token === generation) {
        showShelf();
        toast('本机书目读取失败，可重新导入');
      }
    }
  }

  function display(book, id) {
    release();
    set('reading.open', id);
    progressPrefix = id === 'current' ? '' : 'reading.' + id + '.';
    shelfButton.hidden = false;
    heading.textContent = bookTitle(book.title);
    const titles = book.titles || ['正文'];
    const occurrences = new Map();
    const keys = titles.map(title => {
      const occurrence = (occurrences.get(title) || 0) + 1;
      occurrences.set(title, occurrence);
      return JSON.stringify([title, occurrence]);
    });
    let statuses = new Map(readStatus(id).entries);
    content.innerHTML = `<div class="rd-layout">
      <nav aria-label="目录">${titles.map((name, i) => `<button data-ch="${i}"><small class="rd-status" hidden></small><span>${esc(name)}</span></button>`).join('')}</nav>
      <div class="rd-main">
        <select aria-label="目录">${titles.map((name, i) => `<option value="${i}">${esc(name)}</option>`).join('')}</select>
        <div class="rd-progress" hidden>
          <span class="rd-status rd-current-status" role="status"></span>
          <button data-finish></button>
          <button data-whole></button>
        </div>
        <div class="rd-controls">
          <div class="rd-audio" hidden><button data-play class="primary"></button>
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
    const readerProgress = $('.rd-progress'), finish = $('[data-finish]'), currentStatus = $('.rd-current-status');
    const playLabel = book.synthetic ? '播放合成朗读' : '播放朗读';
    const page = $('.rd-page');
    const whole = $('[data-whole]');
    const wholeKey = 'reading.finished.' + id;
    let scans = get(progressPrefix + 'scans', false);
    const read = name => book.files ? book.files.get(name) : androidFile(name, signal);

    function updateStatusLabels() {
      entries.forEach((entry, index) => {
        const status = statuses.get(keys[index]);
        const label = entry.querySelector('.rd-status');
        label.textContent = statusLabel[status] || '';
        label.dataset.status = status || '';
        label.hidden = !status;
        select.options[index].textContent = status ? statusLabel[status] + ' · ' + titles[index] : titles[index];
      });
      const status = statuses.get(keys[chapter]);
      currentStatus.textContent = statusLabel[status] || '';
      currentStatus.dataset.status = status || '';
      finish.textContent = status === 'done' ? '撤销本节' : '本节读完';
      finish.hidden = titles.length === 1;
      whole.textContent = shelfStatus(id) === 'done' ? '整本已读完 · 撤销' : '整本读完';
    }

    function setStatus(index, status) {
      const latest = readStatus(id);
      statuses = new Map(latest.entries);
      const key = keys[index];
      const next = status || statuses.get(key) || 'reading';
      if (next !== statuses.get(key) || latest.total !== keys.length) {
        statuses.set(key, next);
        const entries = keys.filter(key => statuses.has(key)).map(key => [key, statuses.get(key)]);
        set(statusKey(id), {total: keys.length, entries});
      }
      updateStatusLabels();
    }

    finish.onclick = () => {
      const undo = statuses.get(keys[chapter]) === 'done';
      if (undo) set(wholeKey, false);
      setStatus(chapter, undo ? 'reading' : 'done');
    };
    whole.onclick = () => {
      if (shelfStatus(id) === 'done') {
        set(wholeKey, false);
        if (shelfStatus(id) === 'done') setStatus(chapter, 'reading');
      } else if (titles.length === 1) setStatus(chapter, 'done');
      else set(wholeKey, true);
      updateStatusLabels();
    };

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
      set(progressPrefix + 'chapter', index);
      const suffix = two(index);
      page.textContent = '正在打开…';
      transport.hidden = toggle.hidden = true;
      readerProgress.hidden = true;
      updateStatusLabels();
      if (book.preview) {
        page.innerHTML = `<div class="rd-intro">
          <img src="./cover.jpg" alt="动物大逃亡封面">
          <div><p>米拉·洛贝 著　郑高凤 译　新蕾出版社</p>
            <div class="rd-links">
              <a href="https://ireader.com.cn/index.php?ca=bookdetail.index&amp;bid=11685275" target="_blank" rel="noopener noreferrer">掌阅电子版 ↗</a>
              <a href="https://ireader.com.cn/index.php?ca=Chapter.Index&amp;bid=11685275&amp;cid=3" target="_blank" rel="noopener noreferrer">试读第一章 · 动物园 ↗</a>
            </div>
          </div>
        </div>`;
        return;
      }
      // Reserve a separate bookmark for each chapter and each reading mode.
      async function bookmark(original) {
        const key = progressPrefix + (original ? 'scan.' : 'text.') + index;
        const saved = get(key, null);
        const images = [...page.querySelectorAll('img')];
        const anchor = images[saved?.image];
        if (anchor) {
          // Lazy scans above the bookmark have no height until loaded.
          await Promise.all(images.slice(0, saved.image + 1).map(img => {
            img.loading = 'eager';
            if (!img.complete) return new Promise(resolve => { img.onload = img.onerror = resolve; });
          }));
          if (!current() || !page.contains(anchor)) return;
          page.scrollTop = anchor.offsetTop + anchor.offsetHeight * saved.fraction;
        } else if (saved) {
          page.scrollTop = saved.height === page.scrollHeight ? saved.top :
            saved.ratio * (page.scrollHeight - page.clientHeight);
        }
        savePage = () => {
          const top = page.scrollTop;
          const range = page.scrollHeight - page.clientHeight;
          if (range <= 0 || !page.clientHeight) return;
          const image = images.findIndex(img => img.offsetTop + img.offsetHeight > top);
          const img = images[image];
          set(key, {top, height: page.scrollHeight, ratio: top / range, image,
            fraction: img?.offsetHeight ? (top - img.offsetTop) / img.offsetHeight : 0});
        };
        page.onscroll = () => {
          clearTimeout(scrollTimer);
          if (savePage) scrollTimer = setTimeout(savePage, 200);
        };
      }
      if (book.text) {
        page.textContent = book.text;
        setStatus(index);
        readerProgress.hidden = false;
        await bookmark(false);
        return;
      }
      const [text, scan, cues, audio] = await Promise.all([
        read('text-' + suffix + '.html'), read('scan-' + suffix + '.html'),
        Promise.resolve(read('cues-' + suffix + '.json')).then(readCues), nextTrack || read('audio-' + suffix + '.m4a')
      ]);
      if (!current()) return;
      let sync, view = 0;
      // Reuse page images when moving between the scanned and synchronized versions.
      const rendered = new Map();
      async function render() {
        clearTimeout(scrollTimer);
        savePage?.();
        savePage = null;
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
        if (current() && id === view && (text || scan)) await bookmark(!!original);
      }
      toggle.onclick = () => { scans = !scans; set(progressPrefix + 'scans', scans); render(); };
      await render();
      if (!current()) return;
      if (text || scan) {
        setStatus(index);
        readerProgress.hidden = false;
      }
      if (!audio) return;
      transport.hidden = false;
      const voice = new Audio(url(audio));
      track = voice;
      voice.preload = 'metadata';
      seek.value = 0;
      seek.disabled = true;
      time.textContent = '';
      button.textContent = playLabel;
      const playVoice = () => voice.play().catch(() => {
        if (current()) toast('朗读未开始，请再点一次播放');
      });
      function update(center = false, follow = true) {
        if (!current() || !Number.isFinite(voice.duration)) return;
        seek.value = voice.currentTime;
        time.textContent = clock(voice.currentTime) + ' / ' + clock(voice.duration);
        if (follow) sync?.(voice.currentTime, center);
      }
      button.onclick = () => voice.paused ? playVoice() : pause();
      seek.oninput = () => { voice.currentTime = Number(seek.value); update(true); };
      seek.onchange = save;
      voice.onloadedmetadata = () => {
        if (!current()) return;
        seek.max = voice.duration;
        seek.disabled = false;
        const saved = get(progressPrefix + 'position' + index, 0) / 1000;
        if (!nextTrack && saved > 0 && saved < voice.duration) voice.currentTime = saved;
        // Keep a manual reading bookmark until playback actually starts.
        const manual = get(progressPrefix + 'text.' + index, null);
        update(true, !manual || !voice.paused);
      };
      let lastSaved = 0;
      voice.ontimeupdate = () => {
        update(false, !voice.paused);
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
      voice.onpause = () => { if (current()) button.textContent = playLabel; };
      voice.onerror = () => {
        if (!current()) return;
        transport.hidden = true;
        toast('这一章的朗读文件无法播放');
      };
      voice.onended = async () => {
        if (!current()) return;
        voice.currentTime = 0;
        save();
        if (text || scan) setStatus(index, 'done');
        if (index + 1 < titles.length) {
          const next = await read('audio-' + two(index+1) + '.m4a');
          if (next && current() && !document.hidden) load(index + 1, next);
        }
      };
      if (nextTrack && !document.hidden) playVoice();
    }
    entries.forEach((entry, i) => entry.onclick = () => { if (chapter !== i) load(i); });
    select.onchange = () => load(Number(select.value));
    load(Math.max(0, Math.min(titles.length - 1, get(progressPrefix + 'chapter', id === 'current' ? 1 : 0))));
  }

  openFile.onclick = () => { pause(); input.click(); };
  input.onchange = async () => {
    const files = [...input.files];
    if (!files.length) return;
    input.value = '';
    openFile.disabled = true;
    const failures = [];
    let imported = 0, last;
    for (const [index, file] of files.entries()) {
      if (signal.aborted) return;
      const label = `导入 ${index + 1}/${files.length}`;
      openFile.textContent = label;
      try {
        let book;
        if (/\.txt$/i.test(file.name)) {
          if (file.size > 1200003) throw Error('TXT 正文不能超过 30 万字');
          const text = new TextDecoder('utf-8', {fatal: true}).decode(await file.arrayBuffer());
          book = {text: validText(text), title: bookTitle(file.name.slice(0, -4).slice(0, 120)), grade: 0};
        } else if (/\.zip$/i.test(file.name)) {
          book = await unpack(file, signal, percent => { openFile.textContent = label + ' · ' + percent + '%'; });
        } else throw Error('请选择 TXT 文件或 ZIP 书包');
        if (signal.aborted) return;
        const known = book.title === legacyTitle &&
          catalog.find(entry => entry.grade === book.grade && bookTitle(entry.title) === legacyTitle);
        const id = known?.id || 'book:' + book.grade + ':' + book.title;
        await bookStorage(id, book);
        imported++;
        last = {book, id};
      } catch (error) {
        const message = error.name === 'QuotaExceededError' ? '设备存储空间不足' :
          error instanceof TypeError ? '请检查文件格式和编码' : error.message;
        failures.push(file.name + '（' + message + '）');
      }
    }
    if (signal.aborted) return;
    try {
      if (imported) {
        catalog = await bookStorage();
        if (signal.aborted) return;
        if (files.length === 1) display(last.book, last.id);
        else showShelf();
      }
      if (failures.length) {
        if (files.length > 1) {
          const details = document.createElement('details');
          const summary = document.createElement('summary');
          summary.textContent = `已导入 ${imported} 本，${failures.length} 本未导入`;
          details.append(summary);
          for (const failure of failures) {
            const line = document.createElement('p');
            line.textContent = failure;
            details.append(line);
          }
          content.prepend(details);
        } else toast('导入失败，' + failures[0]);
      }
    } catch {
      if (!signal.aborted) toast('书架读取失败，请重新进入课外阅读');
    } finally {
      openFile.textContent = '导入书目';
      openFile.disabled = false;
    }
  };

  openFile.disabled = true;
  try {
    const [entries, old, library] = await Promise.all([
      bookStorage().catch(() => []), bookStorage('current').catch(() => null), savedShelf()
    ]);
    catalog = entries;
    shelf = library;
    current = old || await legacyBook(signal);
    if (signal.aborted) return;
    const open = get('reading.open', current ? 'current' : '');
    if (open) await openBook(open);
    else showShelf();
  } catch { if (!signal.aborted) toast('本机书目读取失败，可重新导入'); }
  finally { openFile.disabled = false; }
}
