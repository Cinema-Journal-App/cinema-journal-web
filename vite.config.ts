import path from "path"
import { readFileSync, readdirSync } from 'node:fs'
import react from "@vitejs/plugin-react"
import { defineConfig, type Plugin } from "vite"
import { inspectAttr } from 'kimi-plugin-inspect-react'
// @ts-expect-error 纯 JS 模块，无类型声明
import { handleDavProxy } from './davProxy.js'

// 开发环境与 worker.js 生产路径同款的 WebDAV 代理中间件；
// 白名单从环境变量 WEBDAV_HOSTS 读（如 WEBDAV_HOSTS=localhost:8787 npm run dev）
function davProxyDev(): Plugin {
  return {
    name: 'dav-proxy-dev',
    configureServer(server) {
      server.middlewares.use('/dav-proxy', (req, res) => {
        void (async () => {
          const chunks: Buffer[] = []
          for await (const c of req) chunks.push(c as Buffer)
          const body = Buffer.concat(chunks)
          const request = new Request('http://localhost/dav-proxy', {
            method: req.method,
            body: body.length > 0 ? body : undefined,
          })
          const response = await handleDavProxy(request, { WEBDAV_HOSTS: process.env.WEBDAV_HOSTS || '' })
          res.statusCode = response.status
          response.headers.forEach((v: string, k: string) => res.setHeader(k, v))
          res.end(Buffer.from(await response.arrayBuffer()))
        })().catch(err => {
          res.statusCode = 500
          res.end(String(err))
        })
      })
    },
  }
}

// 以本次构建的入口文件区分离线版本，分包随首页一起安装。
function offlineApp(): Plugin {
  return {
    name: 'yingjian-offline',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      const entry = Object.values(bundle).find(item => item.type === 'chunk' && item.isEntry)!
      const files = [
        './', 'favicon.svg', 'manifest.webmanifest', 'icons/192.png', 'icons/512.png',
        'maps/earth.json', 'maps/cities.json',
        ...readdirSync('public/logos').filter(name => /\.(svg|png)$/.test(name)).map(name => 'logos/' + name),
        ...Object.keys(bundle).filter(name => name.startsWith('assets/')),
      ]
      const source = 'const build = ' + JSON.stringify({ entry: entry.fileName, files }) + '\n' + readFileSync('src/offline.js', 'utf8')
      this.emitFile({ type: 'asset', fileName: 'sw.js', source })
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ command }) => ({
  base: './',
  // inspectAttr 给每个元素注入源码路径属性，仅开发调试用，不进生产包
  plugins: [command === 'serve' && inspectAttr(), command === 'serve' && davProxyDev(), react(), offlineApp()],
  build: {
    rollupOptions: {
      output: { manualChunks: { react: ['react', 'react-dom/client', 'react-router'] } },
    },
  },
  server: {
    port: 3000,
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
}));
