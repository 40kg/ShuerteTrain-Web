import {root, resetScreen, back, get, set, sound, toast, play} from './common.js?v=f0445911fb5c'
import {training} from './training.js?v=f0445911fb5c'
import {lessons} from './lessons.js?v=f0445911fb5c'
import {english} from './english.js?v=f0445911fb5c'
import {reading} from './reading.js?v=f0445911fb5c'
import {bindOrientation} from './orientation.js?v=f0445911fb5c'
import {startProgress} from './progress.js?v=f0445911fb5c'
import {startServices, bindOffline, closeSettings} from './offline.js?v=f0445911fb5c'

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
  lock:'<rect x="4" y="10" width="16" height="12" rx="3"/><path d="M7 10V7a5 5 0 0 1 10 0v3m-5 5v2"/>',
  erase:'<path d="M9 4h11q2 0 2 2v12q0 2-2 2H9L2 12Z M11 9l6 6m0-6-6 6"/>',
  sound:'<path d="M3 9h4l5-5v16l-5-5H3Z M16 8q4 4 0 8M19 5q7 7 0 14"/>',
  mute:'<path d="M3 9h4l5-5v16l-5-5H3ZM16 9l6 6m0-6-6 6"/>',
  trophy:'<path d="M6 3h12v5c0 10-12 10-12 0ZM6 5H2q0 6 5 6m11-6h4q0 6-5 6m-5 4v6m-5 0h10"/>',
  arrow:'<path d="M4 12h16m-7-7 7 7-7 7"/>',
  settings:'<path d="M4 6h4m4 0h8M4 12h9m4 0h3M4 18h3m4 0h9"/><circle cx="10" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="9" cy="18" r="2"/>',
  repair:'<path d="M12 2 4 5v6q0 7 8 11 8-4 8-11V5Z M8.5 11.5l2.5 2.5 4.5-5"/>',
  rotate:'<rect x="4.5" y="7" width="15" height="10" rx="2"/><path d="M3 7a10 10 0 0 1 11-5l2 1m-1-2 1 2-2 1M21 17a10 10 0 0 1-11 5l-2-1m1 2-1-2 2-1"/>',
  download:'<path d="M12 3v12m-5-5 5 5 5-5M3 15v4q0 2 2 2h14q2 0 2-2v-4"/>',
  update:'<path d="M20 11a8 8 0 1 0-2.4 6.7M20 5v6h-6M12 16V8m-3 3 3-3 3 3"/>',
}
const icon = name => '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true">' + paths[name] + '</svg>'
const orientationButton = '<button id="orientation">' + icon('rotate') + '<span></span></button>'
const logo = '<h1 class="brand" aria-label="夏夏爱学习">' + [...'夏夏爱学习'].map(t => '<span>' + t + '</span>').join('') + '</h1>'
const scenery = '<div class="sky" aria-hidden="true"><i></i><i></i><i></i></div>'
const find = selector => root.querySelector(selector)
let active = 'locked', category = 0, digits = '', checking = false
let unlocked = false
const pinHash = 'e39eef82f61b21e2e7f762fcc4307358f165757f2e77ec855d6992f7e0191932'

// Keep the display awake across lessons, reading and downloads. Track the
// request itself so leaving the page before it resolves still releases it.
let screenRequest, retryScreenAt = 0
function releaseScreen() {
  screenRequest?.then(lock => lock.release()).catch(() => {})
  screenRequest = null
  retryScreenAt = 0
}
function keepScreenOn() {
  if (!unlocked || document.hidden || screenRequest || !navigator.wakeLock?.request || Date.now() < retryScreenAt) return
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

function showLock() {
  closeSettings()
  unlocked = false
  releaseScreen()
  digits = ''
  active = 'locked'
  resetScreen()
  root.innerHTML = `${scenery}${orientationButton}
    ${'serviceWorker' in navigator ? `<button id="repair">${icon('repair')}修复</button>` : ''}
    <div class="gate">
    <div class="mascot">${logo}<img src="./bunny.svg" alt=""></div>
    <section class="pad">
      <h2>${icon('lock')}请输入访问密码</h2>
      <div class="pins" aria-label="四位数字密码"><i></i><i></i><i></i><i></i></div>
      <div class="pin-error" role="alert"></div>
      <div class="keypad">
        ${[1,2,3,4,5,6,7,8,9,'清空',0,'退格'].map(key =>
          `<button data-key="${key}" aria-label="${key}">${key === '退格' ? icon('erase') : key}</button>`).join('')}
      </div>
    </section></div>`
  find('.keypad').onclick = event => {
    const key = event.target.closest('[data-key]')?.dataset.key
    if (key) enterDigit(key)
  }
  bindOrientation()
  if ('serviceWorker' in navigator) bindOffline()
  find('.brand').onclick = bounce
  window.schulteReady = true
}
function bounce() {
  find('.brand')?.animate([{transform:'scale(1)'},{transform:'scale(1.09) rotate(-3deg)'},{transform:'scale(1)'}], {duration:390})
}
function progress() {
  root.querySelectorAll('.pins i').forEach((el,i) => el.classList.toggle('filled',i < digits.length))
}
async function enterDigit(key) {
  if (active !== 'locked' || checking) return
  find('.pin-error').textContent = ''
  if (key === '清空') digits = ''
  else if (key === '退格') digits = digits.slice(0,-1)
  else if (/^[0-9]$/.test(key)) digits += key
  progress()
  if (digits.length !== 4) return
  checking = true
  // A local access gate only. No session token or successful PIN is persisted.
  let ok
  try {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(digits))
    ok = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2,'0')).join('') === pinHash
  } catch {
    // Non-secure LAN previews on devices without Web Crypto.
    ok = digits === String(2 ** 10)
  }
  digits = ''
  if (!ok) {
    progress()
    find('.pin-error').textContent = '密码不对，再试一次'
    checking = false
    find('.pins').animate?.([{transform:'translateX(-7px)'},{transform:'translateX(7px)'},{transform:'translateX(0)'}], {duration:160,iterations:2})
    return
  }
  await startProgress(importProgress, showHome)
  checking = false
  unlocked = true
  keepScreenOn()
  showHome()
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
  if (!unlocked) return
  active = 'home'
  resetScreen(showHome)
  const items = groups[category][1]
  root.innerHTML = `${scenery}<div class="hub">
    <header><button id="relock" aria-label="锁定">${icon('lock')}<span>锁定</span></button>${logo}
      <div class="view-actions">${orientationButton}<button id="audio" aria-label="音效${sound() ? '开':'关'}">${icon(sound() ? 'sound':'mute')}<span>音效${sound() ? '开':'关'}</span></button></div></header>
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
  find('#relock').onclick = showLock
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
  if (!unlocked || active === 'home') return false
  back()
  return true
}
window.addEventListener('popstate', () => {
  if (window.schulteBack() && active !== 'home') history.pushState({inside:true}, '')
})
window.addEventListener('keydown', event => {
  if (event.altKey || event.metaKey || event.ctrlKey || event.repeat) return
  if (!document.querySelector('#resource-panel').hidden) {
    if (event.key === 'Escape') closeSettings()
    return
  }
  if (!unlocked) {
    if (/^\d$/.test(event.key)) enterDigit(event.key)
    else if (event.key === 'Backspace') enterDigit('退格')
    else if (event.key === 'Escape' || event.key === 'Delete') enterDigit('清空')
    else return
    event.preventDefault()
  } else if (event.key === 'Escape') window.schulteBack()
})
window.addEventListener('pageshow', event => { if (event.persisted) showLock() })

showLock()
startServices()
