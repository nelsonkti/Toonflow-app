# 更新服务器

## 秀影版本与公告操作手册

1. 先在 new-api/web 执行 bun run build，再构建和部署内嵌管理页的 new-api。进入管理后台「秀影 → 客户端版本」或「秀影 → 公告管理」。管理员使用 GET / PUT /api/xiuying/admin/desktop-policy。配置写到秀影存储根目录下的 desktopPolicy.json；不要把存储根目录整个暴露给静态服务器。配置随存储根目录迁移，部署前挂载持久卷并备份。支持单写实例和 revision 冲突检测；多副本请让管理请求固定到同一个写入实例，并共享存储。
2. 用含策略功能的完整安装包先覆盖旧客户端，确认版本与架构。旧客户端没有强更弹窗，也没有版本头，不能靠远程配置补上。打包前用环境变量 appVersion 设置目标版本（PowerShell 示例：$env:appVersion = '2.0.1'）。稳定版只接受三段数字版本号（例如 2.0.10）；每次正式发布都递增，不能复用同一版本号。
3. 先为需要接管的平台/架构建草稿，再用下方 publish 命令上传完整产物目录。Windows 需包含对应版本的 Sotto-版本号-Setup.exe（ARM64 带 -win-arm64 后缀），macOS 需包含已签名的 PKG，Linux 需包含 DEB。清单最大 64 KiB；发布到秀影存储时，PKG 和 DEB 各自不得超过 512 MiB，发布工具会核对文件长度和 SHA-256。校验下载可用性和签名后再改为「已发布」。每个平台架构只有一个平铺更新清单，切换期间旧清单可能暂时不可用。仅补写历史说明选「仅展示更新说明」。后台会拒绝移除或转为纯历史的最后一条受管记录，请保留「已禁用」记录；没有任何受管记录的平台继续使用原有静态清单。
4. 最低支持版本留空表示可选。客户端关闭自动更新时不再主动弹出可选升级，但不影响强更和公告。举例：发布 2.1.0、最低 2.0.5 时，2.0.4 强更，2.0.5 可稍后更新，2.1.0 不再提示。先灰度验证完整包和升级，再设置最低版本并确认。按平台和架构选择已生效的最高版本；生效时间按管理员设备本地时间输入、服务端 Unix 秒判断。强更时仍须用户确认安装，不会自动保存未提交的编辑。若要撤销强更，清空最低版本并保存；撤下故障包时将该平台有关记录设为禁用，不要直接删除数据。客户端 2.0.2 起，官方源已下载的包在提交安装时也会重新联网核验清单、版本与构建号（含「关于」入口）。断网或清单变更需重新检查。已经交给安装器的任务不会被远程中止，已安装版本不会自动降级。
5. 公告可按平台、指定版本及登录状态展示，支持普通/重要/紧急、横幅/弹窗/仅消息中心、一次/每日/每次启动。不可关闭的弹窗仍可点「我知道了」确认。修改同一条公告不会重置已读；需要重复通知请新建。只使用公开内容和可信 HTTPS 链接；受众是展示过滤，不是访问权限。当前版本说明只主动显示一次，后续可从「设置 → 关于」查看更新日志或公告。
6. 本地桌面服务使用 NEX_API_SERVER_ORIGIN（正式环境默认为 https://nexapi.ehytech.com），与官方更新源一致。GET /api/xiuying/version/check、/api/xiuying/version/changelog、/api/xiuying/announcements 均使用 platform=win|macos|linux、arch=x64|arm64、version=X.Y.Z。开发版、远程连接和普通浏览器不参与。正常每 5 分钟复查，强更或异常时每分钟重试，重新联网时也会复查。离线只复用本机同版本的有效策略，最长 6 小时；无缓存或过期不锁死。离线缓存不提供手动下载链接。自定义源不能替代官方目标，请使用手动下载。
7. /v1/sotto/creative-models 对带 X-Sotto-Desktop（例如 win/x64/2.0.4）的低版本请求返回 426。这是兼容性提示，不是防伪认证；无版本头的旧客户端、其他业务入口与独立 API 调用不会因此被全局拦截。官方策略不应作为敏感接口的鉴权条件。

