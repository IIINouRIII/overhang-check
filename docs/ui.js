(function () {
  'use strict';

  const drop = document.getElementById('drop');
  const dropText = document.getElementById('dropText');
  const fileInput = document.getElementById('file');
  const canvas = document.getElementById('view');
  const ctx = canvas.getContext('2d');
  const rowsEl = document.getElementById('rows');
  const verdictEl = document.getElementById('verdict');
  const hintEl = document.getElementById('viewHint');
  const copyBtn = document.getElementById('copy');
  const jsonBtn = document.getElementById('json');
  const rawEl = document.getElementById('raw');
  const legend = document.getElementById('legend');
  const bar = document.getElementById('bar');
  const midLabel = document.getElementById('midLabel');
  const limitInput = document.getElementById('limit');
  const limitValue = document.getElementById('limitValue');
  const onlyInput = document.getElementById('only');

  const SAMPLES = {
    sampleUpright: 'samples/cube-upright.stl',
    sample30: 'samples/cube-30deg.stl',
    sample45: 'samples/cube-45deg.stl'
  };

  let core = null;
  let model = null;
  let limit = 45;
  let only = false;
  let angle = 0.6;
  let tilt = 0.42;
  let palette = [];
  let drag = null;

  const MAX_DRAW = 30000;
  const SHADES = 8;
  const fmt = (n, d) => (isFinite(n) ? n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }) : '—');

  // ------------------------------------------------------------- colour ----

  function hslToRgb(h, s, l) {
    s /= 100; l /= 100;
    const k = (n) => (n + h / 30) % 12;
    const a = s * Math.min(l, 1 - l);
    const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    return [Math.round(255 * f(0)), Math.round(255 * f(8)), Math.round(255 * f(4))];
  }

  // ratio = angle / limit. Red below the limit, amber at it, green above,
  // blue for walls and tops.
  function colourFor(ratio) {
    let h;
    if (ratio < 1) h = 45 * Math.max(0, ratio);
    else if (ratio < 2.5) h = 45 + 95 * (ratio - 1) / 1.5;
    else h = 140 + 70 * Math.min(1, (ratio - 2.5) / 2);
    return hslToRgb(h, 72, 55);
  }

  function shadeString(rgb, level) {
    const f = 0.55 + 0.45 * (level / (SHADES - 1));
    return 'rgb(' + Math.round(rgb[0] * f) + ',' + Math.round(rgb[1] * f) + ',' + Math.round(rgb[2] * f) + ')';
  }

  function buildPalette() {
    palette = new Array(256);
    for (let i = 0; i < 256; i++) {
      const rgb = colourFor(4 * Math.pow(i / 255, 2));
      const set = new Array(SHADES);
      for (let k = 0; k < SHADES; k++) set[k] = shadeString(rgb, k);
      palette[i] = set;
    }
    const at = (ratio, stop) => 'rgb(' + colourFor(ratio).join(',') + ') ' + stop;
    bar.style.background = 'linear-gradient(90deg, ' + at(0, '0%') + ', ' + at(1, '44%') + ', ' + at(2.5, '100%') + ')';
  }

  function paletteIndex(value) {
    const r = value / limit;
    return Math.round(255 * Math.sqrt(Math.min(1, Math.max(0, r / 4))));
  }

  // -------------------------------------------------------------- state ----

  function setVerdict(kind, text) {
    verdictEl.className = 'verdict ' + kind;
    verdictEl.lastElementChild.textContent = text;
  }

  function row(label, value, cls) {
    const div = document.createElement('div');
    div.className = 'row';
    const a = document.createElement('span'); a.textContent = label;
    const b = document.createElement('b'); b.textContent = value;
    if (cls) b.className = cls;
    div.append(a, b);
    rowsEl.appendChild(div);
  }

  function statsFor(m) {
    const v = m.angles, a = m.areas;
    let belowArea = 0, total = 0, belowFaces = 0, lowest = 90;
    for (let i = 0; i < v.length; i++) {
      if (a[i] <= 0) continue;
      total += a[i];
      if (v[i] < lowest) lowest = v[i];
      if (v[i] < limit) { belowArea += a[i]; belowFaces++; }
    }
    return {
      belowShare: total > 0 ? belowArea / total : 0,
      belowFaces: belowFaces,
      lowest: lowest === 90 ? 90 : lowest
    };
  }

  function report() {
    if (!model) return;
    const m = model;
    const s = statsFor(m);
    rowsEl.innerHTML = '';
    row('File', m.name);
    row('Triangles', m.triangles.toLocaleString() + (m.degenerate > 0 ? ' · ' + m.degenerate + ' degenerate' : ''));
    row('Size X × Y × Z', fmt(m.dims[0], 2) + ' × ' + fmt(m.dims[1], 2) + ' × ' + fmt(m.dims[2], 2) + ' mm');
    row('Surface', fmt(m.area, 1) + ' mm²');
    row('Lowest point', fmt(m.lowestZ, 2) + ' mm');
    row('Lowest angle', fmt(s.lowest, 1) + '°');
    row('Under ' + limit + '°', s.belowFaces.toLocaleString() + ' faces · ' + fmt(s.belowShare * 100, 1) + ' % of the area',
      s.belowFaces ? 'warn' : '');

    if (s.belowFaces > 0) setVerdict('warn', s.belowFaces + ' faces under ' + limit + '° · ' + fmt(s.belowShare * 100, 1) + ' % of the area');
    else setVerdict('ok', 'No face under ' + limit + '°');

    midLabel.textContent = 'limit ' + limit + '°';
    copyBtn.disabled = false;
    jsonBtn.disabled = false;
  }

  // --------------------------------------------------------------- draw ----

  function resize() {
    const w = canvas.clientWidth || 600, h = canvas.clientHeight || 340;
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { w: w, h: h };
  }

  function draw() {
    const size = resize();
    const w = size.w, h = size.h;
    ctx.clearRect(0, 0, w, h);
    if (!model) return;

    const m = model;
    const maxDim = Math.max(m.dims[0], m.dims[1], m.dims[2]) || 1;
    const scale = 0.72 * Math.min(w, h) / maxDim;
    const ca = Math.cos(angle), sa = Math.sin(angle);
    const ct = Math.cos(tilt), st = Math.sin(tilt);
    const c = m.center;
    const n = m.triangles;
    const step = Math.ceil(n / MAX_DRAW);
    const count = Math.ceil(n / step);
    const px = m.positions, sy = m.sy, sx = m.sx, dep = m.dep, order = m.order;
    const nrm = m.normals, shades = m.shades;
    const vals = m.angles, areas = m.areas;

    let k = 0;
    for (let t = 0; t < n; t += step) {
      let sum = 0;
      for (let v = 0; v < 3; v++) {
        const o = (t * 3 + v) * 3;
        const x = px[o] - c[0];
        const y = px[o + 1] - c[1];
        const z = px[o + 2] - c[2];
        const rx = x * ca + z * sa;
        const rz = -x * sa + z * ca;
        const ry = y * ct - rz * st;
        const rz2 = y * st + rz * ct;
        sx[t * 3 + v] = w / 2 + rx * scale;
        sy[t * 3 + v] = h / 2 - ry * scale;
        sum += rz2;
      }
      dep[t] = sum / 3;
      const no = t * 3;
      const nx = nrm[no], ny = nrm[no + 1], nz = nrm[no + 2];
      const nxr = nx * ca + nz * sa;
      const nzr = -nx * sa + nz * ca;
      const nyr = ny * ct - nzr * st;
      const nz2 = ny * st + nzr * ct;
      const b = 0.35 + 0.65 * Math.abs(nz2);
      shades[t] = Math.max(0, Math.min(SHADES - 1, Math.round((b - 0.35) / 0.65 * (SHADES - 1))));
      order[k++] = t;
    }

    const view = order.subarray(0, count);
    view.sort(function (a, b) { return dep[a] - dep[b]; });

    const missing = 'rgba(124, 138, 160, 0.28)';
    for (let i = 0; i < count; i++) {
      const t = view[i];
      if (only && (areas[t] <= 0 || vals[t] >= limit)) continue;
      ctx.fillStyle = areas[t] <= 0 ? missing : palette[paletteIndex(vals[t])][shades[t]];
      const a = t * 3;
      ctx.beginPath();
      ctx.moveTo(sx[a], sy[a]);
      ctx.lineTo(sx[a + 1], sy[a + 1]);
      ctx.lineTo(sx[a + 2], sy[a + 2]);
      ctx.closePath();
      ctx.fill();
    }
  }

  // --------------------------------------------------------------- file ----

  function fail(message) {
    model = null;
    rowsEl.innerHTML = '';
    setVerdict('broken', message);
    hintEl.textContent = 'No model loaded.';
    legend.classList.add('hidden');
    copyBtn.disabled = true;
    jsonBtn.disabled = true;
    rawEl.classList.add('hidden');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }

  function buildModel(result, name) {
    const n = result.triangles;
    const pos = result.positions;
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (let i = 0; i < n * 9; i += 3) {
      if (pos[i] < minX) minX = pos[i];
      if (pos[i + 1] < minY) minY = pos[i + 1];
      if (pos[i + 2] < minZ) minZ = pos[i + 2];
      if (pos[i] > maxX) maxX = pos[i];
      if (pos[i + 1] > maxY) maxY = pos[i + 1];
      if (pos[i + 2] > maxZ) maxZ = pos[i + 2];
    }
    const normals = new Float32Array(n * 3);
    for (let t = 0; t < n; t++) {
      const o = t * 9;
      const ux = pos[o + 3] - pos[o], uy = pos[o + 4] - pos[o + 1], uz = pos[o + 5] - pos[o + 2];
      const vx = pos[o + 6] - pos[o], vy = pos[o + 7] - pos[o + 1], vz = pos[o + 8] - pos[o + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      normals[t * 3] = nx / len;
      normals[t * 3 + 1] = ny / len;
      normals[t * 3 + 2] = nz / len;
    }
    return Object.assign(result, {
      name: name,
      center: [(minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2],
      normals: normals,
      shades: new Uint8Array(n),
      sx: new Float32Array(n * 3),
      sy: new Float32Array(n * 3),
      dep: new Float32Array(n),
      order: new Uint32Array(n)
    });
  }

  function use(name, bytes) {
    core.load(bytes);
    model = buildModel(core.read(), name);
    hintEl.textContent = 'Drag to turn the part.';
    legend.classList.remove('hidden');
    drop.classList.add('loaded');
    report();
    draw();
  }

  function readFile(file) {
    if (!core) { fail('The core is still loading.'); return; }
    const reader = new FileReader();
    reader.onload = function () {
      hintEl.textContent = 'Reading…';
      setTimeout(function () {
        try {
          use(file.name, new Uint8Array(reader.result));
          dropText.textContent = file.name;
        } catch (err) {
          dropText.textContent = 'or click to choose a file · binary or ASCII · z is up';
          fail(err.message);
        }
      }, 20);
    };
    reader.onerror = function () { fail('The file could not be read.'); };
    reader.readAsArrayBuffer(file);
  }

  function readSample(path) {
    if (!core) return;
    hintEl.textContent = 'Loading the sample…';
    fetch(path).then(function (r) {
      if (!r.ok) throw new Error('Cannot load the sample (' + r.status + ').');
      return r.arrayBuffer();
    }).then(function (buf) {
      try {
        use(path.replace(/^samples\//, ''), new Uint8Array(buf));
        dropText.textContent = path.replace(/^samples\//, '');
      } catch (err) {
        fail(err.message);
      }
    }).catch(function (err) { fail(err.message); });
  }

  // -------------------------------------------------------------- export ---

  function summaryText() {
    const m = model;
    const s = statsFor(m);
    return [
      'Overhang Check — ' + m.name,
      'Lowest angle ' + fmt(s.lowest, 1) + '° from horizontal',
      'Under ' + limit + '°: ' + s.belowFaces + ' of ' + m.triangles + ' faces, ' + fmt(s.belowShare * 100, 1) + ' % of the area',
      'Size ' + fmt(m.dims[0], 2) + ' × ' + fmt(m.dims[1], 2) + ' × ' + fmt(m.dims[2], 2) + ' mm, surface ' + fmt(m.area, 1) + ' mm²',
      'Measured with the Overhang Check C++ core in WebAssembly.'
    ].join('\n');
  }

  function summaryJson() {
    const m = model;
    const s = statsFor(m);
    return JSON.stringify({
      file: m.name,
      triangles: m.triangles,
      degenerateTriangles: m.degenerate,
      sizeMm: m.dims.map(function (d) { return +d.toFixed(3); }),
      areaMm2: +m.area.toFixed(3),
      lowestZ: +m.lowestZ.toFixed(3),
      lowestAngleDegrees: +s.lowest.toFixed(2),
      limitDegrees: limit,
      facesNeedingSupport: s.belowFaces,
      areaNeedingSupportPercent: +(s.belowShare * 100).toFixed(2)
    }, null, 2);
  }

  // --------------------------------------------------------------- wire ----

  drop.addEventListener('click', function () { fileInput.click(); });
  drop.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); }
  });
  fileInput.addEventListener('change', function () {
    if (fileInput.files && fileInput.files[0]) readFile(fileInput.files[0]);
    fileInput.value = '';
  });
  ['dragenter', 'dragover'].forEach(function (type) {
    drop.addEventListener(type, function (e) { e.preventDefault(); drop.classList.add('hot'); });
  });
  ['dragleave', 'drop'].forEach(function (type) {
    drop.addEventListener(type, function (e) { e.preventDefault(); drop.classList.remove('hot'); });
  });
  drop.addEventListener('drop', function (e) {
    const file = e.dataTransfer.files && e.dataTransfer.files[0];
    if (file) readFile(file);
  });

  Object.keys(SAMPLES).forEach(function (id) {
    document.getElementById(id).addEventListener('click', function () { readSample(SAMPLES[id]); });
  });

  limitInput.addEventListener('input', function () {
    limit = Number(limitInput.value);
    limitValue.textContent = limit + '°';
    buildPalette();
    if (model) { report(); draw(); }
  });

  onlyInput.addEventListener('change', function () {
    only = onlyInput.checked;
    draw();
  });

  copyBtn.addEventListener('click', function () {
    if (!model) return;
    navigator.clipboard.writeText(summaryText()).then(function () {
      copyBtn.textContent = 'Copied';
      setTimeout(function () { copyBtn.textContent = 'Copy report'; }, 1400);
    });
  });

  jsonBtn.addEventListener('click', function () {
    if (!model) return;
    rawEl.textContent = summaryJson();
    rawEl.classList.remove('hidden');
    const blob = new Blob([rawEl.textContent], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = (model.name.replace(/\.stl$/i, '') || 'model') + '-overhang-check.json';
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
  });

  canvas.addEventListener('pointerdown', function (e) {
    if (!model) return;
    drag = { x: e.clientX, y: e.clientY };
    canvas.classList.add('dragging');
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', function (e) {
    if (!drag) return;
    angle += (e.clientX - drag.x) * 0.01;
    tilt += (e.clientY - drag.y) * 0.006;
    tilt = Math.max(-1.3, Math.min(1.3, tilt));
    drag = { x: e.clientX, y: e.clientY };
    draw();
  });
  ['pointerup', 'pointercancel'].forEach(function (type) {
    canvas.addEventListener(type, function () {
      drag = null;
      canvas.classList.remove('dragging');
    });
  });
  window.addEventListener('resize', draw);

  // --------------------------------------------------------------- boot ----

  buildPalette();
  limitValue.textContent = limit + '°';
  draw();

  OverhangCheckCore.load('overhang.wasm').then(function (c) {
    core = c;
    Object.keys(SAMPLES).forEach(function (id) { document.getElementById(id).disabled = false; });
    hintEl.textContent = 'Ready. Drop an STL or try a sample.';
  }).catch(function (err) {
    setVerdict('broken', err.message);
  });
})();
