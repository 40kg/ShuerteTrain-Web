import {toast} from './common.js?v=3dcda4d65c9c'

// Checking only reads the version file. A page that has already started must
// never navigate on its own, even if the connection comes back mid-lesson.
const version = '3dcda4d65c9c'
const service = navigator.serviceWorker
const interval = 15 * 60 * 1000
let render, target, timer, check, failures = 0
let applying = false, failed = false, ready = false
export const updating = () => applying

export function watchUpdates(refresh) {
  render = refresh
  // Only the first navigation after activation uses the verified entry page.
  if (new URL(location.href).searchParams.get('updated') === version) {
    history.replaceState(history.state, '', './')
    toast('网页已更新')
  }
  window.addEventListener('online', refreshVersion)
  window.addEventListener('pageshow', event => { if (event.persisted) refreshVersion() })
  document.addEventListener('visibilitychange', refreshVersion)
  refreshVersion()
}

function schedule(delay) {
  clearTimeout(timer)
  if (!document.hidden) timer = setTimeout(refreshVersion, delay)
}

async function refreshVersion() {
  clearTimeout(timer)
  check?.abort()
  if (document.hidden || applying) return
  const request = check = new AbortController()
  const timeout = setTimeout(() => request.abort(), 10000)
  try {
    const response = await fetch('./version.json?t=' + Date.now(), {cache:'no-store', signal:request.signal})
    if (!response.ok) throw Error()
    const live = await response.json()
    if (check !== request) return
    if (typeof live?.version !== 'string' || !/^[a-f0-9]{12}$/.test(live.version) ||
        !/^[a-f0-9]{64}$/.test(live.shell?.['index.html'])) throw Error()
    failures = 0
    if (live.version !== target) {
      target = live.version
      failed = ready = false
    }
    render()
    // Retry a previously requested update only on the idle home screen.
    // On success wait for another tap, since the user may now be busy.
    if (failed && service && canSwitch()) return applyUpdate(false)
  } catch {
    if (check === request) failures++
  } finally {
    clearTimeout(timeout)
    if (check === request) {
      check = null
      schedule(failures ? Math.min(15000 * 2 ** (failures - 1), 300000) : interval)
    }
  }
}

function canSwitch() {
  const bar = document.getElementById('site-update')
  return bar && !bar.hidden && !document.hidden
}

export function renderUpdate(blocked) {
  const bar = document.getElementById('site-update')
  if (!bar) return
  bar.hidden = blocked || !target || target === version
  if (bar.hidden) return
  const button = bar.querySelector('button')
  const status = bar.querySelector('span')
  status.textContent = applying ? '正在准备新版…' : failed ? '更新未完成，可继续使用' :
    ready ? '新版已就绪' : '发现新版本'
  button.textContent = failed ? '重试' : '立即更新'
  button.disabled = applying
  button.hidden = applying
  button.onclick = () => applyUpdate(true)
}

// Wait for this specific worker, not serviceWorker.ready (which can resolve
// immediately to the previous release). Reject if installation is rolled back.
async function prepare(next) {
  const url = new URL('./sw.js?v=3dcda4d65c9c', location.href)
  url.search = '?v=' + next
  if (service.controller?.scriptURL === url.href && service.controller.state === 'activated') return
  const registration = service.register(url.href, {updateViaCache:'none'})
  await new Promise((resolve, reject) => {
    let worker, finished = false
    const timeout = setTimeout(() => finish(false), 90000)
    function finish(ok) {
      finished = true
      clearTimeout(timeout)
      worker?.removeEventListener('statechange', changed)
      if (ok) resolve()
      else reject(Error())
    }
    function changed() {
      if (worker.state === 'activated') finish(true)
      if (worker.state === 'redundant') finish(false)
    }
    registration.then(reg => {
      if (finished) return
      worker = [reg.installing, reg.waiting, reg.active].find(item => item?.scriptURL === url.href)
      if (!worker) return finish(false)
      worker.addEventListener('statechange', changed)
      changed()
    }).catch(() => finish(false))
  })
}

async function checkEntry(next) {
  const request = new AbortController()
  const timeout = setTimeout(() => request.abort(), 10000)
  try {
    const entry = await fetch('./?updated=' + next, {cache:'no-store', signal:request.signal})
    if (!entry.ok || !(await entry.text()).includes('app.js?v=' + next)) throw Error()
  } finally { clearTimeout(timeout) }
}

async function applyUpdate(manual) {
  if (applying || !canSwitch()) return
  const home = document.getElementById('site-update')
  const next = target
  applying = true
  check?.abort()
  check = null
  clearTimeout(timer)
  render()
  try {
    if (service) await prepare(next)
    else await checkEntry(next)
    ready = true
    failed = false
    if (manual && home.isConnected && canSwitch()) {
      location.replace('./?updated=' + next)
      return
    }
  } catch {
    failed = true
    ready = false
  } finally {
    applying = false
    render()
    schedule(failed && manual ? 30000 : interval)
  }
}
