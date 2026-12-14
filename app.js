const categoryOrder = ['apparel', 'cap', 'tote', 'socks'];
const references = categoryOrder.flatMap(category => sectionReferences[category].map(reference => ({ ...reference, category })));
const anchors = new Map();
const sectionRanges = [];
const directionCopy = 'reinterpret watercolour artwork as framed design, type play, stitch design, gradients maroon to pink · bangalore violet sky, refer to architectural patterns for texture, bold experimental type';
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let cameraAnimation = 0;

const board = document.querySelector('#reference-board');
const jumps = [...document.querySelectorAll('[data-section]')];
const viewer = document.querySelector('#image-viewer');
const viewerImage = document.querySelector('#viewer-image');
const viewerVideo = document.querySelector('#viewer-video');
const viewerCount = document.querySelector('#viewer-count');
const viewerCaption = document.querySelector('#viewer-caption');
const closeButton = document.querySelector('#viewer-close');
const rendered = new Map();
const period = { width: 1680, height: 1900 };
let fieldItems = composeField();
const camera = { x: 0, y: 480, zoom: innerWidth < 700 ? 0.85 : 1 };
const pointers = new Map();
let activeSection = 'apparel';
let activeReference = 0;
let lastReferenceButton = null;
let frame = 0;
let dragging = false;
let suppressClick = false;
let pointerStart = null;
let pinchStart = null;

function requestRender() { if (!frame) frame = requestAnimationFrame(renderCanvas); }

function composeField() {
  const items = [];
  const widths = [216, 232, 220, 238, 208, 226];
  const nudges = [-6, 4, 0, 7, -4, 2];
  let sectionTop = 0;
  for (const category of categoryOrder) {
    const indices = references.map((reference, index) => reference.category === category ? index : -1).filter(index => index >= 0);
    const count = Math.max(indices.length, 24);
    const ends = Array(6).fill(sectionTop + 160);
    const lanes = Array.from({length: 6}, () => []);
    items.push({kind: 'heading', text: category, x: -210, y: sectionTop + 58, size: 420, width: 420, height: 42});
    if (category === 'apparel') {
      items.push({kind: 'direction', text: directionCopy, x: -215, y: 370, size: 430, width: 430, height: 200});
      [0, 1].forEach((index, position) => {
        const reference = references[index];
        const size = Math.min(160, 210 * reference.width / reference.height);
        items.push({...reference, kind: 'media', index, x: (position === 0 ? -140 : 140) - size / 2, y: 130, size});
      });
    }
    for (let position = 0; position < count; position++) {
      const lane = ends.indexOf(Math.min(...ends));
      const index = indices[position % indices.length];
      const reference = references[index];
      const size = widths[(position + lane) % 6];
      const height = size * reference.height / reference.width;
      let y = ends[lane];
      // Leave the same central breathing space as the New Religion direction note.
      if (category === 'apparel' && (lane === 2 || lane === 3) && y < 580 && y + height > 300) y = 580;
      const item = {...reference, kind: 'media', index, x: -840 + lane * 280 + (280 - size) / 2 + nudges[position % 6], y, size};
      lanes[lane].push(item);
      ends[lane] = y + height + 32;
    }
    const sectionEnd = Math.max(...ends);
    for (let lane = 0; lane < 6; lane++) {
      items.push(...lanes[lane]);
      // Fill short lane tails with further references, keeping the field dense.
      let next = lane;
      while (sectionEnd - ends[lane] > 160) {
        const index = indices[next++ % indices.length];
        const reference = references[index];
        const size = widths[lane];
        const height = size * reference.height / reference.width;
        if (ends[lane] + height > sectionEnd) break;
        items.push({...reference, kind: 'media', index, x: -840 + lane * 280 + (280 - size) / 2, y: ends[lane], size});
        ends[lane] += height + 32;
      }
    }
    anchors.set(category, {x: 0, y: category === 'apparel' ? 480 : sectionTop + 500});
    sectionRanges.push({category, top: sectionTop, bottom: sectionEnd + 80});
    sectionTop = sectionEnd + 100;
  }
  period.height = sectionTop;
  return items;
}

