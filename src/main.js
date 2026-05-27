const DEFAULTS = {
  chunkSize: 120,
  parityGroupSize: 4,
  fps: 2,
  loops: 8,
  qrGrid: 3,
  scanSize: 92,
  licenseKey: "PHASE2-TRIAL"
};

const KIND_META = "m";
const KIND_DATA = "d";
const KIND_PARITY = "p";
const DIRECTION_PC_TO_PHONE = "PC_TO_PHONE";
const DIRECTION_PHONE_TO_PC = "PHONE_TO_PC";

const app = document.querySelector("#app");
if (!app) throw new Error("Missing #app");

app.innerHTML = `
  <main class="shell">
    <section class="topbar">
      <div>
        <h1>VisualModem Phase 2</h1>
        <p>多 QR 光学传输、缺帧请求、定向补发和传输记录</p>
      </div>
      <div class="tabs">
        <button class="tab is-active" data-view="send">发送到手机</button>
        <button class="tab" data-view="receive">接收电脑文件</button>
        <button class="tab" data-view="return">手机回传电脑</button>
        <button class="tab" data-view="records">传输记录</button>
        <button class="tab" data-view="settings">设置</button>
      </div>
    </section>

    <section class="view send-view">
      <div class="panel controls">
        <label class="file-picker"><input id="send-file" type="file" /><span>选择文件</span></label>
        <div class="stats" id="send-stats">未选择文件</div>
        <div class="grid two">
          <label>传输模式<select id="send-mode"><option value="stable">稳定</option><option value="fast" selected>快速</option><option value="tile">高速贴屏</option></select></label>
          <label>同屏 QR<select id="send-grid"><option value="2">2x2</option><option value="3" selected>3x3</option><option value="4">4x4</option></select></label>
          <label>帧率<input id="send-fps" type="number" min="1" max="8" value="${DEFAULTS.fps}" /></label>
          <label>重复轮次<input id="send-loops" type="number" min="1" max="80" value="${DEFAULTS.loops}" /></label>
          <label>分片字节<input id="chunk-size" type="number" min="60" max="260" value="${DEFAULTS.chunkSize}" /></label>
          <label>冗余组大小<input id="parity-size" type="number" min="2" max="8" value="${DEFAULTS.parityGroupSize}" /></label>
        </div>
        <textarea id="ack-input" placeholder="粘贴手机端缺帧请求，例如 ACK2|session|1,3,5-9"></textarea>
        <div class="actions">
          <button id="prepare-send" disabled>生成任务</button>
          <button id="play-all" disabled>播放全部</button>
          <button id="play-missing" disabled>只补发缺失块</button>
          <button class="secondary" id="stop-send" disabled>停止</button>
        </div>
      </div>
      <div class="stage">
        <canvas id="tx-canvas" width="960" height="960"></canvas>
        <div class="overlay" id="tx-overlay">等待生成</div>
      </div>
    </section>

    <section class="view receive-view is-hidden">
      <div class="panel controls">
        <div class="actions">
          <button id="camera-btn">打开摄像头</button>
          <button class="secondary" id="reset-rx">清空接收</button>
        </div>
        <div class="grid two">
          <label>扫描区域<input id="scan-size" type="range" min="50" max="100" value="${DEFAULTS.scanSize}" /></label>
          <label>保存策略<select id="save-policy"><option value="download" selected>浏览器下载</option><option value="memory">只保存在页面内</option></select></label>
        </div>
        <div class="stats" id="rx-stats">未开始接收</div>
        <textarea id="ack-output" readonly placeholder="缺帧请求会显示在这里"></textarea>
        <div class="actions">
          <button id="copy-ack" class="secondary">复制缺帧请求</button>
          <button id="export-ack" class="secondary">下载缺帧请求</button>
        </div>
      </div>
      <div class="receiver">
        <video id="rx-video" autoplay playsinline muted></video>
        <canvas id="rx-canvas" width="720" height="720"></canvas>
        <div class="scan-guide" id="scan-guide"></div>
      </div>
    </section>

    <section class="view return-view is-hidden">
      <div class="panel controls">
        <label class="file-picker"><input id="return-file" type="file" /><span>选择手机回传文件</span></label>
        <div class="stats" id="return-stats">选择小文件后，用本页同样生成 QR，可让电脑摄像头/另一个接收端接收。</div>
        <div class="actions">
          <button id="prepare-return" disabled>生成回传任务</button>
          <button id="play-return" disabled>播放回传 QR</button>
        </div>
      </div>
      <div class="stage">
        <canvas id="return-canvas" width="960" height="960"></canvas>
        <div class="overlay" id="return-overlay">等待生成</div>
      </div>
    </section>

    <section class="panel records records-view is-hidden">
      <div class="actions">
        <button id="export-records">导出 JSON</button>
        <button class="secondary" id="clear-records">清空记录</button>
      </div>
      <div id="records-table"></div>
    </section>

    <section class="panel records settings-view is-hidden">
      <div class="grid two">
        <label>授权码<input id="license-key" value="${DEFAULTS.licenseKey}" /></label>
        <label>允许最大文件 MB<input id="max-file-mb" type="number" value="50" /></label>
        <label>默认模式<select id="default-mode"><option value="stable">稳定</option><option value="fast" selected>快速</option><option value="tile">高速贴屏</option></select></label>
        <label>记录日志<select id="log-enabled"><option value="yes" selected>开启</option><option value="no">关闭</option></select></label>
      </div>
      <div class="stats">Phase 2 浏览器版使用本地授权占位。正式企业版可替换为离线机器码授权和策略文件。</div>
    </section>
  </main>
`;

