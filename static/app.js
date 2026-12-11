// === XSS 防护：把任意字符串安全插入 innerHTML ===
function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = String(str ?? '');
  return div.innerHTML;
}

// === 全站 SVG 图标库（替代 emoji，16×16 / currentColor）===
// 用法：ico('sparkles') 默认 hint-ico；ico('key', 'btn-ico') 指定类名
const ICONS = {
  // 星芒
  sparkles: '<path fill="currentColor" d="M6 6.4 7.2 8.8 9.6 10 7.2 11.2 6 13.6 4.8 11.2 2.4 10 4.8 8.8z"/><path fill="currentColor" d="M12.5 1.8 13.25 3.25 14.7 4 13.25 4.75 12.5 6.2 11.75 4.75 10.3 4 11.75 3.25z"/>',
  // 调色盘
  palette: '<path d="M8 2.6a5.4 5.4 0 1 0 .38 10.79c1.05.1 1.5-.55 1.22-1.43-.35-1.1.28-1.85 1.37-1.95 1.55-.14 2.75-1.15 2.75-3.01A5.4 5.4 0 0 0 8 2.6z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/><circle cx="5.4" cy="6.3" r=".9" fill="currentColor"/><circle cx="8.2" cy="5" r=".9" fill="currentColor"/><circle cx="10.9" cy="6.3" r=".9" fill="currentColor"/>',
  // 放大镜
  search: '<circle cx="7" cy="7" r="4.2" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M10.2 10.2 13.6 13.6" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>',
  // 软盘
  save: '<path d="M3.2 2.8h7.4l2.2 2.2v8.2a.4.4 0 0 1-.4.4H3.2a.4.4 0 0 1-.4-.4V3.2a.4.4 0 0 1 .4-.4z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/><path d="M5.4 2.8v3.4h4.6V2.8" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/><path d="M5.2 13V8.8h5.6V13" fill="none" stroke="currentColor" stroke-width="1.3"/>',
  // 图库
  image: '<rect x="2.6" y="3.4" width="10.8" height="9.2" rx="1.1" fill="none" stroke="currentColor" stroke-width="1.3"/><circle cx="5.9" cy="6.7" r="1.1" fill="none" stroke="currentColor" stroke-width="1.1"/><path d="M2.6 11.2 5.8 8l2.3 2.2 2.3-2.4 3 3" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>',
  // 钥匙
  key: '<circle cx="5.4" cy="8" r="2.9" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M8.3 8h5" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/><path d="M11.4 8v2.1M13.3 8v1.5" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>',
  // 循环
  refresh: '<path d="M12.9 5.6A5 5 0 1 0 13.4 9.5" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/><path d="M13.2 2.6v3.1h-3.1" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>',
  // 警告
  warning: '<path d="M8 2.6 14.4 13.2H1.6z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/><path d="M8 6.6v3.4" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/><circle cx="8" cy="11.6" r=".55" fill="currentColor"/>',
  // 对勾
  check: '<path d="M3.5 8.6 6.4 11.5 12.5 4.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
  // 叉
  close: '<path d="M4.2 4.2 11.8 11.8M11.8 4.2 4.2 11.8" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
  // 空圈（未配置状态）
  circle: '<circle cx="8" cy="8" r="5.2" fill="none" stroke="currentColor" stroke-width="1.3"/>',
  // 包裹
  box: '<path d="M8 2.2 13.6 5v6L8 13.8 2.4 11V5z" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/><path d="M2.4 5 8 7.8 13.6 5M8 7.8v6" fill="none" stroke="currentColor" stroke-width="1.2"/>',
  // 文档
  memo: '<rect x="3.4" y="2.4" width="9.2" height="11.2" rx="1" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M5.4 5.8h5.2M5.4 8h5.2M5.4 10.2h3.2" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>',
  // 时钟
  clock: '<circle cx="8" cy="8" r="5.4" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M8 5v3.2l2.2 1.4" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>',
};
function ico(name, cls) {
  const p = ICONS[name];
  return p ? `<svg class="${cls || 'hint-ico'}" viewBox="0 0 16 16" aria-hidden="true">${p}</svg>` : '';
}

// ΔE 分级（Figma match-de 配色）
function gradeClass(de) {
  return de < 1 ? 'excellent' : de < 3 ? 'good' : de < 6 ? 'fair' : 'poor';
}

// === 通用文件上传处理 ===
function handleImageFile(file, previewImg, uploadZone, btn, onFileSelected) {
  if (!file.type.startsWith('image/')) { alert('请上传图片文件'); return; }
  if (file.size > 10 * 1024 * 1024) { alert('图片不能超过 10MB'); return; }
  if (onFileSelected) onFileSelected(file);
  const reader = new FileReader();
  reader.onload = e => {
    previewImg.src = e.target.result;
    previewImg.classList.remove('hidden');
    uploadZone.querySelector('.upload-placeholder').classList.add('hidden');
    if (btn) btn.disabled = false;
  };
  reader.readAsDataURL(file);
}