function makeText(item) {
  const element = document.createElement(item.kind === 'heading' ? 'h2' : 'p');
  element.className = item.kind === 'heading' ? 'field-heading' : 'field-direction';
  const span = document.createElement('span');
  span.className = 'highlighted-copy';
  span.textContent = item.text;
  element.append(span);
  return element;
}

function makeTile(index) {
  const reference = references[index];
  const tile = document.createElement('button');
  tile.className = 'reference-tile';
  tile.type = 'button';
  tile.setAttribute('aria-label', `Enlarge reference ${index + 1}: ${reference.title}`);
  let media;
  if (reference.type === 'video') {
    media = document.createElement('video');
    media.src = `./assets/${reference.file}`;
    media.poster = `./assets/${reference.poster}`;
    media.autoplay = true;
    media.loop = true;
    media.muted = true;
    media.playsInline = true;
    media.preload = 'auto';
    media.setAttribute('aria-label', reference.alt);
    media.addEventListener('loadeddata', () => media.play().catch(() => {}));
  } else {
    media = document.createElement('img');
    media.src = `./previews/${reference.preview}`;
    media.alt = reference.alt;
    media.decoding = 'async';
    media.draggable = false;
    media.addEventListener('error', () => tile.classList.add('image-failed'));
  }
  media.width = reference.width;
  media.height = reference.height;
  tile.append(media);
  const indexLabel = document.createElement('span');
  indexLabel.className = 'tile-index';
  indexLabel.setAttribute('aria-hidden', 'true');
  indexLabel.textContent = reference.type === 'video' ? 'loop' : String(index + 1).padStart(2, '0');
  tile.append(indexLabel);
  tile.addEventListener('click', event => {
    if (suppressClick) { event.preventDefault(); return; }
    openReference(index, tile);
  });
  return tile;
}

function renderCanvas() {
  frame = 0;
  const width = board.clientWidth;
  const height = board.clientHeight;
  const zoom = camera.zoom;
  const overscan = 180;
  const left = camera.x - (width / 2 + overscan) / zoom;
  const right = camera.x + (width / 2 + overscan) / zoom;
  const top = camera.y - (height / 2 + overscan) / zoom;
  const bottom = camera.y + (height / 2 + overscan) / zoom;
  const retained = new Set();
  const minX = Math.floor((left - 1000) / period.width);
  const maxX = Math.ceil((right + 1000) / period.width);
  const minY = Math.floor((top - 850) / period.height);
  const maxY = Math.ceil((bottom + 850) / period.height);
  for (let cellY = minY; cellY <= maxY; cellY++) {
    for (let cellX = minX; cellX <= maxX; cellX++) {
      fieldItems.forEach((reference, itemIndex) => {
        if (reference.omitOrigin && cellX === 0 && cellY === 0) return;
        const x = reference.x + cellX * period.width;
        const y = reference.y + cellY * period.height;
        const mediaHeight = reference.kind !== 'media' ? reference.height : reference.size * reference.height / reference.width;
        if (x > right || x + reference.size < left || y > bottom || y + mediaHeight < top) return;
        const key = `${cellX}:${cellY}:${itemIndex}`;
        retained.add(key);
        let tile = rendered.get(key);
        if (!tile) { tile = reference.kind === 'media' ? makeTile(reference.index) : makeText(reference); rendered.set(key, tile); board.append(tile); }
        const screenX = width / 2 + (x - camera.x) * zoom;
        const screenY = height / 2 + (y - camera.y) * zoom;
        const onScreen = screenX < width && screenX + reference.size * zoom > 0 && screenY < height && screenY + mediaHeight * zoom > 0;
        if (reference.kind === 'media') tile.tabIndex = onScreen ? 0 : -1;
        tile.querySelector('a')?.setAttribute('tabindex', onScreen ? '0' : '-1');
        tile.setAttribute('aria-hidden', String(!onScreen));
        tile.style.width = `${reference.size}px`;
        tile.style.transform = `translate3d(${screenX}px, ${screenY}px, 0) scale(${zoom})`;
      });
    }
  }
  for (const [key, tile] of rendered) {
    if (!retained.has(key)) { tile.querySelector('video')?.pause(); tile.remove(); rendered.delete(key); }
  }
  const localY = ((camera.y % period.height) + period.height) % period.height;
  const section = sectionRanges.find(range => localY >= range.top && localY < range.bottom);
  if (section && !cameraAnimation) markSection(section.category);
  document.querySelector('#zoom-value').textContent = `${Math.round(zoom * 100)}%`;
}

