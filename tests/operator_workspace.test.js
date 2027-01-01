const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', '运营商信息_V1.5.1.js'), 'utf8');
new vm.Script(source);

class Node {
  constructor() { this.dataset = {}; this.attrs = {}; this.className = ''; this.textContent = ''; this.children = []; this._html = ''; this.htmlWrites = 0; this.scrollTop = 0; }
  get innerHTML() { return this._html; }
  set innerHTML(value) { this._html = value; this.htmlWrites++; this.children.forEach(child => { child.parent = null; }); this.children = []; }
  get firstElementChild() { return this.children[0] || null; }
  get nextElementSibling() { return this.parent?.children[this.parent.children.indexOf(this) + 1] || null; }
  insertBefore(node, cursor) { if (node.parent) node.remove(); this.children.splice(cursor ? this.children.indexOf(cursor) : this.children.length, 0, node); node.parent = this; }
  remove() { if (this.parent) this.parent.children.splice(this.parent.children.indexOf(this), 1); this.parent = null; }
  getAttribute(key) { return this.attrs[key] || null; }
  setAttribute(key, value) { this.attrs[key] = value; }
}

function message(id, number, text, date = '26,10,28,12,00,00', tag = '0') {
  return { id, number, content: Buffer.from(text).toString('base64'), date, tag };
}
function reply(id, text, date = '2026-10-28 12:00') { return { id: String(id), number: '10099', content: text, date, direction: 'in' }; }

function harness() {
  const elements = new Map([['kano-operator-status', new Node()]]);
  const storage = new Map();
  const intervals = new Map();
  const env = { smsResult: { messages: [] }, smsImpl: null, fetchImpl: null, smsReads: 0, posts: [], requests: [], confirm: false, native: { network_provider: '中国广电', network_type: 'NR5G_SA' }, direct: { signalbar: 0, simcard_status: '1', simcard_roam: '0', ppp_status: 'ipv4_ipv6_connected' } };
  const sandbox = {
    window: { location: { href: 'http://192.168.100.1:2333/' }, confirm: () => env.confirm },
    document: { getElementById: id => elements.get(id) || null, querySelector: () => null, querySelectorAll: () => [], createElement: () => new Node() },
    localStorage: { getItem: key => storage.get(key) || null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) },
    getUFIData: async () => env.native,
    getSmsInfo: async (page, size) => {
      env.smsReads++;
      (env.sizes ||= []).push(size);
      return env.smsImpl ? env.smsImpl(page, size) : env.smsResult;
    },
    sendSms_UFI: async payload => { env.posts.push(payload); return { result: 'success' }; },
    fetch: async url => {
      env.requests.push(String(url));
      const payload = env.fetchImpl ? await env.fetchImpl(String(url)) : env.direct;
      return { ok: true, status: 200, text: async () => JSON.stringify(payload) };
    },
    createToast() {}, console: { log() {}, warn() {}, error() {} },
    navigator: {}, URL, URLSearchParams, AbortController, atob,
    setTimeout, clearTimeout,
    setInterval: (fn, ms) => { const id = intervals.size + 1; intervals.set(id, { fn, ms }); return id; },
    clearInterval: id => intervals.delete(id),
  };
  vm.createContext(sandbox);
  const end = source.indexOf('  try {\n    if (window.KanoOperatorInfo');
  assert.ok(end > 0);
  vm.runInContext(source.slice(0, end) + 'window.testApi = { state, readSnapshot, normalizeConnection, normalizeRoaming, normalizeNetworkType, normalizeSimState, parseCarrierSms, parseReplies, parseResultDate, getResultFreshness, normalizeReplies, normalizeSendResponse, readReplies, queryBroadcastApi, normalizeBroadcastApiResult, syncEffectiveParsed, changeProvider, normalizeBroadcastApiUrl, getFilteredReplies, renderReplies, sendQuery, close, refresh, classifyReplyCategory, inspectReply, dataInMB, trafficMarkup, renderParsed, withDeadline, showReplySource, leaveSource, destroy, startAutoReplyPolling, comparisonGroups, renderComparison, buildModal, setOperatorTab }; }());', sandbox);
  return { api: sandbox.window.testApi, env, elements, storage, intervals, sandbox };
}

