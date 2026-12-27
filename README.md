<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/Cinema-Journal-App/.github/main/profile/images/AppIcon-Dark.png">
    <img src="https://raw.githubusercontent.com/Cinema-Journal-App/.github/main/profile/images/AppIcon.png" width="76" alt="影见">
  </picture>
</p>
<h1 align="center">影见 · Cinema Journal for Web</h1>
<p align="center"><em>A local-first cinema journal for browsers, macOS and Windows.</em></p>
<p align="center">
  <a href="https://beetya.ng/cinemajournal">官网</a> ·
  <a href="https://github.com/Cinema-Journal-App">全平台</a> ·
  <a href="https://beetya.ng/movie/">打开网页版</a> ·
  <a href="docs/guide.md#部署">部署与配置</a> ·
  <a href="https://beetya.ng/movie/privacy">隐私政策</a>
</p>

<p align="center">
  <a href="https://github.com/Cinema-Journal-App/cinema-journal-web/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/Cinema-Journal-App/cinema-journal-web/actions/workflows/ci.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/license-MIT-b45309"></a>
</p>

打开[在线演示](https://beetya.ng/movie/)，从一张票根开始整理观影记录。按日期翻票根，在海报墙回看重刷的电影，或用表格批量整理。点开一场电影，就能找回当时的座位、原票和散场后的随笔。

<p align="center">
  <img src="docs/web-tickets.png" width="100%" alt="影见票根首页，今日场次《雾港来信》，下方按年展示电影、影院、座位和票价">
</p>
<p align="center"><sub><a href="https://github.com/Cinema-Journal-App/cinema-journal-core/blob/main/docs/p1/sample.json">跨平台示例片库</a> · 36 场观影 · 30 部影片 · 11 家影院 · 8 座城市</sub></p>

## 本地运行

使用 Node.js 22 和 npm。开发服务器默认监听 [localhost:3000](http://localhost:3000)。

```sh
git clone https://github.com/Cinema-Journal-App/cinema-journal-web.git movie-tracker
cd movie-tracker
npm ci
npm run dev
```

```sh
npm run lint
npm test
npm run build
```

构建产物位于 `dist/`。首次打开会在海报墙按场次展示 [185 场演示记录](src/data/movies.json)。点「按影片」可折叠重看，也可以切换到「票根」。演示修改只在本次浏览中生效，新增或导入后只显示自己的记录。

## 从票根到年报

- 按 `N` 记一笔，或直接粘贴、拖入多张票。本机识票会校正倾斜、分辨主票和副券，标出需要核对的栏。只记得月份可填 `2026.07.?`，找到原票后点「补全那条」。
- 按 `/` 搜索，输入「北京 万达」可直接进入对应分店。点年份跳到月份，详情左右翻页只浏览当前结果。票根和海报墙切换、调整列数时保留浏览位置。
- 首页左右滑动查看今日、待看和往年回顾，点「换一批」刷新回顾。放映时可以快滑连翻、随机换序或翻面看票根。点统计图表回到具体场次，分享横票、竖票和年度报告。
- 点影片、影院或城市总数，进入片名纠错、影院总览或观影地图。核对同音错字、片名异写和相近分店，批量改名前可预览涉及的场次。
- 在「数据」中导入 JSON、CSV 或影见完整备份。部署到 HTTPS 后，支持的浏览器可安装到主屏幕，离线重新打开片库。详见[使用指南](docs/guide.md)。

## 选择运行方式

| 运行方式 | 入口 | WebDAV 连接 |
| --- | --- | --- |
| 浏览器 / PWA | [静态托管与 Cloudflare Worker](docs/guide.md#部署) | 自部署时配置同源代理与主机白名单 |
| macOS / Windows | [Tauri 2](src-tauri) · `npx tauri dev` | 桌面端直接连接 |
| iOS / Android 网页外壳 | [Capacitor](capacitor.config.ts) · `npm run cap:sync` | 原生网络接口直接连接 |

独立原生客户端分别在 [SwiftUI](https://github.com/Cinema-Journal-App/cinema-journal-swiftui)、[Android Compose](https://github.com/Cinema-Journal-App/cinema-journal-android) 和 [HarmonyOS ArkUI](https://github.com/Cinema-Journal-App/cinema-journal-arkui) 仓库。它们与网页共享[同步协议](https://github.com/Cinema-Journal-App/cinema-journal-swiftui/blob/main/docs/sync-protocol.md)和完整备份格式。

## 开发入口

- [首页](src/pages/Home.tsx) · [票根与海报墙](src/sections/JournalGrid.tsx) · [场次详情](src/sections/MovieDetail.tsx) · [记录表格](src/sections/RecordsTable.tsx) · [片库整理](src/sections/CatalogDialog.tsx) · [观影地图](src/sections/ViewingMap.tsx)
- [片库状态](src/hooks/useMovies.ts) · [统计计算](src/lib/stats.ts) · [备份](src/lib/backup.ts) · [WebDAV](src/lib/webdav.ts)
- [本机 OCR](src/lib/ocr.ts) · [云端识票](src/lib/vision.ts) · [票根卡片](src/lib/ticketCard.ts) · [年度报告](src/lib/reviewCard.ts)
- [完整使用与部署指南](docs/guide.md) · [Worker 配置示例](wrangler.toml.example) · [桌面构建工作流](.github/workflows/desktop-release.yml)

## 数据与隐私

网页将记录和设置保存在当前浏览器的 `localStorage`，票根原图、影片资料与评分保存在 IndexedDB。**原图只在本机留档，不随 WebDAV 同步，也不进入备份。** 清除站点数据前请导出完整备份，并在场次详情中单独下载要保留的原图。完整备份可能包含明文 TMDB 和 OMDb 密钥，独立的设置备份还可能包含同步凭据。请勿把这些文件或原始票根贴到公开 Issues。

本机 OCR 使用随网站部署的识别引擎和语言包。云端识票逐张确认，发送前会遮挡检测到的二维码和条形码。地图默认使用本地轮廓。选择街道模式后，网页通过 OpenStreetMap 加载地图，通过 Photon 查询所选城市尚未定位的影院。网页版还加载 [vibecafe.ai](https://vibecafe.ai) 的访问统计脚本，自部署可在 [index.html](index.html) 中移除。

## 素材与许可

轮廓图使用 [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/) 数据。城市坐标和票面标志与[影见共享核心](https://github.com/Cinema-Journal-App/cinema-journal-core)共用。街道图使用 [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright) 数据。影见图标、院线与制式标志、影片海报和服务商商标归各自权利人所有。详见[素材与许可说明](https://github.com/Cinema-Journal-App/.github/blob/main/ASSETS.md)。

片名比对使用 fast2s 的繁简字表和 rust-pinyin 的拼音数据，见[字典来源与许可](public/dictionaries-license.txt)。本仓库代码采用 [MIT 许可证](LICENSE)。第三方依赖遵循各自的许可。