function moveCamera(dx, dy) { cancelAnimationFrame(cameraAnimation); cameraAnimation = 0; camera.x += dx / camera.zoom; camera.y += dy / camera.zoom; requestRender(); }
function setZoom(value, anchorX = innerWidth / 2, anchorY = innerHeight / 2) {
  const zoom = Math.max(0.4, Math.min(1.8, value));
  const x = anchorX - board.clientWidth / 2;
  const y = anchorY - board.clientHeight / 2;
  camera.x += x / camera.zoom - x / zoom;
  camera.y += y / camera.zoom - y / zoom;
  camera.zoom = zoom;
  requestRender();
}
function resetCamera() { camera.zoom = innerWidth < 700 ? 0.85 : 1; jumpToSection(activeSection); }

board.addEventListener('wheel', event => {
  if (event.ctrlKey || viewer.open) return;
  event.preventDefault();
  const factor = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? board.clientHeight : 1;
  const dx = event.shiftKey && !event.deltaX ? event.deltaY : event.deltaX;
  const dy = event.shiftKey && !event.deltaX ? 0 : event.deltaY;
  moveCamera(dx * factor, dy * factor);
}, { passive: false });

board.addEventListener('pointerdown', event => {
  if (event.target.closest('.field-direction, .field-heading') || (event.button !== 0 && event.button !== 1)) return;
  pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    pinchStart = { distance: Math.hypot(a.x - b.x, a.y - b.y), zoom: camera.zoom };
    dragging = true;
    suppressClick = true;
  } else {
    pointerStart = { x: event.clientX, y: event.clientY, lastX: event.clientX, lastY: event.clientY };
    dragging = false;
    suppressClick = false;
  }
  if (!event.target.closest('.reference-tile')) board.focus({ preventScroll: true });
});
window.addEventListener('pointermove', event => {
  if (!pointers.has(event.pointerId)) return;
  pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  if (pointers.size === 2 && pinchStart) {
    const [a, b] = [...pointers.values()];
    setZoom(pinchStart.zoom * Math.hypot(a.x - b.x, a.y - b.y) / Math.max(1, pinchStart.distance), (a.x + b.x) / 2, (a.y + b.y) / 2);
    return;
  }
  if (!pointerStart) return;
  if (!dragging && Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y) > 6) {
    dragging = true; suppressClick = true; board.classList.add('is-dragging');
  }
  if (dragging) { moveCamera(pointerStart.lastX - event.clientX, pointerStart.lastY - event.clientY); event.preventDefault(); }
  pointerStart.lastX = event.clientX;
  pointerStart.lastY = event.clientY;
}, { passive: false });
function endPointer(event) {
  pointers.delete(event.pointerId);
  if (pointers.size === 1) {
    const remaining = [...pointers.values()][0];
    pointerStart = { x: remaining.x, y: remaining.y, lastX: remaining.x, lastY: remaining.y };
    pinchStart = null;
  }
  if (pointers.size === 0) {
    board.classList.remove('is-dragging'); pointerStart = null; pinchStart = null; dragging = false;
    if (suppressClick) setTimeout(() => { suppressClick = false; }, 0);
  }
}
window.addEventListener('pointerup', endPointer);
window.addEventListener('pointercancel', endPointer);
window.addEventListener('blur', () => { pointers.clear(); pointerStart = null; pinchStart = null; dragging = false; board.classList.remove('is-dragging'); });
board.addEventListener('keydown', event => {
  if (event.target.closest('.field-direction, .field-heading') || getSelection()?.toString()) return;
  const moves = { ArrowLeft: [-100, 0], ArrowRight: [100, 0], ArrowUp: [0, -100], ArrowDown: [0, 100] };
  if (moves[event.key]) { event.preventDefault(); moveCamera(...moves[event.key]); }
  if (event.key === '+' || event.key === '=') { event.preventDefault(); setZoom(camera.zoom + 0.1); }
  if (event.key === '-') { event.preventDefault(); setZoom(camera.zoom - 0.1); }
  if (event.key === 'Home' || event.key === '0') { event.preventDefault(); resetCamera(); }
});
document.querySelector('#zoom-out').addEventListener('click', () => setZoom(camera.zoom - 0.1));
document.querySelector('#zoom-in').addEventListener('click', () => setZoom(camera.zoom + 0.1));
document.querySelector('#zoom-reset').addEventListener('click', resetCamera);