function setupUploadZone(zone, fileInput, handler) {
  zone.addEventListener('click', () => fileInput.click());
  zone.addEventListener('dragover', e => { e.preventDefault(); zone.classList.add('dragover'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('dragover'));
  zone.addEventListener('drop', e => {
    e.preventDefault();
    zone.classList.remove('dragover');
    if (e.dataTransfer.files[0]) {
      fileInput.files = e.dataTransfer.files;
      handler(e.dataTransfer.files[0]);
    }
  });
  fileInput.addEventListener('change', e => {
    if (e.target.files[0]) handler(e.target.files[0]);
  });
}

// === 通用下载 ===
function downloadData(dataUrl, filename) {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  a.click();
}

// === 通用输入值显示绑定 ===
function bindInputDisplay(inputEl, displayEl) {
  if (!inputEl || !displayEl) return;
  inputEl.addEventListener('input', () => { displayEl.textContent = inputEl.value; });
}

// === API Key：localStorage 持久化 + 自动附带 x-api-key 头 ===
function apiFetch(url, options = {}) {
  const headers = new Headers(options.headers || {});
  const key = localStorage.getItem('colorflow_api_key');
  if (key) headers.set('x-api-key', key);
  options.headers = headers;
  return fetch(url, options);
}

// === 统一错误处理：对 fetch 的 TypeError 给出友好提示 ===
function fetchErrorMessage(e) {
  // TypeError: Failed to fetch → 服务器未启动 / CORS / 网络错误
  if (e && e.name === 'TypeError' && /failed to fetch/i.test(e.message)) {
    return '服务器连接失败（请确认 Flask 服务已启动：start.bat）';
  }
  return e ? String(e) : '未知错误';
}

// === Key 管理函数 ===
async function loadKeyList() {
  const list = document.getElementById('keyList');
  if (!list) return;
  try {
    const resp = await apiFetch('/api/keys');
    const data = await resp.json();
    if (!data.success || !data.keys || data.keys.length === 0) {
      list.innerHTML = '<div class="key-empty">暂无 Key · 点击上方按钮生成</div>';
      return;
    }
    list.innerHTML = data.keys.map(k => {
      const name = escapeHtml(k.name);
      const masked = escapeHtml(k.key_masked);
      const created = escapeHtml(k.created_at || '');
      const lastUsed = k.last_used ? escapeHtml(k.last_used) : '未使用';
      return `<div class="key-card">
        <div class="key-card-name">${name}</div>
        <div class="key-card-value">${masked}</div>
        <div class="key-card-meta">
          <span>创建: ${created} · ${lastUsed}</span>
          <button class="key-card-revoke" data-key-id="${escapeHtml(k.key_id)}">撤销</button>
        </div>
      </div>`;
    }).join('');
    // 绑定撤销按钮
    list.querySelectorAll('.key-card-revoke').forEach(btn => {
      btn.addEventListener('click', async () => {
        const keyId = btn.dataset.keyId;
        const resp = await apiFetch('/api/keys/' + encodeURIComponent(keyId), { method: 'DELETE' });
        const d = await resp.json();
        if (d.success) {
          // 如果撤销的是当前正在用的 key，清除 localStorage（按非敏感 key_id 比对）
          if (localStorage.getItem('colorflow_api_key_id') === keyId) {
            localStorage.removeItem('colorflow_api_key');
            localStorage.removeItem('colorflow_api_key_id');
          }
          loadKeyList();
          updateMcpConfig();
        } else {
          alert('撤销失败: ' + (d.error || ''));
        }
      });
    });
  } catch (e) {
    list.innerHTML = '<div class="key-empty">加载失败</div>';
  }
}

function updateMcpConfig() {
  const block = document.getElementById('mcpConfig');
  if (!block) return;
  const key = localStorage.getItem('colorflow_mcp_key')
    || localStorage.getItem('colorflow_api_key')
    || '（请先生成 Key）';
  const scriptPath = window.location.pathname.replace(/\/$/, '') || '.';
  const config = {
    mcpServers: {
      colorflow: {
        command: 'python',
        args: ['mcp_server.py'],
        env: { COLORFLOW_API_KEY: key }
      }
    }
  };
  block.textContent = JSON.stringify(config, null, 2);
}

// === Key 生成 ===
const generateKeyBtn = document.getElementById('generateKeyBtn');
const keyModal = document.getElementById('keyModal');
const newKeyDisplay = document.getElementById('newKeyDisplay');
const copyNewKeyBtn = document.getElementById('copyNewKeyBtn');

if (generateKeyBtn) {
  generateKeyBtn.addEventListener('click', async () => {
    const name = prompt('给这个 Key 起个名字（如：我的 Claude Code）', '');
    if (name === null) return;
    try {
      const resp = await apiFetch('/api/keys/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name || '未命名' }),
      });
      const data = await resp.json();
      if (data.success) {
        newKeyDisplay.value = data.key;
        localStorage.setItem('colorflow_api_key', data.key);
        if (data.key_id) localStorage.setItem('colorflow_api_key_id', data.key_id);
        keyModal.classList.remove('hidden');
        loadKeyList();
        updateMcpConfig();
      } else {
        alert('生成失败: ' + (data.error || ''));
      }
    } catch (e) {
      alert('请求失败: ' + fetchErrorMessage(e));
    }
  });
}

if (copyNewKeyBtn) {
  copyNewKeyBtn.addEventListener('click', () => {
    newKeyDisplay.select();
    document.execCommand('copy');
    copyNewKeyBtn.innerHTML = ico('check', 'btn-ico') + '<span class="btn-text">已复制</span>';
    setTimeout(() => { copyNewKeyBtn.textContent = '复制 Key'; }, 1500);
  });
}

// 点击弹窗外部关闭
if (keyModal) {
  keyModal.addEventListener('click', e => {
    if (e.target === keyModal) keyModal.classList.add('hidden');
  });
}

// === MCP 配置复制 ===
const copyMcpConfigBtn = document.getElementById('copyMcpConfigBtn');
if (copyMcpConfigBtn) {
  copyMcpConfigBtn.addEventListener('click', () => {
    const block = document.getElementById('mcpConfig');
    block.select ? block.select() : null;
    navigator.clipboard.writeText(block.textContent).then(() => {
      copyMcpConfigBtn.innerHTML = ico('check', 'btn-ico') + '<span class="btn-text">已复制</span>';
      setTimeout(() => { copyMcpConfigBtn.textContent = '复制配置'; }, 1500);
    });
  });
}

// === Sidebar（DeepSeek Harness 式左栏抽屉，≤960px） ===
const sidebar = document.getElementById('sidebar');
const scrim = document.getElementById('scrim');
const sidebarToggle = document.getElementById('sidebarToggle');
const sidebarClose = document.getElementById('sidebarClose');

function openSidebar() {
  sidebar.classList.add('open');
  scrim.classList.add('show');
}
function closeSidebar() {
  sidebar.classList.remove('open');
  scrim.classList.remove('show');
}

if (sidebarToggle) sidebarToggle.addEventListener('click', openSidebar);
if (sidebarClose) sidebarClose.addEventListener('click', closeSidebar);
if (scrim) scrim.addEventListener('click', closeSidebar);
window.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    closeSidebar();
    closeSettingsModal();
  }
});

// === Settings Modal ===
const settingsModal = document.getElementById('settingsModal');
const settingsToggle = document.getElementById('settingsToggle');
const settingsClose = document.getElementById('settingsClose');
const settingsBackdrop = document.getElementById('settingsBackdrop');

function openSettingsModal() {
  settingsModal.classList.add('open');
  loadKeyList();
  updateMcpConfig();
}
function closeSettingsModal() {
  settingsModal.classList.remove('open');
}

if (settingsToggle) settingsToggle.addEventListener('click', () => openSettingsModal());
if (settingsClose) settingsClose.addEventListener('click', closeSettingsModal);
if (settingsBackdrop) settingsBackdrop.addEventListener('click', closeSettingsModal);

