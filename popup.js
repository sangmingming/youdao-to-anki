'use strict';

const DEFAULT_PORT = 8765;

const deckInput = document.getElementById('deck');
const portInput = document.getElementById('port');
const statusEl = document.getElementById('status');

// 端口必须是 1-65535 的整数，非法输入回落到默认端口
function normalizePort(value) {
  const s = String(value ?? '').trim();
  if (!/^\d+$/.test(s)) return DEFAULT_PORT;
  const p = Number(s);
  return (p >= 1 && p <= 65535) ? p : DEFAULT_PORT;
}

chrome.storage.sync.get({ deck: '有道生词', port: DEFAULT_PORT }, ({ deck, port }) => {
  deckInput.value = deck;
  portInput.value = normalizePort(port);
});

document.getElementById('save').addEventListener('click', async () => {
  const deck = deckInput.value.trim() || '有道生词';
  const port = normalizePort(portInput.value);
  portInput.value = port;
  await chrome.storage.sync.set({ deck, port });
  showStatus('✓ 已保存（AnkiConnect 端口 ' + port + '）', 'ok');
});

document.getElementById('ping').addEventListener('click', async () => {
  showStatus('正在连接…', '');
  const resp = await chrome.runtime.sendMessage({ type: 'PING_ANKI' });
  if (resp.ok) {
    showStatus('✓ 已连接 AnkiConnect（API v' + resp.version + '，' + (resp.url || '') + '）', 'ok');
  } else {
    showStatus('✗ 连接失败：' + resp.error + '（请确认 Anki 已打开、已安装 AnkiConnect，且端口设置正确）', 'err');
  }
});

function showStatus(text, cls) {
  statusEl.textContent = text;
  statusEl.className = cls;
}
