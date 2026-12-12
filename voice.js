// The recording never leaves this device. Load the existing small English model on demand.
let loading

// The worker can report download errors separately from "load". Release failed
// workers so a later attempt can start over when the network is available.
function loadModel() {
  return new Promise((resolve, reject) => {
    const url = new URL('./model.bin?v=a57de8d6164d2dec', location.href)
    const model = new window.Vosk.Model(url.href, -2)
    const timer = setTimeout(fail, 120000)
    function fail() {
      clearTimeout(timer)
      model.terminate()
      reject(Error('跟读模型加载失败'))
    }
    model.addEventListener('error', fail, {once: true})
    model.on('load', message => {
      if (!message.result) return fail()
      clearTimeout(timer)
      model.removeEventListener('error', fail)
      resolve(model)
    })
  })
}

async function load() {
  if (!window.Vosk) {
    await new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.src = './vosk.js?v=34da973da5a2'
      script.onload = resolve
      script.onerror = reject
      document.head.append(script)
    })
  }
  const response = await fetch('./assets/english/words/g1a.txt')
  if (!response.ok) throw Error('词表加载失败')
  const text = await response.text()
  const words = text.split(/\r?\n/).filter(line => line.startsWith('word\t')).map(line => line.split('\t')[1].toLowerCase())
  const model = await loadModel()
  return {model, words}
}
export function prepareModel() {
  if (!loading) loading = load().catch(() => { loading = null; return null })
  return loading
}
export async function recognize(blob, word) {
  let timer, recognizer
  try {
    const timeout = new Promise(resolve => { timer = setTimeout(() => resolve(null), 12000) })
    const loaded = await Promise.race([prepareModel(), timeout])
    if (!loaded) return null
    const {model, words} = loaded
    const rate = 16000
    const audio = await new OfflineAudioContext(1, 1, rate).decodeAudioData(await blob.arrayBuffer())
    const target = word.trim().toLowerCase()
    const grammar = JSON.stringify([target, ...words.filter(w => w !== target), '[unk]'])
    recognizer = new model.KaldiRecognizer(rate, grammar)
    const result = new Promise(resolve => {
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
    recognizer?.remove()
  }
}