// === 设置页左侧导航栏切换 ===
function switchSettingsPage(nav) {
  document.querySelectorAll('.settings-nav-item').forEach(i =>
    i.classList.toggle('active', i.dataset.nav === nav));
  document.querySelectorAll('.settings-page').forEach(p => p.classList.remove('active'));
  const page = document.getElementById('nav-' + nav);
  if (page) page.classList.add('active');
  // 按需刷新目标页数据
  if (nav === 'apikey') loadKeyList();
  if (nav === 'mcp') updateMcpConfig();
}

document.querySelectorAll('.settings-nav-item').forEach(item => {
  item.addEventListener('click', () => switchSettingsPage(item.dataset.nav));
});

// === 通用设置：重启服务 & 清除 API Key ===
const restartBtn = document.getElementById('restartBtn');
const restartHint = document.getElementById('restartHint');
const clearApiKeyBtn = document.getElementById('clearApiKeyBtn');

if (restartBtn) {
  restartBtn.addEventListener('click', async () => {
    restartBtn.disabled = true;
    const origHTML = restartBtn.innerHTML;
    restartBtn.innerHTML = '<span class="spinner sm"></span><span class="btn-text">重启中...</span>';
    restartHint.textContent = '';
    try {
      const resp = await apiFetch('/api/restart', { method: 'POST' });
      const data = await resp.json();
      if (data.success) {
        restartHint.innerHTML = ico('check') + escapeHtml(data.message || '重启成功');
        restartHint.style.color = 'var(--success)';
        // 等 2 秒后自动跳转描图页
        setTimeout(() => {
          closeSettingsModal();
          const traceTab = document.querySelector('.tab[data-tab="trace"]');
          if (traceTab) traceTab.click();
        }, 2000);
      } else {
        restartHint.innerHTML = ico('close') + escapeHtml(data.error || '重启失败');
        restartHint.style.color = 'var(--error)';
      }
    } catch (e) {
      restartHint.innerHTML = ico('close') + '请求失败: ' + escapeHtml(fetchErrorMessage(e));
      restartHint.style.color = 'var(--error)';
    } finally {
      restartBtn.innerHTML = origHTML;
      restartBtn.disabled = false;
    }
  });
}

if (clearApiKeyBtn) {
  clearApiKeyBtn.addEventListener('click', () => {
    localStorage.removeItem('colorflow_api_key');
    localStorage.removeItem('colorflow_api_key_id');
    clearApiKeyBtn.innerHTML = ico('check', 'btn-ico') + '<span class="btn-text">已清除</span>';
    setTimeout(() => { clearApiKeyBtn.textContent = '清除本地 Key'; }, 1500);
    updateMcpConfig();
  });
}

// === Tab Navigation（hash 路由：Tab 同步到 URL，刷新/前进后退恢复） ===
function switchTab(tabId) {
  const tab = document.querySelector('.tab[data-tab="' + tabId + '"]');
  if (!tab) return;
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
  tab.classList.add('active');
  document.getElementById('tab-' + tabId).classList.add('active');
  // 移动端点击导航后自动收起抽屉
  if (window.matchMedia('(max-width: 960px)').matches) closeSidebar();
}

document.querySelectorAll('.tab').forEach(tab => {
  tab.addEventListener('click', () => {
    switchTab(tab.dataset.tab);
    if (location.hash !== '#' + tab.dataset.tab) location.hash = tab.dataset.tab;
  });
});

// 初始加载 + 浏览器前进后退：按 URL hash 恢复 Tab，无/非法 hash 回默认
function restoreTab() {
  const id = location.hash.replace('#', '');
  switchTab(document.querySelector('.tab[data-tab="' + id + '"]') ? id : 'trace');
}
restoreTab();
window.addEventListener('hashchange', restoreTab);

// === Cutout（位图抠图） ===
const cutoutUploadZone = document.getElementById('cutoutUploadZone');
const cutoutFile = document.getElementById('cutoutFile');
const cutoutPreviewImg = document.getElementById('cutoutPreviewImg');
const cutoutBtn = document.getElementById('cutoutBtn');
const cutoutPreview = document.getElementById('cutoutPreview');
const cutoutInfo = document.getElementById('cutoutInfo');
const cutoutSize = document.getElementById('cutoutSize');
const cutoutDownload = document.getElementById('cutoutDownload');

let currentCutoutBase64 = null;

setupUploadZone(cutoutUploadZone, cutoutFile, f => handleImageFile(f, cutoutPreviewImg, cutoutUploadZone, cutoutBtn));

cutoutBtn.addEventListener('click', async () => {
  if (!cutoutFile.files[0]) return;
  cutoutBtn.disabled = true;
  cutoutBtn.querySelector('.btn-text').classList.add('hidden');
  cutoutBtn.querySelector('.btn-loader').classList.remove('hidden');
  cutoutPreview.innerHTML = '<div class="svg-placeholder"><span class="spinner"></span>AI 抠图中...</div>';
  cutoutInfo.classList.add('hidden');

  const formData = new FormData();
  formData.append('image', cutoutFile.files[0]);
  // 抠图精度参数
  formData.append('model', document.getElementById('cutoutModel').value);
  formData.append('alpha_matting', document.getElementById('cutoutAlphaMatting').checked ? '1' : '0');
  formData.append('alpha_matting_foreground_threshold', document.getElementById('cutoutAMFG').value);
  formData.append('alpha_matting_background_threshold', document.getElementById('cutoutAMBG').value);
  formData.append('alpha_matting_erode_size', document.getElementById('cutoutAMErode').value);
  formData.append('decontaminate', document.getElementById('cutoutDecontaminate').checked ? '1' : '0');
  formData.append('post_process_mask', document.getElementById('cutoutPostProcess').checked ? '1' : '0');

  try {
    const resp = await apiFetch('/api/cutout', { method: 'POST', body: formData });
    const data = await resp.json();
    if (data.success) {
      currentCutoutBase64 = data.png_base64;
      cutoutPreview.innerHTML = `<img src="data:image/png;base64,${data.png_base64}" alt="抠图结果" />`;
      cutoutInfo.classList.remove('hidden');
      const modelLabel = data.model ? ` · ${data.model}` : '';
      cutoutSize.textContent = `${(data.size / 1024).toFixed(1)} KB · ${data.width}×${data.height}${modelLabel}`;
    } else {
      cutoutPreview.innerHTML = `<div class="svg-placeholder" style="color:var(--error)">错误: ${escapeHtml(data.error)}</div>`;
    }
  } catch (e) {
    cutoutPreview.innerHTML = `<div class="svg-placeholder" style="color:var(--error)">请求失败: ${escapeHtml(fetchErrorMessage(e))}</div>`;
  } finally {
    cutoutBtn.disabled = false;
    cutoutBtn.querySelector('.btn-text').classList.remove('hidden');
    cutoutBtn.querySelector('.btn-loader').classList.add('hidden');
  }
});

