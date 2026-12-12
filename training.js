import {root, home, onLeave, onBack, get, set, sound, toast, play, stop} from './common.js?v=b846329eaf4d';
import {shapes, shapeBoard, shuffle} from './shapes.js?v=b846329eaf4d';

// Grade-one textbook selections from PoemCatalog. Keep the original ids for record migration.
const poems = [
  ['yong_e', '咏鹅', '[唐] 骆宾王', '一年级上册', '鹅，鹅，鹅，曲项向天歌。白毛浮绿水，红掌拨清波。'],
  ['hua', '画', '[唐] 王维', '一年级上册', '远看山有色，近听水无声。春去花还在，人来鸟不惊。'],
  ['min_nong', '悯农（其二）', '[唐] 李绅', '一年级上册', '锄禾日当午，汗滴禾下土。谁知盘中餐，粒粒皆辛苦。'],
  ['jiang_nan', '江南', '汉乐府', '一年级上册', '江南可采莲，莲叶何田田。鱼戏莲叶间。鱼戏莲叶东，鱼戏莲叶西，鱼戏莲叶南，鱼戏莲叶北。'],
  ['gu_lang_yue_xing', '古朗月行（节选）', '[唐] 李白', '一年级上册', '小时不识月，呼作白玉盘。又疑瑶台镜，飞在青云端。'],
  ['feng', '风', '[唐] 李峤', '一年级上册', '解落三秋叶，能开二月花。过江千尺浪，入竹万竿斜。'],
  ['chun_xiao', '春晓', '[唐] 孟浩然', '一年级下册', '春眠不觉晓，处处闻啼鸟。夜来风雨声，花落知多少。'],
  ['xun_yin_zhe_bu_yu', '寻隐者不遇', '[唐] 贾岛', '一年级下册', '松下问童子，言师采药去。只在此山中，云深不知处。'],
  ['zeng_wang_lun', '赠汪伦', '[唐] 李白', '一年级下册', '李白乘舟将欲行，忽闻岸上踏歌声。桃花潭水深千尺，不及汪伦送我情。'],
  ['jing_ye_si', '静夜思', '[唐] 李白', '一年级下册', '床前明月光，疑是地上霜。举头望明月，低头思故乡。'],
  ['chi_shang', '池上', '[唐] 白居易', '一年级下册', '小娃撑小艇，偷采白莲回。不解藏踪迹，浮萍一道开。'],
  ['xiao_chi', '小池', '[宋] 杨万里', '一年级下册', '泉眼无声惜细流，树阴照水爱晴柔。小荷才露尖尖角，早有蜻蜓立上头。'],
  ['hua_ji', '画鸡', '[明] 唐寅', '一年级下册', '头上红冠不用裁，满身雪白走将来。平生不敢轻言语，一叫千门万户开。'],
].map(([id, title, author, book, text]) =>
  ({id, title, author, book, text, chars: [...text.replace(/[，。]/g, '')]}));

const sizes = [3, 4, 5, 6, 7];
const challenges = {numbers: '数字方格', shapes: '不规则舒尔特', poems: '古诗找字'};
const previews = {};
const pad = n => String(n).padStart(2, '0');
const clock = cs => pad(Math.floor(cs/6000)) + ':' + pad(Math.floor(cs/100) % 60) + '.' + pad(cs % 100);
const difficulty = (shape, n) => shape ? n*n + ' 个数' : n + ' × ' + n;
const recordKey = (shape, n, poem) => poem ? 'poem_' + poem.id : shape ? 'shape_' + shape + '_' + n : n;
const soundLabel = () => sound() ? '音效开' : '音效关';
const $ = selector => root.querySelector(selector);
const all = selector => [...root.querySelectorAll(selector)];

function cue(name) {
  if (sound()) play('./raw/sound_' + name + '.wav', null, () => {});
}

function screen(content, extra = '') {
  root.innerHTML = `<section class="tr ${extra}">${content}</section>`;
  root.scrollTop = 0;
}

function header(title, actions = '') {
  return `<div class="tr-header">
    <button data-home>‹ 首页</button>
    <h2>${title}</h2>
    ${actions}
    <button data-sound aria-pressed="${sound()}">${soundLabel()}</button>
  </div>`;
}

function configureHeader(back = home, soundChanged) {
  $('[data-home]').onclick = () => back();
  $('[data-sound]').onclick = event => {
    set('sound', !sound());
    event.currentTarget.textContent = soundLabel();
    event.currentTarget.setAttribute('aria-pressed', sound());
    if (soundChanged) soundChanged();
    if (sound()) cue('button');
    else stop();
  };
}

function shapePicker(shape) {
  return `<div class="tr-options tr-forms">${Object.entries(shapes).map(([key, name]) => {
    if (!previews[key]) previews[key] = shapeBoard(key, 4);
    return `<button data-form="${key}" aria-pressed="${key === shape}">
      ${previews[key]}${name}</button>`;
  }).join('')}</div>`;
}

function pickShape(handler) {
  for (const btn of all('[data-form]')) btn.onclick = () => {
    set('board_shape', btn.dataset.form);
    cue('button');
    for (const option of all('[data-form]')) option.setAttribute('aria-pressed', option === btn);
    handler(btn.dataset.form);
  };
}

function chosenShape(mode) {
  const saved = get('board_shape', 'pebble');
  return mode === 'shapes' ? Object.keys(shapes).includes(saved) ? saved : 'pebble' : null;
}

function records(mode) {
  let shape = chosenShape(mode);
  screen(`${header('最高记录')}
    <div class="tr-options tr-tabs">${Object.entries(challenges).map(([key, name]) =>
      `<button data-mode="${key}" aria-pressed="${mode === key}">${name}</button>`).join('')}</div>
    ${shape ? shapePicker(shape) : ''}
    <table class="tr-table"><thead><tr>
      <th>${mode === 'poems' ? '古诗' : '挑战规格'}</th><th>最快用时</th><th>达成时间</th>
    </tr></thead><tbody></tbody></table>
    <p class="tr-note">单人和双人共用本机记录，用时越短越好。</p>`);
  configureHeader();
  for (const btn of all('[data-mode]')) btn.onclick = () => records(btn.dataset.mode);
  function row(title, key) {
    const best = get('best_' + key, null);
    const date = new Date(get('date_' + key, 0));
    const stamp = date.getFullYear() + '-' + pad(date.getMonth()+1) + '-' + pad(date.getDate()) +
      ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes());
    return `<tr><td>${title}</td><td>${best == null ? '暂无记录' : clock(best)}</td>
      <td>${best != null && date > 0 ? stamp : '—'}</td></tr>`;
  }
  function rows() {
    $('.tr-table tbody').innerHTML = (mode === 'poems'
      ? poems.map(p => row(p.title, recordKey(null, 0, p)))
      : sizes.map(n => row(difficulty(shape, n), recordKey(shape, n)))).join('');
  }
  pickShape(selected => { shape = selected; rows(); });
  rows();
}