const $ = (selector) => document.querySelector(selector);
const tabs = [...document.querySelectorAll(".tab")];
const views = {
  send: $(".send-view"),
  receive: $(".receive-view"),
  return: $(".return-view"),
  records: $(".records-view"),
  settings: $(".settings-view")
};

tabs.forEach((tab) => {
  tab.addEventListener("click", () => {
    tabs.forEach((item) => item.classList.toggle("is-active", item === tab));
    Object.entries(views).forEach(([key, view]) => view.classList.toggle("is-hidden", key !== tab.dataset.view));
    if (tab.dataset.view === "records") renderRecords();
  });
});

const txCanvas = $("#tx-canvas");
const tx = txCanvas.getContext("2d");
const txOverlay = $("#tx-overlay");
const rxVideo = $("#rx-video");
const rxCanvas = $("#rx-canvas");
const rx = rxCanvas.getContext("2d", { willReadFrequently: true });
const rxStats = $("#rx-stats");
const ackOutput = $("#ack-output");
const scanGuide = $("#scan-guide");

let sendTask = null;
let sendTimer = null;
let sendOrder = [];
let sendIndex = 0;
let sendLoop = 0;
let barcodeDetector = null;
let decodedCount = 0;

const rxState = {
  transferId: null,
  meta: null,
  totalChunks: 0,
  chunks: new Map(),
  parity: new Map(),
  recovered: new Set(),
  startedAt: 0,
  done: false
};

$("#send-file").addEventListener("change", () => {
  const file = $("#send-file").files?.[0];
  sendTask = null;
  $("#prepare-send").disabled = !file;
  $("#play-all").disabled = true;
  $("#play-missing").disabled = true;
  $("#send-stats").textContent = file ? `${file.name}，${formatBytes(file.size)}` : "未选择文件";
});

$("#prepare-send").addEventListener("click", async () => {
  const file = $("#send-file").files?.[0];
  if (!file) return;
  const maxBytes = Number($("#max-file-mb").value) * 1024 * 1024;
  if (file.size > maxBytes) {
    $("#send-stats").textContent = `文件超过设置上限：${formatBytes(maxBytes)}`;
    return;
  }
  $("#send-stats").textContent = "正在生成传输任务...";
  sendTask = await createTransferTask(file, DIRECTION_PC_TO_PHONE);
  $("#send-stats").textContent = taskSummary(sendTask);
  $("#play-all").disabled = false;
  $("#play-missing").disabled = false;
  renderQrPage(tx, txCanvas, [sendTask.frames[0]]);
  txOverlay.textContent = "任务已生成";
});

$("#play-all").addEventListener("click", () => startPlayback("all"));
$("#play-missing").addEventListener("click", () => startPlayback("missing"));
$("#stop-send").addEventListener("click", stopPlayback);

$("#scan-size").addEventListener("input", () => {
  scanGuide.style.width = `${Number($("#scan-size").value)}%`;
});

$("#camera-btn").addEventListener("click", async () => {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: "environment", width: { ideal: 1920 }, height: { ideal: 1080 } },
    audio: false
  });
  rxVideo.srcObject = stream;
  setupBarcodeDetector();
  rxState.startedAt = Date.now();
  rxStats.textContent = "摄像头已打开，正在扫描...";
  requestAnimationFrame(scanLoop);
});

