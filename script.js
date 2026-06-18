const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => Array.from(document.querySelectorAll(selector));

const state = {
  canvasWidth: 800,
  canvasHeight: 600,
  backgroundColor: '#ffffff',
  tool: 'brush',
  brushColor: '#111111',
  fillColor: '#ffcc00',
  brushSize: 4,
  activeLayerId: null,
  layers: [], // bottom -> top
  history: [],
  redo: [],
  drawing: false,
  movingLayer: false,
  resizingLayer: false,
  resizingCanvas: false,
  shapeStart: null,
  lastPoint: null,
  stampMouse: null,
  currentStamp: { type: 'emoji', value: '⭐' },
  customStampImage: null,
};

const dom = {
  startModal: $('#startModal'),
  canvasWidthInput: $('#canvasWidthInput'),
  canvasHeightInput: $('#canvasHeightInput'),
  backgroundColorInput: $('#backgroundColorInput'),
  createCanvasBtn: $('#createCanvasBtn'),
  newProjectBtn: $('#newProjectBtn'),
  canvasStage: $('#canvasStage'),
  canvasOuter: $('#canvasOuter'),
  previewCanvas: $('#previewCanvas'),
  selectionBox: $('#selectionBox'),
  canvasResizeHandle: $('#canvasResizeHandle'),
  layersList: $('#layersList'),
  canvasInfo: $('#canvasInfo'),
  status: $('#status'),
  brushColor: $('#brushColor'),
  fillColor: $('#fillColor'),
  swatches: $('#swatches'),
  shapeType: $('#shapeType'),
  polygonSides: $('#polygonSides'),
  starR1: $('#starR1'),
  starR2: $('#starR2'),
  shapeFilled: $('#shapeFilled'),
  stampGrid: $('#stampGrid'),
  stampPreview: $('#stampPreview'),
  customStampInput: $('#customStampInput'),
  loadSdpInput: $('#loadSdpInput'),
};

const defaultStamps = ['⭐', '❤️', '🔥', '✅'];
const swatchColors = [
  '#000000', '#ffffff', '#ff0000', '#00a651',
  '#0057ff', '#ffcc00', '#ff7a00', '#9b51e0',
  '#00c2ff', '#ff4fa3', '#7b3f00', '#808080',
];

function uid(prefix = 'id') {
  return `${prefix}_${Date.now()}_${Math.random().toString(16).slice(2)}`;
}

function setStatus(text) {
  dom.status.textContent = text;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  const bigint = parseInt(clean.length === 3 ? clean.split('').map(c => c + c).join('') : clean, 16);
  return [(bigint >> 16) & 255, (bigint >> 8) & 255, bigint & 255, 255];
}

function pointsEqual(data, index, color) {
  return data[index] === color[0] && data[index + 1] === color[1] && data[index + 2] === color[2] && data[index + 3] === color[3];
}

function getMouse(e) {
  const rect = dom.canvasStage.getBoundingClientRect();
  return {
    x: clamp(e.clientX - rect.left, 0, state.canvasWidth),
    y: clamp(e.clientY - rect.top, 0, state.canvasHeight),
  };
}

function layerById(id) {
  return state.layers.find(layer => layer.id === id);
}

function activeLayer() {
  return layerById(state.activeLayerId);
}

function makeCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  canvas.className = 'layer-canvas';
  return canvas;
}

function resizePreview() {
  dom.previewCanvas.width = state.canvasWidth;
  dom.previewCanvas.height = state.canvasHeight;
  dom.previewCanvas.style.width = state.canvasWidth + 'px';
  dom.previewCanvas.style.height = state.canvasHeight + 'px';
}

function setupCanvasSize(width, height) {
  state.canvasWidth = Math.round(width);
  state.canvasHeight = Math.round(height);
  dom.canvasStage.style.width = state.canvasWidth + 'px';
  dom.canvasStage.style.height = state.canvasHeight + 'px';
  dom.canvasInfo.textContent = `${state.canvasWidth}×${state.canvasHeight}`;
  resizePreview();
}

function clearStageLayerCanvases() {
  $$('.layer-canvas').forEach(canvas => canvas.remove());
}

function createBackgroundLayer(color) {
  const canvas = makeCanvas(state.canvasWidth, state.canvasHeight);
  const layer = {
    id: 'background',
    name: 'Background',
    type: 'background',
    x: 0,
    y: 0,
    width: state.canvasWidth,
    height: state.canvasHeight,
    canvas,
  };
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return layer;
}

function createDrawingLayer(name = null, x = 0, y = 0, width = state.canvasWidth, height = state.canvasHeight) {
  const canvas = makeCanvas(width, height);
  return {
    id: uid('drawing'),
    name: name || `Drawing Layer ${state.layers.filter(l => l.type === 'drawing').length + 1}`,
    type: 'drawing',
    x,
    y,
    width,
    height,
    canvas,
  };
}

