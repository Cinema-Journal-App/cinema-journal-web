import { useSyncExternalStore } from 'react'
import { todayStamp } from '@/lib/download'

function subscribe(refresh: () => void) {
  let timer: ReturnType<typeof setTimeout>
  function schedule() {
    clearTimeout(timer)
    const now = new Date()
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
    timer = setTimeout(schedule, midnight.getTime() - now.getTime())
    refresh()
  }
  schedule()
  document.addEventListener('visibilitychange', schedule)
  return () => {
    clearTimeout(timer)
    document.removeEventListener('visibilitychange', schedule)
  }
}

export function useToday() {
  return useSyncExternalStore(subscribe, todayStamp)
}
