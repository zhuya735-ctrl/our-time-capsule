# 我们的时间胶囊 · Our Time Capsule

**把普通的日子，留给以后慢慢看。**

[English](README.en.md) · [版本记录](CHANGELOG.md) · [第三方许可](DATA-NOTICES.txt)

双人私密相册。把见面、异地通话和日常琐事写进同一条时间轴，配上照片、地点和录音，随时一起翻阅。

## 功能

| 功能 | 说明 |
| --- | --- |
| 私密访问 | 邮箱验证码登录。相册主人可邀请或撤销一位成员，两人共享相册，各自编辑自己写的回忆。 |
| 回忆时间轴 | 用「一起到过」「隔空相伴」和「日常」整理文字、照片与录音。 |
| 足迹地图 | 从照片读取拍摄时间与地点，也可手动选择城市。用地图和地球查看足迹及两地通话连线。 |
| 照片与录音 | 保留原件，按需生成照片缩略图，以 M4A 播放通话录音。 |
| 本地备份 | 导出 ZIP，保存回忆文字及对应的照片、录音。备份含私人内容，请妥善保管。 |

## 本地试用

需要 Node.js 22.19 或更新版本及 npm。在本仓库根目录运行：

```sh
npm ci
npm run build
npm run demo
```

打开终端显示的本地网址，用 `a@example.test` 或 `b@example.test` 登录，验证码为 `123456`。演示用 Miniflare、临时存储和本地模拟邮件验证。内容来自 [虚构回忆](demo/memories.json)，配图和音频均为合成素材。退出演示后临时存储会被清理。

运行 `npm test` 可验证登录、邀请、媒体访问、备份、地图及版本兼容行为。修改源码后先运行 `npm run build`。

## 部署自己的相册

1. 创建独立的 Descope 项目，启用 Email OTP，配置自己的验证码发件渠道，并准备相册主人的邮箱。项目 ID 来自 Descope 控制台。可参考 [Descope Email OTP API](https://docs.descope.com/api/otp)。
2. 将 `wrangler.json` 复制成 `wrangler.local.json`，为新相册指定一个专用的 Worker 名称。保留 `ALBUM`、`PHOTOS`、`IMAGES` 绑定和 SQLite 类迁移配置。照片、录音和回忆存放在 Durable Objects 中，无需单独创建 D1 数据库或 R2 存储桶。参见 [Cloudflare Wrangler 配置](https://developers.cloudflare.com/workers/wrangler/configuration/)。
3. 将 `.env.example` 复制为 `.env.production`，填入 `OWNER_EMAIL` 和 `DESCOPE_PROJECT_ID`。仅当项目使用其他 Descope 区域时才设置 `DESCOPE_HOST`。本地连自己的开发 Descope 项目时，使用 `.dev.vars` 与 `npx wrangler dev --config wrangler.local.json`。
4. 在根目录构建并部署。环境文件由 Wrangler 作为 [Worker secrets](https://developers.cloudflare.com/workers/configuration/secrets/) 上传。

   ```sh
   npm run build
   npx wrangler login
   npx wrangler deploy --config wrangler.local.json --secrets-file .env.production
   ```

5. 打开新 Worker 的 HTTPS 地址，先用主人邮箱验证登录，再从成员管理邀请另一位成员。更新同一相册时沿用原 Worker 名称、绑定与迁移记录。

## 技术与目录

前端使用原生 JavaScript、HTML、CSS 和 D3 Geo。Cloudflare Worker 处理请求，Durable Objects 的 SQLite 存储管理相册和私密附件，Cloudflare Images 生成轻览图。Descope 提供邮箱 OTP，esbuild 构建，Miniflare 用于本地测试与演示。

| 路径 | 内容 |
| --- | --- |
| `src/` | Worker、登录、相册 UI、地图资料及 SQLite 迁移 |
| `scripts/build.mjs` | 组装页面资源与 Cloudflare 部署包 |
| `demo/` | 虚构数据及本地演示入口 |
| `tests/` | 应用与权限测试、合成素材 |
| `vendor/` | 随源码附带的第三方实现和许可文本 |
| `wrangler.json` | 新建独立 Worker 的模板 |

## 许可证

项目原创代码采用 [MIT 许可证](LICENSE)。第三方软件和地图资料各自适用的条款见 [DATA-NOTICES.txt](DATA-NOTICES.txt)。