cutoutDownload.addEventListener('click', () => {
  if (!currentCutoutBase64) return;
    downloadData('data:image/png;base64,' + currentCutoutBase64, 'colorflow_cutout.png');
});

// === Cutout 精度面板交互 ===
const cutoutAdvancedToggle = document.getElementById('cutoutAdvancedToggle');
const cutoutAdvanced = document.getElementById('cutoutAdvanced');
const cutoutAlphaMatting = document.getElementById('cutoutAlphaMatting');
const cutoutAMThresholds = document.getElementById('cutoutAMThresholds');
const cutoutAMFG = document.getElementById('cutoutAMFG');
const cutoutAMFGVal = document.getElementById('cutoutAMFGVal');
const cutoutAMBG = document.getElementById('cutoutAMBG');
const cutoutAMBGVal = document.getElementById('cutoutAMBGVal');
const cutoutAMErode = document.getElementById('cutoutAMErode');
const cutoutAMErodeVal = document.getElementById('cutoutAMErodeVal');

if (cutoutAdvancedToggle) {
  cutoutAdvancedToggle.addEventListener('change', () => {
    cutoutAdvanced.classList.toggle('hidden', !cutoutAdvancedToggle.checked);
  });
}
if (cutoutAlphaMatting) {
  cutoutAlphaMatting.addEventListener('change', () => {
    cutoutAMThresholds.classList.toggle('hidden', !cutoutAlphaMatting.checked);
  });
}
bindInputDisplay(cutoutAMFG, cutoutAMFGVal);
bindInputDisplay(cutoutAMBG, cutoutAMBGVal);
bindInputDisplay(cutoutAMErode, cutoutAMErodeVal);

// === Vector Trace ===
const uploadZone = document.getElementById('uploadZone');
const traceFile = document.getElementById('traceFile');
const previewImg = document.getElementById('previewImg');
const traceBtn = document.getElementById('traceBtn');
const svgPreview = document.getElementById('svgPreview');
const svgInfo = document.getElementById('svgInfo');
const downloadSvg = document.getElementById('downloadSvg');
const filterSpeckle = document.getElementById('filterSpeckle');
const speckleVal = document.getElementById('speckleVal');
const pathPrecision = document.getElementById('pathPrecision');
const precisionVal = document.getElementById('precisionVal');
const colorPrecision = document.getElementById('colorPrecision');
const colorPrecisionVal = document.getElementById('colorPrecisionVal');
const layerDifference = document.getElementById('layerDifference');
const layerDifferenceVal = document.getElementById('layerDifferenceVal');
const cornerThreshold = document.getElementById('cornerThreshold');
const cornerThresholdVal = document.getElementById('cornerThresholdVal');
const lengthThreshold = document.getElementById('lengthThreshold');
const lengthThresholdVal = document.getElementById('lengthThresholdVal');

let currentSvgBase64 = null;

bindInputDisplay(filterSpeckle, speckleVal);
bindInputDisplay(pathPrecision, precisionVal);
bindInputDisplay(colorPrecision, colorPrecisionVal);
bindInputDisplay(layerDifference, layerDifferenceVal);
bindInputDisplay(cornerThreshold, cornerThresholdVal);
bindInputDisplay(lengthThreshold, lengthThresholdVal);

setupUploadZone(uploadZone, traceFile, f => handleImageFile(f, previewImg, uploadZone, traceBtn));

const traceMode = document.getElementById('traceMode');
const ignoreWhite = document.getElementById('ignoreWhite');
const paramHint = document.querySelector('.param-hint');

// 描图 / 抠图 双态切换入口 → 同步 traceMode 下拉
const modeBtns = document.querySelectorAll('.mode-btn');
function setModeButtons(mode) {
  modeBtns.forEach(b => b.classList.toggle('active', b.dataset.mode === mode));
}

// 抠图模式：自动输出透明背景，忽略白色开关被接管
function syncTraceMode() {
  const isCutout = traceMode.value === 'cutout';
  setModeButtons(traceMode.value);
  ignoreWhite.checked = isCutout;      // 抠图必然透明
  ignoreWhite.disabled = isCutout;
  ignoreWhite.closest('.checkbox-row').style.opacity = isCutout ? '0.55' : '1';
  if (isCutout && paramHint) paramHint.textContent = '抠图自动透明背景';
  else if (paramHint) paramHint.textContent = '去除白底，留透明通道';
  // 抠图精度面板：仅 mode=cutout 时显示
  const traceCutoutParams = document.getElementById('traceCutoutParams');
  if (traceCutoutParams) traceCutoutParams.classList.toggle('hidden', !isCutout);
}
traceMode.addEventListener('change', syncTraceMode);
modeBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    traceMode.value = btn.dataset.mode;
    syncTraceMode();
  });
});
syncTraceMode();

