# UTools-Beautifier

> Userscript plugin collection for the ZTE F50 UFI-TOOLS web console.

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![UFI-TOOLS v4.0.0](https://img.shields.io/badge/UFI--TOOLS-v4.0.0-orange.svg)

English · [简体中文](README.zh-CN.md)

UTools-Beautifier turns the stock UFI-TOOLS management page of a ZTE F50 portable router into a manageable, desktop-like console. It ships four independent, single-file JavaScript plugins: a full UI rebuild, a plugin organizer, a phone/SMS panel, and a carrier info workspace with official balance and data queries. Every plugin is plain JavaScript that runs in the browser, with no build step and no server component. The plugin interface is in Chinese, matching the target firmware.

![UTools-Beautifier overview](https://github.com/user-attachments/assets/6f04bf82-1dac-4d17-b265-4170df5a1904)

## Compare two diagnostic readings

In the WebOS network diagnostics panel, choose **设为基准**, refresh the dashboard, then review changed, new and missing readings at the top. The baseline exists only in the current dialog. Clearing it or closing the dialog discards it.

Use **导出 .md** for a Markdown report or **复制报告** for plain text. Both use the same filtered snapshot. The address section is hidden in reports, and recognizable addresses, phone numbers and long identifiers in other fields are masked. Review custom firmware text before sharing. The export works locally.

## Plugins

All four plugins are released at the repository root and are imported through the UTools page.

| File | Version | What it does |
| --- | --- | --- |
| `Web重构_v26.18.1.js` | 26.18.1 | Rebuilds the console UI with grouped navigation, a home dashboard, themes, wallpaper and a settings center. |
| `UTools-Beautifier-V1.0.1.js` | 1.0.1 | Organizer only: moves native plugin buttons into a toolbox drawer or hides them. |
| `电话与短信_V1.4.1.js` | 1.4.1 | Adds a dialer and an SMS conversation panel to the console. |
| `运营商信息_V1.5.0.js` | 1.5.0 | Separates device traffic from carrier allowances and compares usage and bills by month. |

## Features

- **Rebuilt console (`Web重构`)** — grouped navigation (Home / Status / Network / System / Tools / Extensions), a signal-aware brand icon with six states (good, ok, weak, bad, offline, unknown), carrier and network-type pills, an online-status indicator, light/dark/system themes and responsive desktop, tablet and phone layouts.
- **Home dashboard** — connection, radio metrics, live traffic and system resources on one screen; eight CPU cores with usage, frequency and temperature shown without expanding; exit IPv4/IPv6 addresses can be copied by mouse or keyboard.
- **Wallpaper and appearance** — Bing daily image, random photography presets, CSS gradients or a custom URL, backed by translucency settings and 10+ style options.
- **Settings center and diagnostics** — unified settings with category search, native message-forwarding configuration, plugin management, compatibility switches, a network diagnostic summary with a redacted report, and an about page that checks the latest WebOS source and stars through the same-origin proxy.
- **Plugin organizer (`UTools-Beautifier`)** — three zones per button (visible on home, in the toolbox drawer, fully hidden); it wraps `appendChild` on the plugin container so newly added plugin buttons are routed automatically, and closes its own dialogs when another modal opens.
- **Phone and SMS (`电话与短信`)** — adaptive keypad, call answer/hang-up, two-pane SMS threads on desktop and list/conversation switching on mobile; new messages, per-thread in-memory drafts, character count and validation; silent refresh every 15 seconds that reuses DOM nodes so reading position is kept.
- **Carrier info (`运营商信息`)**: detects China Mobile, Unicom, Telecom and Broadnet and separates overview, monthly history, replies and settings. SMS queries to `10086`, `10010` and `10001` require confirmation. Only a matching reply counts as success.
- **China Broadnet (10099)**: reads official SMS from the device without sending messages or trying unsupported menu commands. API requests only run when a service is configured. The plugin does not store mini-program login credentials.

## Quick Start

### Import through the UTools page (recommended)

> Importing a `.js` file directly can fail every time with an error. Create an empty text plugin and paste the code instead.

1. Open the UTools page at `http://192.168.100.1:2333/`.
2. Click **插件功能** (Plugin features) → **增加插件** (Add plugin).
3. Create a new **empty text plugin** instead of importing the `.js` file.
4. Open the new plugin in **edit mode**.
5. Copy the entire content of the desired plugin file from the table above, paste it and save.
6. Refresh the page; the plugin is active.

### Inject from the browser console (fallback)

1. Open the UTools page and press `F12`.
2. Switch to the **Console** tab.
3. Paste the full plugin source and press `Enter`.

### First run notes

- On first load the Web plugin shows a welcome dialog that identifies the device; on non-F50 devices it recommends turning off heavy enhancements with one click.
- The organizer remembers button placement in `localStorage` under `kano_beautifier_v1_config`; the Web plugin stores its settings under `kano_webos_config_v26_clean`.
- After updating a plugin, reload the UTools page so the old instance is replaced.

## Usage

| Plugin | Entry point | Notes |
| --- | --- | --- |
| `Web重构_v26.18.1.js` | Header navigation and home dashboard | Exposes `window.KanoWebOS` (`openSettingsDialog`, `openNetworkDiagnostics`, `switchGroup`, `exportConfig`, `applyAppearance`, `openToolboxDrawer`, `openPhoneSms`, `destroy`, among others). Saving a plugin reads it back to verify the write. |
| `UTools-Beautifier-V1.0.1.js` | "扩展工具" section in the function list: 收纳箱 (drawer) and 收纳设置 (settings) | Drawer holds secondary buttons; settings hosts the three-zone routing board and an about/update tab. No visual restyling. |
| `电话与短信_V1.4.1.js` | Toolbar button or `window.KanoPhoneSMS.open()` | Public API: `open`, `close`, `dial`, `hangup`, `answer`, `refreshStatus`, `readSmsList`, `sendSms`. |
| `运营商信息_V1.5.0.js` | Home card "运营商信息" or `window.KanoOperatorInfo.open()` | Public API also includes `refresh`, `readReplies`, `sendQuery`, `queryBroadcastApi`, `setBroadcastApiUrl`, `getBroadcastApiUrl`, `detectOperator`, `parseCarrierSms`, `destroy`. |

### Reading carrier usage and bills

- **用量概览 (Overview)** reuses the WebOS dashboard's monthly and daily counters, current rates and radio readings when available. Device bytes are not carrier deductions, and current rates are not a speed test. Plan and add-on balances are separate. Previous-month or day-old results are marked as historical.
- **月度记录 (Monthly history)** uses the carrier's “as of” date when available, and the billing period for bills. Comparisons use the last explicit usage reading of the same resource in each month, which need not be the month-end total. Alerts are never added together. An exhausted pack is not zero usage. Charges and amounts due are separate.
- **官方回执 (Replies)** supports date, keyword and category filters. Open a source message beside a value and return to the previous view. Verification message bodies are excluded from display, search and statistics.
- **Sync** initially reads up to 500 recent device messages, filtering by sender before decoding. While the console page is running, the plugin checks the latest 24 messages every minute and reconciles the full window on changes, every five minutes and on manual refresh. Refresh does not send SMS. History depends on messages retained on the F50 and is not a separate archive.

### Optional: 10099-Tracker local service

The carrier plugin reads `10099` SMS directly from the F50, so no extra service is required. If you need the full resource breakdown from the China Broadnet mini-program API, the repository includes [10099-Tracker](10099-Tracker/README.md), a self-hosted proxy that caches official traffic data. The F50 firmware has no Python, Node or Docker, so run it on a trusted machine that does. The first run always requires a short-lived cURL copied from the official mini-program; the service then refreshes every 15 minutes.

```bash
cd 10099-Tracker
./run-native.sh                 # creates .venv, installs requests, serves on port 8000
# or
cp .env.example .env
docker compose up -d --build
```

Open `http://127.0.0.1:8000/`, enter the token from `data/admin_token`, paste the cURL and save. Then connect the plugin to `http://<service-host>:8000/traffic?details=1` under **运营商信息 → 查询设置 → 广电查询服务**, or from the console:

```js
window.KanoOperatorInfo.setBroadcastApiUrl('http://<service-host>:8000/traffic?details=1');
window.KanoOperatorInfo.queryBroadcastApi(true);
```

Pass an empty string to disable the service. Never commit captured cURL, `config.json` or admin tokens.

| Endpoint | Purpose |
| --- | --- |
| `/health` | Service, auto-query, cache and authorization state |
| `/project-version` | Read-only cache proxy for WebOS version and GitHub stars |
| `/traffic` / `/traffic?details=1` | Cached traffic summary, optionally with per-resource details |
| `/traffic?details=1&refresh=1` | Force an immediate refresh |
| `/api/config`, `/api/extract-curl` | Masked config state and cURL submission (require `X-Admin-Token`) |

Configuration is read from `APP_PORT`, `TRAFFIC_REFRESH_SECONDS` (default 900) and `ADMIN_TOKEN`; see [10099-Tracker/README.md](10099-Tracker/README.md) for details.

## Project Structure

```
UTools-Beautifier/
├── Web重构_v26.18.1.js           # Console rebuild plugin (current)
├── UTools-Beautifier-V1.0.1.js   # Plugin organizer
├── 电话与短信_V1.4.1.js          # Dialer + SMS threads
├── 运营商信息_V1.5.0.js          # Carrier records and monthly comparisons
├── 10099-Tracker/               # Optional local traffic proxy (Python / Docker)
├── tests/                       # Node.js regression scripts
├── CHANGELOG.md
├── ROADMAP.md
└── LICENSE
```

## Testing

The `tests/` directory contains standalone Node.js scripts (no `npm install` needed). They load a plugin source into a `vm` sandbox with a minimal DOM stub and assert on behavior and generated markup. Run a single file from the repository root:

```bash
node tests/phone_sms.test.js
node tests/operator_workspace.test.js
node tests/operator_broadcast_auto.test.js
node tests/webos_home_layout.test.js
```

Other files in the directory follow the same pattern and print an `... : ok` line on success. For the optional proxy, run its unit tests from its own folder:

```bash
cd 10099-Tracker
python3 -m unittest -v
```

## Documentation

- [CHANGELOG.md](CHANGELOG.md) — per-plugin release history
- [ROADMAP.md](ROADMAP.md) — planned changes for each plugin
- [10099-Tracker/README.md](10099-Tracker/README.md) — local proxy setup and API

## License

MIT — see [LICENSE](LICENSE).
