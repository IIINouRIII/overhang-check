# Overhang Check

[![tests](https://github.com/IIINouRIII/overhang-check/actions/workflows/tests.yml/badge.svg)](https://github.com/IIINouRIII/overhang-check/actions/workflows/tests.yml)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**Which faces of an STL need support, in your browser.** Drop a file and every
face gets an angle from the horizontal: a flat ceiling is 0°, a 45° slope is
45°, a wall is 90°. Faces under your limit are painted red, and you get the
share of the surface they cover.

The core is C++, compiled to WebAssembly. No install, no account, no upload —
the file is read in your browser and never leaves your computer.

**[Open the app →](https://iiinouriii.github.io/overhang-check/)** · three
built-in samples: a 20 mm cube upright, turned 30° and turned 45°.

## Why

Overhangs are where a print fails: a surface that leans too far over the plate
sags or needs support. Slicers show this after you import and slice. Overhang
Check answers the question on its own page, before you pick a printer.

## What it reports

| Value | Meaning |
| --- | --- |
| Lowest angle | The flattest ceiling in the file, in degrees from horizontal |
| Under the limit | Faces and share of the surface area that need support |
| Surface | Total triangle area in mm² |
| Size X × Y × Z | Bounding box in millimetres |
| Lowest point | Smallest z, so you can see whether the part sits on the plate |

The limit is a slider from 20° to 70°, 45° by default. The colour map goes from
red (flat ceiling) through amber (at the limit) to green and blue (wall or top).
"Show only faces that need support" hides the rest.

## How the maths works

- **Angle per face.** The normal comes from the triangle winding. For a
  downward normal, the angle from horizontal is `acos(-nz)`: a flat ceiling
  gives 0°, a 45° slope 45°, a wall 90°. Upward and vertical faces count as 90°.
- **No libm in the core.** The freestanding core stores the cosine of the angle
  and leaves `acos` to the page and to the command line tool, so the wasm build
  needs no maths library.
- **Area share.** Each face keeps its area, so a few large ceilings count more
  than many small ones.
- **Size** comes from the bounding box, **lowest point** from the smallest z.

The view turns the part, not the model: the numbers are always for the file as
it is, with z up.

## How it is built

| File | Role |
| --- | --- |
| `core/overhang.cpp` | The engine. Freestanding C++17: no libc, no STL, no exceptions. Binary and ASCII STL parser, per-face normal and area, bounding box. |
| `docs/overhang.wasm` | The same C++ file compiled for wasm32 — 5 KB |
| `docs/wasm.js` | Loads the module, copies the file into wasm memory, turns the cosines into degrees |
| `docs/ui.js` | Report, limit slider, colour map on a canvas, drag to turn, copy and JSON |
| `cli/main.cpp` | `overhang model.stl` for the command line, text or `--json` |

There is no emscripten and no runtime library in the wasm build: the core has
its own 64 MB bump allocator, so JavaScript hands it a pointer and a length.

## Build it

Windows, with the C++ workload of Visual Studio (Clang and wasm-ld are in the
same install):

```bat
build.bat        :: build\overhang.exe and build\test_core.exe
build-wasm.bat   :: docs\overhang.wasm
```

Linux or macOS:

```bash
clang++ -std=c++17 -O2 -o overhang cli/main.cpp core/overhang.cpp
clang++ -std=c++17 -O2 -o test_core tests/test_core.cpp core/overhang.cpp && ./test_core
clang++ --target=wasm32 -std=c++17 -O2 -ffreestanding -fno-exceptions -fno-rtti -nostdlib \
  -Wl,--no-entry -Wl,--export-all -Wl,--export-memory \
  -o docs/overhang.wasm core/overhang.cpp
```

Then serve the folder: `python -m http.server 8774 --bind 127.0.0.1` and open
`http://127.0.0.1:8774/`.

```bash
./overhang docs/samples/cube-30deg.stl --limit 45
./overhang part.stl --limit 50 --json
```

The sample files are built by `tools/make_samples.py`.

## Tests

- `tests/test_core.cpp` — 19 checks on cubes built in memory: upright, turned
  30°, 45° and 180°, each against the analytic angle, plus the surface area, the
  lowest point and a degenerate triangle.
- `tests/wasm.test.mjs` — 7 checks against the wasm build in Node, including the
  shipped 30° sample.
- `docs/tests.html` — 12 checks in the browser against the same wasm file.

GitHub Actions builds the native core, the command line tool and the wasm
module on every push and runs both suites.

## Limits

- The normal comes from the triangle winding, and the winding can be wrong in a
  repaired file. There is no repair here.
- The part is measured as it is: no rotation, no placement on the plate. A part
  modelled on its side reads the wrong way round.
- A bridge is a flat ceiling, so it counts as an overhang. The tool does not
  know which ceilings can bridge.
- Units are read as millimetres. STL has no units; Unit Doctor can fix that.
- No support generation, no slicing, no OBJ or 3MF.

## License

MIT.
