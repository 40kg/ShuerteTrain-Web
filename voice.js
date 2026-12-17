// vosk-browser 0.0.8 mounts IDBFS at /vosk and turns each URL into a directory.
// Other apps on this origin can share FILE_DATA. Only scan keys (not the 68 MB
// file contents) and require an exact model directory before deleting anything.
export function clearModelCache() {
  const directory = url => '/vosk/' + url.href.replace(/\W/g, '_')
  const prefixes = [directory(new URL('./model.bin?v=', location.href))]
  prefixes.push(directory(new URL('./_apk/model.bin?v=', location.href)))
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
            if (/^[a-f0-9]{16}$/.test(version)) {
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
