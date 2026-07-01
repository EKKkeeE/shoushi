// ═══════════════════════════════════════════════════
// Constants
// ═══════════════════════════════════════════════════
const COLORS = ['#6366f1','#ec4899','#10b981','#f59e0b','#ef4444','#06b6d4','#8b5cf6','#14b8a6'];
const EPOCHS = 100;
const BATCH_SIZE = 16;
const LEARNING_RATE = 0.001;
const HAND_CONN = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];
const OFFLINE_PAGE = 'hand-pose-classification-offline.html';

// ═══════════════════════════════════════════════════
// State
// ═══════════════════════════════════════════════════
let classes = [
  { id:1, name:'比耶', samples:[] },
  { id:2, name:'OK', samples:[] }
];
let nextId = 3;
let model = null;
let isTraining = false;
let isPreviewing = false;
let showPreviewGlow = false;
let previewStream = null;
let previewHands = null;
let previewRafId = null;
let cameras = [];
let selectedCam = null;
let sharedCameraStream = null;
let trainHistory = { loss:[], acc:[] };
let renameTargetId = null;
let activeGalleryClassId = null;
let processingPresetClassId = null;
let processingPresetGroupName = '';

const PRESET_SAMPLE_LIBRARY = {};
const OFFLINE_HANDS_ASSETS = {};

// ═══════════════════════════════════════════════════
// MediaPipe factory
// ═══════════════════════════════════════════════════
function makeHands() {
  const h = new Hands({
    locateFile: f => OFFLINE_HANDS_ASSETS[f] || `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${f}`
  });
  h.setOptions({
    maxNumHands: 1,
    modelComplexity: 1,
    minDetectionConfidence: 0.5,
    minTrackingConfidence: 0.5
  });
  return h;
}

// ═══════════════════════════════════════════════════
// Hand drawing — neon glow skeleton
// ═══════════════════════════════════════════════════
function drawHand(ctx, lm, W, H) {
  ctx.save();
  ctx.shadowColor = '#00ffcc';
  ctx.shadowBlur = 18;
  ctx.strokeStyle = 'rgba(0,255,200,0.25)';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  HAND_CONN.forEach(([a,b]) => {
    ctx.beginPath();
    ctx.moveTo(lm[a].x*W, lm[a].y*H);
    ctx.lineTo(lm[b].x*W, lm[b].y*H);
    ctx.stroke();
  });

  ctx.shadowBlur = 10;
  ctx.strokeStyle = '#00ffcc';
  ctx.lineWidth = 3.5;
  HAND_CONN.forEach(([a,b]) => {
    ctx.beginPath();
    ctx.moveTo(lm[a].x*W, lm[a].y*H);
    ctx.lineTo(lm[b].x*W, lm[b].y*H);
    ctx.stroke();
  });

  ctx.shadowColor = '#ff4d88';
  ctx.shadowBlur = 16;
  ctx.fillStyle = '#ff4d88';
  lm.forEach(p => {
    ctx.beginPath();
    ctx.arc(p.x*W, p.y*H, 5.5, 0, Math.PI*2);
    ctx.fill();
  });

  ctx.shadowColor = '#ffe44d';
  ctx.shadowBlur = 18;
  ctx.fillStyle = '#ffe44d';
  ctx.beginPath();
  ctx.arc(lm[0].x*W, lm[0].y*H, 7, 0, Math.PI*2);
  ctx.fill();

  ctx.shadowBlur = 0;
  ctx.restore();
}

