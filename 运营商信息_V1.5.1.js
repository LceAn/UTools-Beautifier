//<script>
(function () {
  'use strict';

  var TITLE = '运营商信息';
  var VERSION = '1.5.1-query-settings';
  var STYLE_ID = 'kano-operator-info-style';
  var MODAL_ID = 'kano-operator-info-modal';
  var BUTTON_ID = 'kano-operator-info-button';
  var PROVIDER_KEY = 'kano_operator_info_provider_v1';
  var BROADCAST_API_KEY = 'kano_operator_info_broadcast_api_v2';
  var POLL_INTERVAL = 7000;
  var POLL_TIMEOUT = 90000;
  var API_TIMEOUT = 8000;
  var BROADCAST_POLL_INTERVAL = 5 * 60 * 1000;
  var BROADCAST_DEFAULT_API_URLS = [];
  var TABS = { overview: '用量概览', months: '月度记录', replies: '官方回执', settings: '查询设置' };

  var state = {
    snapshot: {},
    provider: 'unknown',
    replies: [],
    parsed: {},
    smsParsed: {},
    proxyParsed: {},
    repliesLoaded: false,
    repliesBusy: false,
    proxyBusy: false,
    proxyError: '',
    proxySourceUrl: '',
    proxyStale: false,
    proxyAuthorizationRequired: false,
    proxyTimer: null,
    busy: false,
    pollTimer: null,
    autoReplyTimer: null,
    pollDeadline: 0,
    pendingQuery: null,
    escHandler: null,
    tab: 'overview',
    month: '',
    comparison: '',
    sourceId: '',
    sourceOrigin: null,
    deviceTimer: null,
    visible: false,
    destroyed: false,
    lastReadMs: 0,
    fullReadMs: 0,
    lastSnapshotMs: 0,
    refreshRequest: 0,
    replyFilter: 'results',
    replySearch: '',
    replyLimit: 30,
    showIdentifiers: false,
    refreshBusy: false,
    snapshotError: '',
    repliesError: '',
    repliesRequest: 0,
    proxyRequest: 0,
    generation: 0,
    lastReadAt: '',
    status: '',
    statusType: '',
    opener: null
  };

  var PROVIDERS = {
    mobile: {
      name: '中国移动',
      shortName: '移动',
      service: '10086',
      className: 'mobile',
      officialUrl: 'https://www.10086.cn/',
      commands: [
        { id: 'traffic', label: '查询流量', code: 'CXLL' },
        { id: 'balance', label: '查询余额', code: 'YE' }
      ]
    },
    unicom: {
      name: '中国联通',
      shortName: '联通',
      service: '10010',
      className: 'unicom',
      officialUrl: 'https://www.10010.com/',
      commands: [
        { id: 'traffic', label: '查询流量', code: 'CXLL' },
        { id: 'balance', label: '查询余额', code: 'CXYE' }
      ]
    },
    telecom: {
      name: '中国电信',
      shortName: '电信',
      service: '10001',
      className: 'telecom',
      officialUrl: 'https://www.189.cn/',
      commands: [
        { id: 'traffic', label: '查询流量', code: '108' },
        { id: 'balance', label: '查询余额', code: '102' }
      ]
    },
    broadcast: {
      name: '中国广电',
      shortName: '广电',
      service: '10099',
      className: 'broadcast',
      officialUrl: 'https://www.10099.com.cn/',
      commands: []
    },
    unknown: {
      name: '未识别运营商',
      shortName: '未识别',
      service: '',
      className: 'unknown',
      officialUrl: '',
      commands: []
    }
  };

  function clean(value) {
    return String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
  }

  function escapeHTML(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function toast(message, type) {
    if (typeof createToast === 'function') createToast(message, type || 'pink');
    else console.log('[OperatorInfo]', message);
  }

  function getBaseURL() {
    try {
      if (typeof KANO_baseURL !== 'undefined' && KANO_baseURL) return KANO_baseURL;
    } catch (e) {}
    return '/api';
  }

  function getCommonHeaders() {
    try {
      if (typeof common_headers !== 'undefined' && common_headers) return Object.assign({}, common_headers);
    } catch (e) {}
    return {};
  }

  function showNativeLogin() {
    try {
      if (typeof showModal === 'function') {
        showModal('#tokenModal');
        return;
      }
    } catch (e) {}
    var modal = document.getElementById('tokenModal');
    if (modal) modal.style.display = 'flex';
  }

  async function fetchJSON(url, options) {
    var controller = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, API_TIMEOUT) : null;
    try {
      var response = await fetch(url, Object.assign({}, options || {}, controller ? { signal: controller.signal } : {}));
      if (response.status === 401) {
        var authError = new Error('请先登录 UFI-TOOLS');
        authError.code = 'AUTH_REQUIRED';
        throw authError;
      }
      if (!response.ok) throw new Error('请求失败：HTTP ' + response.status);
      var text = await response.text();
      if (!clean(text)) return {};
      try { return JSON.parse(text); }
      catch (e) { throw new Error('接口返回不是有效 JSON'); }
    } catch (error) {
      if (error.name === 'AbortError') throw new Error('设备接口响应超时');
      throw error;
    } finally { if (timer) clearTimeout(timer); }
  }

  function finiteNumber(value) {
    if ((typeof value !== 'number' && typeof value !== 'string') || clean(value) === '') return null;
    var number = Number(value);
    return Number.isFinite(number) ? number : null;
  }

  function formatGigabytes(value) {
    var number = finiteNumber(value);
    if (number == null) return '';
    return number.toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1') + ' GB';
  }

  function proxyErrorMessage(status, payload) {
    var errorCode = clean(payload && payload.error).toLowerCase();
    var message = clean(payload && (payload.message || payload.msg));
    if (status === 401 || status === 403 || errorCode === 'login_expired') {
      return '广电登录态已过期，请在本地服务完成一次授权更新';
    }
    if (errorCode === 'config_error') return '广电首次授权未完成，请在本地服务配置一次小程序登录态';
    if (errorCode === 'upstream_error') return '本地代理无法连接广电官方接口' + (message ? '：' + message : '');
    if (message) return message;
    return status ? '本地查询 API 请求失败：HTTP ' + status : '本地查询 API 返回失败状态';
  }

  function normalizeBroadcastApiResult(payload) {
    var source = payload && payload.data && typeof payload.data === 'object' ? payload.data : payload;
    source = source || {};
    if (payload && payload.ok === false) throw new Error(proxyErrorMessage(0, payload));
    if (source.ok === false) throw new Error(proxyErrorMessage(0, source));

    var total = finiteNumber(source.total_gb);
    var used = finiteNumber(source.used_gb);
    var remaining = finiteNumber(source.balance_gb);
    if (remaining == null) remaining = finiteNumber(source.remaining_gb);
    if (total == null && used == null && remaining == null) {
      throw new Error('本地查询 API 未返回 total_gb、used_gb 或 balance_gb');
    }

    var details = Array.isArray(source.details) ? source.details.filter(function (entry) { return entry && typeof entry === 'object'; }) : [];
    var detailNames = details.map(function (item) { return clean(item && item.name); }).filter(Boolean);
    var detailEnds = details.map(function (item) { return clean(item && item.end); }).filter(Boolean);
    var uniqueEnds = detailEnds.filter(function (value, index, list) { return list.indexOf(value) === index; });

    return {
      balance: '',
      dataRemaining: formatGigabytes(remaining),
      dataTotal: formatGigabytes(total),
      dataUsed: formatGigabytes(used),
      voiceRemaining: '',
      smsRemaining: '',
      planName: detailNames.length === 1 ? detailNames[0] : (detailNames.length > 1 ? detailNames.length + ' 项流量资源' : ''),
      expiry: uniqueEnds.length === 1 ? uniqueEnds[0] : '',
      queryTime: clean(source.updated_at || source.update_time || source.query_time),
      status: '广电官方接口（经本地代理）',
      raw: '',
      replyKind: 'proxy',
      sourceNumber: '10099 API',
      details: details,
      proxyCached: !!source.cached,
      proxyStale: !!source.stale,
      authorizationRequired: !!source.authorization_required,
      automatic: source.automatic !== false,
      lastSuccessAt: clean(source.last_success_at),
      fieldSources: ['dataRemaining', 'dataTotal', 'dataUsed', 'planName', 'expiry'].reduce(function (result, key) {
        result[key] = { kind: 'proxy', date: clean(source.updated_at || source.update_time || source.query_time || source.last_success_at), scope: '接口流量资源', stale: !!source.stale };
        return result;
      }, {})
    };
  }

  function getBroadcastRequestUrls(url) {
    var target = clean(url);
    var proxyUrl = getBaseURL().replace(/\/$/, '') + '/proxy/--' + target;
    var isLoopback = /^https?:\/\/(?:127\.0\.0\.1|localhost)(?::|\/)/i.test(target);
    return isLoopback ? [target, proxyUrl] : [proxyUrl, target];
  }

  async function fetchBroadcastApiRequest(url) {
    var controller = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, API_TIMEOUT) : null;
    try {
      var sameOrigin = new URL(url, window.location.href).origin === new URL(window.location.href).origin;
      var response = await fetch(url, {
        method: 'GET',
        headers: Object.assign({}, sameOrigin ? getCommonHeaders() : {}, { Accept: 'application/json' }),
        cache: 'no-store',
        signal: controller ? controller.signal : undefined
      });
      var text = await response.text();
      var payload = {};
      if (clean(text)) {
        try { payload = JSON.parse(text); }
        catch (e) { throw new Error('本地查询 API 返回的不是有效 JSON'); }
      }
      if (!response.ok) throw new Error(proxyErrorMessage(response.status, payload));
      return normalizeBroadcastApiResult(payload);
    } catch (error) {
      if (error && error.name === 'AbortError') throw new Error('本地查询 API 响应超时');
      if (/Failed to fetch|NetworkError|Load failed/i.test(error && error.message || '')) {
        throw new Error('无法连接本地查询 API，请检查地址、服务状态与 CORS 设置');
      }
      throw error;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async function fetchBroadcastApi(url) {
    var requestUrls = getBroadcastRequestUrls(url);
    var lastError = null;
    for (var i = 0; i < requestUrls.length; i += 1) {
      try {
        return await fetchBroadcastApiRequest(requestUrls[i]);
      } catch (error) {
        lastError = error;
        if (/首次授权|登录态已过期/.test(error && error.message || '')) throw error;
      }
    }
    throw lastError || new Error('无法连接广电自动查询服务');
  }

  function firstValue(object, keys) {
    for (var i = 0; i < keys.length; i += 1) {
      var value = object && object[keys[i]];
      if (clean(value)) return clean(value);
    }
    return '';
  }


  function detectOperator(data) {
    data = data || {};
    var providerText = clean([
      data.network_provider,
      data.spn_name,
      data.spn_name_data,
      data.operator_name,
      data.operator,
      data.plmn_name
    ].join(' ')).toLowerCase();
    var imsi = clean(data.imsi || data.sim_imsi).replace(/\D/g, '');
    var iccid = clean(data.iccid).replace(/\D/g, '');
    var plmn = clean(data.plmn || data.mccmnc || data.mcc_mnc).replace(/\D/g, '');
    if (/中国广电|广电|cbn|china broadcast/.test(providerText) || /^46015/.test(imsi) || /^46015/.test(plmn) || /^898615/.test(iccid)) return 'broadcast';
    if (/中国联通|联通|cucc|china unicom/.test(providerText) || /^460(01|06|09|10)/.test(imsi) || /^460(01|06|09|10)/.test(plmn) || /^8986(01|06|09|10)/.test(iccid)) return 'unicom';
    if (/中国电信|电信|ctcc|china telecom/.test(providerText) || /^460(03|05|11|12)/.test(imsi) || /^460(03|05|11|12)/.test(plmn) || /^8986(03|05|11|12)/.test(iccid)) return 'telecom';
    if (/中国移动|移动|cmcc|china mobile/.test(providerText) || /^460(00|02|04|07|08|13)/.test(imsi) || /^460(00|02|04|07|08|13)/.test(plmn) || /^8986(00|02|04|07|08|13)/.test(iccid)) return 'mobile';
    return 'unknown';
  }

  function normalizeNetworkType(value) {
    var raw = clean(value);
    if (raw === '20' || /5G|NR/i.test(raw)) return '5G';
    if (raw === '12' || /4G|LTE/i.test(raw)) return '4G';
    if (raw === '11' || /3G|WCDMA|HSPA/i.test(raw)) return '3G';
    return raw || '--';
  }

  function normalizeSimState(value) {
    var raw = clean(value);
    var lower = raw.toLowerCase();
    if (!raw) return '--';
    if (raw === '1' || raw === '正常' || lower === 'ready' || lower === 'normal' || lower === 'sim_ready') return '正常';
    if (raw === '0' || /no.?sim|absent|sim_undetected|sim_removed|sim_not_insert/.test(lower)) return '未检测到 SIM';
    if (lower.indexOf('pin') !== -1) return 'PIN 锁定';
    if (lower.indexOf('puk') !== -1) return 'PUK 锁定';
    return raw;
  }

  function maskIdentifier(value, visibleTail) {
    var raw = clean(value);
    if (!raw) return '--';
    visibleTail = visibleTail || 4;
    if (raw === '--') return raw;
    if (raw.length <= visibleTail + 3) return '••••';
    return raw.slice(0, 3) + '••••' + raw.slice(-visibleTail);
  }

  function getProviderOverride() {
    try {
      var value = localStorage.getItem(PROVIDER_KEY);
      return Object.prototype.hasOwnProperty.call(PROVIDERS, value) ? value : '';
    } catch (e) { return ''; }
  }

  function setProviderOverride(value) {
    try {
      if (!value || value === 'auto') localStorage.removeItem(PROVIDER_KEY);
      else localStorage.setItem(PROVIDER_KEY, value);
    } catch (e) {}
  }

  function getBroadcastApiUrls() {
    var urls = [];
    try {
      var configured = clean(localStorage.getItem(BROADCAST_API_KEY));
      if (configured) urls.push(configured);
    } catch (e) {}
    BROADCAST_DEFAULT_API_URLS.forEach(function (url) {
      if (urls.indexOf(url) === -1) urls.push(url);
    });
    return urls;
  }

  function getBroadcastApiUrl() {
    return getBroadcastApiUrls()[0] || '';
  }

  function normalizeBroadcastApiUrl(value) {
    var raw = clean(value);
    if (!raw) return '';
    var parsed;
    try { parsed = new URL(raw, window.location.href); }
    catch (e) { throw new Error('本地查询 API 地址格式不正确'); }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('本地查询 API 仅支持 HTTP 或 HTTPS');
    }
    if (parsed.username || parsed.password) throw new Error('查询地址不能包含账号或密码');
    return parsed.href;
  }

  function setBroadcastApiUrl(value) {
    var normalized = normalizeBroadcastApiUrl(value);
    try {
      if (normalized) localStorage.setItem(BROADCAST_API_KEY, normalized);
      else localStorage.removeItem(BROADCAST_API_KEY);
    } catch (e) { throw new Error('浏览器未允许保存本地查询 API 地址'); }
    return normalized;
  }

  function normalizeConnection(value) {
    var raw = clean(value).toLowerCase();
    if (!raw || raw === '--') return '--';
    if (/disconnected|disconnect|offline|^0$/.test(raw)) return '未连接';
    if (/connecting|dialing/.test(raw)) return '正在连接';
    if (raw.indexOf('ipv4_ipv6_connected') !== -1) return 'IPv4 / IPv6 已连接';
    if (raw.indexOf('ipv6_connected') !== -1) return 'IPv6 已连接';
    if (raw.indexOf('ipv4_connected') !== -1) return 'IPv4 已连接';
    if (/connected|online|^1$/.test(raw)) return '已连接';
    return '未知状态';
  }

  function normalizeRoaming(value) {
    var raw = clean(value).toLowerCase();
    if (['0', 'false', 'off', 'home', 'no'].indexOf(raw) !== -1) return '本地网络';
    if (['1', 'true', 'on', 'roaming', 'yes'].indexOf(raw) !== -1) return '漫游中';
    return '--';
  }

  function readHeaderValue(id) {
    var el = document.getElementById(id);
    var value = el ? clean(el.textContent) : '';
    return value && value !== '--' ? value : '';
  }

  function withDeadline(promise, ms, message) {
    var timer;
    var timeout = new Promise(function (_, reject) {
      timer = setTimeout(function () { reject(new Error(message)); }, ms);
    });
    return Promise.race([promise, timeout]).finally(function () { clearTimeout(timer); });
  }

  function completeSnapshot(source) {
    var data = {};
    // Keep only fields used by this panel; UFI_DATA also contains unrelated device state.
    var keys = ['network_provider', 'spn_name', 'spn_name_data', 'operator_name', 'operator', 'plmn_name', 'plmn', 'mccmnc',
      'network_type', 'ppp_status', 'signalbar', 'network_signalbar', 'simcard_roam', 'roam_status',
      'simcard_status', 'sim_status', 'sim_state', 'msisdn', 'mdn', 'sim_phone_number', 'own_number', 'phone_number',
      'imsi', 'sim_imsi', 'iccid', 'imei'];
    keys.forEach(function (key) {
      if (source && clean(source[key]) && clean(source[key]) !== '--') data[key] = source[key];
    });
    data.network_provider = firstValue(data, ['network_provider', 'spn_name', 'spn_name_data', 'operator_name']) || readHeaderValue('kn-header-operator') || readHeaderValue('kn-pop-operator');
    data.network_type = firstValue(data, ['network_type']) || readHeaderValue('kn-header-nettype') || readHeaderValue('kn-pop-nettype');
    data.ppp_status = firstValue(data, ['ppp_status']) || readHeaderValue('kn-pop-ppp');
    data.simcard_status = firstValue(data, ['simcard_status', 'sim_status', 'sim_state']) || readHeaderValue('kn-home-sim');
    data.msisdn = firstValue(data, ['msisdn', 'mdn', 'sim_phone_number', 'own_number', 'phone_number']) || readHeaderValue('kn-pop-phone');
    ['imsi', 'iccid', 'imei'].forEach(function (key) {
      data[key] = firstValue(data, key === 'imsi' ? ['imsi', 'sim_imsi'] : [key]) || readHeaderValue('kn-pop-' + key);
    });
    var signal = document.getElementById('kn-header-signal');
    if (!firstValue(data, ['signalbar', 'network_signalbar']) && signal) data.signalbar = signal.getAttribute('data-level');
    return data;
  }

  function cachedSnapshot() {
    return completeSnapshot(window.UFI_DATA || {});
  }

  async function readSnapshot() {
    var cache = cachedSnapshot();
    var commands = [
      'network_provider', 'spn_name', 'spn_name_data', 'operator_name', 'plmn', 'mccmnc',
      'network_type', 'ppp_status', 'signalbar', 'network_signalbar',
      'simcard_status', 'sim_status', 'sim_state', 'simcard_roam', 'roam_status',
      'msisdn', 'mdn', 'sim_phone_number', 'own_number', 'phone_number',
      'imsi', 'sim_imsi', 'iccid', 'imei'
    ].join(',');
    var url = getBaseURL() + '/goform/goform_get_cmd_process?multi_data=1&isTest=false&cmd=' + encodeURIComponent(commands) + '&_=' + Date.now();
    var native = Promise.resolve({});
    if (detectOperator(cache) === 'unknown' && typeof getUFIData === 'function') {
      native = withDeadline(Promise.resolve().then(function () { return getUFIData(); }), 1800, '网络状态读取超时')
        .catch(function () { return {}; });
    }
    var generation = state.generation;
    var direct = {};
    var issue = '';
    try {
      direct = await fetchJSON(url, { headers: getCommonHeaders() });
      if (!direct || typeof direct !== 'object' || direct.error) throw new Error('设备未返回有效的网络状态');
    } catch (error) {
      if (error.code === 'AUTH_REQUIRED') throw error;
      issue = error.message || '网络状态读取失败';
      direct = {};
    }
    var data = Object.assign({}, cache);
    var fallback = detectOperator(direct) === 'unknown' ? await native : {};
    [fallback || {}, direct].forEach(function (source) {
      Object.keys(source).forEach(function (key) {
        if (clean(source[key]) && clean(source[key]) !== '--') data[key] = source[key];
      });
    });
    if (generation === state.generation) state.snapshotError = issue;
    if (issue && detectOperator(data) === 'unknown' && !getProviderOverride()) throw new Error(issue);
    return completeSnapshot(data);
  }

  function getSmsTimeForZte() {
    var date = new Date();
    var pad = function (value) { return String(value).padStart(2, '0'); };
    var offsetHours = Math.trunc(-date.getTimezoneOffset() / 60);
    return [
      String(date.getFullYear()).slice(-2), pad(date.getMonth() + 1), pad(date.getDate()),
      pad(date.getHours()), pad(date.getMinutes()), pad(date.getSeconds()),
      (offsetHours >= 0 ? '+' : '') + offsetHours
    ].join(';');
  }

  function encodeSmsUnicodeHex(text) {
    var result = '';
    var value = String(text || '');
    for (var i = 0; i < value.length; i += 1) result += value.charCodeAt(i).toString(16).padStart(4, '0');
    return result;
  }

  function decodeSmsContent(value) {
    var raw = String(value == null ? '' : value).trim();
    if (!raw) return '';
    if (/^[0-9a-f]+$/i.test(raw) && raw.length >= 4 && raw.length % 4 === 0) {
      try {
        var decoded = '';
        for (var i = 0; i < raw.length; i += 4) decoded += String.fromCharCode(parseInt(raw.slice(i, i + 4), 16));
        if (isReadableSmsContent(decoded)) return decoded;
      } catch (e) {}
    }
    var base64 = raw.replace(/\s+/g, '');
    if (base64.length >= 4 && base64.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
      try {
        if (typeof decodeBase64 === 'function') {
          var helperDecoded = decodeBase64(base64);
          if (isReadableSmsContent(helperDecoded)) return helperDecoded;
        }
      } catch (e) {}
      try {
        var binary = atob(base64);
        var percent = '';
        for (var j = 0; j < binary.length; j += 1) {
          percent += '%' + ('00' + binary.charCodeAt(j).toString(16)).slice(-2);
        }
        var utf8Decoded = decodeURIComponent(percent);
        if (isReadableSmsContent(utf8Decoded)) return utf8Decoded;
      } catch (e) {}
      try {
        var latinDecoded = atob(base64);
        if (isReadableSmsContent(latinDecoded)) return latinDecoded;
      } catch (e) {}
    }
    return raw;
  }

  function isReadableSmsContent(value) {
    var text = String(value == null ? '' : value);
    if (!clean(text) || /\uFFFD/.test(text)) return false;
    var controls = text.match(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g);
    if (controls && controls.length > Math.max(1, text.length * 0.02)) return false;
    return /[\u3400-\u9FFF\uF900-\uFAFFA-Za-z0-9]/.test(text);
  }

  function firstMatch(text, patterns) {
    for (var i = 0; i < patterns.length; i += 1) {
      var match = String(text || '').match(patterns[i]);
      if (match) return match;
    }
    return null;
  }

  function formatDataValue(match) {
    if (!match) return '';
    var parts = String(match[1] || '').match(/\d+(?:\.\d+)?\s*(?:GB|MB|KB|TB|G|M|K|T)/gi) || [];
    return parts.map(function (part) {
      return part.replace(/\s+/g, '').replace(/[A-Za-z]+$/, function (unit) { return unit.toUpperCase(); });
    }).join(' ');
  }

  function hasParsedCarrierData(parsed) {
    var keys = ['balance', 'dataRemaining', 'dataTotal', 'dataUsed', 'voiceRemaining', 'smsRemaining', 'planName', 'expiry'];
    return keys.some(function (key) { return clean(parsed && parsed[key]); });
  }

  function syncEffectiveParsed() {
    if (state.provider === 'broadcast' && hasParsedCarrierData(state.proxyParsed)) {
      var proxy = state.proxyParsed;
      var sms = state.smsParsed || {};
      var combined = Object.assign({}, sms, proxy);
      combined.fieldSources = Object.assign({}, sms.fieldSources || {}, proxy.fieldSources || {});
      ['balance', 'voiceRemaining', 'smsRemaining', 'planName', 'expiry'].forEach(function (key) {
        if (sms[key]) {
          combined[key] = sms[key];
          combined.fieldSources[key] = sms.fieldSources && sms.fieldSources[key];
        }
      });
      combined.planEffectiveDate = sms.planEffectiveDate;
      combined.dataScope = '接口流量资源';
      state.parsed = combined;
    } else {
      state.parsed = state.smsParsed || {};
    }
  }

  function classifyOfficialReply(text) {
    var raw = clean(text);
    if (!raw) return null;
    if (/验证码|动态密码|校验码|一次性密码/.test(raw)) return { kind: 'verification', status: '安全验证短信' };
    if (/(?:发送的)?指令.{0,12}(?:有误|不存在|错误|无效)|无法识别.{0,8}指令|未识别.{0,8}指令/.test(raw)) {
      return { kind: 'rejected', status: '运营商未接受该指令' };
    }
    if (/回复下列序号.{0,80}(?:查询服务|办理服务)|(?:查询服务|办理服务).{0,80}回复.{0,8}序号/.test(raw)) {
      return { kind: 'menu', status: '运营商服务菜单' };
    }
    return null;
  }

  function trafficParts(text) {
    var amount = '((?:\\d+(?:\\.\\d+)?\\s*(?:GB|MB|KB|TB|G|M|K|T)\\s*){1,3})(?![a-z])';
    var remainder = new RegExp('(?:剩余|可用|余量)(?:的)?(?:国内|通用|定向|套餐)?(?:流量)?\\s*(?:为|是|:|：)?\\s*' + amount, 'i');
    var usage = new RegExp('(?:已(?:经)?使用|已用|已消耗|使用量)(?:的)?(?:国内|通用|定向|套餐)?(?:流量)?\\s*(?:为|是|:|：)?\\s*' + amount, 'i');
    var total = new RegExp('(?:总流量|流量总量|流量总额|总计|合计|共计|共含|共|套餐流量(?=\\s*[:：为]))(?:含|有)?\\s*(?:为|是|:|：)?\\s*' + amount, 'i');
    var sections = [];
    var markers = /(?:流量)?加油包|(?:国内)?(?:通用|定向|套餐|专属|夜间|结转|共享|赠送)流量|国内流量/g;
    var current = { scope: '流量', start: 0 };
    var match;
    // A single reply may contain several balances. Never pair an add-on with a plan.
    while ((match = markers.exec(text))) {
      var scope = match[0].replace(/^流量加油包$/, '加油包').replace(/^国内(?=.+流量)/, '');
      if (scope === current.scope) continue;
      var prefix = text.slice(current.start, match.index);
      if (current.scope !== '流量' || remainder.test(prefix) || usage.test(prefix)) {
        var qualifier = prefix.match(/(?:已(?:经)?使用|已用|剩余|可用|余量)(?:的)?\s*$/);
        var boundary = match.index - (qualifier ? qualifier[0].length : 0);
        sections.push({ scope: current.scope, text: text.slice(current.start, boundary) });
        current.start = boundary;
      }
      current.scope = scope;
    }
    sections.push({ scope: current.scope, text: text.slice(current.start) });
    var entries = [];
    sections.forEach(function (part) {
      var body = part.text;
      var used = formatDataValue(body.match(usage));
      var remaining = formatDataValue(body.match(remainder));
      var exhausted = /(?:流量|加油包)[^。；;\n]{0,60}?(?:已(?:经)?(?:用尽|耗尽|使用完|用完))/.test(body) &&
        !/(?:尚未|即将|如|若|当(?!月))[^。；;，,]{0,20}(?:用尽|耗尽|使用完|用完)/.test(body);
      if (exhausted && !remaining) remaining = '0 MB';
      if (!used && !remaining) return;
      entries.push({
        dataScope: part.scope, dataUsed: used, dataRemaining: remaining,
        dataTotal: formatDataValue(body.match(total)), status: exhausted && remaining === '0 MB' ? '流量包已用尽' : ''
      });
    });
    return entries;
  }

  function parseBill(text) {
    if (!/话费账单|月度账单|月账单|月(?:份)?共消费|本期账单/.test(text)) return null;
    var period = text.match(/(20\d{2})年(1[0-2]|0?[1-9])月/);
    var charge = text.match(/(?:共消费|合计消费|账单总额|消费合计|总费用|合计费用)\s*(?:为|是|[:：])?\s*[￥¥]?\s*(\d+(?:\.\d+)?)\s*元/);
    var due = text.match(/(?:实际应付|实际应缴|本期应付|本期应缴|应付金额)\s*(?:为|是|[:：])?\s*[￥¥]?\s*(\d+(?:\.\d+)?)\s*元/);
    return {
      month: period ? period[1] + '-' + period[2].padStart(2, '0') : '',
      charge: charge ? charge[1] + ' 元' : '', due: due ? due[1] + ' 元' : ''
    };
  }

  function parseCarrierSms(text) {
    var raw = String(text || '').replace(/\r/g, '').trim();
    var classified = classifyOfficialReply(raw);
    var bill = classified ? null : parseBill(raw);
    var body = classified || bill || /【(?:防范电信|反诈|安全提醒|防诈|诈骗预警)/.test(raw) ? '' : raw;
    var parts = trafficParts(body);
    var main = parts[0] || {};
    var balance = body.match(/(?:账户余额|当前余额|话费余额|实时余额|可用余额|余额)\s*(?:为|是|：|:)?\s*[￥¥]?\s*(-?\d+(?:\.\d+)?)\s*元/i);
    var voice = body.match(/(?:(?:语音|通话)(?:时长)?(?:剩余|余量|可用)|剩余(?:语音|通话)(?:时长)?)\s*(?:为|是|：|:)?\s*(\d+)\s*(?:分钟|分|min|mins)(?![a-z])/i);
    var sms = body.match(/(?:短信(?:剩余|余量|可用)|剩余短信)\s*(?:为|是|：|:)?\s*(\d+)\s*条/);
    var plan = firstMatch(body, [
      /(?:当前套餐(?!流量|余量|已用|剩余|内|外)|套餐名称|已订购套餐(?!流量))\s*(?:为|是|：|:)?\s*([^，。；;\n]{2,36})/i,
      /成功(?:办理|订购)\s*([^，。；;\n（(]{2,36}套餐)/i
    ]);
    var expiry = body.match(/(?:有效期|到期(?:时间|日期)?|失效(?:时间|日期)?)\s*(?:至|到|为|：|:)?\s*((?:20)?\d{2}[年\/.\-]\d{1,2}[月\/.\-]\d{1,2}日?)/i);
    var queryTime = body.match(/截至\s*(20\d{2}[年\/.\-]\d{1,2}[月\/.\-]\d{1,2}日?(?:[ T]*\d{1,2}[时:]\d{1,2}(?:分|:\d{1,2})?(?:\d{1,2}秒)?)?)/i);
    return {
      balance: balance ? balance[1] + ' 元' : '',
      dataRemaining: main.dataRemaining || '', dataTotal: main.dataTotal || '', dataUsed: main.dataUsed || '',
      voiceRemaining: voice ? voice[1] + ' 分钟' : '', smsRemaining: sms ? sms[1] + ' 条' : '',
      planName: plan ? clean(plan[1]) : '', expiry: expiry ? clean(expiry[1]) : '',
      queryTime: queryTime && parseResultDate(queryTime[1]) ? clean(queryTime[1]) : '',
      status: main.status || '', dataScope: main.dataScope || '', resources: parts, bill: bill,
      planEffectiveDate: clean((body.match(/生效时间\s*[:：]?\s*(20\d{2}年\d{1,2}月\d{1,2}日)/) || [])[1]),
      raw: raw
    };
  }

  var replyCache = new WeakMap();

  function inspectReply(reply) {
    var cached = replyCache.get(reply);
    if (cached && cached.content === reply.content && cached.direction === reply.direction) return cached;
    var kind = reply.direction === 'out' ? { kind: 'outgoing', status: '已发指令' } : classifyOfficialReply(reply.content);
    var parsed = kind ? {} : parseCarrierSms(reply.content);
    var categories = [];
    if (kind) categories.push(kind.kind);
    if (parsed.bill) categories.push('bill');
    if (parsed.dataRemaining || parsed.dataUsed) categories.push('traffic');
    if (parsed.balance) categories.push('balance');
    if (parsed.planName || parsed.voiceRemaining || parsed.smsRemaining || /【套餐(?:变更|生效|办理|到期)提醒】/.test(parsed.raw || '')) categories.push('plan');
    if (!categories.length) categories.push('notice');
    cached = { parsed: parsed, kind: kind, categories: categories, content: reply.content, direction: reply.direction };
    replyCache.set(reply, cached);
    return cached;
  }

  function monthKey(date) {
    return date ? date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') : '';
  }

  function compareReplies(a, b) {
    var delta = (b.sortTime || parseResultDate(b.date) || 0) - (a.sortTime || parseResultDate(a.date) || 0);
    return delta || Number(b.id) - Number(a.id) || String(b.id).localeCompare(String(a.id));
  }

  function parseReplies(replies) {
    var incoming = (replies || []).filter(function (reply) { return reply.direction === 'in'; }).sort(compareReplies);
    var fallback = null;
    var result = { fieldSources: {}, months: [], resources: [] };
    var months = new Map();
    function getMonth(key) {
      if (!months.has(key)) months.set(key, { key: key, resources: [], usageReports: [], bill: null, fields: {} });
      return months.get(key);
    }
    incoming.forEach(function (reply) {
      var detail = inspectReply(reply);
      if (detail.kind) {
        if (!fallback && detail.kind.kind !== 'verification') fallback = {
          sourceDate: reply.date, sourceNumber: reply.number, sourceId: reply.id,
          replyKind: detail.kind.kind, status: detail.kind.status
        };
        return;
      }
      var parsed = detail.parsed;
      var at = parseResultDate(parsed.queryTime) || parseResultDate(reply.date);
      var source = { kind: 'sms', date: reply.date || '', number: reply.number || '', id: reply.id || '', queryTime: parsed.queryTime || '', at: at ? at.getTime() : 0 };
      if (parsed.bill) {
        if (!parsed.bill.month || !(parsed.bill.charge || parsed.bill.due)) return;
        var period = getMonth(parsed.bill.month);
        if (!period.bill) period.bill = Object.assign({ source: source }, parsed.bill);
        return;
      }
      if (!hasParsedCarrierData(parsed)) return;
      if (!result.sourceDate) {
        result.sourceDate = source.date;
        result.sourceNumber = source.number;
        result.sourceId = source.id;
        result.raw = parsed.raw;
        result.queryTime = parsed.queryTime;
      }
      var month = getMonth(monthKey(at));
      ['balance', 'voiceRemaining', 'smsRemaining', 'planName', 'expiry'].forEach(function (key) {
        if (!parsed[key]) return;
        if (!result[key] || result.fieldSources[key].at < source.at) {
          result[key] = parsed[key];
          result.fieldSources[key] = source;
          if (key === 'planName') result.planEffectiveDate = parsed.planEffectiveDate;
        }
        if (!month.fields[key] || month.fields[key].source.at < source.at) {
          month.fields[key] = { value: parsed[key], source: source };
        }
      });
      parsed.resources.forEach(function (entry) {
        var scoped = Object.assign({ scope: entry.dataScope }, source);
        var reading = Object.assign({ source: scoped }, entry);
        function keepLatest(list) {
          var index = list.findIndex(function (item) { return item.dataScope === entry.dataScope; });
          if (index < 0) list.push(reading);
          else if (list[index].source.at < source.at) list[index] = reading;
        }
        keepLatest(month.resources);
        // Exhaustion is a valid balance, but says nothing about the amount used.
        if (entry.dataUsed) keepLatest(month.usageReports);
        // Preserve the public single-resource fields without merging separate snapshots.
        var primary = result.fieldSources.dataRemaining || result.fieldSources.dataUsed;
        if (!primary || primary.at < source.at) {
          ['dataRemaining', 'dataTotal', 'dataUsed'].forEach(function (key) {
            delete result[key];
            delete result.fieldSources[key];
            if (entry[key]) { result[key] = entry[key]; result.fieldSources[key] = scoped; }
          });
          result.dataScope = entry.dataScope;
          result.status = entry.status;
        }
      });
    });
    result.months = Array.from(months.values()).sort(function (a, b) { return b.key.localeCompare(a.key); });
    result.months.forEach(function (item) {
      item.resources.sort(function (a, b) { return Number(a.dataScope === '加油包') - Number(b.dataScope === '加油包'); });
    });
    var latest = result.months.find(function (item) { return item.resources.length; });
    if (latest) result.resources = latest.resources;
    var billed = result.months.find(function (item) { return item.bill; });
    if (billed) result.bill = billed.bill;
    if (!hasParsedCarrierData(result) && !billed && fallback) Object.assign(result, fallback);
    return result;
  }

  function parseResultDate(value) {
    var raw = clean(value);
    if (/T.*(?:Z|[+-]\d{2}:?\d{2})$/.test(raw)) {
      var iso = new Date(raw);
      return Number.isNaN(iso.getTime()) ? null : iso;
    }
    var parts = raw.match(/^(20\d{2})[年\/.\-](\d{1,2})[月\/.\-](\d{1,2})(?:日)?(?:[ T]*(\d{1,2})[时:](\d{1,2})(?:[分:]?(\d{1,2}))?)?/);
    if (!parts) return null;
    var date = new Date(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3]), Number(parts[4] || 0), Number(parts[5] || 0), Number(parts[6] || 0));
    if (date.getFullYear() !== Number(parts[1]) || date.getMonth() !== Number(parts[2]) - 1 || date.getDate() !== Number(parts[3])) return null;
    return date;
  }

  function getResultFreshness(parsed, key, now) {
    var source = parsed && parsed.fieldSources && parsed.fieldSources[key] || {};
    var dateText = source.queryTime || source.date || parsed && (parsed.queryTime || parsed.sourceDate || parsed.lastSuccessAt) || '';
    var date = parseResultDate(dateText);
    var current = new Date(now == null ? Date.now() : now);
    var age = date ? current.getTime() - date.getTime() : null;
    var stale = !!(source.stale || source.kind === 'proxy' && parsed && parsed.proxyStale ||
      !date || age < -300000 || age > 86400000 || monthKey(date) !== monthKey(current));
    return { date: dateText, stale: stale, ageDays: age == null ? null : Math.max(0, Math.floor(age / 86400000)), source: source.kind === 'proxy' ? '官方接口' : '官方短信', scope: source.scope || '' };
  }

  function classifyReplyCategory(reply) {
    return inspectReply(reply).categories[0];
  }

  function safeReplyContent(reply) {
    return classifyReplyCategory(reply) === 'verification' ? '验证信息已隐藏' : reply.content;
  }

  function formatSmsDate(value) {
    var raw = clean(value);
    var zte = raw.match(/^(\d{2}|20\d{2})[;,](\d{1,2})[;,](\d{1,2})[;,](\d{1,2})[;,](\d{1,2})[;,](\d{1,2})(?:[;,][^;,]+)?$/);
    if (zte) return (zte[1].length === 2 ? '20' : '') + zte[1] + '-' + zte[2].padStart(2, '0') + '-' + zte[3].padStart(2, '0') + ' ' + zte[4].padStart(2, '0') + ':' + zte[5].padStart(2, '0');
    var parsed = parseResultDate(raw);
    var date = parsed || new Date(raw);
    if ((parsed || /[T/:\-]/.test(raw)) && !Number.isNaN(date.getTime())) {
      var pad = function (part) { return String(part).padStart(2, '0'); };
      return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()) + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes());
    }
    return raw;
  }

  async function fetchSmsInfo(page, pageSize) {
    if (typeof getSmsInfo === 'function') return withDeadline(getSmsInfo(page || 0, pageSize || 200), API_TIMEOUT, '短信同步超时');
    var params = new URLSearchParams();
    params.append('multi_data', '1');
    params.append('isTest', 'false');
    params.append('cmd', 'sms_data_total');
    params.append('page', String(page || 0));
    params.append('data_per_page', String(pageSize || 200));
    params.append('mem_store', '1');
    params.append('tags', '100');
    params.append('order_by', 'order by id desc');
    params.append('_', Date.now().toString());
    return fetchJSON(getBaseURL() + '/goform/goform_get_cmd_process?' + params.toString(), { headers: getCommonHeaders() });
  }

  function normalizeReplies(result, serviceNumber, previous) {
    if (!serviceNumber) return [];
    var messages = result && Array.isArray(result.messages) ? result.messages : [];
    var accepted = [serviceNumber, '86' + serviceNumber, '0086' + serviceNumber];
    var known = new Map((previous || []).map(function (reply) { return [reply.id, reply]; }));
    var replies = [];
    messages.forEach(function (item, index) {
      if (!item) return;
      var number = clean(item.number || item.phone || item.sender || '');
      if (accepted.indexOf(number.replace(/[+\s()-]/g, '')) === -1) return;
      var raw = item.content || item.message || item.MessageBody || '';
      var date = item.date || item.time || item.timestamp || '';
      var id = item.id == null || item.id === '' ? 'local-' + index + '-' + clean(date) : String(item.id);
      var tag = clean(item.tag);
      var old = known.get(id);
      if (old && old.number === number && old.tag === tag && old.rawContent === raw && old.rawDate === date) {
        replies.push(old);
        return;
      }
      var reply = {
        id: id, number: number, content: decodeSmsContent(raw), date: formatSmsDate(date), tag: tag,
        direction: tag === '2' || tag === '3' ? 'out' : 'in'
      };
      Object.defineProperties(reply, {
        rawContent: { value: raw }, rawDate: { value: date }, sortTime: { value: Number(parseResultDate(reply.date)) }
      });
      replies.push(reply);
    });
    replies.sort(compareReplies);
    return previous && previous.length === replies.length && replies.every(function (reply, index) {
      return previous[index] === reply;
    }) ? previous : replies;
  }

  async function readReplies(manual, quick) {
    if (state.repliesBusy || state.destroyed) return state.replies;
    var providerKey = state.provider;
    var provider = PROVIDERS[providerKey] || PROVIDERS.unknown;
    if (!provider.service) return [];
    var request = ++state.repliesRequest;
    var generation = state.generation;
    function current() {
      return request === state.repliesRequest && generation === state.generation && state.provider === providerKey;
    }
    state.repliesBusy = true;
    if (state.visible) renderQueryActions();
    try {
      // Check only the newest page between full syncs. Never merge an incomplete page into history.
      var preview = quick && !manual && state.repliesLoaded && Date.now() - state.fullReadMs < 300000;
      var result = await fetchSmsInfo(0, preview ? 24 : 500);
      if (!current()) return [];
      if (!result || !Array.isArray(result.messages)) throw new Error('设备未返回有效的短信列表');
      if (preview) {
        var recent = normalizeReplies(result, provider.service, state.replies);
        if (!recent.every(function (reply, index) { return reply === state.replies[index]; }) ||
            result.messages.length < 24 && recent.length !== state.replies.length) {
          result = await fetchSmsInfo(0, 500);
          if (!current()) return [];
          if (!result || !Array.isArray(result.messages)) throw new Error('设备未返回有效的短信列表');
          preview = false;
        }
      }
      if (!preview) {
        var next = normalizeReplies(result, provider.service, state.replies);
        if (!state.repliesLoaded || next !== state.replies) {
          var parsed = parseReplies(next);
          state.replies = next;
          state.smsParsed = parsed;
          syncEffectiveParsed();
        }
        state.fullReadMs = Date.now();
      }
      state.repliesError = '';
      state.lastReadMs = Date.now();
      state.lastReadAt = formatSmsDate(new Date(state.lastReadMs).toISOString());
      state.repliesLoaded = true;
      if (!state.busy) syncStatus();
      if (manual) toast('官方回执已同步', 'green');
      return state.replies;
    } catch (error) {
      if (!current()) return [];
      state.repliesError = error.message || '短信读取失败';
      if (manual && error.code === 'AUTH_REQUIRED') showNativeLogin();
      syncStatus();
      if (manual) toast(state.repliesError, 'red');
      return [];
    } finally {
      if (current()) {
        state.repliesBusy = false;
        renderAll();
      }
    }
  }

  function normalizeSendResponse(result) {
    var raw = result || {};
    var value = clean(raw.result != null ? raw.result : (raw.Result != null ? raw.Result : (raw.status != null ? raw.status : raw.Status))).toLowerCase();
    if (['success', 'ok', 'true', '0', '200', 'processing', 'pending', 'sending', 'accepted'].indexOf(value) !== -1) return true;
    var rawText = '';
    try { rawText = JSON.stringify(raw).toLowerCase(); } catch (e) {}
    return !value && !raw.error && !raw.message && (rawText.indexOf('"success"') !== -1 || rawText.indexOf('"accepted"') !== -1);
  }

  async function sendSms(number, content) {
    if (typeof sendSms_UFI === 'function') return sendSms_UFI({ number: number, content: content });
    if (typeof login !== 'function' || typeof postData !== 'function' || typeof logout !== 'function') {
      throw new Error('当前页面未提供短信发送能力');
    }
    var cookie = await login();
    if (!cookie) throw new Error('登录失败，无法发送短信');
    var encoded = typeof gsmEncode === 'function' ? gsmEncode(content) : encodeSmsUnicodeHex(content);
    var payload = {
      goformId: 'SEND_SMS',
      notCallback: 'true',
      Number: number,
      sms_time: getSmsTimeForZte(),
      MessageBody: encoded,
      ID: '-1',
      encode_type: 'UNICODE',
      simSlotId: '1'
    };
    try {
      var response = await postData(cookie, payload);
      return response && typeof response.json === 'function' ? await response.json() : response;
    } finally {
      try { await logout(cookie); } catch (e) {}
    }
  }

  function stopReplyPolling() {
    if (state.pollTimer) clearInterval(state.pollTimer);
    state.pollTimer = null;
    state.pollDeadline = 0;
  }

  function stopAutoReplyPolling() {
    if (state.autoReplyTimer) clearInterval(state.autoReplyTimer);
    state.autoReplyTimer = null;
  }

  function startAutoReplyPolling() {
    stopAutoReplyPolling();
    if (state.destroyed) return;
    state.autoReplyTimer = setInterval(function () {
      if (state.busy || state.refreshBusy || state.pollTimer || state.repliesBusy) return;
      var detected = getProviderOverride() || detectOperator(cachedSnapshot());
      if (state.provider === 'unknown' || (detected !== 'unknown' && detected !== state.provider)) {
        refresh(false).catch(function () {});
      } else readReplies(false, true).catch(function () {});
    }, 60 * 1000);
  }

  function startReplyPolling(existingIds) {
    stopReplyPolling();
    var generation = state.generation;
    var providerKey = state.provider;
    var pending = state.pendingQuery;
    state.pollDeadline = Date.now() + POLL_TIMEOUT;
    state.pollTimer = setInterval(async function () {
      if (generation !== state.generation || state.provider !== providerKey || state.repliesBusy) return;
      if (Date.now() >= state.pollDeadline) {
        stopReplyPolling();
        state.pendingQuery = null;
        renderQueryActions();
        setStatus('暂未收到新回复，可稍后手动刷新', 'idle');
        return;
      }
      var replies = await readReplies(false, true);
      if (generation !== state.generation || state.provider !== providerKey || pending !== state.pendingQuery || !state.pollTimer) return;
      var fresh = replies.find(function (item) {
        if (item.direction !== 'in' || existingIds.indexOf(item.id) !== -1) return false;
        var tags = inspectReply(item).categories;
        return tags.indexOf(pending.command.id) !== -1 || tags.indexOf('rejected') !== -1 || tags.indexOf('menu') !== -1;
      });
      if (fresh) {
        stopReplyPolling();
        state.pendingQuery = null;
        renderQueryActions();
        var classification = classifyOfficialReply(fresh.content);
        if (classification && classification.kind === 'rejected') {
          setStatus('运营商未接受该指令，请改用官方营业厅', 'error');
          toast('运营商未接受该查询指令', 'red');
        } else if (classification && classification.kind === 'menu') {
          setStatus('只收到服务菜单，未返回余量', 'idle');
        } else {
          var text = '已收到' + pending.command.label.replace('查询', '') + '回执';
          setStatus(text, 'success');
          toast(text, 'green');
        }
      }
    }, POLL_INTERVAL);
  }

  async function sendQuery(commandId) {
    if (state.busy || state.repliesBusy || state.pollTimer || state.refreshBusy || state.destroyed) return;
    var provider = PROVIDERS[state.provider] || PROVIDERS.unknown;
    var command = provider.commands.find(function (item) { return item.id === commandId; });
    if (!provider.service || !command) {
      toast('当前运营商暂无可用查询指令', 'red');
      return;
    }
    if (!window.confirm('确认向 ' + provider.service + ' 发送“' + command.code + '”查询' + command.label.replace('查询', '') + '吗？')) return;

    state.busy = true;
    renderQueryActions();
    setStatus('正在向 ' + provider.service + ' 提交查询', 'loading');
    var generation = state.generation;
    try {
      await readReplies(false);
      if (generation !== state.generation) return;
      if (state.repliesError) throw new Error('无法读取发送前回执，请稍后重试');
      var existingIds = state.replies.map(function (item) { return item.id; });
      var result = await sendSms(provider.service, command.code);
      if (generation !== state.generation) return;
      if (!normalizeSendResponse(result)) throw new Error('设备未确认短信提交成功');
      state.pendingQuery = { provider: state.provider, command: command, sentAt: Date.now() };
      setStatus('查询已提交，正在等待回复', 'loading');
      toast('已向 ' + provider.service + ' 发送查询', 'green');
      startReplyPolling(existingIds);
    } catch (error) {
      if (generation !== state.generation) return;
      if (/login|登录|cookie/i.test(error.message || '')) showNativeLogin();
      setStatus(error.message || '查询发送失败', 'error');
      toast(error.message || '查询发送失败', 'red');
    } finally {
      state.busy = false;
      renderProviderSelector();
      renderQueryActions();
    }
  }

  async function queryBroadcastApi(manual) {
    if (state.provider !== 'broadcast' || state.proxyBusy || state.destroyed) return state.proxyParsed;
    var urls = getBroadcastApiUrls();
    if (!urls.length) {
      state.proxyError = '';
      state.proxyAuthorizationRequired = false;
      syncEffectiveParsed();
      renderQueryActions();
      renderParsed();
      renderConnectionSettings();
      return {};
    }
    var request = ++state.proxyRequest;
    var generation = state.generation;
    state.proxyBusy = true;
    state.proxyError = '';
    renderQueryActions();
    renderConnectionSettings();
    try {
      var result = null;
      var sourceUrl = '';
      var lastError = null;
      for (var i = 0; i < urls.length; i += 1) {
        var targetUrl = urls[i];
        if (manual) {
          var target = new URL(targetUrl, window.location.href);
          target.searchParams.set('refresh', '1');
          target.hash = '';
          targetUrl = target.href;
        }
        try { result = await fetchBroadcastApi(targetUrl); sourceUrl = urls[i]; lastError = null; break; }
        catch (error) { lastError = error; if (/首次授权|登录态已过期/.test(error.message || '')) break; }
      }
      if (request !== state.proxyRequest || generation !== state.generation || state.provider !== 'broadcast') return {};
      if (lastError) throw lastError;
      state.proxyParsed = result || {};
      state.proxySourceUrl = sourceUrl;
      state.proxyStale = !!state.proxyParsed.proxyStale;
      state.proxyAuthorizationRequired = !!state.proxyParsed.authorizationRequired;
      syncEffectiveParsed();
      renderParsed();
      syncStatus();
      if (manual) toast(state.proxyStale ? '已读取缓存结果' : '官方接口已刷新', state.proxyStale ? 'pink' : 'green');
      return state.proxyParsed;
    } catch (error) {
      if (request !== state.proxyRequest || generation !== state.generation) return {};
      state.proxyError = error.message || '查询服务连接失败';
      state.proxyAuthorizationRequired = /首次授权|登录态已过期/.test(state.proxyError);
      if (hasParsedCarrierData(state.proxyParsed)) state.proxyParsed.proxyStale = true;
      syncEffectiveParsed();
      renderParsed();
      setStatus(state.proxyError + (hasParsedCarrierData(state.parsed) ? '，保留已有记录' : ''), 'error');
      if (manual) toast(state.proxyError, 'red');
      return {};
    } finally {
      if (request === state.proxyRequest) {
        state.proxyBusy = false;
        renderQueryActions();
        renderConnectionSettings();
        renderParsed();
        startBroadcastPolling();
      }
    }
  }

  function stopBroadcastPolling() {
    if (state.proxyTimer) clearInterval(state.proxyTimer);
    state.proxyTimer = null;
  }

  function startBroadcastPolling() {
    stopBroadcastPolling();
    if (state.provider !== 'broadcast' || !getBroadcastApiUrls().length) return;
    state.proxyTimer = setInterval(function () {
      if (state.provider === 'broadcast') queryBroadcastApi(false).catch(function () {});
    }, BROADCAST_POLL_INTERVAL);
  }

  function openBroadcastProxySettings() {
    var url = state.proxySourceUrl || getBroadcastApiUrl();
    if (!url) { setStatus('尚未配置查询服务', 'idle'); return; }
    try {
      var parsed = new URL(url, window.location.href);
      window.open(parsed.origin + '/', '_blank', 'noopener,noreferrer');
    } catch (error) {
      toast('无法打开广电授权设置', 'red');
    }
  }


  function setStatus(text, type) {
    state.status = text;
    state.statusType = type;
    var element = document.getElementById('kano-operator-status');
    if (!element) return;
    var classes = 'kano-operator-status ' + (type || 'idle');
    if (element.className !== classes) element.className = classes;
    if (element.textContent !== text) element.textContent = text;
  }

  function syncStatus() {
    if (state.pendingQuery && state.pollTimer) return setStatus('正在等待 ' + PROVIDERS[state.provider].service + ' 回执', 'loading');
    if (state.repliesError) return setStatus(state.repliesError + (state.replies.length ? '，保留上次记录' : ''), 'error');
    if (state.proxyError) return setStatus('广电接口未更新，详见查询设置', 'error');
    if (state.provider === 'unknown') {
      if (state.refreshBusy) return setStatus('正在识别运营商', 'loading');
      return setStatus(state.snapshotError || '未识别运营商，可在查询设置中选择', 'idle');
    }
    if (state.proxyStale) return setStatus('广电接口返回历史缓存', 'idle');
    if (state.repliesLoaded) {
      var when = state.lastReadAt.split(' ')[1] || '';
      if (state.snapshotError) return setStatus(when + ' 短信已同步，网络状态未更新', 'idle');
      setStatus(when + ' 已同步 ' + PROVIDERS[state.provider].service + ' 短信' +
        (state.proxyParsed.replyKind ? '及接口数据' : ''), 'success');
    } else setStatus('正在读取官方短信', 'loading');
  }

  function openOfficialHall() {
    var provider = PROVIDERS[state.provider] || PROVIDERS.unknown;
    if (!provider.officialUrl) {
      toast('请先选择运营商', 'red');
      return;
    }
    try {
      window.open(provider.officialUrl, '_blank', 'noopener,noreferrer');
      setStatus('已在新标签打开' + provider.name + (state.provider === 'broadcast' ? '官网' : '官方营业厅'), 'success');
    } catch (error) {
      setStatus((state.provider === 'broadcast' ? '官网' : '官方营业厅') + '打开失败，请检查浏览器弹窗设置', 'error');
    }
  }

  // Lucide v0.468.0 (ISC), Copyright (c) 2020, Lucide Contributors.
  // Copyright (c) 2013-2020 Cole Bemis (Feather).
  // Permission to use, copy, modify, and/or distribute this software for any
  // purpose with or without fee is hereby granted, provided that the above
  // copyright notice and this permission notice appear in all copies.
  // THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
  // WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
  // MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
  // ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
  // WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
  // ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
  // OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
  function operatorIcon(name) {
    var paths = {
      "phone": "<path d=\"M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z\" />",
      "message-square": "<path d=\"M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z\" />",
      "x": "<path d=\"M18 6 6 18\" /><path d=\"m6 6 12 12\" />",
      "refresh-cw": "<path d=\"M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8\" /><path d=\"M21 3v5h-5\" /><path d=\"M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16\" /><path d=\"M8 16H3v5\" />",
      "send": "<path d=\"M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z\" /><path d=\"m21.854 2.147-10.94 10.939\" />",
      "arrow-left": "<path d=\"m12 19-7-7 7-7\" /><path d=\"M19 12H5\" />",
      "copy": "<rect width=\"14\" height=\"14\" x=\"8\" y=\"8\" rx=\"2\" ry=\"2\" /><path d=\"M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2\" />",
      "external-link": "<path d=\"M15 3h6v6\" /><path d=\"M10 14 21 3\" /><path d=\"M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6\" />",
      "radio-tower": "<path d=\"M4.9 16.1C1 12.2 1 5.8 4.9 1.9\" /> <path d=\"M7.8 4.7a6.14 6.14 0 0 0-.8 7.5\" /> <circle cx=\"12\" cy=\"9\" r=\"2\" /> <path d=\"M16.2 4.8c2 2 2.26 5.11.8 7.47\" /> <path d=\"M19.1 1.9a9.96 9.96 0 0 1 0 14.1\" /> <path d=\"M9.5 18h5\" /> <path d=\"m8 22 4-11 4 11\" />",
      "arrow-down": "<path d=\"M12 5v14\" /> <path d=\"m19 12-7 7-7-7\" />",
      "arrow-up": "<path d=\"m5 12 7-7 7 7\" /> <path d=\"M12 19V5\" />",
      "activity": "<path d=\"M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2\" />",
      "calendar-days": "<path d=\"M8 2v4\" /> <path d=\"M16 2v4\" /> <rect width=\"18\" height=\"18\" x=\"3\" y=\"4\" rx=\"2\" /> <path d=\"M3 10h18\" /> <path d=\"M8 14h.01\" /> <path d=\"M12 14h.01\" /> <path d=\"M16 14h.01\" /> <path d=\"M8 18h.01\" /> <path d=\"M12 18h.01\" /> <path d=\"M16 18h.01\" />",
      "gauge": "<path d=\"m12 14 4-4\" /> <path d=\"M3.34 19a10 10 0 1 1 17.32 0\" />",
      "chart-column": "<path d=\"M3 3v16a2 2 0 0 0 2 2h16\" /> <path d=\"M18 17V9\" /> <path d=\"M13 17V5\" /> <path d=\"M8 17v-3\" />",
      "chevron-left": "<path d=\"m15 18-6-6 6-6\" />",
      "chevron-right": "<path d=\"m9 18 6-6-6-6\" />",
      "receipt-text": "<path d=\"M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z\" /> <path d=\"M14 8H8\" /> <path d=\"M16 12H8\" /> <path d=\"M13 16H8\" />",
      "wallet": "<path d=\"M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1\" /> <path d=\"M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4\" />",
      "layers": "<path d=\"M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z\" /> <path d=\"M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12\" /> <path d=\"M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17\" />",
      "save": "<path d=\"M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z\" /> <path d=\"M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7\" /> <path d=\"M7 3v4a1 1 0 0 0 1 1h7\" />",
      "settings-2": "<path d=\"M20 7h-9\" /> <path d=\"M14 17H5\" /> <circle cx=\"17\" cy=\"17\" r=\"3\" /> <circle cx=\"7\" cy=\"7\" r=\"3\" />",
      "circle-check": "<circle cx=\"12\" cy=\"12\" r=\"10\" /> <path d=\"m9 12 2 2 4-4\" />",
      "circle-alert": "<circle cx=\"12\" cy=\"12\" r=\"10\" /> <line x1=\"12\" x2=\"12\" y1=\"8\" y2=\"12\" /> <line x1=\"12\" x2=\"12.01\" y1=\"16\" y2=\"16\" />",
      "info": "<circle cx=\"12\" cy=\"12\" r=\"10\" /> <path d=\"M12 16v-4\" /> <path d=\"M12 8h.01\" />"
    };
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (paths[name] || paths['message-square']) + '</svg>';
  }

  function operatorButton(icon, label, action, text) {
    return '<button type="button" class="' + (text ? 'ko-button' : 'kano-operator-icon-btn') + '" title="' + escapeHTML(label) + '" aria-label="' + escapeHTML(label) + '" data-operator-action="' + action + '">' + operatorIcon(icon) + (text ? '<span>' + escapeHTML(text) + '</span>' : '') + '</button>';
  }

  function stableMarkup(el, signature, render) {
    if (!el || el._koSignature === signature) return false;
    el.innerHTML = render();
    el._koSignature = signature;
    return true;
  }

  function setOperatorText(id, text) {
    var el = document.getElementById(id);
    if (el && el.textContent !== text) el.textContent = text;
  }

  function heading(icon, title, extra) {
    return '<div class="ko-section-heading"><h3>' + operatorIcon(icon) + escapeHTML(title) + '</h3>' + (extra || '') + '</div>';
  }

  function kvRows(rows) {
    return rows.filter(function (row) { return row[1] && row[1] !== '--'; }).map(function (row) {
      return '<div class="ko-kv"><span>' + escapeHTML(row[0]) + '</span><b>' + escapeHTML(row[1]) + '</b></div>';
    }).join('');
  }

  function maskSettingsIdentifiers() {
    if (!state.showIdentifiers) return;
    state.showIdentifiers = false;
    var check = document.getElementById('kano-operator-show-identifiers');
    if (check) check.checked = false;
    renderIdentity();
  }

  function renderIdentity() {
    var data = state.snapshot || {};
    var rows = [
      ['SIM 状态', normalizeSimState(data.simcard_status)], ['网络制式', normalizeNetworkType(data.network_type)],
      ['连接', normalizeConnection(data.ppp_status)], ['漫游', normalizeRoaming(firstValue(data, ['simcard_roam', 'roam_status']))]
    ];
    stableMarkup(document.getElementById('kano-operator-identity'), JSON.stringify(rows), function () {
      return kvRows(rows) || '<p class="ko-muted ko-small">暂无 SIM 与网络信息</p>';
    });
    var ids = [['手机号', data.msisdn], ['IMSI', data.imsi], ['ICCID', data.iccid], ['IMEI', data.imei]].map(function (row) {
      return [row[0], state.showIdentifiers ? clean(row[1]) : maskIdentifier(row[1], 4)];
    });
    stableMarkup(document.getElementById('kano-operator-identifiers'), JSON.stringify(ids), function () {
      return kvRows(ids) || '<p class="ko-muted">设备未提供标识</p>';
    });
  }

  function deviceMetrics() {
    function metric(name) {
      var value = readHeaderValue('kn-home-' + name);
      return value && !/^(未刷新|读取中|暂无|--)/.test(value) ? value : '';
    }
    return {
      month: metric('kpi-month'), today: metric('kpi-daily'), rx: metric('kpi-rx'), tx: metric('kpi-tx'),
      rsrp: metric('val-rsrp'), sinr: metric('val-sinr'), rsrq: metric('val-rsrq'),
      radio: metric('signal-radio'), updated: metric('refresh-time')
    };
  }

  function metricValue(value) {
    var parts = clean(value).match(/^(-?\d+(?:\.\d+)?)\s*([a-zA-Z]+(?:\/s)?|元|分钟|条)$/);
    return parts ? parts[1] + '<small>' + escapeHTML(parts[2]) + '</small>' : escapeHTML(value);
  }

  function renderDevice() {
    var box = document.getElementById('kano-operator-device');
    if (!box || !state.visible || state.tab !== 'overview') return;
    var stats = deviceMetrics();
    var metrics = [
      ['month', '本月已用', 'calendar-days'], ['today', '今日已用', 'chart-column'],
      ['rx', '实时下载', 'arrow-down'], ['tx', '实时上传', 'arrow-up']
    ].filter(function (row) { return stats[row[0]]; });
    var radio = [['RSRP', stats.rsrp], ['SINR', stats.sinr], ['RSRQ', stats.rsrq]].filter(function (item) { return item[1]; });
    var diagnostics = !!(window.KanoWebOS && typeof window.KanoWebOS.openNetworkDiagnostics === 'function');
    box.hidden = !metrics.length && !radio.length;
    if (box.hidden) return;
    var signature = JSON.stringify([metrics, radio.map(function (row) { return row[0]; }), !!stats.radio, diagnostics]);
    stableMarkup(box, signature, function () {
      var network = radio.map(function (row) {
        return '<span>' + row[0] + ' <b id="ko-stat-' + row[0] + '"></b></span>';
      }).join('');
      return heading('activity', 'F50 设备统计', '<span id="ko-stat-updated"></span>') +
        '<div class="ko-stats">' + metrics.map(function (row) {
          return '<div class="ko-stat ko-' + row[0] + '"><span>' + operatorIcon(row[2]) + row[1] +
            '</span><strong id="ko-stat-' + row[0] + '"></strong></div>';
        }).join('') + '</div>' +
        (network || stats.radio || diagnostics ? '<div class="ko-radio">' + network +
          (stats.radio ? '<span id="ko-stat-radio"></span>' : '') +
          (diagnostics ? operatorButton('gauge', '打开网络诊断', 'diagnostics', '网络诊断') : '') + '</div>' : '');
    });
    metrics.forEach(function (row) {
      var value = stats[row[0]];
      stableMarkup(document.getElementById('ko-stat-' + row[0]), value, function () { return metricValue(value); });
    });
    radio.forEach(function (row) { setOperatorText('ko-stat-' + row[0], row[1]); });
    setOperatorText('ko-stat-radio', stats.radio);
    setOperatorText('ko-stat-updated', stats.updated);
  }

  function renderProviderSelector() {
    var select = document.getElementById('kano-operator-provider');
    if (!select) return;
    var value = getProviderOverride() || 'auto';
    if (select.value !== value) select.value = value;
    select.disabled = state.busy;
  }

  function renderQueryActions() {
    if (!state.visible) return;
    var box = document.getElementById('kano-operator-query-actions');
    var provider = PROVIDERS[state.provider] || PROVIDERS.unknown;
    var usingApi = state.provider === 'broadcast' && !!getBroadcastApiUrl();
    stableMarkup(box, JSON.stringify([state.provider, !!state.pollTimer]), function () {
      var actions = provider.commands.map(function (command) {
        return '<button type="button" class="ko-button primary" data-operator-query="' + command.id + '" title="' + provider.service + ' / ' + command.code + '">' + operatorIcon('send') + '<span>' + escapeHTML(command.label) + '</span></button>';
      });
      if (state.pollTimer) actions.push(operatorButton('x', '停止等待查询回执', 'stop-waiting', '停止等待'));
      if (provider.service) {
        actions.push(operatorButton('message-square', '打开电话与短信', 'sms', '短信'));
        actions.push(operatorButton('phone', '转到客服拨号盘', 'phone', '客服 ' + provider.service));
      } else actions.push(operatorButton('settings-2', '选择运营商', 'settings', '选择运营商'));
      if (provider.officialUrl) actions.push(operatorButton('external-link', '打开运营商官网', 'official', '官网'));
      return actions.join('');
    });
    var reload = document.querySelector('#' + MODAL_ID + ' [data-operator-action="refresh"]');
    if (reload) {
      var label = usingApi ? '同步短信并刷新广电接口' : '同步设备状态与官方短信';
      reload.disabled = state.busy || state.refreshBusy || state.repliesBusy || state.proxyBusy;
      reload.title = label;
      reload.setAttribute('aria-label', label);
      reload.setAttribute('aria-busy', String(reload.disabled));
    }
    Array.prototype.forEach.call(document.querySelectorAll('#' + MODAL_ID + ' [data-operator-query]'), function (button) {
      button.disabled = state.busy || state.refreshBusy || state.repliesBusy || !!state.pollTimer;
    });
  }

  function monthTitle(key) {
    if (!key) return '日期未知';
    return key.slice(0, 4) + ' 年 ' + Number(key.slice(5)) + ' 月';
  }

  function shortTime(source) {
    var raw = source && (source.queryTime || source.date);
    return raw ? formatSmsDate(raw) : '时间未知';
  }

  function sourceButton(source, label) {
    if (!source || !source.id) return '';
    var title = '查看' + label + '原文';
    return '<button type="button" class="ko-source-link" aria-label="' + escapeHTML(title) +
      '" title="' + escapeHTML(title) + '" data-operator-source="' + escapeHTML(source.id) + '">' + operatorIcon('message-square') + '</button>';
  }

  function dataInMB(value) {
    var tokens = clean(value).match(/\d+(?:\.\d+)?\s*[KMGT]B?/gi);
    if (!tokens) return null;
    return tokens.reduce(function (sum, token) {
      var unit = token.toUpperCase().match(/[KMGT]/)[0];
      return sum + parseFloat(token) * ({ K: 1 / 1024, M: 1, G: 1024, T: 1048576 })[unit];
    }, 0);
  }

  function trafficMarkup(entry) {
    var used = dataInMB(entry.dataUsed), left = dataInMB(entry.dataRemaining);
    var total = dataInMB(entry.dataTotal);
    if (total == null && used != null && left != null) total = used + left;
    var ratio = null;
    if (total > 0 && used != null && used <= total && (left == null || Math.abs(used + left - total) <= Math.max(1, total * .002))) ratio = used / total;
    var value = entry.dataRemaining || entry.dataUsed || entry.dataTotal;
    var caption = entry.dataRemaining ? '剩余' : entry.dataUsed ? '已用' : '总量';
    var usage = [];
    if (entry.dataUsed && entry.dataRemaining) usage.push('已用 ' + entry.dataUsed);
    if (entry.dataTotal && caption !== '总量') usage.push('共 ' + entry.dataTotal);
    var scope = entry.dataScope;
    return '<div class="ko-quota"><div class="ko-quota-line"><div><b>' + escapeHTML(scope) + '</b>' +
      (entry.status ? '<span class="ko-exhausted">已用尽</span>' : '') +
      '</div><span class="ko-quota-value">' + caption + ' <strong>' + metricValue(value) + '</strong></span>' +
      sourceButton(entry.source, scope) + '</div>' +
      (ratio != null ? '<progress aria-label="' + escapeHTML(scope) + '已用比例" value="' + ratio + '" max="1"></progress>' : '') +
      '<div class="ko-note"><span>' + escapeHTML(usage.join(' · ')) + '</span><time>' +
      escapeHTML(shortTime(entry.source)) + '</time></div></div>';
  }

  function recordMarkup(label, value, source, note, historical) {
    return '<div class="ko-record"><span>' + escapeHTML(label) + '</span><div><b>' + escapeHTML(value) + '</b>' +
      '<small' + (historical ? ' data-tone="warn"' : '') + '>' + escapeHTML(note || shortTime(source)) +
      '</small></div>' + sourceButton(source, label) + '</div>';
  }

  function billMarkup(bill) {
    if (!bill) return '';
    return recordMarkup('话费账单', bill.due ? '应付 ' + bill.due : '消费 ' + bill.charge, bill.source,
      monthTitle(bill.month) + (bill.charge && bill.due ? ' · 消费 ' + bill.charge : ''));
  }

  var fieldLabels = { balance: '话费余额', voiceRemaining: '语音余量', smsRemaining: '短信余量', planName: '套餐名称', expiry: '到期日期' };

  function renderParsed() {
    if (!state.visible) return;
    if (state.tab === 'months') { renderMonths(); return; }
    if (state.tab !== 'overview') return;
    var parsed = state.parsed || {};
    var sms = state.smsParsed || {};
    var now = monthKey(new Date());
    var latest = (sms.months || []).find(function (item) { return item.resources.length; });
    var api = state.provider === 'broadcast' && hasParsedCarrierData(state.proxyParsed) ? state.proxyParsed : null;
    var entries = latest ? latest.resources.slice() : [];
    var period = latest ? latest.key : '';
    var staleApi = false;
    if (api) {
      var field = api.dataRemaining ? 'dataRemaining' : api.dataUsed ? 'dataUsed' : 'dataTotal';
      var freshness = getResultFreshness(api, field);
      staleApi = freshness.stale;
      var apiPeriod = monthKey(parseResultDate(freshness.date));
      if (!staleApi || !entries.length || apiPeriod > period) {
        entries = [Object.assign({}, api, { source: api.fieldSources[field], status: '', dataScope: '广电接口汇总' })];
        period = apiPeriod;
      }
    }
    var staleCount = entries.filter(function (item) {
      return item.source.kind === 'sms' && state.repliesError ||
        getResultFreshness({ fieldSources: { entry: item.source }, proxyStale: staleApi }, 'entry').stale;
    }).length;
    var historical = staleCount > 0;
    var hint = !entries.length ? '' : !period ? '时间未知' : period !== now ? '历史记录 · 非本月余量' :
      staleCount === entries.length ? '历史记录' : historical ? '部分为历史记录' : '最近回执';
    if (entries.length && entries[0].source.kind === 'proxy' && !historical) hint = api.proxyCached ? '接口缓存' : '官方接口';
    var loading = !state.repliesLoaded && !state.repliesError && (state.repliesBusy || state.refreshBusy);
    var missing = loading ? '正在读取官方短信…' : state.repliesError ? '未能读取官方短信' : '暂无官方流量记录';
    var left = document.getElementById('kano-operator-parsed');
    stableMarkup(left, JSON.stringify([entries, period, hint, missing, state.repliesError]), function () {
      var status = '<span' + (historical ? ' data-tone="warn"' : '') + '>' + escapeHTML(hint) + '</span>';
      return heading('layers', (period ? monthTitle(period) + ' · ' : '') + '官方流量', status) +
        (entries.length ? entries.map(trafficMarkup).join('') : '<p class="ko-empty-note">' + escapeHTML(missing) + '</p>') +
        (entries.length && period && period < now && !state.repliesError ? '<p class="ko-small ko-muted">本月尚无新的流量记录</p>' : '');
    });
    var fields = [];
    Object.keys(fieldLabels).forEach(function (key) {
      var source = parsed.fieldSources && parsed.fieldSources[key];
      if (!parsed[key] || !source || source.kind === 'proxy') return;
      var old = ['planName', 'expiry'].indexOf(key) === -1 && getResultFreshness(parsed, key).stale;
      var note = key === 'planName' && parsed.planEffectiveDate ? parsed.planEffectiveDate + ' 生效' :
        (old ? '历史 · ' : '') + shortTime(source);
      fields.push([fieldLabels[key], parsed[key], source, note, old]);
    });
    var account = document.getElementById('kano-operator-plan');
    stableMarkup(account, JSON.stringify([fields, sms.bill, loading]), function () {
      return heading('wallet', '话费与套餐') + fields.map(function (args) { return recordMarkup.apply(null, args); }).join('') +
        billMarkup(sms.bill) + (fields.length || sms.bill ? '' : '<p class="ko-empty-note">' + (loading ? '正在读取…' : '暂无话费或套餐记录') + '</p>');
    });
    renderResources();
  }

  function renderResources() {
    var box = document.getElementById('kano-operator-resources');
    if (!box) return;
    var details = state.parsed && state.parsed.details || [];
    var stale = details.length && getResultFreshness(state.proxyParsed, 'dataRemaining').stale;
    box.hidden = !details.length;
    stableMarkup(box, JSON.stringify([details, stale]), function () {
      return heading('layers', '接口资源明细', stale ? '<span data-tone="warn">历史缓存</span>' : '') + '<div class="ko-resource-table">' + details.map(function (row) {
        return '<div><b>' + escapeHTML(clean(row.name) || '流量资源') + '</b><span>' + escapeHTML(row.balance_gb != null ? formatGigabytes(row.balance_gb) : (row.remaining_gb != null ? formatGigabytes(row.remaining_gb) : '--')) + '</span><small>' + escapeHTML(clean(row.end)) + '</small></div>';
      }).join('') + '</div>';
    });
  }

  function comparisonGroups(months) {
    var groups = new Map();
    months.forEach(function (month) {
      if (!month.key) return;
      month.usageReports.forEach(function (entry) {
        if (!entry.dataUsed) return;
        var key = entry.dataScope;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push({ key: month.key, label: shortTime(entry.source).slice(0, 10),
          value: entry.dataUsed, amount: dataInMB(entry.dataUsed), source: entry.source });
      });
      if (month.bill && month.bill.charge) {
        if (!groups.has('账单')) groups.set('账单', []);
        groups.get('账单').push({ key: month.key, label: month.key, value: month.bill.charge,
          amount: parseFloat(month.bill.charge), due: month.bill.due, source: month.bill.source });
      }
    });
    groups.forEach(function (rows, key) { if (rows.length < 2) groups.delete(key); });
    return groups;
  }

  function renderComparison(months, month) {
    var box = document.getElementById('ko-comparison');
    if (!box) return;
    var groups = comparisonGroups(months);
    box.hidden = !groups.size;
    if (box.hidden) return;
    var selected = state.comparison;
    if (!groups.has(selected)) {
      var match = month.resources.find(function (entry) { return groups.has(entry.dataScope); });
      selected = match ? match.dataScope : groups.has('账单') ? '账单' : groups.keys().next().value;
    }
    var modes = Array.from(groups.keys());
    var select = document.getElementById('ko-compare-type');
    stableMarkup(select, JSON.stringify(modes), function () {
      return modes.map(function (key) { return '<option value="' + escapeHTML(key) + '">' + escapeHTML(key === '账单' ? '话费账单' : key + '已用量') + '</option>'; }).join('');
    });
    select.value = selected;
    var billing = selected === '账单';
    var rows = groups.get(selected);
    var active = Math.max(0, rows.findIndex(function (row) { return row.key === month.key; }));
    var start = Math.max(0, Math.min(active - 2, rows.length - 6));
    var visible = rows.slice(start, start + 6);
    var peak = Math.max.apply(null, visible.map(function (row) { return row.amount; })) || 1;
    var region = document.getElementById('ko-trend-data');
    stableMarkup(region, JSON.stringify([month.key, selected, visible, peak]), function () {
      return '<div class="ko-legend"><span>' + (billing ? '账期' : '用量截至日') + '</span><span>' +
        (billing ? '消费金额' : '当时已用量') + '</span>' + (billing ? '<span>实际应付</span>' : '') + '</div>' +
        visible.map(function (row) {
          var text = monthTitle(row.key) + (billing ? '消费 ' : '已用 ') + row.value + (row.due ? '，应付 ' + row.due : '');
          return '<div class="ko-trend-item"><button type="button" class="ko-trend-row' + (billing ? ' ko-billing' : '') +
            '" aria-label="查看' + escapeHTML(text) + '" data-month-key="' + row.key + '" aria-current="' + (row.key === month.key) + '">' +
            '<time>' + escapeHTML(row.label) + '</time><span class="ko-track"><i style="width:' + (row.amount / peak * 100).toFixed(2) +
            '%"></i></span><strong>' + escapeHTML(row.value) + '</strong>' +
            (billing ? '<span>' + escapeHTML(row.due || '未列出') + '</span>' : '') + '</button>' +
            sourceButton(row.source, monthTitle(row.key) + selected) + '</div>';
        }).join('') + (billing ? '' : '<p class="ko-small ko-muted">按各月最后一条明确用量对比，不代表整月结算。</p>');
    });
  }

  function renderMonths() {
    var months = state.smsParsed.months || [];
    var panel = document.getElementById('kano-operator-month-data');
    var toolbar = document.getElementById('kano-operator-month-toolbar');
    if (!panel || !toolbar) return;
    toolbar.hidden = !months.length;
    var comparison = document.getElementById('ko-comparison');
    if (comparison) comparison.hidden = !months.length;
    if (!months.length) {
      stableMarkup(panel, 'empty:' + state.repliesBusy, function () {
        return '<p class="kano-operator-empty">' + (state.repliesBusy ? '正在读取官方短信…' : '暂无可按月归档的官方回执') + '</p>';
      });
      return;
    }
    var index = months.findIndex(function (item) { return item.key === state.month; });
    if (index < 0) index = 0;
    var month = months[index];
    var select = document.getElementById('kano-operator-month');
    stableMarkup(select, months.map(function (item) { return item.key; }).join(','), function () {
      return months.map(function (item) { return '<option value="' + item.key + '">' + monthTitle(item.key) + '</option>'; }).join('');
    });
    select.value = month.key;
    toolbar.querySelector('[data-operator-action="older"]').disabled = index === months.length - 1;
    toolbar.querySelector('[data-operator-action="newer"]').disabled = index === 0;
    renderComparison(months, month);
    if (comparison) panel.parentElement.classList.toggle('has-comparison', !comparison.hidden);
    stableMarkup(panel, JSON.stringify(month), function () {
      var records = Object.keys(fieldLabels).map(function (key) {
        var field = month.fields[key];
        return field ? recordMarkup(fieldLabels[key], field.value, field.source) : '';
      }).join('') + billMarkup(month.bill);
      return '<div class="ko-split"><section class="ko-section">' + heading('layers', '流量记录', '<span>各类资源最后一次回执</span>') +
        (month.resources.map(trafficMarkup).join('') || '<p class="ko-empty-note">当月无流量回执</p>') +
        '</section><section class="ko-section">' + heading('receipt-text', '账单与账户') +
        (records || '<p class="ko-empty-note">当月无话费或套餐回执</p>') + '</section></div>';
    });
  }

  function getFilteredReplies() {
    var keyword = clean(state.replySearch).toLowerCase();
    return state.replies.filter(function (reply) {
      if (state.sourceId) return reply.id === state.sourceId;
      var categories = inspectReply(reply).categories;
      var matched = state.replyFilter === 'all' || categories.some(function (category) {
        return state.replyFilter === 'results' && ['traffic', 'balance', 'plan', 'bill'].indexOf(category) !== -1 ||
          state.replyFilter === 'service' && ['menu', 'rejected', 'outgoing'].indexOf(category) !== -1 ||
          state.replyFilter === category;
      });
      return matched && (!keyword || (safeReplyContent(reply) + ' ' + reply.number + ' ' + reply.date).toLowerCase().indexOf(keyword) !== -1);
    });
  }

  function renderReplies() {
    var box = document.getElementById('kano-operator-replies');
    if (!box) return;
    var toolbar = document.getElementById('ko-reply-toolbar');
    var sourceBar = document.getElementById('ko-source-bar');
    if (toolbar) toolbar.hidden = !!state.sourceId;
    if (sourceBar) sourceBar.hidden = !state.sourceId;
    var categories = { traffic: '流量', balance: '余额', plan: '套餐', bill: '账单', rejected: '无效指令', menu: '服务菜单', verification: '安全验证', outgoing: '已发指令', notice: '通知' };
    var filtered = getFilteredReplies();
    var list = filtered.slice(0, state.replyLimit);
    setOperatorText('kano-operator-reply-count', filtered.length + ' 条');
    var more = document.getElementById('kano-operator-more');
    if (more) more.hidden = list.length >= filtered.length;
    if (!list.length) {
      stableMarkup(box, 'empty:' + state.replyFilter + ':' + state.replySearch + ':' + state.repliesBusy, function () {
        return '<div class="kano-operator-empty">' + (state.replies.length ? '没有匹配的回执' : state.repliesBusy ? '正在读取官方回执' : '暂无官方回执') + '</div>';
      });
      return;
    }
    box._koSignature = null;
    var existing = new Map(Array.prototype.slice.call(box.children).map(function (row) { return [row.dataset.replyId, row]; }));
    var kept = new Set();
    var cursor = box.firstElementChild;
    list.forEach(function (reply, index) {
      var key = reply.id || 'row-' + index;
      var row = existing.get(key);
      if (!row) { row = document.createElement('article'); row.dataset.replyId = key; row.className = 'kano-operator-reply'; }
      var category = classifyReplyCategory(reply);
      var content = safeReplyContent(reply);
      stableMarkup(row, JSON.stringify([reply.id, reply.date, reply.number, content, category]), function () {
        var copy = category === 'verification' ? '' : '<button type="button" class="kano-operator-icon-btn" title="复制回执" aria-label="复制回执" data-operator-copy-reply="' + escapeHTML(reply.id) + '">' + operatorIcon('copy') + '</button>';
        return '<div class="kano-operator-reply-head"><div><b>' + escapeHTML(reply.number) + '</b><span class="ko-reply-kind">' + categories[category] + '</span></div><time>' + escapeHTML(reply.date) + '</time>' + copy + '</div>' +
          '<div class="kano-operator-reply-body">' + escapeHTML(content || '--') + '</div>';
      });
      if (row !== cursor) box.insertBefore(row, cursor);
      cursor = row.nextElementSibling;
      kept.add(row);
    });
    Array.prototype.slice.call(box.children).forEach(function (row) { if (!kept.has(row)) row.remove(); });
  }

  function renderConnectionSettings() {
    if (!state.visible || state.tab !== 'settings') return;
    var section = document.getElementById('ko-broadcast');
    if (section) section.hidden = state.provider !== 'broadcast';
    var saved = getBroadcastApiUrl();
    var input = document.getElementById('kano-operator-api-url');
    var dirty = !!input && clean(input.value) !== saved;
    var save = document.getElementById('kano-operator-api-save');
    if (save) save.disabled = !dirty || state.provider !== 'broadcast';
    var revert = document.getElementById('kano-operator-api-revert');
    if (revert) revert.hidden = !dirty;
    var actions = document.getElementById('kano-operator-api-actions');
    if (actions) actions.hidden = !saved || dirty;
    setOperatorText('kano-operator-api-frequency', saved ? '每 5 分钟同步' : '可选');
    var status = dirty ? (clean(input.value) ? '新地址尚未保存' : '保存后将停用接口，仅同步官方短信') :
      state.proxyBusy ? '正在连接查询服务' : !saved ? '当前仅同步官方短信' :
      state.proxyError ? state.proxyError : state.proxyAuthorizationRequired ? '需要更新服务授权' :
      state.proxyParsed.replyKind === 'proxy' ? (state.proxyStale ? '接口可达，返回历史缓存' : '查询服务已连接') : '已配置，等待读取';
    setOperatorText('kano-operator-api-status', status);
    var el = document.getElementById('kano-operator-api-status');
    if (el) el.dataset.tone = dirty ? 'warn' : state.proxyError || state.proxyAuthorizationRequired ? 'error' : '';
    var test = document.getElementById('kano-operator-api-test');
    if (test) test.disabled = state.provider !== 'broadcast' || !saved || dirty || state.proxyBusy;
    var auth = document.getElementById('kano-operator-api-auth');
    if (auth) auth.disabled = state.provider !== 'broadcast' || !saved || dirty;
    setOperatorText('kano-operator-channel-status', state.provider === 'broadcast' ? '广电暂无已验证的余量查询短信指令' : '发送查询短信前需确认号码和内容');
    setOperatorText('kano-operator-read-state', state.repliesError || state.lastReadAt || '等待读取');
    var readState = document.getElementById('kano-operator-read-state');
    if (readState) readState.dataset.tone = state.repliesError ? 'error' : '';
    setOperatorText('kano-operator-network-error', state.snapshotError ? '部分网络字段未能更新：' + state.snapshotError : '');
  }

  function updateHeader() {
    var provider = PROVIDERS[state.provider] || PROVIDERS.unknown;
    var data = state.snapshot;
    var loading = state.provider === 'unknown' && (state.refreshBusy || !state.lastSnapshotMs && !state.snapshotError);
    setOperatorText('kano-operator-title', loading ? '正在识别运营商' : provider.name);
    var connection = normalizeConnection(data.ppp_status).replace(/^IPv[46](?: \/ IPv6)? /, '');
    var sub = [normalizeNetworkType(data.network_type), connection, maskIdentifier(data.msisdn, 4)]
      .filter(function (value) { return value && value !== '--' && value !== '未知状态'; });
    setOperatorText('kano-operator-subtitle', sub.join(' · ') || (loading ? '读取 SIM 信息' : 'SIM 与官方记录'));
    var detected = PROVIDERS[detectOperator(data)] || PROVIDERS.unknown;
    setOperatorText('kano-operator-detection', getProviderOverride() ? '设备识别：' + detected.shortName : '');
    var source = state.provider === 'broadcast' && getBroadcastApiUrl() ? '短信 + 广电接口' : '官方短信';
    setOperatorText('kano-operator-source-mode', source);
  }

  function renderAll() {
    if (!state.visible) return;
    updateHeader();
    renderQueryActions();
    if (state.tab === 'overview') renderDevice();
    if (state.tab === 'months' || state.tab === 'overview') renderParsed();
    if (state.tab === 'replies') renderReplies();
    if (state.tab === 'settings') {
      renderProviderSelector();
      renderIdentity();
      renderConnectionSettings();
    }
  }

  function selectSnapshot(snapshot) {
    state.snapshot = snapshot;
    var provider = getProviderOverride() || detectOperator(snapshot);
    if (provider !== state.provider) {
      resetOperatorResults();
      state.provider = provider;
      return true;
    }
    return false;
  }

  function syncRecords(manual) {
    var jobs = [readReplies(false)];
    if (state.provider === 'broadcast' && getBroadcastApiUrl()) jobs.push(queryBroadcastApi(manual));
    return Promise.all(jobs);
  }

  async function refresh(manual) {
    if (state.refreshBusy || state.busy || state.destroyed) return state.snapshot;
    var request = ++state.refreshRequest;
    state.refreshBusy = true;
    var cached = cachedSnapshot();
    if (state.provider === 'unknown' && (getProviderOverride() || detectOperator(cached) !== 'unknown')) selectSnapshot(cached);
    var generation = state.generation;
    setStatus('正在同步运营商信息', 'loading');
    renderAll();
    var records = state.provider === 'unknown' ? null : syncRecords(!!manual);
    try {
      var snapshot = await readSnapshot();
      if (request !== state.refreshRequest || generation !== state.generation) return state.snapshot;
      var changed = selectSnapshot(snapshot);
      state.lastSnapshotMs = Date.now();
      renderAll();
      if (changed || !records) records = syncRecords(!!manual);
      await records;
      return snapshot;
    } catch (error) {
      if (request !== state.refreshRequest) return state.snapshot;
      if (manual && error.code === 'AUTH_REQUIRED') showNativeLogin();
      state.snapshotError = error.message || '网络状态未能更新';
      if (records) await records;
      if (!records && manual) toast(state.snapshotError, 'red');
      throw error;
    } finally {
      if (request === state.refreshRequest) {
        state.refreshBusy = false;
        syncStatus();
        renderAll();
      }
    }
  }

  function setOperatorTab(tab) {
    if (tab !== 'settings') maskSettingsIdentifiers();
    state.tab = Object.keys(TABS).indexOf(tab) !== -1 ? tab : 'overview';
    Array.prototype.slice.call(document.querySelectorAll('#' + MODAL_ID + ' [data-operator-tab]')).forEach(function (button) {
      var active = button.dataset.operatorTab === state.tab;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-selected', String(active));
      button.tabIndex = active ? 0 : -1;
    });
    Array.prototype.slice.call(document.querySelectorAll('#' + MODAL_ID + ' [data-operator-page]')).forEach(function (page) {
      page.hidden = page.dataset.operatorPage !== state.tab;
    });
    renderAll();
  }

  function resetOperatorResults() {
    state.generation++;
    state.repliesRequest++;
    state.proxyRequest++;
    state.replies = [];
    state.parsed = {};
    state.smsParsed = {};
    state.proxyParsed = {};
    state.proxyError = '';
    state.proxySourceUrl = '';
    state.proxyStale = false;
    state.proxyAuthorizationRequired = false;
    state.repliesLoaded = false;
    state.repliesBusy = false;
    state.proxyBusy = false;
    state.lastReadAt = '';
    state.fullReadMs = 0;
    state.lastReadMs = 0;
    state.month = '';
    state.comparison = '';
    state.sourceId = '';
    state.sourceOrigin = null;
    state.replySearch = '';
    state.replyFilter = 'results';
    var search = document.getElementById('kano-operator-reply-search');
    var filter = document.getElementById('kano-operator-reply-filter');
    if (search) search.value = '';
    if (filter) filter.value = state.replyFilter;
    state.repliesError = '';
    state.replyLimit = 30;
    state.pendingQuery = null;
    stopReplyPolling();
    stopBroadcastPolling();
  }

  function changeProvider(value) {
    if (state.busy || value !== 'auto' && !PROVIDERS[value]) return;
    maskSettingsIdentifiers();
    setProviderOverride(value);
    state.refreshRequest++;
    state.refreshBusy = false;
    resetOperatorResults();
    state.provider = value === 'auto' ? detectOperator(state.snapshot) : value;
    renderAll();
    if (state.provider === 'unknown') refresh(false).catch(function () {});
    else syncRecords(false);
  }

  async function copyOperatorText(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(text);
      else {
        var area = document.createElement('textarea');
        area.value = text;
        area.style.cssText = 'position:fixed;opacity:0;pointer-events:none';
        document.getElementById(MODAL_ID).appendChild(area);
        area.select();
        var copied = document.execCommand('copy');
        area.remove();
        if (!copied) throw new Error('复制失败');
      }
      toast('已复制', 'green');
    } catch (error) { toast('复制失败，请手动选择内容', 'red'); }
  }

  async function openCommunication(mode) {
    var provider = PROVIDERS[state.provider] || PROVIDERS.unknown;
    if (!window.KanoPhoneSMS || typeof window.KanoPhoneSMS.open !== 'function') {
      setStatus('请先启用电话与短信插件', 'error');
      return;
    }
    close();
    await window.KanoPhoneSMS.open();
    if (mode === 'sms') {
      var tab = document.getElementById('kn_ps_tab_sms');
      if (tab) tab.click();
    } else {
      var input = document.getElementById('kn_phone_number');
      if (input) { input.value = provider.service; input.dispatchEvent(new Event('input', { bubbles: true })); input.focus(); }
    }
  }

  function showReplySource(id) {
    if (!state.replies.some(function (reply) { return reply.id === id; })) {
      setStatus('此回执已不在设备记录中', 'idle');
      return;
    }
    var scroll = document.querySelector('#ko-replies .ko-replies-scroll');
    state.sourceOrigin = { tab: state.tab, focus: document.activeElement, scroll: scroll ? scroll.scrollTop : 0 };
    state.sourceId = id;
    setOperatorTab('replies');
    if (scroll) scroll.scrollTop = 0;
    var button = document.querySelector('#ko-source-bar [data-operator-action="back"]');
    if (button) button.focus();
  }

  function leaveSource(back) {
    var origin = state.sourceOrigin;
    state.sourceId = '';
    state.sourceOrigin = null;
    if (!origin) return;
    if (back) setOperatorTab(origin.tab);
    renderReplies();
    if (back && origin.focus && origin.focus.isConnected) origin.focus.focus({ preventScroll: true });
    var scroll = document.querySelector('#ko-replies .ko-replies-scroll');
    if (scroll) {
      scroll.scrollTop = origin.scroll;
    }
  }

  function filterReplies() {
    state.replyLimit = 30;
    renderReplies();
    var scroll = document.querySelector('#ko-replies .ko-replies-scroll');
    if (scroll) scroll.scrollTop = 0;
  }

  function selectMonth(key, step) {
    var list = state.smsParsed.months || [];
    var index = Math.max(0, list.findIndex(function (item) { return item.key === state.month; }));
    var item = step ? list[index + step] : list.find(function (month) { return month.key === key; });
    if (!item) return;
    state.month = item.key;
    renderMonths();
    var page = document.getElementById('ko-months');
    if (page) page.scrollTop = 0;
  }

  function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      ~root~{--ko-bg:rgba(25,28,33,.98);--ko-field:rgba(255,255,255,.045);--ko-border:rgba(255,255,255,.11);--ko-text:#eef0f3;--ko-muted:#9ca4af;--ko-green:#74d2a3;--ko-blue:#8bb8ff;--ko-warn:#e6bd6c;--ko-red:#ff959e;position:fixed!important;inset:0!important;z-index:999999!important;display:none;align-items:center;justify-content:center;padding:20px!important;background:rgba(0,0,0,.44)!important;backdrop-filter:blur(8px);color:var(--ko-text);font:400 13px/1.5 system-ui,-apple-system,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;text-align:left}
      .kn-theme-light ~root~{--ko-bg:rgba(250,252,254,.98);--ko-field:rgba(30,38,48,.035);--ko-border:rgba(30,38,48,.13);--ko-text:#242a32;--ko-muted:#67717e;--ko-green:#1c784d;--ko-blue:#235eb2;--ko-warn:#8a610d;--ko-red:#b52b39}
      ~root~.show{display:flex!important}
      ~root~ *,~root~ *::before,~root~ *::after{box-sizing:border-box;letter-spacing:0;text-shadow:none!important}
      ~root~ [hidden]{display:none!important}
      ~root~ button,~root~ input,~root~ select,~root~ textarea{font:inherit;color:inherit;margin:0;min-width:0;box-shadow:none!important}
      ~root~ button{background:transparent!important;color:inherit!important;border:1px solid var(--ko-border);border-color:var(--ko-border)!important;border-radius:6px!important;cursor:pointer;transform:none!important}
      ~root~ button:disabled{opacity:.45;cursor:default}
      ~root~ button:hover:not(:disabled){background:var(--ko-field)!important}
      ~root~ :focus-visible{outline:2px solid var(--ko-blue);outline-offset:2px}
      ~root~ svg{width:17px;height:17px;display:block;flex:0 0 auto;pointer-events:none}
      ~root~{--ko-pad:24px;font-variant-numeric:tabular-nums}
      ~root~ .kano-operator-panel{width:min(960px,100%);height:min(666px,calc(100dvh - 40px));max-height:calc(100dvh - 40px);display:flex;flex-direction:column;min-height:0;overflow:hidden;background:var(--ko-bg);border:1px solid var(--ko-border);border-radius:8px;box-shadow:0 18px 70px rgba(0,0,0,.35)}
      ~root~ .kano-operator-head,~root~ .ko-brand,~root~ .ko-actions,~root~ .ko-section-heading,~root~ h3,~root~ .ko-month-toolbar,~root~ #ko-source-bar{display:flex;align-items:center;min-width:0;gap:8px}
      ~root~ .kano-operator-head{justify-content:space-between;padding:17px var(--ko-pad) 7px;flex:none}
      ~root~ .ko-brand{gap:12px}
      ~root~ .ko-brand>svg{width:32px;height:32px;color:var(--ko-green)}
      ~root~ h2,~root~ h3,~root~ p{margin:0;color:inherit}
      ~root~ .kano-operator-head h2{font-size:19px;font-weight:650;line-height:1.35}
      ~root~ .kano-operator-head p{font-size:12px;color:var(--ko-muted);margin-top:3px;line-height:1.45;overflow-wrap:anywhere}
      ~root~ .ko-actions{flex-wrap:wrap}
      ~root~ .kano-operator-head .ko-actions{flex-wrap:nowrap;flex:none}
      ~root~ .kano-operator-icon-btn,~root~ .ko-button,~root~ .ko-source-link{display:inline-flex;align-items:center;justify-content:center;gap:7px;height:36px;padding:7px 12px;line-height:1.3;font-size:13px;white-space:nowrap}
      ~root~ .kano-operator-icon-btn{width:36px;flex:none;padding:7px}
      ~root~ .ko-button.primary{background:var(--ko-green)!important;border-color:transparent!important;color:#10291e!important}
      .kn-theme-light ~root~ .ko-button.primary{color:#fff!important}
      ~root~ input:not([type="checkbox"]),~root~ select{width:100%;height:36px;padding:7px 10px;border:1px solid var(--ko-border);border-radius:6px;background:var(--ko-field)!important;color:var(--ko-text)!important;border-color:var(--ko-border)!important;outline:none;font-size:13px}
      ~root~ input::placeholder{color:var(--ko-muted);opacity:.9}
      ~root~ input:focus,~root~ select:focus{border-color:var(--ko-blue)!important}
      ~root~ select option{background:var(--ko-bg);color:var(--ko-text)}
      ~root~ .ko-tabs{display:flex;gap:28px;padding:0 var(--ko-pad);border-bottom:1px solid var(--ko-border);min-height:44px;flex:none}
      ~root~ .ko-tabs button{border:0;border-bottom:2px solid transparent;border-color:transparent!important;border-radius:0!important;padding:10px 1px;color:var(--ko-muted)!important;font-size:14px;font-weight:550;white-space:nowrap}
      ~root~ .ko-tabs button.is-active{border-bottom-color:var(--ko-green)!important;color:var(--ko-text)!important}
      ~root~ .kano-operator-body{flex:1;min-height:0;overflow:hidden}
      ~root~ [data-operator-page]{height:100%;min-height:0;overflow-y:auto;overscroll-behavior:contain}
      ~root~ #ko-overview,~root~ #ko-replies{display:flex;flex-direction:column}
      ~root~ .ko-section{padding:17px var(--ko-pad);min-width:0;flex:none}
      ~root~ h3{font-size:14px;font-weight:620;line-height:1.5}
      ~root~ h3 svg{width:16px;height:16px;color:var(--ko-green)}
      ~root~ .ko-section-heading{justify-content:space-between;flex-wrap:wrap;margin-bottom:10px;row-gap:3px}
      ~root~ .ko-section-heading>span,~root~ .ko-month-toolbar>span,~root~ .ko-muted,~root~ .ko-radio,~root~ .ko-note,~root~ .ko-empty-note,~root~ .ko-record small,~root~ .ko-kv>span,~root~ .ko-kv>label{color:var(--ko-muted)}
      ~root~ .ko-section-heading>span,~root~ .ko-month-toolbar>span,~root~ .ko-small,~root~ .ko-note,~root~ .ko-record small{font-size:12px;line-height:1.5}
      ~root~ [data-tone="warn"],~root~ .ko-exhausted{color:var(--ko-warn)!important}
      ~root~ [data-tone="error"]{color:var(--ko-red)!important}
      ~root~ .ko-small{margin:8px 0 0;overflow-wrap:anywhere}
      ~root~ .ko-small:empty{display:none}
      ~root~ .ko-empty-note{padding:15px 0;font-size:13px}
      ~root~ #kano-operator-device{border-bottom:1px solid var(--ko-border);background:var(--ko-field);padding-block:16px}
      ~root~ .ko-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));row-gap:13px}
      ~root~ .ko-stat{padding-left:var(--ko-pad);border-left:1px solid var(--ko-border);min-width:0}
      ~root~ .ko-stat:first-child{padding-left:0;border:0}
      ~root~ .ko-stat>span{font-size:12px;display:flex;align-items:center;gap:6px;color:var(--ko-muted)}
      ~root~ .ko-stat svg{width:15px;height:15px}
      ~root~ .ko-stat strong{display:block;margin-top:4px;font-size:25px;font-weight:620;line-height:1.32;overflow-wrap:anywhere}
      ~root~ strong small{font-size:13px;font-weight:500;padding-left:4px;white-space:nowrap}
      ~root~ .ko-rx svg,~root~ .ko-month svg{color:var(--ko-green)}
      ~root~ .ko-tx svg,~root~ .ko-today svg{color:var(--ko-blue)}
      ~root~ .ko-radio{display:flex;align-items:center;flex-wrap:wrap;gap:6px 18px;font-size:12px;margin-top:14px}
      ~root~ .ko-radio b{font-weight:550;color:var(--ko-text)}
      ~root~ .ko-radio>span{white-space:nowrap}
      ~root~ #ko-stat-radio{white-space:normal}
      ~root~ .ko-radio .ko-button{height:28px;padding:3px 6px;border:0;color:var(--ko-blue)!important;margin-left:auto;font-size:12px}
      ~root~ .ko-split{display:grid;grid-template-columns:minmax(0,1.14fr) minmax(0,1fr);min-width:0}
      ~root~ #ko-overview>.ko-split{flex:1 0 auto}
      ~root~ .ko-split>.ko-section+section{border-left:1px solid var(--ko-border)}
      ~root~ .ko-source-link{width:30px;height:30px;padding:4px;border:0;color:var(--ko-muted)!important}
      ~root~ .ko-source-link svg{width:16px;height:16px}
      ~root~ .ko-source-link:hover{color:var(--ko-green)!important}
      ~root~ .ko-quota{padding:4px 0 12px}
      ~root~ .ko-quota+.ko-quota{border-top:1px solid var(--ko-border);padding-top:12px}
      ~root~ .ko-quota-line,~root~ .ko-record{display:flex;align-items:center;gap:8px;min-width:0}
      ~root~ .ko-quota-line>div{display:flex;align-items:center;flex-wrap:wrap;gap:5px}
      ~root~ .ko-quota-line b,~root~ .ko-record b,~root~ .ko-kv>b{font-weight:550}
      ~root~ .ko-exhausted{font-size:11px}
      ~root~ .ko-quota-value{margin-left:auto;color:var(--ko-muted);text-align:right;font-size:12px;overflow-wrap:anywhere}
      ~root~ .ko-quota-value strong{font-size:19px;font-weight:620;color:var(--ko-text)}
      ~root~ .ko-note{display:flex;justify-content:space-between;flex-wrap:wrap;gap:4px 10px;margin-top:6px}
      ~root~ progress{display:block;width:100%;height:6px;border:0;margin:9px 0;border-radius:4px;background:var(--ko-border);color:var(--ko-green);appearance:none;overflow:hidden}
      ~root~ progress::-webkit-progress-bar{background:transparent}
      ~root~ progress::-webkit-progress-value{background:var(--ko-green);border-radius:4px}
      ~root~ progress::-moz-progress-bar{background:var(--ko-green);border-radius:4px}
      ~root~ .ko-record{padding:10px 0}
      ~root~ .ko-record+.ko-record{border-top:1px solid var(--ko-border)}
      ~root~ .ko-record>span{color:var(--ko-muted);flex:none}
      ~root~ .ko-record>div{flex:1;text-align:right;min-width:0;overflow-wrap:anywhere}
      ~root~ .ko-record b{font-size:14px}
      ~root~ .ko-record small{display:block;margin-top:2px}
      ~root~ .ko-channel{padding:13px var(--ko-pad);border-top:1px solid var(--ko-border)}
      ~root~ .ko-month-toolbar,~root~ #ko-source-bar{padding:13px var(--ko-pad);border-bottom:1px solid var(--ko-border);flex:none}
      ~root~ .ko-month-toolbar select{width:152px}
      ~root~ .ko-month-toolbar>span,~root~ #ko-source-bar button:last-child{margin-left:auto}
      ~root~ .ko-trend{border-top:1px solid var(--ko-border)}
      ~root~ .ko-trend select{width:auto;max-width:56%;height:32px;padding:4px 9px}
      ~root~ .ko-legend{display:flex;gap:12px;color:var(--ko-muted);font-size:11px;padding:0 38px 5px 4px}
      ~root~ .ko-legend span:nth-child(2){margin-left:auto}
      ~root~ .ko-legend span:nth-child(3){width:88px;text-align:right}
      ~root~ .ko-trend-item{display:flex;align-items:center;gap:4px}
      ~root~ .ko-trend-row{display:grid;grid-template-columns:92px minmax(0,1fr) 145px;align-items:center;text-align:left;flex:1;min-width:0;padding:7px 4px;border:0;gap:12px;font-size:12px}
      ~root~ .ko-trend-row.ko-billing{grid-template-columns:72px minmax(0,1fr) 92px 88px}
      ~root~ .ko-trend-row strong,~root~ .ko-trend-row.ko-billing span:last-child{text-align:right;font-weight:500;overflow-wrap:anywhere}
      ~root~ .ko-track{display:block;background:var(--ko-field)}
      ~root~ .ko-track,~root~ .ko-track i{height:8px;border-radius:3px}
      ~root~ .ko-track i{display:block;background:var(--ko-blue);opacity:.75}
      ~root~ .ko-trend-row[aria-current="true"] .ko-track i{background:var(--ko-green);opacity:1}
      ~root~ .ko-trend-row[aria-current="true"] time{color:var(--ko-green)}
      @media(min-width:840px){
        ~root~ .ko-month-content.has-comparison{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.08fr);min-height:calc(100% - 63px)}
        ~root~ .has-comparison .ko-split{display:block}
        ~root~ .has-comparison .ko-split>.ko-section+section{border-left:0;border-top:1px solid var(--ko-border)}
        ~root~ .has-comparison .ko-trend{border-top:none;border-left:1px solid var(--ko-border)}
        ~root~ .ko-trend-item{min-height:41px}
        ~root~ .ko-trend-row{grid-template-columns:76px minmax(0,1fr) 114px;gap:8px}
        ~root~ .ko-trend-row.ko-billing{grid-template-columns:57px minmax(0,1fr) 68px 68px}
        ~root~ .ko-legend{gap:8px}
        ~root~ .ko-legend span:nth-child(3){width:68px}
      }
      ~root~ .ko-kv{display:grid;grid-template-columns:92px minmax(0,1fr);align-items:center;gap:12px;padding:9px 0;border-bottom:1px solid var(--ko-border);font-size:13px;min-height:36px}
      ~root~ .ko-kv>b{text-align:right;overflow-wrap:anywhere}
      ~root~ .ko-kv select{width:150px;max-width:100%;justify-self:end}
      ~root~ .ko-reply-toolbar{display:grid;grid-template-columns:minmax(0,1fr) 138px auto;gap:10px;align-items:center;padding:12px var(--ko-pad);border-bottom:1px solid var(--ko-border);flex:none}
      ~root~ #kano-operator-reply-count{font-size:12px;color:var(--ko-muted);white-space:nowrap}
      ~root~ .ko-replies-scroll{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:0 var(--ko-pad) 14px;scrollbar-gutter:stable}
      ~root~ .kano-operator-reply{padding:14px 0;border-bottom:1px solid var(--ko-border);margin:0;min-width:0}
      ~root~ .kano-operator-reply-head{display:flex;align-items:center;gap:8px;margin-bottom:8px}
      ~root~ .kano-operator-reply-head>div{display:flex;align-items:center;gap:8px;min-width:0}
      ~root~ .kano-operator-reply-head b{font-size:12px;font-weight:600;overflow-wrap:anywhere}
      ~root~ .ko-reply-kind{font-size:10px;color:var(--ko-green);white-space:nowrap}
      ~root~ .kano-operator-reply-head time{font-size:10px;color:var(--ko-muted);margin-left:auto;white-space:nowrap}
      ~root~ .kano-operator-reply-head .kano-operator-icon-btn{width:28px;height:28px;flex-basis:28px;border:0}
      ~root~ .kano-operator-reply-head .kano-operator-icon-btn svg{width:15px;height:15px}
      ~root~ .kano-operator-reply-body{font-size:13px;line-height:1.75;white-space:pre-wrap;overflow-wrap:anywhere}
      ~root~ .kano-operator-empty{display:flex;align-items:center;justify-content:center;min-height:160px;padding:24px;color:var(--ko-muted);font-size:12px;text-align:center}
      ~root~ .ko-more{display:flex;margin:14px auto 0}
      ~root~ #ko-settings>.ko-split{min-height:100%;grid-template-columns:repeat(2,minmax(0,1fr))}
      @media(min-width:761px){
        @supports (grid-template-rows:subgrid){
          ~root~ #ko-settings>.ko-split{grid-template-rows:auto 1fr}
          ~root~ #ko-settings>.ko-split>.ko-section{display:grid;grid-row:1/3;grid-template-rows:subgrid;grid-template-columns:minmax(0,1fr)}
        }
      }
      ~root~ #ko-settings .ko-section-heading{min-height:36px;margin-bottom:4px}
      ~root~ #ko-settings .ko-section-heading>span:empty{display:none}
      ~root~ #ko-settings .ko-kv{min-height:44px;padding:5px 0}
      ~root~ #ko-settings .ko-kv select{min-width:0;height:34px}
      ~root~ #ko-settings .ko-kv:last-child{border-bottom:0}
      ~root~ .ko-settings-group{border-top:1px solid var(--ko-border);margin-top:14px;padding-top:10px}
      ~root~ .ko-api-input{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;margin-top:6px}
      ~root~ .ko-api-input input{min-width:0}
      ~root~ #kano-operator-api-form>label{font-size:12px;color:var(--ko-muted)}
      ~root~ .ko-api-feedback{display:flex;align-items:baseline;gap:8px;margin:9px 0}
      ~root~ .ko-status-line{flex:1;min-width:0;font-size:12px;line-height:1.5;color:var(--ko-muted);overflow-wrap:anywhere}
      ~root~ #kano-operator-api-revert{flex:none;padding:0 2px;font-size:12px;color:var(--ko-blue)!important;border:0;background:transparent!important}
      ~root~ .ko-check{display:flex;align-items:center;gap:7px;font-size:12px;color:var(--ko-muted);cursor:pointer;min-height:34px}
      ~root~ .ko-check input{margin:0;width:16px;height:16px;flex:0 0 16px;accent-color:var(--ko-green)}
      ~root~ .ko-resource-table>div{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;padding:9px 0;border-bottom:1px solid var(--ko-border);font-size:12px}
      ~root~ .ko-resource-table b{font-weight:500;overflow-wrap:anywhere}
      ~root~ .ko-resource-table small{grid-column:1/-1;color:var(--ko-muted);font-size:10px}
      ~root~ .kano-operator-footer{display:flex;align-items:center;gap:15px;padding:9px var(--ko-pad);border-top:1px solid var(--ko-border);min-height:37px;flex:none;font-size:11px;color:var(--ko-muted)}
      ~root~ .kano-operator-status{flex:1;min-width:0;overflow-wrap:anywhere;display:flex;gap:6px;align-items:center}
      ~root~ .kano-operator-status::before{content:"";width:6px;height:6px;flex:none;background:currentColor;border-radius:50%}
      ~root~ .kano-operator-status.success::before{background:var(--ko-green)}
      ~root~ .kano-operator-status.error{color:var(--ko-red)}
      ~root~ .kano-operator-status.loading{color:var(--ko-blue)}
      ~root~ .kano-operator-footer>span{white-space:nowrap}
      ~root~ .kano-operator-status:empty::before{display:none}
      ~root~ .kano-operator-head [aria-busy=true] svg{animation:ko-refresh 1.1s linear infinite}
      @keyframes ko-refresh{to{transform:rotate(360deg)}}
      @media(max-height:690px) and (min-width:761px){
        ~root~{padding:10px!important}
        ~root~ .kano-operator-panel{height:calc(100dvh - 20px);max-height:calc(100dvh - 20px)}
        ~root~ .ko-section,~root~ #kano-operator-device,~root~ .ko-channel{padding-block:10px}
        ~root~ .ko-section-heading,~root~ .ko-radio{margin-block:0 5px}
        ~root~ .ko-radio{margin-block:8px 0}
        ~root~ .ko-record{padding:6px 0}
        ~root~ .ko-quota,~root~ .ko-quota+.ko-quota{padding:5px 0}
      }
      @media(max-width:840px){
        ~root~{--ko-pad:16px;padding:10px!important}
        ~root~ .kano-operator-panel{height:min(760px,calc(100dvh - 20px));max-height:calc(100dvh - 20px)}
        ~root~ .ko-radio{gap:6px 12px}
        ~root~ #ko-stat-radio{flex-basis:100%;order:4}
        ~root~ .ko-stat strong{font-size:22px}
        ~root~ .ko-section-heading{row-gap:4px}
      }
      @media(max-width:760px){
        ~root~ .kano-operator-panel{height:min(922px,calc(100dvh - 20px))}
        ~root~ .ko-tabs{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px}
        ~root~ .ko-tabs button{font-size:13px}
        ~root~ .ko-split{display:block}
        ~root~ .ko-split>.ko-section+section{border-left:none;border-top:1px solid var(--ko-border)}
        ~root~ .ko-section{padding-block:14px}
        ~root~ .ko-record{padding:8px 0}
        ~root~ .ko-quota{padding:1px 0 8px}
        ~root~ .ko-quota+.ko-quota{padding-top:8px}
        ~root~ .ko-section-heading{margin-bottom:6px}
        ~root~ .ko-reply-toolbar{grid-template-columns:minmax(0,1fr) 114px auto}
        ~root~ .ko-trend-row{grid-template-columns:80px minmax(0,1fr) 115px;gap:7px}
        ~root~ .ko-legend{gap:7px}
        ~root~ .ko-legend span:nth-child(3){width:64px}
        ~root~ .ko-trend-row.ko-billing{grid-template-columns:56px minmax(0,1fr) 62px 64px}
        ~root~ .ko-kv{grid-template-columns:78px minmax(0,1fr)}
        ~root~ #ko-settings .ko-kv{min-height:36px;padding:6px 0}
        ~root~ .ko-settings-group{margin-top:10px;padding-top:8px}
        ~root~ #ko-stat-radio{flex-basis:auto;order:0}
      }
      @media(max-width:580px){
        ~root~{--ko-pad:14px;padding:6px!important}
        ~root~ .kano-operator-panel{height:calc(100dvh - 12px);max-height:calc(100dvh - 12px)}
        ~root~ .kano-operator-head{padding-block:12px 4px}
        ~root~ .ko-brand{gap:9px}
        ~root~ .ko-brand>svg{width:25px;height:25px}
        ~root~ .kano-operator-head h2{font-size:17px}
        ~root~ .kano-operator-head p{font-size:11px}
        ~root~ .ko-stats{grid-template-columns:repeat(2,minmax(0,1fr));row-gap:10px}
        ~root~ .ko-stat:nth-child(odd){padding-left:0;border:0}
        ~root~ .ko-stat strong{font-size:20px;margin-top:1px}
        ~root~ strong small{font-size:12px}
        ~root~ .ko-radio{font-size:11px;gap:5px 10px;margin-top:10px}
        ~root~ #ko-stat-radio{flex:1 1 170px;order:0}
        ~root~ .ko-radio .ko-button{padding:3px 0}
        ~root~ .ko-section,~root~ #kano-operator-device,~root~ .ko-channel{padding-block:8px}
        ~root~ #kano-operator-source-mode{display:none}
        ~root~ .ko-section-heading>span,~root~ .ko-small,~root~ .ko-note,~root~ .ko-record small{font-size:11px}
        ~root~ .ko-quota-value strong{font-size:17px}
        ~root~ .ko-record{padding:6px 0}
        ~root~ .ko-actions{gap:6px}
        ~root~ .ko-button{font-size:12px;gap:5px;padding-inline:9px}
        ~root~ .ko-reply-toolbar{grid-template-columns:minmax(0,1fr) 100px auto;gap:6px}
        ~root~ .kano-operator-reply-head{flex-wrap:wrap;gap:5px}
        ~root~ .kano-operator-reply-head time{font-size:10px}
        ~root~ .ko-trend-row{grid-template-columns:72px minmax(0,1fr) 100px;font-size:11px}
      }
      @media(max-width:365px){
        ~root~{--ko-pad:10px}
        ~root~ .ko-tabs button,~root~ .ko-stat>span,~root~ .ko-record,~root~ .ko-record b{font-size:12px}
        ~root~ .ko-brand>svg,~root~ .ko-month-toolbar>span{display:none}
        ~root~ .ko-reply-toolbar{grid-template-columns:minmax(0,1fr) 92px}
        ~root~ #kano-operator-reply-count{grid-column:1/-1}
        ~root~ .ko-button{padding-inline:6px;font-size:11px}
        ~root~ .ko-quota-line{gap:4px}
        ~root~ .ko-quota-value strong{font-size:16px}
        ~root~ .ko-radio{gap:6px;font-size:10px}
      }
      @media(prefers-reduced-motion:reduce){~root~ *{animation:none!important;transition:none!important;scroll-behavior:auto!important}}
