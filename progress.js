import {get, set, storedKeys, watchStorage, importSettings, toast} from './common.js?v=a509922353b2'
import {refreshOrientation} from './orientation.js?v=a509922353b2'

const format = 'shuerte-progress'
const limit = 256 * 1024
const android = Number(navigator.userAgent.match(/\bShuerteApp\/(\d+(?:\.\d+)?)/)?.[1]) >= 2.2
const find = id => document.getElementById(id)
const encode = value => new TextEncoder().encode(JSON.stringify(value))
const date = time => new Date(time).toLocaleString('zh-CN', {hour12:false})
let current, history = [], refreshHome, nativeError = false, persistent = false
let serial = Promise.resolve(), revision = 0, picking = false

// Only known game settings and progress can cross the app or document boundary.
// Imported books, PIN state, migration markers and cache metadata are device-local.
function accepted(key, value) {
  if (/^(sound|landscape|book_chinese|english_repeat_line)$/.test(key)) return typeof value === 'boolean'
  if (key === 'board_shape') return ['pebble','circle','heart','honeycomb','target','triangle','brick'].includes(value)
  if (/^(recite|english|book)_mode$/.test(key)) return ['POEM','LINE','ALL','SELECTED'].includes(value)
  if (/^((recite|english|book)_selected|g\d+[ab]\.mastered)$/.test(key)) {
    return Array.isArray(value) && value.length <= 4096 &&
      value.every(item => typeof item === 'string' && item.length <= 512)
  }
  if (!Number.isSafeInteger(value) || value < 0) return false
  return /^(best|date)_([3-7]|shape_[a-z]+_[3-7]|poem_[a-z_]{1,80})$/.test(key) ||
    /^(chapter|position\d{1,2}|g\d+[ab]\.index)$/.test(key)
}

function collect() {
  const items = {}
  for (const key of storedKeys()) {
    const value = get(key)
    if (accepted(key, value)) items[key] = value
  }
  return items
}
function ordered(data) {
  return Object.fromEntries(Object.keys(data).sort().map(key => [key, data[key]]))
}
const same = (a, b) => JSON.stringify(ordered(a)) === JSON.stringify(ordered(b))

async function snapshot(data, savedAt = Date.now()) {
  const record = {format, version:1, savedAt, data:ordered(data)}
  const digest = await crypto.subtle.digest('SHA-256', encode(record))
  record.checksum = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('')
  if (encode(record).length > limit) throw Error('存档超过大小限制')
  return record
}
async function valid(record) {
  if (!record || record.format !== format || record.version !== 1 || Object.keys(record).length !== 5 ||
      !Number.isSafeInteger(record.savedAt) || record.savedAt <= 0 || record.savedAt > 8640000000000000 ||
      !record.data || typeof record.data !== 'object' || Array.isArray(record.data)) return false
  const items = Object.entries(record.data)
  if (!items.length || items.length > 2048 || !items.every(([key, value]) => accepted(key, value))) return false
  return record.checksum === (await snapshot(record.data, record.savedAt)).checksum
}

function native(op, snapshot) {
  const result = JSON.parse(window.prompt('ShuerteProgress/1', JSON.stringify({op, snapshot})))
  if (!result?.ok) throw Error('安卓存档不可用')
  return result
}

// Group changes made together (such as a score and its timestamp). Web storage
// is synchronous. A revision newer than the native snapshot survives a process
// exit between the web write and the Android acknowledgement.
let canSave = false
function changed(key, value) {
  if (accepted(key, value)) saveChanges()
}
// A rotation on the password screen should survive a subsequent native restore.
watchStorage(changed)

function saveChanges() {
  const previous = get('progressStamp', 0)
  const time = Math.max(Date.now(), Number.isSafeInteger(previous) ? previous + 1 : 0)
  set('progressStamp', time)
  if (!canSave) return
  const id = ++revision
  serial = serial.then(async () => {
    if (id !== revision) return
    const data = {...current?.data, ...collect()}
    if (current && same(data, current.data)) return
    const next = await snapshot(data, time)
    if (id !== revision) return
    native('save', next)
    if (current) history = [current, ...history].filter(item => !same(item.data, data)).slice(0, 3)
    current = next
    nativeError = false
    render()
  }).catch(() => {
    if (!nativeError) toast('安卓自动备份失败，请在设置中导出存档')
    nativeError = true
    render()
  })
}

async function requestPersistence() {
  try {
    if (!navigator.storage?.persisted) return
    persistent = await navigator.storage.persisted()
    if (!persistent && !get('persistenceAsked', false) && navigator.storage.persist) {
      set('persistenceAsked', true)
      persistent = await navigator.storage.persist()
    }
    render()
  } catch { /* A denied request never blocks the password screen. */ }
}

