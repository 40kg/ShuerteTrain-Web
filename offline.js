import {root, get, set, toast} from './common.js?v=3dcda4d65c9c'
import {showProgress} from './progress.js?v=3dcda4d65c9c'
import {saveModel} from './model-cache.js?v=3dcda4d65c9c'
import {clearModelCache} from './voice.js?v=3dcda4d65c9c'
import {watchUpdates, renderUpdate, updating} from './updates.js?v=3dcda4d65c9c'

const version = '3dcda4d65c9c'
const service = navigator.serviceWorker
let registration
const offlineRelease = get('offlineRelease', '')
let state = offlineRelease === version ? 'saved' : offlineRelease === 'incomplete' ? 'paused' : 'idle'
let hint = '', progress = null
const labels = {idle:'离线下载', paused:'继续下载', preparing:'正在准备', checking:'正在检查', clearing:'正在清理', model:'跟读模型', downloading:'正在下载', saved:'已离线保存', error:'点击重试'}
const busy = () => ['preparing','checking','clearing','model','downloading'].includes(state)
// Only a successful integrity check and model assembly can mark a download complete.
const percentSaved = ({saved, total}) => Math.min(99.99, Math.floor(10000 * saved / total) / 100)

// Start installing at page load. Only download the full library after confirmation.
function registerOffline() {
  registration = service.register('./sw.js?v=3dcda4d65c9c', {updateViaCache:'none'}).catch(() => null)
}

export function startServices() {
  if (service) registerOffline()
  if (service && state === 'paused') restoreProgress()
  watchUpdates(render)
}

async function restoreProgress() {
  try {
    const {active} = await service.ready
    if (state !== 'paused') return
    if (new URL(active.scriptURL).searchParams.get('v') !== version) {
      service.addEventListener('controllerchange', restoreProgress, {once:true})
      return
    }
    const {port1, port2} = new MessageChannel()
    port1.onmessage = ({data}) => {
      port1.close()
      if (state === 'paused' && data.total) show('paused', '', percentSaved(data))
    }
    active.postMessage('offline-progress', [port2])
  } catch { /* Recheck on the next tap if the worker is being replaced. */ }
}

const find = id => document.getElementById(id)
const panel = find('resource-panel')
let report = '', checking = false, clearError = ''

// A previously complete library can lose files even without a version change.
service?.addEventListener('message', ({data}) => {
  if (data?.type !== 'missing' || data.version !== version || state !== 'saved') return
  set('offlineRelease', 'incomplete')
  checking = true
  report = '离线内容不完整，请联网后检查并修复'
  show('error', report)
})

function selectPage(progress) {
  find('resources-page').hidden = progress
  find('progress-page').hidden = !progress
  find('resources-tab').setAttribute('aria-pressed', String(!progress))
  find('progress-tab').setAttribute('aria-pressed', String(progress))
  if (progress) showProgress()
  panel.querySelector('section').scrollTop = 0
}
find('resources-tab').onclick = () => selectPage(false)
find('progress-tab').onclick = () => {
  if (!find('settings-tabs').hidden) selectPage(true)
}

export function bindOffline() {
  const button = find('settings') || find('repair')
  button.onclick = () => {
    find('resource-title').textContent = button.id === 'settings' ? '设置' : '资源修复'
    find('settings-tabs').hidden = button.id !== 'settings' || !service
    selectPage(!service)
    panel.hidden = false
    root.inert = true
    render()
    find('close-settings').focus()
  }
  if (find('offline')) find('offline').onclick = () => requestDownload(state === 'error' && checking)
  render()
}

export function closeSettings() {
  if (panel.hidden) return false
  if (state === 'clearing') return true
  panel.hidden = true
  root.inert = false
  find('settings-tabs').hidden = true
  find('progress-page').hidden = true
  render()
  const button = find('settings') || find('repair')
  button?.focus()
  return true
}
find('close-settings').onclick = closeSettings
panel.onclick = event => { if (event.target === panel) closeSettings() }
find('check-resources').onclick = () => requestDownload(true)
find('clear-resources').onclick = async () => {
  if (busy() || updating() || !confirm('清空本设备上的资源缓存并重新加载？离线使用需要重新下载。学习记录、设置和导入的书会保留。')) return
  const previous = state
  clearError = ''
  show('clearing', '正在检查连接并清理缓存…')
  try { await window.rebuildSite(clearModelCache) }
  catch (error) {
    clearError = error.message
    show(previous, previous === 'error' ? report : '')
  }
}