function markSection(section) {
  activeSection = section;
  jumps.forEach(link => {
    if (link.dataset.section === section) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  });
  document.querySelector('#reference-count').textContent = `${section} · ${sectionReferences[section].length} of 50 references`;
}
function jumpToSection(section, {animate = true, updateHash = true} = {}) {
  if (!anchors.has(section)) section = 'apparel';
  cancelAnimationFrame(cameraAnimation);
  cameraAnimation = 0;
  markSection(section);
  const destination = anchors.get(section);
  if (updateHash) history.replaceState(null, '', `#${section}`);
  if (!animate || reducedMotion.matches) {
    Object.assign(camera, destination);
    requestRender();
    return;
  }
  const start = {x: camera.x, y: camera.y};
  const startTime = performance.now();
  function step(now) {
    const progress = Math.min(1, (now - startTime) / 850);
    const eased = 1 - Math.pow(1 - progress, 4);
    camera.x = start.x + (destination.x - start.x) * eased;
    camera.y = start.y + (destination.y - start.y) * eased;
    requestRender();
    if (progress < 1) cameraAnimation = requestAnimationFrame(step);
    else { cameraAnimation = 0; markSection(section); }
  }
  cameraAnimation = requestAnimationFrame(step);
}
jumps.forEach(link => link.addEventListener('click', event => {
  event.preventDefault(); jumpToSection(link.dataset.section);
}));
document.querySelector('.wordmark').addEventListener('click', event => {
  event.preventDefault(); jumpToSection('apparel');
});

function showReference(index) {
  activeReference = (index + references.length) % references.length;
  const reference = references[activeReference];
  viewerVideo.pause();
  viewerImage.hidden = reference.type === 'video'; viewerVideo.hidden = reference.type !== 'video';
  if (reference.type === 'video') {
    viewerVideo.setAttribute('aria-label', reference.alt);
    viewerVideo.src = `./assets/${reference.file}`; viewerVideo.poster = `./assets/${reference.poster}`; viewerVideo.play().catch(() => {});
  } else {
    viewerImage.src = `./assets/${reference.file}`; viewerImage.alt = reference.alt; viewerImage.width = reference.width; viewerImage.height = reference.height;
  }
  viewerCount.textContent = `${String(activeReference + 1).padStart(2, '0')} / ${references.length}`;
  viewerCaption.textContent = reference.title;
  document.querySelector('#viewer-source').href = reference.pin;
}
function openReference(index, source) {
  lastReferenceButton = source; showReference(index); document.body.classList.add('viewer-is-open'); viewer.showModal(); closeButton.focus({ preventScroll: true });
}
closeButton.addEventListener('click', () => viewer.close());
document.querySelector('#viewer-prev').addEventListener('click', () => showReference(activeReference - 1));
document.querySelector('#viewer-next').addEventListener('click', () => showReference(activeReference + 1));
viewer.addEventListener('keydown', event => {
  if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && event.target !== viewerVideo) {
    event.preventDefault(); showReference(activeReference + (event.key === 'ArrowRight' ? 1 : -1));
  }
});
viewer.addEventListener('click', event => { if (event.target === viewer) viewer.close(); });
viewer.addEventListener('close', () => {
  viewerVideo.pause(); document.body.classList.remove('viewer-is-open');
  if (lastReferenceButton?.isConnected) lastReferenceButton.focus({ preventScroll: true }); else board.focus({ preventScroll: true });
});
window.addEventListener('resize', requestRender);
window.addEventListener('hashchange', () => jumpToSection(location.hash.slice(1), {updateHash: false}));
jumpToSection(location.hash.slice(1) || 'apparel', {animate: false, updateHash: false});