$("#reset-rx").addEventListener("click", () => resetReceiver(true));
$("#copy-ack").addEventListener("click", async () => navigator.clipboard?.writeText(ackOutput.value));
$("#export-ack").addEventListener("click", () => downloadText("visualmodem-missing.ack", ackOutput.value));
$("#export-records").addEventListener("click", () => downloadText("visualmodem-records.json", JSON.stringify(loadRecords(), null, 2)));
$("#clear-records").addEventListener("click", () => {
  localStorage.removeItem("visualmodem.phase2.records");
  renderRecords();
});

$("#return-file").addEventListener("change", () => {
  const file = $("#return-file").files?.[0];
  $("#prepare-return").disabled = !file;
  $("#play-return").disabled = true;
  $("#return-stats").textContent = file ? `${file.name}，${formatBytes(file.size)}` : "未选择文件";
});

let returnTask = null;
let returnTimer = null;
$("#prepare-return").addEventListener("click", async () => {
  const file = $("#return-file").files?.[0];
  if (!file) return;
  returnTask = await createTransferTask(file, DIRECTION_PHONE_TO_PC);
  $("#return-stats").textContent = taskSummary(returnTask);
  $("#play-return").disabled = false;
  renderQrPage($("#return-canvas").getContext("2d"), $("#return-canvas"), [returnTask.frames[0]]);
});

$("#play-return").addEventListener("click", () => {
  if (!returnTask) return;
  let index = 0;
  const order = makePlayOrder(returnTask, Number($("#send-grid").value) ** 2);
  if (returnTimer) clearInterval(returnTimer);
  returnTimer = setInterval(() => {
    const perPage = Number($("#send-grid").value) ** 2;
    const frames = order.slice(index, index + perPage).map((i) => returnTask.frames[i]);
    renderQrPage($("#return-canvas").getContext("2d"), $("#return-canvas"), frames);
    $("#return-overlay").textContent = `回传 ${Math.floor(index / perPage) + 1} / ${Math.ceil(order.length / perPage)} 页`;
    index = (index + perPage) % order.length;
  }, 1000 / Number($("#send-fps").value));
});

function startPlayback(mode) {
  if (!sendTask) return;
  stopPlayback();
  sendIndex = 0;
  sendLoop = 0;
  const perPage = Number($("#send-grid").value) ** 2;
  if (mode === "missing") {
    const ack = parseAck($("#ack-input").value, sendTask.id);
    sendOrder = makeRepairOrder(sendTask, ack.missing);
  } else {
    sendOrder = makePlayOrder(sendTask, perPage);
  }
  if (sendOrder.length === 0) {
    $("#send-stats").textContent = "没有可补发的缺失块";
    return;
  }
  $("#stop-send").disabled = false;
  const fps = Number($("#send-fps").value);
  const loops = mode === "missing" ? Math.max(2, Math.ceil(Number($("#send-loops").value) / 2)) : Number($("#send-loops").value);
  const tick = () => {
    const frames = sendOrder.slice(sendIndex, sendIndex + perPage).map((index) => sendTask.frames[index]);
    renderQrPage(tx, txCanvas, frames);
    txOverlay.textContent = `${mode === "missing" ? "补发" : "播放"}：第 ${Math.floor(sendIndex / perPage) + 1} / ${Math.ceil(sendOrder.length / perPage)} 页，轮次 ${sendLoop + 1}`;
    sendIndex += perPage;
    if (sendIndex >= sendOrder.length) {
      sendIndex = 0;
      sendLoop += 1;
      if (sendLoop >= loops) stopPlayback();
    }
  };
  tick();
  sendTimer = setInterval(tick, 1000 / fps);
}

function stopPlayback() {
  if (sendTimer) clearInterval(sendTimer);
  sendTimer = null;
  $("#stop-send").disabled = true;
}

