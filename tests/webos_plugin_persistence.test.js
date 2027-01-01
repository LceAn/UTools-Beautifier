const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const sourcePath = path.join(__dirname, '..', 'Web重构_v26.19.1.js');
const source = fs.readFileSync(sourcePath, 'utf8');
const start = source.indexOf('  function knPluginGetBaseURL');
const end = source.indexOf('  function knPluginMakeId');

assert.ok(start >= 0 && end > start, 'plugin persistence block should exist');

let fetchImpl = null;
const sandbox = {
  Date,
  JSON,
  Object,
  Promise,
  String,
  AbortController,
  clearTimeout,
  setTimeout,
  localStorage: { getItem() { return ''; } },
  fetch(...args) { return fetchImpl(...args); },
};

function response(body, options = {}) {
  return {
    ok: options.ok !== false,
    status: options.status || 200,
    async text() { return body; },
  };
}

vm.createContext(sandbox);
vm.runInContext(source.slice(start, end), sandbox, { filename: 'webos-plugin-persistence.js' });

async function main() {
  assert.equal(sandbox.knPluginNormalizePersistedText('a\r\nb\n'), 'a\nb');
  assert.equal(sandbox.knPluginSaveResultSucceeded(true), true);
  assert.equal(sandbox.knPluginSaveResultSucceeded('ok'), true);
  assert.equal(sandbox.knPluginSaveResultSucceeded({ result: 'success' }), true);
  assert.equal(sandbox.knPluginSaveResultSucceeded({ success: true }), true);
  assert.equal(sandbox.knPluginSaveResultSucceeded({ code: 0 }), true);
  assert.equal(sandbox.knPluginSaveResultSucceeded({ result: 'unknown' }), false);

  let request = null;
  fetchImpl = async (url, options) => {
    request = { url, options };
    return response('{"result":"success"}');
  };
  const saved = await sandbox.knPluginSetCustomHead('plugin-source');
  assert.equal(saved.result, 'success');
  assert.equal(request.options.credentials, 'same-origin');
  assert.match(request.options.headers['Content-Type'], /^application\/json/);
  assert.equal(JSON.parse(request.options.body).text, 'plugin-source');

  fetchImpl = async () => response('');
  const emptySuccess = await sandbox.knPluginSetCustomHead('plugin-source');
  assert.equal(emptySuccess.result, 'unknown');
  assert.equal(emptySuccess.empty, true);

  fetchImpl = async () => response(JSON.stringify({ text: 'plugin-source\r\n' }));
  assert.equal(await sandbox.knPluginGetCustomHead(), 'plugin-source\r\n');
  assert.equal((await sandbox.knPluginVerifySavedHead('plugin-source\n')).ok, true);

  fetchImpl = async () => response('', { ok: false, status: 401 });
  await assert.rejects(sandbox.knPluginGetCustomHead(), /HTTP 401/);

  fetchImpl = async () => response('');
  await assert.rejects(sandbox.knPluginGetCustomHead(), /空内容/);

  const status = {}, layout = { setAttribute() {} }, editor = { value: '' };
  const validHead = '<!-- [KANO_PLUGIN_START] Demo -->\n<script>demo</script>\n<!-- [KANO_PLUGIN_END] Demo -->';
  const buttons = ['refresh', 'import', 'export'].map(action => ({ getAttribute: () => action }));
  const list = {};
  const actions = ['copyCode', 'applyEditor', 'deleteSelected'].map(action => ({ getAttribute: () => action }));
  const panel = {
    querySelector: selector => selector === '.kn-plugin-layout' ? layout : list,
    querySelectorAll: selector => selector === '.kn-plugin-actions button' ? buttons :
      selector === '.kn-plugin-editor-card button' ? actions : [editor],
  };
  Object.assign(sandbox, {
    document: {
      querySelector: () => null,
      getElementById: id => ({
        'kn-plugin-status': status,
        'kn-settings-panel-plugins': panel,
        'kn-plugin-editor-code': editor,
      })[id],
    },
    knPluginManager: { loaded: false, busy: false, plugins: [] },
    knPluginRenderAll() { editor.value = sandbox.knPluginGetActive()?.content || ''; },
    knPluginToast() {},
    getStoredLoginState: () => true,
  });
  function loadBlock(first, last) {
    const i = source.indexOf(first), j = source.indexOf(last, i);
    assert.ok(i >= 0 && j > i);
    vm.runInContext(source.slice(i, j), sandbox);
  }
  loadBlock('  function knPluginMakeId(', '  function knPluginFilteredList(');
  loadBlock('  function knPluginHasUnsavedChanges()', '  function knPluginValidateName(');
  loadBlock('  async function knPluginCommit(', '  async function knPluginSaveCurrent(');
  sandbox.knPluginSetBusy(false);
  assert.deepEqual(buttons.map(b => b.disabled), [false, true, true]);
  assert.equal(layout.inert, true);
  assert.equal(editor.readOnly, true);
  assert.equal(await sandbox.knPluginCommit(), false);
  assert.doesNotMatch(source, /setTimeout\(.*knPluginRefresh/);
  let requests = 0;
  fetchImpl = async () => { requests++; return response(JSON.stringify({ text: validHead })); };
  const firstRead = sandbox.knPluginRefresh();
  assert.equal(layout.inert, true);
  assert.ok(buttons.every(b => b.disabled));
  await Promise.all([firstRead, sandbox.knPluginRefresh()]);
  assert.equal(requests, 1);
  assert.equal(layout.inert, false);
  assert.ok(buttons.every(b => !b.disabled));
  const write = sandbox.knPluginCommit();
  assert.equal(await sandbox.knPluginCommit(), false);
  assert.equal(await write, true);
  assert.equal(requests, 3, 'a single POST followed by one readback');
  assert.equal(layout.inert, false);
  const warning = '保存失败：保存接口未确认成功，且回读校验未通过';
  sandbox.knPluginSetStatus(warning, 'error');
  assert.equal(status.textContent, warning);

  for (const nativeRead of [() => '', async () => ({ text: '' }), async () => { throw Error('timeout'); }]) {
    sandbox.getCustomHead = nativeRead;
    const count = requests;
    await sandbox.knPluginRefresh();
    assert.equal(requests, count + 1);
    assert.equal(sandbox.knPluginManager.loaded, true);
    assert.equal(sandbox.knPluginManager.plugins.length, 1);
  }
  sandbox.getCustomHead = () => ({ text: validHead });
  const before = requests;
  await sandbox.knPluginRefresh();
  assert.equal(requests, before, 'a complete native response needs no second request');
  editor.value = 'unsaved source';
  sandbox.confirm = () => false;
  await sandbox.knPluginRefresh();
  assert.equal(editor.value, 'unsaved source');
  sandbox.confirm = () => true;
  sandbox.getCustomHead = () => '';
  for (const text of ['', 'not a plugin', validHead + '\n<!-- [KANO_PLUGIN_START] Truncated -->']) {
    fetchImpl = async () => response(JSON.stringify({ text }));
    await sandbox.knPluginRefresh();
    assert.match(status.textContent, /读取失败/);
    assert.equal(sandbox.knPluginManager.loaded, false);
    assert.equal(sandbox.knPluginManager.rawText, validHead);
    assert.equal(editor.value, 'unsaved source');
    assert.equal(await sandbox.knPluginCommit(), false);
    assert.deepEqual(buttons.map(b => b.disabled), [false, true, true]);
    assert.equal(list.inert, true);
    assert.equal(editor.readOnly, true);
    assert.equal(layout.inert, false);
    assert.deepEqual(actions.map(a => a.disabled), [false, true, true]);
  }
  fetchImpl = async () => response('{"text":""}');
  assert.equal((await sandbox.knPluginVerifySavedHead('')).ok, true);
  await assert.rejects(sandbox.knPluginGetCustomHead(), /空内容/);
  fetchImpl = async () => response(JSON.stringify({ text: validHead }));
  await sandbox.knPluginRefresh();
  assert.equal(layout.inert, false);
  assert.equal(editor.readOnly, false);
  assert.equal(list.inert, false);
  assert.ok(actions.every(a => !a.disabled));
  assert.equal(editor.value, '<script>demo</script>');

  console.log('webos plugin persistence tests: ok');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