function drawHandThumb(ctx, lm, W, H) {
  ctx.save();
  ctx.shadowColor = '#00ffcc';
  ctx.shadowBlur = 6;
  ctx.strokeStyle = 'rgba(0,255,200,0.35)';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  HAND_CONN.forEach(([a, b]) => {
    ctx.beginPath();
    ctx.moveTo(lm[a].x * W, lm[a].y * H);
    ctx.lineTo(lm[b].x * W, lm[b].y * H);
    ctx.stroke();
  });
  ctx.shadowBlur = 4;
  ctx.strokeStyle = '#00ffcc';
  ctx.lineWidth = 2;
  HAND_CONN.forEach(([a, b]) => {
    ctx.beginPath();
    ctx.moveTo(lm[a].x * W, lm[a].y * H);
    ctx.lineTo(lm[b].x * W, lm[b].y * H);
    ctx.stroke();
  });
  ctx.shadowColor = '#ff4d88';
  ctx.shadowBlur = 4;
  ctx.fillStyle = '#ff4d88';
  lm.forEach(p => {
    ctx.beginPath();
    ctx.arc(p.x * W, p.y * H, 2.8, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.shadowColor = '#ffe44d';
  ctx.shadowBlur = 5;
  ctx.fillStyle = '#ffe44d';
  ctx.beginPath();
  ctx.arc(lm[0].x * W, lm[0].y * H, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.restore();
}

function makeThumbFromImage(img, lm) {
  const W = 144;
  const H = 144;
  const tc = document.createElement('canvas');
  tc.width = W;
  tc.height = H;
  const tx = tc.getContext('2d');
  const imgRatio = img.width / img.height;
  const canvasRatio = W / H;
  let dw, dh, dx, dy;
  if (imgRatio > canvasRatio) {
    dh = H;
    dw = img.width * (H / img.height);
    dx = (W - dw) / 2;
    dy = 0;
  } else {
    dw = W;
    dh = img.height * (W / img.width);
    dx = 0;
    dy = (H - dh) / 2;
  }
  tx.drawImage(img, dx, dy, dw, dh);
  const mappedLm = lm.map(p => ({
    x: dx / W + p.x * (dw / W),
    y: dy / H + p.y * (dh / H),
    z: p.z
  }));
  tx.fillStyle = 'rgba(0,0,0,0.1)';
  tx.fillRect(0, 0, W, H);
  drawHandThumb(tx, mappedLm, W, H);
  return tc.toDataURL('image/jpeg', 0.88);
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`图片加载失败（${OFFLINE_PAGE}）: ${String(src).slice(0, 80)}`));
    img.src = src;
  });
}

function detectLandmarksWithHands(hands, img) {
  return new Promise((resolve, reject) => {
    let done = false;
    const timer = setTimeout(() => {
      if (!done) {
        done = true;
        reject(new Error('手势检测超时'));
      }
    }, 12000);
    hands.onResults(res => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(res.multiHandLandmarks?.[0] || null);
    });
    hands.send({ image: img }).catch(err => {
      if (!done) {
        done = true;
        clearTimeout(timer);
        reject(err);
      }
    });
  });
}

async function detectLandmarksFromImage(img) {
  const hands = makeHands();
  try {
    return await detectLandmarksWithHands(hands, img);
  } finally {
    try { hands.close(); } catch (_) {}
  }
}

// ═══════════════════════════════════════════════════
// Camera enumeration
// ═══════════════════════════════════════════════════
async function initCameras() {
  try {
    await getSharedCameraStream();
    const devs = await navigator.mediaDevices.enumerateDevices();
    cameras = devs.filter(d => d.kind === 'videoinput');
    const sel = document.getElementById('camSel');
    sel.innerHTML = '';
    cameras.forEach((c, i) => {
      const o = document.createElement('option');
      o.value = c.deviceId;
      o.textContent = c.label || `摄像头 ${i+1}`;
      sel.appendChild(o);
    });
    const activeDeviceId = sharedCameraStream?.getVideoTracks()[0]?.getSettings().deviceId;
    selectedCam = activeDeviceId || cameras[0]?.deviceId || null;
    if (selectedCam) sel.value = selectedCam;
  } catch(e) {
    document.getElementById('camSel').innerHTML = `<option>摄像头初始化失败（请通过 ${OFFLINE_PAGE} 本地打开）</option>`;
  }
}

async function getSharedCameraStream() {
  const liveTrack = sharedCameraStream?.getVideoTracks().find(t => t.readyState === 'live');
  if (liveTrack) return sharedCameraStream;

  sharedCameraStream = await navigator.mediaDevices.getUserMedia({
    video: {
      deviceId: selectedCam ? { exact: selectedCam } : undefined,
      width: { ideal: 640 }, height: { ideal: 480 }
    }
  });
  return sharedCameraStream;
}

function releaseSharedCamera() {
  if (!sharedCameraStream) return;
  sharedCameraStream.getTracks().forEach(t => t.stop());
  sharedCameraStream = null;
}

async function onCamChange() {
  selectedCam = document.getElementById('camSel').value;
  if (isPreviewing) stopPreview();
  releaseSharedCamera();
  try {
    await getSharedCameraStream();
  } catch(e) {
    alert(`摄像头切换失败（${OFFLINE_PAGE}）: ` + (e.message || e));
  }
}

// ═══════════════════════════════════════════════════
// Render
// ═══════════════════════════════════════════════════
function render() {
  const col = document.getElementById('classesCol');
  const addBtn = col.querySelector('.add-class-btn');
  col.innerHTML = '';
  classes.forEach((c,i) => col.appendChild(buildCard(c, i)));
  col.appendChild(addBtn);
  renderGalleryOverlay();
  syncTrainBtn();
  drawBracket();
}

