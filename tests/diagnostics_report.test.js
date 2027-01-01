const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'Web重构_v26.19.0.js'), 'utf8');
const block = source.slice(source.indexOf('  function knDiagnosticsMaskAddress'),
  source.indexOf('  function knDiagnosticsRefresh'));
function fixture() {
  return {
    updated: '12:34:56',
    sections: [
      { title: '信号', items: [['RSRP', '-80 dBm'], ['状态', '正常 | <img src=x> 192.0.2.77']] },
      { title: '网络地址', items: [['出口 IPv6', '2001:db8:42::beef'], ['本地网关', '192.0.2.1']] },
      { title: '其他', items: [['备注', '13800138000 / 123456789012345 / 11:22:33:44:55:66']] },
    ],
    cores: [{ name: 'Core 0', detail: '42% · 45°C' }],
  };
}

function setup() {
  const raw = fixture();
  const modal = {};
  const api = { clean: s => String(s).trim().replace(/\s+/g, ' '),
    knDiagnosticsSnapshot: () => raw, NETWORK_DIAGNOSTICS_MODAL_ID: 'test',
    document: { getElementById: () => modal }, Blob };
  vm.runInNewContext(block, api);
  return { api, raw, modal };
}

test('copy and export share privacy filtering without mutating displayed readings', () => {
  const { api, raw } = setup();
  const text = api.knDiagnosticsReport();
  const markdown = api.knDiagnosticsMarkdown();
  for (const result of [text, markdown]) {
    assert.doesNotMatch(result, /192\.0\.2\.77|::beef|192\.0\.2\.1\b|13800138000|123456789012345|11:22:33:44:55:66/);
    assert.match(result, /12:34:56/);
    assert.match(result, /Core 0/);
  }
  assert.match(markdown, /# F50 WebOS/);
  assert.match(markdown, /正常 \\\| &lt;img/);
  assert.doesNotMatch(markdown, /<img/);
  assert.deepEqual(raw, fixture());
});

test('comparison tracks metrics by section and name and includes removed values', () => {
  const { api, raw, modal } = setup();
  modal.__knBaseline = api.knDiagnosticsForSharing(raw);
  raw.sections.reverse();
  raw.sections[2].items[0][1] = '-65 dBm';
  raw.sections[2].items.pop();
  raw.sections[2].items.push(['RSRQ', '-10 dB']);
  const diff = api.knDiagnosticsChanges(modal.__knBaseline, api.knDiagnosticsForSharing(raw));
  assert.equal(diff.length, 3);
  const report = api.knDiagnosticsMarkdown();
  assert.match(report, /-80 dBm/);
  assert.match(report, /-65 dBm/);
  assert.match(report, /RSRQ/);
  assert.doesNotMatch(report, /192\.0\.2\.77/);
  modal.__knBaseline = null;
  assert.doesNotMatch(api.knDiagnosticsMarkdown(), /-80 dBm/);
});

test('download revokes only the URL that was created for the report', async () => {
  const { api } = setup();
  let blob, clicked = false, revoked, filename;
  api.URL = {
    createObjectURL(value) { blob = value; return 'blob:local'; },
    revokeObjectURL(value) { revoked = value; },
  };
  api.window = { setTimeout: fn => fn() };
  api.document.createElement = () => ({ click() { clicked = true; filename = this.download; }, remove() {} });
  api.document.body = { appendChild() {} };
  api.homeToast = () => {};
  api.knDiagnosticsDownload();
  assert.ok(clicked);
  assert.equal(revoked, 'blob:local');
  assert.match(filename, /^F50-[0-9T-]+\.md$/);
  assert.match(await blob.text(), /# F50 WebOS/);
  assert.ok(source.includes('data-diag-baseline') && source.includes('data-diag-download'));
});

test('shortened local IPv6 and phone-like long identifiers leave no partial suffix', () => {
  const { api } = setup();
  const safe = api.knDiagnosticsMaskAddress('fe80::abcd%eth0 +86 138 0013 8000 138001380009999');
  assert.doesNotMatch(safe, /fe80|abcd|eth0|138|9999/);
  assert.equal(api.knDiagnosticsMaskAddress('0'), '0');
});
