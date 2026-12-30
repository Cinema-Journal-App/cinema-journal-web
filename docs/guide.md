# 影见 Web 使用与部署指南

[返回项目首页](../README.md) · [在线演示](https://beetya.ng/movie/) · [同步协议](https://github.com/Cinema-Journal-App/cinema-journal-swiftui/blob/main/docs/sync-protocol.md)

## 每天用影见

第一次打开会在海报墙看到 185 场演示记录，每场一张海报。点「票根」可切换视图，下次打开会沿用你的选择。演示修改仅在本次浏览中生效。直接添加自己的第一场，或从「数据」导入记录，首页就会切换到个人片库。

### 记一笔

按 `N` 新增，或把票根图片粘贴、拖到首页。手机上可在选图时使用相册或相机。一次选择多张图片时，按顺序核对。表单里已有草稿时，粘贴或拖入的图片会排在后面。保存后自动打开下一张，也可跳过当前票或清空队列。没有图片时可以直接手填。

- 不记得哪天看的，点「只记月份」或填 `2026.07.?`。找到原票后，输入片名和日期，点「补全那条」。优先找同片同日，再找同月缺日的记录。已有影厅、备注和零元票价会保留。点「改成新增」可找回切换前的草稿。
- 自动填入的栏有勾号，按历史推测、缺少年份或由本机补读的栏会提示核对。相似分店可选择历史写法或用回票面写法，保存后记住改过的名称。遇到跨城同名影院，按票面城市匹配影厅和特效厅。
- 票价可填 `￥４５。５`、`12,50` 或 `1,800`。金额有三位千位分组时按整数处理，币种单独选择。免费票填零，金额未知留空。
- **0.2 自定义栏**　点「添加自定义栏」填写栏名和内容，或直接选用常用栏名。每张票可有多个同名栏。连记时只推荐栏名。分享票根默认隐藏所有自定义栏，在预览中勾选要印出的内容。
- 默认留档原图，可逐张取消。编辑已有记录时，选图或换图保留原来的文字，点「识别」可补空栏。若原图未能保存，可只重试图片，已保存的场次不会重复添加。
- 在详情中查看原票，双击或双指缩放、拖动查看细节，也可下载。删除场次后，可在提示消失前点「撤销」找回场次与原图。
- 如果编辑时同步收到其他设备的删除，草稿仍留在表单里。点「另存为新场次」可保留这次填写的内容。

### 查找和回顾

票根、海报墙和全部记录共用一组搜索与筛选条件。按 `/` 搜索，例如「北京 万达」可分别匹配地区和影院。每个词都要命中，范围包括原片名、海报匹配片名、影院、地区、日期、影厅、座位、制式、特效厅、随笔和自定义栏的栏名与内容。仅输入关键词时可从搜索结果直接进入匹配的分店。还可以叠加年份、月份、地区、影院、制式和「仅有原图」。

| 入口 | 操作 |
| --- | --- |
| 票根与海报墙 | 左右滑动精选卡查看今日、待看、往年同期、随笔和随机回顾。同一天刷新页面，第一批内容保持一致。点年份选月份，滚动时可拖右侧时间轴。点年份旁的播放键放映这一组。右键或长按票根或海报，可编辑、分享、放映或删除。 |
| 海报墙 | 点「按影片」折叠重看，点「按场次」恢复每场一张。顶部放映和详情翻页都会跟随当前筛选与分组。宽屏、窄屏分别记住列数，切换视图和调整宽度时保留浏览位置。缺少图片时用片名生成文字封面，六字以内的汉字和数字竖排。 |
| 场次详情 | 用方向键或左右滑动翻页。页码对应进入时的浏览范围，累计和年内序号按完整片库计算。可直接跳到同片的其他场次。手机上滚到顶部后下拉返回。浏览票根或海报墙时，返回后仍能看到最后翻到的场次。 |
| 全部记录 | 按日期、片名或票价排序，跨币种排序用估算人民币金额，未知票价放最后。勾选后可批量修改地区或删除。 |
| 放映 | 多张海报默认每 6 秒换场。点击翻面，翻面和离开前台时暂停。慢拖逐张查看，快滑可连翻数张，也可用方向键或进度条换场。随机放映从当前场次开始，一轮内不重复，退出随机后保留当前位置。按空格播放或暂停，按 Esc 退出。 |

票根上，同系列的制式和特效厅共用一个主标，2D、3D 和独立音效各自标注。例如在杜比影院观看杜比视界 2D，票根显示杜比影院和 2D。点开详情可分别查看拷贝制式和影厅型号。普通 2D 在 IMAX 厅放映时，2D 排在厅标前面。

### 整理片库

点首页影片、影院或城市总数进入对应页面。片名纠错和影院总览也在「数据」菜单中。

- **片名纠错**会按繁简字形、拼音和匹配结果找出相近片名、疑似错字及需要核对的海报。可以采用匹配片名、换海报、搜索片名后批量改名，或忽略建议。忽略的项目可在同页恢复。
- **影院总览**可按城市和院线交叉筛选。点影院查看首末到访、花费、特效厅、制式和影厅。合并同城分店或修改城市前可预览受影响的场次。原店全部场次迁走时带上手动校正的位置，目标已有的位置优先保留。
- **观影地图**默认使用本地轮廓和城市坐标。点城市查看影院，再点影院查看场次。手机上可拖动列表把手切换高度。切换到「街道」后，通过 OpenStreetMap 加载地图，通过 Photon 查询缺少坐标的城市和所选城市尚未定位的影院。多个候选无法区分时会提示确认位置。浏览器会记住地图选择，自动定位结果仅缓存在本机。可搜索地点、点图或输入经纬度，预览后再保存。手动校正和清除操作可随 WebDAV 同步。

### 统计与分享

在「统计概览」选择年份。手机上左右滑动统计区可切换年份，在精选卡上滑动只切换影片。场次、花费、制式分布、常去影院、二刷榜和观影日历均随年份变化。点月份、制式、榜单或日历中的日期查看对应场次。只记月份的票会计入该月，不会占用日历中的某一天。

票价按 CNY、HKD、MOP、TWD、USD、EUR、JPY 和 KRW 分别汇总。免费票计入均价分母，未填写票价的场次不计。人民币花费趋势和同比保留到分。

在详情里点「分享票根」选竖票或横票，在统计页点「年度报告」选年份。可以独立选择纸质和深色外观，下载 PNG 或使用浏览器的系统分享功能。竖票随备注全文加长，横票只显示一行摘要。

## 设置与联网服务

- **本地 OCR**默认启用。首次使用从本站加载 tesseract.js、WASM 核心和中英文语言包。倾斜的票会在转正后重读，用原图补回漏读的场次日期、影厅和座位。实付金额优先于标价，同一栏出现金额或币种冲突时留空。原图按选入时的样子保存。
- **云端 AI**可选 DeepSeek、Kimi、通义千问、火山方舟、Gemini、OpenAI 或自定义 OpenAI 兼容接口。各服务商独立保存 Key 与模型。「检查 Key」读取可用模型列表，也可手动填写视觉模型 ID。自定义根地址如 `https://api.example.com/v1`，需要允许浏览器跨域请求。逐张确认后，发送遮挡了已检测票码的图片副本，其他可见文字仍可能出现在图片里。可临时改用本机识别。服务不可用时自动尝试本机识别。
- **海报与评分**可分别检查 TMDB、OMDb Key。保存 TMDB Key 后自动匹配海报，也可在设置中一次匹配剩余影片。点「换海报」可按原名、年份和简介核对候选，或改用文字封面。手动选择优先，同片跨年重看沿用所选海报。详情展示演职员、剧情、评分和投票人数。OMDb 可补充 IMDb、烂番茄和 Metacritic 评分。影片资料和外部评分分别缓存 14 天与 3 天，过期时先显示已有内容再刷新。移除密钥后仍可查看本机已有资料。
- **外观**可选浅色、深色或跟随系统。打开系统的「减少动态效果」时，精选和放映默认暂停，进入和退出详情时跳过海报转场。
- **WebDAV**在配置了 `WEBDAV_HOSTS` 的自有部署中可用。填入 WebDAV 信息和单独的加密口令后，可手动同步或启用编辑后自动同步。TMDB 和 OMDb Key 的加密同步默认关闭。要同步删除 Key，需在开着该选项时清空对应输入框并同步。关闭选项会保留网盘已有的 Key。

## 安装和离线使用

通过 HTTPS 或本机 localhost 打开生产构建。在支持的浏览器中选择「安装应用」或「添加到主屏幕」。首次联网打开并缓存完页面后，可以断网重开、编辑片库、查看本机原图和轮廓地图、生成分享图。准备离线识票时，请先联网完成一次本机识别。

首页出现「影见新版已就绪」时，可先保存正在核对的票根，再点「刷新使用新版」。页面更新会保留片库、原图和已缓存的本机识票资源。

支持网页分享目标的系统可将一张或多张图片分享给已安装的「影见」。应用在浏览器中临时接收图片，读入表单后移除暂存副本。也可用选图、拖入或粘贴录入。

## 导入、备份和换设备

| 文件 | 适合用途 | 内容 |
| --- | --- | --- |
| 影见完整备份 | 与其他平台互换或恢复片库 | 记录、删除标记、海报匹配、影院校正、主题、识票偏好、纠错建议和别名，以及已填写的明文 TMDB、OMDb Key |
| JSON | 导出记录 | 保留场次 ID 的记录数组 |
| CSV | 在表格软件中整理 | 影片、日期、地区、格式、影院、影厅、座位、票价、币种、备注、特效厅标注。含自定义栏时追加「自定义栏」列，每格为 JSON 数组或留空。导入时识别中英文表头，须含「影片」「片名」或 `title` |
| 设置备份 | 单独迁移服务配置 | 识票服务、模型、主题、海报匹配和同步配置，含明文 API Key、同步密码和加密口令 |

「数据 → 导入 JSON / CSV」也可选择完整备份。合并保留本机记录，按片名、日期、影院和座位去重。整体替换只保留文件中的记录。完整备份中的非空 TMDB 和 OMDb Key 会在两种导入方式下覆盖本机对应值。云端识票 Key 和同步凭据不进入完整备份。

**票根原图仅保存在本机。** 原图不进入备份或 WebDAV。换设备、清除站点数据或恢复演示前，请从「数据」导出完整备份，再从场次详情单独下载需要保留的原图。在新设备导入完整备份后，可在编辑页重新添加原图。设置中可查看留档数量和占用空间。

## 技术栈

React 19 · TypeScript · Vite 7 · Tailwind CSS 3.4 · shadcn/ui · react-router v7 · recharts · sonner · tesseract.js 7

## 开发

```bash
npm ci           # 按锁文件安装依赖
npm run dev      # 开发服务器（localhost:3000）
npm run build    # 构建（产物在 dist/）
npm run lint     # ESLint
npm test         # vitest 单元测试
```

## 项目结构

```
src/
├── data/movies.json        # 内置演示数据（185 条）
├── types/movie.ts          # 数据模型、制式词表与归类、币种、日期归一化
├── offline.js              # 离线页面、按需缓存识别资源与系统分享入口
├── hooks/
│   ├── useTicketPhotos.ts  # IndexedDB 原图索引、留档与删除撤销
│   ├── useMovies.ts        # 数据层：CRUD、合并导入、localStorage 持久化、导入导出
│   └── useTheme.ts         # 主题切换 + recharts 图表配色
├── lib/
│   ├── vision.ts           # AI 票根识别（服务商、模型列表与兼容接口）
│   ├── ocr.ts              # 本地 OCR 票根识别（tesseract.js，全自托管）
│   ├── ticketText.ts       # 票面分行、日期、票价和厅座
│   ├── ticketDraft.ts      # 识票历史匹配、草稿与场次补全
│   ├── brands.ts           # 制式、特效厅和院线标志
│   ├── library.ts          # 片库筛选、重看、顺序与场次序号
│   ├── tmdb.ts             # TMDB 海报匹配 + 可订阅的本地缓存 store
│   ├── webdav.ts           # WebDAV 同步客户端：下载 → 合并 → 上传加密快照
│   ├── davTransport.ts     # 同步传输层：网页走 /dav-proxy 代理，原生壳直连
│   ├── syncCrypto.ts       # 同步加密：PBKDF2 派生密钥 + AES-GCM
│   ├── settings.ts         # 设置导出/导入
│   └── stats.ts            # 统计聚合函数
├── sections/               # 片库 / 场次详情 / 识票 / 整理 / 统计 / 分享 / 设置
├── components/
│   ├── ErrorBoundary.tsx   # 全局错误边界（带数据导出逃生按钮）
│   └── ui/                 # shadcn/ui 组件
└── pages/Home.tsx          # 主页面
public/
├── logos/                  # 院线和制式标志
├── maps/                   # 城市坐标与轮廓图
├── tess/                   # 自托管 OCR 引擎（worker + WASM 核心）
└── tessdata/               # 中英文语言包
ios/  android/              # Capacitor 原生工程（Xcode / Android Studio 打开）
capacitor.config.ts         # 手机版外壳配置（appId、webDir=dist）
```

## 数据说明

- 运行时数据存 localStorage（键名 `movie-db-v2`），快照包含 `schema`、`records`、`tombstones` 等字段：每条记录有 UUID `id` 与修改时间 `updatedAt`，删除的记录留下删除标记（tombstone），多设备同步靠它们做合并与删除传播
- 旧版 `movie-db-v1`（纯数组、数字 id）在首次加载时自动迁移到 v2，v1 原样保留。恢复演示数据后，刷新页面不会再次导入 v1。
- 片库无法读取时，可先「导出原始存档」保留原文。若提示版本过新，请更新网页后再打开。存储空间不足导致保存失败时，保留当前表单，腾出空间后重试。
- 「导出 JSON」是纯记录数组，不含删除标记。含自定义栏时，同步快照和完整备份使用 schema 6。请将各端升级到支持自定义栏的版本，旧版导入普通 JSON 或 CSV 时可能忽略新栏。
- 同步原理：远端（你的 WebDAV）只存一个加密快照 `movie-tracker/snapshot.json.enc`，每次同步下载后与本地按「同 id 取最新、删除时间不早于修改时间视为已删」合并，再上传合并结果，各设备自然收敛。自动同步在启动时与编辑后触发，不实时轮询。Android 端用自写的 OkHttp 原生插件发请求（`DavHttpPlugin`）——系统 HttpURLConnection 不支持 MKCOL 等 WebDAV 方法
- 注意：「恢复演示数据」只影响当前设备，不含删除标记——同步后其他设备上的记录会合并回来。想清空所有设备请用批量删除
- 原图、影片资料和评分使用 IndexedDB 中的 `yingjian-media`。页面和本机 OCR 资源使用 Cache Storage。

## Capacitor 网页外壳（iOS / Android）

本仓库的 [Capacitor](https://capacitorjs.com) 工程把同一套前端打包进原生外壳。记录与原图保存在 WebView 的 localStorage 和 IndexedDB 中，与网页版同一格式；同步通过原生网络栈直连 WebDAV，iOS 使用 CapacitorHttp，Android 使用 OkHttp 插件。

```bash
npm run build && npx cap sync   # 构建前端并拷入 ios/android 工程（或 npm run cap:sync）
npx cap open ios                # 打开 Xcode（需 macOS + Xcode）
npx cap open android            # 打开 Android Studio
```

同步层是平台无关的：`webdav.ts` 的合并逻辑共用，传输层按平台切换（`davTransport.ts`）——网页版走 `/dav-proxy` 代理，原生壳直连。在 App 里同步功能始终可用，不依赖 `WEBDAV_HOSTS` 配置。

注意：WebDAV 地址需用 HTTPS（iOS ATS / Android 默认都禁明文 HTTP）。

原生端差异点（都以 `isNativeShell()` 分流，见 `src/lib/platform.ts`）：

- **票根拍照**：新增/编辑表单里出现「拍照」「相册」按钮，走 Capacitor 原生相机与相册选择器（iOS 的权限描述已在 `ios/App/App/Info.plist` 配好；Android 用 intent 拍照，无需声明相机权限）
- **状态栏**：文字颜色跟随应用深浅主题（`useTheme.ts` 联动 `@capacitor/status-bar`）
- **安全区**：`viewport-fit=cover` + body 的 `env(safe-area-inset-*)` padding 避开刘海与底部横条
- **站点统计**：vibecafe 脚本只在对网页版加载，App 里不注入

图标与启动屏已生成进 ios/android 工程。改动 `assets/` 源图后可重新生成（需要 devDependencies 里的 sharp 与 @capacitor/assets）：

```bash
node assets/gen-icons.mjs && npx @capacitor/assets generate
```

## 桌面版（macOS / Windows）

桌面版用 [Tauri 2](https://v2.tauri.app) 把同一套前端包进原生窗口，数据存本地。与网页版的关键差异：同步走 Rust 侧 HTTP（`tauri-plugin-http`）**直连 WebDAV**，没有浏览器 CORS 限制，不需要任何代理——这也是桌面版存在的主要意义。

```bash
npx tauri build        # 出当前平台安装包（macOS 产出 dmg 在 src-tauri/target/release/bundle/）
npx tauri dev          # 开发模式热重载
```

- **macOS**：本地直接构建（已配 Developer ID 签名）。注意 macOS 27 的 `xattr` 移除了 `-r` 递归选项导致打包报错，需用 shim 绕过（把 `-rc` 展开为 `find` 枚举），`PATH` 前置即可
- **Windows**：无法交叉编译，走 `.github/workflows/desktop-release.yml`（GitHub Actions 出 NSIS 安装包）
- 平台能力分流在 `src/lib/platform.ts`：相机/状态栏仅手机壳（Capacitor），直连 WebDAV 手机与桌面壳都行

## 部署

[Worker](../worker.js) 同时处理 [Web 与 iOS 隐私政策](../public/privacy.html)和 [Android 隐私政策](../public/privacy-android.html)。前者位于站点子路径的 `/privacy`，后者位于 `/privacy-android`。Android 页面由[应用内政策源文件](https://github.com/Cinema-Journal-App/cinema-journal-android/blob/main/app/src/main/assets/privacy.json)生成。

### 通用静态托管

`npm run build` 产物在 `dist/`，base 为相对路径 `./`，可直接丢到任意静态托管（含子目录）。

### Cloudflare（子路径部署，例如 `your-domain.com/movie/`）

使用配置模板部署到自己的域名，本地 `wrangler.toml` 已加入忽略列表。

```bash
cp wrangler.toml.example wrangler.toml   # 生成你自己的配置
# 编辑 wrangler.toml：routes 改成你的域名和路径，zone_name 改成你的域名，
#                     [vars] BASE_PATH 改成你的子路径（不带尾斜杠）

# package.json 里 build:cf 脚本的 --base 也要改成同一路径（带首尾斜杠，如 /movie/）
npm run build:cf
npx wrangler deploy                      # 首次会引导 OAuth 登录
```

原理：`worker.js` 是一个通用的子路径前缀剥离器（从 `BASE_PATH` 读取），配合静态资产 Worker 把应用挂到已有站点的子路径下，不影响域名上其他内容。注意 `routes` 是 TOML 顶层字段，必须写在 `[assets]` 表之前。

#### 启用 WebDAV 同步（可选）

浏览器无法直连 WebDAV 服务器（对方不发 CORS 头），同步请求由你自己的 Worker 经 `/dav-proxy` 同源中转。在 `wrangler.toml` 的 `[vars]` 里配置你用的 WebDAV 服务 host 白名单：

```toml
WEBDAV_HOSTS = "dav.jianguoyun.com"   # 多个用逗号分隔；非默认端口要带上，如 nas.example.com:5006
```

客户端和代理需一起部署，网盘需支持条件写入。首次创建使用 `If-None-Match: *`，更新时通过 `If-Match` 回传上次下载的强 ETag。客户端仅对坚果云（`dav.jianguoyun.com`）兼容不带引号的单个版本号。遇到 412 会重新下载并合并，最多尝试三次。已有文件缺少可用版本号时只允许拉取，不覆盖。

然后重新 `npx wrangler deploy`。配置后打开「设置」会出现「多设备同步」区域，填入 WebDAV 地址、用户名、应用密码与加密口令即可。**只在你自用的部署上配置白名单**：公开访问的站点配置后任何人都能借你的 Worker 跳板请求这些 host。代理只放行白名单内的 host、仅 HTTPS、仅 WebDAV 用的几个方法、不跟随重定向。

开发环境本地调试：`WEBDAV_HOSTS=localhost:8787 npm run dev`（vite 中间件与 Worker 共用同一份代理逻辑 `davProxy.js`）。