traceBtn.addEventListener('click', async () => {
  if (!traceFile.files[0]) return;
  traceBtn.disabled = true;
  traceBtn.querySelector('.btn-text').classList.add('hidden');
  traceBtn.querySelector('.btn-loader').classList.remove('hidden');

  const formData = new FormData();
  formData.append('image', traceFile.files[0]);
  formData.append('mode', document.getElementById('traceMode').value);
  formData.append('filter_speckle', filterSpeckle.value);
  formData.append('color_precision', colorPrecision.value);
  formData.append('layer_difference', layerDifference.value);
  formData.append('corner_threshold', cornerThreshold.value);
  formData.append('path_precision', pathPrecision.value);
  formData.append('ignore_white', document.getElementById('ignoreWhite').checked ? '1' : '0');
  formData.append('colormode', document.getElementById('traceColormode').value);
  formData.append('hierarchical', document.getElementById('traceHierarchical').value);
  formData.append('length_threshold', document.getElementById('lengthThreshold').value);
  if (document.getElementById('traceMode').value === 'cutout') {
    formData.append('model', document.getElementById('traceCutoutModel').value);
    formData.append('alpha_matting', document.getElementById('traceCutoutAM').checked ? '1' : '0');
    formData.append('alpha_matting_foreground_threshold', document.getElementById('traceCutoutAMFG').value);
    formData.append('alpha_matting_background_threshold', document.getElementById('traceCutoutAMBG').value);
    formData.append('alpha_matting_erode_size', document.getElementById('traceCutoutAMErode').value);
    formData.append('decontaminate', document.getElementById('traceCutoutDecontaminate').checked ? '1' : '0');
    formData.append('post_process_mask', document.getElementById('traceCutoutPostProcess').checked ? '1' : '0');
  }

  try {
    const resp = await apiFetch('/api/trace', { method: 'POST', body: formData });
    const data = await resp.json();
    if (data.success) {
      currentSvgBase64 = data.svg_base64;
      const svgEl = `<img src="data:image/svg+xml;base64,${data.svg_base64}" alt="SVG Output" />`;
      svgPreview.innerHTML = svgEl;
      svgInfo.classList.remove('hidden');
      svgInfo.querySelector('.svg-size').textContent = `${(data.size / 1024).toFixed(1)} KB`;
    } else {
      svgPreview.innerHTML = `<div class="svg-placeholder" style="color:var(--error)">错误: ${escapeHtml(data.error)}</div>`;
    }
  } catch (e) {
    svgPreview.innerHTML = `<div class="svg-placeholder" style="color:var(--error)">请求失败: ${escapeHtml(fetchErrorMessage(e))}</div>`;
  } finally {
    traceBtn.disabled = false;
    traceBtn.querySelector('.btn-text').classList.remove('hidden');
    traceBtn.querySelector('.btn-loader').classList.add('hidden');
  }
});

downloadSvg.addEventListener('click', () => {
  if (!currentSvgBase64) return;
    downloadData('data:image/svg+xml;base64,' + currentSvgBase64, 'colorflow_output.svg');
});

// === 导出印刷 PDF（export_print 前端入口） ===
const exportPdfBtn = document.getElementById('exportPdfBtn');
const exportPanel = document.getElementById('exportPanel');

exportPdfBtn.addEventListener('click', () => {
  if (!traceFile.files[0]) return;
  exportPanel.classList.remove('hidden');
  document.getElementById('exportPdfConfirm').disabled = false;
});

document.getElementById('exportPdfCancel').addEventListener('click', () => {
  exportPanel.classList.add('hidden');
});

document.getElementById('exportPdfConfirm').addEventListener('click', async () => {
  const w = parseFloat(document.getElementById('expWidth').value);
  const h = parseFloat(document.getElementById('expHeight').value);
  const b = parseFloat(document.getElementById('expBleed').value) || 0;
  if (!w || !h) { alert('请输入成品尺寸'); return; }
  const btn = document.getElementById('exportPdfConfirm');
  btn.disabled = true; btn.innerHTML = '<span class="spinner sm"></span>生成中...';
  try {
    const formData = new FormData();
    formData.append('image', traceFile.files[0]);
    formData.append('width_mm', String(w));
    formData.append('height_mm', String(h));
    formData.append('bleed_mm', String(b));
    formData.append('mode', document.getElementById('traceMode').value);
    const resp = await apiFetch('/api/print/export', { method: 'POST', body: formData });
    if (!resp.ok) {
      const d = await resp.json().catch(() => ({}));
      alert('导出失败: ' + (d.error || resp.status));
      return;
    }
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    downloadData(url, 'colorflow_print.pdf');
    URL.revokeObjectURL(url);
  } catch (e) {
    alert('导出失败: ' + fetchErrorMessage(e));
  } finally {
    btn.disabled = false; btn.textContent = '生成印刷 PDF';
    exportPanel.classList.add('hidden');
  }
});

// === 一键流水线：提取主色 & Pantone 匹配 ===
const colorMatchBtn = document.getElementById('colorMatchBtn');
const paletteResults = document.getElementById('paletteResults');
let paletteExportData = null;