async function monthlyRecords() {
  const { api, elements } = harness();
  const messages = [
    reply(10, '【套餐提醒】截至2026年12月31日23时59分，您的套餐流量现已使用32GB30MB，剩余8GB。套外资费5元/G。', '2027-01-01 00:01'),
    reply(11, '【加油包提醒】截至2026年12月31日23时59分，流量加油包于2026年12月31日已经用尽。', '2027-01-01 00:01'),
    reply(12, '【话费账单】您2026年11月共消费36.50元，其中套餐及固定费10元，实际应付0.00元。', '2026-12-15 01:00'),
    reply(13, '截至2026年12月05日10时00分，套餐流量已用2GB，剩余38GB', '2027-01-02 10:01'),
    reply(14, '【反诈提醒】请勿随意办理业务或变更套餐。', '2027-01-01 08:00'),
    reply(15, '【活动提醒】成功参与赠送50GB流量包，含国内流量50GB。', '2027-01-01 09:00'),
    reply(16, '加油包已使用2GB，剩余4GB', '2026-12-01 10:00'),
  ];
  const result = api.parseReplies(messages);
  assert.deepEqual(Array.from(result.months, m => m.key), ['2026-12', '2026-11']);
  assert.deepEqual(Array.from(result.resources, r => [r.dataScope, r.dataRemaining, r.source.id]), [
    ['套餐流量', '8GB', '10'], ['加油包', '0 MB', '11'],
  ]);
  const plan = result.resources[0];
  assert.equal(plan.dataTotal, '', 'used is not the total');
  assert.equal(plan.dataUsed, '32GB 30MB');
  assert.equal(api.dataInMB(plan.dataUsed), 32798);
  assert.match(api.trafficMarkup(plan), /<progress/);
  assert.doesNotMatch(api.trafficMarkup(result.resources[1]), /<progress/);
  assert.equal(result.bill.due, '0.00 元');
  assert.equal(result.bill.charge, '36.50 元');
  assert.equal(result.bill.month, '2026-11');
  const history = api.parseReplies([...messages,
    reply(17, '加油包已使用139MB，剩余1GB', '2026-11-08 11:12'),
    reply(18, '加油包已用尽', '2026-11-12 11:13'),
    reply(19, '【话费账单】您2026年10月共消费23元，实际应付6.5元。', '2026-11-04 14:00'),
    reply(20, '【话费账单】您2026年10月共消费24元，实际应付6元。', '2026-11-03 14:00'),
  ]);
  const groups = api.comparisonGroups(history.months);
  assert.equal(groups.has('套餐流量'), false, 'a single month cannot form a comparison');
  assert.deepEqual(Array.from(groups.get('账单'), row => [row.key, row.value, row.due]), [
    ['2026-11', '36.50 元', '0.00 元'], ['2026-10', '23 元', '6.5 元'],
  ]);
  assert.deepEqual(Array.from(groups.get('加油包'), row => [row.label, row.amount]), [
    ['2026-12-01', 2048], ['2026-11-08', 139],
  ], 'the comparison takes the last explicit usage, not zero or an accumulated sum');
  for (const id of ['ko-comparison', 'ko-compare-type', 'ko-trend-data']) elements.set(id, new Node());
  api.renderComparison(history.months, history.months[0]);
  assert.match(elements.get('ko-trend-data').innerHTML, /2026-12-01/);
  api.state.comparison = '账单';
  api.renderComparison(history.months, history.months[1]);
  assert.match(elements.get('ko-trend-data').innerHTML, /实际应付/);
  assert.match(elements.get('ko-trend-data').innerHTML, /data-operator-source="19"/);
  assert.equal(result.balance, undefined);
  assert.equal(api.classifyReplyCategory(messages[2]), 'bill');
  assert.equal(api.classifyReplyCategory(messages[4]), 'notice');
  assert.equal(api.classifyReplyCategory(messages[5]), 'notice');
  assert.equal(api.getResultFreshness(result, 'dataRemaining', new Date(2027, 0, 1, 0, 5)).stale, true);
  assert.equal(api.getResultFreshness(result, 'dataRemaining', new Date(2026, 11, 31, 23, 59)).stale, false);
  assert.equal(api.getResultFreshness(result, 'dataRemaining', new Date(2025, 0, 1)).stale, true);
  assert.equal(api.parseCarrierSms('流量剩余不足2GB，请注意').dataRemaining, '');
  assert.equal(api.parseCarrierSms('套餐流量已用3GB，余额不足10元').balance, '');
  assert.equal(api.parseCarrierSms('如加油包用尽，将按套外计费').dataRemaining, '');
  const mixed = reply(22, '通用流量已用1GB，剩余2GB；定向流量已用100MB，剩余900MB；实时余额为5.50元，语音剩余60分钟，短信剩余30条。');
  const details = api.inspectReply(mixed);
  assert.equal(details.parsed.resources.length, 2);
  assert.equal(details.parsed.resources[1].dataUsed, '100MB');
  assert.equal(details.parsed.resources[0].dataRemaining, '2GB');
  const scoped = api.parseCarrierSms('剩余通用流量5GB，剩余定向流量9GB，已用套餐流量3GB。');
  assert.deepEqual(Array.from(scoped.resources, row => [row.dataScope, row.dataRemaining || row.dataUsed]),
    [['通用流量', '5GB'], ['定向流量', '9GB'], ['套餐流量', '3GB']]);
  assert.equal(details.parsed.voiceRemaining, '60 分钟');
  assert.equal(details.parsed.smsRemaining, '30 条');
  api.state.replies = [...messages, mixed];
  api.state.smsParsed = api.state.parsed = result;
  api.state.visible = true;
  const left = new Node(), right = new Node();
  elements.set('kano-operator-parsed', left);
  elements.set('kano-operator-plan', right);
  api.renderParsed();
  assert.match(left.innerHTML, /套餐流量/);
  assert.match(left.innerHTML, /加油包/);
  assert.match(right.innerHTML, /应付 0.00 元/);
  assert.doesNotMatch(right.innerHTML, /语音余量|短信余量/);
  api.state.replyFilter = 'balance';
  api.state.replySearch = '5.50';
  assert.equal(api.getFilteredReplies()[0], mixed);
  api.showReplySource('11');
  assert.deepEqual(Array.from(api.getFilteredReplies(), r => r.id), ['11']);
  api.leaveSource(true);
  assert.equal(api.state.tab, 'overview');
  assert.equal(api.getFilteredReplies()[0], mixed);
}

