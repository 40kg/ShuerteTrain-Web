import {root, home, onLeave, onBack, get, set, sound, play, stop, esc, toast} from './common.js?v=7d2cd3e1f178'
import {prepareModel, recognize} from './voice.js?v=7d2cd3e1f178'
import {viewDelta} from './orientation.js?v=7d2cd3e1f178'

const booksPath = './assets/english/books/'
const loops = {POEM: '整本循环', LINE: '单句循环', ALL: '全部循环', SELECTED: '选中循环'}
const steps = [...'学读选拆拼写']
const one = selector => root.querySelector(selector)
const all = selector => [...root.querySelectorAll(selector)]
const backButton = '<button class="en-back">‹ 首页</button>'
const audioError = () => toast('这段录音暂时无法播放，请联网后再试')

async function readLines(path) {
  const response = await fetch(path)
  if (!response.ok) throw Error(path)
  return (await response.text()).split('\n').map(line => line.trim()).filter(line => line && !line.startsWith('#'))
}

export async function english(mode) {
  const books = mode === 'books'
  let left = false
  onLeave(() => { left = true })
  root.innerHTML = `<section class="en-shell"><header>${backButton}<h2>正在打开${books ? '书架' : '词表'}…</h2></header></section>`
  one('.en-back').onclick = home
  let lines
  try {
    lines = await readLines(books ? booksPath + 'series.txt' : './assets/english/words/g1a.txt')
  } catch {
    if (!left) {
      one('h2').textContent = '暂时打不开，请检查网络'
      const retry = document.createElement('button')
      retry.textContent = '重新加载'
      retry.onclick = () => english(mode)
      one('header').append(retry)
    }
    return
  }
  if (left) return
  if (books) bookshelf(lines)
  else quest(lines)
}

// Use the same series catalog, JPEG illustrations and word timings as the Android reader.
function parseBook(lines) {
  const pages = [], segments = []
  for (const line of lines) {
    const key = line.split(' ')[0]
    const text = line.slice(key.length).trim()
    if (key === 'cover' || key === 'page') pages.push({image: text, indexes: []})
    if (key === 'title' || key === 'line') {
      if (!pages.length) pages.push({image: '', indexes: []})
      const [en, zh] = text.split('|').map(s => s.trim())
      pages[pages.length - 1].indexes.push(segments.length)
      segments.push({words: en.split(/\s+/), zh, page: pages.length - 1})
    }
    if (key === 'words') {
      segments[segments.length - 1].times = text.split(/\s+/).map(pair => pair.split('-').map(Number))
    }
  }
  if (!segments.length || pages.some(p => !p.indexes.length)) throw Error('书页不完整')
  return {pages, segments}
}