async function createTransferTask(file, direction) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const sha256 = await sha256Hex(bytes);
  const id = randomId();
  const chunkSize = Number($("#chunk-size").value);
  const parityGroupSize = Number($("#parity-size").value);
  const totalChunks = Math.ceil(bytes.length / chunkSize);
  const meta = {
    v: 3,
    t: KIND_META,
    id,
    dir: direction,
    name: file.name,
    size: file.size,
    type: file.type || "application/octet-stream",
    sha256,
    chunkSize,
    totalChunks,
    parityGroupSize
  };
  const dataFrames = [];
  for (let index = 0; index < totalChunks; index += 1) {
    const payload = bytes.slice(index * chunkSize, Math.min(bytes.length, (index + 1) * chunkSize));
    dataFrames.push({
      v: 3,
      t: KIND_DATA,
      id,
      dir: direction,
      i: index,
      n: totalChunks,
      l: payload.length,
      s: file.size,
      h: sha256,
      z: chunkSize,
      c: crc32(payload),
      p: bytesToBase64(payload)
    });
  }
  const parityFrames = [];
  for (let group = 0; group < Math.ceil(totalChunks / parityGroupSize); group += 1) {
    const parity = makeParity(bytes, totalChunks, chunkSize, parityGroupSize, group);
    parityFrames.push({
      v: 3,
      t: KIND_PARITY,
      id,
      dir: direction,
      g: group,
      n: totalChunks,
      s: file.size,
      h: sha256,
      z: chunkSize,
      c: crc32(parity),
      p: bytesToBase64(parity)
    });
  }
  return { id, meta, frames: [meta, ...dataFrames, ...parityFrames], dataFrames, parityFrames, chunkSize, parityGroupSize };
}

function makeParity(bytes, totalChunks, chunkSize, groupSize, group) {
  const parity = new Uint8Array(chunkSize);
  const start = group * groupSize;
  const end = Math.min(totalChunks, start + groupSize);
  for (let index = start; index < end; index += 1) {
    const chunk = bytes.slice(index * chunkSize, Math.min(bytes.length, (index + 1) * chunkSize));
    for (let i = 0; i < chunkSize; i += 1) parity[i] ^= chunk[i] ?? 0;
  }
  return parity;
}

function makePlayOrder(task, perPage) {
  const metaBursts = [0, 0, 0];
  const frameIndexes = Array.from({ length: task.frames.length - 1 }, (_, index) => index + 1);
  const shuffled = shuffle(frameIndexes);
  const order = [...metaBursts];
  shuffled.forEach((frameIndex, index) => {
    if (index > 0 && index % Math.max(perPage, 4) === 0) order.push(0);
    order.push(frameIndex);
  });
  order.push(0);
  return order;
}

function makeRepairOrder(task, missing) {
  const indexes = [0, 0];
  const totalData = task.dataFrames.length;
  for (const chunkIndex of missing) {
    if (chunkIndex >= 0 && chunkIndex < totalData) indexes.push(1 + chunkIndex);
    const group = Math.floor(chunkIndex / task.parityGroupSize);
    const parityIndex = 1 + task.dataFrames.length + group;
    if (parityIndex < task.frames.length) indexes.push(parityIndex);
  }
  return shuffle([...new Set(indexes)]);
}

function parseAck(text, expectedId) {
  const parts = String(text).trim().split("|");
  if (parts[0] !== "ACK2" || parts[1] !== expectedId) return { missing: [] };
  return { missing: parseRanges(parts[2] || "") };
}

function parseRanges(value) {
  const out = [];
  value.split(",").filter(Boolean).forEach((item) => {
    if (item.includes("-")) {
      const [a, b] = item.split("-").map(Number);
      for (let i = a; i <= b; i += 1) out.push(i);
    } else {
      out.push(Number(item));
    }
  });
  return out.filter(Number.isFinite);
}

function renderQrPage(context, canvas, frames) {
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  const grid = Math.ceil(Math.sqrt(frames.length));
  const gap = Math.floor(canvas.width * 0.025);
  const cellSize = Math.floor((canvas.width - gap * (grid + 1)) / grid);
  frames.forEach((frame, index) => {
    const row = Math.floor(index / grid);
    const col = index % grid;
    renderQr(context, frame, gap + col * (cellSize + gap), gap + row * (cellSize + gap), cellSize);
  });
}

function renderQr(context, frame, x, y, size) {
  const qr = qrcode(0, "L");
  qr.addData(encodeFrame(frame));
  qr.make();
  const modules = qr.getModuleCount();
  const qCell = Math.max(2, Math.floor(size / (modules + 8)));
  const qrPx = qCell * modules;
  const ox = x + Math.floor((size - qrPx) / 2);
  const oy = y + Math.floor((size - qrPx) / 2);
  context.fillStyle = "#fff";
  context.fillRect(x, y, size, size);
  context.fillStyle = "#000";
  for (let r = 0; r < modules; r += 1) {
    for (let c = 0; c < modules; c += 1) {
      if (qr.isDark(r, c)) context.fillRect(ox + c * qCell, oy + r * qCell, qCell, qCell);
    }
  }
}