async function backgroundSync() {
  const { api, env, sandbox, elements, intervals } = harness();
  let release;
  sandbox.window.UFI_DATA = { network_provider: '中国广电', token: 'not-part-of-snapshot', network_type: '5G' };
  sandbox.getUFIData = () => { throw new Error('redundant native call'); };
  const item = message(1, '10099', '流量剩余4GB');
  const ignored = { number: '10001', get content() { throw new Error('unrelated SMS must not be decoded'); } };
  env.smsResult = { messages: [ignored, item] };
  env.fetchImpl = () => new Promise(resolve => { release = resolve; });
  const pending = api.refresh(false);
  assert.equal(api.state.provider, 'broadcast');
  assert.equal(api.state.snapshot.token, undefined);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(api.state.smsParsed.dataRemaining, '4GB', 'SMS should not wait for a slow device snapshot');
  release({ signalbar: 0, network_provider: '中国广电' });
  await pending;
  const previous = api.state.replies;
  const original = api.state.smsParsed;
  const box = new Node();
  elements.set('kano-operator-replies', box);
  await api.readReplies(false, true);
  assert.deepEqual(env.sizes, [500, 24]);
  assert.equal(api.state.replies, previous);
  assert.equal(api.state.smsParsed, original);
  assert.equal(box.children.length, 0, 'closed panel must not render the inbox');
  env.smsResult.messages.unshift(message(2, '10099', '流量剩余3GB'));
  await api.readReplies(false, true);
  assert.deepEqual(env.sizes, [500, 24, 24, 500]);
  assert.equal(api.state.replies[1], previous[0]);
  assert.equal(api.state.parsed.dataRemaining, '3GB');
  api.state.fullReadMs -= 310000;
  await api.readReplies(false, true);
  assert.equal(env.sizes.at(-1), 500);
  await assert.rejects(api.withDeadline(new Promise(() => {}), 5, 'timeout'), /timeout/);
  sandbox.getSmsInfo = () => Promise.reject(new Error('短信同步超时'));
  await api.readReplies(false);
  assert.equal(api.state.parsed.dataRemaining, '3GB');
  assert.equal(api.state.statusType, 'error');
  api.startAutoReplyPolling();
  assert.equal(intervals.size, 1);
  api.destroy();
  api.startAutoReplyPolling();
  assert.equal(intervals.size, 0);
}

