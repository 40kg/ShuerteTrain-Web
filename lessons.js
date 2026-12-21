import { preparePoem, poemSegment, explain } from './poem-study.js?v=6b8706164e49'
import { root, home, onLeave, onBack, get, set, toast, play, stop, esc } from './common.js?v=6b8706164e49'
import { loadCourse, illustrations, migrateSelections } from './lesson-data.js?v=6b8706164e49'

function ruby(part) {
  const notes = part.hint.split(/\s+/)
  let i = 0
  return [...part.text].map(c => /[\u3400-\u9fff\uf900-\ufaff]/.test(c)
    ? `<ruby>${esc(c)}<rt>${esc(notes[i++])}</rt></ruby>` : esc(c)).join('')
}

function toggle(set, value) {
  if (!set.delete(value)) set.add(value)
}

function button(action, label, style = '', disabled = false) {
  return `<button data-act="${action}" class="${style}" ${disabled ? 'disabled' : ''}>${label}</button>`
}

function bindPoemHold(nav, signal, select) {
  let start, timer, held = false
  function cancel() {
    clearTimeout(timer)
    start = null
  }
  nav.onpointerdown = e => {
    cancel()
    held = false
    const row = e.target.closest('.ls-jump')
    if (!row || !e.isPrimary || e.button !== 0) return
    start = e
    timer = setTimeout(() => {
      held = true
      select(row.dataset.act.split(':')[1])
    }, 500)
  }
  nav.onpointermove = e => {
    if (start && Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY) > 10) cancel()
  }
  nav.onpointerup = nav.onpointerleave = nav.onpointercancel = nav.onscroll = cancel
  nav.oncontextmenu = e => e.preventDefault()
  // A touch release can synthesize a click even after the selection changed.
  nav.onclick = e => {
    if (held && e.detail) e.stopPropagation()
    held = false
  }
  document.addEventListener('visibilitychange', cancel, { signal })
  signal.addEventListener('abort', cancel)
}

// Follow explicit song timings, falling back to the relative lengths of spoken lines.
function progress(audio, line, element, block) {
  const rows = element.querySelectorAll('.ls-row')
  const contents = [...rows].map(row => row.querySelectorAll('ruby, .ls-word'))
  const total = line.parts.reduce((n, p) => n + p.text.length, 0)
  let current = 0 // move() already scrolls to the first row.
  return () => {
    if (!Number.isFinite(audio.duration)) return
    const end = Math.max(.2, audio.duration - .3)
    const now = audio.currentTime
    let before = 0, reading = 0
    line.parts.forEach((part, i) => {
      const start = part.start ?? .12 + (end - .12) * before / total
      before += part.text.length
      const finish = part.end ?? (part.start == null ? .12 + (end - .12) * before / total
        : line.parts[i + 1]?.start ?? end)
      const fraction = now <= start ? 0 : now >= finish ? 1 : (now - start) / (finish - start)
      if (now > start) reading = i
      const words = contents[i]
      words.forEach((word, n) => word.classList.toggle('ls-read', n < fraction * words.length))
    })
    if (current !== reading) {
      current = reading
      rows[reading].scrollIntoView({ block, behavior: 'smooth' })
    }
  }
}