function encodeFrame(frame) {
  if (frame.t === KIND_META) {
    return ["VM3", "m", frame.id, frame.dir, b64Text(frame.name), frame.size, b64Text(frame.type), frame.sha256, frame.chunkSize, frame.totalChunks, frame.parityGroupSize].join("|");
  }
  if (frame.t === KIND_DATA) {
    return ["VM3", "d", frame.id, frame.dir, frame.i, frame.n, frame.l, frame.s, frame.h, frame.z, frame.c, frame.p].join("|");
  }
  return ["VM3", "p", frame.id, frame.dir, frame.g, frame.n, frame.s, frame.h, frame.z, frame.c, frame.p].join("|");
}

function decodeFrame(value) {
  const parts = value.split("|");
  if (parts[0] !== "VM3") return null;
  if (parts[1] === "m") return { v: 3, t: KIND_META, id: parts[2], dir: parts[3], name: unb64Text(parts[4]), size: Number(parts[5]), type: unb64Text(parts[6]), sha256: parts[7], chunkSize: Number(parts[8]), totalChunks: Number(parts[9]), parityGroupSize: Number(parts[10]) };
  if (parts[1] === "d") return { v: 3, t: KIND_DATA, id: parts[2], dir: parts[3], i: Number(parts[4]), n: Number(parts[5]), l: Number(parts[6]), s: Number(parts[7]), h: parts[8], z: Number(parts[9]), c: Number(parts[10]), p: parts[11] };
  if (parts[1] === "p") return { v: 3, t: KIND_PARITY, id: parts[2], dir: parts[3], g: Number(parts[4]), n: Number(parts[5]), s: Number(parts[6]), h: parts[7], z: Number(parts[8]), c: Number(parts[9]), p: parts[10] };
  return null;
}

async function scanLoop() {
  if (rxVideo.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && !rxState.done) {
    const frames = await scanFrames();
    if (frames.length > 0) {
      for (const frame of frames) await acceptFrame(frame);
    }
  }
  requestAnimationFrame(scanLoop);
}

async function scanFrames() {
  const vw = rxVideo.videoWidth;
  const vh = rxVideo.videoHeight;
  if (!vw || !vh) return [];
  const side = Math.floor(Math.min(vw, vh) * (Number($("#scan-size").value) / 100));
  const sx = Math.floor((vw - side) / 2);
  const sy = Math.floor((vh - side) / 2);
  rxCanvas.width = side;
  rxCanvas.height = side;
  rx.drawImage(rxVideo, sx, sy, side, side, 0, 0, side, side);
  const found = [];
  if (barcodeDetector) {
    try {
      const codes = await barcodeDetector.detect(rxCanvas);
      for (const code of codes) {
        if (code.rawValue?.startsWith("VM3|")) {
          const frame = decodeFrame(code.rawValue);
          if (frame) found.push(frame);
        }
      }
      if (found.length) return dedupe(found);
    } catch {
      barcodeDetector = null;
    }
  }
  for (const crop of candidateCrops(side)) {
    const image = rx.getImageData(crop.x, crop.y, crop.size, crop.size);
    const result = jsQR(image.data, image.width, image.height, { inversionAttempts: "attemptBoth" });
    if (result?.data?.startsWith("VM3|")) {
      const frame = decodeFrame(result.data);
      if (frame) found.push(frame);
    }
  }
  return dedupe(found);
}

function candidateCrops(side) {
  const crops = [{ x: 0, y: 0, size: side }];
  for (const grid of [2, 3, 4]) {
    const cell = Math.floor(side / grid);
    const pad = Math.floor(cell * 0.08);
    for (let row = 0; row < grid; row += 1) {
      for (let col = 0; col < grid; col += 1) {
        const x = clamp(col * cell - pad, 0, side - 1);
        const y = clamp(row * cell - pad, 0, side - 1);
        crops.push({ x, y, size: Math.min(cell + pad * 2, side - x, side - y) });
      }
    }
  }
  return crops;
}

