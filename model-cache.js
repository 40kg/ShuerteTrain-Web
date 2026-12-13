// Keep long model transfers out of a single service worker fetch event.
// The URL of the assembled model stays stable for Vosk and its extracted data.
const release = 'ecaa4c7b66d6'
const {size, step, hash, parts} = {"size": 41355586, "step": 1048576, "hash": "c1affbc0fb1e34ee09c02390c50352f21cc290a7d7bf44743b06df0556d5efde", "parts": ["4258abfc19e378907dfcf84a5c68f84144e37dfc74b15ae8a81f6cab9294799e", "cc1726e6abd1f4e221833f746fccbec2ed475601fe92ec8450dc3af37c22991b", "b20cb009c58655f382f7f6aec2256622ce42ccdba7b314c8e01001ff48beba62", "7318fe7ddfefc99a825137c0efdbb834669858136dc9adf7d94616b6aa5c9dcc", "84666cfc0a270216aac1d9cf44cef28e42357cfbb4cbca207a5ba6760034e6f2", "369529f7db98b47c92b8f1c07efecc355c98519559c7b19c062a170bdb8cd6c9", "87541ed1b451c550092c029f96cbc7d27f6bfc12f7f93e2ebd5829dc031bf1e7", "22a477457b6303e792b34d86e8411c52b8f72343b41fb4ef118c36b67339fe83", "d06be6275b2ccb4567365e34b9d73ea0dad83593ec5b4dff90774c3d4e311644", "9247bfddc31fdb1e996d8127120087a82fa6d700d952cec30ef7ebe266cb6832", "d4f82f5e3823f6ab4b1dc097882742d92daf46b6a16499d24dc4976193c6deec", "bf5a86f3a4c250115a3b973cb020a0e20057ce78de88d8de2916e5bb4dbc24bb", "5eaa4fda230946057f3d973ae98679bc8d725a51fce1a10076ccd04c938967b1", "f56540ee676945f0200355bd3d3ddcea36a4405854960ff6c3d2df6b2998e0ea", "e1e7b5e5ff9b4d0820a9e63ffe97c9b83371da2b028aa96001cf09e79bd6e016", "7076e36d123f7a6664056617ecc0bc3c7a89ca779ae512df6db128e4996e740f", "0c39ddead562ad06de2046bb8135a8231858e748f3a7874a97c572102e8bf2eb", "547df700396d3fcd9a1fd617d722068bc1b15ccbf9aa633ee7963356a01cd058", "970dcf9ca49d3206045eb65e750518e642cc9df382e557fba0871c55cc06411f", "2d9403c0ad8d1c0daa6dd405501ae5c42e4b855bd92fff2ebcd68fa2cfa434d6", "eb0eb9f81d817a55511d6d81dbf3694766e6995abd343ac5e4de2845a7b80862", "7686a45c038f3f1a1462b60be65e7b0114953b0c338d8ed8dc97a44198b7c658", "0f68a25aa1adfeea2b79cc5d6c1c6ffcba5201f06513732c37f7150c8bfd1943", "e29e534f434f0321f25242bb6abb0d638a6a651e72a5422360c924484c5c7507", "ec4d3ca55b2f5a687b9f5d3eea16a5648344053ff11ff5825ba438fa316c23b6", "b02af1ebb34b9e8015f14c58a8dd8328566f92749f2a38328e36f765cddb5949", "c602b3f2dfc12d354a743411c71002cea05410ff14c76ec0b3197ef84bd9aae2", "9442a6acfba46dfc565a453eff90b51d7d792a2381276e5b881feb8865c7b83c", "b31634edfd9725e22aae6cfc5fccb9043a3c9d355efb657f29d088cd828b2a36", "d294095150a9e2d5d7793754f3bb5f06668c13a5dfa35b280ea6bb6fd534266c", "1dac6fae206b2615853e050df71c756eed4221f0ca8b9d3936ba442df0b42daf", "2de81dfc94548575d558b9b90668513ac51a611a9292787c9941c0b0bfe532c4", "039208484842afd28bb780aa8a298b91fb92a7462f60ca2253568ef321c46f1e", "07bf354b793e63e9c4c741dfa5a10a62cecf8f7f6171d3582698642ce6f385ee", "2f7fcb23729e9eb6a6b29c5f73e277d1119378bb183f85db1a99635f899546e5", "4b22b301c053d5571c2deffa713c6ed94b0f09cf93bae5a01542e9ae44e87c1e", "bd361d6c028996dc8898d4e9db3082bbdb864f8aac7fb03a529dda090a8bf0a7", "09a8ee8caaf2a208d754394a1e7d9a95e8d161fb0795b995593da588d2716226", "fdb59ef0ad03e29e807cf7389c3abd1b18df9cfc9064ce17c31c7f69186d557d", "d59424ac8c31aa59b98e622c3dac03a29d1a0af3fb19914cb1c7b6772f92439f"]}
const scope = new URL('./', location.href)
const target = new URL('model.bin?hash=' + hash, scope).href
const partKey = i => target + '&part=' + i
let transfer
const listeners = new Set()

