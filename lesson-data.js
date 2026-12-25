// Use the textbook / recording manifests directly. Segment 00 is always the title.
// A section heading consumes no clip. A poem title and its author share one clip.
const poemAudio = {
  bie_dong_da: {splitAtPauses: true, files: {4: '04-v2.wav'}},
  wang_tian_men_shan: {splitAtPauses: true},
  zao_fa_bai_di_cheng: {splitAtPauses: true},
  huang_he_lou: {splitAtPauses: true},
  jing_ye_si: {splitAtPauses: true},
  wang_lu_shan_pu_bu: {splitAtPauses: true, suffix: '-v2'},
  zeng_wang_lun: {splitAtPauses: true, suffix: '-v2'}
}

async function rows(path, signal) {
  const response = await fetch('./assets/' + path, { signal })
  if (!response.ok) throw new Error(path)
  return (await response.text()).split(/\r?\n/).map(s => s.trim()).filter(s => s && !s.startsWith('#'))
}

function segment(unit, text, hint, section) {
  const index = unit.lines.length
  const notes = hint.split(/\s*\/\s*/)
  const parts = text.split(/\s*\/\s*/).map((text, i) => ({ text, hint: notes[i] }))
  const file = unit.audio?.files?.[index] ||
    String(index).padStart(2, '0') + (unit.audio?.suffix || '') + (unit.poem ? '.wav' : '.m4a')
  const entry = { unit, index, parts, section, key: unit.id + '@' + index, src: './assets/' + unit.path + '/' + file }
  unit.lines.push(entry)
  if (section) section.lines.push(entry)
  return entry
}

async function poems(signal) {
  const units = []
  let unit
  for (const row of await rows('recitation/poems.txt', signal)) {
    const [cmd, value] = row.split(/ (.*)/)
    if (cmd === 'end') continue
    if (cmd === 'poem') {
      unit = { id: value, poem: true, audio: poemAudio[value], path: 'recitation/audio/' + value, index: units.length, lines: [] }
      units.push(unit)
      continue
    }
    const [text, hint] = value.split(/\s*\|\s*/)
    if (cmd === 'author') {
      unit.author = text
      unit.lines[0].parts.push({ text, hint })
    } else {
      if (cmd === 'title') unit.title = text
      segment(unit, text, hint)
    }
  }
  return [{ id: 'recite', title: '诗词学习', units }]
}

async function readUnit(unit, signal) {
  const names = new Map()
  let section
  for (const row of await rows(unit.path + '.txt', signal)) {
    const [cmd, value] = row.split(/ (.*)/)
    if (cmd === 'time') {
      // Songs include instrumental gaps. Keep both bounds if given.
      unit.lines[unit.lines.length - 1].parts.forEach((part, i) => {
        const [start, end] = value.split(/\s+/)[i].split('-').map(Number)
        Object.assign(part, { start, end })
      })
      continue
    }
    const [text, hint] = value.split(/\s*\|\s*/)
    if (cmd === 'section' || cmd === 'words') {
      const n = (names.get(text) || 0) + 1
      names.set(text, n)
      const key = unit.id + '#' + text + (n > 1 ? '#' + n : '')
      section = { text, hint, key, index: unit.sections.length, words: cmd === 'words', lines: [] }
      unit.sections.push(section)
    } else if (['title', 'line', 'word'].includes(cmd)) {
      segment(unit, text, hint, section)
    }
  }
  for (const s of unit.sections) {
    s.title = /^(识字|阅读) \d+$|^\d.* · 读一读$/.test(s.text) ? s.lines[0].parts[0].text : s.text
  }
}

export async function loadCourse(mode, signal) {
  if (mode === 'recite') return poems(signal)
  const books = []
  let book
  for (const row of await rows(mode + '/textbooks.txt', signal)) {
    const [, cmd, id, title] = row.match(/^(\S+)\s*(\S*)\s*(.*)$/)
    if (cmd === 'book') {
      book = { id, title, units: [] }
      books.push(book)
    } else if (cmd === 'unit') {
      const index = book.units.length
      const label = mode === 'english' ? 'Unit ' + (index + 1)
        : id === 'u0' ? '我上学了' : '第' + ('〇一二三四五六七八九十'[id.slice(1)] || id.slice(1)) + '单元'
      const key = book.id + '/' + id
      book.units.push({ id: key, index, title, label, path: mode + '/' + key, lines: [], sections: [] })
    }
  }
  await Promise.all(books.flatMap(b => b.units.map(u => readUnit(u, signal))))
  return books
}

