import {root, resetScreen, back, get, set, sound, toast, play} from './common.js?v=5cb34a01ebfb'
import {training} from './training.js?v=5cb34a01ebfb'
import {lessons} from './lessons.js?v=5cb34a01ebfb'
import {english} from './english.js?v=5cb34a01ebfb'
import {reading} from './reading.js?v=5cb34a01ebfb'
import {bindOrientation} from './orientation.js?v=5cb34a01ebfb'
import {startProgress} from './progress.js?v=5cb34a01ebfb'
import {startServices, bindOffline, closeSettings} from './offline.js?v=5cb34a01ebfb'

window.isAndroidApp = navigator.userAgent.includes('ShuerteApp/2')
const groups = [
  ['舒尔特方格', [
    ['numbers','数字方格','3 至 7 阶，按顺序找数字','grid',training],
    ['shapes','不规则舒尔特','七种形状，每局新布局','shapes',training],
    ['poems','古诗找字','逐字找出诗句','scroll',training]
  ]],
  ['语文', [
    ['pinyin','拼音','声母、韵母点读','ā',training],
    ['recite','诗词','看拼音，听古诗','scroll',lessons],
    ['chinese','语文课本','一年级上册','book',lessons],
    ['reading','课外阅读','读故事，听朗读','reading',reading]
  ]],
  ['英语', [
    ['alphabet','字母','大小写对照点读','Aa',training],
    ['english','英语课本','一年级上下册','book',lessons],
    ['books','绘本','有趣的字母系列','picture',english],
    ['words','单词','五步闯关练习','words',english]
  ]]
]
const paths = {
  sound:'<path d="M3 9h4l5-5v16l-5-5H3Z M16 8q4 4 0 8M19 5q7 7 0 14"/>',
  mute:'<path d="M3 9h4l5-5v16l-5-5H3ZM16 9l6 6m0-6-6 6"/>',
  trophy:'<path d="M6 3h12v5c0 10-12 10-12 0ZM6 5H2q0 6 5 6m11-6h4q0 6-5 6m-5 4v6m-5 0h10"/>',
  arrow:'<path d="M4 12h16m-7-7 7 7-7 7"/>',
  settings:'<path d="M4 6h4m4 0h8M4 12h9m4 0h3M4 18h3m4 0h9"/><circle cx="10" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="9" cy="18" r="2"/>',
  rotate:'<rect x="4.5" y="7" width="15" height="10" rx="2"/><path d="M3 7a10 10 0 0 1 11-5l2 1m-1-2 1 2-2 1M21 17a10 10 0 0 1-11 5l-2-1m1 2-1-2 2-1"/>',
  download:'<path d="M12 3v12m-5-5 5 5 5-5M3 15v4q0 2 2 2h14q2 0 2-2v-4"/>',
  update:'<path d="M20 11a8 8 0 1 0-2.4 6.7M20 5v6h-6M12 16V8m-3 3 3-3 3 3"/>',
}
const icon = name => '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true">' + paths[name] + '</svg>'
const orientationButton = '<button id="orientation">' + icon('rotate') + '<span></span></button>'
const logo = '<h1 class="brand" aria-label="夏夏爱学习">' + [...'夏夏爱学习'].map(t => '<span>' + t + '</span>').join('') + '</h1>'
const scenery = '<div class="sky" aria-hidden="true"><i></i><i></i><i></i></div>'
const find = selector => root.querySelector(selector)
let active = 'loading', category = 0

// Keep the display awake across lessons, reading and downloads. Track the
// request itself so leaving the page before it resolves still releases it.
let screenRequest, retryScreenAt = 0
function releaseScreen() {
  screenRequest?.then(lock => lock.release()).catch(() => {})
  screenRequest = null
  retryScreenAt = 0
}
function keepScreenOn() {
  if (active === 'loading' || document.hidden || screenRequest || !navigator.wakeLock?.request || Date.now() < retryScreenAt) return
  const request = screenRequest = Promise.resolve().then(() => navigator.wakeLock.request('screen'))
  function clear() {
    if (screenRequest === request) screenRequest = null
  }
  request.then(lock => {
    if (lock.released) clear()
    else lock.addEventListener('release', clear, {once:true})
  }).catch(() => {
    // Don't repeat a denied request on every tap during a game.
    if (screenRequest === request) retryScreenAt = Date.now() + 30000
    clear()
  })
}
document.addEventListener('visibilitychange', () => document.hidden ? releaseScreen() : keepScreenOn())
window.addEventListener('pagehide', releaseScreen)
// A system release may occur while still visible. Retry on interaction.
document.addEventListener('pointerdown', keepScreenOn, {passive:true})
document.addEventListener('keydown', keepScreenOn)

