let database: Promise<IDBDatabase> | undefined
function openMedia() {
  if (!database) {
    database = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('yingjian-media', 1)
      request.onupgradeneeded = () => {
        request.result.createObjectStore('photos')
        request.result.createObjectStore('films')
        request.result.createObjectStore('ratings')
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    database.catch(() => { database = undefined })
  }
  return database
}

export async function mediaRequest<T>(storeName: 'photos' | 'films' | 'ratings', mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await openMedia()
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(storeName, mode)
    const req = run(tx.objectStore(storeName))
    tx.oncomplete = () => resolve(req.result)
    tx.onabort = () => reject(tx.error)
  })
}
