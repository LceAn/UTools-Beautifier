# UTools-Beautifier

**English** · [简体中文](README.zh-CN.md)　|　[Latest release](https://github.com/LceAn/UTools-Beautifier/releases/latest) · [Changelog](CHANGELOG.md) · [Issues](https://github.com/LceAn/UTools-Beautifier/issues)

A dashboard for the **ZTE F50** UFI-TOOLS console. See live speeds, signal quality and system load together, or keep the stock interface and add calls, SMS or carrier usage on their own. The plugins use Chinese labels.

**New here?** [Download WebOS](https://github.com/LceAn/UTools-Beautifier/releases/download/v1.5.1/F50-WebOS-v26.19.1.txt) and follow the three steps below. For the original UI with fewer buttons, choose Organizer instead.

## Downloads

[Bundle v1.5.1 · ZIP](https://github.com/LceAn/UTools-Beautifier/releases/download/v1.5.1/UTools-Beautifier-v1.5.1.zip) · [SHA-256 checksums](https://github.com/LceAn/UTools-Beautifier/releases/download/v1.5.1/SHA256SUMS.txt) · [Release notes](https://github.com/LceAn/UTools-Beautifier/releases/tag/v1.5.1)

| Plugin | What you get | Download | Source |
| --- | --- | --- | --- |
| **WebOS** | Dashboard, navigation, wallpaper, message forwarding, plugin manager and diagnostics | [26.19.1 TXT](https://github.com/LceAn/UTools-Beautifier/releases/download/v1.5.1/F50-WebOS-v26.19.1.txt) | [JS](Web重构_v26.19.1.js) |
| **Carrier info** | Device traffic, plan allowances, monthly bills and the SMS behind each reading | [1.5.1 TXT](https://github.com/LceAn/UTools-Beautifier/releases/download/v1.5.1/F50-Operator-v1.5.1.txt) | [JS](运营商信息_V1.5.1.js) |
| **Phone & SMS** | Dialer, incoming calls, conversations, drafts and new messages | [1.4.1 TXT](https://github.com/LceAn/UTools-Beautifier/releases/download/v1.5.1/F50-Phone-SMS-v1.4.1.txt) | [JS](电话与短信_V1.4.1.js) |
| **Organizer** | Keep the stock console and sort plugin buttons into home, drawer or hidden | [1.0.2 TXT](https://github.com/LceAn/UTools-Beautifier/releases/download/v1.5.1/F50-Organizer-v1.0.2.txt) | [JS](UTools-Beautifier-V1.0.2.js) |

`v1.5.1` identifies the bundle. Each plugin has its own version and works independently. Each TXT is byte-for-byte identical to the corresponding JS source. Extract the ZIP: individual TXT files are in `plugins/` and their JS sources are at the root.

## Install or update

For F50 firmware with the UFI-TOOLS 4.x plugin menu. The device used for testing runs **UFI-TOOLS 4.1.7**. No firmware flashing, build step or Docker installation is required. Calls, SMS and forwarding depend on firmware and SIM support.

1. Connect to the F50, sign in to the [local console](http://192.168.100.1:2333/) and back up your plugins under **插件功能 → 一键导出插件文件**. Use your own management address if it differs.
2. Download one TXT above. Under **插件功能 → 添加插件**, create a text plugin, open its editor and paste the entire file, including the script markers. This also works when the stock importer rejects JS files.
3. Save, select **提交** (submit), then refresh. For WebOS, check the version under **界面设置 → 关于**. The other plugins have their own buttons.

**Already running WebOS?** Open **界面设置 → 插件管理**, wait for the plugin count, then export a backup. Select the existing entry, replace its entire source and choose **保存插件**. Wait for readback verification and reload. Use **导入插件文件** for new plugins only: importing again adds a second entry.

> WebOS 26.19.1 stops writes if the device returns an empty or incomplete list. Copy any unsaved edits, then choose **重新读取插件列表** to reload. On older versions, never submit an unexpected zero count or a `?`. To roll back, restore the old source in the same entry. Do not enable two versions together.

## WebOS settings and diagnostics

![WebOS in dark mode with theme, appearance, title colors, header and wallpaper controls](docs/images/webos-settings.jpg)

*WebOS 26.19.1 on desktop. Both screenshots use demo data.*

- **Navigation (导航与页面):** Reorder modules across groups. Search settings by category or switch sections from the dropdown on small screens.
- **Appearance (外观与背景):** Set the theme, accent color, text size and header opacity. Enable the background image to see options for the selected wallpaper source.
- **Forwarding and plugins:** Secrets are masked again when you leave forwarding. Plugin source loads only when you open the manager. Search by filename or source and collapse search to restore the list.
- **Diagnostics (网络诊断):** Choose **设为基准** and refresh to see added, changed or missing readings. Closing the dialog clears the baseline. **复制报告** and **导出 .md** use the same masked snapshot. Review custom firmware fields before sharing.

## Carrier info

![Carrier settings with sync status, optional 10099 service, SIM and network, and masked identifiers](docs/images/carrier-settings.jpg)

*Carrier info 1.5.1. Official SMS still syncs without a configured China Broadnet service.*

| Tab | How to interpret the data |
| --- | --- |
| Usage (用量概览) | Router traffic counts bytes transferred. Plan allowances come from carrier replies or an authorized service. Add-ons stay separate. Current speeds are not bandwidth limits. |
| History (月度记录) | Each month uses the last explicit reading per resource, not the sum of repeated reminders. Bills separate charges from the amount due by usage month. |
| Replies (官方回执) | Filter by date, category or keyword and trace a reading to its original SMS. Verification code bodies are excluded from display, search and totals. |
| Settings (查询设置) | Detect or select the carrier, review SIM and network status, and save or undo service URL changes. Leaving the tab or closing the panel masks identifiers again. |

**Refresh does not send an SMS.** While the console is open, the plugin filters the latest 500 device messages for carrier replies. It checks the latest 24 every minute and rechecks the full window on changes or every five minutes. History depends on messages retained on the device. Active SMS queries for China Mobile, China Unicom and China Telecom require confirmation and may incur charges.

**China Broadnet (10099)** reads existing replies automatically without sending menu numbers. For extra mini-program details, deploy [10099-Tracker](10099-Tracker/README.md) separately on a trusted host, authorize it, then save `http://<service-host>:8000/traffic?details=1` under **查询设置 → 广电查询服务**. The service refreshes every 15 minutes by default. Expired sessions require renewed authorization. Clear and save the URL to disable the integration. From another device, `127.0.0.1` means the device running the browser.

<details>
<summary>Development, testing and feedback</summary>

Run from a source checkout with Node.js 20 or newer. No npm install is needed.

```sh
node --test tests/*.test.js
```

With the optional service dependencies installed, run `python3 -m unittest discover -s 10099-Tracker`. Browser entry points: `window.KanoWebOS.openSettingsDialog()`, `window.KanoPhoneSMS.open()` and `window.KanoOperatorInfo.open()`.

Plugins run inside a signed-in device console. Install only trusted code. When [reporting a bug](https://github.com/LceAn/UTools-Beautifier/issues/new), include firmware and plugin versions, browser, viewport and steps to reproduce. Never post complete plugin backups, SMS, device identifiers, passwords, webhook URLs, authorization requests or tokens.

</details>

[Roadmap](ROADMAP.md) · [MIT license](LICENSE) · [10099-Tracker upstream license](10099-Tracker/UPSTREAM-LICENSE.txt)