function bookshelf(lines) {
  const series = []
  for (const line of lines) {
    const [, type, id, text] = line.match(/^(series|book)\s+(\S+)\s+(.+)$/) || []
    if (type === 'series') series.push({id, title: text, books: []})
    if (type === 'book') {
      const [label, en, zh] = text.split('|').map(s => s.trim())
      const group = series[series.length - 1]
      group.books.push({key: group.id + '/' + id, label, en, zh})
    }
  }
  const chosen = new Set(get('book_selected', []))
  let group = series[0], current, index = 0, loop = get('book_mode', 'POEM')
  if (!Object.keys(loops).includes(loop)) loop = 'POEM'
  let chinese = get('book_chinese', true), reading = false, timer, frame, clip, revision = 0

  function halt() {
    revision++
    reading = false
    clearTimeout(timer)
    cancelAnimationFrame(frame)
    stop()
    if (clip) URL.revokeObjectURL(clip)
    clip = null
  }
  function background() {
    if (!document.hidden) return
    halt()
    if (one('.en-reader')) mark()
  }
  onLeave(() => {
    halt()
    document.removeEventListener('visibilitychange', background)
  })
  document.addEventListener('visibilitychange', background)

  function shelf() {
    halt()
    onBack(home)
    const chooseSeries = series.length > 1 ? `<select aria-label="选择系列">${series.map(s =>
      `<option ${s === group ? 'selected' : ''}>${esc(s.title)}</option>`).join('')}</select>` : ''
    root.innerHTML = `<section class="en-shell">
      <header>${backButton}<h2>${esc(group.title)}</h2><b>${group.books.length} 册</b></header>
      ${chooseSeries}
      <div class="en-shelf">${group.books.map(book => `
        <button class="en-cover">
          <img loading="lazy" src="${booksPath + esc(book.key)}/cover.jpg" alt="">
          <span>${esc(book.label)}</span><b>${esc(book.en)}</b><small>${esc(book.zh)}</small>
        </button>`).join('')}
      </div>
    </section>`
    one('.en-back').onclick = home
    if (chooseSeries) one('select').onchange = e => {
      group = series[e.target.selectedIndex]
      shelf()
    }
    all('.en-cover').forEach((btn, i) => {
      btn.onclick = () => open(group.books[i])
      btn.querySelector('img').onerror = e => { e.target.hidden = true }
      if (group.books[i] === current) btn.scrollIntoView({block: 'nearest'})
    })
  }

  async function open(book, resume = false) {
    halt()
    const token = revision
    if (!book.pages) {
      const busy = one('.en-shell')
      busy.setAttribute('aria-busy', 'true')
      try {
        Object.assign(book, parseBook(await readLines(booksPath + book.key + '.txt')))
      } catch {
        if (revision === token) {
          if (one('.en-reader')) mark()
          toast('暂时打不开这本书，请联网后再试')
        }
        return
      } finally {
        if (token === revision) busy.removeAttribute('aria-busy')
      }
      if (token !== revision) return
    }
    if (book !== current) index = 0
    current = book
    onBack(shelf)
    root.innerHTML = `<section class="en-shell en-reader">
      <header><button class="en-back">‹ 书架</button><h2>${esc(book.en)}</h2><b></b></header>
      <div class="en-body">
        <nav class="en-list" aria-label="绘本目录"></nav>
        <div class="en-stage">
          <div class="en-sheet"></div>
          <div class="en-controls">
            <button class="en-prev">上一页</button><button class="en-play primary">播放</button>
            <button class="en-next">下一页</button><button class="en-loop"></button><button class="en-zh"></button>
          </div>
          <p class="en-note"></p>
        </div>
      </div>
    </section>`
    one('.en-back').onclick = shelf
    one('.en-prev').onclick = () => turn(-1)
    one('.en-next').onclick = () => turn(1)
    one('.en-play').onclick = () => {
      if (reading) {
        halt()
        mark()
      } else if (loop === 'SELECTED' && !chosen.has(book.key)) {
        const next = nextChosen()
        if (next) open(next, true)
        else toast('请先勾选要循环的绘本')
      } else read()
    }
    one('.en-loop').onclick = () => {
      const order = Object.keys(loops)
      loop = order[(order.indexOf(loop) + 1) % order.length]
      set('book_mode', loop)
      renderList()
      controls()
    }
    one('.en-zh').onclick = () => {
      chinese = !chinese
      set('book_chinese', chinese)
      controls()
    }
    let start
    const sheet = one('.en-sheet')
    sheet.ontouchstart = e => { start = e.touches.length === 1 && e.touches[0] }
    sheet.ontouchcancel = () => { start = null }
    sheet.ontouchend = e => {
      if (!start) return
      const end = e.changedTouches[0]
      const [dx, dy] = viewDelta(end.clientX - start.clientX, end.clientY - start.clientY)
      if (Math.abs(dx) > Math.max(45, 1.4 * Math.abs(dy))) {
        if (e.cancelable) e.preventDefault()
        turn(dx > 0 ? -1 : 1)
      }
      start = null
    }
    renderList()
    showPage()
    if (resume) read()
  }

  function renderList() {
    const list = one('.en-list')
    list.innerHTML = group.books.map(book => `<div class="en-book ${book === current ? 'en-here' : ''}">
      <button><b>${esc(book.label)}</b><small>${esc(book.en)}</small></button>
      ${loop === 'SELECTED' ? `<input type="checkbox" aria-label="选择 ${esc(book.label)}" ${chosen.has(book.key) ? 'checked' : ''}>` : ''}
    </div>`).join('')
    all('.en-book').forEach((item, i) => {
      const book = group.books[i]
      item.querySelector('button').onclick = () => { if (current !== book) open(book, reading) }
      if (loop === 'SELECTED') item.querySelector('input').onchange = e => {
        if (e.target.checked) chosen.add(book.key)
        else chosen.delete(book.key)
        set('book_selected', [...chosen])
        controls()
      }
    })
    one('.en-here').scrollIntoView({block: 'nearest', inline: 'nearest'})
  }

  function turn(delta) {
    const page = current.pages[current.segments[index].page + delta]
    if (!page) return
    const resume = reading
    halt()
    index = page.indexes[0]
    showPage()
    if (resume) read()
  }

  function showPage() {
    const number = current.segments[index].page
    const page = current.pages[number]
    const img = page.image ? `<img src="${booksPath + esc(current.key)}/${esc(page.image)}.jpg" alt="${number ? '第 ' + number + ' 页' : '封面'}">` : ''
    one('.en-sheet').innerHTML = `
      <button class="en-illustration" aria-label="朗读本页">${img}</button>
      <div class="en-lines">${page.indexes.map(i => {
        const s = current.segments[i]
        return `<div class="en-line" data-index="${i}">
          <button class="en-say" aria-label="朗读第 ${i + 1} 句">♪</button>
          ${s.words.map((word, w) => `<button class="en-word" data-word="${w}">${esc(word)}</button>`).join(' ')}
          <small>${esc(s.zh)}</small>
        </div>`
      }).join('')}</div>`
    const image = one('.en-illustration img')
    if (image) image.onerror = () => { image.parentElement.textContent = '点击听本页朗读' }
    one('.en-illustration').onclick = () => read(page.indexes[0])
    all('.en-line').forEach(line => {
      line.onclick = e => read(+line.dataset.index, e.target.dataset.word === undefined ? -1 : +e.target.dataset.word)
    })
    one('.en-prev').disabled = number === 0
    one('.en-next').disabled = number === current.pages.length - 1
    one('header b').textContent = number ? `${number} / ${current.pages.length - 1}` : '封面'
    mark()
  }

  function controls() {
    const count = group.books.filter(book => chosen.has(book.key)).length
    one('.en-play').textContent = reading ? '暂停' : '播放'
    one('.en-zh').textContent = chinese ? '隐藏中文' : '显示中文'
    one('.en-lines').classList.toggle('en-hide-zh', !chinese)
    one('.en-loop').textContent = loops[loop] + (loop === 'SELECTED' ? ' ' + count : '')
    one('.en-note').textContent = loop === 'SELECTED' && !count ? '勾选书名旁的方框，选择要反复听的绘本' :
      '左右滑动翻页，点单词听发音，点插图朗读本页'
  }

  function mark() {
    controls()
    all('.en-line').forEach(el => el.classList.toggle('en-active', +el.dataset.index === index))
    all('.en-word').forEach(el => { el.className = 'en-word' })
  }

  function nextChosen() {
    const books = group.books, start = books.indexOf(current)
    for (let step = 1; step <= books.length; step++) {
      const book = books[(start + step) % books.length]
      if (loop === 'ALL' || chosen.has(book.key)) return book
    }
  }

  function advance() {
    const old = current.segments[index].page
    if (loop === 'LINE') {
      timer = setTimeout(read, 1500)
      return
    }
    if ((loop === 'SELECTED' && !chosen.has(current.key)) || index + 1 === current.segments.length) {
      const next = loop === 'ALL' || loop === 'SELECTED' ? nextChosen() : current
      if (!next) {
        halt()
        mark()
        return
      }
      timer = setTimeout(() => {
        index = 0
        open(next, true)
      }, 2000)
      return
    }
    index++
    const turned = current.segments[index].page !== old
    if (turned) showPage()
    else mark()
    timer = setTimeout(read, turned ? 1200 : 700)
  }

  async function read(line = index, word = -1) {
    halt()
    index = line
    const token = revision, segment = current.segments[index]
    const times = segment.times
    if (!times) {
      mark()
      toast('本句暂无录音')
      return
    }
    reading = word === -1
    mark()
    const buttons = all('.en-active .en-word')
    const finish = () => {
      if (revision !== token) return
      cancelAnimationFrame(frame)
      if (reading) advance()
      else {
        halt()
        mark()
      }
    }
    const fail = () => {
      if (revision !== token) return
      halt()
      mark()
      audioError()
    }
    const src = booksPath + current.key + '/' + String(index).padStart(2, '0') + '.m4a'
    // Blob URLs also allow seeking on development servers and offline caches
    // that return the complete M4A instead of HTTP range responses.
    if (word >= 0) {
      buttons[word].classList.add('en-speaking')
      try {
        const response = await fetch(src)
        if (!response.ok) return fail()
        const data = await response.blob()
        if (revision !== token) return
        clip = URL.createObjectURL(data)
      } catch { return fail() }
    }
    const audio = play(clip || src, finish, fail)
    if (word >= 0) {
      audio.currentTime = Math.max(0, times[word][0] - .04)
    }
    let last = -1
    const tick = () => {
      if (revision !== token) return
      const now = audio.currentTime
      if (word >= 0) {
        if (now >= times[word][1] + .06) return finish()
      } else {
        const next = times.findIndex(([start]) => start > now)
        const at = next < 0 ? times.length - 1 : next - 1
        if (last !== at) {
          last = at
          buttons.forEach((btn, i) => {
            btn.classList.toggle('en-read', i <= at)
            btn.classList.toggle('en-speaking', i === at)
          })
        }
      }
      frame = requestAnimationFrame(tick)
    }
    tick()
  }
  shelf()
}