function choose(mode, count) {
  onBack();
  let shape = chosenShape(mode);
  const poetry = mode === 'poems';
  const options = poetry ? `<div class="tr-poems">
    <button data-random class="primary">随机一首</button>
    ${poems.map((p, i) => `<button data-poem="${i}"><strong>${p.title}</strong>
      <span>${p.author}</span><small>${p.book} · ${p.chars.length} 字</small></button>`).join('')}
    </div>` : `${shape ? shapePicker(shape) : ''}
    <div class="tr-options tr-sizes">${sizes.map(n =>
      `<button data-size="${n}">${difficulty(shape, n)}</button>`).join('')}</div>`;
  screen(`${header(challenges[mode])}
    <div class="tr-setup">
      <div class="tr-options tr-tabs">
        <button data-count="1" aria-pressed="${count === 1}">单人训练</button>
        <button data-count="2" aria-pressed="${count === 2}">双人挑战</button>
      </div>
      <p class="tr-note">${poetry ? '选择一首古诗' : '选择挑战规格'}，倒计时 3 秒后开始</p>
      ${options}
      <button data-best>最高记录 →</button>
    </div>`);
  configureHeader();
  $('[data-best]').onclick = () => {
    records(mode);
    onBack(() => choose(mode, count));
  };
  for (const btn of all('[data-count]')) btn.onclick = () => {
    count = Number(btn.dataset.count);
    for (const option of all('[data-count]')) option.setAttribute('aria-pressed', option === btn);
    cue('button');
  };
  pickShape(selected => { shape = selected; });
  if (poetry) {
    $('[data-random]').onclick = () => start(mode, count, null, 0, poems[Math.floor(Math.random() * poems.length)]);
    for (const btn of all('[data-poem]')) btn.onclick = () => start(mode, count, null, 0, poems[btn.dataset.poem]);
  } else {
    for (const btn of all('[data-size]')) btn.onclick = () => start(mode, count, shape, Number(btn.dataset.size));
  }
}

function squareBoard(labels, columns, rows) {
  let cells = '';
  for (let i = 0; i < columns * rows; i++) {
    const label = labels[i];
    const x = i % columns * 100, y = Math.floor(i / columns) * 100;
    const rect = `<rect x="${x}" y="${y}" width="100" height="100"/>`;
    cells += label ? `<g data-cell="${i}" role="button" tabindex="0" aria-label="${label}">${rect}
      <text x="${x + 50}" y="${y + 68}" font-size="50">${label}</text></g>` : rect;
  }
  return `<svg class="tr-square" viewBox="-1 -1 ${100*columns+2} ${100*rows+2}">${cells}</svg>`;
}

// One monotonic clock for the match. Pause and countdown time never contributes to hints or records.
function start(mode, count, shape, n, poem) {
  const key = recordKey(shape, n, poem);
  const previous = get('best_' + key, null);
  const title = poem ? '《' + poem.title + '》' : (shape ? shapes[shape] + ' · ' : '') + difficulty(shape, n);
  const answers = poem ? poem.chars : Array.from({length: n*n}, (_, i) => String(i+1));
  const capacity = poem ? 20 : n*n;
  const pages = [];
  for (let i = 0; i < answers.length; i += capacity) {
    const labels = shuffle(answers.slice(i, i + capacity));
    pages.push({labels, svg: shape ? shapeBoard(shape, n, labels)
      : squareBoard(labels, poem ? 5 : n, poem ? 4 : n)});
  }

  const again = () => start(mode, count, shape, n, poem);
  const change = () => choose(mode, count);
  const panel = i => `<div class="tr-player">
    <div class="tr-status">${count === 2 ? `<b>选手 ${i+1}</b>` : ''}
      <span class="tr-progress"></span><time>00:00.00</time></div>
    ${poem ? '<div class="tr-help"><button>显示古诗</button><b></b></div>' : ''}
    <div class="tr-board">
      <div class="tr-drawing" style="max-width:${(poem ? 5 : n) * (shape ? 154 : 110)}px">${pages[0].svg}</div>
      <span class="tr-countdown">3</span>
    </div>
  </div>`;
  const note = poem ? '按原诗逐字点，停留 3 秒后提示下一个字。'
    : shape ? '从 1 开始按顺序点，刚找到的数字会变红。' : '从 1 开始按顺序点，点错了可以继续找。';
  screen(`${header(title, '<button data-pause>暂停</button><button data-again>重新开始</button>')}
    <div class="tr-match ${count === 2 ? 'tr-pair' : ''}">${panel(0)}${count === 2 ? panel(1) : ''}</div>
    <p class="tr-note">${note}</p>`, 'tr-game');

  let state = 'ready', frame, deadline, lastTick, started, elapsed = 0;
  const players = all('.tr-player').map(el => ({
    el, next: 0, page: 0, targetStart: 0, finished: null,
    time: el.querySelector('time'), progress: el.querySelector('.tr-progress'),
    hint: el.querySelector('.tr-help b'), counter: el.querySelector('.tr-countdown'),
    drawing: el.querySelector('.tr-drawing')
  }));
  const finishers = [];

  function progress(p) {
    if (p.finished != null) p.progress.textContent = '已完成';
    else if (state === 'ready') p.progress.textContent = '准备好';
    else if (poem) p.progress.textContent = `${p.next} / ${answers.length} 字 · 第 ${p.page+1}/${pages.length} 段`;
    else p.progress.textContent = `寻找 ${answers[p.next]} · ${p.next} / ${answers.length}`;
  }

  function update(now) {
    if (state === 'ready') {
      const tick = Math.ceil((deadline - now) / 1000);
      if (tick <= 0) {
        state = 'running';
        started = now;
        for (const p of players) { p.counter.hidden = true; progress(p); }
        cue('start');
      } else if (tick !== lastTick) {
        lastTick = tick;
        for (const p of players) p.counter.textContent = tick;
        cue('countdown');
      }
    }
    if (state === 'running') {
      const ms = elapsed + now - started;
      for (const p of players) if (p.finished == null) {
        p.time.textContent = clock(Math.floor(ms / 10));
        if (poem && ms - p.targetStart >= 3000 && !p.hint.textContent)
          p.hint.textContent = '当前寻找 ' + answers[p.next];
      }
    }
    frame = requestAnimationFrame(update);
  }

  function countdown() {
    $('.tr-shade')?.remove();
    $('.tr-game').classList.remove('tr-paused');
    $('.tr-game').inert = false;
    state = 'ready';
    deadline = performance.now() + 3000;
    lastTick = 0;
    for (const p of players) {
      p.counter.hidden = p.finished != null;
      progress(p);
    }
    update(performance.now());
  }

  function pause(action) {
    if (state === 'paused' || state === 'done') return;
    if (state === 'running') elapsed += performance.now() - started;
    state = 'paused';
    stop();
    cancelAnimationFrame(frame);
    const showPoem = action === 'poem';
    const confirm = action === 'leave' || action === 'again';
    const question = action === 'leave' ? '返回首页' : '重新开始';
    const heading = showPoem ? title : confirm ? question + '？' : '已暂停';
    const detail = showPoem ? `<p>${poem.author} · ${poem.book}</p>
      <div class="tr-lines">${poem.text.replace(/([，。])(?!鹅，)/g, '$1<br>')}</div>`
      : confirm ? '<p>本轮还没结束，离开后不会保存成绩。</p>' : '';
    $('.tr-game').classList.add('tr-paused');
    $('.tr-game').inert = true;
    root.insertAdjacentHTML('beforeend', `<div class="tr-shade">
      <div role="dialog" aria-modal="true" aria-label="${heading}">
        <h2>${heading}</h2>${detail}
        <div class="tr-options">
          <button class="primary" data-resume>继续训练</button>
          ${confirm ? `<button data-confirm>${question}</button>` : ''}
        </div>
      </div></div>`);
    $('[data-resume]').onclick = countdown;
    $('[data-resume]').focus();
    if (confirm) $('[data-confirm]').onclick = () => { dispose(); action === 'leave' ? home() : again(); };
  }

  function visibility() {
    if (document.hidden) pause('background');
  }

  function dispose() {
    state = 'done';
    cancelAnimationFrame(frame);
    document.removeEventListener('visibilitychange', visibility);
    onBack();
    if (cleanup === dispose) cleanup = null;
  }

  function finish() {
    dispose();
    const fastest = finishers[0];
    const best = get('best_' + key, null);
    if (best == null || fastest.finished < best) {
      set('best_' + key, fastest.finished);
      set('date_' + key, fastest.date);
    }
    cue(previous != null && fastest.finished < previous ? 'record' : 'finish');
    const cards = players.map((p, i) => {
      const status = previous == null ? '首次完成' : p.finished < previous ? '突破历史记录！'
        : p.finished === previous ? '追平历史记录' : '顺利完成';
      const ranking = count === 1 ? '' : players[0].finished === players[1].finished ? ' · 并列完成'
        : fastest === p ? ' · 本轮领先' : '';
      return `<div><b>${count === 1 ? '本次用时' : '选手 ' + (i+1)}</b>
        <time>${clock(p.finished)}</time><span>${status}${ranking}</span></div>`;
    }).join('');
    screen(`<div class="tr-ended">
      <h2>挑战完成！</h2>
      <p>${title} · 开局最快 ${previous == null ? '暂无记录' : clock(previous)}</p>
      <div class="tr-scores">${cards}</div>
      <p>当前最快 ${clock(Math.min(fastest.finished, best ?? Infinity))}</p>
      <div class="tr-options">
        <button class="primary" data-again>${poem ? '再练本首' : '再来一次'}</button>
        <button data-change>${poem ? '换一首古诗' : '更换规格'}</button>
        <button data-home>返回首页</button>
      </div>
    </div>`);
    $('[data-again]').onclick = again;
    $('[data-change]').onclick = change;
    $('[data-home]').onclick = () => home();
  }

  function tap(p, event) {
    if (state !== 'running' || p.finished != null) return;
    const cell = event.target.closest('[data-cell]');
    if (!cell || cell.classList.contains('tr-done')) return;
    if (pages[p.page].labels[cell.dataset.cell] !== answers[p.next]) {
      cue('wrong');
      cell.classList.add('tr-wrong');
      setTimeout(() => cell.classList.remove('tr-wrong'), 240);
      return;
    }
    p.targetStart = elapsed + performance.now() - started;
    p.next++;
    if (p.hint) p.hint.textContent = '';
    p.drawing.querySelector('.tr-latest')?.classList.remove('tr-latest');
    cell.classList.remove('tr-wrong');
    cell.classList.add('tr-done', 'tr-latest');
    cell.setAttribute('aria-disabled', 'true');
    cell.setAttribute('tabindex', '-1');
    if (p.next === answers.length) {
      p.finished = Math.floor(p.targetStart/10);
      p.date = Date.now();
      p.time.textContent = clock(p.finished);
      finishers.push(p);
      if (finishers.length === count) return finish();
      cue('player_finish');
    } else {
      if (p.next % capacity === 0) p.drawing.innerHTML = pages[++p.page].svg;
      cue('correct');
    }
    progress(p);
  }

  for (const p of players) {
    if (poem) p.el.querySelector('button').onclick = () => pause('poem');
    // Match Android's ACTION_POINTER_DOWN. A held finger or drag cannot answer twice.
    p.drawing.onpointerdown = event => { if (event.button === 0) tap(p, event); };
    p.drawing.onclick = event => { if (event.detail === 0) tap(p, event); };
    p.drawing.onkeydown = event => {
      if (event.key === ' ' || event.key === 'Enter') {
        event.preventDefault();
        if (!event.repeat) tap(p, event);
      }
    };
  }
  configureHeader(() => pause('leave'));
  $('[data-again]').onclick = () => pause('again');
  $('[data-pause]').onclick = () => pause('manual');
  onBack(() => state === 'paused' ? countdown() : pause('leave'));
  document.addEventListener('visibilitychange', visibility);
  cleanup = dispose;
  countdown();
}