function buildCard(cls, colorIdx) {
  const color = COLORS[colorIdx % COLORS.length];
  const card = document.createElement('div');
  card.className = 'class-card';
  card.id = `card-${cls.id}`;

  const hasSamples = cls.samples.length > 0;

  card.innerHTML = `
    <div class="class-card-strip" style="background:${color};"></div>
    <div class="class-header">
      <div class="class-dot" style="background:${color};box-shadow:0 0 6px ${color}88;"></div>
      <span class="class-name-text">${esc(cls.name)}</span>
      <button class="icon-btn" onclick="startRename(${cls.id})" title="重命名">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/>
          <path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/>
        </svg>
      </button>
      ${colorIdx >= 2 ? `
      <button class="icon-btn danger" onclick="deleteClass(${cls.id})" title="删除类别">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <polyline points="3 6 5 6 21 6"/>
          <path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6"/>
          <path d="M10 11v6M14 11v6"/>
          <path d="M9 6V4a1 1 0 011-1h4a1 1 0 011 1v2"/>
        </svg>
      </button>` : ''}
    </div>
    <div class="class-body" id="body-${cls.id}">
      ${buildAddArea(cls, color)}
      <div class="samples-wrap" id="swrap-${cls.id}" style="${!hasSamples ? 'display:none':''}">
        <div class="sample-count" id="scount-${cls.id}">${cls.samples.length} 张</div>
        <div class="samples-grid" id="sgrid-${cls.id}"></div>
      </div>
      <div class="import-progress" id="import-progress-${cls.id}">
        <div class="import-progress-label" id="import-label-${cls.id}">正在导入样本...</div>
        <div class="import-prog-bg"><div class="import-prog-fill" id="import-fill-${cls.id}"></div></div>
        <div class="import-progress-text" id="import-text-${cls.id}">0 / 0</div>
      </div>
    </div>`;

  requestAnimationFrame(() => renderSamplesGrid(cls.id, cls));
  return card;
}

function buildAddArea(cls, color) {
  const c = color || '#6366f1';
  const btnStyle = `color:${c};border-color:${c};box-shadow:0 4px 16px ${c}38;`;
  return `
    <div class="add-sample-wrap">
      <div class="add-sample-label">添加图片样本</div>
      <div class="sample-btns">
        <button class="sample-btn" onclick="openPresetGallery(${cls.id})" style="${btnStyle}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
            <rect x="3" y="5" width="18" height="14" rx="2"/>
            <circle cx="9" cy="10" r="1.4"/>
            <path d="M3 16l5-4 3 2 4-3 6 5"/>
          </svg>
          选择图片
        </button>
      </div>
    </div>`;
}

function buildGalleryCard(clsId) {
  const box = document.createElement('div');
  box.className = 'gallery-card';
  const groups = Object.keys(PRESET_SAMPLE_LIBRARY);
  const groupCards = groups.map(groupName => {
    const images = PRESET_SAMPLE_LIBRARY[groupName] || [];
    const preview = images.length
      ? `<div class="gallery-group-preview">${images.slice(0, 4).map(src =>
          `<img class="gallery-preview-thumb" src="${src}" alt="">`).join('')}</div>`
      : '';
    return `
      <button type="button" class="gallery-group-card ${(processingPresetClassId === clsId && processingPresetGroupName === groupName) ? 'loading' : ''}"
        data-group-name="${esc(groupName)}">
        <div class="gallery-group-name">${esc(groupName)}</div>
        <div class="gallery-group-meta">${images.length} 张样本图 · 点击全部导入</div>
        ${preview}
      </button>`;
  }).join('');

  box.innerHTML = `
    <div class="gallery-head">
      <button type="button" class="gallery-close" onclick="closePresetGallery()">×</button>
    </div>
    <div class="gallery-body">
      <div class="gallery-grid">${groupCards}</div>
    </div>`;
  return box;
}

function bindGalleryCardEvents(clsId) {
  const overlay = document.getElementById('presetGalleryOverlay');
  if (!overlay) return;
  overlay.querySelectorAll('.gallery-group-card').forEach(btn => {
    btn.addEventListener('click', () => {
      if (processingPresetClassId !== null) return;
      const groupName = btn.dataset.groupName;
      if (!groupName) return;
      hidePresetGalleryOverlay();
      void pickPresetGroup(clsId, groupName);
    });
  });
}