colorMatchBtn.addEventListener('click', async () => {
  if (!traceFile.files[0]) return;
  colorMatchBtn.disabled = true;
  colorMatchBtn.innerHTML = '<span class="spinner sm"></span>提取中...';
  paletteResults.classList.remove('hidden');
  paletteResults.innerHTML = '<div class="match-placeholder">正在描图并提取主色...</div>';

  const formData = new FormData();
  formData.append('image', traceFile.files[0]);
  formData.append('mode', document.getElementById('traceMode').value);
  formData.append('filter_speckle', filterSpeckle.value);
  formData.append('color_precision', colorPrecision.value);
  formData.append('layer_difference', layerDifference.value);
  formData.append('corner_threshold', cornerThreshold.value);
  formData.append('path_precision', pathPrecision.value);
  formData.append('ignore_white', document.getElementById('ignoreWhite').checked ? '1' : '0');
  formData.append('colormode', document.getElementById('traceColormode').value);
  formData.append('hierarchical', document.getElementById('traceHierarchical').value);
  formData.append('length_threshold', document.getElementById('lengthThreshold').value);
  if (document.getElementById('traceMode').value === 'cutout') {
    formData.append('model', document.getElementById('traceCutoutModel').value);
    formData.append('alpha_matting', document.getElementById('traceCutoutAM').checked ? '1' : '0');
    formData.append('alpha_matting_foreground_threshold', document.getElementById('traceCutoutAMFG').value);
    formData.append('alpha_matting_background_threshold', document.getElementById('traceCutoutAMBG').value);
    formData.append('alpha_matting_erode_size', document.getElementById('traceCutoutAMErode').value);
    formData.append('decontaminate', document.getElementById('traceCutoutDecontaminate').checked ? '1' : '0');
    formData.append('post_process_mask', document.getElementById('traceCutoutPostProcess').checked ? '1' : '0');
  }

  try {
    const resp = await apiFetch('/api/trace/colors', { method: 'POST', body: formData });
    const data = await resp.json();
    if (!data.success) {
      paletteResults.innerHTML = `<div class="match-placeholder" style="color:var(--error)">错误: ${escapeHtml(data.error)}</div>`;
      return;
    }

    if (!data.palette || data.palette.length === 0) {
      paletteResults.innerHTML = '<div class="match-placeholder">未检测到可识别的主色（可能为单色或渐变图）</div>';
      return;
    }

    let html = '<div class="palette-title">检测到 ' + data.palette.length + ' 个主色 · Pantone 色卡</div>';

    data.palette.forEach((item, idx) => {
      const c = item.color;
      const top = item.pantone_matches[0] || null;
      const pct = Math.round((c.share || 0) * 100);
      const rgb = (c.rgb || []).join(',');

      html += `<div class="swatch-card">
        <div class="swatch-large" style="background:${escapeHtml(c.hex)}"></div>
        <div class="swatch-body">
          <div class="swatch-head">
            <span class="swatch-hex">${escapeHtml(c.hex)}</span>
            <span class="swatch-share">${pct}%</span>
          </div>
          ${top
            ? `<div class="swatch-pantone">${escapeHtml(top.name)}
                 <span class="match-de ${gradeClass(top.delta_e)}">ΔE ${escapeHtml(top.delta_e)}</span>
               </div>
               <div class="swatch-values">
                 <span>HEX ${escapeHtml(c.hex)}</span>
                 <span>CMYK ${escapeHtml(top.cmyk.join('/'))}</span>
                 <span>RGB ${escapeHtml(rgb)}</span>
               </div>
               ${item.pantone_matches.length > 1 ? `<button class="btn btn-small swatch-expand" data-i="${idx}">全部匹配 (${item.pantone_matches.length})</button>` : ''}`
            : `<div class="swatch-pantone">无匹配色</div>`}
          <div class="swatch-more hidden" data-more="${idx}">
            ${(item.pantone_matches || []).slice(1).map(m =>
              `<div class="swatch-more-row">${escapeHtml(m.name)} · ${escapeHtml(m.hex)}
                 <span class="match-de ${gradeClass(m.delta_e)}">ΔE ${escapeHtml(m.delta_e)}</span></div>`).join('')}
          </div>
        </div>
      </div>`;
    });
    paletteResults.innerHTML = html;

    // 导出印刷 PDF 按钮
    paletteResults.insertAdjacentHTML(
      'beforeend',
      '<div style="text-align:center;margin-top:14px;padding-top:12px;border-top:1px solid var(--border);">' +
      '<button class="btn btn-small btn-accent" id="paletteExportBtn">导出印刷 PDF</button>' +
      '</div>'
    );

    // 存储导出数据（SVG base64 + palette 数据）
    paletteExportData = {
      svg_base64: data.svg_base64,
      palette: data.palette,
    };

    document.getElementById('paletteExportBtn').addEventListener('click', async () => {
      const btn = document.getElementById('paletteExportBtn');
      btn.disabled = true;
      btn.innerHTML = '<span class="spinner sm"></span>生成中...';
      try {
        const resp = await apiFetch('/api/pantone/export', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            type: 'palette',
            svg_base64: paletteExportData.svg_base64,
            palette: paletteExportData.palette,
          }),
        });
        if (!resp.ok) {
          const d = await resp.json().catch(() => ({}));
          alert('导出失败: ' + (d.error || resp.status));
          return;
        }
        const blob = await resp.blob();
        const url = URL.createObjectURL(blob);
        downloadData(url, 'colorflow_palette_report.pdf');
        URL.revokeObjectURL(url);
      } catch (e) {
        alert('导出失败: ' + fetchErrorMessage(e));
      } finally {
        btn.disabled = false;
        btn.textContent = '导出印刷 PDF';
      }
    });

    // 展开/收起 top-3 匹配
    paletteResults.querySelectorAll('.swatch-expand').forEach(btn => {
      btn.addEventListener('click', () => {
        const more = paletteResults.querySelector(`[data-more="${btn.dataset.i}"]`);
        more.classList.toggle('hidden');
        btn.textContent = more.classList.contains('hidden')
          ? `全部匹配 (${data.palette[Number(btn.dataset.i)].pantone_matches.length})` : '收起';
      });
    });
  } catch (e) {
    paletteResults.innerHTML = `<div class="match-placeholder" style="color:var(--error)">请求失败: ${escapeHtml(fetchErrorMessage(e))}</div>`;
  } finally {
    colorMatchBtn.disabled = false;
    colorMatchBtn.textContent = '提取主色 & Pantone 匹配';
  }
});

// === Pantone Lookup ===
const pantoneInput = document.getElementById('pantoneInput');
const pantoneBtn = document.getElementById('pantoneBtn');
const pantoneResult = document.getElementById('pantoneResult');
const pantoneError = document.getElementById('pantoneError');
let pantoneLookupResult = null;

pantoneBtn.addEventListener('click', async () => {
  const name = pantoneInput.value.trim();
  if (!name) return;
  pantoneResult.classList.add('hidden');
  pantoneError.classList.add('hidden');

  try {
    const resp = await apiFetch(`/api/pantone/lookup?name=${encodeURIComponent(name)}`);
    const data = await resp.json();
    if (data.success) {
      const r = data.result;
      pantoneLookupResult = r;
      document.getElementById('pantoneSwatch').style.background = r.hex;
      document.getElementById('pantoneName').textContent = r.name;
      document.getElementById('pantoneHex').textContent = r.hex;
      document.getElementById('pantoneCmyk').textContent = `${r.c}/${r.m}/${r.y}/${r.k}`;
      document.getElementById('pantoneRgb').textContent = r.rgb || 'N/A';
      pantoneResult.classList.remove('hidden');
      document.getElementById('pantoneExportRow').classList.remove('hidden');
    } else {
      pantoneError.textContent = data.error || '查询失败';
      pantoneError.classList.remove('hidden');
    }
  } catch (e) {
    pantoneError.textContent = '请求失败: ' + fetchErrorMessage(e);
    pantoneError.classList.remove('hidden');
  }
});

pantoneInput.addEventListener('keydown', e => { if (e.key === 'Enter') pantoneBtn.click(); });

// 色号查询 — 导出色卡 PDF
const pantoneExportBtn = document.getElementById('pantoneExportBtn');
if (pantoneExportBtn) {
  pantoneExportBtn.addEventListener('click', async () => {
    if (!pantoneLookupResult) return;
    pantoneExportBtn.innerHTML = '<span class="spinner sm"></span>生成中...';
    try {
      const resp = await apiFetch('/api/pantone/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'swatch',
          name: pantoneLookupResult.name,
          hex: pantoneLookupResult.hex,
          cmyk: [pantoneLookupResult.c, pantoneLookupResult.m, pantoneLookupResult.y, pantoneLookupResult.k],
          rgb: pantoneLookupResult.rgb ? pantoneLookupResult.rgb.split('/').map(s => parseInt(s.trim())) : [0, 0, 0],
        }),
      });
      if (!resp.ok) { const d = await resp.json().catch(() => ({})); alert('导出失败: ' + (d.error || resp.status)); return; }
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      downloadData(url, `pantone_${pantoneLookupResult.name.replace(/\s/g, '_')}.pdf`);
      URL.revokeObjectURL(url);
    } catch (e) {
      alert('导出失败: ' + fetchErrorMessage(e));
    } finally {
      pantoneExportBtn.textContent = '导出色卡 PDF';
    }
  });
}