function createShapeLayer(shape) {
  const canvas = makeCanvas(shape.width, shape.height);
  const layer = {
    id: uid('shape'),
    name: `Shape Layer ${state.layers.filter(l => l.type === 'shape').length + 1}`,
    type: 'shape',
    x: shape.x,
    y: shape.y,
    width: shape.width,
    height: shape.height,
    canvas,
    shape,
  };
  drawShapeLayer(layer);
  return layer;
}

function applyLayerCanvasStyle(layer) {
  layer.canvas.style.left = layer.x + 'px';
  layer.canvas.style.top = layer.y + 'px';
  layer.canvas.style.width = layer.width + 'px';
  layer.canvas.style.height = layer.height + 'px';
  layer.canvas.style.zIndex = String(state.layers.indexOf(layer) + 1);
}

function renderStage() {
  clearStageLayerCanvases();
  state.layers.forEach(layer => {
    applyLayerCanvasStyle(layer);
    dom.canvasStage.insertBefore(layer.canvas, dom.previewCanvas);
  });
  drawActiveSelection();
  renderLayersList();
}

function drawActiveSelection() {
  const layer = activeLayer();
  if (!layer) {
    dom.selectionBox.classList.add('hidden');
    return;
  }
  dom.selectionBox.classList.toggle('hidden', false);
  dom.selectionBox.style.left = layer.x + 'px';
  dom.selectionBox.style.top = layer.y + 'px';
  dom.selectionBox.style.width = layer.width + 'px';
  dom.selectionBox.style.height = layer.height + 'px';
}

function renderLayersList() {
  dom.layersList.innerHTML = '';
  [...state.layers].reverse().forEach(layer => {
    const item = document.createElement('div');
    item.className = 'layer-item' + (layer.id === state.activeLayerId ? ' active' : '');
    item.dataset.id = layer.id;
    item.innerHTML = `
      <div class="layer-title">
        <span>${layer.name}</span>
        <span>${layer.type}</span>
      </div>
      <div class="layer-meta">${Math.round(layer.width)}×${Math.round(layer.height)} | x:${Math.round(layer.x)}, y:${Math.round(layer.y)}</div>
    `;
    item.addEventListener('click', () => {
      state.activeLayerId = layer.id;
      drawActiveSelection();
      renderLayersList();
      setStatus(`Активный слой: ${layer.name}`);
    });
    dom.layersList.appendChild(item);
  });
}

function initProject(width = 800, height = 600, bgColor = '#ffffff') {
  state.layers = [];
  state.history = [];
  state.redo = [];
  state.backgroundColor = bgColor;
  setupCanvasSize(width, height);
  const bg = createBackgroundLayer(bgColor);
  const drawing = createDrawingLayer('Drawing Layer 1');
  state.layers.push(bg, drawing);
  state.activeLayerId = drawing.id;
  renderStage();
  saveSnapshot(false);
  setStatus('Холст создан. Можно рисовать.');
}

function setTool(tool) {
  state.tool = tool;
  $$('.tool').forEach(btn => btn.classList.toggle('active', btn.dataset.tool === tool));
  setStatus(`Выбран инструмент: ${tool}`);
}

function ensureDrawingLayer() {
  const layer = activeLayer();
  if (!layer || layer.type !== 'drawing') {
    setStatus('Этот инструмент работает только на Drawing Layer. Создайте или выберите слой рисования.');
    return null;
  }
  return layer;
}

function drawLine(layer, p1, p2, color, size) {
  const ctx = layer.canvas.getContext('2d');
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = color;
  ctx.lineWidth = size;
  ctx.beginPath();
  ctx.moveTo(p1.x - layer.x, p1.y - layer.y);
  ctx.lineTo(p2.x - layer.x, p2.y - layer.y);
  ctx.stroke();
}

function drawStamp(layer, point) {
  const ctx = layer.canvas.getContext('2d');
  const localX = point.x - layer.x;
  const localY = point.y - layer.y;
  const size = Math.max(28, state.brushSize * 3);
  if (state.currentStamp.type === 'image' && state.customStampImage) {
    ctx.drawImage(state.customStampImage, localX - size / 2, localY - size / 2, size, size);
  } else {
    ctx.font = `${size}px Arial`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(state.currentStamp.value, localX, localY);
  }
}

