import { useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { Button } from './ui/button'

export default function AppUpdate() {
  const [update, setUpdate] = useState<ServiceWorkerRegistration>()

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js').then(registration => {
      if (registration.waiting) setUpdate(registration)
      function watch() {
        const worker = registration.installing
        if (!worker) return
        worker.onstatechange = () => {
          if (worker.state === 'installed' && navigator.serviceWorker.controller) setUpdate(registration)
        }
      }
      registration.onupdatefound = watch
      watch()
    }).catch(() => console.warn('未能安装离线资源，断网时可能无法重新打开影见'))
  }, [])

  if (!update) return null
  return <div className="mb-3 flex items-center justify-between gap-2 rounded-xl border bg-muted/50 px-3 py-2 text-sm" role="status">
    影见新版已就绪
    <Button size="sm" variant="outline" onClick={() => {
      if (!update.waiting) return location.reload()
      navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true })
      update.waiting.postMessage('activate')
    }}><RefreshCw />刷新使用新版</Button>
  </div>
}