// === Color Match ===
const colorPicker = document.getElementById('colorPicker');
const hexInput = document.getElementById('hexInput');
const matchBtn = document.getElementById('matchBtn');
const matchResults = document.getElementById('matchResults');

colorPicker.addEventListener('input', () => { hexInput.value = colorPicker.value; });
hexInput.addEventListener('input', () => {
  if (hexInput.value.startsWith('#') && hexInput.value.length === 7) {
    colorPicker.value = hexInput.value;
  }
});

// 存储匹配结果供导出使用
let matchExportData = null;

matchBtn.addEventListener('click', async () => {
  let hex = hexInput.value.trim();
  if (!hex.startsWith('#')) hex = '#' + hex;
  if (hex.length !== 7) return;

  matchResults.innerHTML = '<div class="match-placeholder"><span class="spinner"></span>查询中...</div>';

  try {
    const resp = await apiFetch('/api/pantone/match', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hex_color: hex }),
    });
    const data = await resp.json();
    if (data.success && data.matches.length > 0) {
      matchExportData = { input_hex: hex, matches: data.matches };
      document.getElementById('matchExportRow').classList.remove('hidden');
      matchResults.innerHTML = '';
      data.matches.forEach(m => {
        const gradeClass = m.delta_e < 1 ? 'excellent' : m.delta_e < 3 ? 'good' : m.delta_e < 6 ? 'fair' : 'poor';
        matchResults.innerHTML += `
          <div class="match-item">
            <div class="match-swatch" style="background:${escapeHtml(m.hex)}"></div>
            <div class="match-info">
              <div class="match-name">${escapeHtml(m.name)}</div>
              <div class="match-hex">${escapeHtml(m.hex)} · CMYK ${escapeHtml(m.cmyk.join('/'))}</div>
            </div>
            <div class="match-de ${gradeClass}">ΔE ${escapeHtml(m.delta_e)}</div>
          </div>
        `;
      });
    } else {
      matchResults.innerHTML = '<div class="match-placeholder">未找到匹配颜色</div>';
    }
  } catch (e) {
    matchResults.innerHTML = `<div class="match-placeholder" style="color:var(--error)">请求失败: ${escapeHtml(fetchErrorMessage(e))}</div>`;
  }
});

// === Print Cost ===
// Initial color match load
matchBtn.click();

// 色号匹配 — 导出报告 PDF
const matchExportBtn = document.getElementById('matchExportBtn');
if (matchExportBtn) {
  matchExportBtn.addEventListener('click', async () => {
    if (!matchExportData) return;
    matchExportBtn.innerHTML = '<span class="spinner sm"></span>生成中...';
    try {
      const resp = await apiFetch('/api/pantone/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'report',
          input_hex: matchExportData.input_hex,
          matches: matchExportData.matches.map(m => ({
            name: m.name,
            hex: m.hex,
            cmyk: m.cmyk,
            delta_e: m.delta_e,
          })),
        }),
      });
      if (!resp.ok) { const d = await resp.json().catch(() => ({})); alert('导出失败: ' + (d.error || resp.status)); return; }
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      downloadData(url, `pantone_match_report.pdf`);
      URL.revokeObjectURL(url);
    } catch (e) {
      alert('导出失败: ' + fetchErrorMessage(e));
    } finally {
      matchExportBtn.textContent = '导出匹配报告 PDF';
    }
  });
}

// ============================================================
// 3D 灰度图（高度图 / 位移贴图）
// ============================================================
const g3dUploadZone = document.getElementById('g3dUploadZone');
const g3dFile = document.getElementById('g3dFile');
const g3dPreviewImg = document.getElementById('g3dPreviewImg');
const g3dBtn = document.getElementById('g3dBtn');
const g3dPreview = document.getElementById('g3dPreview');
const g3dInfo = document.getElementById('g3dInfo');
const g3dSize = document.getElementById('g3dSize');
const g3dDownload = document.getElementById('g3dDownload');
const g3dHist = document.getElementById('g3dHist');
const g3dHistMeta = document.getElementById('g3dHistMeta');
const g3dHistBar = document.getElementById('g3dHistBar');
const g3dContrast = document.getElementById('g3dContrast');
const g3dContrastVal = document.getElementById('g3dContrastVal');
const g3dGamma = document.getElementById('g3dGamma');
const g3dGammaVal = document.getElementById('g3dGammaVal');
const g3dSmooth = document.getElementById('g3dSmooth');
const g3dSmoothVal = document.getElementById('g3dSmoothVal');

let currentG3DBase64 = null;

bindInputDisplay(g3dContrast, g3dContrastVal);
bindInputDisplay(g3dGamma, g3dGammaVal);
bindInputDisplay(g3dSmooth, g3dSmoothVal);

setupUploadZone(g3dUploadZone, g3dFile, f => handleImageFile(f, g3dPreviewImg, g3dUploadZone, g3dBtn));