function shuffled(values) {
  const result = [...values]
  for (let i = result.length - 1; i > 0; --i) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  if (result.every((v, i) => v === values[i])) result.push(result.shift())
  return result
}

function parseWords(lines) {
  let id, title, unit
  const words = []
  for (const line of lines) {
    const [key, text, meaning, ipa, syllables, split, chunks, memo, clip, spell] = line.split('\t')
    if (key === 'book') {
      id = text
      title = meaning
    } else if (key === 'unit') unit = meaning
    else if (key === 'word') {
      let color = 0
      const colors = []
      for (const token of chunks.split(' ')) {
        if (token === '_') continue
        const [letters, sound] = token.split('/')
        const muted = (token.match(/\/([\d,]+)$/)?.[1] || '').split(',')
        for (let k = 0; k < letters.length; k++) {
          colors.push(sound === '-' || muted.includes(String(k)) ? 'en-mute' : 'en-color-' + color)
        }
        if (sound !== '-') color = 1 - color
      }
      words.push({text, meaning, ipa, syllables, split, memo, clip, spell, unit, colors})
    }
  }
  return {id, title, words}
}

function quest(lines) {
  const {id, title, words} = parseWords(lines)
  const mastered = new Set(get(id + '.mastered', []))
  let index = get(id + '.index', 0), word, step, done, timer, passed, cancelMic, keyInput
  const effect = new Audio()
  const cue = name => {
    if (!sound()) return
    effect.src = './raw/sound_' + name + '.wav'
    effect.play().catch(() => {})
  }
  const hear = () => {
    if (!document.hidden) play('./assets/' + word.clip, undefined, audioError)
  }
  const cleanup = () => {
    clearTimeout(timer)
    stop()
    effect.pause()
    if (cancelMic) cancelMic()
    cancelMic = keyInput = null
  }
  const background = () => {
    if (!document.hidden) return
    stop()
    effect.pause()
    if (cancelMic) cancelMic()
  }
  const keyboard = e => {
    if (!keyInput || e.ctrlKey || e.metaKey || e.altKey) return
    if (e.key === 'Backspace' || /^[a-z]$/i.test(e.key)) {
      e.preventDefault()
      keyInput(e.key.toLowerCase())
    }
  }
  onLeave(() => {
    cleanup()
    document.removeEventListener('visibilitychange', background)
    document.removeEventListener('keydown', keyboard)
  })
  document.addEventListener('visibilitychange', background)
  document.addEventListener('keydown', keyboard)
  Promise.resolve(prepareModel()).catch(() => {})
  root.innerHTML = `<section class="en-shell en-quest">
    <header>${backButton}<h2>单词闯关</h2><small>${esc(title)}</small></header>
    <div class="en-body">
      <nav class="en-list" aria-label="单词表"></nav>
      <div class="en-stage">
        <div class="en-steps"></div>
        <div class="en-sheet">
          <div class="en-content"></div>
          <p class="en-note" aria-live="polite"></p>
        </div>
        <div class="en-foot">
          <button class="en-prev">‹ 上一个词</button>
          <button class="en-next primary"></button>
          <small></small>
        </div>
      </div>
    </div>
  </section>`
  one('.en-back').onclick = home
  one('.en-prev').onclick = () => openWord(index - 1)
  one('.en-next').onclick = () => {
    if (step === 0) done.add(0)
    if (step === 5) openWord(index + 1)
    else openStep(step + 1)
  }
  const card = one('.en-content'), note = text => { one('.en-note').textContent = text }

  function renderList() {
    one('.en-list').innerHTML = words.map((w, i) => {
      const start = !i || words[i - 1].unit !== w.unit
      const got = mastered.has(w.text)
      return `${start ? '<b>' + esc(w.unit) + '</b>' : ''}
        <button class="${i === index ? 'primary' : got ? 'en-correct' : ''}">${got ? '✓ ' : ''}${esc(w.text)}</button>`
    }).join('')
    all('.en-list button').forEach((btn, i) => { btn.onclick = () => openWord(i) })
    one('.en-list .primary').scrollIntoView({block: 'nearest', inline: 'center'})
    one('.en-foot small').textContent = `${index + 1} / ${words.length} · 已掌握 ${words.filter(w => mastered.has(w.text)).length} 个`
  }

  function renderSteps() {
    one('.en-steps').innerHTML = steps.map((name, i) => `
      <button class="${i === step ? 'primary' : done.has(i) ? 'en-correct' : ''}" ${i === step ? 'aria-current="step"' : ''}>
      ${done.has(i) && i !== step ? '✓ ' : ''}${name}</button>`).join('')
    all('.en-steps button').forEach((btn, i) => { btn.onclick = () => openStep(i) })
    one('.en-prev').disabled = index <= 0
    one('.en-next').disabled = step === 5 && index === words.length - 1
    one('.en-next').textContent = step === 5 ? '下一个词 ›' : '下一步 ›'
  }

  function openWord(i) {
    index = words[i] ? i : 0
    word = words[index]
    done = new Set()
    set(id + '.index', index)
    renderList()
    openStep(0)
  }

  function openStep(i) {
    cleanup()
    step = i
    passed = false
    renderSteps()
    note('')
    const title = i < 3 ? bigWord() : `<b class="en-meaning">${esc(word.meaning)}</b>`
    card.innerHTML = `${title}
      <div class="en-row en-ipa"><span>[${esc(word.ipa)}]</span><button class="en-hear">♪ 听读音</button></div>
      ${i < 2 ? '<p class="en-meaning">' + esc(word.meaning) + '</p>' : ''}
      <div class="en-task"></div>`
    card.dataset.step = i
    if (i < 3) one('.en-big').onclick = hear
    one('.en-hear').onclick = hear
    const task = one('.en-task')
    if (i === 0) {
      if (word.memo) task.textContent = '记一记　' + word.memo.replaceAll(':', ' · ')
      note('点单词或「听读音」试听发音')
    }
    if (i === 1) cancelMic = practiceReading(task, word, pass)
    if (i === 2) choose(task)
    if (i === 3 || i === 4) arrange(task, i === 3)
    if (i === 5) write(task)
    one('.en-sheet').scrollTop = 0
    hear()
  }

  function bigWord() {
    let k = 0
    const html = word.syllables.split(' ').map(s => s.split('·').map(v =>
      `<span class="en-color-${k++ % 2}">${esc(v)}</span>`).join('')).join(' ')
    return `<button class="en-big" aria-label="${esc(word.text)}">${html}</button>`
  }

  function pass(cheer = 'Excellent!') {
    if (passed) return
    passed = true
    done.add(step)
    renderSteps()
    if (step === 5) {
      mastered.add(word.text)
      set(id + '.mastered', [...mastered])
      renderList()
    }
    cue('correct')
    if (step !== 1) hear()
    const banner = document.createElement('strong')
    banner.className = 'en-cheer'
    banner.textContent = cheer
    card.append(banner)
    timer = setTimeout(() => step === 5 ? finish() : openStep(step + 1), 1500)
  }

  function finish() {
    cleanup()
    const missing = steps.filter((label, i) => !done.has(i))
    card.innerHTML = `${bigWord()}<p class="en-meaning">${esc(word.meaning)}</p>
      <h3>${missing.length ? '会默写了，这个词记住啦！' : '六步闯关完成，这个词记住啦！'}</h3>
      <button class="en-again">再练一遍</button>`
    one('.en-big').onclick = hear
    one('.en-again').onclick = () => openWord(index)
    note(missing.length ? '还可以练习 ' + missing.join('、') : '')
    hear()
  }

  function wrong(btn, message) {
    cue('wrong')
    note(message)
    btn.classList.add('en-wrong')
    btn.onanimationend = () => btn.classList.remove('en-wrong')
  }

  function choose(task) {
    const others = shuffled([...new Set(words.map(w => w.meaning).filter(m => m !== word.meaning))])
    const choices = shuffled([word.meaning, ...others.slice(0, 3)])
    task.innerHTML = `<div class="en-choices">${choices.map((m, i) =>
      `<button>${'ABCD'[i]}.　${esc(m)}</button>`).join('')}</div>`
    all('.en-choices button').forEach((btn, i) => {
      btn.onclick = () => {
        if (passed) return
        if (choices[i] !== word.meaning) return wrong(btn, '再听一遍，想想它是什么意思')
        btn.className = 'en-correct'
        pass()
      }
    })
    note('听读音，看单词，选出中文意思')
  }

  function slots(parts = word.text, split = false) {
    const groups = parts.split(' ').map(group => {
      const letters = split ? group.split('·') : [...group]
      return `<span>${letters.map(part => `<b style="--n:${part.length}"></b>`).join('')}</span>`
    })
    const size = Math.min(7, 61 / word.text.length)
    return `<div class="en-slots" style="--size:calc(${size} * var(--unit-width, 1vw))">${groups.join('')}</div>`
  }

  function arrange(task, split) {
    const parts = (split ? word.split : word.spell).split(/[· ]/)
    task.innerHTML = `${slots(split ? word.split : word.text, split)}
      <div class="en-tiles en-row">${shuffled(parts).map(p => `<button>${esc(p)}</button>`).join('')}</div>`
    const cells = all('.en-slots b')
    let taken = 0, offset = 0
    const prompt = split ? (parts.length === 1 ? '这个词不用拆开，整个记住它' : '按顺序点音节块') : '按顺序点字母块，拼出这个词'
    note(prompt)
    all('.en-tiles button').forEach(btn => {
      btn.onclick = () => {
        if (passed || btn.disabled) return
        const part = btn.textContent
        if (part !== parts[taken]) return wrong(btn, `再找找第 ${taken + 1} 块`)
        btn.disabled = true
        note(prompt)
        for (const value of split ? [part] : [...part]) {
          const cell = cells[offset]
          cell.textContent = value
          cell.className = 'en-correct ' + (split ? 'en-color-' + offset % 2 : word.colors[offset])
          offset++
        }
        taken++
        if (taken === parts.length) pass()
        else cue('button')
      }
    })
  }

  function write(task) {
    const letters = word.text.replaceAll(' ', '')
    const rows = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm']
    task.innerHTML = `${slots()}<div class="en-keyboard">${rows.map(row =>
      `<div>${[...row].map(key => `<button ${letters.includes(key) ? '' : 'disabled'}>${key}</button>`).join('')}</div>`).join('')}</div>
      <div class="en-row"><button class="en-hint">提示一个字母</button><button class="en-delete">⌫ 删除</button></div>`
    const cells = all('.en-slots b')
    let typed = '', checking = false
    const hints = new Set()
    const prompt = '听读音，看中文，写满后自动检查'
    note(prompt)
    function keep(n) {
      typed = typed.slice(0, n)
      for (const i of hints) if (i >= n) hints.delete(i)
    }
    function render(bad = -1) {
      cells.forEach((cell, i) => {
        cell.textContent = typed[i] || ''
        cell.className = bad >= 0 && i >= bad ? 'en-wrong' : i === typed.length ? 'en-cursor' :
          typed === letters ? 'en-correct ' + word.colors[i] : ''
        cell.classList.toggle('en-hinted', hints.has(i))
      })
    }
    render()
    keyInput = key => {
      if (passed || checking) return
      if (key === 'backspace') keep(Math.max(0, typed.length - 1))
      else if (key === 'hint') {
        const first = [...typed].findIndex((c, i) => c !== letters[i])
        if (first >= 0) keep(first)
        hints.add(typed.length)
        typed += letters[typed.length]
      } else if (letters.includes(key)) typed += key
      else return
      render()
      note(prompt)
      if (typed.length !== letters.length) return cue('button')
      if (typed === letters) return pass(hints.size ? 'Good!' : 'Excellent!')
      const bad = [...typed].findIndex((c, i) => c !== letters[i])
      render(bad)
      checking = true
      note('从红色字母开始再试试')
      cue('wrong')
      timer = setTimeout(() => {
        keep(bad)
        render()
        checking = false
        hear()
      }, 1100)
    }
    all('.en-keyboard button').forEach(btn => { btn.onclick = () => keyInput(btn.textContent) })
    one('.en-hint').onclick = () => keyInput('hint')
    one('.en-delete').onclick = () => keyInput('backspace')
  }

  openWord(index)
}