这是独立的 Bun + Express 项目，可将整个 `updateServer` 文件夹复制到服务器安装依赖后运行。仅负责更新文件的发布与静态下载，不依赖桌面应用或业务 Server。

```powershell
cd apps/updateServer
bun install
bun run start
```

默认地址 `http://127.0.0.1:8091`，无需 `.env` 配置；需要对外监听或修改端口时，修改 `src/index.ts` 的 `host`、`port`。桌面构建的更新地址应指向客户端可访问的服务器地址。`bun run dev` 会监视源码。

## 应用装配

`src/app.ts` 的 `createApp(publicDirectory)` 负责静态下载与统一错误处理，`src/index.ts` 只负责目录准备和监听。JSON 错误响应使用 `src/lib/responseFormat.ts`，格式为 `{ code, data, message }`。命令行发布脚本位于 `scripts/publish.ts`。

服务只接受 GET/HEAD，不解析请求体、不开放跨域权限、不记录访问日志。独立项目保留自己的依赖与 `@/` 别名，不导入业务 Server 的内部文件。

## 发布更新

将桌面构建产物复制到服务器后，在本项目目录发布：

```powershell
bun run publish <桌面构建产物目录>
bun run publish <桌面构建产物目录> <秀影存储根>/desktop
```

参数必须是包含且仅包含一个 `*-update.json` 的目录。发布到 new-api 时，第二个参数指向 `<XIUYING_STORAGE_PATH>/desktop`，客户端通过 `/api/xiuying/desktop` 读取。清单的 `platform`（`win`、`macos`、`linux`）、`arch`（`x64`、`arm64`）必须与文件名前缀一致。六种桌面目标统一读取 `artifact.file` 指定的同前缀 `.tar.zst` 归档，不再接受旧 SDK 缺少 `artifact` 的清单。旧版 Intel Mac 客户端首次迁移到统一 SDK 版本时，须下载完整 PKG 覆盖安装，不能通过旧版增量更新直接迁移。

发布器同时复制同平台、渠道前缀的 `.patch` 和 Electrobun 2.0.7 的 `*-checksum.json`，保留旧补丁，最后原子替换 `*-update.json`。校验清单的 `hash` 对应本次构建，`tarSha256` 和 `tarSize` 对应解压后的 TAR。发布无校验清单的旧产物时，如果公开目录已存在其他构建的同名校验文件，发布会在写入前停止。

macOS 清单包含 `pkg` 时，发布器校验 `Sotto-<版本>-macos-<架构>.pkg` 的文件名、大小和 SHA-256，再将完整 PKG 和 TAR 发布到同一目录。已有的 macOS 快照仍可只提供原 TAR 和补丁。

`public/` 是所有平台共用的静态目录，文件名前缀区分平台和架构。Windows x64 保持 `releases/<version>/` 快照；其他目标分别保存到 `releases/windowsArm64/<version>/`、`releases/macX64/<version>/`、`releases/macArm64/<version>/`、`releases/linuxX64/<version>/`、`releases/linuxArm64/<version>/`。六个目标可以发布相同版本号，同一目标的同版本禁止重复发布。静态下载只开放平铺 ASCII 文件名的 GET/HEAD，并禁止缓存。

复制或发布失败会清理本次新建的快照目录和当前临时文件，允许重试，已有快照不会删除。已替换的公开文件不回滚，因此整个发布过程不是一次原子操作。

Linux 的 `.deb` 客户端使用清单中的 `deb.file` 和可选的 `deb.patch`。发布器同时复制完整 `.deb`；客户端找到与旧构建匹配的安装包时优先下载补丁，否则自动下载完整包。安装前会校验包的 SHA-256，再请求系统授权。旧版 2.0.10 的 `.deb` 客户端仍需手动覆盖安装一次支持此流程的版本。

首次发布基线后保持服务运行，再构建下一版本，让 Electrobun 从该地址下载基线并生成补丁，然后再次发布。此服务不构建桌面程序，不提供 HTTP 上传接口；一次只运行一个发布命令。

类型检查：`bun run typecheck`。构建：`bun run build`，输出到本项目的 `build/index.js`，可使用 `bun build/index.js` 启动，仍读取项目根目录的 `public/`。构建不会安装依赖。