// Only read native data after a successful PIN. Prefer the newest valid copy,
// fill missing keys, and run the older v1 migration only if no backup exists.
export async function startProgress(migrate, refresh) {
  refreshHome = refresh
  requestPersistence()
  if (!android) return migrate()
  await serial
  canSave = false
  watchStorage(null)
  try {
    const saved = native('read')
    const copies = []
    for (const item of [saved.current, ...saved.history]) if (await valid(item)) copies.push(item)
    current = copies.shift()
    history = copies
    if (saved.current && !current) throw Error('存档校验失败')
    nativeError = false
    if (current) {
      const local = collect()
      const newer = get('progressStamp', 0) > current.savedAt
      const merged = newer ? {...current.data, ...local} : {...local, ...current.data}
      if (!same(merged, local)) {
        for (const [key, value] of Object.entries(merged)) set(key, value)
        toast('已从安卓备份恢复进度')
      }
      if (!newer) set('progressStamp', current.savedAt)
      set('migrated', true)
      refreshOrientation()
    } else await migrate()
    canSave = true
    const data = collect()
    if (Object.keys(data).length && (!current || !same(data, current.data))) {
      saveChanges()
      await serial
    }
  } catch {
    nativeError = true
    toast('未能读取安卓备份，已保留网页进度，请重新打开重试')
  } finally { watchStorage(changed) }
}

function notice(text, failed = false) {
  const status = find('progress-status')
  status.textContent = text
  status.classList.toggle('issue', failed)
  if (text && !find('progress-page').hidden) status.scrollIntoView({block:'nearest'})
}

function render() {
  if (find('progress-page').hidden) return
  const stamp = current?.savedAt || get('progressStamp', 0)
  const last = get('lastExport', 0)
  find('storage-label').textContent = nativeError ? '安卓备份暂不可用' :
    android ? '安卓自动备份' : window.isAndroidApp ? '请升级至安卓 v2.2' :
    persistent ? '浏览器已允许持久保存' : '仅保存在当前浏览器'
  find('storage-label').classList.toggle('issue', nativeError)
  find('progress-time').textContent = stamp
    ? (current ? '最近备份 ' : '最近保存 ') + date(stamp) : '产生进度后会自动保存'
  find('export-time').textContent = last ? '最近导出 ' + date(last) : '尚未导出存档'
  const select = find('history-list')
  find('history-row').hidden = !history.length
  if (history.length) {
    select.replaceChildren(...history.map((item, i) => new Option(date(item.savedAt).replace(/^\d{4}\//, ''), i)))
  }
  find('export-progress').disabled = picking
}

export function showProgress() {
  notice('')
  render()
}

function exported() {
  set('lastExport', Date.now())
  render()
}
window.addEventListener('schulte-export', ({detail}) => {
  if (!picking) return
  picking = false
  if (detail === 'saved') {
    exported()
    notice('存档文件已保存')
  } else if (detail === 'cancelled') notice('已取消导出')
  else notice('保存失败，请重新选择文件位置', true)
  render()
})

find('export-progress').onclick = async () => {
  try {
    if (window.isAndroidApp && !android) return notice('请覆盖安装安卓 v2.2 后导出存档', true)
    const data = collect()
    if (!Object.keys(data).length) return notice('暂时没有可导出的进度')
    const record = await snapshot(data)
    if (android) {
      picking = true
      render()
      native('export', record)
    } else {
      const link = document.createElement('a')
      link.href = URL.createObjectURL(new Blob([encode(record)], {type:'application/json'}))
      link.download = '夏夏爱学习-存档-' + date(record.savedAt).replace(/\D/g, '') + '.json'
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 30000)
      exported()
      notice('已发起下载，请保管好存档文件')
    }
  } catch {
    picking = false
    render()
    notice('导出失败，请检查浏览器或设备存储', true)
  }
}

async function apply(record, fromHistory) {
  if (!await valid(record)) throw Error()
  if (find('resource-panel').hidden || find('progress-page').hidden) return
  const action = fromHistory ? '恢复' : '导入'
  if (!confirm('确定' + action + ' ' + date(record.savedAt) + ' 的存档？同名进度和设置将被覆盖，其他记录和导入的书会保留。')) return
  try { importSettings(record.data) }
  catch { return notice('写入失败，请检查设备存储空间后重试', true) }
  saveChanges()
  await serial
  refreshOrientation()
  refreshHome()
  render()
  notice('已' + action + '存档' + (nativeError ? '，安卓备份暂不可用' : ''), nativeError)
}

find('import-progress').onclick = () => {
  notice('')
  find('progress-file').click()
}
find('progress-file').onchange = async event => {
  const file = event.target.files[0]
  event.target.value = ''
  if (!file) return
  try {
    if (file.size > limit) throw Error()
    await apply(JSON.parse(await file.text()), false)
  } catch { notice('存档文件无效或已损坏，未导入', true) }
}
find('restore-progress').onclick = async () => {
  try { await apply(history[find('history-list').selectedIndex], true) }
  catch { notice('历史存档无法读取', true) }
}