async function setupBarcodeDetector() {
  barcodeDetector = null;
  if (!("BarcodeDetector" in window)) return;
  try {
    const formats = await window.BarcodeDetector.getSupportedFormats();
    if (formats.includes("qr_code")) barcodeDetector = new window.BarcodeDetector({ formats: ["qr_code"] });
  } catch {
    barcodeDetector = null;
  }
}

async function acceptFrame(frame) {
  if (!frame || frame.v !== 3 || !frame.id || rxState.done) return;
  if (rxState.transferId !== frame.id) {
    resetReceiver(false);
    rxState.transferId = frame.id;
    rxState.startedAt = Date.now();
  }
  decodedCount += 1;
  if (frame.t === KIND_META) {
    rxState.meta = frame;
    rxState.totalChunks = frame.totalChunks;
  } else if (frame.t === KIND_DATA) {
    ensureMeta(frame);
    const payload = base64ToBytes(frame.p);
    if (payload.length === frame.l && crc32(payload) === frame.c && !rxState.chunks.has(frame.i)) rxState.chunks.set(frame.i, payload);
  } else if (frame.t === KIND_PARITY) {
    ensureMeta(frame);
    const payload = base64ToBytes(frame.p);
    if (payload.length === (rxState.meta?.chunkSize || frame.z) && crc32(payload) === frame.c && !rxState.parity.has(frame.g)) rxState.parity.set(frame.g, payload);
  }
  recoverMissing();
  updateAck();
  updateRxStats();
  if (rxState.meta && rxState.chunks.size >= rxState.totalChunks) await finishReceive();
}

function ensureMeta(frame) {
  if (rxState.meta) return;
  rxState.meta = { id: frame.id, dir: frame.dir, name: `visualmodem-${frame.id}.bin`, size: frame.s, type: "application/octet-stream", sha256: frame.h, chunkSize: frame.z, totalChunks: frame.n, parityGroupSize: Number($("#parity-size").value) };
  rxState.totalChunks = frame.n;
}

function recoverMissing() {
  if (!rxState.meta) return;
  const chunkSize = rxState.meta.chunkSize;
  const groupSize = rxState.meta.parityGroupSize;
  for (const [group, parity] of rxState.parity.entries()) {
    const start = group * groupSize;
    const end = Math.min(rxState.totalChunks, start + groupSize);
    const missing = [];
    const recovered = new Uint8Array(parity);
    for (let index = start; index < end; index += 1) {
      const chunk = rxState.chunks.get(index);
      if (!chunk) {
        missing.push(index);
        continue;
      }
      for (let i = 0; i < chunkSize; i += 1) recovered[i] ^= chunk[i] ?? 0;
    }
    if (missing.length === 1 && !rxState.chunks.has(missing[0])) {
      const expected = missing[0] === rxState.totalChunks - 1 ? rxState.meta.size - missing[0] * chunkSize : chunkSize;
      rxState.chunks.set(missing[0], recovered.slice(0, expected));
      rxState.recovered.add(missing[0]);
    }
  }
}

async function finishReceive() {
  rxState.done = true;
  const chunks = [];
  for (let i = 0; i < rxState.totalChunks; i += 1) chunks.push(rxState.chunks.get(i));
  const fileBytes = concatBytes(chunks).slice(0, rxState.meta.size);
  const sha = await sha256Hex(fileBytes);
  const ok = sha === rxState.meta.sha256;
  if (!ok) {
    rxStats.textContent = `校验失败：${sha.slice(0, 12)}`;
    rxState.done = false;
    return;
  }
  addRecord({ direction: rxState.meta.dir, name: rxState.meta.name, size: rxState.meta.size, mode: "phase2-qr", ok: true, sha256: sha, elapsed: Date.now() - rxState.startedAt });
  if ($("#save-policy").value === "download") {
    const url = URL.createObjectURL(new Blob([fileBytes], { type: rxState.meta.type }));
    rxStats.innerHTML = `接收完成：${rxState.meta.name}，${formatBytes(fileBytes.length)}。<a href="${url}" download="${escapeHtml(rxState.meta.name)}">保存文件</a>`;
  } else {
    rxStats.textContent = `接收完成：${rxState.meta.name}，${formatBytes(fileBytes.length)}。`;
  }
}

function resetReceiver(show = true) {
  rxState.transferId = null;
  rxState.meta = null;
  rxState.totalChunks = 0;
  rxState.chunks.clear();
  rxState.parity.clear();
  rxState.recovered.clear();
  rxState.done = false;
  decodedCount = 0;
  ackOutput.value = "";
  if (show) rxStats.textContent = "已清空，等待接收";
}