function checkModal() {
  const { api, sandbox, elements, env } = harness();
  const modal = new Node();
  const fields = new Map();
  sandbox.document.createElement = () => modal;
  sandbox.document.body = { appendChild(element) { assert.equal(element, modal); } };
  modal.addEventListener = () => {};
  modal.querySelector = selector => {
    const attribute = selector.startsWith('#') ? 'id' : 'class';
    const target = selector.slice(1);
    assert.ok(modal.innerHTML.includes(attribute + '="' + target + '"'), 'missing modal control ' + selector);
    if (!fields.has(selector)) {
      const field = new Node();
      field.focus = () => { sandbox.document.activeElement = field; };
      fields.set(selector, field);
      if (attribute === 'id') elements.set(target, field);
    }
    return fields.get(selector);
  };
  api.buildModal();
  for (const tab of ['overview', 'months', 'replies', 'settings']) {
    assert.ok(modal.innerHTML.includes('data-operator-tab="' + tab + '"'));
    assert.ok(modal.innerHTML.includes('data-operator-page="' + tab + '"'));
  }
  assert.ok(modal.innerHTML.includes('id="kano-operator-status"'));
  assert.equal(typeof fields.get('#ko-compare-type').onchange, 'function');
  assert.equal(typeof fields.get('#kano-operator-api-form').onsubmit, 'function');
  const field = id => modal.querySelector('#kano-operator-' + id);
  const input = field('api-url'), save = field('api-save'), revert = field('api-revert');
  const actions = field('api-actions'), status = field('api-status'), readState = field('read-state');
  const show = field('show-identifiers'), identifiers = field('identifiers');
  const broadcast = modal.querySelector('#ko-broadcast');
  Object.assign(api.state, { visible: true, provider: 'broadcast', tab: 'settings', lastReadAt: '2027-01-02 08:15', snapshot: { imsi: '460123456789000' } });
  input.oninput();
  assert.equal(save.disabled, true);
  assert.equal(actions.hidden, true);
  assert.equal(broadcast.hidden, false);
  assert.equal(readState.textContent, '2027-01-02 08:15');
  input.value = 'http://example.test/traffic';
  input.oninput();
  assert.equal(save.disabled, false);
  assert.equal(revert.hidden, false);
  assert.match(status.textContent, /未保存/);
  revert.onclick();
  assert.equal(input.value, '');
  assert.equal(sandbox.document.activeElement, input);
  input.value = 'ftp://example.test/traffic';
  input.oninput();
  field('api-form').onsubmit({ preventDefault() {} });
  assert.equal(status.dataset.tone, 'error');
  assert.equal(env.requests.length, 0);
  api.state.provider = 'mobile';
  input.oninput();
  assert.equal(broadcast.hidden, true);
  assert.equal(save.disabled, true);
  show.checked = true;
  show.onchange({ target: show });
  assert.match(identifiers.innerHTML, /460123456789000/);
  api.setOperatorTab('replies');
  assert.equal(show.checked, false);
  assert.doesNotMatch(identifiers.innerHTML, /460123456789000/);
}