function renderGalleryOverlay() {
  const overlay = document.getElementById('presetGalleryOverlay');
  const main = document.querySelector('.main');
  const classesCol = document.getElementById('classesCol');
  if (!overlay || !main || !classesCol) return;

  const mainRect = main.getBoundingClientRect();
  const classesRect = classesCol.getBoundingClientRect();
  const gap = 16;
  const rightGap = 20;
  overlay.style.top = `${mainRect.top}px`;
  overlay.style.left = `${classesRect.right + gap}px`;
  overlay.style.right = `${rightGap}px`;
  overlay.style.bottom = `${Math.max(0, window.innerHeight - mainRect.bottom)}px`;

  if (activeGalleryClassId === null) {
    overlay.classList.remove('show');
    overlay.innerHTML = '';
    return;
  }

  overlay.classList.add('show');
  overlay.innerHTML = '';
  overlay.appendChild(buildGalleryCard(activeGalleryClassId));
  bindGalleryCardEvents(activeGalleryClassId);
}

function hidePresetGalleryOverlay() {
  activeGalleryClassId = null;
  const overlay = document.getElementById('presetGalleryOverlay');
  if (!overlay) return;
  overlay.classList.remove('show');
  overlay.innerHTML = '';
}

function openPresetGallery(id) {
  activeGalleryClassId = id;
  renderGalleryOverlay();
}

function closePresetGallery() {
  hidePresetGalleryOverlay();
}

// ═══════════════════════════════════════════════════
// Bracket SVG — curves FROM each class → training panel
// ═══════════════════════════════════════════════════
function drawBracket() {
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const col = document.getElementById('classesCol');
    const cards = Array.from(col.querySelectorAll('.class-card'));
    const conn = document.getElementById('bracketConn');
    const svg  = document.getElementById('bracketSvg');
    const trainPanel = document.getElementById('trainPanel');
    if (!cards.length || !conn || !svg || !trainPanel) return;

    const connRect = conn.getBoundingClientRect();
    const trainRect = trainPanel.getBoundingClientRect();
    const W = connRect.width;
    const H = connRect.height;

    const cardYs = cards.map(c => {
      const r = c.getBoundingClientRect();
      return r.top + r.height / 2 - connRect.top;
    });
    const targetY = trainRect.top + trainRect.height / 2 - connRect.top;

    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.setAttribute('width', W);
    svg.setAttribute('height', H);

    const dash = 'stroke-width="2.5" stroke-dasharray="6 4"';
    let html = '';

    const drawCurved = (y, i) => {
      const c = COLORS[i % COLORS.length];
      html += `<defs><linearGradient id="cg${i}" gradientUnits="userSpaceOnUse"
        x1="0" y1="${y}" x2="${W}" y2="${targetY}">
        <stop offset="0%" stop-color="${c}" stop-opacity="0.75"/>
        <stop offset="100%" stop-color="#8b5cf6" stop-opacity="0.9"/>
      </linearGradient></defs>`;
      html += `<path d="M 0 ${y} C ${W*0.5} ${y} ${W*0.5} ${targetY} ${W} ${targetY}"
        fill="none" stroke="url(#cg${i})" ${dash}/>`;
    };

    const straightSegs = [];
    const drawStraight = (y, i) => {
      const c = COLORS[i % COLORS.length];
      straightSegs.push(
        `<line x1="0" y1="${y}" x2="${W}" y2="${targetY}"
          stroke="${c}" stroke-opacity="0.9" stroke-width="3" stroke-dasharray="6 4"/>`
      );
    };

    if (cards.length === 1) {
      const c = COLORS[0];
      html += `<line x1="0" y1="${cardYs[0]}" x2="${W}" y2="${targetY}"
        stroke="${c}" ${dash} opacity="0.85"/>`;
      html += `<circle cx="0" cy="${cardYs[0]}" r="4" fill="${c}" opacity="0.8"/>`;
      html += `<circle cx="${W}" cy="${targetY}" r="4.5" fill="#8b5cf6"/>`;
    } else {
      const curved = [];
      const straight = [];
      cardYs.forEach((y, i) => {
        (Math.abs(y - targetY) < 6 ? straight : curved).push({ y, i });
      });
      curved.forEach(({ y, i }) => drawCurved(y, i));
      straight.forEach(({ y, i }) => drawStraight(y, i));
      cardYs.forEach((y, i) => {
        html += `<circle cx="0" cy="${y}" r="4" fill="${COLORS[i % COLORS.length]}" opacity="0.8"/>`;
      });
      html += `<circle cx="${W}" cy="${targetY}" r="6" fill="#8b5cf6"
        style="filter:drop-shadow(0 0 6px #8b5cf6)"/>`;
      html += straightSegs.join('');
    }

    svg.innerHTML = html;
  }));
}

