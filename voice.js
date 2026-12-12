// The recording never leaves this device. Load the existing small English model on demand.
const modelURL = new URL('./model.bin?v=a57de8d6164d2dec', location.href)
let loading, session, clearing

// vosk-browser 0.0.8 mounts IDBFS at /vosk and turns each URL into a directory.
// Other apps on this origin can share FILE_DATA. Only scan keys (not the 68 MB
// file contents) and require an exact model directory before deleting anything.
function removeExtracted(allVersions) {
  const directory = url => '/vosk/' + url.href.replace(/\W/g, '_')
  const current = directory(modelURL)
  const prefixes = [directory(new URL('./model.bin?v=', location.href))]
  if (allVersions) prefixes.push(directory(new URL('./_apk/model.bin?v=', location.href)))
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) return resolve()
    const request = indexedDB.open('/vosk')
    let missing = false
    request.onupgradeneeded = () => {
      // Do not create a database for users who never started voice practice.
      missing = true
      request.transaction.abort()
    }
    request.onerror = () => missing ? resolve() : reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      try {
        if (!db.objectStoreNames.contains('FILE_DATA')) return resolve()
        const tx = db.transaction('FILE_DATA', 'readwrite')
        tx.oncomplete = () => resolve()
        tx.onabort = () => reject(tx.error)
        const store = tx.objectStore('FILE_DATA')
        for (const prefix of prefixes) {
          const scan = store.openKeyCursor(IDBKeyRange.bound(prefix, prefix + '\uffff'))
          scan.onsuccess = () => {
            const cursor = scan.result
            if (!cursor) return
            const version = cursor.key.slice(prefix.length).split('/', 1)[0]
            if (prefix + version === current || allVersions && /^[a-f0-9]{16}$/.test(version)) {
              store.delete(cursor.key)
            }
            cursor.continue()
          }
        }
      } catch (error) {
        reject(error)
      } finally {
        db.close()
      }
    }
  })
}

export async function clearModelCache() {
  if (!clearing) {
    session?.abort()
    session = loading = null
    clearing = removeExtracted(true).finally(() => { clearing = null })
  }
  return clearing
}

// The worker can report download errors separately from "load". Release failed
// workers so a later attempt can start over when the network is available.
function loadModel(signal) {
  return new Promise((resolve, reject) => {
    const model = new window.Vosk.Model(modelURL.href, -2)
    let timer = setTimeout(fail, 120000)
    const service = navigator.serviceWorker
    function progress({data}) {
      if (data?.type !== 'model-progress') return
      clearTimeout(timer)
      timer = setTimeout(fail, 120000)
    }
    service?.addEventListener('message', progress)
    function stopWatching() {
      clearTimeout(timer)
      service?.removeEventListener('message', progress)
    }
    function fail() {
      stopWatching()
      // The wrapper's terminate message assumes the model has finished loading.
      // Cancel the actual worker too so a pending download cannot repopulate IDB.
      if (model.ready) model.terminate()
      model.worker.terminate()
      reject(Error('跟读模型加载失败'))
    }
    signal.addEventListener('abort', fail, {once: true})
    model.worker.addEventListener('error', fail, {once: true})
    model.addEventListener('error', fail, {once: true})
    model.on('load', message => {
      if (!message.result) return fail()
      stopWatching()
      model.removeEventListener('error', fail)
      resolve(model)
    })
  })
}

async function load(signal) {
  if (!window.Vosk) {
    await new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.src = './vosk.js?v=82a862501364'
      script.onload = resolve
      script.onerror = reject
      document.head.append(script)
    })
  }
  const response = await fetch('./assets/english/words/g1a.txt', {signal})
  if (!response.ok) throw Error('词表加载失败')
  const text = await response.text()
  const words = text.split(/\r?\n/).filter(line => line.startsWith('word\t')).map(line => line.split('\t')[1].toLowerCase())
  if (signal.aborted) return null
  try {
    const model = await loadModel(signal)
    return {model, words, signal}
  } catch {
    // A damaged extraction can still have extracted.ok. Let the next explicit
    // attempt rebuild it, without repeatedly starting workers on this failure.
    if (!signal.aborted) await removeExtracted(false)
    return null
  }
}
export function prepareModel() {
  if (clearing) return Promise.resolve(null)
  if (!loading) {
    const owner = session = new AbortController()
    loading = load(owner.signal).catch(() => null).then(result => {
      if (!result && owner === session) session = loading = null
      return owner.signal.aborted ? null : result
    })
  }
  return loading
}
export async function recognize(blob, word) {
  let timer, recognizer, signal, cancel
  try {
    const timeout = new Promise(resolve => { timer = setTimeout(() => resolve(null), 12000) })
    const loaded = await Promise.race([prepareModel(), timeout])
    if (!loaded) return null
    const {model, words} = loaded
    const rate = 16000
    const audio = await new OfflineAudioContext(1, 1, rate).decodeAudioData(await blob.arrayBuffer())
    signal = loaded.signal
    if (signal.aborted) return null
    const target = word.trim().toLowerCase()
    const grammar = JSON.stringify([target, ...words.filter(w => w !== target), '[unk]'])
    recognizer = new model.KaldiRecognizer(rate, grammar)
    const result = new Promise(resolve => {
      cancel = () => resolve(null)
      signal.addEventListener('abort', cancel, {once: true})
      recognizer.on('error', () => resolve(null))
      recognizer.on('result', event => {
        const heard = event.result.text.trim().toLowerCase().replace(/\s+/g, ' ')
        resolve((' ' + heard + ' ').includes(' ' + target + ' '))
      })
      // Short clips cut tight to the first or last phoneme need quiet frames
      // on both sides. Keep the original recording unchanged for playback.
      const samples = new Float32Array(audio.length + rate * .30)
      samples.set(audio.getChannelData(0), rate * .10)
      recognizer.acceptWaveformFloat(samples, rate)
      recognizer.retrieveFinalResult()
    })
    return await Promise.race([result, timeout])
  } catch {
    return null
  } finally {
    clearTimeout(timer)
    if (cancel) signal.removeEventListener('abort', cancel)
    if (!signal?.aborted) recognizer?.remove()
  }
}