async function main() {
  checkModal();
  await monthlyRecords();
  await backgroundSync();
  const { api, env, elements, storage, intervals } = harness();
  assert.equal(api.parseCarrierSms('您的余额已不足15元，请及时充值。').balance, '');
  assert.equal(api.parseCarrierSms('【话费账单】尊敬的19212345678客户，2026年9月共消费28元').balance, '');
  assert.equal(api.parseCarrierSms('充值后您的实时余额为251.90元。').balance, '251.90 元');
  assert.equal(api.parseCarrierSms('当前话费余额为-10.00元').balance, '-10.00 元');
  const combined = api.parseReplies([
    reply(1, '成功办理校园年套餐（编号：25ZJ），生效时间：2026年10月01日', '2026-09-13 12:00'),
    reply(2, '充值后实时余额为251.90元', '2026-09-13 13:00'),
    reply(3, '流量加油包已使用10GB639.28MB，剩余4GB384.72MB', '2026-09-28 13:19'),
    reply(4, '您的验证码为123456，请勿泄露，测试余额为999元', '2026-10-28 12:00'),
  ]);
  assert.equal(combined.balance, '251.90 元');
  assert.equal(combined.dataRemaining, '4GB 384.72MB');
  assert.equal(combined.dataScope, '加油包');
  assert.equal(combined.planName, '校园年套餐');
  assert.equal(combined.planEffectiveDate, '2026年10月01日');
  assert.equal(combined.fieldSources.balance.id, '2');
  assert.equal(combined.fieldSources.dataRemaining.id, '3');
  assert.equal(api.getResultFreshness(combined, 'balance', Date.parse('2026-10-29T00:00:00+08:00')).stale, true);
  const exhausted = api.parseReplies([reply(10, '加油包已用尽'), reply(9, '流量已使用5GB，剩余2GB', '2026-10-27 12:00')]);
  assert.equal(exhausted.dataRemaining, '0 MB');
  assert.equal(exhausted.dataUsed, undefined, 'do not mix usage from a different resource');
  assert.equal(api.parseResultDate('2026-02-31'), null);
  assert.equal(api.parseResultDate('2026-10-29T00:00:00Z').getTime(), Date.parse('2026-10-29T00:00:00Z'));
  assert.equal(api.normalizeConnection('ipv4_ipv6_connected'), 'IPv4 / IPv6 已连接');
  assert.equal(api.normalizeConnection('disconnected'), '未连接');
  assert.equal(api.normalizeRoaming('0'), '本地网络');
  assert.equal(api.normalizeNetworkType('NR5G_SA'), '5G');
  assert.equal(api.normalizeSendResponse({ result: 'failed', message: 'not success' }), false);
  assert.equal(api.normalizeSendResponse({ result: 0 }), true);
  assert.throws(() => api.normalizeBroadcastApiUrl('ftp://example.com/test'));
  assert.throws(() => api.normalizeBroadcastApiUrl('http://user:secret@localhost:8000/traffic'));
  const snapshot = await api.readSnapshot();
  assert.equal(snapshot.signalbar, 0, 'valid zero signal must survive merging');
  assert.equal(snapshot.simcard_status, '1');
  assert.equal(env.requests.length, 1, 'direct status fields must be fetched even when native data is partial');
  const normalized = api.normalizeReplies({ messages: [message(1, '10099', '剩余1GB'), message(2, '+8610099', '余额2元'), message(3, '1234510099', '余额999元')] }, '10099');
  assert.equal(normalized.length, 2, 'unrelated senders with the same suffix must be excluded');

  api.state.provider = 'broadcast';
  env.smsResult = { messages: [message(1, '10099', '余额12元')] };
  await api.readReplies(false);
  assert.equal(api.state.smsParsed.balance, '12 元');
  env.smsResult = {};
  await api.readReplies(false);
  assert.equal(api.state.smsParsed.balance, '12 元', 'invalid responses must retain previous data');
  assert.ok(api.state.repliesError);
  let oldRead;
  env.smsImpl = () => new Promise(resolve => { oldRead = resolve; });
  const pending = api.readReplies(false);
  const reads = env.smsReads;
  await api.readReplies(false);
  assert.equal(env.smsReads, reads, 'duplicate reads must not start another request');
  env.smsImpl = null;
  env.smsResult = { messages: [message(2, '10086', '当前余额5元')] };
  api.changeProvider('mobile');
  await new Promise(resolve => setImmediate(resolve));
  oldRead({ messages: [message(3, '10099', '当前余额99元')] });
  await pending;
  assert.equal(api.state.provider, 'mobile');
  assert.equal(api.state.parsed.balance, '5 元', 'a late old-provider response must not overwrite current data');

  api.state.provider = 'broadcast';
  storage.set('kano_operator_info_broadcast_api_v2', 'http://10.0.0.2:8000/traffic');
  let oldProxy;
  env.fetchImpl = () => new Promise(resolve => { oldProxy = resolve; });
  const proxyPending = api.queryBroadcastApi(false);
  api.changeProvider('mobile');
  oldProxy({ ok: true, total_gb: 20, used_gb: 8, balance_gb: 12 });
  await proxyPending;
  assert.equal(api.state.proxyParsed.dataRemaining, undefined, 'late proxy results must not leak between carriers');
  assert.equal(api.state.proxyBusy, false);
  await new Promise(resolve => setImmediate(resolve));

  api.state.provider = 'broadcast';
  storage.set('kano_operator_info_broadcast_api_v2', 'http://10.0.0.2:8000/traffic?details=1&refresh=0#results');
  env.fetchImpl = async () => ({ total_gb: 20, used_gb: 8, balance_gb: 12 });
  await api.queryBroadcastApi(true);
  assert.equal(env.requests.at(-1), '/api/proxy/--http://10.0.0.2:8000/traffic?details=1&refresh=1', 'manual refresh must preserve query parameters, replace refresh and omit the fragment');

  api.state.provider = 'broadcast';
  api.state.smsParsed = combined;
  api.state.proxyParsed = api.normalizeBroadcastApiResult({ total_gb: 20, used_gb: 8, balance_gb: 12, updated_at: '2026-10-29 12:00' });
  api.syncEffectiveParsed();
  assert.equal(api.state.parsed.balance, '251.90 元', 'API traffic must retain independently sourced SMS balance');
  assert.equal(api.state.parsed.fieldSources.balance.kind, 'sms');
  assert.equal(api.state.parsed.fieldSources.dataRemaining.kind, 'proxy');
  env.fetchImpl = async () => { throw new Error('offline'); };
  await api.queryBroadcastApi(false);
  assert.equal(api.state.parsed.dataRemaining, '12 GB');
  assert.equal(api.state.parsed.proxyStale, true, 'retained API results must be marked stale after failure');

  api.changeProvider('mobile');
  await new Promise(resolve => setImmediate(resolve));
  env.smsResult = { messages: [message(5, '10086', '当前余额5元')] };
  await api.sendQuery('balance');
  assert.equal(env.posts.length, 0, 'no SMS may be sent without confirmation');
  env.confirm = true;
  await api.sendQuery('balance');
  assert.equal(env.posts.length, 1);
  const poll = [...intervals.values()].find(timer => timer.ms === 7000);
  assert.ok(poll);
  env.smsResult.messages.unshift(message(7, '10086', '验证码 A7zx35，请勿泄露'), message(8, '10086', '流量剩余1GB'));
  await poll.fn();
  assert.ok(api.state.pollTimer, 'verification and traffic messages cannot complete a balance query');
  env.smsResult.messages.unshift(message(6, '10086', '您发送的指令有误或不存在'));
  await poll.fn();
  assert.equal(api.state.pollTimer, null);
  assert.match(elements.get('kano-operator-status').textContent, /未接受/);

  const replies = new Node();
  elements.set('kano-operator-replies', replies);
  api.state.replies = [reply(1, '剩余1GB'), reply(2, '您的验证码为123456，请勿泄露')];
  api.state.replyFilter = 'all';
  api.renderReplies();
  const first = replies.children[0], writes = first.htmlWrites;
  replies.scrollTop = 123;
  api.renderReplies();
  assert.equal(replies.children[0], first);
  assert.equal(first.htmlWrites, writes, 'unchanged replies must not be rebuilt');
  assert.equal(replies.scrollTop, 123);
  assert.ok(!replies.children[1].innerHTML.includes('123456'), 'verification codes must remain masked');
  api.state.showIdentifiers = true;
  api.close();
  assert.equal(api.state.showIdentifiers, false);
  console.log('operator workspace tests: ok');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
