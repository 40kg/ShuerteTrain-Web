import { esc } from './common.js?v=b888471a523d'
import { poems } from './poem-notes.js?v=b888471a523d'

const audio = key => './assets/recitation/study/' + key + '.m4a'

// Preserve the URLs used by older cached releases.
const audioRevisions = {
  liang_zhou_ci_wang_han_2_2: 'liang_zhou_ci_wang_han_2_2_pipa_neutral',
  liang_zhou_ci_wang_han_2_6: 'liang_zhou_ci_wang_han_2_6_pipa_neutral'
}
// 常用多音字，含诗中借用的读音。变调的“一、不”照题库读，不当作多音字。
const polyphonic = '凉其王饮上场莫几知少家大衰相见识处觉雨落勒朝似笼盖塞万长还将教度雀尽更绿叶谁渐亲片间峤解过尺曲红看色当汗中乐可采行节作空柴语景苔舍为思地瀑乘踏'
const speaker = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M3 9h4l5-5v16l-5-5H3zM16 8q4 4 0 8m3-11q7 7 0 14"/></svg>'

// Normalize the marked syllable to its recording key, e.g. lǜ → lv4.
function syllable(pinyin) {
  let tone = ''
  const base = pinyin.normalize('NFD').replace('u\u0308', 'v').replace(/[\u0304\u0301\u030c\u0300]/, mark => {
    tone = '\u0304\u0301\u030c\u0300'.indexOf(mark) + 1
    return ''
  })
  return base + tone
}

export function preparePoem(unit) {
  // 教师教学用书释“景”为日光。仅 Web 使用这句新录音，保留原始朗读。
  if (unit.id === 'lu_zhai') {
    const line = unit.lines.find(s => s.parts[0].text === '返景入深林，')
    if (line) {
      line.parts[0].hint = 'fǎn jǐng rù shēn lín'
      line.src = audio('lu_zhai_03')
    }
  }
  unit.taps = []
  const notes = poems[unit.id]
  for (const line of unit.lines) {
    line.parts.forEach((part, row) => {
      const words = row ? {} : notes?.words[line.index] || {}
      const hints = part.hint.split(/\s+/)
      let i = 0
      part.cells = Array.from(part.text, c => {
        if (!/[一-龥]/.test(c)) return { c }
        const hint = hints[i++]
        const cell = { c, hint, poly: polyphonic.includes(c), src: audio(syllable(hint)), index: unit.taps.length }
        unit.taps.push(cell)
        return cell
      })
      for (const [word, meaning] of Object.entries(words)) {
        const start = part.text.indexOf(word)
        if (start < 0) continue
        const group = part.cells.slice(start, start + word.length)
        const key = unit.id + '_' + line.index + '_' + start
        const term = { word, meaning, hint: group.map(c => c.hint).join(' '),
          src: audio(audioRevisions[key] || key) }
        group.forEach(cell => { cell.term = term })
      }
    })
  }
  return esc(notes?.meaning || '')
}

export function poemSegment(line) {
  const rows = line.parts.map(part => {
    const text = part.cells.map(({ c, hint, poly, term, index }, pos, cells) => {
      if (!hint) return '<span class="ls-punct">' + esc(c) + '</span>'
      const label = c + ' ' + hint + (poly ? '，多音字' : '') + (term ? '，听' + term.word + '的释义' : '')
      let html = `<button class="ls-char${poly ? ' ls-poly' : ''}" data-act="char:${index}" aria-label="${esc(label)}"><ruby>${esc(c)}<rt>${esc(hint)}</rt></ruby></button>`
      if (term && term !== cells[pos - 1]?.term) html = '<span class="ls-term ' +
        (term.word.length === 1 ? 'ls-dot' : 'ls-underline') + '">' + html
      if (term && term !== cells[pos + 1]?.term) html += '</span>'
      return html
    }).join('')
    return '<span class="ls-row">' + text + '</span>'
  }).join('')
  const label = line.index ? '朗读整句 ' + line.parts[0].text : '朗读题目和作者'
  return `<div class="ls-seg${line.index ? '' : ' ls-title'}"><div>${rows}</div>
    <button data-act="line:${line.index}" class="ls-speak" aria-label="${esc(label)}">${speaker}</button></div>`
}

export function explain(cell) {
  const { term, c, hint, poly } = cell
  const note = poly ? '<small>多音字 · ' + esc(c) + ' 读 ' + esc(hint) + '</small>' : ''
  return `<b>${esc(term?.word || c)}</b> <span>${esc(term?.hint || hint)}</span>${note}` +
    (term ? '<p>' + esc(term.meaning) + '</p>' : '')
}