function drawStampIndicator(point) {
  const ctx = dom.previewCanvas.getContext('2d');
  clearPreview();
  if (state.tool !== 'stamp' || !point) return;
  const size = Math.max(28, state.brushSize * 3);
  ctx.save();
  ctx.globalAlpha = 0.65;
  ctx.strokeStyle = '#315cff';
  ctx.lineWidth = 2;
  ctx.setLineDash([5, 4]);
  ctx.strokeRect(point.x - size / 2, point.y - size / 2, size, size);
  if (state.currentStamp.type === 'emoji') {
    ctx.font = `${size}px Arial`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(state.currentStamp.value, point.x, point.y);
  } else if (state.customStampImage) {
    ctx.drawImage(state.customStampImage, point.x - size / 2, point.y - size / 2, size, size);
  }
  ctx.restore();
}

function clearPreview() {
  const ctx = dom.previewCanvas.getContext('2d');
  ctx.clearRect(0, 0, dom.previewCanvas.width, dom.previewCanvas.height);
}

function normalizeRect(start, end, keepRatio = false) {
  let x1 = start.x;
  let y1 = start.y;
  let x2 = end.x;
  let y2 = end.y;
  if (keepRatio) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const size = Math.min(Math.abs(dx), Math.abs(dy));
    x2 = x1 + Math.sign(dx || 1) * size;
    y2 = y1 + Math.sign(dy || 1) * size;
  }
  const x = Math.min(x1, x2);
  const y = Math.min(y1, y2);
  const width = Math.abs(x2 - x1);
  const height = Math.abs(y2 - y1);
  return { x, y, width, height };
}

