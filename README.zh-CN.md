# UTools-Beautifier

[English](README.md) · **简体中文**　|　[最新发布](https://github.com/LceAn/UTools-Beautifier/releases/latest) · [更新日志](CHANGELOG.md) · [反馈问题](https://github.com/LceAn/UTools-Beautifier/issues)

把中兴 **ZTE F50** 的 UFI-TOOLS 控制台改成一页看清网速、信号和设备负载的仪表盘。四个插件可独立安装，保留原界面也能单独使用电话、短信和运营商查询。

**第一次安装？** [下载 WebOS 控制台](https://github.com/LceAn/UTools-Beautifier/releases/download/v1.5.1/F50-WebOS-v26.19.1.txt)，然后按下方三步安装。只想整理原来的按钮，请选「插件收纳」。

## 下载

[合集 v1.5.1 · ZIP](https://github.com/LceAn/UTools-Beautifier/releases/download/v1.5.1/UTools-Beautifier-v1.5.1.zip) · [SHA-256 校验清单](https://github.com/LceAn/UTools-Beautifier/releases/download/v1.5.1/SHA256SUMS.txt) · [发布说明](https://github.com/LceAn/UTools-Beautifier/releases/tag/v1.5.1)

| 插件 | 适合你的场景 | 下载 | 源码 |
| --- | --- | --- | --- |
| **WebOS 控制台** | 首页仪表盘、分组导航、壁纸、消息转发、插件管理、网络诊断 | [26.19.1 TXT](https://github.com/LceAn/UTools-Beautifier/releases/download/v1.5.1/F50-WebOS-v26.19.1.txt) | [JS](Web重构_v26.19.1.js) |
| **运营商信息** | 区分设备用量与套餐余量，按月查账单，回看官方短信 | [1.5.1 TXT](https://github.com/LceAn/UTools-Beautifier/releases/download/v1.5.1/F50-Operator-v1.5.1.txt) | [JS](运营商信息_V1.5.1.js) |
| **电话与短信** | 拨号、接听、会话、短信草稿和新消息 | [1.4.1 TXT](https://github.com/LceAn/UTools-Beautifier/releases/download/v1.5.1/F50-Phone-SMS-v1.4.1.txt) | [JS](电话与短信_V1.4.1.js) |
| **插件收纳** | 保留原界面，把扩展按钮分为主页、收纳箱和隐藏三组 | [1.0.2 TXT](https://github.com/LceAn/UTools-Beautifier/releases/download/v1.5.1/F50-Organizer-v1.0.2.txt) | [JS](UTools-Beautifier-V1.0.2.js) |

`v1.5.1` 是合集版本号，各插件独立更新。每份 TXT 与对应 JS 的内容逐字节相同。ZIP 解压后，`plugins/` 目录里是可单独安装的 TXT，根目录保留对应源码。

## 安装与升级

适用于有「插件功能」的 F50 UFI-TOOLS 4.x 控制台。本次验证环境为 **UFI-TOOLS 4.1.7**。无需刷机、构建或安装 Docker。通话、短信和转发功能取决于固件与 SIM 卡支持。

1. 连接 F50，打开 [UFI-TOOLS 控制台](http://192.168.100.1:2333/) 并登录。地址改过的设备使用自己的管理地址。先在 **插件功能 → 一键导出插件文件** 中备份。
2. 下载上表中的一份 TXT。在 **插件功能 → 添加插件** 新建文本插件，打开编辑器，粘贴 TXT 全文。保留文件首尾的脚本标记；原生界面无法直接导入 JS 时也用这个方法。
3. 保存并点 **提交**，刷新页面。安装 WebOS 后，打开 **界面设置 → 关于** 查看当前版本；其他插件从对应的功能按钮进入。

**已装 WebOS？** 打开 **界面设置 → 插件管理**，等插件数量显示后先导出备份。升级时选择原条目，完整替换源码并点 **保存插件**，等回读校验和页面刷新。只有首次添加其他插件才用「导入插件文件」。重复导入不会覆盖旧条目。

> 如果设备返回空内容或列表不完整，WebOS 26.19.1 会暂停写入。先复制未保存的源码，再点「重新读取插件列表」。旧版若显示 `?` 或异常的 0 项，请勿提交。需要回退时，在原条目恢复备份中的旧源码，不要同时启用两个版本。

## WebOS 设置与诊断

![WebOS 深色设置中心：主题、视觉效果、渐变标题、顶栏和壁纸](docs/images/webos-settings.jpg)

*WebOS 26.19.1，桌面预览。本文截图均使用演示数据。*

- **导航与页面**：调整首页和各组模块顺序。搜索可定位设置分类，窄屏通过顶部下拉框切换分类。
- **外观与背景**：调整日夜模式、强调色、字号和顶栏透明度。打开「启用背景图」后选择壁纸来源，只有当前来源的选项会显示。
- **消息转发与插件管理**：离开转发页会重新遮盖密钥。首次进入插件管理才读取插件源码；可按名称或源码搜索，收起搜索即恢复完整列表。
- **网络诊断**：点「设为基准」后刷新，对照新增、变化和消失的指标。关闭弹窗会清除基准。「复制报告」与「导出 .md」使用同一份脱敏快照，分享前仍需检查自定义固件文本。

## 运营商信息

![运营商查询设置：同步状态、可选广电接口、SIM 与网络、已遮盖的设备标识](docs/images/carrier-settings.jpg)

*运营商信息 1.5.1。广电接口未配置时仍会同步设备中已有的官方短信。*

| 页面 | 数据从哪里来 |
| --- | --- |
| 用量概览 | 设备统计反映路由器传输的流量，套餐余量来自运营商回执或已授权接口。加油包单列，实时网速不是带宽上限。 |
| 月度记录 | 对比同类资源每月最后一次明确报告的用量，不累加重复提醒。账单按消费月区分消费金额与实际应付。 |
| 官方回执 | 按日期、类别或关键词筛选，可从读数返回对应原文。验证码正文不参与统计、展示或搜索。 |
| 查询设置 | 自动识别或手选运营商，核对 SIM 与网络。修改服务地址后可保存或撤销，切页或关闭会重新遮盖标识。 |

**刷新不等于发送短信。** 控制台打开时，插件从设备最近 500 条短信中筛选运营商回执，每分钟检查最近 24 条，有变化或每 5 分钟完整核对。历史记录只覆盖设备仍保留的短信。移动、联通和电信的主动短信查询需要确认，运营商可能收费。

**中国广电 10099** 默认自动读取已有回执，不会自动回复菜单序号。需要小程序明细时，可在可信主机单独部署 [10099-Tracker](10099-Tracker/README.md)，按说明完成首次授权，再到 **查询设置 → 广电查询服务** 保存 `http://<服务主机>:8000/traffic?details=1`。服务默认每 15 分钟刷新，授权失效时需要重新授权。清空地址并保存即可停用接口。浏览器在另一台设备上时，`127.0.0.1` 指向浏览器所在设备。

<details>
<summary>开发、测试与反馈</summary>

从源码仓库根目录运行插件测试（建议 Node.js 20 或以上，无需安装 npm 依赖）：

```sh
node --test tests/*.test.js
```

可选服务安装依赖后运行 `python3 -m unittest discover -s 10099-Tracker`。插件入口：`window.KanoWebOS.openSettingsDialog()`、`window.KanoPhoneSMS.open()` 和 `window.KanoOperatorInfo.open()`。

插件在已登录的设备页面中执行，请只安装可信源码。提交 [Issue](https://github.com/LceAn/UTools-Beautifier/issues/new) 时请附上固件、插件版本、浏览器、窗口尺寸和复现步骤。不要公开完整插件备份、短信、设备标识、密码、Webhook、授权请求或令牌。

</details>

[后续计划](ROADMAP.md) · [MIT 许可证](LICENSE) · [10099-Tracker 上游许可证](10099-Tracker/UPSTREAM-LICENSE.txt)