// ═══════════════════════════════════════════════════
// Sample UI
// ═══════════════════════════════════════════════════
function updateSampleUI(id, cls, scrollToEnd = false) {
  const colorIdx = classes.findIndex(c => c.id === id);
  const color = COLORS[colorIdx % COLORS.length];

  let wrap = document.getElementById(`swrap-${id}`);
  let grid = document.getElementById(`sgrid-${id}`);
  let cnt  = document.getElementById(`scount-${id}`);

  if (!wrap) {
    const body = document.getElementById(`body-${id}`);
    if (!body) return;
    const div = document.createElement('div');
    div.className = 'samples-wrap'; div.id = `swrap-${id}`;
    div.innerHTML = `<div class="sample-count" id="scount-${id}">${cls.samples.length} 张</div>
                     <div class="samples-grid" id="sgrid-${id}"></div>`;
    body.appendChild(div);
    wrap = div; grid = div.querySelector('.samples-grid'); cnt = div.querySelector('.sample-count');
  } else {
    wrap.style.display = '';
  }

  if (cnt) { cnt.textContent = `${cls.samples.length} 张`; cnt.style.color = color; }
  if (grid) renderSamplesGrid(id, cls, scrollToEnd);
}

function buildSampleItem(clsId, idx, thumbSrc) {
  const item = document.createElement('div');
  item.className = 'sample-item';
  const img = document.createElement('img');
  img.className = 'sample-thumb';
  img.src = thumbSrc;
  const btn = document.createElement('button');
  btn.className = 'sample-del-btn';
  btn.type = 'button';
  btn.title = '删除';
  btn.textContent = '×';
  btn.onclick = e => { e.stopPropagation(); deleteSample(clsId, idx); };
  item.appendChild(img);
  item.appendChild(btn);
  return item;
}

function renderSamplesGrid(clsId, cls, scrollToEnd = false) {
  const grid = document.getElementById(`sgrid-${clsId}`);
  if (!grid) return;
  grid.innerHTML = '';
  cls.samples.forEach((s, i) => {
    grid.appendChild(buildSampleItem(clsId, i, s.thumb));
  });
  if (scrollToEnd) {
    requestAnimationFrame(() => { grid.scrollLeft = grid.scrollWidth; });
  }
}

function deleteSample(clsId, idx) {
  const cls = classes.find(c => c.id === clsId);
  if (!cls || idx < 0 || idx >= cls.samples.length) return;
  cls.samples.splice(idx, 1);
  const cnt = document.getElementById(`scount-${clsId}`);
  const wrap = document.getElementById(`swrap-${clsId}`);
  if (cnt) cnt.textContent = `${cls.samples.length} 张`;
  if (cls.samples.length === 0) {
    if (wrap) wrap.style.display = 'none';
    const grid = document.getElementById(`sgrid-${clsId}`);
    if (grid) grid.innerHTML = '';
  } else {
    renderSamplesGrid(clsId, cls);
  }
  syncTrainBtn();
}

// ═══════════════════════════════════════════════════
// Preset image sample picking
// ═══════════════════════════════════════════════════
function showImportProgress(clsId, groupName, total) {
  const body = document.getElementById(`body-${clsId}`);
  const label = document.getElementById(`import-label-${clsId}`);
  const fill = document.getElementById(`import-fill-${clsId}`);
  const text = document.getElementById(`import-text-${clsId}`);
  const prog = document.getElementById(`import-progress-${clsId}`);
  const btn = body?.querySelector('.sample-btn');
  if (body) body.classList.add('importing');
  if (prog) prog.classList.remove('done');
  if (label) label.textContent = `正在导入「${groupName}」...`;
  if (fill) fill.style.width = '0%';
  if (text) text.textContent = `0 / ${total}`;
  if (btn) btn.disabled = true;
}

function updateImportProgress(clsId, current, total) {
  const fill = document.getElementById(`import-fill-${clsId}`);
  const text = document.getElementById(`import-text-${clsId}`);
  const pct = total > 0 ? Math.min(100, Math.round((current / total) * 100)) : 0;
  if (fill) fill.style.width = `${pct}%`;
  if (text) text.textContent = `${current} / ${total}`;
}

async function finishImportProgress(clsId, okCount, groupName) {
  const label = document.getElementById(`import-label-${clsId}`);
  const fill = document.getElementById(`import-fill-${clsId}`);
  const text = document.getElementById(`import-text-${clsId}`);
  const prog = document.getElementById(`import-progress-${clsId}`);
  if (fill) fill.style.width = '100%';
  if (text) text.textContent = `完成 ${okCount} 张`;
  if (label) label.textContent = `「${groupName}」导入成功`;
  if (prog) prog.classList.add('done');
  await new Promise(r => setTimeout(r, 450));
}