function drawShapeOnContext(ctx, shape, ox = 0, oy = 0, scaleX = 1, scaleY = 1) {
  const x = ox;
  const y = oy;
  const w = shape.width * scaleX;
  const h = shape.height * scaleY;
  ctx.save();
  ctx.lineWidth = shape.strokeWidth;
  ctx.strokeStyle = shape.strokeColor;
  ctx.fillStyle = shape.fillColor;
  ctx.beginPath();

  if (shape.kind === 'rect') {
    ctx.rect(x, y, w, h);
  }

  if (shape.kind === 'oval') {
    ctx.ellipse(x + w / 2, y + h / 2, Math.abs(w / 2), Math.abs(h / 2), 0, 0, Math.PI * 2);
  }

  if (shape.kind === 'polygon') {
    const sides = Math.max(3, Number(shape.sides) || 3);
    const cx = x + w / 2;
    const cy = y + h / 2;
    const rx = Math.abs(w / 2);
    const ry = Math.abs(h / 2);
    for (let i = 0; i < sides; i++) {
      const angle = -Math.PI / 2 + i * Math.PI * 2 / sides;
      const px = cx + Math.cos(angle) * rx;
      const py = cy + Math.sin(angle) * ry;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  if (shape.kind === 'star') {
    const points = Math.max(3, Number(shape.sides) || 5);
    const cx = x + w / 2;
    const cy = y + h / 2;
    const maxR = Math.min(Math.abs(w), Math.abs(h)) / 2;
    const r1 = clamp((Number(shape.r1) || 50) / 100, 0.05, 1) * maxR;
    const r2 = clamp((Number(shape.r2) || 25) / 100, 0.05, 1) * maxR;
    for (let i = 0; i < points * 2; i++) {
      const radius = i % 2 === 0 ? r1 : r2;
      const angle = -Math.PI / 2 + i * Math.PI / points;
      const px = cx + Math.cos(angle) * radius;
      const py = cy + Math.sin(angle) * radius;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  if (shape.filled) ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawShapePreview(rect) {
  clearPreview();
  if (rect.width < 2 || rect.height < 2) return;
  const ctx = dom.previewCanvas.getContext('2d');
  const shape = buildShapeFromRect(rect);
  ctx.globalAlpha = 0.75;
  drawShapeOnContext(ctx, shape, shape.x, shape.y, 1, 1);
  ctx.globalAlpha = 1;
}

function buildShapeFromRect(rect) {
  return {
    kind: dom.shapeType.value,
    x: rect.x,
    y: rect.y,
    width: Math.max(1, rect.width),
    height: Math.max(1, rect.height),
    strokeColor: state.brushColor,
    fillColor: state.fillColor,
    strokeWidth: state.brushSize,
    filled: dom.shapeFilled.checked,
    sides: Math.max(3, Number(dom.polygonSides.value) || 3),
    r1: Number(dom.starR1.value) || 50,
    r2: Number(dom.starR2.value) || 25,
  };
}

function drawShapeLayer(layer) {
  layer.canvas.width = Math.max(1, Math.round(layer.width));
  layer.canvas.height = Math.max(1, Math.round(layer.height));
  const ctx = layer.canvas.getContext('2d');
  ctx.clearRect(0, 0, layer.canvas.width, layer.canvas.height);
  const localShape = { ...layer.shape, x: 0, y: 0, width: layer.width, height: layer.height };
  drawShapeOnContext(ctx, localShape, 0, 0, 1, 1);
}

function addLayerAboveCurrent(newLayer) {
  const activeIndex = state.layers.findIndex(l => l.id === state.activeLayerId);
  const index = activeIndex >= 0 ? activeIndex + 1 : state.layers.length;
  state.layers.splice(index, 0, newLayer);
  state.activeLayerId = newLayer.id;
  renderStage();
}

function saveSnapshot(clearRedo = true) {
  const snapshot = serializeProject(false);
  state.history.push(snapshot);
  if (state.history.length > 4) state.history.shift();
  if (clearRedo) state.redo = [];
}

function restoreSnapshot(snapshot) {
  const data = typeof snapshot === 'string' ? JSON.parse(snapshot) : snapshot;
  loadProjectData(data, false);
}

function undo() {
  if (state.history.length <= 1) {
    setStatus('Undo: нет действий для отмены.');
    return;
  }
  const current = state.history.pop();
  state.redo.push(current);
  const previous = state.history[state.history.length - 1];
  restoreSnapshot(previous);
  setStatus('Undo выполнен.');
}

function redo() {
  if (!state.redo.length) {
    setStatus('Redo: нет действий для повтора.');
    return;
  }
  const snapshot = state.redo.pop();
  restoreSnapshot(snapshot);
  state.history.push(snapshot);
  if (state.history.length > 4) state.history.shift();
  setStatus('Redo выполнен.');
}

function floodFill(layer, point) {
  const x = Math.floor(point.x - layer.x);
  const y = Math.floor(point.y - layer.y);
  if (x < 0 || y < 0 || x >= layer.canvas.width || y >= layer.canvas.height) return false;

  const ctx = layer.canvas.getContext('2d');
  const image = ctx.getImageData(0, 0, layer.canvas.width, layer.canvas.height);
  const data = image.data;
  const width = image.width;
  const height = image.height;
  const startIndex = (y * width + x) * 4;
  const target = [data[startIndex], data[startIndex + 1], data[startIndex + 2], data[startIndex + 3]];
  const replacement = hexToRgb(state.fillColor);

  if (target[0] === replacement[0] && target[1] === replacement[1] && target[2] === replacement[2] && target[3] === replacement[3]) {
    return false;
  }

  const stack = [[x, y]];
  while (stack.length) {
    const [cx, cy] = stack.pop();
    if (cx < 0 || cy < 0 || cx >= width || cy >= height) continue;
    const idx = (cy * width + cx) * 4;
    if (!pointsEqual(data, idx, target)) continue;
    data[idx] = replacement[0];
    data[idx + 1] = replacement[1];
    data[idx + 2] = replacement[2];
    data[idx + 3] = replacement[3];
    stack.push([cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]);
  }
  ctx.putImageData(image, 0, 0);
  return true;
}

function moveActiveLayerStart(e) {
  const layer = activeLayer();
  if (!layer || layer.type === 'background') return false;
  if (!e.ctrlKey) return false;
  const p = getMouse(e);
  state.movingLayer = {
    startX: p.x,
    startY: p.y,
    layerX: layer.x,
    layerY: layer.y,
  };
  saveSnapshot();
  return true;
}

function moveActiveLayer(e) {
  if (!state.movingLayer) return;
  const layer = activeLayer();
  const p = getMouse(e);
  const dx = p.x - state.movingLayer.startX;
  const dy = p.y - state.movingLayer.startY;
  layer.x = clamp(state.movingLayer.layerX + dx, 0, state.canvasWidth - layer.width);
  layer.y = clamp(state.movingLayer.layerY + dy, 0, state.canvasHeight - layer.height);
  applyLayerCanvasStyle(layer);
  drawActiveSelection();
  renderLayersList();
}

function endMoveActiveLayer() {
  if (state.movingLayer) {
    state.movingLayer = false;
    saveSnapshot(false);
    setStatus('Слой перемещён.');
  }
}

function startLayerResize(e) {
  const handle = e.target.dataset.handle;
  const layer = activeLayer();
  if (!handle || !layer || layer.type === 'background') return;
  e.preventDefault();
  e.stopPropagation();
  saveSnapshot();
  const p = getMouse(e);
  state.resizingLayer = {
    handle,
    startX: p.x,
    startY: p.y,
    layerX: layer.x,
    layerY: layer.y,
    layerW: layer.width,
    layerH: layer.height,
    dataUrl: layer.type === 'drawing' ? layer.canvas.toDataURL('image/png') : null,
  };
}

function updateLayerResize(e) {
  if (!state.resizingLayer) return;
  const layer = activeLayer();
  const p = getMouse(e);
  const r = state.resizingLayer;
  let left = r.layerX;
  let top = r.layerY;
  let right = r.layerX + r.layerW;
  let bottom = r.layerY + r.layerH;

  if (r.handle.includes('e')) right = p.x;
  if (r.handle.includes('w')) left = p.x;
  if (r.handle.includes('s')) bottom = p.y;
  if (r.handle.includes('n')) top = p.y;

  left = clamp(left, 0, right - 20);
  top = clamp(top, 0, bottom - 20);
  right = clamp(right, left + 20, state.canvasWidth);
  bottom = clamp(bottom, top + 20, state.canvasHeight);

  if (e.shiftKey) {
    const ratio = r.layerW / r.layerH;
    let newW = right - left;
    let newH = bottom - top;
    if (newW / newH > ratio) newW = newH * ratio;
    else newH = newW / ratio;

    if (r.handle.includes('w')) left = right - newW;
    else right = left + newW;
    if (r.handle.includes('n')) top = bottom - newH;
    else bottom = top + newH;

    if (left < 0) { right -= left; left = 0; }
    if (top < 0) { bottom -= top; top = 0; }
    if (right > state.canvasWidth) { left -= right - state.canvasWidth; right = state.canvasWidth; }
    if (bottom > state.canvasHeight) { top -= bottom - state.canvasHeight; bottom = state.canvasHeight; }
  }

  layer.x = Math.round(left);
  layer.y = Math.round(top);
  layer.width = Math.round(right - left);
  layer.height = Math.round(bottom - top);

  scaleLayerContent(layer, r);
  applyLayerCanvasStyle(layer);
  drawActiveSelection();
  renderLayersList();
}

function scaleLayerContent(layer, resizeInfo) {
  if (layer.type === 'shape') {
    layer.shape.width = layer.width;
    layer.shape.height = layer.height;
    drawShapeLayer(layer);
    return;
  }

  if (layer.type === 'drawing') {
    const img = new Image();
    img.onload = () => {
      layer.canvas.width = Math.max(1, Math.round(layer.width));
      layer.canvas.height = Math.max(1, Math.round(layer.height));
      const ctx = layer.canvas.getContext('2d');
      ctx.clearRect(0, 0, layer.canvas.width, layer.canvas.height);
      ctx.drawImage(img, 0, 0, layer.canvas.width, layer.canvas.height);
    };
    img.src = resizeInfo.dataUrl;
  }
}

function endLayerResize() {
  if (state.resizingLayer) {
    state.resizingLayer = false;
    saveSnapshot(false);
    setStatus('Размер слоя изменён.');
  }
}

function startCanvasResize(e) {
  e.preventDefault();
  e.stopPropagation();
  saveSnapshot();
  const p = getMouse(e);
  state.resizingCanvas = {
    startX: p.x,
    startY: p.y,
    width: state.canvasWidth,
    height: state.canvasHeight,
  };
}

function updateCanvasResize(e) {
  if (!state.resizingCanvas) return;
  const p = getMouse(e);
  const newW = Math.max(120, state.resizingCanvas.width + (p.x - state.resizingCanvas.startX));
  const newH = Math.max(120, state.resizingCanvas.height + (p.y - state.resizingCanvas.startY));
  resizeCanvasAndBackground(newW, newH);
}

function endCanvasResize() {
  if (state.resizingCanvas) {
    state.resizingCanvas = false;
    saveSnapshot(false);
    setStatus('Размер холста изменён.');
  }
}

function resizeCanvasAndBackground(width, height) {
  const oldW = state.canvasWidth;
  const oldH = state.canvasHeight;
  setupCanvasSize(width, height);
  const bg = state.layers.find(l => l.type === 'background');
  if (bg) {
    bg.width = state.canvasWidth;
    bg.height = state.canvasHeight;
    bg.canvas.width = state.canvasWidth;
    bg.canvas.height = state.canvasHeight;
    const ctx = bg.canvas.getContext('2d');
    ctx.fillStyle = state.backgroundColor;
    ctx.fillRect(0, 0, bg.canvas.width, bg.canvas.height);
  }

  state.layers.forEach(layer => {
    if (layer.type !== 'background') {
      layer.x = clamp(layer.x, 0, Math.max(0, state.canvasWidth - layer.width));
      layer.y = clamp(layer.y, 0, Math.max(0, state.canvasHeight - layer.height));
    }
    applyLayerCanvasStyle(layer);
  });
  drawActiveSelection();
  renderLayersList();
}

function moveLayer(direction) {
  const layer = activeLayer();
  if (!layer || layer.type === 'background') {
    setStatus('Фоновый слой перемещать нельзя.');
    return;
  }
  const index = state.layers.findIndex(l => l.id === layer.id);
  const newIndex = index + direction;
  if (newIndex <= 0 || newIndex >= state.layers.length) {
    setStatus('Дальше переместить нельзя.');
    return;
  }
  saveSnapshot();
  [state.layers[index], state.layers[newIndex]] = [state.layers[newIndex], state.layers[index]];
  renderStage();
  saveSnapshot(false);
  setStatus('Порядок слоёв изменён.');
}

function deleteActiveLayer() {
  const layer = activeLayer();
  if (!layer || layer.type === 'background') {
    setStatus('Фоновый слой удалить нельзя.');
    return;
  }
  saveSnapshot();
  state.layers = state.layers.filter(l => l.id !== layer.id);
  const topEditable = [...state.layers].reverse().find(l => l.type !== 'background');
  state.activeLayerId = topEditable ? topEditable.id : 'background';
  renderStage();
  saveSnapshot(false);
  setStatus('Слой удалён.');
}

function serializeProject(includeHistory = true) {
  const data = {
    version: 1,
    canvasWidth: state.canvasWidth,
    canvasHeight: state.canvasHeight,
    backgroundColor: state.backgroundColor,
    brushColor: state.brushColor,
    fillColor: state.fillColor,
    brushSize: state.brushSize,
    activeLayerId: state.activeLayerId,
    layers: state.layers.map(layer => ({
      id: layer.id,
      name: layer.name,
      type: layer.type,
      x: layer.x,
      y: layer.y,
      width: layer.width,
      height: layer.height,
      image: layer.type === 'drawing' || layer.type === 'background' ? layer.canvas.toDataURL('image/png') : null,
      shape: layer.type === 'shape' ? layer.shape : null,
    })),
  };
  if (includeHistory) {
    data.history = state.history.slice(-4);
    data.redo = state.redo.slice(-4);
  }
  return JSON.stringify(data, null, 2);
}

function loadImageToCanvas(canvas, dataUrl, callback = null) {
  const img = new Image();
  img.onload = () => {
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    if (callback) callback();
  };
  img.src = dataUrl;
}

function loadProjectData(data, resetHistory = true) {
  state.canvasWidth = Number(data.canvasWidth) || 800;
  state.canvasHeight = Number(data.canvasHeight) || 600;
  state.backgroundColor = data.backgroundColor || '#ffffff';
  state.brushColor = data.brushColor || '#111111';
  state.fillColor = data.fillColor || '#ffcc00';
  state.brushSize = Number(data.brushSize) || 4;
  dom.brushColor.value = state.brushColor;
  dom.fillColor.value = state.fillColor;
  const brushRadio = $(`input[name="brushSize"][value="${state.brushSize}"]`);
  if (brushRadio) brushRadio.checked = true;

  setupCanvasSize(state.canvasWidth, state.canvasHeight);
  state.layers = [];

  const incomingLayers = Array.isArray(data.layers) ? data.layers : [];
  incomingLayers.forEach(saved => {
    let layer;
    if (saved.type === 'background') {
      layer = createBackgroundLayer(state.backgroundColor);
      layer.id = 'background';
      layer.name = saved.name || 'Background';
    } else if (saved.type === 'shape') {
      layer = createShapeLayer(saved.shape || {
        kind: 'rect', x: saved.x || 0, y: saved.y || 0, width: saved.width || 100, height: saved.height || 100,
        strokeColor: state.brushColor, fillColor: state.fillColor, strokeWidth: state.brushSize, filled: true,
      });
      layer.id = saved.id || uid('shape');
      layer.name = saved.name || 'Shape Layer';
    } else {
      layer = createDrawingLayer(saved.name || 'Drawing Layer', saved.x || 0, saved.y || 0, saved.width || state.canvasWidth, saved.height || state.canvasHeight);
      layer.id = saved.id || uid('drawing');
    }

    layer.x = saved.x || 0;
    layer.y = saved.y || 0;
    layer.width = saved.width || layer.width;
    layer.height = saved.height || layer.height;

    if (saved.image && saved.type !== 'shape') {
      layer.canvas.width = Math.max(1, Math.round(layer.width));
      layer.canvas.height = Math.max(1, Math.round(layer.height));
      loadImageToCanvas(layer.canvas, saved.image);
    }
    if (layer.type === 'shape') drawShapeLayer(layer);
    state.layers.push(layer);
  });

  if (!state.layers.some(l => l.type === 'background')) {
    state.layers.unshift(createBackgroundLayer(state.backgroundColor));
  }
  if (!state.layers.some(l => l.type === 'drawing')) {
    state.layers.push(createDrawingLayer('Drawing Layer 1'));
  }

  state.layers.sort((a, b) => a.type === 'background' ? -1 : b.type === 'background' ? 1 : 0);
  state.activeLayerId = data.activeLayerId && state.layers.some(l => l.id === data.activeLayerId)
    ? data.activeLayerId
    : [...state.layers].reverse().find(l => l.type !== 'background')?.id || 'background';

  renderStage();

  if (resetHistory) {
    state.history = Array.isArray(data.history) ? data.history.slice(-4) : [];
    state.redo = Array.isArray(data.redo) ? data.redo.slice(-4) : [];
    if (!state.history.length) saveSnapshot(false);
  }
}

function downloadBlob(filename, type, content) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function filename(ext) {
  const d = new Date();
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.${ext}`;
}

function compositeToCanvas() {
  const out = document.createElement('canvas');
  out.width = state.canvasWidth;
  out.height = state.canvasHeight;
  const ctx = out.getContext('2d');
  state.layers.forEach(layer => {
    ctx.drawImage(layer.canvas, layer.x, layer.y, layer.width, layer.height);
  });
  return out;
}

function saveJpg() {
  const out = compositeToCanvas();
  out.toBlob(blob => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename('jpg');
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }, 'image/jpeg', 0.92);
  setStatus('JPG сохранён.');
}

function saveSdp() {
  downloadBlob(filename('sdp'), 'text/plain', serializeProject(true));
  setStatus('SDP проект сохранён.');
}

function handleStageMouseDown(e) {
  if (e.button !== 0) return;
  if (moveActiveLayerStart(e)) return;

  const point = getMouse(e);

  if (state.tool === 'brush') {
    const layer = ensureDrawingLayer();
    if (!layer) return;
    saveSnapshot();
    state.drawing = true;
    state.lastPoint = point;
    drawLine(layer, point, point, state.brushColor, state.brushSize);
  }

  if (state.tool === 'shape') {
    state.drawing = true;
    state.shapeStart = point;
  }

  if (state.tool === 'stamp') {
    const layer = ensureDrawingLayer();
    if (!layer) return;
    saveSnapshot();
    state.drawing = true;
    drawStamp(layer, point);
  }

  if (state.tool === 'bucket') {
    const layer = ensureDrawingLayer();
    if (!layer) return;
    saveSnapshot();
    const changed = floodFill(layer, point);
    if (changed) {
      saveSnapshot(false);
      setStatus('Заливка выполнена.');
    } else {
      state.history.pop();
      setStatus('Заливка не изменила слой.');
    }
  }
}

function handleStageMouseMove(e) {
  const point = getMouse(e);

  if (state.movingLayer) {
    moveActiveLayer(e);
    return;
  }
  if (state.resizingLayer) {
    updateLayerResize(e);
    return;
  }
  if (state.resizingCanvas) {
    updateCanvasResize(e);
    return;
  }

  if (state.tool === 'stamp' && !state.drawing) {
    drawStampIndicator(point);
  }

  if (!state.drawing) return;

  if (state.tool === 'brush') {
    const layer = ensureDrawingLayer();
    if (!layer) return;
    let next = point;
    if (e.shiftKey && state.lastPoint) {
      const dx = Math.abs(point.x - state.lastPoint.x);
      const dy = Math.abs(point.y - state.lastPoint.y);
      next = dx > dy ? { x: point.x, y: state.lastPoint.y } : { x: state.lastPoint.x, y: point.y };
    }
    drawLine(layer, state.lastPoint, next, state.brushColor, state.brushSize);
    state.lastPoint = next;
  }

  if (state.tool === 'shape') {
    const rect = normalizeRect(state.shapeStart, point, e.shiftKey);
    drawShapePreview(rect);
  }

  if (state.tool === 'stamp') {
    const layer = ensureDrawingLayer();
    if (!layer) return;
    drawStamp(layer, point);
  }
}

function handleStageMouseUp(e) {
  if (state.movingLayer) {
    endMoveActiveLayer();
    return;
  }
  if (state.resizingLayer) {
    endLayerResize();
    return;
  }
  if (state.resizingCanvas) {
    endCanvasResize();
    return;
  }

  if (!state.drawing) return;
  const point = getMouse(e);

  if (state.tool === 'shape' && state.shapeStart) {
    const rect = normalizeRect(state.shapeStart, point, e.shiftKey);
    clearPreview();
    if (rect.width > 3 && rect.height > 3) {
      saveSnapshot();
      const shape = buildShapeFromRect(rect);
      const layer = createShapeLayer(shape);
      addLayerAboveCurrent(layer);
      saveSnapshot(false);
      setStatus('Фигура создана в новом Shape Layer.');
    }
  }

  if (state.tool === 'brush' || state.tool === 'stamp') {
    saveSnapshot(false);
  }

  state.drawing = false;
  state.shapeStart = null;
  state.lastPoint = null;
}

function setupSwatches() {
  dom.swatches.innerHTML = '';
  swatchColors.forEach(color => {
    const div = document.createElement('div');
    div.className = 'swatch';
    div.style.background = color;
    div.title = color;
    div.addEventListener('click', () => {
      state.brushColor = color;
      state.fillColor = color;
      dom.brushColor.value = color;
      dom.fillColor.value = color;
      setStatus(`Выбран цвет ${color}`);
    });
    dom.swatches.appendChild(div);
  });
}

function setupStamps() {
  dom.stampGrid.innerHTML = '';
  defaultStamps.forEach((stamp, index) => {
    const btn = document.createElement('button');
    btn.className = 'stamp-button' + (index === 0 ? ' active' : '');
    btn.textContent = stamp;
    btn.addEventListener('click', () => {
      state.currentStamp = { type: 'emoji', value: stamp };
      state.customStampImage = null;
      dom.stampPreview.textContent = stamp;
      dom.stampPreview.style.backgroundImage = '';
      $$('.stamp-button').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      setTool('stamp');
    });
    dom.stampGrid.appendChild(btn);
  });
}

function bindEvents() {
  dom.createCanvasBtn.addEventListener('click', () => {
    const w = Number(dom.canvasWidthInput.value) || 800;
    const h = Number(dom.canvasHeightInput.value) || 600;
    const bg = dom.backgroundColorInput.value || '#ffffff';
    dom.startModal.classList.add('hidden');
    initProject(w, h, bg);
  });

  dom.newProjectBtn.addEventListener('click', () => {
    dom.startModal.classList.remove('hidden');
  });

  $$('.tool').forEach(btn => btn.addEventListener('click', () => setTool(btn.dataset.tool)));

  dom.brushColor.addEventListener('input', e => {
    state.brushColor = e.target.value;
  });

  dom.fillColor.addEventListener('input', e => {
    state.fillColor = e.target.value;
  });

  $$('input[name="brushSize"]').forEach(radio => {
    radio.addEventListener('change', e => {
      state.brushSize = Number(e.target.value);
    });
  });

  $('#addDrawingLayerBtn').addEventListener('click', () => {
    saveSnapshot();
    const layer = createDrawingLayer();
    addLayerAboveCurrent(layer);
    saveSnapshot(false);
    setStatus('Создан новый прозрачный Drawing Layer.');
  });

  $('#moveLayerUpBtn').addEventListener('click', () => moveLayer(1));
  $('#moveLayerDownBtn').addEventListener('click', () => moveLayer(-1));
  $('#deleteLayerBtn').addEventListener('click', deleteActiveLayer);
  $('#undoBtn').addEventListener('click', undo);
  $('#redoBtn').addEventListener('click', redo);
  $('#saveJpgBtn').addEventListener('click', saveJpg);
  $('#saveSdpBtn').addEventListener('click', saveSdp);

  dom.loadSdpInput.addEventListener('change', e => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result);
        loadProjectData(data, true);
        setStatus('SDP проект загружен.');
      } catch (err) {
        console.error(err);
        setStatus('Ошибка: файл SDP не удалось открыть.');
      }
    };
    reader.readAsText(file);
  });

  dom.customStampInput.addEventListener('change', e => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        state.customStampImage = img;
        state.currentStamp = { type: 'image', value: reader.result };
        dom.stampPreview.textContent = '';
        dom.stampPreview.style.backgroundImage = `url(${reader.result})`;
        dom.stampPreview.style.backgroundSize = 'contain';
        dom.stampPreview.style.backgroundRepeat = 'no-repeat';
        dom.stampPreview.style.backgroundPosition = 'center';
        $$('.stamp-button').forEach(b => b.classList.remove('active'));
        setTool('stamp');
        setStatus('Пользовательский штамп загружен.');
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });

  dom.canvasStage.addEventListener('mousedown', handleStageMouseDown);
  window.addEventListener('mousemove', handleStageMouseMove);
  window.addEventListener('mouseup', handleStageMouseUp);
  dom.canvasStage.addEventListener('mouseleave', () => {
    if (state.tool === 'stamp' && !state.drawing) clearPreview();
  });

  dom.selectionBox.addEventListener('mousedown', startLayerResize);
  dom.canvasResizeHandle.addEventListener('mousedown', startCanvasResize);

  window.addEventListener('keydown', e => {
    if (e.ctrlKey && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      undo();
    }
    if (e.ctrlKey && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      redo();
    }
  });
}

setupSwatches();
setupStamps();
bindEvents();
