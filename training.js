import {root, home, onLeave, onBack, get, set, sound, toast, play, stop} from './common.js?v=faf8eae616ce';
import {shapes, shapeBoard, shuffle} from './shapes.js?v=faf8eae616ce';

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
    if (sound()) cue('button');
    else stop();
    if (soundChanged) soundChanged();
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
  let index = -1, reading = false, timer;

  function status() {
    auto.textContent = reading ? '暂停朗读' : '顺序朗读';
    $('.tr-controls span').textContent = !sound() ? '请打开音效后再听读音'
      : reading ? '点任意卡片，停下来单独听' : '点一点，听一听';
  }
  function halt() {
    reading = false;
    clearTimeout(timer);
    stop();
    status();
  }
  function say(i) {
    if (index !== -1) tiles[index].classList.remove('tr-lit');
    index = i;
    const btn = tiles[i], letter = btn.dataset.say;
    btn.classList.add('tr-lit');
    if (!pinyin) $('[data-repeat] strong').textContent = btn.textContent;
    if (reading) btn.scrollIntoView({block: 'nearest', behavior: 'smooth'});
    if (!sound()) return;
    const file = pinyin ? 'pinyin_' + letter.replace('ü', 'v') : 'letter_' + letter.toLowerCase();
    play('./raw/' + file + '.wav', () => {
      if (!reading) return;
      if (index === tiles.length - 1) halt();
      else timer = setTimeout(() => say(index + 1), 520);
    }, () => { halt(); toast('读音暂时不可用，请联网后重试'); });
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