export async function lessons(mode) {
  const poetry = mode === 'recite', chinese = mode === 'chinese', english = mode === 'english'
  const controller = new AbortController()
  const { signal } = controller
  const page = document.createElement('section')
  page.className = 'ls-page ls-' + mode
  page.innerHTML = '<div class="ls-load">正在打开课文…</div>'
  root.replaceChildren(page)
  let playing = false, speaking = false, spokenTerm, timeout, timer, highlighted
  const hidden = () => { if (document.hidden && (playing || speaking)) pause() }
  onLeave(() => {
    controller.abort()
    document.removeEventListener('visibilitychange', hidden)
    halt()
  })

  let books, draw
  try {
    [books, draw] = await Promise.all([
      loadCourse(mode, signal),
      english ? illustrations(signal).catch(() => () => '') : null
    ])
  } catch {
    if (signal.aborted) return
    page.innerHTML = '<div class="ls-load">课文暂时无法加载，请联网后重试。' + button('back', '返回首页') + '</div>'
    page.querySelector('button').onclick = home
    return
  }
  if (signal.aborted) return
  const find = selector => page.querySelector(selector)
  const name = poetry ? '诗词学习' : chinese ? '语文' : '英语'
  function showMenu(visible) {
    page.classList.toggle('ls-open', visible)
    find('.ls-menu').textContent = visible ? '正文' : '目录'
  }
  const collectionName = chinese ? '必背内容' : '听读合集'
  const modeKey = poetry ? 'recite_mode' : 'english_mode'
  const selectedKey = poetry ? 'recite_selected' : 'english_selected'
  const selected = new Set(get(selectedKey, []))
  const checkedUnits = english ? new Set(get('english_checked_units', [])) : selected
  const unitCount = () => book.units.filter(u => checkedUnits.has(u.id)).length
  const save = () => set(selectedKey, [...selected])
  const labels = { POEM: poetry ? '整首循环' : '整课循环', LINE: '单句循环', ALL: '全部循环',
    SELECTED: poetry ? '选中循环' : chinese ? '必背循环' : '合集循环' }
  if (english) labels.UNITS = '选中循环'
  let loop = get(modeKey, 'POEM')
  if (!Object.prototype.hasOwnProperty.call(labels, loop)) loop = 'POEM'
  let repeat = english && (get('english_repeat_line', false) || loop === 'LINE')
  if (!poetry && loop === 'LINE') {
    loop = 'POEM'
    set('english_repeat_line', true)
    set(modeKey, loop)
  }
  let showNotes = true, collection = false, draft = null, custom = null
  let book, current, all, groups, pendingRemoval
  page.innerHTML = `
    <header class="ls-top">
      ${button('back', '‹ 首页')}${button('menu', '目录', 'ls-menu')}
      <h2></h2><div class="ls-action"></div>
    </header>
    <div class="ls-body">
      <aside><div class="ls-tools"></div><nav></nav></aside>
      <div class="ls-reader">
        ${poetry ? `<div class="ls-study">
          <div class="ls-paper"></div>
          <section class="ls-explain">
            <div class="ls-detail" role="status"></div>
            <h3>全文释义</h3><p class="ls-meaning"></p>
          </section>
        </div>` : '<div class="ls-paper"></div>'}
        <div class="ls-controls"></div>
        <p class="ls-status"></p>
      </div>
    </div>
    <div class="ls-shade" hidden></div>`
  const nav = find('nav'), paper = find('.ls-paper'), shade = find('.ls-shade')
  const detail = find('.ls-detail')
  const guide = '<span class="ls-guide">点字听读 · <i></i> 单字释义 · <i></i> 词语释义 · <strong>蓝色拼音</strong> 多音字</span>'
  const controls = find('.ls-controls'), status = find('.ls-status')
  const chosen = () => all.filter(s => poetry ? selected.has(s.unit.id) : s.index && selected.has(s.key))
  const selection = () => current.unit.lines.filter(s => s.index && selected.has(s.key))

  function openBook(b) {
    halt()
    book = b
    all = book.units.flatMap(u => u.lines)
    current = all[chinese ? 1 : 0]
    if (!poetry) {
      migrateSelections(book, selected)
      save()
      if ((loop === 'SELECTED' && !chosen().length) || (loop === 'UNITS' && !unitCount())) loop = 'POEM'
    }
    draft = custom = null
    collection = false
    render()
  }

  function render() {
    find('h2').textContent = collection ? collectionName : poetry ? name : name + ' · ' + book.title
    find('[data-act="back"]').textContent = collection ? '‹ 课本' : '‹ 首页'
    showMenu(false)
    page.classList.toggle('ls-collection', collection)
    if (collection) renderCollection()
    else {
      renderNav()
      renderUnit()
    }
    update()
  }

  function renderNav() {
    const scroll = nav.scrollTop
    const entry = (u, line, text) => button('jump:' + u.index + ':' + line.index, text, 'ls-jump')
    let html = ''
    if (books.length > 1) {
      html = '<div class="ls-books">' + books.map((b, i) =>
        button('book:' + i, esc(b.title), b === book ? 'primary' : '')).join('') + '</div>'
    }
    html += book.units.map(u => {
      if (chinese) return `<h3>${u.label}</h3>` + u.sections.map(s => entry(u, s.lines[0], esc(s.title))).join('')
      const title = english ? `<b>${u.label}</b><small>${esc(u.title)}</small>`
        : `<span class="ls-num">${u.index + 1}</span><span>${esc(u.title)}<small>${esc(u.author)}</small></span>`
      const check = `<button data-act="check:${u.index}" class="ls-check" aria-label="选择${esc(u.title)}"
          aria-pressed="${checkedUnits.has(u.id)}">${checkedUnits.has(u.id) ? '✓' : ''}</button>`
      return '<div class="ls-nav-row">' + entry(u, u.lines[0], title) + check + '</div>'
    }).join('')
    nav.innerHTML = html
    nav.scrollTop = scroll
  }

  function renderSegment(s) {
    const rows = s.parts.map((part, i) => {
      const text = english ? part.text.split(/(\s+)/).map(word =>
        word.trim() ? '<span class="ls-word">' + esc(word) + '</span>' : word).join('') : ruby(part)
      return `<span class="ls-row" aria-label="${esc(part.text)}">${text}${english ? draw(s, i) : ''}
        ${english ? '<small>' + esc(part.hint) + '</small>' : ''}</span>`
    }).join('')
    const label = !s.index && !poetry ? '<b class="ls-label">' + s.unit.label + '</b>' : ''
    return button('line:' + s.index, label + rows, 'ls-seg' + (s.index ? '' : ' ls-title'))
  }

  function renderUnit() {
    const u = current.unit
    let html
    if (poetry) {
      find('.ls-meaning').innerHTML = preparePoem(u)
      find('.ls-explain h3').textContent = u.title.includes('节选') ? '全文释义（节选）' : '全文释义'
      detail.innerHTML = guide
      find('.ls-explain').scrollTop = 0
      html = u.lines.map(poemSegment).join('')
    } else {
      html = renderSegment(u.lines[0]) + u.sections.map(s => {
        const heading = chinese ? ruby(s) : esc(s.text) + '<small>' + esc(s.hint) + '</small>'
        return `<section class="ls-section">
          ${button('section:' + s.index, '<span>' + heading + '</span><b></b>', 'ls-section-title')}
          <div class="${s.words ? 'ls-words' : ''}">${s.lines.map(renderSegment).join('')}</div>
        </section>`
      }).join('')
    }
    paper.innerHTML = html
    paper.scrollTop = 0
  }

  function renderCollection() {
    groups = []
    let unit, section
    for (const s of chosen()) {
      if (english || section !== s.section) {
        groups.push([])
        section = s.section
      }
      groups[groups.length - 1].push(s)
    }
    const html = groups.map((group, i) => {
      const first = group[0], title = first.section.title
      const newUnit = unit !== first.unit
      unit = first.unit
      const items = group.map(s => {
        const rows = s.parts.map(part => '<span class="ls-row">' +
          (english ? esc(part.text) + '<small>' + esc(part.hint) + '</small>' : ruby(part)) + '</span>').join('')
        return `<div data-key="${esc(s.key)}">${rows}</div>`
      }).join('')
      const heading = chinese && first.parts[0].text !== title ? '<h3>' + esc(title) + '</h3>' : ''
      return `${newUnit ? '<h3>' + unit.label + '</h3>' : ''}
        <div class="ls-card"><div>${heading}${items}</div>
        <div>${chinese ? button('single:' + i, '单篇循环', 'primary') : ''}
        ${button('remove:' + i, '移除')}</div></div>`
    }).join('')
    paper.innerHTML = html || '<p class="ls-empty">还没有加入内容。回到课本，点「' + (chinese ? '选背诵' : '选内容') + '」添加。</p>'
  }

  function update() {
    const count = poetry ? unitCount() : chosen().length
    find('.ls-action').innerHTML = poetry ? '<span>' + book.units.length + ' 首</span>' : collection
      ? button('clear-book', '清空' + (chinese ? '必背内容' : '合集'), '', !count)
      : button('pick', draft ? '取消' : chinese ? '选背诵' : '选内容', 'ls-pick')
    const tools = find('.ls-tools')
    if (poetry) {
      const picking = loop === 'SELECTED'
      nav.classList.toggle('ls-multi', picking)
      tools.innerHTML = picking
        ? button('play-units', '播放选中 (' + count + ')', 'primary', !count)
          + button('exit-poems', '退出多选')
        : button('pick-poems', '多选播放', 'ls-pick')
    } else {
      tools.innerHTML = collection ? '' :
        button('collection', collectionName + (count ? ' · ' + count + ' 句' : ''), 'ls-pick')
        + (english ? button('play-units', '播放选中 (' + unitCount() + ')', 'ls-pick', !unitCount() || !!draft) : '')
        + (english && count ? button('play-list', '播放合集', 'primary') : '')
    }
    page.classList.toggle('ls-no-notes', !showNotes)
    page.classList.toggle('ls-picking', !!draft)
    if (collection) {
      status.textContent = book.title + ' · ' + count + ' 句'
      controls.innerHTML = button('play-list', chinese ? '全部循环' : '播放合集', 'primary', !count)
        + button('back', '回到课本')
      page.querySelectorAll('[data-act^="single:"]').forEach((btn, i) => {
        btn.textContent = playing && custom === groups[i] ? '暂停' : '单篇循环'
      })
      return
    }
    const u = current.unit
    const jump = 'jump:' + u.index + ':' + (chinese ? (current.section || u.sections[0]).lines[0].index : 0)
    const active = find(`[data-act="${jump}"]`)
    if (!active.classList.contains('ls-current')) {
      nav.querySelector('.ls-current')?.classList.remove('ls-current')
      active.classList.add('ls-current')
      active.scrollIntoView({ block: 'nearest' })
    }
    paper.querySelectorAll('.ls-seg').forEach((el, i) => {
      el.classList.toggle('ls-current', draft ? draft.has(u.lines[i]) : i === current.index)
      if (!poetry) el.disabled = !!draft && i === 0
    })
    paper.querySelectorAll('.ls-section-title').forEach((el, i) => {
      const marked = draft && u.sections[i].lines.every(line => draft.has(line))
      el.disabled = !draft
      el.classList.toggle('ls-current', !!marked)
      el.querySelector('b').textContent = marked ? '已选' : draft && chinese ? '选整篇' : ''
    })
    if (draft) {
      controls.innerHTML = button('all', '全选') + button('clear', '清空')
        + (chinese ? button('preview', '开始循环', '', !draft.size) : '')
        + button('save', chinese ? '加入必背内容' : '加入合集', 'primary', !draft.size && (chinese || !selection().length))
      status.textContent = '点标题选整段，也可以逐句选择 · 已选 ' + draft.size + ' 句'
      return
    }
    const loopTitle = custom ? '退出循环' : labels[loop] + (poetry && loop === 'SELECTED' ? ' (' + count + ')' : '')
    controls.innerHTML = button('prev', '上一句', '', !current.index && !custom)
      + button('toggle', speaking ? '停止' : playing ? '暂停' : '播放', 'primary')
      + button('next', '下一句', '', current.index === u.lines.length - 1 && !custom)
      + (poetry ? '' : button('repeat', '单句循环' + (repeat ? ' · 开' : ''), repeat ? 'ls-on' : '', !!custom))
      + button('loop', loopTitle)
      + button('notes', (showNotes ? '隐藏' : '显示') + (english ? '中文' : '拼音'))
    status.textContent = poetry && loop === 'SELECTED' && !playing ? '点诗名可多选，点「播放选中」按目录顺序循环'
      : playing ? (poetry ? u.title : u.label) + ' · ' + (custom ? '所选循环' : repeat ? '单句循环' : labels[loop])
      : poetry ? '点字听读，点小喇叭听整句，按播放键连续听'
      : '点一句听朗读，或按播放键连续听'
  }

  function halt() {
    playing = speaking = false
    spokenTerm = null
    if (poetry) {
      page.querySelector('.ls-chosen')?.classList.remove('ls-chosen')
      page.querySelector('.ls-tapped')?.classList.remove('ls-tapped')
    }
    clearTimeout(timeout)
    clearInterval(timer)
    stop()
    if (highlighted) {
      highlighted.querySelectorAll('.ls-read').forEach(el => el.classList.remove('ls-read'))
      highlighted.classList.remove('ls-sounding')
      highlighted = null
    }
  }

  function pause() {
    halt()
    update()
  }

  function readCharacter(index) {
    const cell = current.unit.taps[index]
    // One underline is one recording. A second tap within it must not
    // interrupt the word or its explanation. Replay on the next tap after end.
    if (spokenTerm && spokenTerm === cell.term) {
      detail.innerHTML = explain(cell) // Keep the tapped character's polyphonic hint current.
      return
    }
    halt()
    if (cell.term?.word.length > 1) spokenTerm = cell.term
    const btn = find(`[data-act="char:${index}"]`)
    if (!spokenTerm) btn.classList.add('ls-tapped')
    btn.closest('.ls-term')?.classList.add('ls-chosen')
    detail.innerHTML = explain(cell)
    find('.ls-explain').scrollTop = 0
    speaking = true
    update()
    const done = () => {
      speaking = false
      spokenTerm = null
      update()
    }
    const failed = () => {
      done()
      toast('点读录音暂时无法播放，请联网后重试')
    }
    play(cell.term?.src || cell.src, done, failed)
  }

  function move(line, autoplay = false) {
    halt()
    if (poetry) detail.innerHTML = guide
    const changed = current.unit !== line.unit
    current = line
    if (!collection && changed) renderUnit()
    const element = collection ? paper.querySelector(`[data-key="${line.key}"]`) : paper.querySelectorAll('.ls-seg')[line.index]
    playing = autoplay && !document.hidden
    update()
    const first = element.querySelector('.ls-row')
    const block = english ? 'center' : 'nearest'
    first.scrollIntoView({ block, behavior: changed ? 'auto' : 'smooth' })
    if (!playing) return
    highlighted = element
    element.classList.add('ls-sounding')
    const audio = play(line.src, advance, () => {
      pause()
      toast('这一段录音暂时无法播放，请联网后重试')
    })
    timer = setInterval(progress(audio, line, element, block), 65)
  }

  function queue() {
    if (custom) return custom
    if (repeat || loop === 'LINE') return [current]
    if (loop === 'UNITS') return all.filter(s => checkedUnits.has(s.unit.id))
    if (loop === 'SELECTED') return chosen()
    return loop === 'ALL' ? all : current.unit.lines
  }

  function advance() {
    clearInterval(timer)
    const order = queue()
    if (!order.length) return pause()
    const index = order.indexOf(current)
    const next = index < 0 ? order.find(s => all.indexOf(s) > all.indexOf(current)) || order[0]
      : order[(index + 1) % order.length]
    // These clips were split within the pauses of one continuous reading.
    if (poetry && current.unit.audio?.splitAtPauses && next.unit === current.unit && next.index === current.index + 1) {
      return move(next, true)
    }
    const delay = next === current ? (poetry ? 1200 : 1500)
      : next.unit !== current.unit || next.index < current.index ? (poetry ? 1800 : 2000)
      : poetry ? 600 : 700
    timeout = setTimeout(() => move(next, true), delay)
  }

  function changeLoop(value) {
    loop = value
    set(modeKey, loop)
  }

  function confirmRemoval(group) {
    pause()
    pendingRemoval = group
    const choices = group?.map((s, i) => `<label><input type="checkbox" value="${i}">
      ${esc(s.parts.map(p => p.text).join(' '))}</label>`).join('') || ''
    shade.innerHTML = `<div role="dialog" aria-modal="true" class="ls-dialog">
      <h3>${group ? '从必背内容移除' : '清空' + esc(book.title) + '的' + collectionName + '？'}</h3>
      <div>${choices}</div><footer>${button('dismiss', '取消')}
      ${button('remove-all', group ? '移除整篇' : '清空')}
      ${group ? button('remove-some', '移除所选', 'primary') : ''}</footer></div>`
    shade.hidden = false
    shade.querySelector('button').focus()
  }

  function remove(items) {
    if (!items.length) return toast('请先勾选要移除的内容')
    halt()
    custom = null
    shade.hidden = true
    for (const s of items) selected.delete(s.key)
    if (!chosen().length && loop === 'SELECTED') changeLoop('POEM')
    save()
    renderCollection()
    update()
  }

  function back() {
    if (!shade.hidden) shade.hidden = true
    else if (page.classList.contains('ls-open')) showMenu(false)
    else if (collection) {
      halt()
      custom = null
      collection = false
      render()
      move(current)
    } else if (draft) {
      draft = null
      update()
    } else home()
  }

  function selectUnitLoop() {
    repeat = false
    set('english_repeat_line', false)
    custom = null
    changeLoop('UNITS')
  }

  function checkUnit(i) {
    halt()
    const id = book.units[i].id
    toggle(checkedUnits, id)
    if (english) {
      set('english_checked_units', [...checkedUnits])
      if (unitCount()) selectUnitLoop()
      else changeLoop('POEM')
    } else save()
    const check = find(`[data-act="check:${i}"]`)
    const checked = checkedUnits.has(id)
    check.textContent = checked ? '✓' : ''
    check.setAttribute('aria-pressed', String(checked))
    update()
  }

  function pickPoems(index) {
    changeLoop('SELECTED')
    if (find('.ls-menu').offsetWidth) showMenu(true)
    if (index != null && !selected.has(book.units[index].id)) return checkUnit(index)
    pause()
  }

  function action(cmd, i, j) {
    const u = current.unit
    switch (cmd) {
      case 'back': return back()
      case 'menu':
        if (speaking) pause()
        showMenu(!page.classList.contains('ls-open'))
        nav.querySelector('.ls-current')?.scrollIntoView({ block: 'nearest' })
        return
      case 'book': return openBook(books[i])
      case 'pick-poems': return pickPoems()
      case 'exit-poems':
        halt()
        changeLoop('POEM')
        break
      case 'jump': {
        if (poetry && loop === 'SELECTED') return checkUnit(i)
        const resume = playing && !custom && !chinese && (loop !== 'UNITS' || checkedUnits.has(book.units[i].id))
        showMenu(false)
        draft = custom = null
        if (!poetry && loop === 'SELECTED') changeLoop('POEM')
        const s = book.units[i].lines[j]
        move(s, resume)
        if (chinese) paper.querySelectorAll('.ls-section')[s.section.index].scrollIntoView({ block: 'start' })
        return
      }
      case 'check': return checkUnit(i)
      case 'pick':
        showMenu(false)
        halt()
        custom = null
        draft = draft ? null : new Set(english ? selection() : [])
        break
      case 'char': return readCharacter(i)
      case 'line':
        if (!draft) {
          custom = null
          return move(u.lines[i], true)
        }
        toggle(draft, u.lines[i])
        break
      case 'section': {
        const lines = u.sections[i].lines
        const remove = lines.every(s => draft.has(s))
        for (const s of lines) remove ? draft.delete(s) : draft.add(s)
        break
      }
      case 'all': draft = new Set(u.lines.slice(1)); break
      case 'clear': draft.clear(); break
      case 'save':
        if (english) for (const s of selection()) selected.delete(s.key)
        for (const s of draft) selected.add(s.key)
        save()
        toast(!draft.size ? '已移除本单元内容' : '已加入' + collectionName)
        draft = null
        if (loop === 'SELECTED' && !chosen().length) changeLoop('POEM')
        break
      case 'preview':
        custom = u.lines.filter(s => draft.has(s))
        draft = null
        return move(custom[0], true)
      case 'collection':
        halt()
        collection = true
        draft = custom = null
        return render()
      case 'play-units':
        if (english) selectUnitLoop()
        showMenu(false)
        return move(queue()[0], true)
      case 'play-list':
        halt()
        collection = repeat = false
        draft = custom = null
        if (english) set('english_repeat_line', false)
        changeLoop('SELECTED')
        current = chosen()[0]
        render()
        return move(current, true)
      case 'single':
        if (custom === groups[i] && playing) return pause()
        custom = groups[i]
        return move(custom[0], true)
      case 'remove': return chinese && groups[i].length > 1 ? confirmRemoval(groups[i]) : remove(groups[i])
      case 'clear-book': return confirmRemoval(null)
      case 'dismiss': return back()
      case 'remove-all': return remove(pendingRemoval || chosen())
      case 'remove-some': return remove([...shade.querySelectorAll('input:checked')].map(el => pendingRemoval[el.value]))
      case 'notes': showNotes = !showNotes; break
      case 'repeat':
        repeat = !repeat
        if (english) set('english_repeat_line', repeat)
        break
      case 'loop':
        if (custom) {
          custom = null
          halt()
        } else if (poetry) {
          const modes = Object.keys(labels)
          const next = modes[(modes.indexOf(loop) + 1) % modes.length]
          if (next === 'SELECTED') return pickPoems()
          changeLoop(next)
        } else {
          if (english && loop === 'ALL' && unitCount()) {
            halt()
            selectUnitLoop()
            break
          }
          if (loop === 'SELECTED' || loop === 'UNITS') halt()
          changeLoop(loop === 'POEM' ? 'ALL' : 'POEM')
        }
        break
      case 'toggle': {
        if (playing || speaking) return pause()
        const order = queue()
        if (!order.length) return toast('请先在目录中勾选古诗')
        return move(order.includes(current) ? current : order[0], true)
      }
      case 'next':
      case 'prev': {
        const order = custom || u.lines
        const s = order[order.indexOf(current) + (cmd === 'next' ? 1 : -1)]
        if (s) move(s, playing)
        return
      }
    }
    update()
  }

  page.onkeydown = e => {
    if (!shade.hidden && e.key === 'Escape') {
      e.stopPropagation()
      back()
    }
  }
  page.onclick = e => {
    const btn = e.target.closest('[data-act]')
    if (!btn && poetry) return e.target.closest('.ls-seg')?.querySelector('.ls-speak').click()
    if (btn && !btn.disabled) action(...btn.dataset.act.split(':'))
  }
  if (poetry) bindPoemHold(nav, signal, pickPoems)
  document.addEventListener('visibilitychange', hidden)
  onBack(back)
  openBook(books[0])
}