function bounce() {
  find('.brand')?.animate([{transform:'scale(1)'},{transform:'scale(1.09) rotate(-3deg)'},{transform:'scale(1)'}], {duration:390})
}
async function importProgress() {
  if (!window.isAndroidApp || get('migrated', false)) return
  try {
    const response = await fetch('./local-book/records.json',{cache:'no-store'})
    if (!response.ok) throw Error()
    const data = await response.json()
    for (const [key,value] of Object.entries(data)) {
      if (get(key, undefined) === undefined) set(key,value)
    }
    set('migrated',true)
  } catch { toast('旧版记录暂时无法读取，下次会再试') }
}

function art(name) {
  if (name === 'grid') return '<div class="tile-grid">' + [...'281456793'].map(n => '<i>'+n+'</i>').join('') + '</div>'
  if (name === 'shapes') return '<div class="tile-shapes"><i>3</i><i>1</i><i>2</i></div>'
  if (name === 'reading') return '<img src="./cover.jpg" alt="">'
  if (name === 'picture') return '<img class="little-bunny" src="./bunny.svg" alt="">'
  if (name === 'scroll') return '<div class="tile-scroll">春眠<br>不觉晓</div>'
  if (name === 'book') return '<div class="tile-book"><i></i><i></i><i></i></div>'
  if (name === 'words') return '<div class="tile-words"><span>cat</span><span>dog</span></div>'
  return '<strong>' + name + '</strong>'
}
function showHome() {
  active = 'home'
  resetScreen(showHome)
  const items = groups[category][1]
  root.innerHTML = `${scenery}<div class="hub">
    <header>${orientationButton}${logo}
      <button id="audio" aria-label="音效${sound() ? '开':'关'}">${icon(sound() ? 'sound':'mute')}<span>音效${sound() ? '开':'关'}</span></button></header>
    <nav aria-label="选择学习内容">${groups.map(([name],i) =>
      `<button data-category="${i}" aria-pressed="${category === i}">${name}</button>`).join('')}</nav>
    <section class="tiles ${category ? 'four':''}">${items.map(([id,label,description,image]) =>
      `<button class="tile" data-mode="${id}"><div class="tile-art" aria-hidden="true">${art(image)}</div>
      <b>${label}</b><span>${description}</span><i>${icon('arrow')}</i></button>`).join('')}</section>
    <footer>
      ${category === 0 ? `<button data-mode="records">${icon('trophy')}最高记录</button>` : ''}
      ${'serviceWorker' in navigator ? `<button id="offline" aria-describedby="offline-hint">${icon('download')}<span></span></button>` : ''}
      <button id="settings">${icon('settings')}设置</button>
      <div id="site-update" hidden>
        ${icon('update')}<span role="status"></span>
        <button id="apply-update" class="primary">立即更新</button>
      </div>
      <p id="offline-hint" role="status"></p>
    </footer>
  </div>`
  bindOrientation()
  bindOffline()
  find('.brand').onclick = bounce
  find('#audio').onclick = () => {
    set('sound',!sound())
    showHome()
    if (sound()) play('./raw/sound_button.wav')
  }
  root.querySelectorAll('[data-category]').forEach(button => {
    button.onclick = () => { category = Number(button.dataset.category); showHome() }
  })
  root.querySelectorAll('[data-mode]').forEach(button => {
    button.onclick = () => {
      const mode = button.dataset.mode
      const run = mode === 'records' ? training : items.find(item => item[0] === mode)[4]
      if (!history.state?.inside) history.pushState({inside:true}, '')
      resetScreen(showHome)
      active = mode
      Promise.resolve().then(() => run(mode)).catch(error => {
        console.error(error)
        if (active === mode) { showHome(); toast('内容暂时无法打开，请联网后重试') }
      })
    }
  })
}
window.schulteBack = () => {
  if (closeSettings()) return true
  if (active === 'loading' || active === 'home') return false
  back()
  return true
}
window.addEventListener('popstate', () => {
  if (window.schulteBack() && active !== 'home') history.pushState({inside:true}, '')
})
window.addEventListener('keydown', event => {
  if (event.altKey || event.metaKey || event.ctrlKey || event.repeat) return
  if (event.key === 'Escape') window.schulteBack()
})
window.addEventListener('pageshow', event => { if (event.persisted) keepScreenOn() })

async function start() {
  startServices()
  await startProgress(importProgress, showHome)
  showHome()
  window.schulteReady = true
  keepScreenOn()
}

start()
