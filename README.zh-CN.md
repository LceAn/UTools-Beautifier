# UTools-Beautifier

> 面向 ZTE F50 UFI-TOOLS 网页控制台的脚本插件集合。

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![UFI-TOOLS v4.0.0](https://img.shields.io/badge/UFI--TOOLS-v4.0.0-orange.svg)

[English](README.md) · 简体中文

UTools-Beautifier 把 ZTE F50 随身路由器自带的 UFI-TOOLS 管理页面改造成一个真正顺手的类桌面控制台。仓库提供四个彼此独立、单文件即可运行的 JavaScript 插件：整套界面重构、插件收纳管理、电话与短信面板，以及支持官方余额/流量查询的运营商信息工作区。所有插件都是纯浏览器端脚本，没有构建步骤，也不需要额外的服务端组件。插件界面为中文，与目标固件的使用习惯一致。

![UTools-Beautifier 效果图](https://github.com/user-attachments/assets/6f04bf82-1dac-4d17-b265-4170df5a1904)

## 对比两次诊断读数

在 WebOS 网络诊断中点击「设为基准」，刷新状态后可在顶部查看发生变化、新增或消失的指标。基准仅在当前弹窗内保留，清除基准或关闭窗口即释放。

点击「导出 .md」生成 Markdown 报告，「复制报告」获取纯文本。两者共用过滤后的本地快照。报告隐藏地址栏的值，并遮蔽其他字段中可识别的地址、手机号和长数字标识。分享前仍请检查自定义固件文本。

## 插件列表

四个插件均已发布在仓库根目录，可通过 UTools 页面导入。

| 文件 | 版本 | 作用 |
| --- | --- | --- |
| `Web重构_v26.18.1.js` | 26.18.1 | 重构控制台界面：分组导航、首页仪表盘、主题、壁纸与设置中心。 |
| `UTools-Beautifier-V1.0.1.js` | 1.0.1 | 只做收纳：把原生插件按钮移入收纳箱或彻底隐藏。 |
| `电话与短信_V1.4.1.js` | 1.4.1 | 为控制台增加拨号盘与短信会话面板。 |
| `运营商信息_V1.5.0.js` | 1.5.0 | 分开显示设备用量、官方套餐和加油包余量，按月核对流量与话费账单。 |

## 功能特性

- **控制台重构（`Web重构`）** — 分组导航（首页 / 状态 / 网络 / 系统 / 工具 / 扩展）、随信号变化的品牌图标（良好、一般、较弱、差、离线、未知六种状态）、运营商与网络类型胶囊、在线状态指示、日间 / 夜间 / 跟随系统主题，以及桌面、平板、手机三档响应式布局。
- **首页仪表盘** — 连接、射频指标、实时网速与系统资源一屏呈现；八核 CPU 的占用、频率与温度默认全部展开；出口 IPv4 / IPv6 地址支持鼠标和键盘复制。
- **壁纸与外观** — 内置 Bing 每日风景、极简随机摄影（picsum）、CSS 渐变、无背景，也支持自定义 URL，并配半透明底板与 10 余项美化开关。
- **设置中心与诊断** — 统一设置页支持分类搜索，原生消息转发配置、插件管理、兼容开关集中管理；网络诊断汇总连接、信号、流量、地址与负载，支持脱敏报告；关于页通过设备同源代理读取最新 WebOS 源码与 Stars。
- **插件收纳（`UTools-Beautifier`）** — 每个按钮可放入三个区域之一（主页可见、收纳箱、彻底隐藏）；通过包裹插件容器的 `appendChild` 自动接管新安装的插件按钮，其他弹窗打开时自动收起自身弹窗。
- **电话与短信（`电话与短信`）** — 自适应拨号盘、接听/挂断；桌面端短信左右分栏，手机端在列表与会话间切换；支持新建短信、按会话独立保存的内存草稿、字符统计与输入校验；短信页每 15 秒静默刷新，按消息 ID 复用 DOM 节点，保留阅读位置。
- **运营商信息（`运营商信息`）**：识别中国移动、联通、电信和广电。用量概览、月度记录、官方回执和查询设置分栏显示。移动 `10086`、联通 `10010` 和电信 `10001` 的短信查询需要手动确认，只有匹配的回复才算查询成功。
- **中国广电（10099）**：直接读取设备中的官方回执，不自动发送短信或尝试无效菜单指令。只有配置了可用的查询服务，才会额外请求广电接口。插件不保存广电小程序登录态。

## 快速开始

### 通过 UTools 页面导入（推荐）

> 直接导入 `.js` 文件每次都会报错。请改为新建空文本插件后粘贴代码。

1. 打开 UTools 页面 `http://192.168.100.1:2333/`。
2. 点击顶部 **「插件功能」** → **「增加插件」**。
3. **新建一个空文本插件**，不要直接导入 `.js` 文件。
4. 点击刚创建的插件，进入 **编辑模式**。
5. 从上方表格中任选要安装的插件，复制其 `.js` 文件的全部内容，粘贴并保存。
6. 刷新页面，插件即生效。

### 控制台注入（备用）

1. 打开 UTools 页面，按 `F12` 进入开发者工具。
2. 切换到 **Console** 标签。
3. 粘贴插件的全部源码，按 `Enter`。

### 首次运行说明

- Web 插件首次加载会弹出欢迎页并识别设备型号；在非 F50 设备上会提示一键关闭重度增强。
- 收纳插件把按钮分区保存在 `localStorage` 的 `kano_beautifier_v1_config` 中；Web 插件把设置保存在 `kano_webos_config_v26_clean` 中。
- 更新插件后请刷新 UTools 页面，以确保旧实例被替换。

## 使用

| 插件 | 入口 | 说明 |
| --- | --- | --- |
| `Web重构_v26.18.1.js` | 顶栏导航与首页仪表盘 | 暴露 `window.KanoWebOS`（包含 `openSettingsDialog`、`openNetworkDiagnostics`、`switchGroup`、`exportConfig`、`applyAppearance`、`openToolboxDrawer`、`openPhoneSms`、`destroy` 等）。保存插件后会回读校验写入结果。 |
| `UTools-Beautifier-V1.0.1.js` | 功能列表中的「扩展工具」区：收纳箱、收纳设置 | 收纳箱存放次级按钮；收纳设置包含三分区拖拽路由表与关于/更新标签页。不改动界面样式。 |
| `电话与短信_V1.4.1.js` | 工具栏按钮或 `window.KanoPhoneSMS.open()` | 公开接口：`open`、`close`、`dial`、`hangup`、`answer`、`refreshStatus`、`readSmsList`、`sendSms`。 |
| `运营商信息_V1.5.0.js` | 首页「运营商信息」卡片或 `window.KanoOperatorInfo.open()` | 公开接口还包含 `refresh`、`readReplies`、`sendQuery`、`queryBroadcastApi`、`setBroadcastApiUrl`、`getBroadcastApiUrl`、`detectOperator`、`parseCarrierSms`、`destroy`。 |

### 运营商信息：核对用量和账单

- **用量概览**：有 WebOS 首页时复用 F50 的本月、今日、实时上下行与无线指标，无需额外测速。设备流量并非套餐扣减量，实时上下行也不是带宽上限。套餐、加油包等分开显示，过月或超过 24 小时的回执标注为历史记录。
- **月度记录**：优先按短信中的“截至”时间归档，账单按消费月归档。对比图仅比较同类资源每月最后一次明确报告的已用量，日期可能早于月末；不累加多次提醒，也不把“已用尽”当成零用量。账单的消费金额与实际应付分别列出。
- **官方回执**：可按关键词、日期和类别筛选。点数值旁的短信图标可核对单条原文，返回时保留原有选择。验证短信不显示正文，不参与搜索或统计。
- **同步范围**：控制台加载后读取最近 500 条设备短信，先按号码筛选再解码。页面保持打开时，每分钟检查最近 24 条，有变动时重新读取，每 5 分钟完整核对一次。手动刷新会完整核对，不会发送短信。历史范围取决于设备保留的短信，不是长期独立存档。

### 可选：10099-Tracker 本地服务

运营商插件直接从 F50 读取 `10099` 短信，不需要额外服务。如果需要广电官方小程序 API 的完整资源明细，仓库提供了 [10099-Tracker](10099-Tracker/README.md)——一个自托管、缓存官方流量数据的代理服务。F50 固件没有 Python、Node 或 Docker，请把它部署在具备这些环境且可信的设备上。首次使用必须从官方小程序复制一次短期有效的 cURL；之后服务默认每 15 分钟自动刷新。

```bash
cd 10099-Tracker
./run-native.sh                 # 创建 .venv、安装 requests，并在 8000 端口启动
# 或者
cp .env.example .env
docker compose up -d --build
```

打开 `http://127.0.0.1:8000/`，输入 `data/admin_token` 中的令牌，粘贴 cURL 并保存。然后在插件的 **「运营商信息 → 查询设置 → 广电查询服务」** 中填入 `http://<服务主机>:8000/traffic?details=1`，或在控制台执行：

```js
window.KanoOperatorInfo.setBroadcastApiUrl('http://<服务主机>:8000/traffic?details=1');
window.KanoOperatorInfo.queryBroadcastApi(true);
```

传入空字符串可停用该服务。切勿把抓包得到的 cURL、`config.json` 或管理令牌提交到仓库。

| 接口 | 用途 |
| --- | --- |
| `/health` | 服务、自动查询、缓存与授权状态 |
| `/project-version` | WebOS 版本与 GitHub Stars 的只读缓存代理 |
| `/traffic`、`/traffic?details=1` | 缓存的流量汇总，可选附加分类明细 |
| `/traffic?details=1&refresh=1` | 立即刷新官方接口 |
| `/api/config`、`/api/extract-curl` | 脱敏配置状态与提交 cURL（需要 `X-Admin-Token`） |

配置读取 `APP_PORT`、`TRAFFIC_REFRESH_SECONDS`（默认 900）与 `ADMIN_TOKEN`，详见 [10099-Tracker/README.md](10099-Tracker/README.md)。

## 项目结构

```
UTools-Beautifier/
├── Web重构_v26.18.1.js           # 控制台重构插件（当前版本）
├── UTools-Beautifier-V1.0.1.js   # 插件收纳管理
├── 电话与短信_V1.4.1.js          # 拨号盘 + 短信会话
├── 运营商信息_V1.5.0.js          # 运营商回执与月度对比
├── 10099-Tracker/               # 可选的本机流量代理（Python / Docker）
├── tests/                       # Node.js 回归脚本
├── CHANGELOG.md
├── ROADMAP.md
└── LICENSE
```

## 测试

`tests/` 目录下是独立的 Node.js 脚本，无需 `npm install`。它们把插件源码加载进 `vm` 沙箱，配合最小化的 DOM 桩，对行为和生成的标记做断言。在仓库根目录执行单个文件：

```bash
node tests/phone_sms.test.js
node tests/operator_workspace.test.js
node tests/operator_broadcast_auto.test.js
node tests/webos_home_layout.test.js
```

该目录下的其余文件用法相同，通过时会打印 `... : ok`。可选代理服务的单元测试在其目录内运行：

```bash
cd 10099-Tracker
python3 -m unittest -v
```

## 文档

- [CHANGELOG.md](CHANGELOG.md) — 各插件的版本记录
- [ROADMAP.md](ROADMAP.md) — 各插件的后续计划
- [10099-Tracker/README.md](10099-Tracker/README.md) — 本地代理的部署方式与接口说明

## 许可证

MIT — 见 [LICENSE](LICENSE)。
