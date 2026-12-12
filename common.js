// All screens share one sound channel, one history boundary and the Android preference names.
export const root = document.querySelector('#app')
const prefix = 'schulte.v2.'
const memory = new Map()
let noticeTimer, backHandler, returnHome
const cleanup = new Set()

export function toast(message) {
  const tip = document.querySelector('#notice')
  tip.textContent = message
  tip.hidden = false
  clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => { tip.hidden = true }, 2800)
}

export function esc(value) {
  return String(value).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[c])
}

export function get(key, fallback) {
  if (memory.has(key)) return memory.get(key)
  try {
    const raw = localStorage.getItem(prefix + key)
    if (raw !== null) return JSON.parse(raw)
  } catch { /* Local storage may be disabled. */ }
  return fallback
}
export function set(key, value) {
  try {
    localStorage.setItem(prefix + key, JSON.stringify(value))
    memory.delete(key)
  } catch {
    memory.set(key, value)
    toast('设备存储不可用，进度仅在本次打开期间保留')
  }
}
export const sound = () => get('sound', true)
export const onLeave = callback => cleanup.add(callback)
export const onBack = callback => { backHandler = callback }
export const home = () => returnHome?.()
export const back = () => (backHandler || home)()
export function resetScreen(onHome) {
  returnHome = onHome
  backHandler = null
  for (const release of cleanup) release()
  cleanup.clear()
  stop()
  root.replaceChildren()
  root.scrollTop = 0
  root.className = ''
}

const player = new Audio()
let generation = 0
export function stop() {
  generation++
  player.onended = player.onerror = null
  player.pause()
  if (player.hasAttribute('src')) {
    player.removeAttribute('src')
    player.load()
  }
}
export function play(src, onEnded, onError) {
  const token = ++generation
  const fail = () => {
    if (generation !== token) return
    generation++
    if (onError) onError()
    else toast('暂时无法播放，请联网后重试')
  }
  player.onerror = fail
  player.onended = () => {
    if (generation === token) onEnded?.()
  }
  player.src = src
  player.play().catch(fail)
  return player
}

let hold
player.addEventListener('playing', async () => {
  try {
    if (!hold && navigator.wakeLock) {
      hold = await navigator.wakeLock.request('screen')
      if (player.paused) releaseScreen()
    }
  } catch { /* Battery saver or browser policy can prevent a wake lock. */ }
})
function releaseScreen() {
  hold?.release().catch(() => {})
  hold = null
}
player.addEventListener('pause', releaseScreen)
player.addEventListener('emptied', releaseScreen)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stop()
})
