import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const wasm = readFileSync(join(here, '..', 'docs', 'overhang.wasm'));
const { instance } = await WebAssembly.instantiate(wasm, {});
const ex = instance.exports;

const FACES = [
  [0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7],
  [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5],
  [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]
];

function cube(size, degrees) {
  const v = [
    [0, 0, 0], [size, 0, 0], [size, size, 0], [0, size, 0],
    [0, 0, size], [size, 0, size], [size, size, size], [0, size, size]
  ];
  const a = degrees * Math.PI / 180;
  const ca = Math.cos(a), sa = Math.sin(a);
  const turned = v.map((p) => [p[0], p[1] * ca - p[2] * sa, p[1] * sa + p[2] * ca]);
  const low = Math.min(...turned.map((p) => p[2]));
  const moved = turned.map((p) => [p[0], p[1], p[2] - low]);
  return FACES.map((f) => [moved[f[0]], moved[f[1]], moved[f[2]]]);
}

function binaryStl(tris) {
  const buf = new ArrayBuffer(84 + tris.length * 50);
  const dv = new DataView(buf);
  dv.setUint32(80, tris.length, true);
  let o = 84;
  for (const t of tris) {
    o += 12;
    for (const v of t) {
      dv.setFloat32(o, v[0], true);
      dv.setFloat32(o + 4, v[1], true);
      dv.setFloat32(o + 8, v[2], true);
      o += 12;
    }
    o += 2;
  }
  return new Uint8Array(buf);
}

function asciiStl(tris) {
  let s = 'solid test\n';
  for (const t of tris) {
    s += 'facet normal 0 0 0\nouter loop\n';
    for (const v of t) s += 'vertex ' + v[0] + ' ' + v[1] + ' ' + v[2] + '\n';
    s += 'endloop\nendfacet\n';
  }
  return new TextEncoder().encode(s + 'endsolid test\n');
}

function put(bytes) {
  const ptr = ex.oc_alloc(bytes.length);
  assert.ok(ptr, 'the core allocates the file');
  new Uint8Array(ex.memory.buffer, ptr, bytes.length).set(bytes);
  return ptr;
}

function run(stl) {
  ex.oc_reset();
  assert.ok(ex.oc_load(put(stl), stl.length) > 0, 'the core loads the file');
  const n = ex.oc_triangles();
  const ptr = ex.oc_alloc(28);
  ex.oc_summary(ptr);
  const s = new Float32Array(ex.memory.buffer, ptr, 7).slice();
  const cos = new Float32Array(ex.memory.buffer, ex.oc_cosines(), n).slice();
  const angles = Array.from(cos, (c) => Math.acos(Math.min(1, Math.max(0, c))) * 180 / Math.PI);
  return {
    triangles: n,
    dims: [s[1], s[2], s[3]],
    degenerate: Math.round(s[4]),
    area: s[5],
    lowestZ: s[6],
    angles
  };
}

function lowest(r) {
  return Math.min(...r.angles);
}

test('an upright 20 mm cube has a flat ceiling and a 2400 mm2 surface', () => {
  const r = run(binaryStl(cube(20, 0)));
  assert.equal(r.triangles, 12);
  assert.ok(Math.abs(r.area - 2400) < 1);
  assert.ok(Math.abs(r.dims[0] - 20) < 0.01);
  assert.ok(Math.abs(r.lowestZ) < 0.01);
  assert.ok(Math.abs(lowest(r)) < 0.01);
  assert.equal(r.angles.filter((a) => a > 89.9).length, 10);
});

test('a cube turned 30 degrees has a 30 degree overhang', () => {
  const r = run(binaryStl(cube(20, 30)));
  assert.ok(Math.abs(lowest(r) - 30) < 0.1);
});

test('a cube turned 45 degrees has a 45 degree overhang', () => {
  const r = run(binaryStl(cube(20, 45)));
  assert.ok(Math.abs(lowest(r) - 45) < 0.1);
});

test('an upside-down cube has a flat ceiling', () => {
  const r = run(binaryStl(cube(20, 180)));
  assert.ok(Math.abs(lowest(r)) < 0.1);
});

test('ASCII STL parses', () => {
  const r = run(asciiStl(cube(20, 0)));
  assert.equal(r.triangles, 12);
});

test('a short file is rejected', () => {
  ex.oc_reset();
  const ptr = ex.oc_alloc(8);
  new Uint8Array(ex.memory.buffer, ptr, 8).fill(0);
  assert.ok(ex.oc_load(ptr, 8) < 0);
});

test('the shipped 30 degree sample matches the core', () => {
  const bytes = readFileSync(join(here, '..', 'docs', 'samples', 'cube-30deg.stl'));
  const r = run(new Uint8Array(bytes));
  assert.ok(Math.abs(lowest(r) - 30) < 0.1);
});