async function valid(blob, digest) {
  if (!blob) return false
  const bytes = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('') === digest
}

async function read(cache, url, digest) {
  try {
    const response = await cache.match(url)
    if (response?.status !== 200) return
    const blob = await response.blob()
    if (await valid(blob, digest)) return blob
  } catch { /* Replace an unreadable entry. */ }
}

async function part(cache, i) {
  const key = partKey(i)
  const previous = await read(cache, key, parts[i])
  if (previous) return previous
  const end = Math.min(size, (i + 1) * step) - 1
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController()
    let timer
    function received() {
      clearTimeout(timer)
      timer = setTimeout(() => controller.abort(), 90000)
    }
    received()
    try {
      const response = await fetch(key + (attempt ? '&retry=' + Date.now() : ''), {
        headers:{Range:'bytes=' + i * step + '-' + end}, cache:'no-store', signal:controller.signal
      })
      if (!response.ok) throw Error('模型下载失败')
      const reader = response.body.getReader()
      const chunks = []
      while (true) {
        const {done, value} = await reader.read()
        if (done) break
        received()
        chunks.push(value)
      }
      const blob = new Blob(chunks)
      // Simple local servers may return the entire archive instead of a range.
      if (response.status === 200 && blob.size === size && await valid(blob, hash)) return blob
      if (response.status !== 206 || !await valid(blob, parts[i])) throw Error('模型分段校验失败')
      await cache.put(key, new Response(blob))
      return blob
    } catch (error) {
      if (attempt) throw error
    } finally { clearTimeout(timer) }
  }
}

async function save() {
  const cache = await caches.open('schulte-' + scope.pathname + '-' + release)
  if (await read(cache, target, hash)) return
  // Probe the first range before starting concurrent requests to avoid
  // downloading multiple copies from a server which ignores Range.
  const blobs = [await part(cache, 0)]
  let model = blobs[0]
  if (model.size !== size) {
    let next = 1, complete = 0, failure
    function completed(i) {
      complete++
      for (const report of listeners) report(Math.floor(100 * complete / parts.length), i)
    }
    completed(0)
    await Promise.all(Array.from({length:6}, async () => {
      while (!failure && next < parts.length) {
        const i = next++
        try {
          blobs[i] = await part(cache, i)
          if (blobs[i].size === size) throw Error('服务器分段响应异常')
          completed(i)
        } catch (error) { failure = error }
      }
    }))
    if (failure) throw failure
    model = new Blob(blobs, {type:'application/octet-stream'})
    if (!await valid(model, hash)) throw Error('模型校验失败')
  }
  await cache.put(target, new Response(model))
  await Promise.all(parts.map((_, i) => cache.delete(partKey(i))))
}

export async function saveModel(report) {
  if (report) listeners.add(report)
  try {
    if (!transfer) transfer = save().finally(() => { transfer = null })
    await transfer
  } finally { listeners.delete(report) }
}
