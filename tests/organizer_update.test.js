const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const source = fs.readFileSync(path.join(__dirname, '..', 'UTools-Beautifier-V1.0.2.js'), 'utf8');
new vm.Script(source.replace(/^<script>/, '').replace(/<\/script>\s*$/, ''));
const version = source.match(/const CURRENT_VERSION = '[^']+';/)[0];
const updater = source.slice(source.indexOf('    const organizerAsset'), source.indexOf('    // 拖拽系统'));

async function check(names) {
  const button = { textContent: '检查更新' };
  const info = { appendChild(link) { this.link = link; } };
  const sandbox = {
    window: {}, AbortController, setTimeout, clearTimeout,
    document: {
      getElementById: id => id === 'kn-update-info' ? info : button,
      createElement: () => ({ style: {} }),
    },
    fetch: async () => ({
      ok: names !== null,
      json: async () => ({ tag_name: 'v9.0.0', assets: names.map(name => ({ name })) }),
    }),
  };
  vm.runInNewContext(version + updater, sandbox);
  await sandbox.window.knCheckUpdate();
  assert.equal(button.disabled, false);
  assert.equal(button.textContent, '检查更新');
  return info;
}

test('organizer only announces a newer organizer asset, not the bundle tag', async () => {
  for (const name of ['F50-Organizer-v1.0.2.txt', 'F50-Organizer-v1.0.1.txt']) {
    const result = await check([name, 'F50-WebOS-v26.19.0.txt']);
    assert.match(result.textContent, /已是最新/);
    assert.equal(result.link, undefined);
  }
  const result = await check(['F50-Organizer-v1.0.9.txt', 'F50-Organizer-v1.0.10.txt']);
  assert.equal(result.link.href, 'https://github.com/LceAn/UTools-Beautifier/releases/latest/download/F50-Organizer-v1.0.10.txt');
  assert.match((await check(['F50-Organizer-v9.0.0.txt.zip'])).textContent, /未包含/);
  assert.match((await check(null)).textContent, /重试/);
});