function missingChunks() {
  if (!rxState.totalChunks) return [];
  const out = [];
  for (let i = 0; i < rxState.totalChunks; i += 1) if (!rxState.chunks.has(i)) out.push(i);
  return out;
}

function updateAck() {
  if (!rxState.transferId) return;
  ackOutput.value = `ACK2|${rxState.transferId}|${toRanges(missingChunks())}`;
}

function updateRxStats() {
  const total = rxState.totalChunks || "?";
  const missing = rxState.totalChunks ? rxState.totalChunks - rxState.chunks.size : "?";
  const elapsed = rxState.startedAt ? Math.max(1, (Date.now() - rxState.startedAt) / 1000) : 1;
  const speed = `${(rxState.chunks.size / elapsed).toFixed(1)} 块/秒`;
  rxStats.textContent = `接收中：${rxState.chunks.size}/${total}，缺失 ${missing}，冗余 ${rxState.parity.size} 组，恢复 ${rxState.recovered.size}，速度 ${speed}`;
}

function taskSummary(task) {
  return `任务 ${task.id}：${task.dataFrames.length} 数据块，${task.parityFrames.length} 冗余块，同屏 ${$("#send-grid").value}x${$("#send-grid").value}`;
}

function dedupe(frames) {
  const seen = new Set();
  return frames.filter((frame) => {
    const key = `${frame.id}:${frame.t}:${frame.i ?? frame.g ?? "m"}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function addRecord(record) {
  if ($("#log-enabled").value !== "yes") return;
  const records = loadRecords();
  records.unshift({ ...record, time: new Date().toISOString() });
  localStorage.setItem("visualmodem.phase2.records", JSON.stringify(records.slice(0, 200)));
}

function loadRecords() {
  return JSON.parse(localStorage.getItem("visualmodem.phase2.records") || "[]");
}

function renderRecords() {
  const records = loadRecords();
  $("#records-table").innerHTML = `<table><thead><tr><th>时间</th><th>方向</th><th>文件</th><th>大小</th><th>结果</th><th>耗时</th></tr></thead><tbody>${records.map((item) => `<tr><td>${item.time}</td><td>${item.direction}</td><td>${escapeHtml(item.name)}</td><td>${formatBytes(item.size)}</td><td>${item.ok ? "成功" : "失败"}</td><td>${((item.elapsed || 0) / 1000).toFixed(1)}s</td></tr>`).join("")}</tbody></table>`;
}

function toRanges(values) {
  if (!values.length) return "";
  const ranges = [];
  let start = values[0];
  let last = values[0];
  for (let i = 1; i <= values.length; i += 1) {
    if (values[i] === last + 1) {
      last = values[i];
      continue;
    }
    ranges.push(start === last ? `${start}` : `${start}-${last}`);
    start = values[i];
    last = values[i];
  }
  return ranges.join(",");
}

function bytesToBase64(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return toBase64Url(btoa(binary));
}

function base64ToBytes(value) {
  const binary = atob(fromBase64Url(value));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function b64Text(value) {
  return toBase64Url(btoa(unescape(encodeURIComponent(value))));
}

function unb64Text(value) {
  return decodeURIComponent(escape(atob(fromBase64Url(value))));
}

function toBase64Url(value) {
  return value.replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function fromBase64Url(value) {
  const base64 = value.replaceAll("-", "+").replaceAll("_", "/");
  return base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
}

function concatBytes(chunks) {
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

async function sha256Hex(bytes) {
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let i = 0; i < 8; i += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function shuffle(values) {
  const result = [...values];
  crypto.getRandomValues(new Uint32Array(result.length)).forEach((random, index) => {
    const target = index + (random % (result.length - index));
    [result[index], result[target]] = [result[target], result[index]];
  });
  return result;
}

function randomId() {
  return [...crypto.getRandomValues(new Uint8Array(6))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function downloadText(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[char]);
}

function drawIdle() {
  tx.fillStyle = "#f6f8fb";
  tx.fillRect(0, 0, txCanvas.width, txCanvas.height);
  tx.fillStyle = "#293341";
  tx.font = "30px system-ui, sans-serif";
  tx.textAlign = "center";
  tx.fillText("等待生成 Phase 2 任务", txCanvas.width / 2, txCanvas.height / 2);
}

drawIdle();
scanGuide.style.width = `${DEFAULTS.scanSize}%`;