function hideImportProgress(clsId) {
  const body = document.getElementById(`body-${clsId}`);
  const prog = document.getElementById(`import-progress-${clsId}`);
  const btn = body?.querySelector('.sample-btn');
  if (body) body.classList.remove('importing');
  if (prog) prog.classList.remove('done');
  if (btn) btn.disabled = false;
}

async function pickPresetGroup(id, groupName) {
  if (processingPresetClassId !== null) return;
  const images = PRESET_SAMPLE_LIBRARY[groupName] || [];
  if (!images.length) {
    alert(`图集“${groupName}”暂无样本图`);
    return;
  }
  processingPresetClassId = id;
  processingPresetGroupName = groupName;
  const total = images.length;
  showImportProgress(id, groupName, total);
  const hands = makeHands();
  try {
    const cls = classes.find(c => c.id === id);
    if (!cls) return;
    let okCount = 0;
    for (let i = 0; i < images.length; i++) {
      const src = images[i];
      try {
        const img = await loadImage(src);
        const lm = await detectLandmarksWithHands(hands, img);
        if (!lm) continue;
        const feat = extractFeatures(lm);
        const thumb = makeThumbFromImage(img, lm);
        cls.samples.push({ feat, thumb, lm });
        okCount++;
      } catch (_) {}
      updateImportProgress(id, i + 1, total);
    }
    if (!okCount) {
      alert(`图集“${groupName}”未检测到可用手势样本（${OFFLINE_PAGE}）`);
      return;
    }
    await finishImportProgress(id, okCount, groupName);
    updateSampleUI(id, cls, true);
    syncTrainBtn();
  } catch (e) {
    alert(`导入图集失败（${OFFLINE_PAGE}）: ` + (e.message || e));
  } finally {
    try { hands.close(); } catch (_) {}
    hideImportProgress(id);
    processingPresetClassId = null;
    processingPresetGroupName = '';
  }
}

// ═══════════════════════════════════════════════════
// Feature extraction (63-dim normalized)
// ═══════════════════════════════════════════════════
function extractFeatures(lm) {
  const wx=lm[0].x, wy=lm[0].y, wz=lm[0].z;
  let maxD = 0;
  lm.forEach(p => { const d=Math.hypot(p.x-wx,p.y-wy,p.z-wz); if(d>maxD)maxD=d; });
  if (maxD < 1e-4) maxD = 1e-4;
  const f = [];
  lm.forEach(p => { f.push((p.x-wx)/maxD,(p.y-wy)/maxD,(p.z-wz)/maxD); });
  return f;
}

// ═══════════════════════════════════════════════════
// Class management
// ═══════════════════════════════════════════════════
function addClass() {
  const id = nextId++;
  classes.push({ id, name:`Class${id}`, samples:[] });
  render();
}
function deleteClass(id) {
  const idx = classes.findIndex(c => c.id === id);
  if (idx < 2) return;
  if (activeGalleryClassId === id) activeGalleryClassId = null;
  classes.splice(idx, 1);
  render();
}
function startRename(id) {
  renameTargetId = id;
  const cls = classes.find(c => c.id === id);
  document.getElementById('renameInp').value = cls?.name || '';
  document.getElementById('renameMdl').classList.add('show');
  setTimeout(() => document.getElementById('renameInp').select(), 60);
}
function confirmRename() {
  const v = document.getElementById('renameInp').value.trim();
  if (!v) return;
  const cls = classes.find(c => c.id === renameTargetId);
  if (cls) cls.name = v;
  closeRename(); render();
}
function closeRename() { document.getElementById('renameMdl').classList.remove('show'); }

// ═══════════════════════════════════════════════════
// Training
// ═══════════════════════════════════════════════════
function syncTrainBtn() {
  const btn = document.getElementById('trainBtn');
  if (!btn) return;
  const canTrain = classes.length >= 2 && classes.every(c => c.samples.length > 0) && !isTraining;
  btn.className = 'train-btn' + (canTrain ? ' ready' : '');
  btn.disabled  = !canTrain;
  btn.innerHTML = isTraining ? '<span class="spinner"></span>训练中...' : '训练模型';
}

