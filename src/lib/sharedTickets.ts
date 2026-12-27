/** 只在从系统分享面板打开时读取，取出的图片跟普通选图共用核对和留档流程。 */
export async function takeSharedTickets(): Promise<File[]> {
  const url = new URL(location.href)
  if (!url.searchParams.has('ticket-share')) return []
  const key = url.href
  url.searchParams.delete('ticket-share')
  history.replaceState(history.state, '', url)
  const inbox = await caches.open('yingjian-share')
  const response = await inbox.match(key)
  if (!response) return []
  try {
    const form = await response.formData()
    const images = form.getAll('ticket').filter((file): file is File => file instanceof File && file.type.startsWith('image/'))
    if (!images.length) throw new Error('分享内容中没有图片')
    return images
  } finally {
    await inbox.delete(key)
  }
}