g3dBtn.addEventListener('click', async () => {
  if (!g3dFile.files[0]) return;
  g3dBtn.disabled = true;
  g3dBtn.querySelector('.btn-text').classList.add('hidden');
  g3dBtn.querySelector('.btn-loader').classList.remove('hidden');
  g3dPreview.innerHTML = '<div class="svg-placeholder"><span class="spinner"></span>生成灰度图中...</div>';
  g3dHist.classList.add('hidden');
  g3dInfo.classList.add('hidden');

  const formData = new FormData();
  formData.append('image', g3dFile.files[0]);
  formData.append('invert', document.getElementById('g3dInvert').checked ? '1' : '0');
  formData.append('contrast', g3dContrast.value);
  formData.append('gamma', g3dGamma.value);
  formData.append('smooth', g3dSmooth.value);
  formData.append('auto_levels', document.getElementById('g3dAutoLevels').checked ? '1' : '0');
  formData.append('bit_depth', document.getElementById('g3dBitDepth').value);

  try {
    const resp = await apiFetch('/api/grayscale3d', { method: 'POST', body: formData });
    const data = await resp.json();
    if (data.success) {
      currentG3DBase64 = data.png_base64;
      g3dPreview.innerHTML = `<img src="data:image/png;base64,${data.png_base64}" alt="3D 灰度图" style="max-width:100%;max-height:220px;object-fit:contain;"/>`;
      g3dInfo.classList.remove('hidden');
      const bd = data.bit_depth || 8;
      g3dSize.textContent = `${(data.size / 1024).toFixed(1)} KB · ${data.width}×${data.height} · ${bd}-bit`;

      // 渲染直方图
      if (data.histogram && data.histogram.length === 256) {
        g3dHist.classList.remove('hidden');
        // 取最高 bin 的百分比作为比例
        const maxVal = data.max_value || 1;
        const minVal = data.min_value || 0;
        g3dHistMeta.textContent = `峰值 ${data.hist_peak} · 范围 ${minVal}–${maxVal}`;

        // 渲染 256 根柱子
        let histHtml = '';
        const hist = data.histogram;
        const histMax = Math.max(...hist) || 1;
        for (let i = 0; i < 256; i++) {
          const h = hist[i] / histMax;
          const pct = (h * 100).toFixed(1);
          histHtml += `<div class="hist-bin" style="height:${pct}%;" title="亮度 ${i}: ${(hist[i] * 100).toFixed(2)}%"></div>`;
        }
        g3dHistBar.innerHTML = histHtml;
      }
    } else {
      g3dPreview.innerHTML = `<div class="svg-placeholder" style="color:var(--error)">错误: ${escapeHtml(data.error)}</div>`;
    }
  } catch (e) {
    g3dPreview.innerHTML = `<div class="svg-placeholder" style="color:var(--error)">请求失败: ${escapeHtml(fetchErrorMessage(e))}</div>`;
  } finally {
    g3dBtn.disabled = false;
    g3dBtn.querySelector('.btn-text').classList.remove('hidden');
    g3dBtn.querySelector('.btn-loader').classList.add('hidden');
  }
});

g3dDownload.addEventListener('click', () => {
  if (!currentG3DBase64) return;
    downloadData('data:image/png;base64,' + currentG3DBase64, 'colorflow_3d_greyscale.png');
});
// === 刀板图（0201 参数化） ===
const dielineBtn = document.getElementById('dielineBtn');
const dielinePreview = document.getElementById('dielinePreview');
const dielineInfo = document.getElementById('dielineInfo');
const dielineMeta = document.getElementById('dielineMeta');
const dielineDownload = document.getElementById('dielineDownload');
const dielineBoxType = document.getElementById('dielineBoxType');

let dielineDxfUrl = null;
let dielineBoxTypes = [];

function dielineToggleParams() {
  const bt = dielineBoxTypes.find(t => t.id === dielineBoxType.value);
  const is0201 = dielineBoxType.value === 'FEFCO_0201';
  const hasFlaps = !!bt && bt.params.includes('top_flap');
  document.getElementById('dielineFluteField').classList.toggle('hidden', !is0201);
  document.getElementById('dielineMaterialField').classList.toggle('hidden', !is0201);
  document.getElementById('dielineFlapRow').classList.toggle('hidden', !hasFlaps);
}

(async () => {
  try {
    const resp = await apiFetch('/api/dieline/types');
    const data = await resp.json();
    if (data.ok) {
      dielineBoxTypes = data.box_types || [];
      dielineBoxType.innerHTML = dielineBoxTypes
        .map(t => `<option value="${t.id}">${escapeHtml(t.label)}</option>`).join('');
      dielineToggleParams();
    }
  } catch (e) { /* 默认 0201 */ }
})();
dielineBoxType.addEventListener('change', dielineToggleParams);

dielineBtn.addEventListener('click', async () => {
  const L = parseFloat(document.getElementById('dielineL').value);
  const W = parseFloat(document.getElementById('dielineW').value);
  const H = parseFloat(document.getElementById('dielineH').value);
  if (!(L > 0 && W > 0 && H > 0)) {
    dielinePreview.innerHTML = '<div class="svg-placeholder" style="color:var(--error)">请填写长 / 宽 / 高</div>';
    return;
  }
  const body = {
    L_mm: L, W_mm: W, H_mm: H,
    box_type: dielineBoxType.value,
    flute: document.getElementById('dielineFlute').value,
    material: document.getElementById('dielineMaterial').value,
  };
  const glue = parseFloat(document.getElementById('dielineGlue').value);
  if (glue > 0) body.glue_flap = glue;
  const tf = parseFloat(document.getElementById('dielineTopFlap').value);
  if (tf > 0) body.top_flap = tf;
  const bf = parseFloat(document.getElementById('dielineBottomFlap').value);
  if (bf > 0) body.bottom_flap = bf;

  dielineBtn.disabled = true;
  dielineBtn.querySelector('.btn-text').classList.add('hidden');
  dielineBtn.querySelector('.btn-loader').classList.remove('hidden');
  dielineInfo.classList.add('hidden');
  dielinePreview.innerHTML = '<div class="svg-placeholder"><span class="spinner"></span>生成刀板图中...</div>';

  try {
    const resp = await apiFetch('/api/dieline', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await resp.json();
    if (data.ok) {
      dielinePreview.innerHTML = data.data.svg;
      dielineDxfUrl = data.data.dxf_url;
      const [bw, bh] = data.data.blank || [0, 0];
      const area = (data.data.net_blank_area_mm2 / 1e6).toFixed(3);
      dielineMeta.textContent =
        `刀板 ${bw}×${bh} mm · ${data.data.n_crease} 压痕 / ${data.data.n_cut} 切痕 · ${area} m²`;
      dielineInfo.classList.remove('hidden');
      const foldRow = document.getElementById('dielineFoldRow');
      if (foldRow) foldRow.classList.remove('hidden');
      if (window.renderDieline3D) {
        window.renderDieline3D(data.data, document.getElementById('dieline3d'), document.getElementById('dielineFold'));
      }
    } else {
      dielinePreview.innerHTML = `<div class="svg-placeholder" style="color:var(--error)">${escapeHtml(data.error)}</div>`;
    }
  } catch (e) {
    dielinePreview.innerHTML = `<div class="svg-placeholder" style="color:var(--error)">请求失败: ${escapeHtml(fetchErrorMessage(e))}</div>`;
  } finally {
    dielineBtn.disabled = false;
    dielineBtn.querySelector('.btn-text').classList.remove('hidden');
    dielineBtn.querySelector('.btn-loader').classList.add('hidden');
  }
});

dielineDownload.addEventListener('click', () => {
  if (!dielineDxfUrl) return;
  const a = document.createElement('a');
  a.href = dielineDxfUrl;
  a.download = '';
  document.body.appendChild(a);
  a.click();
  a.remove();
});