async function doTrain() {
  if (isTraining) return;
  if (!(classes.length >= 2 && classes.every(c => c.samples.length > 0))) return;

  if (isPreviewing) stopPreview();
  if (model) { model.dispose(); model = null; }
  showPreviewGlow = false;
  syncPreviewPanel();
  isTraining = true; syncTrainBtn();
  document.getElementById('trainProgress').classList.add('show');

  try {
    let X = [], Y = [];
    classes.forEach((cls, idx) => {
      cls.samples.forEach(s => {
        X.push(s.feat); Y.push(idx);
      });
    });

    for (let i = X.length-1; i > 0; i--) {
      const j = Math.floor(Math.random()*(i+1));
      [X[i],X[j]]=[X[j],X[i]]; [Y[i],Y[j]]=[Y[j],Y[i]];
    }

    const n  = classes.length;
    const xs = tf.tensor2d(X);
    const ys = tf.oneHot(tf.tensor1d(Y,'int32'), n);

    model = tf.sequential({ layers:[
      tf.layers.dense({ inputShape:[63], units:128, activation:'relu' }),
      tf.layers.dropout({ rate:.3 }),
      tf.layers.dense({ units:64, activation:'relu' }),
      tf.layers.dropout({ rate:.2 }),
      tf.layers.dense({ units:n, activation:'softmax' })
    ]});
    model.compile({ optimizer:tf.train.adam(LEARNING_RATE), loss:'categoricalCrossentropy', metrics:['accuracy'] });

    trainHistory = { loss:[], acc:[] };

    await model.fit(xs, ys, {
      epochs: EPOCHS, batchSize: BATCH_SIZE, shuffle:true,
      callbacks:{
        onEpochEnd:(ep, logs) => {
          const pct = ((ep+1)/EPOCHS*100).toFixed(0);
          document.getElementById('progFill').style.width = pct + '%';
          document.getElementById('progText').textContent =
            `第 ${ep+1}/${EPOCHS} 轮 — 损失: ${logs.loss.toFixed(4)}  准确率: ${(logs.acc*100).toFixed(1)}%`;
          trainHistory.loss.push(logs.loss);
          trainHistory.acc.push(logs.acc);
        }
      }
    });

    xs.dispose(); ys.dispose();
    document.getElementById('progText').textContent = '🎉 训练完成！';
    showPreviewGlow = true;
    syncPreviewPanel();
    try { localStorage.setItem('hpc-classNames', JSON.stringify(classes.map(c=>c.name))); } catch(_){}

  } catch(e) {
    if (model) { model.dispose(); model = null; }
    showPreviewGlow = false;
    syncPreviewPanel();
    alert(`训练失败（${OFFLINE_PAGE}）: ` + e.message);
    console.error(e);
  } finally {
    isTraining = false; syncTrainBtn();
  }
}

// ═══════════════════════════════════════════════════
// Preview
// ═══════════════════════════════════════════════════
function syncPreviewPanel() {
  const btn = document.getElementById('loadBtn');
  const foot = document.getElementById('previewFoot');
  const sub = document.getElementById('previewPhSub');
  const result = document.getElementById('previewResult');
  const label = document.getElementById('previewStepLabel');
  const arrow = document.getElementById('previewArrow');
  const panel = document.getElementById('previewPanel');
  const showPreview = !!model || isPreviewing;
  if (label) label.style.display = showPreview ? '' : 'none';
  if (arrow) arrow.style.display = showPreview ? '' : 'none';
  if (panel) panel.style.display = showPreview ? '' : 'none';
  requestAnimationFrame(drawBracket);
  btn.className = 'load-btn';
  if (model && !isPreviewing) {
    if (foot) foot.style.display = '';
    if (sub) { sub.textContent = '点击"开始预览"'; sub.style.display = ''; }
    if (result) result.innerHTML = '';
    btn.textContent = '开始预览';
    btn.classList.add('start');
    if (showPreviewGlow) btn.classList.add('glow');
    btn.onclick = startPreview;
  } else if (isPreviewing) {
    if (foot) foot.style.display = '';
    btn.textContent = '保存模型';
    btn.classList.add('stop');
    btn.onclick = saveModel;
  } else {
    if (foot) foot.style.display = 'none';
    if (sub) { sub.textContent = '请先训练模型'; sub.style.display = ''; }
    if (result) result.innerHTML = '<div class="no-model-hint">请先训练模型</div>';
  }
}

async function startPreview() {
  if (!model || isPreviewing) return;
  showPreviewGlow = false;
  try {
    previewStream = await getSharedCameraStream();
    const vid = document.getElementById('previewVid');
    vid.srcObject = previewStream; await vid.play();
    vid.style.display = 'block';
    document.getElementById('previewCanvas').style.display = 'block';
    document.getElementById('previewPh').style.display = 'none';

    previewHands = makeHands();
    previewHands.onResults(onPreviewResults);
    isPreviewing = true; syncPreviewPanel();

    const loop = async () => {
      if (!isPreviewing) return;
      try {
        if (vid.readyState >= 2) await previewHands.send({ image: vid });
      } catch(_) {}
      if (isPreviewing) previewRafId = requestAnimationFrame(loop);
    };
    loop();
  } catch(e) {
    alert(`预览摄像头启动失败（${OFFLINE_PAGE}）: ` + (e.message || e));
  }
}

