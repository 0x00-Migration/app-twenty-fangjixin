# Twenty for Dopame OS

Twenty 让销售团队在 Dopame OS 本地管理公司、联系人和商机。一个安装包带齐 PostgreSQL 和 Redis，普通账号可离线安装。打开应用后，数据库、队列、Twenty server 和后台 worker 自动启动，客户资料和跟进记录保存在本机。[Star Hunter 的 Twenty 项目要求](https://0x00.community/zh-CN/events/star-hunter/projects/)

**评审复核入口**

| 复核目标 | 从哪里开始 | 可核对的结果 |
| --- | --- | --- |
| 安装、首次打开 | [安装与首次启动](#install) | 12 月 3 日稳定镜像可用普通账号离线安装。从启动器打开后，应用自动初始化服务 |
| 官方五项与重启保留 | [核心功能与两轮数据](#core-check) | 在同一工作区完成两轮。整套服务重启两次后，两笔商机仍在 Meeting，关联人和自定义字段值都在，四条 CSV 记录各出现一次 |
| 四项新增销售功能 | [交接清单](#handoff) · [加权预测](#forecast) · [续约跟进](#renewal) · [决策图谱](#decision-map) | 交接时看齐联系人和未结商机，按币种核对预测金额，每个续约期只建一条跟进任务，在商机里查看谁负责采购、技术评估和预算批准 |
| 发布包实测 | [本版验收记录](#verification) | 从比赛仓库下载安装包，在 12 月 3 日稳定镜像的可见窗口完成五项操作，重装后从原账号读回了测试客户 |
| 构建来源与第三方依赖 | [原项目](#原项目)及[服务](#服务) | 固定上游提交、AGPL 许可证，PostgreSQL 和 Redis 均随包 |
| 总管加分 | [总管](#总管) | 已加语义的控件、实际验证范围和已声明的 actions 数量 |

比赛评审和本仓库 CI 使用 **acdev 1.2.3-ces.7**。下文的设备复核使用 **2026-12-03 12:53:13 UTC** 的官方 x86_64 稳定镜像，机内版本为 **1.2.3**。11 月 22 日的记录保留作历史对照。主办方依据截止时组织仓库的 `main` 重新打包。评测 Agent 在干净的 Dopame OS 上按清单实际操作，再由两位工程师复核。通过核心验收后，新增功能按本 README 逐项核对。[主办方的 CES 版本说明](https://github.com/0x00-Migration/app-twenty-fangjixin/pull/11) · [赛事验收安排](https://0x00.community/zh-CN/events/star-hunter/) · [选手指南](https://0x00.community/zh-CN/events/star-hunter/guide/) · [Twenty 核心清单与加分规则](https://0x00.community/zh-CN/events/star-hunter/projects/#sh-019)

<a id="install"></a>

## 安装与首次启动

**直接在 x86_64 Dopame OS 设备上安装。** 在比赛仓库的 **Actions → Check and build** 中选择包含本 README 的 `main` 提交，从 **Artifacts** 下载 `twenty-dopame-v0.31.3-linux-x64.tar.gz`，保留原文件名，存到当前账号的“下载”目录。这一个文件包含 Twenty、PostgreSQL、Redis 和普通用户安装器。下载结束即可断网。评审从源码重打包时，`bun run package:linux` 会生成同名文件。[主分支构建记录](https://github.com/0x00-Migration/app-twenty-fangjixin/actions/workflows/check.yml?query=branch%3Amain) · [从源码生成安装包](#build-check)

1. 登录平时使用 CRM 的普通桌面账号，打开系统自带的“终端”，复制运行下面这一整行。它从刚下载的包中读出安装器。安装器会检查压缩文件完整性和应用清单，然后把程序完整替换到自己的用户目录。下载来源可以用构建页面给出的 SHA-256 核对。

   ```sh
   pkg="$(xdg-user-dir DOWNLOAD)/twenty-dopame-v0.31.3-linux-x64.tar.gz" && tar -xOzf "$pkg" install-user.sh | sh -s -- "$pkg"
   ```

2. 看到“Twenty 已安装”后，点桌面右上角的放大镜，搜索 **Twenty**，从「应用」结果中点 **Twenty**。如果当前会话没有这项，注销桌面并以同一账号重新登录。[稳定镜像的启动器截图](docs/verification/dopame-1203-launcher.png)
3. 首次打开时，应用会在本机初始化数据库和队列，执行迁移，启动 server 和 worker。出现 **Continue With Email** 后注册账号、工作区和成员，便可开始下面的五项操作。再次安装时先关闭 Twenty，然后用原账号运行同一个安装包。客户资料、登录密钥、上传文件和队列保存在应用目录之外。[核心功能与两轮数据](#core-check)

安装位置为 `$XDG_DATA_HOME/acde/packages/twenty`，默认是 `~/.local/share/acde/packages/twenty`。普通用户对自己的目录有写权限，全程无需管理员密码、pacman、手工配置数据库或安装依赖。设备端首次安装仍有上面的一行终端命令。12 月 3 日稳定镜像的“文件”打开本地 `.pkg.tar.zst` 时，桌面提示缺少对应程序，所以图形双击系统包仍有局限。[Dopame 官方安装目录和发现规则](https://docs.dopame.ai/zh/guide/install/) · [稳定镜像上的实际提示](docs/verification/dopame-1203-package-open.png)

**在 acdev 测试虚拟机中安装。** 启动 `acdev 1.2.3` 的 x86_64 虚拟机，把同一份 `.tar.gz` 安装包放进虚拟机内当前账号的“下载”目录，在 Dopame 桌面按上面的步骤安装和启动。升级时沿用原来的包格式。实测两种格式共存时，已有桌面会话继续启动系统目录 `/usr/share/acde/packages/twenty` 里的版本。[稳定镜像安装记录](docs/verification/2026-12-04-stable.txt)

比赛 CI 发布可移植归档和系统包，两者来自同一次构建。制作系统包时会用普通账号在临时目录安装、重装可移植归档，逐项对照两种安装的 `package.json`、`web/`、`backend/`，并检查数据库程序的可执行权限。CI 另将系统包与经过审计的 `.acde/` 比对。[制包和安装核对](scripts/package-dopame.sh) · [CI 工作流](.github/workflows/check.yml)

自行构建时还可以运行 `bun run package:user`，得到包含同一归档的 `twenty-dopame-install-x86_64.sh`。把该文件放进设备的“下载”，运行 `sh "$(xdg-user-dir DOWNLOAD)/twenty-dopame-install-x86_64.sh"` 即可。这个版本先核对内嵌归档的 SHA-256，再执行同一套安装步骤。[自解包安装器生成脚本](scripts/package-user.sh)

### 已知限制

工作区的默认 Twenty Logo 已随包分发，离线使用时从应用自身加载。系统启动器显示团队图标，CRM 内显示 Twenty 的品牌图案。公司列表和命令菜单直接用公司名称的首字符与固定配色作标识，打开客户资料无需向外部图标服务发送客户域名。上游示例联系人的照片仍来自外部地址，断网时显示联系人占位头像。

首次安装或升级后，应用会在本机展开约 582 MiB 运行文件并迁移数据库。同一份包再次打开时可复用展开结果和已完成的迁移。公司列表出现后，点 **Add** 即可新建客户。[稳定镜像的首次启动与重开记录](docs/verification/2026-12-04-performance.txt)

## 原项目

- 上游为 [twentyhq/twenty](https://github.com/twentyhq/twenty/tree/eeb8fff7076c711063ef5de6e1c717ce7f124047)。`upstream/` 子模块固定在 AGPL 版本 `v0.31.3`，提交 `eeb8fff7076c711063ef5de6e1c717ce7f124047`。原项目许可证见 [LICENSE](LICENSE)。
- 构建以 Twenty 官方 linux/amd64 镜像的生产依赖和已编译公共模块为基础，镜像摘要为 `sha256:9903c3b1463dffe8abbc3d1cea2d018af7d988d040c947e25623f5baae54d501`。镜像中的源码对应 `d1d4af0c63f18c9da32f7a8952648adf148a91b2`。从该提交到所选标签，前端和 UI 只变更包版本，后端有三个查询相关源文件差异。构建从固定子模块编译这三个文件和下列适配改动，并将设置页的版本改为 `0.31.3`。逐文件校验见 [check-image.cjs](scripts/check-image.cjs)。[上游版本差异](https://github.com/twentyhq/twenty/compare/d1d4af0c63f18c9da32f7a8952648adf148a91b2...v0.31.3)

## 改了什么

- [Redis 套接字补丁](patches/01-redis-unix-socket.patch)让 Twenty 的缓存和 BullMQ 使用同一个私有 Redis 套接字。
- [前端同源补丁](patches/02-same-origin-front.patch)配合随包生成的 `env-config.js`，让页面向当前来源发起请求。安装目录只读也可以启动。
- [进程启动补丁](patches/03-service-readiness.patch)让 server 监听应用私有套接字。迁移完成后先启动 HTTP 服务，收到就绪通知即开放工作区，列表首次绘制后启动队列 worker。未打开列表时，worker 最迟在 HTTP 就绪 15 秒后开始加载。队列保存在 Redis 中。
- [Bun 适配补丁](patches/04-bun-profiler.patch)移除 Sentry 的 V8 原生 CPU profiler。打包时同时把 bcrypt 换为 bcryptjs，sharp 和 libvips 切到 Linux x86_64 glibc 版本。
- GraphQL 请求适配使 Yoga 能在 Bun 上读取已解析的 JSON 请求。元数据缓存读取响应副本，使原始响应仍可交给页面。工作区创建和自定义字段都会走这条请求路径。[请求处理补丁](patches/runtime/05-graphql-bun-request.patch) · [元数据缓存补丁](patches/06-metadata-response-cache.patch)
- 应用重启后，在登录还未完成时打开商机列表地址，原版登录预览中的排序栏可能让整页显示错误。迁移包给预览表格传入它自己的列表标识，同样的访问会正常回到欢迎页，登录后可以继续打开商机。[登录预览修复](scripts/apply-signin-scope.mjs)
- acdev 把上游 server 和 worker 的启动逻辑编入同一个 `backend/server.js`。管理进程使用该文件启动 `migrate`、`server` 和 `worker` 三个模式。ORM 实体、迁移和运行依赖通过 `backend.files` 分发。原版前端的模块、样式及 Inter 字体作为本地资源放在 `web/`，由 Dopame 渲染器加载。
- 首次启动校验并展开应用资源，生成本机登录密钥，执行 metadata 和 core 迁移。PostgreSQL 记录已完成迁移的后端文件和运行归档校验值。同一份包重开直接启动服务。首次安装、这两个文件有变化或上次迁移中断时会执行迁移。[迁移实现](src/database.mjs) · [并发启动与失败重试用例](test/services.test.mjs)
- Google 邮件、日历和联系人别名接口，以及上游脚本使用的 TypeScript 编译器，在首次调用时载入。单独测量 Linux 上的后端模块初始化，server 和 worker 的内存占用合计减少约 102 MiB。邮箱、日历客户端、别名处理和脚本编译均从实包独立验过。[实包用例](e2e/verify-optional-drivers.mjs)

切换公司和联系人列表时，表头共用列宽操作，表格复用当前字段的筛选和排序定义。可拖宽公司列表的 **Name** 列，切到 **People** 再切回 **Companies**，确认列宽已保存，再用表头的 **＋** 创建一家公司。

12 月 3 日稳定镜像实测，从点击侧栏到目标姓名可见，联系人和公司各测六次，中位数为 **1.03 秒和 1.11 秒**，基线为 0.99 秒和 1.00 秒。另一轮按列表内容核对，切回公司从 **4.76 秒降至 2.62 秒**，切到联系人为 3.58 秒和 3.79 秒。打开公司详情从 **3.21 秒降至 1.97 秒**，展开负责人交接清单从 **0.56 秒降至 0.34 秒**。[原生窗口逐次记录与计时口径](docs/verification/2026-12-05-navigation.txt) · [表格适配](scripts/apply-record-table.mjs) · [界面回归](e2e/crm-browser.mjs)

销售扩展通过 Twenty 自带的已登录 GraphQL 接口读写，查询按当前工作区选取本地数据。续约任务和公司关联在同一个 PostgreSQL 事务内写入。两个窗口同时编辑时，较旧的保存会提示刷新后再试。[工作区接入补丁](patches/07-sales-workbench.patch) · [前端接入](scripts/apply-sales-workbench.mjs)

重开已有工作区时，如果本机只有一个活跃工作区且已有元数据版本，HTTP 服务会在后台准备数据库连接池并解析 GraphQL 类型定义。可执行 schema 按工作区、元数据版本、成员、API Key 和请求路径缓存，相同身份的并发请求共用一次构建。认证结果只在当前 HTTP 请求内复用。销售预测每次读取当前成员资格、阶段和权重，再获取未关闭商机；保存权重、续约和决策链时直接返回已提交的版本。[工作区预热](src/workspace-warmup.cjs) · [GraphQL 接入](scripts/apply-crm-performance.mjs) · [销售查询](src/sales-workbench.cjs)

12 月 10 日在 2 vCPU / 1 GiB 限额下复测，单工作区的三并发销售预测 p90 从旧包两轮的 331、499 ms 降到 223、44 ms。三个工作区活跃时，启动到收到公司数据从 72、107 秒缩短到 61、69 秒，worker 刚就绪时的三并发预测 p90 则升至 1.23、1.63 秒。单工作区启动和联系人切换仍有波动。[新旧安装包逐项对照与测量方法](docs/verification/2026-12-10-crm-performance.md)

## 服务

| 服务 | 随包版本 | 通信与存储 |
| --- | --- | --- |
| PostgreSQL | 16.16，pg_graphql 1.5.12 | `$ACDE_APP_SOCKETS/.s.PGSQL.5432`。关闭 TCP，CRM 数据目录中的 `postgres/` 保存账号、工作区、记录和自定义字段 |
| Redis | 7.2.17 | `$ACDE_APP_SOCKETS/redis.sock`。TCP 端口设为 0，队列 AOF 写入 CRM 数据目录中的 `redis/` |
| Twenty | v0.31.3 | 页面连接运行时的 `3000.sock`。初始化时由 `boot.sock` 提供启动页，server 和 worker 就绪后转接到 `twenty.sock`。CRM 数据目录中的 `files/` 保存上传文件，`secrets.json` 保存本机登录密钥 |

**在哪里备份。** 12 月 3 日稳定镜像从桌面启动时，CRM 数据目录是当前账号的 `~/.local/share/acde/storage/app-twenty/backend/`。在直接提供磁盘型 `$ACDE_APP_DATA` 的旧运行环境，已有工作区沿用该目录。备份前先关闭 Twenty，等 PostgreSQL 退出，再复制整个 CRM 数据目录。只复制启动器下的应用包无法备份客户资料。[数据目录选择](src/installation.mjs)

**从旧版升级。** 先关闭 Twenty，然后以原桌面账号运行本页的用户安装器。若旧位置已有数据库，安装器会把原目录整体移到本应用的持久存储，并在旧位置保留指向同一份数据的链接。迁移后在启动器打开，使用原账号复查客户。如果检测到两处分别已有数据，安装会停下来并显示两个位置，原数据均保留。[安装器](packaging/install-user.sh) · [升级回归用例](test/user-installer.test.mjs)

现场需要额外安装的应用服务为 **0 个**。数据库、扩展、缓存、队列和默认字体都来自应用包。系统包声明的运行环境是 Dopame 自带的 `acdes` 和 `bun`，12 月 3 日稳定镜像自带 acdes 0.2.1 和 Bun 1.4.4。本次 x86_64 系统包约 118 MiB，安装文件约 169 MiB，首次启动还会在用户数据目录展开 Twenty 运行文件。[系统包定义](packaging/PKGBUILD)

重建所需工具和命令见下文。[构建与复核](#build-check)

发行目标为 Linux x86_64。PostgreSQL、pg_graphql、Redis、Twenty 和各自的许可证随应用分发。普通构建使用仓库中已校验的运行材料。维护者更新原生依赖时，可在 `scripts/prepare-native.mjs`、`scripts/prepare-graphql.mjs` 和 `scripts/prepare-twenty.mjs` 中核对上游版本及校验值。

<a id="core-check"></a>

## 核心功能怎么验

1. 打开 Twenty，点 **Continue With Email**，用新邮箱和密码注册。在引导页填写工作区及成员姓名，可跳过邮箱同步。进入后应能在左侧看到工作区名称和 Companies。关闭并重开整个应用，用原账号登录。等左上角显示自己填写的工作区名称，再进入业务列表。
2. 在 Companies 点 **Add** 创建公司。在 People 新建联系人，双击其 **Company** 单元格并选择该公司。在 Opportunities → **All** 列表新建商机，设置 **Company** 和 **Point of Contact**。Twenty 会记住上次使用的视图，做第二轮时可从 By Stage 切回 All。打开商机，应能看到刚建的公司和联系人。
3. 在 Opportunities 的看板中将商机从 New 拖到 Meeting。刷新看板并打开商机详情，二者的阶段均应为 Meeting。
4. 在 Settings → Data model 中选择 Companies，点 **Add Field → Text** 并保存字段名。回到公司详情，点击新字段的 **Empty** 填值并按回车。重新打开公司，字段和值均应保留。
5. 打开 Companies → Options → Import，选择仓库内的 CSV。在 Select column 中将 `Company label` 映射为 `Name`，点击 Next Step，核对两行预览并 Confirm。回到列表检查两家公司各出现一次。[验收 CSV](e2e/fixtures/companies.csv)

### 在同一工作区重复两轮

第一轮用 `Harbor Workspace`。第二轮仍登录原账号，继续使用这个工作区。两份样例 CSV 的列名都是 `Company label`。在 GitHub 打开下表中的 CSV，点击 **Download raw file**，将原文件存到测试设备的“下载”或“文档”目录。断网后仍可分别导入。每轮使用下表中对应的数据。

| 操作 | 第一轮 | 第二轮 |
| --- | --- | --- |
| 新增公司、联系人、商机并相互关联 | Rancher Harbor、Harbor Contact、Harbor Renewal | Seaward Shipping、Seaward Buyer、Seaward Fleet |
| 拖动商机 | 把 Harbor Renewal 从 New 拖到 Meeting | 把 Seaward Fleet 从 New 拖到 Meeting |
| 新建公司文本字段并保存值 | Harbor Tier 填 Gold verified | Review Segment 填 Enterprise verified |
| 从 CSV 导入两行 | Harbor Import North、Harbor Import South。[第一轮 CSV](e2e/fixtures/companies.csv) | Seaward Import East、Seaward Import West。[第二轮 CSV](e2e/fixtures/seaward-companies.csv) |

每轮完成后关闭整个应用并重新打开，登录原账号。从 Companies 复核字段和值、从 People 复核公司、从 Opportunities → By Stage 复核 Meeting 卡片上的公司和联系人。第二轮结束后检查两轮公司的自定义字段和四条导入记录。若要单独复核第二次注册，另开浏览器会话用新邮箱创建 `Seaward Workspace`，检查这套工作区中找不到第一轮的客户，然后回到 `Harbor Workspace` 做第二轮业务操作。[两轮验收用例](e2e/crm-browser.mjs) · [12 月 3 日稳定镜像第二次重启后的两张卡片、公司与联系人](docs/verification/dopame-1203-two-rounds.png)

<a id="verification"></a>

### 本版验收记录

12 月 3 日稳定镜像安装在一块全新虚拟磁盘上，系统内置 acdev 1.2.3。ISO 的 SHA-256 为 `7273e08ad61ba97a13ecc64207938811a5db72be73e026a2fe38c249ac119fdd`。先将三项销售扩展与已有交接清单合并到比赛 `main`，再用该提交生成的安装产物核验。设备安装和持久存储的修复随后合入同一分支。评审可从 `3c43203` 的主分支构建下载这次修复的两个标准包。[安装修复合并后的主分支 CI 与安装包](https://github.com/0x00-Migration/app-twenty-fangjixin/actions/runs/47306470804) · [官方 ISO](https://dl.0x00.community/iso/dopameos-20261203T125313Z-x86_64.iso) · [官方 SHA-256](https://dl.0x00.community/iso/dopameos-20261203T125313Z-x86_64.iso.sha256) · [合并后的主分支构建](https://github.com/0x00-Migration/app-twenty-fangjixin/actions/runs/47282952335) · [安装修复的重新构建、双格式包及界面验收](https://github.com/0x00-Migration/app-twenty-fangjixin/actions/runs/47298000520) · [历史镜像及 Rancher 验收输出](docs/verification/2026-12-04.txt)

| 环境与对象 | 运行和复核结果 |
| --- | --- |
| **12 月 3 日稳定镜像 · 比赛主分支 `2437abe` 的发布包** | 从比赛 CI 下载归档并核对 SHA-256。普通账号在空安装目录、无网络路由时安装成功。已安装的应用在可见 Dopame 窗口完成五项核心操作，用时 4 分 27 秒。原桌面账号再次打开后仍有 6 家公司，数据库中的测试客户恰好一条。[主分支构建及两个标准包](https://github.com/0x00-Migration/app-twenty-fangjixin/actions/runs/47318284234) · [原账号的公司列表与创建人截图](docs/verification/dopame-1203-reopened-companies.png) |
| **12 月 3 日稳定镜像 · 重开已有工作区** | 2 核、4 GiB 虚拟机，桌面为应用设定 1 GiB 内存上限。从同一桌面搜索入口打开后读到原客户和创建人。显示记录时，旧版两轮 server 与 worker 分别合计 634、627 MiB，优化版为 **521 MiB**（按比例分摊共享内存）。应用进程组合计从 955、945 MiB 降至 **876 MiB**。[逐轮启动时间、内存与 SQL](docs/verification/2026-12-04-performance.txt) |
| **12 月 3 日稳定镜像 · 设备端离线用户安装** | 初始系统和账号均未装 Twenty。首次对照使用比赛 `main` 合并四项扩展后构建的同一份应用归档，以 UID 1000 在终端运行用户安装器。清单、前端和后端逐项符合那次 CI 的系统包。阻断该账号对外新建连接后重复安装成功。[设备记录和两版产物摘要](docs/verification/2026-12-04-stable.txt) |
| **同一稳定镜像 · 从系统启动器打开、重装、再打开** | 用真实测试工作区重建旧版数据目录，安装修复版后，旧登录密钥与原数据库均保留。在原工作区 `Stable Harbor` 新建公司 `Stable Harbor 1203`。关闭窗口，确认 PostgreSQL 退出，普通账号再次离线安装，从桌面搜索 Twenty 重新打开。原公司和创建人 `Stable Tester` 均可见。这两个桌面进程组的内存终止计数都为 0。[重装前](docs/verification/dopame-1203-company-before.png) · [重装后](docs/verification/dopame-1203-company-after.png) |
| **同一稳定镜像 · 比赛仓库 CI 下载的标准发布包** | 普通账号（UID 1000）从「下载」中的单个 `.tar.gz` 按本页命令在自己的默认目录安装、重装。再从系统启动器打开，`Stable Harbor 1203` 和创建人 `Stable Tester` 仍在。另一格式的系统包安装后，清单、前后端与用户包逐项相同，1,522 个文件齐全。[这次发布包重开后的窗口](docs/verification/dopame-1203-published-company.png) · [构建、哈希与设备记录](docs/verification/2026-12-04-stable.txt) |
| **同一稳定镜像 · 已安装用户包的 Dopame 原生窗口** | 用 acdev 1.2.3 打开从比赛主分支 `3c43203` 安装的应用。从新账号建工作区，关联公司、联系人和商机，用鼠标把 Harbor Renewal 从 New 拖到 Meeting，新建并填写 Harbor Tier，导入两行 CSV。再进入看板与公司详情，商机仍在 Meeting，字段仍为 Gold verified。完整用例通过，用时 429 秒。[原生窗口的商机、公司与联系人](docs/verification/dopame-1203-native-board.png) · [原生窗口用例](e2e/workspace.e2e.ts) |
| **同一稳定镜像 · 安装后的三项销售扩展** | 在独立 Chromium 中调整概率并拖动看板，按人民币和美元核对预测。为同一续约期只建了一条任务，决策图谱只允许选择商机所属公司的联系人。关闭整套服务后重新登录，概率、任务链接和两条决策关系均保留，完成续约后本期任务变为 Done。四个业务场景都通过。[界面验收](e2e/crm-browser.mjs) |
| **同一稳定镜像 · 修复后的普通用户安装包** | 独立 Chromium 用同一账号完成五项操作两轮，每轮后关闭浏览器、server、worker、PostgreSQL 和 Redis，再重新登录。第二次打开时两笔商机都在 Meeting 阶段，公司的自定义字段和四条 CSV 记录仍能读回。另一个工作区查不到该客户。CSV 修正、worker 写入活动和负责人交接清单的三个独立用例也通过。[完整记录](docs/verification/2026-12-04-stable.txt) · [稳定镜像第二次重启后的看板](docs/verification/dopame-1203-two-rounds.png) |
| **同一稳定镜像 · 系统包中的 CRM** | 使用独立的 Chromium 测试工具，从系统包解出的应用在同一工作区完成官方五项两轮，两次重启之后仍读到原记录。必填 CSV 数值的拦截、补值和显式零，以及 worker 写入公司活动时间线的独立用例通过。[五项及独立用例](e2e/crm-browser.mjs) |
| 11 月 22 日官方 x86_64 临时镜像 · 系统安装与桌面启动 | 新建独立写入层，安装前查无 Twenty。通过 acdev 将本版系统包一次装入镜像，系统文件检查为 1,522 项、缺失 0 项。限制普通桌面用户的外部连接后，从启动器打开 Twenty，迁移完成，server 和 worker 就绪，应用套接字返回 `status: ok`，窗口显示 **Continue With Email**。[设备原生窗口截图](docs/verification/dopame-1122.png) |
| 同一镜像 · 已安装的系统包 · Dopame 原生窗口 | 临时测试目录中的官方 1.2.3 驱动直接打开 `/usr/share/acde/packages/twenty`，在设备实际窗口中完成五项核心操作。返回看板后，Meeting 卡片仍关联 Rancher Harbor 和 Harbor Contact。重开公司详情可见 Gold verified。[设备上的看板、公司和联系人](docs/verification/dopame-1122-board.png) |
| 同一镜像 · 已安装的系统包 · 断网 Chromium | 使用临时测试工具操作系统包中的 Twenty，在 Harbor Workspace 完成两轮业务操作，两次关闭并重启全部应用服务和浏览器。第二次登录后，原工作区的两家公司、两位联系人、Meeting 阶段、两个自定义字段值以及四条 CSV 记录逐项通过。在另注册的工作区中按名称查不到第一轮的公司。[镜像内第二次重启后的看板](docs/verification/two-rounds-board.png) |
| 同一镜像 · 三项新增销售功能 | 预测随看板拖动从 35000 CNY 更新为 65000 CNY，美元项为 325 USD。又一次完整重启后，概率、续约任务和两条决策关系都能读回。完成本期续约后原任务为 Done，客户移出本期清单。[对应测试输出](docs/verification/2026-12-04.txt) |
| Rancher Desktop · Linux x86_64 构建 | 官方 `acdev check --platform linux`、`acdev build` 和 17 项服务与业务规则测试通过。审计检查了 Twenty 归档的 60,955 项、同一打包入口的启动模式、随包服务及许可证。迁移测试使用随包 PostgreSQL，覆盖并发启动、升级失败、重试和回退。[构建和回归记录](docs/verification/2026-12-04-performance.txt) |
| Rancher Desktop · Ubuntu x86_64 · 断网 Dopame 原生窗口 | 官方 `acdev test` 实际打开应用，从新账号完成五项操作。窗口内拖动商机、用文件选择器导入 CSV，再次打开看板和公司详情，仍显示 Meeting 及 Gold verified。用例通过。[原生窗口用例](e2e/workspace.e2e.ts) |
| Rancher Desktop · 断网 Chromium · 系统包 | 在同一工作区完成上表两轮业务操作，每轮重启浏览器、server、worker、PostgreSQL 和 Redis 后重新登录。第二次重启仍看到两张 Meeting 卡片、两位关联联系人、两项自定义字段的原值，以及四条各出现一次的导入记录。独立注册的第二个工作区查不到第一家公司的记录。[两轮界面验收](e2e/crm-browser.mjs) |
| 同一系统包 · 独立回归 | CSV 的必填数值从 `101 / 空白 / 0` 补成 `101 / 102 / 0` 后才写入。公司创建事件由 worker 写入正确的活动时间线。交接清单显示负责人及未结商机，21 个联系人和 21 个未结商机翻页后都能找到。[独立用例](e2e/crm-browser.mjs) |
| Rancher Desktop · 断网 Chromium · 三项销售扩展 | 调整销售概率、建立两条决策关系、创建续约跟进后再次完整重启。手动设置的两个概率、金额、联系人关系和原任务链接均保留。完成续约后原任务状态为 Done，客户离开本期清单。[各项入口与实包截图](#feature-check) |

两轮 Chromium 用例遇到渲染器崩溃、未处理的页面异常或意外弹窗会立即失败。每个交互在正式设备上的响应时间，以及「优秀」档的一次装好、数据保留与运行稳定性，均由主办方按最终版本实测。[浏览器验收设置](e2e/packaged-workspace.mjs) · [官方质量等级说明](https://0x00.community/zh-CN/events/star-hunter/)

<a id="feature-check"></a>

## 新功能

以下入口都在 Twenty 主界面。括号中给出英文按钮名称。示例可在临时工作区完成，保存后可关闭整个应用再复查。三个销售扩展沿用 Twenty 的已登录工作区，概率、续约期和商机决策关系都保存在随包 PostgreSQL。客户名称、联系人、商机和跟进任务使用实际 CRM 记录。

<a id="handoff"></a>

### 1. 客户负责人交接清单

在 Companies 中打开一家公司，展开“客户负责人交接清单”（英文界面为 Handoff checklist）。接手人可以在同一处查看公司名称、当前负责人、关联联系人的职务和主邮箱，以及未结商机的阶段。点击姓名或商机名称即可打开对应记录。联系人和商机分别按每页 20 条加载。公司还没有负责人或关联记录时会显示对应的空状态。

原版公司详情分别展示关联记录。新增清单把接手时需要的负责人、联系人和未结商机集中在同一处，并筛去已结商机。可用两家公司做对照。给 A 公司指定负责人，关联一位联系人，以及 Meeting、Customer 阶段各一笔商机。给 B 公司关联另一位联系人。打开 A 公司的交接清单，应看到 A 的负责人、联系人和 Meeting 商机。点击联系人和商机能打开原记录。B 的联系人和 Customer 商机都不在 A 的清单中。

清单复用 Twenty 当前工作区的记录查询和访问权限。默认销售流程的成交阶段为 `CUSTOMER`。如果工作区配置了 `WON`、`LOST`、`CLOSED`、`CLOSED_WON` 或 `CLOSED_LOST`，清单也将这些阶段视为已结。其余阶段和未设置阶段的商机继续显示。实际更换负责人可在公司原有的 Account Owner 字段中操作。[交接清单实现](src/company-handoff.mjs) · [独立界面验收](e2e/crm-browser.mjs)

Rancher 断网验收时，从最终压缩包启动新工作区，在 Handoff Harbor 的清单中看到了负责人 Harbor Tester、联系人 Mia Porter 和处于 Meeting 阶段的 Harbor Renewal。已成交的 Completed Sale 和另一家公司的记录均未出现在清单中。另一个客户先显示未分配负责人和两个空列表，加入 21 个联系人和 21 个未结商机后，分别展开第二页，两组记录均完整且各出现一次。截图左侧原版关联栏有两笔商机，右侧交接清单只列仍在 Meeting 的一笔。[查看实际交接清单](docs/verification/handoff-checklist.png)

<a id="forecast"></a>

### 2. 销售阶段加权预测

**用途与上游差异。** v0.31.3 的商机已有金额、币种、阶段和预计签约日。这里增加工作区共享的阶段概率、按月份和原币种计算的加权金额，以及到每笔商机的核对链接。销售经理可以直接检查某个月份的预测由哪些商机组成。

1. 在 Opportunities → All 建 `Orchid Offshore`，把 **Stage** 设为 **Screening**。编辑 **Amount** 时用金额旁的币种选择器选 **CNY**，输入 **100000**。再建 `Orchid Dollars`，选 **Meeting** 和 **500 USD**。两笔的 **Close date** 可分别填 `2033-05-12` 和 `2033-05-17`。也可选同一个更近的月份，按该月份核对下列结果。
2. 展开「销售阶段加权预测」（Weighted sales forecast），把 Screening 从默认 30 改为 **35**、Meeting 从默认 60 改为 **65**，点「保存成交概率」。找到 `2033-05 · CNY`，核对未结金额 **100000**、加权金额 **35000**。在 `2033-05 · USD` 核对 **500** 和 **325**。点击商机名称可查看原记录。
3. 在 By Stage 看板把 Orchid Offshore 拖到 Meeting，重新查看预测，人民币加权金额应为 **65000**，美元仍为 **325**。关闭再打开应用，同一工作区的两个阶段概率和结果应保留。
4. 可将其中一笔移到默认成交阶段 Customer，再刷新。该笔从未结预测移出。缺少日期、金额、币种或阶段概率的记录会列出缺项。只缺概率的商机会计入未结总额，补齐概率后才计入加权金额。月份和跟进任务使用当前成员在 Twenty 中的时区设置。选择跟随系统时使用设备时区。

实包截图中，两张卡片都在 Meeting 列。相同概率分别乘以两种原币金额，结果为 65000 CNY 和 325 USD。退出浏览器并关闭整套服务后，重新登录原工作区，仍能读回 35%、65% 两个自定概率和 65000 CNY 的预测。[查看看板与预测的同屏截图](docs/verification/weighted-forecast.png)

<a id="renewal"></a>

### 3. 客户续约预警与跟进

**用途与上游差异。** 原版已有公司、负责人和任务。这里把本期续约日期、30 天到期清单、关联跟进任务和下一期续约连为一个可重复操作的流程。

1. 在 Companies 新建 `Orchid Marine`，打开公司详情，展开「客户续约」（Customer renewal）。把续约日期设为**今天往后 20 天**，点「保存日期」。
2. 返回 Companies 列表，展开「未来 30 天待续约」（Renewals due within 30 days）。应看到 Orchid Marine、刚填的日期和到期状态。昨天到期的客户会显示「已逾期」，今天往后第 31 天的客户不在该清单内。
3. 从到期清单点公司名称回到详情，点「创建跟进任务」。出现「打开跟进任务」后点进去，在 Tasks 中核对公司关联。任务优先分配给公司负责人，公司未指定负责人时分配给当前成员。重新打开公司或重复请求，本期都指向同一条任务。
4. 重启后确认日期和任务链接仍在。把「下一期续约日期」设为**明年**，点「完成本期续约」。原任务应为 Done，公司展示下一期日期，并从本期的 30 天待办中移出。

实包截图中，Companies 有七家公司，30 天清单只列出 Orchid Marine。实测对同一期并发创建跟进，两次都返回同一个任务，公司只有一条关联。重启后打开原任务，完成续约，读回的任务状态为 `DONE`，本期清单随即清空。[查看续约清单截图](docs/verification/renewal-queue.png)

<a id="decision-map"></a>

### 4. 客户关键人决策图谱

**用途与上游差异。** 原版商机可选择一个主要联系人。此扩展允许销售针对一笔商机记录采购经办、技术评估、预算批准三个角色及他们之间的提交关系，接手人能直接看到还缺谁、该找谁推进。

1. 在 People 下建 `Jess Buyer`、`Li Tech`、`Aya Finance`，三人的 **Company** 都选同一家公司。沿用前两项的示例时，把现有商机 `Orchid Offshore` 的 **Company** 设为 `Orchid Marine` 即可。在该商机详情展开「客户关键人决策图谱」（Buying decision map）。
2. 将采购经办人设为 Jess、技术评估人设为 Li，用「采购经办人提交给」选择技术评估人，点「保存决策图谱」。应能看到 Jess → Li，并看到预算批准人尚未确认。
3. 选择 Aya 为预算批准人，让技术评估人提交给预算批准人，再保存。页面应展示 Jess → Li、Li → Aya，并提示三个角色已确认。点击姓名可打开对应联系人。
4. 重启后重新进入这笔商机，检查三个角色和两条关系。另一家公司的联系人不会列在选择框中。若将关系连成环，保存会提示修正，先前保存的关系仍可重新加载。

截图左侧是原版的单一主要联系人字段，右侧展示这笔商机的三位实际联系人和两条提交关系。整套服务重启后，Jess → Li、Li → Aya 仍链接到原来的联系人记录。[查看商机决策图谱截图](docs/verification/decision-map.png)

扩展直接在设备内计算和保存。规则实现、工作区读写和对应的界面用例可在仓库内复核。[业务规则](src/sales-rules.cjs) · [工作区数据与任务](src/sales-workbench.cjs) · [界面验收](e2e/crm-browser.mjs)

## CSV 导入质量改进

**CSV 导入预览可拦截必填数值空白。** 在原版 v0.31.3 的迁移包 `439e603` 中，公司登记号设为必填且默认值为 `900` 时，导入空单元格会悄悄保存成 `0`。Dopame 版在预览中标出已映射数值列里的空白单元格，确认时提示字段名称。销售可以直接在预览中补值，整批数据会在修正后写入。

在 Rancher 的解压发布包中实测时，独立用例通过工作区元数据接口把 `Registration number` 设为必填，随后从 Companies → Options → Import 导入三家公司，登记号依次为 `101`、空白和 `0`。预览只标出了第二家。首次点击 Confirm，核对公司列表，新增记录为零。返回预览，在空白单元格填入 `102` 并再次确认后，从 PostgreSQL 读回的登记号依次为 `101`、`102`、`0`，每家公司各一条。[验收用例](e2e/crm-browser.mjs)

构建时校验固定版本的前端文件摘要，并把同一份校验模块接入 Twenty 现有的行校验和确认按钮。[导入校验](src/csv-import.mjs) · [打包接入](scripts/apply-csv-preview.mjs)

## 总管

Companies、People、Opportunities 和 Settings 可通过文字链接进入。四项扩展的入口使用带名称和展开状态的按钮，输入框和下拉框有关联标签，记录名称可作为链接打开，加载、保存和失败会显示状态文字。原版看板的鼠标拖动已有原生窗口自动化用例。总管按自然语言操作全部五项的结果留待可用的总管环境实测。

本版声明的额外总管 actions 数量为 **0**。本地工作区 GraphQL 接口用于 CRM 页面业务操作。

<a id="build-check"></a>

## 构建与复核

**从源码生成应用包只需 acdev 和 Bun。** 比赛工作流使用 `acdev 1.2.3-ces.7` 和 Bun 1.4.5。下载并解压仓库，或正常克隆后，在项目目录运行下面这一条命令即可生成 `.acde/`。首次构建在 Bun 缓存为空时需要联网安装锁文件中的 JavaScript 依赖。

```sh
acdev build
```

构建会校验仓库里的 Twenty 归档 `runtime/twenty.tar.gz` 和服务归档 `vendor/native-linux-x64.tar.gz`，解出网页、PostgreSQL、pg_graphql 与 Redis 并装入包中。打开成品时，这些服务由应用自动启动，可在断网的 Dopame 设备上使用。归档来自从固定上游源码和镜像重建、通过 Chromium 与 Dopame 原生窗口验收的版本。[运行材料的构建与验收](https://github.com/0x00-Migration/app-twenty-fangjixin/actions/runs/48516764198)

**更新上游材料时**，运行 `bun run rebuild:runtime` 可重新生成这些归档和校验文件。这一步需要 Git、Node.js 22 或更新版本、能运行 Linux x86_64 容器的 Docker、curl、patch 和 tar。修改影响归档的补丁或源文件后，下一次 `acdev build` 也会自动走源码重建。一起提交新归档和校验文件后，其他人仍可直接用一条命令构建。

构建后可选做下面的复核和离线制包。服务测试和系统制包在 Linux x86_64 上运行。生成系统包还需要 makepkg、pacman、fakeroot、bsdtar、file 和 zstd。

```sh
acdev check --platform linux
bun run test
bun scripts/audit-package.mjs
bun run package:linux
bun run package:user
bun run package:dopame
```

服务测试要以普通用户运行，因为 PostgreSQL 的 initdb 要求数据目录归普通用户所有。CI 会另取一份干净源码，只给它 acdev、Bun 和基本 shell 工具，连续构建两次并审计成品。包审计逐项检查 Linux 程序、同文件启动入口和许可证，比对归档校验和与前后端资源，并拒绝归档中出现 `ee/`、`enterprise/` 或 `enterprise-edition/` 目录。[干净构建用例](test/clean-build.test.mjs) · [构建与测试工作流](.github/workflows/check.yml) · [安装包审计](scripts/audit-package.mjs)

<details>
<summary>历史兼容性测试 · acdev 2.0.7</summary>

12 月 3 日，在独立临时目录测试了含交接清单的旧版代码。2.0.7 自带的 acde 可在没有 Bun 和 Node 的 PATH 中构建官方后端示例。Twenty 通过了平台检查，构建先停在 PostgreSQL 的符号链接，再在测试副本中停在 Twenty 对 `node:module` 的导入。当次设备复核使用 1.2.3。[官方 2.0 变更说明](https://github.com/0x00-Community/acdev/blob/v2.0.7/README.zh-CN.md)

</details>

从生成的安装包运行界面回归测试，可以使用下面的命令。Chromium 测试会创建临时数据目录，操作五项功能，然后重启所有服务并用原账号再次登录。已有 Chromium 时，可通过 `CHROME_BIN` 指定其可执行文件。Dopame 的测试使用官方运行器和独立工作区，Linux 无 GPU 的机器需安装 `mesa-vulkan-drivers`。

```sh
bunx playwright-core install --with-deps chromium
bun run test:crm
bun run test:dopame
```

Chromium 可按场景单独运行。`CSV` 验证必填数值的导入预览、补值和显式填写的 `0`。`worker` 核对公司创建事件、所属公司、操作人和页面时间线。`company handoff` 在全新工作区核对交接清单、跨公司隔离、已结商机、空清单及分页。`sales workbench` 共用一套安装和工作区，依次验证三项销售功能，再关闭所有服务、重新登录并复核。`five CRM flows` 用两套不同的业务数据跑核心操作。

以下命令默认使用 `acdev build` 生成的 `.acde`。若要验证发布包，先将 `TWENTY_PACKAGE_DIR` 设为已经解压、包含 `web/` 和 `backend/` 的目录。

```sh
node --test --test-name-pattern='five CRM flows' e2e/crm-browser.mjs
node --test --test-name-pattern='sales workbench' e2e/crm-browser.mjs
node --test --test-name-pattern=CSV e2e/crm-browser.mjs
node --test --test-name-pattern=worker e2e/crm-browser.mjs
node --test --test-name-pattern='company handoff' e2e/crm-browser.mjs
```

CI 在 Chromium 验收日志中输出已登录后的列表切换用时，本地可用 `TWENTY_MEASURE_SWITCHES=1 bun run test:crm` 复测。用例先创建并关联公司和联系人，预热一次，再在两张列表之间往返六次。每次从点击侧栏开始计时，等本轮创建的记录可见并经过两帧绘制，输出各次毫秒数。销售面板的用例还通过实际的 `/metadata` 接口，分别以串行和 3 并发读取预测，每次校验已编辑的人民币和美元加权金额后再计入分位数。[计时用例](e2e/crm-browser.mjs)

Chromium 验收默认给后端启动、登录页加载和新工作区初始化各 240 秒。Dopame 原生窗口验收默认等待登录页和新工作区各 360 秒，可见窗口沿用桌面的实际尺寸。资源受限的本地虚拟机可通过 `TWENTY_TEST_START_TIMEOUT_MS` 调整测试等待时间。11 月 22 日镜像的 `/tmp` 是内存盘，实测一份 Chromium 测试数据目录占约 628 MiB。运行验收工具时，可将 `TMPDIR` 指向普通用户可写的磁盘目录，让临时数据库和展开的运行文件落盘。

## AI 工具

使用 OpenAI Codex 进行迁移开发、运行时调试和验收。