const initials = ['b p m f', 'd t n l', 'g k h', 'j q x', 'zh ch sh r', 'z c s', 'y w'];
const finals = ['a o e i u ü', 'ai ei ui ao ou iu ie üe', 'er', 'an en in un ün', 'ang eng ing ong'];
const finalNames = ['单韵母', '复韵母', '特殊韵母', '前鼻韵母', '后鼻韵母'];
const letters = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
const initialLetterAudio = 'UklGRiSHAABXQVZFZm10IBAAAAABAAEAwF0AAIC7AAACABAAZGF0YQCHAAD///7//v////7////+/////////////v///////v/////////////////////////////////+///////+//7//////////////wAAAAD///////8AAP//////////AAD///////8AAP//AAD//wAA///+////AAD///7///8AAP//////////////////AAD//wAA//8AAP//AAD//wAA//8AAP//AAAAAP//AAD/////AAD//wAA//8AAP//AAD////////+/////////////////////////wAA//8AAP//AAD//wAA//8AAAAA//8AAP////8AAP////8AAP///////////v////7//f/+//7//v/9//3//f/9//3//P/9//7//v/9//3//P/8//3//P/9//z//f/8//z//P/9//7//f/9//z//f/8//z//f/8//z//f/8//3//f/9//3//f/+//3//P/9//3//P/9//3//P/9//3//P/8//z//P/9//z/+//7//v//P/8//3//P/9//z//f/9//3//f/8//3//v/+//7//v/+//7//f/+//7//f/9//z//f/9//z//f/9//3//f/+//3//P/9//7//f/9//7//f/9//7//f/+//7///////7//v////7//v////7//v/+/////v/9//3//P/9//7//f/9//3//f/9//3//f/8//3//f/+//3//f/9//z//f/9//3//f/8//z//P/9//z//f/9//z//P/7//z//P/7//z/+//8//z/+//7//v/+v/6//v/+v/7//v/+//7//v/+//6//v/+v/7//r/+//7//v/+//8//3//f/8//z//P/9//7//f/9//3//f/8//z//f/8//3//f/8//3//P/9//3//P/9//7//f/+//7//f/9//7//v/8//3//f/9//3//v/9//7//f/+//3//v/9//7//v/+//7//f/+//7//v/+/////v/+////AAD///7//v////7///////////////////////////////7////+////AAD//wAA//8AAP//AAD/////AAD//wAA//8AAAEAAQAAAP//AAABAAAAAAABAAAAAQABAAIAAAAAAAEAAAABAAEAAAABAAEAAQAAAAEAAAABAAEAAQABAAAAAQABAAEAAgABAAEAAQACAAEAAQABAAEAAQACAAEAAgABAAEAAgABAAEAAQACAAEAAQABAAEAAAAAAAEAAAAAAAAAAAD//wAA//8AAAAAAAABAAAAAAAAAP//AAAAAAAAAAAAAP//AAAAAP//AAAAAAAAAAAAAAAA//8AAP//AAD//wAA//8AAAAAAAAAAAAAAAAAAAEAAAAAAAAAAQABAAAAAAABAAAAAQABAAEAAQABAAAAAAAAAAEAAAABAAEAAQAAAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAIAAQABAAEAAQABAAIAAgACAAIAAgACAAEAAgABAAAAAQABAAEAAgABAAEAAQABAAIAAQACAAIAAgACAAIAAgACAAIAAwADAAMAAwAEAAQAAwAEAAQABAAEAAMABAAEAAUABAAEAAUABAAFAAQABQAEAAQABAAFAAQABAAEAAQABQAEAAUABAAFAAYABgAFAAUABQAEAAUABQAGAAYABgAGAAYABQAGAAcABwAGAAUABgAGAAYABgAGAAYABQAGAAYABgAGAAUABgAGAAYABgAHAAYABgAGAAcABwAGAAYABwAHAAcACAAHAAcABwAIAAcABwAIAAcABwAHAAYABwAHAAYABQAGAAYABQAEAAUABAAFAAUABAAFAAQABAAFAAQABQAEAAQABQAEAAUABAAFAAUABQAFAAUABQAGAAYABQAFAAUABAAFAAUABQAEAAQABQAEAAQABAAFAAQABAAEAAMABAADAAQABAAEAAMAAwADAAMABAADAAMAAwACAAMAAwAEAAQABAAEAAQABAADAAMABAADAAMAAwADAAQAAwAEAAMABAADAAMAAwAEAAMAAwAEAAMABAADAAMAAwADAAQAAwADAAIAAwACAAIABAADAAIAAgADAAIAAwACAAMAAgABAAIAAQABAAEAAQABAAAAAAAAAP//AAD//wAA//8AAP////8AAP//AAD///////8AAAAA//8AAP//////////////////AAD///////8AAP//AAAAAP//AAD//wAA////////AAD/////AAD////////////////+/////v////7//v////7//v/+/////v/+//7//v/+//3//v/9//7//f/9//7//v/9//z//f/9//z//P/8//v//P/7//v/+//8//z/+//8//z//f/8//v//P/8//z//P/7//z//P/8//z/+//7//v/+//8//z/+//8//z/+//8//v//P/8//v//P/9//z//P/8//z//P/8//3//P/8//3//f/9//z//f/9//z//f/9//3//v/9//z//f/9//3//f/9//3//f/+//7//f/9//7//v/9//7//f/+//7//f/+//7//v/+/////v/+//7///////7////+//7/////////////////////////////////////////////////AAD/////AAD///7////+/////v////7//v///////v/+/////v////7//f/+//3//f/9//3//v/9//3//P/9//z//P/8//z//P/8//z//P/7//z//P/8//z/+//8//v/+//8//v//P/8//z//P/8//z//f/8//3//f/9//3//f/9//7//f/9//7//f/9//7//f/+//7//f/9//7//v/9//7////+//7////+//7//v/+//7//v///////v///////v//////AAD/////AAD//wAA//8AAP//AAAAAAAAAAD//wAAAAAAAAAA//8AAAAAAQAAAAAA//8AAAAA//8AAP//AAD//wAA//8AAAAAAAD//wAA//8AAP//AAAAAAAA//8AAAEAAAABAAAAAAABAAEAAAAAAAEAAQACAAEAAQABAAEAAQABAAEAAQABAAAAAQACAAEAAgABAAEAAgACAAMAAwAEAAMAAwAEAAQABQAFAAQABAAEAAQABQAEAAQABQAEAAQABAAEAAQABAAEAAMABAADAAMABAADAAQABAADAAQABAAEAAQABAADAAQABAAEAAUABAAFAAUABAAFAAQABQAFAAUABQAEAAQABAAFAAQABAAFAAUABAAEAAUABAAFAAUABQAEAAQABQAFAAUABQAGAAUABgAGAAYABwAHAAcABwAHAAgABwAGAAcABwAHAAcABgAHAAYABwAHAAUABQAGAAUABQAFAAUABQAGAAUABQAFAAQABQAFAAUABAAFAAQABAAFAAQABAADAAQAAwAEAAQABAADAAMABAADAAMABAADAAQABAADAAMAAwACAAMAAgADAAIAAgACAAIAAQAAAAEAAQAAAAAAAQAAAP//AAABAAAA//8AAP//AAD//wAA//8AAP//AAD//wAAAAD//wAA//8AAP////8AAP//AAD//wAA/////wAA//////7////+///////+/////////wAA/////wAA//8AAP//AAAAAP//AAD//wAA//8AAP//AAAAAP//AAD//wAA//8AAP//AAD//////////////v///////v/+//7//v/+//3//v/+//7//f/+//7//v/+//3//v/9//7//f/9//7//f/8//3//f/8//3//P/9//3//f/9//z//P/8//z/+//7//z/+//7//z/+//6//v/+v/7//v/+//6//r/+v/6//z/+//7//v/+//6//r/+//7//v/+//7//v//P/7//z/+//8//v/+//7//z/+//8//z//P/8//v/+//8//z//P/9//z//P/9//7//f/9//3//f/9//7//v/+//7//v/9//7//v/9//7//v/+//3//v/+//7////+/////////////v/+//7////+//7//////wAA//8AAAAA//8AAP//AAD//wAAAAABAAAAAAAAAP//AAD//wAA//8AAP//AAD//wAA//8AAP////8AAAAA//8AAP////8AAP///////////////wAA//8AAP//AAD//wAAAAD//wAA//8AAAAAAAAAAAAA//8AAAEAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAEAAQABAAEAAAABAAEAAQAAAAEAAQACAAEAAQABAAIAAQABAAIAAQABAAEAAwACAAIAAQABAAEAAgABAAEAAgADAAIAAgACAAEAAQABAAAAAQABAAAA//8AAAAA//8AAAAAAAABAAEAAAAAAAEAAAAAAAEAAQABAAAAAQAAAP//AAABAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAEAAQABAAEAAQABAAEAAQAAAAEAAQAAAAEAAAABAAAAAAABAAEAAAAAAAEAAAAAAAAA//8AAP//AAABAAAA//8AAP//AAD//wAA////////AAAAAP//AAD//wAAAAD//wAAAAAAAP//AAD//wAA//8AAP//AAD//wAAAAD//////v///wAA//8AAP///////////////wAA//8AAP////8AAAAAAAAAAAAAAAAAAAAAAAD//wAAAAAAAAEAAAABAAAAAQACAAEAAAABAAEAAQABAAEAAQAAAAIAAQABAAEAAAABAAAAAQABAAEAAQAAAAAAAQAAAAAAAAD//wAAAAABAAEAAAAAAAAA//8AAP////8AAP///v/+/////v////7//v///////////wAA///9//3//f/+//3//v/+//3//v/+//3//v/+//7//f/+/////v/9//7//f/+//7//f/9//3//P/8//3//P/8//3//P/7///////7//r/+//+//7//P/6//r/+v/7//v/+//7//r/+//6//r/+v/7//r/+v/5//r/+f/7//v//P/9//3//P/6//v/+v/8//z//P/7//z//P/6//3//P/8//v//P/7//v/+//7//v//P/8//v//P/7//3//f/9//3//f//////////////AAD+//////8AAAEAAAABAAAAAAAAAAIAAAABAAIAAAACAAIAAQABAAAAAQABAAEAAQAAAAAAAQABAAAAAQAAAAEAAgAAAAAAAAD//wAAAQAAAAEAAQABAAAA//8BAAEA//8AAP7///8AAAAAAAD//wEAAAAAAP//AAAAAP//AAAAAAAA//8AAP///////wAA//8AAAEA////////////////AAD//wAAAAABAAAAAgACAAIAAQABAAEAAAAAAAAAAAAAAAAAAAAAAP//AAAAAP//AQAAAP//AgAAAAAAAQAAAAIAAQAAAAEAAQABAAMABAAFAAUAAwAEAAQAAgAEAAUABAADAAMAAgACAAMAAwADAAMABAABAAEAAwACAAIAAQABAAEAAQACAAMAAgABAAEAAgACAAMAAwAFAAIAAgACAAEAAQABAAEAAAD/////AAD//wAA/////wAAAAD//wAA/////wAA///+//3/+//7//v/+P/5//v/+//9//7//f/+//3//v/+//////////7//v////7//f/8/wIA/P/5//v/+f/6//r/+f/4//r/+v/4//j/+f/6//r/+v/5//n/+v/5//n/+f/4//r/+P/3//v/+P/6//r/+P/7//3/+//7//v/+v/7//v/+v/7//n/+//8//v/+//4//n/+v/8/wAAAgACAP3/9f9DAIAAYQAyAPT/7f8FACoAUgBCAAkA5v/j//3/FwATAAAA+P8DACgAawB2ABgAk/9v/5b/5P81AEQAKADR/4n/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MQAzACkAFgAJAAEA/f///woAFwAhACwANgAzACoAGAAEAPn/BwAoAEIASgA8ACEAEgARABYAGwAjACcAJQAmACkAKQArADAAMAAuACwANgBKAGMAcQBpAFkASwBGAEsAXQBzAHsAdABeAEIALQAmADEAPQBCADUAGwACAO7/5f/m/+7/+f/1/+j/2//S/8v/xP+8/7H/sf++/9b/6P/i/8j/ov+L/5X/tv/l/woAEQD2/8n/pP+g/73/5v8GAAcA8//g/9z/4//r/+r/3P/K/8H/x//Y/+z/9P/s/9b/vP+x/77/3v/+/wkAAADz/+r/5f/p//H/+v8JABoAKAAsACoAIgAZAA4AAgD//woAJQA4AD4ANQAiABQAEwAZACIAKgAqACkAJAAdABcAFQAdACQAHAAQAP3/8//6/wYAEAAOAAIA8P/f/9z/6P/+/xQAIwAdAAYA8P/t//3/FwAtADIAKwAhABwAHgAkAC0AMAAuACgAGwAQAAsADgAWABYAEgALAAMA///8//n/+v8AAAYABgABAPX/4v/a/+D/6f/z//r//P/8//f/6//e/9f/2P/c/+P/7//4//n/+f/3//D/6//t//b/AQALAA0ADQAOAA8ADQAKAAsADgATABoAIwAmACAAFgAJAP////8NACEAMQAwABsAAADw/+7/+v8QACAAHwAQAP7/8v/x//z/BgAIAAIA+P/z//n/BQAOAAwAAgD2/+v/7f/2/wIACAADAPb/6//p//T/BgAXAB0AFgAKAAAA/v/+/wIABwAJAAUAAQACAAkAEgAXABQACAD3/+r/7v/+/w0AFwAYABAAAwD+/wMAEgAjACYAHwALAPv/9P/4/wMACQAHAPz/8v/t//D/+f8BAAMA/f/1//D/8P/z//r//v/+//v/9//1//n///8EAAMA/f/1/+//8v/4//v//P/9//7///8CAAcADAAPABEADwAKAAUABQAMABQAGAATAAwABwAEAAUABwAOABYAGgAYAA8ABAD7//z/AgAMABYAGgAcABgAEQAIAAEAAQAHAAwADwAOAA0ADAAMAAoABAADAAMABwALAA0ADQAMAAoABQAAAPv/+v/9/wQACQAMAAoABQABAPz/+P/2//r///8CAAIAAAD//wAA///+//v/+f/3//r//v8BAAQAAwD///n/8f/r/+r/7//4//7/AAAAAPr/8f/p/+X/5f/o/+3/9f/5//n/8//s/+P/3f/d/+L/6//y//j/9//x/+r/4//e/9//4v/o/+//9P/4//b/7//n/+H/4f/l//H//v8IAAwACgAEAAAAAAADAAkAEAAVABcAGAAXABQAEAAMAAcABQAGAAoAEQATABIADgAHAAEAAQAGAA4AFAAWABMADwAMAAwADAAOABAADQAKAAkADAANAAwACgAEAP///f/+/wEAAwAFAAIA//////3//v8DAAYABAACAP///f/+/wAAAAAAAP3/+f/2//X/9v/3//b/9f/y//H/8v/z//T/9f/0//L/7//w//T/9//6//r/+f/2//T/8//0//f/+P/5//r/+f/3//X/9P/z//T/9//4//r//f/+//z/+f/3//X/9//7/wAAAwAEAAEA///9//v//f8CAAgACwAMAAwADAALAAsACwAMAA0ADgARABUAFwAXABQAEAAMAAwADgASABUAGAAWABMAEgARABEAEgATABMAEwATABIAEQAQAA4ADQAMAAoACQAJAAgABwAGAAMA///+//z//P/+//7//v/9//v/+P/3//b/9v/2//X/9P/z//P/8f/x//H/7//u/+v/6//s/+3/7//v/+//7f/s/+3/7f/v//D/8f/x//L/8f/w//D/7//u/+3/6//r/+z/7P/r/+n/6P/m/+T/5v/m/+f/6P/o/+n/6P/p/+r/6v/r/+z/7P/s/+3/7v/u/+//7//w//D/8P/x//L/9f/3//j/+f/5//r/+//9////AAACAAIAAwADAAQABQAFAAYABgAFAAYABgAGAAcABgAGAAcABwAIAAkACgAKAAgACQAIAAkACQAKAAoACAAHAAcABwAFAAYABQAEAAIAAQAAAAAAAAAAAAAA///+//7//v/+//7//v/+//7//v/9//7//f/+//3//P/9//z//P/8//v/+v/5//n/+v/6//r/+v/5//r/+f/5//j/+v/6//r/+//6//r/+f/6//n/+v/7//v/+v/7//z//P/9//z//f/8//3//f/+//7///8AAP////////7//////wAAAQABAAEAAQAAAAAAAQACAAIAAgADAAMABAAGAAYABwAGAAYABwAHAAkACQAKAAgACQAKAAkACwAKAAsACwALAAoACwALAAwADAALAAoACgAKAAkACgAJAAkACAAIAAcABgAFAAQABQAEAAUAAwACAAIAAgABAAEAAAAAAAAAAAAAAP//AAD////////+//7//f/+//7//v/9//3//P/9//z//P/7//v//P/7//r/+//6//n/+v/5//n/+f/5//j/9//3//f/9//3//j/+P/5//n/+f/5//n/+v/6//r/+//8//z//P/7//v//P/8//z//f/9//3//f/9//7//v/+//7//v//////////////AAD//wAA//8AAAEAAAAAAAAA//8AAP//AAD//wAAAQABAAAA//8AAP////8AAAAA//8AAP//AAD//wAA//8AAAAAAAAAAP//AAD//wAA///+//7//v/+//3//P/8//v/+//7//r/+f/6//r/+f/5//n/+P/4//f/9//3//j/9//3//f/9//3//b/9v/3//f/9//3//j/9//3//f/9//3//f/9//4//j/9//4//j/+f/4//n/+P/4//n/+P/5//n/+v/5//j/+P/6//r/+f/5//n/+f/6//r/+v/6//r/+v/5//r/+//6//v/+//6//v/+v/6//r/+//7//z//P/8//z//f/+//7////+//////8AAP//AAAAAAAAAAABAAEAAQACAAEAAQACAAEAAQABAAAAAgACAAIAAQABAAEAAQABAAEAAQABAAEAAAABAAEAAQABAAEAAAABAAAA//8AAP//AAD//wAA//8AAP//////////AAD//wAA//8AAP//AAD//wAA/////wAA///////////////////+//7//v/9//3//v/+//7//f////////////////8AAP////8AAAEAAQAAAAEAAAAAAAEAAgABAAIAAgABAAEAAQACAAEAAAABAAIAAQABAAIAAQABAAEAAgABAAIAAgADAAIAAgADAAIAAwACAAMABAADAAMABAADAAQAAwAEAAUABAAFAAQABAAEAAUABQAEAAQABAAEAAQABQAEAAQABAAFAAQABQAFAAQAAwAEAAQABQAFAAUABAAFAAUABAAEAAUABAADAAQAAwADAAQABAAEAAQABAAEAAUABAAFAAUABAAEAAUABQAFAAQABQAFAAYABgAGAAcABgAGAAYABQAGAAUABQAFAAUABgAFAAUABQAFAAUABQAGAAUABQAFAAQABAAFAAQABQAEAAQABAAEAAUABAAEAAQABAADAAQABQAEAAQABQAEAAUABQAFAAYABQAFAAQABQAFAAYABQAEAAUABQAFAAUABQAFAAUABQAFAAUABAAEAAQABAAEAAQABAAEAAQABAAEAAMAAwADAAMABAADAAQABAADAAQABAAEAAQAAwAEAAQABAAFAAUABQAEAAUABAADAAMABAADAAMABAAEAAMAAwACAAIAAwACAAIAAwACAAIAAwADAAMABAADAAQAAwAEAAMABAAEAAQABQAFAAUABQAEAAUABQAEAAQABQAGAAUABQAFAAYABQAFAAUABQAGAAUABQAEAAUABQAFAAUABAAFAAUABQAGAAYABgAGAAUABQAFAAUABQAFAAUABQAEAAUABQAFAAUABAAEAAUABAAFAAQABAAFAAQABQAEAAQABAADAAQABAADAAMAAwACAAMAAgACAAIAAQACAAIAAgACAAIAAQABAAEAAQABAAEAAQABAAIAAAAAAAEAAQAAAAEAAAAAAAAAAAAAAP//AAD//wAAAAD//wAA//8AAAAA//8AAP//AAAAAAAAAAD//wAAAQAAAAAAAQABAAAAAQABAAIAAQABAAIAAgABAAEAAQACAAIAAAAAAAEAAQABAAAAAAABAAEAAQAAAAEAAQAAAAAAAAAAAAEAAAABAAAAAQABAAEAAQABAAEAAQACAAEAAgADAAIAAgACAAMAAwADAAMAAQABAAIAAwADAAMAAwACAAMAAgADAAMAAwADAAMAAwADAAMAAwAEAAQAAwADAAMABAAEAAQABQAEAAQABAAEAAMABQAEAAQABQAEAAUABAAFAAUABQAFAAUABAAEAAQABAAEAAMABAADAAIAAwACAAMAAgACAAIAAQACAAEAAQABAAIAAQABAAIAAAABAAIAAQACAAIAAQACAAIAAwACAAIAAgACAAMAAgACAAIAAgABAAEAAQACAAEAAgABAAEAAQABAAEAAQABAAEAAQAAAAAAAQAAAAEAAQAAAAAAAAAAAAAAAQAAAAEAAQABAAEAAQACAAEAAQABAAAAAAABAAAAAQABAAEAAQABAAEAAgABAAEAAQABAAEAAAABAAAAAAAAAAAAAAD//wAAAQAAAP//AAAAAP//AAD//wAAAAAAAP//AAD////////////////+//7////+//3//v/9//3//f/9//3//P/8//z//P/6//n/+v/6//n/+v/5//r/+v/5//n/+v/5//n/+v/5//r/+f/5//n/+f/5//n/+v/5//n/+f/4//j/+P/3//f/+P/4//n/+P/4//j/+P/3//f/+P/4//j/+f/4//n/+P/4//n/+P/4//j/+P/4//j/+P/4//j/9//4//j/+P/4//f/9//4//f/+P/3//f/+f/4//n/+P/5//j/+f/5//r/+f/6//r/+v/7//v/+v/6//v/+v/8//v/+//8//3//P/8//z//P/9//3//f/8//z/+//8//z/+//8//v/+//8//v/+//8//z/+//7//z/+//7//v/+//8//v//P/8//z//P/8//z//P/8//v//P/8//z//P/8//v/+//7//v/+//6//v/+v/6//v/+f/5//r/+f/5//n/+v/6//n/+f/4//j/+P/3//n/9//3//j/+P/4//j/9//3//j/9//4//f/+P/2//f/+P/4//j/9//4//f/9//3//f/9//3//f/9//4//j/9//3//j/9//3//j/9//3//f/9v/3//b/9//4//f/9//4//j/+P/4//j/+P/4//f/9//4//j/+P/5//j/+P/5//j/9//4//j/9//4//j/+P/4//j/+P/4//j/9//4//f/+P/4//n/+P/4//n/+P/5//j/+f/5//n/+v/5//r/+f/5//r/+f/6//r/+v/6//r/+v/6//n/+v/5//n/+v/6//r/+v/6//n/+f/4//n/+v/6//n/+P/5//n/+f/5//n/+f/5//n/+f/5//n/+P/5//j/+P/5//j/+f/4//n/+f/4//j/+f/4//j/+P/3//j/+P/5//j/+f/4//j/+P/5//j/+P/4//j/+f/4//j/+f/4//n/+f/5//j/+P/5//j/+P/4//n/+P/4//n/+P/5//j/9//4//j/+P/5//j/9//4//j/+P/5//j/9//3//f/9//5//n/+f/5//r/+v/5//r/+v/6//r/+//6//v/+//8//z//P/9//3//P/8//7//f/9//3//v/+//7//////wAA//8AAP//AAD///////8AAP//AAD/////AAAAAAAA//8AAP//AAD//wAA//8AAP//AAD//wAA//8AAP////8AAP//AAD//wAA//8AAAAAAQAAAAAAAQABAAEAAQACAAIAAgADAAMABAAEAAQABQAGAAYABgAFAAcABgAGAAYABwAHAAYABwAHAAcABgAHAAYABwAHAAYABwAIAAcACAAIAAgACAAIAAkACAAIAAgACQAIAAkACQAJAAoACQAKAAoACgAJAAgACQAIAAkACAAJAAoACgAJAAkACQAJAAgACAAIAAkACQAJAAkACAAIAAgABwAHAAcABgAHAAYABwAHAAYABgAGAAYABQAGAAYABgAGAAUABgAGAAYABQAFAAUABQAFAAQABQAFAAUABQAEAAUABAAEAAUABAAFAAUABQAFAAQABQAEAAUABQAEAAQABQAFAAUABQAFAAUABAAFAAUABQAGAAUABQAFAAYABgAFAAUABQAGAAUABgAFAAQABgAGAAYABgAGAAcABgAHAAYABwAHAAcABwAIAAcABwAHAAYABwAHAAYABwAGAAgACAAHAAgABwAIAAkACAAIAAgACAAJAAkACQALAAoACQAKAAoACQAKAAoACgALAAoACwALAAoACgAKAAsACgALAAsACwAKAAoACwALAAoACgAMAAsACwALAAoACwALAAoACgALAAsACgAKAAsACgAJAAoACQAJAAkACAAHAAgABwAHAAcABgAGAAYABgAHAAcABwAHAAYABgAGAAUABgAHAAYABQAGAAYABgAFAAUABQAFAAYABgAGAAYABgAFAAUABgAFAAUABQAFAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAMABAAEAAQABQAEAAQABAAEAAUABQAEAAQABAAEAAQABAADAAMABAAEAAMABAADAAIAAwADAAIAAwADAAMAAgACAAMAAgACAAIAAwADAAIAAwADAAMAAwACAAMAAwADAAMAAgACAAIAAwACAAIAAgACAAMAAgADAAIAAgACAAEAAQACAAEAAQAAAAAAAQABAAEAAAAAAP////8AAAAA//8AAP//AAD//wAA/////wAA//8AAP//AAD//wAA//8AAP//AAD//////////wAA/////wAA/////wAA//8AAP////////////8AAP//AAD//wAA//8AAAAA//8AAP//AAD//wAA//8AAP//AAAAAAAA//8AAP//AAAAAP//AAABAAAA//8AAAEAAAAAAAEAAQACAAEAAAABAAEAAAAAAAEAAQABAAEAAQAAAAAAAQAAAAEAAQABAAIAAQABAAIAAQAAAAEAAQAAAAAAAAAAAAAA//8AAAAAAAABAAEAAQABAAIAAQACAAEAAgACAAMAAwADAAQAAwAEAAQABAAEAAQABQAFAAUABgAFAAUABgAGAAYABgAHAAYACAAHAAgABwAHAAgABwAHAAYACAAIAAgACQAIAAgACQAHAAgACQAIAAgACAAHAAcACAAIAAgACAAJAAkACAAIAAgABwAIAAgABwAHAAcABwAIAAcACAAHAAcABwAHAAYABgAGAAUABQAFAAUABQAEAAUAAwADAAIAAgACAAIAAwACAAIAAgACAAIAAwADAAIAAgADAAMAAwADAAIAAwADAAIAAQACAAIAAgACAAEAAQABAAIAAQABAAEAAQACAAEAAQACAAAAAgACAAEAAgACAAIAAwACAAIAAgACAAIAAwADAAIAAgACAAMAAgACAAEAAgACAAMAAwABAAIAAwADAAIAAwADAAMAAwADAAMAAwAEAAMAAwAEAAMAAwACAAIAAgACAAMAAwACAAIAAwACAAMAAgADAAIAAgADAAIAAQACAAIAAgACAAEAAQACAAIAAQABAAIAAQABAAEAAgABAAIAAQAAAAAA//8BAAAAAAAAAAAAAAD//wAAAAD//wAA///////////////////////////////////+/////////////v////7//v/+/////v/9//7//f/9//3//f/8//z//P/9//v/+//8//v//P/8//v//P/7//v/+//6//v/+v/7//r/+//7//v/+v/6//r/+v/7//v/+v/6//r/+v/6//r/+v/6//r/+v/5//r/+f/6//r/+//6//n/+f/5//j/+P/4//n/+f/4//j/+P/4//j/9//4//j/9//3//f/+P/3//b/9//2//f/9//3//b/9v/3//f/9//3//b/9//2//b/9//2//b/9//2//b/9v/1//X/9v/2//b/9v/1//b/9f/2//b/9f/1//X/9v/1//b/9f/1//X/9f/2//X/9f/1//X/9P/0//X/9f/0//T/9f/1//X/9P/1//T/9P/0//X/9f/1//X/9P/0//T/9f/2//X/9v/2//X/9v/2//X/9v/2//b/9//2//b/9v/2//f/9v/3//b/9//3//f/9//3//f/9//3//f/+P/4//j/+P/3//j/9//4//n/+P/4//n/+P/5//n/+P/5//j/+P/5//n/+P/5//j/+f/5//j/+P/4//n/+f/5//n/+P/5//j/+P/5//n/+f/5//n/+v/6//r/+v/7//z/+//7//z//P/7//3//P/8//3//f/9//3//f/9//7//v/+//7//v////7//v/+//7//v////7//v////7///8AAP//////////AAD//wAAAAAAAAAA//8AAP//AAAAAP//AAD//wAA//8AAP//AAAAAP//AAAAAAAAAAAAAAAAAAABAAAAAQAAAAEAAQAAAAEAAQACAAIAAQACAAEAAgACAAIAAgACAAIAAgACAAIAAwACAAIAAgACAAMAAwADAAMABAADAAQABAAEAAQAAwAEAAQABQAFAAUABQAFAAUABQAFAAYABgAGAAUABQAFAAUABQAEAAQABAAEAAQABQAEAAUABAAFAAQAAwADAAQABAADAAQAAwADAAMAAwACAAMAAgADAAIAAwACAAMAAwACAAIAAgACAAIAAgACAAIAAgABAAEAAgABAAEAAQACAAEAAgABAAEAAAABAAEAAAABAAEAAQAAAAEAAQAAAAEAAQACAAEAAgADAAIAAgACAAMAAwADAAMABAADAAQAAwAEAAUABAAEAAQABAAEAAUABAAEAAQABQAFAAYABQAFAAYABQAGAAUABQAGAAYABgAFAAYABQAFAAYABgAGAAUABQAGAAUABQAFAAQABAAFAAUABAAFAAUABQADAAMABAADAAQAAwADAAMAAwACAAEAAgACAAEAAgACAAIAAQABAAEAAQABAAEAAQAAAAAAAQABAAAA//8AAAAAAAD//wAAAAAAAAAA//8AAP//AAD//wAA/////wAA//8AAP//AAD//wAA/////wAA//8AAP//AAD/////AAD//wAA/////wAA//8AAP////8AAP//AAD//wAA//8AAAAAAAAAAP//AAD/////AAD//wAA///+//////////////////7////+/////v/+/////v////7//v////7///////3//v/9//7////+//7//v/+//3//f/8//3//P/8//z//P/8//z/+//8//v/+//7//v/+v/6//r/+v/8//r/+//7//r/+v/7//v/+//8//v//P/7//z//P/7//z//f/9//z//P/9//3//f/9//z//P/9//7//f/9//7//v/+//7//f/+//7//v/+//7////+//7////+/////v/+//7/AAD///7/AAD///////8AAAAA///+///////////////+//7////+//7//v/+//7//f/+/////v/9//7//v/+//7//v/+/////v/+/////v///////////////////wAA//8AAP//AAD//wAA//8AAP////8AAAEAAAAAAAAAAQABAAIAAQABAAIAAgACAAMAAwACAAMAAwADAAMAAwAEAAMABAADAAQAAwAFAAUABQAFAAQABAAFAAQABQAEAAQABQAFAAYABQAGAAYABgAGAAYABgAGAAYABwAHAAYABgAGAAUABgAGAAYABgAGAAYABgAGAAUABgAGAAcABgAFAAYABgAGAAUABgAFAAYABQAFAAUABQAFAAUABQAFAAUABQAEAAQABAADAAUABAADAAQAAwADAAMAAwACAAMAAwACAAIAAgACAAIAAQACAAIAAQABAAAAAAABAAAAAAD//wAA///+///////+//7//v/+//7//f/9//z/+//8//z/+//8//v/+//7//r/+//6//r/+f/5//n/+v/5//j/+P/4//f/+P/3//f/9//2//b/9//2//X/9v/2//X/9f/1//T/9f/1//X/9f/0//X/9P/0//T/9P/1//X/9P/0//b/9f/1//X/9f/1//X/9f/1//X/9f/2//b/9f/1//X/9f/2//X/9v/2//b/9v/2//b/9v/2//b/9f/2//b/9f/2//b/9//1//b/9v/2//b/9v/2//b/9//2//b/9//2//b/9//2//b/9v/2//b/9v/2//X/9f/1//b/9v/2//X/9f/1//X/9v/1//X/9f/1//b/9f/0//X/9f/0//X/9P/0//X/9P/1//T/9P/0//T/9f/1//T/9P/0//X/9P/0//T/9P/0//T/9f/0//T/9f/1//X/9f/1//X/9v/1//b/9f/1//b/9v/3//b/9v/3//f/9v/2//b/9//3//f/9v/3//f/+P/4//f/+P/4//j/+P/4//n/+P/5//n/+v/5//n/+v/6//r/+v/7//z/+//8//v//P/8//3//f/9//7//f/9//7//v////7//////////////wAA//8AAAAA//8AAAAA//8AAAAAAAABAAAAAAABAAAAAQAAAAEAAQABAAEAAgABAAEAAgABAAIAAQABAAIAAQACAAIAAgACAAIAAwACAAIAAwACAAMAAgADAAIAAwACAAMAAgADAAMAAwADAAMAAwADAAQAAwAEAAQABAADAAQABAAFAAQABQAGAAYABgAGAAcABgAHAAcABgAFAAgABQAIAA0ADwAOAA0ADwANAA0ADQANAAwADAALAAoACgAJAAgACQAIAAgABwAHAAcABgAGAAUABQAEAAUABQAEAAUABAAFAAQABAAEAAQABAAEAAUABAADAAQAAwAEAAMAAwADAAMAAgADAAIAAwACAAEAAQABAAEAAgABAAAAAQABAAAAAQABAAAAAQAAAAEAAAAAAAEAAQAAAAAAAQAAAAAAAAAAAAAA//8AAP//AAD//wAA//8AAP//AAD//wAA//8AAP//////////AAD///7//////wAA///////////////////+//////////////////////////7//////////////wAA//8AAP//AAD//wAA//8AAP//AAD//wAA//8AAP////8AAP//AAD//wAA//8AAP//AAD//wAA//8AAP//AAD//wAA//8AAP//AAD/////AAD//wAA//8AAP//AAD//wAA//8AAP//AAD//wAA//8AAP//AAD//wAAAAD//wAA//8AAP//AAD//wAA//8AAP//AAD//wAA//8AAP//AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=';