function stopPreview() {
  isPreviewing = false;
  if (previewRafId) { cancelAnimationFrame(previewRafId); previewRafId=null; }
  if (previewStream && previewStream !== sharedCameraStream) previewStream.getTracks().forEach(t=>t.stop());
  previewStream=null;
  if (previewHands) { try { previewHands.close(); } catch(_){} previewHands=null; }
  const vid = document.getElementById('previewVid');
  if (vid) { vid.style.display='none'; vid.srcObject=null; }
  document.getElementById('previewCanvas').style.display='none';
  document.getElementById('previewPh').style.display='flex';
  document.getElementById('previewResult').innerHTML='<div class="no-model-hint">点击"开始预览"</div>';
  syncPreviewPanel();
}

async function onPreviewResults(res) {
  const vid = document.getElementById('previewVid');
  const can = document.getElementById('previewCanvas');
  if (!can||!vid) return;
  can.width=vid.videoWidth||640; can.height=vid.videoHeight||480;
  const ctx = can.getContext('2d');
  ctx.clearRect(0,0,can.width,can.height);

  const result = document.getElementById('previewResult');
  const detected = res.multiHandLandmarks?.length > 0;

  if (detected) {
    const lm = res.multiHandLandmarks[0];
    drawHand(ctx, lm, can.width, can.height);

    if (model) {
      const feat = extractFeatures(lm);
      const inp  = tf.tensor2d([feat]);
      const pred = model.predict(inp);
      const probs = Array.from(await pred.data());
      inp.dispose(); pred.dispose();

      const best  = probs.indexOf(Math.max(...probs));
      const name  = classes[best]?.name || `Class${best+1}`;
      const pct   = (probs[best]*100).toFixed(1);
      const color = COLORS[best % COLORS.length];

      let html = `<div class="pred-name" style="background:linear-gradient(135deg,${color},#8b5cf6);-webkit-background-clip:text;-webkit-text-fill-color:transparent;background-clip:text;">${esc(name)}</div>`;
      html += `<div class="pred-conf">${pct}%</div><div class="conf-bars">`;
      classes.forEach((cls,i) => {
        const p = (probs[i]||0)*100;
        const c = COLORS[i%COLORS.length];
        html += `<div class="conf-bar-row">
          <span class="conf-bar-lbl" title="${esc(cls.name)}">${esc(cls.name)}</span>
          <div class="conf-bar-bg">
            <div class="conf-bar-fill" style="width:${p.toFixed(1)}%;background:${i===best?c:'#c7d2fe'};${i===best?`box-shadow:0 0 6px ${c}66`:''};"></div>
          </div>
          <span class="conf-bar-pct">${p.toFixed(0)}%</span>
        </div>`;
      });
      html += '</div>';
      result.innerHTML = html;
    }
  } else {
    result.innerHTML = '<div class="no-model-hint" style="padding:6px 0;">未检测到手势 🤚</div>';
  }
}

// ═══════════════════════════════════════════════════
// Model save
// ═══════════════════════════════════════════════════
async function saveModel() {
  if (!model) { alert(`没有可保存的模型，请先训练（${OFFLINE_PAGE}）`); return; }
  await model.save('indexeddb://hpc-model');
  localStorage.setItem('hpc-classNames', JSON.stringify(classes.map(c=>c.name)));
  alert('✅ 模型已保存到本地浏览器缓存');
}

// ═══════════════════════════════════════════════════
// Utility
// ═══════════════════════════════════════════════════
function esc(s) {
  const d=document.createElement('div');
  d.appendChild(document.createTextNode(s));
  return d.innerHTML;
}

// ═══════════════════════════════════════════════════
// Event listeners
// ═══════════════════════════════════════════════════
document.getElementById('renameInp').addEventListener('keydown', e => {
  if (e.key==='Enter') confirmRename();
  if (e.key==='Escape') closeRename();
});
document.getElementById('renameMdl').addEventListener('click', e => {
  if (e.target===document.getElementById('renameMdl')) closeRename();
});
window.addEventListener('resize', drawBracket);
window.addEventListener('resize', renderGalleryOverlay);
window.addEventListener('beforeunload', releaseSharedCamera);

// ═══════════════════════════════════════════════════
// Init
// ═══════════════════════════════════════════════════
window.addEventListener('DOMContentLoaded', async () => {
  await initCameras();
  render();
  syncPreviewPanel();
  syncTrainBtn();
});
