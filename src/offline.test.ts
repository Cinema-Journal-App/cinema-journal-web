import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest'
// @ts-expect-error Cloudflare Worker 入口为纯 JS
import worker from '../worker.js'

const scope = 'https://example.com/movie/'
const entry = 'assets/index-new.js'
const home = (file = entry) => new Response(`<script type="module" src="/movie/${file}"></script>`, {
  headers: { 'Content-Type': 'text/html; charset=utf-8' },
})
const script = () => new Response('export {}', { headers: { 'Content-Type': 'text/javascript' } })

it('分包缺失时不将 SPA 首页作为长期缓存的脚本返回', async () => {
  const env = { BASE_PATH: '/movie', ASSETS: { fetch: async () => home() } }
  const response = await worker.fetch(new Request(scope + entry), env)
  expect(response.status).toBe(404)
  expect(response.headers.get('Cache-Control')).toBe('no-store')
  expect((await worker.fetch(new Request(scope), env)).status).toBe(200)
})

const sw = Object.assign(new EventTarget(), { registration: { scope } })
const put = vi.fn()
beforeAll(async () => {
  vi.stubGlobal('self', sw)
  vi.stubGlobal('build', { entry, files: ['./', entry] })
  vi.stubGlobal('caches', { open: async () => ({ put }) })
  // @ts-expect-error 离线脚本由 Vite 注入构建入口后直接运行
  await import('./offline.js')
})
beforeEach(() => { put.mockClear() })
afterAll(() => vi.unstubAllGlobals())

function install(page: Response, asset: Response) {
  vi.stubGlobal('fetch', async (url: string) => url === scope ? page : asset)
  return new Promise<void>(waitUntil => {
    sw.dispatchEvent(Object.assign(new Event('install'), { waitUntil }))
  })
}

it('首页仍指向旧入口时不写入离线缓存', async () => {
  await expect(install(home('assets/index-old.js'), script())).rejects.toThrow('首页')
  expect(put).not.toHaveBeenCalled()
})

it('脚本地址返回 200 HTML 或 404 时不安装残缺版本', async () => {
  await expect(install(home(), home())).rejects.toThrow('HTML')
  await expect(install(home(), new Response(null, { status: 404 }))).rejects.toThrow('加载失败')
  expect(put).not.toHaveBeenCalled()
})

it('首页和脚本匹配时一起缓存', async () => {
  await install(home(), script())
  expect(put.mock.calls.map(([url]) => url)).toEqual([scope, scope + entry])
})
