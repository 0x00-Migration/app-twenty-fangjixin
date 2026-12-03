# Twenty for Dopame OS

Dopame OS 上的本地 Twenty CRM。打开应用会启动 PostgreSQL、Redis、Twenty server 和后台 worker。账号、客户数据、上传文件和任务队列保存在本机，下次打开时继续使用。[Star Hunter 的 Twenty 项目要求](https://0x00.community/zh-CN/events/star-hunter/projects/)

## 安装与首次启动

在本仓库的 Actions 中，打开目标提交的 **Check and build**，到 **Artifacts** 下载 `twenty-dopame-0.31.3-1-x86_64.pkg.tar.zst`。这是 Linux x86_64 系统包，可以整包安装和重装。另一个 `.tar.gz` 供开发者检查 `acdev build` 生成的原始应用目录。两份产物都包含同一套前端、后端、PostgreSQL 和 Redis。

**在 Mac 上使用 acdev 测试虚拟机**

1. 在已经装有比赛版 `acdev 1.2.3` 的 Mac 上启动 **x86_64** Dopame 虚拟机。下载上面的系统包，再从同一提交下载脚本的原文件。[Mac 图形安装脚本](packaging/Install%20Twenty%20in%20VM.applescript)
2. 用 macOS 自带的“脚本编辑器”打开脚本，点击工具栏的 ▶ 运行，选择下载的 `.pkg.tar.zst`。使用标准虚拟机时点击“默认虚拟机”。使用独立测试目录时点击“选择目录…”，选择里面有 `run/` 的虚拟机目录。
3. 看到“安装完成”后，回到 Dopame 启动器搜索 **Twenty**。如果当前会话还没有找到它，注销桌面并重新登录。点击团队图标下的 Twenty，等待注册页出现，然后创建账号和工作区。数据库初始化、迁移和后台服务启动都由应用完成。

**在 Dopame OS 设备上直接安装**

在 2026-11-22 的官方 x86_64 镜像里，系统“文件”双击本地系统包会提示没有对应的程序。把系统包保存到“下载”目录后，由管理员在终端执行下面的一条命令。系统自带的 pacman 安装程序文件。随后按上面的第 3 步打开 Twenty，应用会自行初始化本地服务。

```sh
sudo pacman -U "$(xdg-user-dir DOWNLOAD)/twenty-dopame-0.31.3-1-x86_64.pkg.tar.zst"
```

系统包安装在 `/usr/share/acde/packages/twenty/`，每个桌面用户的 CRM 数据保存在自己的应用数据目录。已有用户级 Twenty 安装时，Dopame 会优先启动该副本。切换安装方式前先关闭 Twenty，使用原安装工具卸载用户级副本并选择保留数据。开发者从源码构建时也可以用 `acdev install` 安装到当前用户目录。[Dopame 官方安装说明](https://docs.dopame.ai/zh/guide/install/)

### 已知限制

上述镜像的客机桌面缺少本地系统包图形安装入口。Mac 图形脚本依赖宿主机的 acdev 测试通道。工作区的默认 Twenty Logo 已随包分发，离线使用时从应用自身加载。系统启动器显示团队图标，CRM 内显示 Twenty 的品牌图案。上游随新工作区创建的示例联系人使用外部头像，断网时这些照片无法加载。

在 2 核、3 GB 内存的干净 x86_64 测试虚拟机中，安装后系统核对了 1,521 个文件，缺失 0 个。重新登录桌面，从启动器打开 Twenty 后约 6 分钟出现注册页。当时这台 Mac 也在运行 Rancher 界面测试。两者并行时，Rancher 原生窗口测试有一次把商机拖到 Meeting 的位置后，列计数在 90 秒内没有更新。关闭虚拟机后，用相同代码在 Rancher 单独重跑，五项操作全部通过，包括拖动后离开看板再返回检查阶段。

## 原项目

- 上游为 [twentyhq/twenty](https://github.com/twentyhq/twenty/tree/eeb8fff7076c711063ef5de6e1c717ce7f124047)。`upstream/` 子模块固定在 AGPL 版本 `v0.31.3`，提交 `eeb8fff7076c711063ef5de6e1c717ce7f124047`。原项目许可证见 [LICENSE](LICENSE)。
- 构建以 Twenty 官方 linux/amd64 镜像的生产依赖和已编译公共模块为基础，镜像摘要为 `sha256:9903c3b1463dffe8abbc3d1cea2d018af7d988d040c947e25623f5baae54d501`。镜像中的源码对应 `d1d4af0c63f18c9da32f7a8952648adf148a91b2`。从该提交到所选标签，前端和 UI 只变更包版本，后端有三个查询相关源文件差异。构建从固定子模块编译这三个文件和下列适配改动，并将设置页的版本改为 `0.31.3`。逐文件校验见 [check-image.cjs](scripts/check-image.cjs)。[上游版本差异](https://github.com/twentyhq/twenty/compare/d1d4af0c63f18c9da32f7a8952648adf148a91b2...v0.31.3)

## 改了什么

- [Redis 套接字补丁](patches/01-redis-unix-socket.patch)让 Twenty 的缓存和 BullMQ 使用同一个私有 Redis 套接字。
- [前端同源补丁](patches/02-same-origin-front.patch)配合随包生成的 `env-config.js`，让页面向当前来源发起请求。安装目录只读也可以启动。
- [进程启动补丁](patches/03-service-readiness.patch)让 server 监听应用私有套接字，并由 server、worker 在 Nest 初始化完成后分别报告就绪。
- [Bun 适配补丁](patches/04-bun-profiler.patch)移除 Sentry 的 V8 原生 CPU profiler。打包时同时把 bcrypt 换为 bcryptjs，sharp 和 libvips 切到 Linux x86_64 glibc 版本。
- GraphQL 请求适配使 Yoga 能在 Bun 上读取已解析的 JSON 请求。元数据缓存读取响应副本，使原始响应仍可交给页面。工作区创建和自定义字段都会走这条请求路径。[请求处理补丁](patches/runtime/05-graphql-bun-request.patch) · [元数据缓存补丁](patches/06-metadata-response-cache.patch)
- acdev 把上游 server 和 worker 的启动逻辑编入同一个 `backend/server.js`。管理进程使用该文件启动 `migrate`、`server` 和 `worker` 三个模式。ORM 实体、迁移和运行依赖通过 `backend.files` 分发。原版前端的模块、样式及 Inter 字体作为本地资源放在 `web/`，由 Dopame 渲染器加载。
- 首次启动校验并展开应用资源，生成本机的登录密钥，初始化数据库，依次运行上游 metadata、core 迁移。后续启动复用资源和业务数据。

## 服务与数据

| 服务 | 随包版本 | 通信与存储 |
| --- | --- | --- |
| PostgreSQL | 16.16，pg_graphql 1.5.12 | `$ACDE_APP_SOCKETS/.s.PGSQL.5432`。关闭 TCP，数据在 `$ACDE_APP_DATA/postgres/` |
| Redis | 7.2.17 | `$ACDE_APP_SOCKETS/redis.sock`。TCP 端口设为 0，AOF 写入 `$ACDE_APP_DATA/redis/` |
| Twenty | v0.31.3 | 页面连接运行时的 `3000.sock`。初始化期间由 `boot.sock` 提供启动页，server 和 worker 就绪后转接到 `twenty.sock`。上传写入 `$ACDE_APP_DATA/files/` |

发行目标为 Linux x86_64。最终用户使用随包服务，执行构建的机器需要 Docker。原生依赖的校验值在 `scripts/prepare-native.mjs`、`scripts/prepare-graphql.mjs` 和 `scripts/prepare-twenty.mjs` 中。PostgreSQL、pg_graphql、Redis 和依赖的许可证一并分发。

## 构建与复核

在 Linux x86_64 或 Rancher Desktop 的 Linux x86_64 构建环境运行。构建工具为 Bun 1.4.5、Node.js 22 或更新版本、acdev 1.2.3、Docker、Git、curl、patch、make、C 编译器、tar 和 dpkg-deb。生成系统包还使用 makepkg、pacman、fakeroot、bsdtar、file 和 zstd。首次下载构建材料需要网络。

```sh
git submodule update --init upstream
bun install --frozen-lockfile
bun run prepare:runtime
bun run test
acdev check --platform linux
acdev build
node scripts/audit-package.mjs
bun run package:linux
bun run package:dopame
```

服务测试要以普通用户运行，因为 PostgreSQL 的 initdb 要求数据目录归普通用户所有。CI 从子模块和锁文件重建应用，运行服务测试、官方检查、构建和包审计。审计检查 Linux 程序、同文件启动入口、许可证、归档校验和与企业版目录。

2026 年 12 月 3 日在独立临时目录用官方 `acdev 2.0.7` 测试了含交接清单的源代码和已准备好的 Linux 资源。该 CLI 使用自带的 acde。把 Bun 和 Node 从 `PATH` 中移除后，官方后端示例依然能构建出 `backend/server.mjs`。[官方 2.0 变更说明](https://github.com/0x00-Community/acdev/blob/v2.0.7/README.zh-CN.md)

这份 Twenty 迁移包在 macOS x86_64 和 Rancher 的 Linux x86_64 上均通过 2.0.7 的 `acdev check --platform linux`。构建时，2.0.7 拒绝 PostgreSQL 的 `libecpg.so` 符号链接。在测试副本中把库链接替换为同一份库文件，再将项目 SDK 同步到 2.0.7，构建仍停在 Twenty 现有 Bun 入口的 `node:module` 导入。当前发布流程使用上面列出的 1.2.3。

从生成的安装包运行界面回归测试，可以使用下面的命令。Chromium 测试会创建临时数据目录，操作五项功能，然后重启所有服务并用原账号再次登录。已有 Chromium 时，可通过 `CHROME_BIN` 指定其可执行文件。Dopame 的测试使用官方运行器和独立工作区，Linux 无 GPU 的机器需安装 `mesa-vulkan-drivers`。

```sh
bunx playwright-core install --with-deps chromium
bun run test:crm
bun run test:dopame
```

Chromium 验收还包含三个可单独运行的用例。`CSV` 验证必填数值的导入预览、补值和显式填写的 `0`。`worker` 核对公司创建事件、所属公司、操作人和页面时间线。`company handoff` 在全新工作区核对交接清单、跨公司隔离、已结商机、空清单及分页。

以下命令默认使用 `acdev build` 生成的 `.acde`。若要验证发布包，先将 `TWENTY_PACKAGE_DIR` 设为已经解压、包含 `web/` 和 `backend/` 的目录。

```sh
node --test --test-name-pattern=CSV e2e/crm-browser.mjs
node --test --test-name-pattern=worker e2e/crm-browser.mjs
node --test --test-name-pattern='company handoff' e2e/crm-browser.mjs
```

Chromium 验收默认给后端启动、登录页加载和新工作区初始化各 240 秒。Dopame 原生窗口验收默认等待登录页和新工作区各 360 秒。资源受限的本地虚拟机可通过 `TWENTY_TEST_START_TIMEOUT_MS` 调整测试等待时间。

## 核心功能怎么验

1. 打开 Twenty，使用一个新的邮箱和密码注册，在引导页填写工作区和成员姓名。进入工作区后关闭并重新打开，使用同一账号登录。
2. 在 Companies 创建公司，在 People 创建联系人并选择该公司。在 Opportunities 新建商机，选择同一公司及联系人。重新打开三条记录，检查关联名称。
3. 在 Opportunities 的看板中将商机从 New 拖到 Meeting。刷新看板并打开商机详情，二者的阶段均应为 Meeting。
4. 在 Settings → Data model 中选择 Companies，添加文本字段，回到公司详情填值并保存。重新打开公司，字段和值均应保留。
5. 打开 Companies → Options → Import，选择仓库内的 CSV。在 Select column 中将 `Company label` 映射为 `Name`，点击 Next Step，核对两行预览并 Confirm。回到列表检查两家公司各出现一次。[验收 CSV](e2e/fixtures/companies.csv)

### Rancher 验收记录

2026 年 12 月 3 日在 Rancher Desktop 的 Linux x86_64 容器中断开外网，使用 Chromium 操作随包的 Twenty 原版界面。新账号创建了工作区。公司 `Rancher Harbor`、联系人 `Harbor Contact` 和商机 `Harbor Renewal` 的关联均可重新打开。商机由鼠标从 New 拖到 Meeting。公司新增的文本字段 `Harbor Tier` 保存为 `Gold verified`。两条 CSV 记录分别为 `Harbor Import North` 和 `Harbor Import South`，列表总数从 6 变为 8。

关闭再启动包括 PostgreSQL 和 Redis 在内的整套服务，并退出再登录同一账号后，再次核对了上述数据。还从最终的压缩包解压到空目录，使用全新的浏览器会话重跑并验证了重启持久性。[安装包端到端测试](e2e/crm-browser.mjs)

在 Rancher 的 Ubuntu 24.04 容器中，官方 `acdev check --platform linux`、`acdev build` 和包审计通过。断网后使用 `acdev test` 启动 Dopame 原生窗口，又从空工作区完成五项操作，包括鼠标拖拽、选择 CSV 文件和重开记录复核。[Dopame 原生窗口测试](e2e/workspace.e2e.ts)

## 新功能

**客户负责人交接清单。** 在 Companies 中打开一家公司，展开“客户负责人交接清单”（英文界面为 Handoff checklist）。接手人可以在同一处查看公司名称、当前负责人、关联联系人的职务和主邮箱，以及未结商机的阶段。点击姓名或商机名称即可打开对应记录。联系人和商机分别按每页 20 条加载。公司还没有负责人或关联记录时会显示对应的空状态。

清单复用 Twenty 当前工作区的记录查询和访问权限。默认销售流程的成交阶段为 `CUSTOMER`。如果工作区配置了 `WON`、`LOST`、`CLOSED`、`CLOSED_WON` 或 `CLOSED_LOST`，清单也将这些阶段视为已结。其余阶段和未设置阶段的商机继续显示。实际更换负责人可在公司原有的 Account Owner 字段中操作。[交接清单实现](src/company-handoff.mjs) · [独立界面验收](e2e/crm-browser.mjs)

Rancher 断网验收时，从最终压缩包启动新工作区，在 Handoff Harbor 的清单中看到了负责人 Harbor Tester、联系人 Mia Porter 和处于 Meeting 阶段的 Harbor Renewal。已成交的 Completed Sale 和另一家公司的记录均未出现在清单中。另一个客户先显示未分配负责人和两个空列表，加入 21 个联系人和 21 个未结商机后，分别展开第二页，两组记录均完整且各出现一次。

**CSV 导入预览可拦截必填数值空白。** 在原版 v0.31.3 的迁移包 `439e603` 中，公司登记号设为必填且默认值为 `900` 时，导入空单元格会悄悄保存成 `0`。Dopame 版在预览中标出已映射数值列里的空白单元格，确认时提示字段名称。销售可以直接在预览中补值，整批数据会在修正后写入。

在 Rancher 的解压发布包中实测时，独立用例通过工作区元数据接口把 `Registration number` 设为必填，随后从 Companies → Options → Import 导入三家公司，登记号依次为 `101`、空白和 `0`。预览只标出了第二家。首次点击 Confirm，核对公司列表，新增记录为零。返回预览，在空白单元格填入 `102` 并再次确认后，从 PostgreSQL 读回的登记号依次为 `101`、`102`、`0`，每家公司各一条。[验收用例](e2e/crm-browser.mjs)

构建时校验固定版本的前端文件摘要，并把同一份校验模块接入 Twenty 现有的行校验和确认按钮。[导入校验](src/csv-import.mjs) · [打包接入](scripts/apply-csv-preview.mjs)

## 总管

总管可通过原版页面的链接、按钮和表单访问 Companies、People、Opportunities 和 Settings。当前版本声明的额外总管 actions 数量为 0。

## AI 工具

使用 OpenAI Codex 进行迁移开发、运行时调试和验收。
