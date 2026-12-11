// Loader for the C++ core compiled to WebAssembly. No emscripten, no libc:
// the module exports plain C functions and one memory.

(function (root) {
  'use strict';

  const ERRORS = {
    '-1': 'The file is empty or unreadable.',
    '-10': 'The ASCII STL has no complete triangles.',
    '-11': 'The mesh is too big for the core.',
    '-12': 'Not enough memory for the vertices.',
    '-13': 'The ASCII STL ended early.',
    '-20': 'The file is too small to be a binary STL.',
    '-21': 'The binary STL has zero triangles.',
    '-22': 'The binary STL header does not match the file size.',
    '-23': 'The mesh is too big for the core.',
    '-24': 'Not enough memory for the vertices.'
  };

  function errorText(code) {
    return ERRORS[String(code)] || 'The core rejected the file (' + code + ').';
  }

  function Core(exports) {
    this.ex = exports;
  }

  Core.prototype.reset = function () {
    this.ex.oc_reset();
  };

  Core.prototype.load = function (bytes) {
    const ex = this.ex;
    ex.oc_reset();
    const ptr = ex.oc_alloc(bytes.byteLength);
    if (!ptr) throw new Error('The file is too big for the core.');
    new Uint8Array(ex.memory.buffer, ptr, bytes.byteLength).set(bytes);
    const tris = ex.oc_load(ptr, bytes.byteLength);
    if (tris <= 0) throw new Error(errorText(tris));
    return tris;
  };

  // The core stores the cosine of the overhang angle; the angle itself needs
  // acos, and that lives here, not in the freestanding core.
  Core.prototype.read = function () {
    const ex = this.ex;
    const n = ex.oc_triangles();
    const ptr = ex.oc_alloc(28);
    if (!ptr) throw new Error('Not enough memory for the result.');
    ex.oc_summary(ptr);

    const buf = ex.memory.buffer;
    const s = new Float32Array(buf, ptr, 7).slice();
    const cos = new Float32Array(buf, ex.oc_cosines(), n).slice();
    const angles = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const c = Math.min(1, Math.max(0, cos[i]));
      angles[i] = Math.acos(c) * 180 / Math.PI;
    }

    return {
      triangles: n,
      dims: [s[1], s[2], s[3]],
      degenerate: s[4],
      area: s[5],
      lowestZ: s[6],
      angles: angles,
      areas: new Float32Array(buf, ex.oc_areas(), n).slice(),
      positions: new Float32Array(buf, ex.oc_positions(), n * 9).slice()
    };
  };

  async function load(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error('Cannot load the core (' + res.status + ').');
    const bytes = await res.arrayBuffer();
    const { instance } = await WebAssembly.instantiate(bytes, {});
    if (!instance.exports.oc_load) throw new Error('The core has no oc_load export.');
    return new Core(instance.exports);
  }

  root.OverhangCheckCore = { load: load };
})(typeof window !== 'undefined' ? window : globalThis);