// Old Android versions saved entire units and sections. Expand them only for this book.
export function migrateSelections(book, saved) {
  for (const unit of book.units) {
    const whole = saved.delete(unit.id)
    for (const section of unit.sections) {
      if (saved.delete(section.key) || whole) {
        for (const line of section.lines) saved.add(line.key)
      }
    }
  }
}

const art = './assets/english/lesson-art/'
function tile(name, index) {
  const pos = index < 0 ? 'center / contain' : (index % 4) * 100 / 3 + '% ' + Math.floor(index / 4) * 100 / 3 + '% / 400% 400%'
  return `<i class="ls-art" aria-hidden="true" style="background:url('${art}${name}.png') ${pos} no-repeat"></i>`
}

// The counting exercise in Unit 3 needs the exact number of objects, including
// the chant's lines where the noun appeared one or two rows earlier.
function stationery(line, i) {
  const text = line.parts[i].text.toLowerCase()
  const previous = line.unit.lines[line.index - 1]
  const context = i ? line.parts.slice(Math.max(0, i - 2), i) : previous.section === line.section ? previous.parts : []
  const names = ['pencil case', 'eraser', 'pencil', 'ruler']
  const numbers = ['zero', 'one', 'two', 'three', 'four']
  const count = s => Number(s) || numbers.indexOf(s)
  const explicit = text.match(/\b(one|two|three|four|[1-4]) (pencil case|eraser|pencil|ruler)s?\b/)
  const sharing = text.match(/^(\w+) for you and (\w+) for me[.!]?$/)
  const items = context.map(p => p.text).join(' ').toLowerCase().match(/\b(?:pencil case|eraser|pencil|ruler)s?\b/g) || []
  let item = (items.pop() || '').replace(/s$/, '')
  if (sharing || (item === 'pencil case' && text === 'it is for you.')) {
    const pair = sharing ? count(sharing[1]) + '-' + count(sharing[2]) : '1-0'
    return `<img class="ls-sharing" src="${art}sharing-${item.replace(' ', '-')}-${pair}.png" alt="">`
  }
  const list = text.match(/^(?:just )?(?:(?:one|two|three|four), )*(one|two|three|four)[.!]?$/)
  if (!explicit && !list) return ''
  const n = count((explicit || list)[1])
  if (explicit) item = explicit[2]
  else if (line.section.words) item = names[n - 1]
  if (!names.includes(item)) return ''
  return Array.from({ length: n }, (_, k) => tile('stationery', names.indexOf(item) * 4 + (line.index + i + k) % 4)).join('')
}

export async function illustrations(signal) {
  const topics = new Map()
  for (const row of await rows('english/lesson-art/topics.tsv', signal)) {
    const [name, index, aliases] = row.split('\t')
    if (!/^[a-z0-9-]+$/.test(name)) continue
    const picture = tile(name, Number(index))
    for (const key of aliases.split('|')) topics.set(key, picture)
  }
  const aliases = [...topics.keys()].sort((a, b) => b.length - a.length)
    .map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  const pattern = new RegExp('\\b(?:' + aliases.join('|') + ')\\b', 'g')
  return (line, i) => {
    if (!line.section) return ''
    if (line.unit.id === 'g1a/u3') {
      const count = stationery(line, i)
      if (count) return count
    }
    const text = line.parts[i].text.toLowerCase()
    const pics = new Set((text.match(pattern) || []).map(word => topics.get(word)))
    const limit = /^(Letters|Sounds)$/.test(line.section.text) ? 3 : line.section.words ? 1 : 2
    if (pics.size) return [...pics].slice(0, limit).join('')
    const colors = text.match(/\b(red|white|yellow|green|blue|black|pink|brown|purple|grey|gray)\b/g) || []
    return [...new Set(colors)].map(c => `<i class="ls-color" style="background:${c}"></i>`).join('')
  }
}
