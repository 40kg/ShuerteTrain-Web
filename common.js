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
// A single hook covers scores, lesson selections, reading position and preferences.
let onChange
export function watchStorage(callback) { onChange = callback }
export function storedKeys() {
  const keys = new Set(memory.keys())
  try {
    for (const name of Object.keys(localStorage)) {
      if (name.startsWith(prefix)) keys.add(name.slice(prefix.length))
    }
  } catch { /* Web storage may be disabled. */ }
  return keys
}

export function set(key, value) {
  try {
    localStorage.setItem(prefix + key, JSON.stringify(value))
    memory.delete(key)
  } catch {
    memory.set(key, value)
    toast('网页存储不可用，请导出存档以保留进度')
  }
  onChange?.(key, value)
}

// Validate imports first. Roll back the entire batch on a quota or storage error.
export function importSettings(data) {
  const before = new Map()
  try {
    for (const [key, value] of Object.entries(data)) {
      const name = prefix + key
      before.set(name, localStorage.getItem(name))
      localStorage.setItem(name, JSON.stringify(value))
    }
  } catch (error) {
    for (const [name, value] of [...before].reverse()) {
      if (value === null) localStorage.removeItem(name)
      else localStorage.setItem(name, value)
    }
    throw error
  }
  for (const key of Object.keys(data)) memory.delete(key)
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

// Only retry published media. Imports, microphone recordings and external
// links must never be sent to the site's cache repair endpoint.
const site = new URL('./', location.href)
function repairURL(src) {
  const url = new URL(src, site)
  if (!url.href.startsWith(site.href) || url.searchParams.get('repair') === '1') return
  const path = url.pathname.slice(site.pathname.length)
  if (!/^(?:(?:assets|raw)\/.+\.(?:m4a|wav|png|jpg)|bunny\.svg|cover\.jpg)$/.test(path)) return
  url.searchParams.set('repair', '1')
  return url.href
}

// Image errors don't bubble. Delay cover/page fallbacks until the second error.
root.addEventListener('error', event => {
  const image = event.target
  if (!(image instanceof HTMLImageElement)) return
  const retry = repairURL(image.src)
  if (!retry) return
  event.stopPropagation()
  image.src = retry
}, true)

// Keep one element per channel so timed highlights follow the same clock
// even when a failed media range request is retried as a complete file.
export function audioChannel(player = new Audio()) {
  let generation = 0, request, clip, watchdog
  function release() {
    clearTimeout(watchdog)
    player.ontimeupdate = null
    request?.abort()
    request = null
    if (clip) URL.revokeObjectURL(clip)
    clip = null
  }
  function stop() {
    generation++
    player.onended = player.onerror = null
    player.pause()
    if (player.hasAttribute('src')) {
      player.removeAttribute('src')
      player.load()
    }
    release()
  }
  // Every sequence depends on its completion callback. A silent interruption
  // must not leave it waiting forever. Explicit stop() cancels the timer.
  function play(src, onEnded, onError, {from, blob, stallTimeout = onEnded ? 6000 : 0} = {}) {
    stop()
    const retry = repairURL(src)
    async function attempt(url, start, data) {
      const token = ++generation
      function fail(error) {
        if (generation !== token) return
        const position = player.currentTime || start || 0
        stop() // An error event and a rejected play() can report the same failure.
        if (retry && url !== retry && error?.name !== 'NotAllowedError') {
          return attempt(retry, position)
        }
        if (onError) onError()
        else toast('暂时无法播放，请联网后重试')
      }
      try {
        // Word taps also need a seekable file when a server doesn't support ranges.
        if (start !== undefined && !data) {
          const controller = request = new AbortController()
          const timeout = setTimeout(() => controller.abort(), 15000)
          try {
            const response = await fetch(url, {
              cache: url === retry ? 'no-store' : 'default', signal: controller.signal
            })
            if (!response.ok || response.status === 206) throw Error(url)
            data = await response.blob()
            if (generation !== token) return
          } finally {
            clearTimeout(timeout)
            if (request === controller) request = null
          }
        }
        player.onerror = fail
        player.onended = () => {
          if (generation !== token) return
          generation++
          release()
          onEnded?.()
        }
        if (data) clip = URL.createObjectURL(data)
        player.src = clip || url
        if (start) player.currentTime = start
        // Interrupted playback can leave play() pending or pause without an error.
        // Reuse the bounded full-file retry, including its generation checks.
        if (stallTimeout) {
          let position = -1
          const monitor = () => {
            if (token !== generation || position === player.currentTime) return
            position = player.currentTime
            clearTimeout(watchdog)
            watchdog = setTimeout(() => {
              if (token !== generation) return
              if (player.ended) player.onended()
              else if (position !== player.currentTime) monitor()
              else fail()
            }, stallTimeout)
          }
          player.ontimeupdate = monitor
          monitor()
        }
        await player.play()
      } catch (error) { fail(error) }
    }
    attempt(src, from, blob)
    return player
  }
  return {play, stop}
}

const player = new Audio()
export const {play, stop} = audioChannel(player)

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