function render() {
  renderUpdate(busy() || !panel.hidden)
  const label = labels[state] + (progress == null ? '' : ' ' + progress.toFixed(2) + '%')
  if (!panel.hidden) {
    find('check-resources').disabled = find('clear-resources').disabled = busy() || updating()
    find('close-settings').disabled = find('progress-tab').disabled = state === 'clearing'
    find('check-scope').textContent = get('offlineRelease', '')
      ? '核对全部离线文件，只补齐缺失或损坏的内容。'
      : '核对基础文件和已缓存的课程，只修复异常内容。'
    const text = busy() ? (progress == null ? hint : label) : clearError || report
    find('resource-status').textContent = text
    find('resource-status').classList.toggle('issue', state === 'error' || !!clearError)
  }
  const button = find('offline')
  if (!button) return
  button.dataset.state = state
  button.disabled = busy() || updating()
  button.toggleAttribute('data-paused', updating())
  button.style.setProperty('--progress', (progress || 0) + '%')
  button.querySelector('span').textContent = label
  const note = find('offline-hint')
  if (note.textContent !== hint) note.textContent = hint
}

function show(next, message = '', percent = null) {
  state = next
  hint = message
  progress = percent
  render()
}

async function requestDownload(manual = false) {
  if (busy() || updating()) return
  const prompt = state === 'saved' ? '重新检查全部离线资源并修复损坏或缺失的文件？'
    : state === 'paused' ? '继续下载离线内容？会保留已下载的文件，只补齐缺失或损坏的内容。建议连接 Wi-Fi。'
    : '下载全部课本、朗读、绘本和跟读模型，约 137 MB。建议连接 Wi-Fi，并保持网页打开。'
  const retry = state === 'error'
  if (!manual && !retry && !confirm(prompt)) return
  checking = manual || state === 'saved'
  const full = !manual || !!get('offlineRelease', '')
  if (!checking) set('offlineRelease', 'incomplete')
  clearError = report = ''
  const preparing = checking ? '准备好后会自动检查，请保持页面打开' : '准备好后会自动下载，请保持页面打开'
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
    report = reason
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
  async function complete(data) {
    if (data.error) {
      if (full) set('offlineRelease', 'incomplete')
      return fail('保存中断，请检查网络和剩余空间后重试')
    }
    if (!data.done) {
      watchProgress()
      if (data.resume) return connect({type:'check', full, resume:data.resume}, complete)
      return show(checking ? 'checking' : 'downloading', hint, checking ? data.progress : percentSaved(data))
    }
    if (data.version !== version || data.count == null) return fail('网页版本已变化，请重新打开页面')
    if (data.needsModel && !data.failed) {
      const update = (percent, part) => {
        if (finished) return
        if (data.plan) {
          if (part != null) data.plan.saved += data.plan.parts[part]
          percent = percentSaved(data.plan)
        }
        watchProgress()
        show('model', '正在分段保存跟读模型，请保持页面打开', percent)
      }
      update(null)
      try {
        await saveModel(update)
        data.repaired++
      } catch { data.failed++ }
      if (finished) return
    }
    if (data.failed) {
      if (full) set('offlineRelease', 'incomplete')
      return fail('有 ' + data.failed + ' 个文件未能保存，请检查网络和剩余空间后重试')
    }
    close()
    if (full) set('offlineRelease', data.version)
    report = '检查完成，共 ' + data.count + ' 个文件，' + (data.repaired ? '已补齐或修复 ' + data.repaired + ' 个。' : '全部正常。')
    show(full ? 'saved' : 'idle')
    if (panel.hidden) toast(checking ? report : '离线内容已就绪')
  }
  function checkWorker() {
    if (worker.state === 'redundant') {
      fail(state === 'preparing' ? '准备失败，请检查网络和剩余空间' : '网页已更新，请重试下载')
    } else if (worker.state === 'activated' && state === 'preparing') {
      show(checking ? 'checking' : 'downloading', checking ? '正在校验并修复资源，请保持页面打开' : downloading)
      watchProgress()
      connect(checking ? {type:'check', full} : 'offline', complete)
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
    if (worker && new URL(worker.scriptURL).searchParams.get('v') !== version) {
      return fail('网页和离线资源版本不同，请联网重新打开页面')
    }
    if (!worker) return fail('无法准备离线内容，请检查网络和浏览器设置')
    worker.addEventListener('statechange', checkWorker)
    if (worker.state === 'installing') {
      connect('preparation', data => {
        if (state !== 'preparing') return
        watchProgress()
        show('preparing', '基础文件 ' + data.prepared + '/' + data.total + '，' + preparing)
      })
    }
    checkWorker()
  } catch {
    if (!finished) fail('无法准备离线内容，请检查网络后重试')
  }
}