// Keep the recording button usable if a browser suspends its AudioContext. The
// explicit stop action and six-second recording limit do not depend on this meter.
function watchVolume(source, meter, finish) {
  if (!window.AudioContext) return
  let context, interval
  try {
    context = new AudioContext()
    const input = context.createMediaStreamSource(source)
    const analyser = context.createAnalyser()
    input.connect(analyser)
    const samples = new Uint8Array(analyser.fftSize)
    let lastVoice = 0, peak = 0
    interval = setInterval(() => {
      analyser.getByteTimeDomainData(samples)
      let power = 0
      for (const sample of samples) power += (sample - 128) ** 2
      const level = Math.min(1, Math.sqrt(power / samples.length) / 24)
      peak = Math.max(peak, level)
      meter.style.setProperty('--volume', Math.min(100, Math.round(level * 160)) + '%')
      const now = performance.now()
      if (level > Math.max(.08, peak * .25)) lastVoice = now
      if (lastVoice && now - lastVoice > 1200) finish()
    }, 80)
  } catch { /* MediaRecorder can still work without a live level meter. */ }
  return () => {
    clearInterval(interval)
    context?.close().catch(() => {})
  }
}

// A recording lives only for the current attempt. The token also covers permission
// prompts that may resolve after the learner has moved to another step or word.
function practiceReading(task, word, pass) {
  task.innerHTML = `
    <button class="en-mic primary">点我跟读</button>
    <p aria-live="polite">先听一遍原声，再点麦克风跟着读</p>
    <div class="en-row">
      <button class="en-replay" hidden>听听我读的</button>
      <button class="en-self" hidden>我读对了</button>
      <button class="en-skip" hidden>先跳过这一步</button>
    </div>`
  one('.en-note').textContent = '录音只在本机处理，离开即清除'
  const mic = one('.en-mic'), replay = one('.en-replay'), self = one('.en-self')
  const skip = one('.en-skip'), status = one('.en-task p'), next = one('.en-next')
  const samples = [one('.en-big'), one('.en-hear')]
  let version = 0, stream, recorder, timeout, url, tries = 0, releaseMeter
  function release() {
    clearTimeout(timeout)
    releaseMeter?.()
    releaseMeter = null
    if (recorder?.state === 'recording') recorder.stop()
    stream?.getTracks().forEach(t => t.stop())
    recorder = stream = null
    mic.textContent = '点我跟读'
    mic.classList.remove('en-live')
    mic.style.removeProperty('--volume')
    samples.forEach(btn => { btn.disabled = false })
  }
  function reset() {
    version++
    release()
    if (url) URL.revokeObjectURL(url)
    url = null
    replay.hidden = self.hidden = true
    mic.disabled = false
    status.textContent = '准备好后，点麦克风跟着读'
  }
  function unavailable() {
    reset()
    skip.hidden = false
    status.textContent = '麦克风暂不可用，请允许录音或先跳过这一步'
  }
  function success() {
    stop()
    status.textContent = '读对了！'
    mic.disabled = self.hidden = true
    pass()
  }
  self.onclick = success
  replay.onclick = () => play(url, undefined, audioError)
  skip.onclick = () => next.click()
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    unavailable()
    mic.disabled = true
  }
  mic.onclick = async () => {
    if (recorder) {
      release()
      return
    }
    stop()
    reset()
    const token = version
    mic.disabled = true
    status.textContent = '请允许使用麦克风'
    try {
      const source = await navigator.mediaDevices.getUserMedia({audio: true})
      if (version !== token || document.hidden) {
        source.getTracks().forEach(t => t.stop())
        return
      }
      stream = source
      const chunks = []
      const rec = recorder = new MediaRecorder(stream)
      rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data) }
      rec.onerror = () => { if (token === version) unavailable() }
      rec.onstop = async () => {
        if (version !== token) return
        release()
        mic.disabled = true
        const blob = new Blob(chunks, {type: rec.mimeType || chunks[0]?.type})
        if (!blob.size) return unavailable()
        url = URL.createObjectURL(blob)
        replay.hidden = false
        status.textContent = '正在本机识别…'
        let correct
        try { correct = await recognize(blob, word.text) } catch { correct = null }
        if (version !== token) return
        mic.disabled = false
        if (correct === true) return success()
        if (correct === false) {
          tries++
          status.textContent = '没听清，先听一遍原声，再试一次吧'
          skip.hidden = tries < 2
        } else {
          status.textContent = '自动识别暂不可用，听听自己的录音，对照原声检查一下'
          self.hidden = skip.hidden = false
        }
      }
      rec.start()
      mic.disabled = false
      samples.forEach(btn => { btn.disabled = true })
      mic.classList.add('en-live')
      mic.textContent = '读好了'
      status.textContent = '请读 ' + word.text + '，读完后点「读好了」'
      releaseMeter = watchVolume(stream, mic, release)
      timeout = setTimeout(release, 6000)
    } catch {
      if (version === token) unavailable()
    }
  }
  return reset
}