`.split('~root~').join('#' + MODAL_ID);
    document.head.appendChild(style);
  }

  function buildModal() {
    var existing = document.getElementById(MODAL_ID);
    if (existing) existing.remove();
    var modal = document.createElement('div');
    modal.id = MODAL_ID;
    var tabs = Object.keys(TABS).map(function (tab) {
      return '<button type="button" role="tab" aria-controls="ko-' + tab + '" id="ko-tab-' + tab +
        '" data-operator-tab="' + tab + '">' + TABS[tab] + '</button>';
    }).join('');
    function page(tab, content) {
      return '<section id="ko-' + tab + '" role="tabpanel" aria-labelledby="ko-tab-' + tab +
        '" data-operator-page="' + tab + '" hidden>' + content + '</section>';
    }
    modal.innerHTML =
      '<section class="kano-operator-panel" role="dialog" aria-modal="true" aria-labelledby="kano-operator-title" tabindex="-1">' +
      '<header class="kano-operator-head"><div class="ko-brand">' + operatorIcon('radio-tower') +
      '<div><h2 id="kano-operator-title">运营商信息</h2><p id="kano-operator-subtitle"></p></div></div><div class="ko-actions">' +
      operatorButton('refresh-cw', '同步设备状态与官方短信', 'refresh') + operatorButton('x', '关闭运营商信息', 'close') + '</div></header>' +
      '<nav class="ko-tabs" role="tablist" aria-label="运营商信息分类">' + tabs + '</nav><div class="kano-operator-body">' +
      page('overview',
        '<section class="ko-section" id="kano-operator-device" hidden></section>' +
        '<div class="ko-split"><section class="ko-section" id="kano-operator-parsed"></section>' +
        '<section class="ko-section" id="kano-operator-plan"></section></div>' +
        '<section id="kano-operator-resources" class="ko-section" hidden></section>' +
        '<section class="ko-channel"><div id="kano-operator-query-actions" class="ko-actions"></div></section>') +
      page('months',
        '<div class="ko-month-toolbar" id="kano-operator-month-toolbar">' +
        operatorButton('chevron-left', '上一个有记录的月份', 'older') +
        '<select id="kano-operator-month" aria-label="记录月份"></select>' + operatorButton('chevron-right', '下一个有记录的月份', 'newer') +
        '<span>按回执归档</span></div><div class="ko-month-content"><div id="kano-operator-month-data"></div>' +
        '<section class="ko-section ko-trend" id="ko-comparison" hidden>' + heading('chart-column', '月度对比', '<select aria-label="月度对比指标" id="ko-compare-type"></select>') +
        '<div id="ko-trend-data"></div></section></div>') +
      page('replies',
        '<div class="ko-reply-toolbar" id="ko-reply-toolbar"><input type="search" id="kano-operator-reply-search" aria-label="搜索官方回执" placeholder="搜索回执或日期">' +
        '<select id="kano-operator-reply-filter" aria-label="回执分类"><option value="results">查询结果</option><option value="all">全部回执</option><option value="traffic">流量</option>' +
        '<option value="balance">余额</option><option value="bill">账单</option><option value="plan">套餐</option><option value="service">指令与菜单</option><option value="notice">通知</option></select>' +
        '<span id="kano-operator-reply-count"></span></div>' +
        '<div id="ko-source-bar" hidden>' + operatorButton('arrow-left', '返回来源页面', 'back', '返回') + '<b>回执原文</b>' + operatorButton('message-square', '查看回执列表', 'list', '回执列表') + '</div>' +
        '<div class="ko-replies-scroll"><div id="kano-operator-replies"></div><button type="button" class="ko-button ko-more" data-operator-action="more" id="kano-operator-more" hidden>加载更多</button></div>') +
      page('settings',
        '<div class="ko-split"><section class="ko-section"><div>' + heading('settings-2', '运营商与同步', '<span id="kano-operator-detection"></span>') +
        '<div class="ko-kv"><label for="kano-operator-provider">运营商</label><select id="kano-operator-provider" aria-label="选择运营商"><option value="auto">自动识别</option><option value="mobile">中国移动</option><option value="unicom">中国联通</option><option value="telecom">中国电信</option><option value="broadcast">中国广电</option></select></div>' +
        '<div class="ko-kv"><span>官方短信</span><b>每分钟同步</b></div>' +
        '<div class="ko-kv"><span>最近同步</span><b id="kano-operator-read-state"></b></div>' +
        '<p id="kano-operator-channel-status" class="ko-muted ko-small"></p></div>' +
        '<section id="ko-broadcast" class="ko-settings-group">' + heading('layers', '广电查询服务', '<span id="kano-operator-api-frequency"></span>') +
        '<form id="kano-operator-api-form"><label for="kano-operator-api-url">查询接口地址</label><div class="ko-api-input"><input id="kano-operator-api-url" type="url" aria-label="广电查询接口地址" aria-describedby="kano-operator-api-status" autocomplete="off" spellcheck="false" placeholder="http://设备地址:端口/traffic"><button type="submit" id="kano-operator-api-save" class="ko-button" disabled>' + operatorIcon('save') + '保存</button></div></form>' +
        '<div class="ko-api-feedback"><p id="kano-operator-api-status" class="ko-status-line" role="status" aria-live="polite"></p><button type="button" id="kano-operator-api-revert" hidden>撤销修改</button></div>' +
        '<div class="ko-actions" id="kano-operator-api-actions" hidden><button type="button" class="ko-button" id="kano-operator-api-test" data-operator-action="api">' + operatorIcon('refresh-cw') + '读取接口</button><button type="button" class="ko-button" id="kano-operator-api-auth" data-operator-action="authorization">' + operatorIcon('external-link') + '服务授权</button></div></section></section>' +
        '<section class="ko-section"><div>' + heading('radio-tower', 'SIM 与网络', operatorButton('copy', '复制脱敏设备信息', 'copy')) +
        '<div id="kano-operator-identity"></div><p id="kano-operator-network-error" class="ko-muted ko-small"></p></div>' +
        '<section class="ko-settings-group">' + heading('layers', '设备标识', '<label class="ko-check"><input type="checkbox" id="kano-operator-show-identifiers" aria-label="显示完整设备标识">显示完整号码</label>') +
        '<div id="kano-operator-identifiers"></div></section></section></div>') +
      '</div><footer class="kano-operator-footer"><div id="kano-operator-status" class="kano-operator-status idle" role="status" aria-live="polite">等待读取</div><span id="kano-operator-source-mode"></span><span>v' + VERSION.split('-')[0] + '</span></footer></section>';
    document.body.appendChild(modal);
    var apiInput = modal.querySelector('#kano-operator-api-url');
    apiInput.value = getBroadcastApiUrl();
    modal.addEventListener('click', function (event) {
      if (event.target === modal) { close(); return; }
      var button = event.target.closest('button');
      if (!button || !modal.contains(button) || button.disabled) return;
      if (button.dataset.operatorTab) {
        if (state.sourceId) leaveSource(false);
        setOperatorTab(button.dataset.operatorTab);
        return;
      }
      if (button.dataset.monthKey) { selectMonth(button.dataset.monthKey); return; }
      if (button.dataset.operatorQuery) { sendQuery(button.dataset.operatorQuery); return; }
      if (button.dataset.operatorSource) { showReplySource(button.dataset.operatorSource); return; }
      if (button.dataset.operatorCopyReply) {
        var reply = state.replies.find(function (item) { return item.id === button.dataset.operatorCopyReply; });
        if (reply) copyOperatorText(safeReplyContent(reply));
        return;
      }
      var action = button.dataset.operatorAction;
      if (action === 'close') close();
      if (action === 'back' || action === 'list') leaveSource(action === 'back');
      if (action === 'older' || action === 'newer') selectMonth('', action === 'older' ? 1 : -1);
      if (action === 'settings') setOperatorTab('settings');
      if (action === 'diagnostics' && window.KanoWebOS && typeof window.KanoWebOS.openNetworkDiagnostics === 'function') {
        close();
        window.KanoWebOS.openNetworkDiagnostics();
      }
      if (action === 'refresh') refresh(true).catch(function () {});
      if (action === 'api') queryBroadcastApi(true);
      if (action === 'authorization') openBroadcastProxySettings();
      if (action === 'official') openOfficialHall();
      if (action === 'sms' || action === 'phone') openCommunication(action).catch(function () { toast('无法打开通信插件', 'red'); });
      if (action === 'more') { state.replyLimit += 30; renderReplies(); }
      if (action === 'stop-waiting') { stopReplyPolling(); state.pendingQuery = null; renderQueryActions(); setStatus('已停止等待，已提交的短信不会撤回', 'idle'); }
      if (action === 'copy') {
        var data = state.snapshot;
        copyOperatorText(['运营商：' + (PROVIDERS[state.provider] || PROVIDERS.unknown).name, '网络：' + normalizeNetworkType(data.network_type), '连接：' + normalizeConnection(data.ppp_status), '手机号：' + maskIdentifier(data.msisdn, 4), 'IMSI：' + maskIdentifier(data.imsi, 4), 'ICCID：' + maskIdentifier(data.iccid, 4), 'IMEI：' + maskIdentifier(data.imei, 4)].join('\n'));
      }
    });
    modal.querySelector('#kano-operator-provider').onchange = function (event) { changeProvider(event.target.value); };
    modal.querySelector('#kano-operator-month').onchange = function (event) { selectMonth(event.target.value); };
    modal.querySelector('#ko-compare-type').onchange = function (event) { state.comparison = event.target.value; renderMonths(); };
    modal.querySelector('#kano-operator-show-identifiers').onchange = function (event) { state.showIdentifiers = event.target.checked; renderIdentity(); };
    modal.querySelector('#kano-operator-reply-search').oninput = function (event) { state.replySearch = event.target.value; filterReplies(); };
    modal.querySelector('#kano-operator-reply-filter').onchange = function (event) { state.replyFilter = event.target.value; filterReplies(); };
    apiInput.oninput = renderConnectionSettings;
    modal.querySelector('#kano-operator-api-revert').onclick = function () {
      apiInput.value = getBroadcastApiUrl();
      renderConnectionSettings();
      apiInput.focus();
    };
    modal.querySelector('#kano-operator-api-form').onsubmit = function (event) {
      event.preventDefault();
      if (state.provider !== 'broadcast' || clean(apiInput.value) === getBroadcastApiUrl()) return;
      try {
        var oldUrl = getBroadcastApiUrl();
        var url = setBroadcastApiUrl(apiInput.value);
        apiInput.value = url;
        if (url !== oldUrl) {
          state.proxyRequest++;
          state.proxyBusy = false;
          state.proxyParsed = {};
          state.proxyError = '';
          state.proxyStale = false;
          state.proxySourceUrl = '';
          state.proxyAuthorizationRequired = false;
        }
        syncEffectiveParsed();
        updateHeader();
        renderParsed();
        renderConnectionSettings();
        if (url && state.provider === 'broadcast') queryBroadcastApi(true);
        else stopBroadcastPolling();
        toast(url ? '查询地址已保存' : '查询地址已清除', 'green');
      } catch (error) {
        setOperatorText('kano-operator-api-status', error.message);
        modal.querySelector('#kano-operator-api-status').dataset.tone = 'error';
        apiInput.focus();
      }
    };
    modal.querySelector('.ko-tabs').onkeydown = function (event) {
      if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].indexOf(event.key) === -1) return;
      var tabs = Object.keys(TABS);
      var index = tabs.indexOf(state.tab);
      index = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + (event.key === 'ArrowLeft' ? tabs.length - 1 : 1)) % tabs.length;
      event.preventDefault();
      if (state.sourceId) leaveSource(false);
      setOperatorTab(tabs[index]);
      modal.querySelector('[data-operator-tab="' + tabs[index] + '"]').focus();
    };
    return modal;
  }

  function syncWebOSCard() {
    var status = document.getElementById('kn-home-operator-plugin-status');
    var githubButton = document.querySelector('#kn-home-dashboard [data-home-action="operatorGithub"]');
    if (status) {
      status.className = 'kn-home-plugin-status ready';
      status.textContent = '已检测到运营商查询插件';
    }
    if (githubButton) githubButton.style.display = 'none';
    if (status) {
      var standaloneButton = document.getElementById(BUTTON_ID);
      if (standaloneButton) standaloneButton.remove();
    }
  }

  function ensureMainButton() {
    var oldButton = document.getElementById(BUTTON_ID);
    if (oldButton) oldButton.remove();
    if (window.KanoWebOS) return;
    var button = document.createElement('button');
    button.id = BUTTON_ID;
    button.type = 'button';
    button.textContent = TITLE;
    button.onclick = open;
    var host = document.querySelector('.actions-buttons') || document.querySelector('.func_list_container .collapse_box') || document.body;
    if (!host) { setTimeout(ensureMainButton, 120); return; }
    host.appendChild(button);
  }

  async function open() {
    if (state.destroyed) return;
    var modal = document.getElementById(MODAL_ID) || buildModal();
    if (!modal.classList.contains('show')) state.opener = document.activeElement;
    state.visible = true;
    var cached = cachedSnapshot();
    if (!state.refreshBusy && !state.busy && state.provider === 'unknown' && detectOperator(cached) !== 'unknown') selectSnapshot(cached);
    modal.classList.add('show');
    if (!state.escHandler) {
      state.escHandler = function (event) {
        if (event.key === 'Escape') {
          if (state.sourceId) leaveSource(true);
          else close();
        }
        if (event.key === 'Tab') {
          var controls = Array.prototype.slice.call(modal.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),summary,[tabindex="0"]')).filter(function (el) { return el.getClientRects().length; });
          var first = controls[0], last = controls[controls.length - 1];
          if (event.shiftKey && document.activeElement === first) { event.preventDefault(); if (last) last.focus(); }
          if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); if (first) first.focus(); }
        }
      };
      document.addEventListener('keydown', state.escHandler);
    }
    setOperatorTab(state.tab);
    if (state.status) setStatus(state.status, state.statusType);
    else syncStatus();
    modal.querySelector('[data-operator-tab="' + state.tab + '"]').focus();
    if (!state.deviceTimer) state.deviceTimer = setInterval(function () {
      if (!document.hidden && state.tab === 'overview') renderDevice();
    }, 2000);
    if (!state.autoReplyTimer) startAutoReplyPolling();
    var detected = getProviderOverride() || detectOperator(cached);
    if (!state.repliesLoaded || state.repliesError || state.snapshotError || Date.now() - state.lastReadMs >= 30000 ||
        Date.now() - state.lastSnapshotMs >= 60000 || detected !== 'unknown' && detected !== state.provider) {
      try { await refresh(false); } catch (e) {}
    }
  }

  function close() {
    state.visible = false;
    if (state.deviceTimer) clearInterval(state.deviceTimer);
    state.deviceTimer = null;
    if (state.sourceId) {
      state.tab = state.sourceOrigin ? state.sourceOrigin.tab : 'overview';
      state.sourceId = '';
      state.sourceOrigin = null;
    }
    var modal = document.getElementById(MODAL_ID);
    if (modal) modal.classList.remove('show');
    if (state.escHandler) {
      document.removeEventListener('keydown', state.escHandler);
      state.escHandler = null;
    }
    maskSettingsIdentifiers();
    if (state.opener && state.opener.isConnected) state.opener.focus();
  }

  function destroy() {
    state.destroyed = true;
    state.refreshRequest++;
    state.generation++;
    state.repliesRequest++;
    state.proxyRequest++;
    clearTimeout(state.startTimer);
    clearTimeout(state.cardTimer);
    stopReplyPolling();
    stopAutoReplyPolling();
    stopBroadcastPolling();
    close();
    var modal = document.getElementById(MODAL_ID);
    var style = document.getElementById(STYLE_ID);
    var button = document.getElementById(BUTTON_ID);
    if (modal) modal.remove();
    if (style) style.remove();
    if (button) button.remove();
    try {
      if (window.KanoCarrierInfo === api) delete window.KanoCarrierInfo;
      if (window.KanoOperatorInfo === api) delete window.KanoOperatorInfo;
    } catch (e) {}
  }

  try {
    if (window.KanoOperatorInfo && typeof window.KanoOperatorInfo.destroy === 'function') window.KanoOperatorInfo.destroy();
  } catch (e) {}

  ensureStyle();
  ensureMainButton();

  var api = {
    version: VERSION,
    open: open,
    close: close,
    refresh: refresh,
    readReplies: readReplies,
    sendQuery: sendQuery,
    queryBroadcastApi: queryBroadcastApi,
    setBroadcastApiUrl: setBroadcastApiUrl,
    getBroadcastApiUrl: getBroadcastApiUrl,
    detectOperator: detectOperator,
    parseCarrierSms: parseCarrierSms,
    normalizeBroadcastApiResult: normalizeBroadcastApiResult,
    getSnapshot: function () { return Object.assign({}, state.snapshot); },
    getParsed: function () { return Object.assign({}, state.parsed); },
    destroy: destroy
  };
  window.KanoOperatorInfo = api;
  window.KanoCarrierInfo = api;
  syncWebOSCard();
  state.cardTimer = setTimeout(syncWebOSCard, 900);
  state.startTimer = setTimeout(function () {
    if (state.repliesLoaded || state.destroyed) return;
    refresh(false).catch(function () {}).finally(startAutoReplyPolling);
  }, 1200);
  document.dispatchEvent(new CustomEvent('kano:operator-info-ready', { detail: { version: VERSION } }));
}());
//</script>
