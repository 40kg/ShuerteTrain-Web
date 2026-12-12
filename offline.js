import {get, set, toast} from './common.js?v=7d2cd3e1f178'

const version = '7d2cd3e1f178'
const service = navigator.serviceWorker
let registration
let state = get('offlineRelease', '') === version ? 'saved' : 'idle'
let hint = '', progress = null
const labels = {idle:'离线下载', preparing:'正在准备', downloading:'正在下载', saved:'已离线保存', error:'点击重试'}
const busy = () => state === 'preparing' || state === 'downloading'

// Start installing at page load. Only download the full library after confirmation.
export function registerOffline() {
  registration = service.register('./sw.js?v=7d2cd3e1f178', {updateViaCache:'none'}).catch(() => null)
}

export function bindOffline() {
  document.querySelector('#offline').onclick = requestDownload
  render()
}

function render() {
  const button = document.querySelector('#offline')
  if (!button) return
  button.dataset.state = state
  button.disabled = busy()
  button.style.setProperty('--progress', (progress || 0) + '%')
  button.querySelector('span').textContent = labels[state] + (progress == null ? '' : ' ' + progress + '%')
  const note = document.querySelector('#offline-hint')
  if (note.textContent !== hint) note.textContent = hint
}

function show(next, message = '', percent = null) {
  state = next
  hint = message
  progress = percent
  render()
}

async function requestDownload() {
  if (busy()) return
  const prompt = state === 'saved' ? '重新检查离线资源并补齐缺失文件？'
    : '下载全部课本、朗读、绘本和跟读模型，约 137 MB。建议连接 Wi-Fi，并保持网页打开。'
  const retry = state === 'error'
  if (!retry && !confirm(prompt)) return

  const preparing = '准备好后会自动下载，请保持页面打开'
  const downloading = '正在保存离线内容，请保持页面打开'
  show('preparing', preparing)
  let worker, port, timer, finished = false

  function close() {
    finished = true
    clearTimeout(timer)
    port?.close()
    worker?.removeEventListener('statechange', checkWorker)
  }
  function fail(reason) {
    close()
    show('error', reason)
  }
  // Restart on progress, so a long, healthy transfer is never cut short.
  function watchProgress() {
    clearTimeout(timer)
    timer = state === 'preparing'
      ? setTimeout(() => fail('准备超时，请检查网络后重试'), 90000)
      : setTimeout(() => fail('下载长时间没有进度，请检查网络后重试'), 300000)
  }
  function connect(command, receive) {
    port?.close()
    const channel = new MessageChannel()
    port = channel.port1
    port.onmessage = ({data}) => { if (!finished) receive(data) }
    try { worker.postMessage(command, [channel.port2]) }
    catch { fail('离线功能暂时不可用，请重试') }
  }
  function checkWorker() {
    if (worker.state === 'redundant') {
      fail(state === 'preparing' ? '准备失败，请检查网络和剩余空间' : '网页已更新，请重试下载')
    } else if (worker.state === 'activated' && state === 'preparing') {
      show('downloading', downloading, 0)
      watchProgress()
      connect('offline', data => {
        if (data.error) return fail('下载中断，请检查网络和剩余空间')
        if (!data.done) {
          watchProgress()
          return show('downloading', downloading, data.progress)
        }
        close()
        if (data.version !== version) return show('error', '网页版本已变化，请重新打开页面')
        set('offlineRelease', data.version)
        show('saved')
        toast('离线内容已就绪')
      })
    }
  }

  watchProgress()
  try {
    let reg = await registration
    // A previous automatic install may already have failed before this tap.
    if (!reg?.installing && !reg?.waiting && !reg?.active) {
      registerOffline()
      reg = await registration
    } else if (retry && reg.active && !reg.installing && !reg.waiting) {
      // An unsuccessful update can leave the previous release in control.
      await reg.update().catch(() => {})
    }
    if (finished) return
    worker = reg?.installing || reg?.waiting || reg?.active
    if (!worker) return fail('无法准备离线内容，请检查网络和浏览器设置')
    worker.addEventListener('statechange', checkWorker)
    if (worker.state === 'installing') {
      connect('preparation', data => {
        if (state !== 'preparing') return
        watchProgress()
        show('preparing', preparing, data.progress)
      })
    }
    checkWorker()
  } catch {
    if (!finished) fail('无法准备离线内容，请检查网络后重试')
  }
}
