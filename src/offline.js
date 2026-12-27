// 构建时由 Vite 在脚本开头写入 build.entry 和 build.files。
const home = self.registration.scope
const prefix = 'yingjian-app:' + home + ':'
const version = prefix + build.entry
const assets = new Set(build.files.map(path => new URL(path, home).href))

self.addEventListener('install', event => {
  event.waitUntil(caches.open(version).then(cache => cache.addAll([...assets])))
})

self.addEventListener('message', event => {
  if (event.data === 'activate') event.waitUntil(self.skipWaiting())
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const old = (await caches.keys()).filter(name => name.startsWith(prefix) && name !== version)
    await Promise.all(old.map(name => caches.delete(name)))
    await self.clients.claim()
  })())
})

// 接收系统分享的图片，跨页面跳转暂存一次。表单取出后立即移除。
async function receiveTicket(request) {
  const next = new URL(home)
  next.searchParams.set('ticket-share', crypto.randomUUID())
  const inbox = await caches.open('yingjian-share')
  await inbox.put(next.href, new Response(request.body, {
    headers: { 'Content-Type': request.headers.get('Content-Type') },
  }))
  return Response.redirect(next.href, 303)
}

async function localResource(request, url, ocr) {
  // 页面更新不清除已经下载的本机识票引擎与语言包。
  const cache = await caches.open(ocr ? 'yingjian-tesseract7:' + home : version)
  const saved = await cache.match(url)
  if (saved) return saved
  const response = await fetch(request)
  if (ocr && response.ok) await cache.put(url, response.clone()).catch(() => {})
  return response
}

self.addEventListener('fetch', event => {
  const request = event.request
  if (request.method === 'POST' && request.url === home + 'share-ticket') {
    event.respondWith(receiveTicket(request))
    return
  }
  if (request.method !== 'GET' || !request.url.startsWith(home)) return
  const url = new URL(request.url)
  // 首页带启动参数时也读离线页面，分享参数只用于在本机取图。
  if (request.mode === 'navigate') url.search = ''
  const ocr = url.href.startsWith(home + 'tess/') || url.href.startsWith(home + 'tessdata/')
  if (assets.has(url.href) || ocr) event.respondWith(localResource(request, url.href, ocr))
})