function learn(pinyin) {
  const tile = t => `<button data-say="${t}">${pinyin ? t : t + t.toLowerCase()}</button>`;
  const rows = (groups, names) => groups.map((row, i) => `<div class="tr-group">
    ${names ? '<b>' + names[i] + '</b>' : ''}${row.split(' ').map(tile).join('')}</div>`).join('');
  const contents = pinyin ? `<section><h3>声母 · 23 个</h3>${rows(initials)}</section>
    <section><h3>韵母 · 24 个</h3>${rows(finals, finalNames)}</section>`
    : `<button data-repeat><strong>Aa</strong>点这里再听一次</button>
       <div class="tr-letters">${letters.map(tile).join('')}</div>`;
  screen(`${header(pinyin ? '拼音学习' : '英语字母')}
    <div class="tr-wall ${pinyin ? 'tr-pinyin' : ''}">${contents}</div>
    <div class="tr-controls"><button data-auto class="primary">顺序朗读</button>
    <span></span></div>`, 'tr-learn');
  const tiles = all('[data-say]');
  const auto = $('[data-auto]');
  let index = -1, reading = false, timer, retry, clip;

  function status() {
    auto.textContent = reading ? '暂停朗读' : '顺序朗读';
    $('.tr-controls span').textContent = !sound() ? '请打开音效后再听读音'
      : reading ? '点任意卡片，停下来单独听' : '点一点，听一听';
  }
  function releaseClip() {
    retry?.abort();
    retry = null;
    if (clip) URL.revokeObjectURL(clip);
    clip = null;
  }
  function halt() {
    reading = false;
    clearTimeout(timer);
    stop();
    releaseClip();
    status();
  }
  function say(i) {
    releaseClip();
    if (index !== -1) tiles[index].classList.remove('tr-lit');
    index = i;
    const btn = tiles[i], letter = btn.dataset.say;
    btn.classList.add('tr-lit');
    if (!pinyin) $('[data-repeat] strong').textContent = btn.textContent;
    if (reading) btn.scrollIntoView({block: 'nearest', behavior: 'smooth'});
    if (!sound()) return;
    const file = pinyin ? 'pinyin_' + letter.replace('ü', 'v') : 'letter_' + letter.toLowerCase();
    const url = './raw/' + file + '.wav';
    function ended() {
      releaseClip();
      if (!reading) return;
      if (index === tiles.length - 1) halt();
      else timer = setTimeout(() => say(index + 1), 520);
    }
    function failed() {
      halt();
      toast('读音暂时不可用，请联网后重试');
    }
    // Retry a failed media range request once as a whole WAV. A later tap,
    // pause or navigation invalidates the pending download.
    async function retryWholeClip() {
      const request = retry = new AbortController();
      const timeout = setTimeout(() => request.abort(), 6000);
      try {
        const response = await fetch(url, {cache:'reload', signal:request.signal});
        if (!response.ok) throw Error(url);
        const blob = await response.blob();
        if (retry !== request) return;
        clip = URL.createObjectURL(blob);
        play(clip, ended, failed);
      } catch {
        if (retry === request) failed();
      } finally {
        clearTimeout(timeout);
      }
    }
    // Use a Blob URL so WebView does not treat the first letter as a network request.
    if (!pinyin && i === 0 && !initialLetterAudio.startsWith('__')) {
      const bytes = Uint8Array.from(atob(initialLetterAudio), c => c.charCodeAt(0));
      clip = URL.createObjectURL(new Blob([bytes], {type:'audio/wav'}));
    }
    play(clip || url, ended, retryWholeClip);
  }

  tiles.forEach((tile, i) => tile.onclick = () => { halt(); say(i); });
  if (!pinyin) $('[data-repeat]').onclick = () => { halt(); say(Math.max(0, index)); };
  auto.onclick = () => {
    if (!sound()) return toast('请先打开音效');
    if (reading) return halt();
    reading = true;
    status();
    say((index + 1) % tiles.length);
  };
  function visibility() {
    if (document.hidden) halt();
  }
  configureHeader(home, halt);
  document.addEventListener('visibilitychange', visibility);
  cleanup = () => {
    document.removeEventListener('visibilitychange', visibility);
    clearTimeout(timer);
    reading = false;
    stop();
    releaseClip();
  };
  status();
}

let cleanup;
export function training(mode, count = 1) {
  onLeave(() => {
    if (cleanup) cleanup();
    cleanup = null;
  });
  if (mode === 'records') records('numbers');
  else if (mode === 'pinyin' || mode === 'alphabet') learn(mode === 'pinyin');
  else choose(mode, count);
}
