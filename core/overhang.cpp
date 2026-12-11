// Overhang Check core - which faces of an STL need support.
//
// Freestanding C++: no libc, no STL, no exceptions. It builds for wasm32
// (the web page) and as a static library (the command line tool).
//
// The core stores the cosine of the overhang angle per face, not the angle,
// because that needs no libm call: c = -normal.z for a downward face, and 0
// for an upward or vertical one. 0 degrees = flat ceiling, 45 = a 45 degree
// slope, 90 = a wall or a top. The page and the command line turn c into
// degrees with acos.

typedef unsigned char u8;
typedef unsigned int u32;
typedef int i32;
typedef float f32;

// ---------------------------------------------------------------- memory ----

static const u32 kArenaBytes = 64u << 20;
__attribute__((aligned(16))) static u8 gArena[kArenaBytes];
static u32 gArenaTop = 0;

static void* alloc(u32 bytes) {
  u32 at = (gArenaTop + 15u) & ~15u;
  if (bytes > kArenaBytes || at + bytes > kArenaBytes) return 0;
  gArenaTop = at + bytes;
  void* p = gArena + at;
  u8* b = (u8*)p;
  for (u32 i = 0; i < bytes; i++) b[i] = 0;
  return p;
}

// ------------------------------------------------------------------ input ---

static f32* gPos = 0;
static i32 gTris = 0;
static i32 gError = 0;

static u32 readU32(const u8* p) {
  return (u32)p[0] | ((u32)p[1] << 8) | ((u32)p[2] << 16) | ((u32)p[3] << 24);
}

static f32 readF32(const u8* p) {
  union { u32 u; f32 f; } v;
  v.u = readU32(p);
  return v.f;
}

static bool isSpace(u8 c) { return c == ' ' || c == '\t' || c == '\n' || c == '\r'; }

static const u8* parseNumber(const u8* p, const u8* end, f32* out) {
  i32 sign = 1;
  while (p < end && isSpace(*p)) p++;
  if (p < end && (*p == '-' || *p == '+')) {
    if (*p == '-') sign = -1;
    p++;
  }
  f32 v = 0;
  bool any = false;
  while (p < end && *p >= '0' && *p <= '9') { v = v * 10 + (f32)(*p - '0'); p++; any = true; }
  if (p < end && *p == '.') {
    p++;
    f32 f = 0.1f;
    while (p < end && *p >= '0' && *p <= '9') { v += (f32)(*p - '0') * f; f *= 0.1f; p++; any = true; }
  }
  if (any && p < end && (*p == 'e' || *p == 'E')) {
    p++;
    i32 es = 1;
    if (p < end && (*p == '-' || *p == '+')) { if (*p == '-') es = -1; p++; }
    i32 ev = 0;
    while (p < end && *p >= '0' && *p <= '9') { ev = ev * 10 + (*p - '0'); p++; }
    if (ev > 64) ev = 64;
    for (i32 i = 0; i < ev; i++) v = es > 0 ? v * 10 : v * 0.1f;
  }
  *out = sign * v;
  return p;
}

static bool wordAt(const u8* p, const u8* end, const char* w) {
  while (*w) {
    if (p >= end || *p != (u8)*w) return false;
    p++; w++;
  }
  return true;
}

static i32 parseAscii(const u8* d, i32 len) {
  const u8* end = d + len;
  i32 count = 0;
  for (const u8* q = d; q + 6 <= end; q++) {
    if (wordAt(q, end, "vertex") && (q == d || !(q[-1] >= 'a' && q[-1] <= 'z' || q[-1] >= 'A' && q[-1] <= 'Z'))) count++;
  }
  if (count == 0 || count % 3 != 0) return -10;
  if ((u32)count * 3u * 4u > kArenaBytes / 2) return -11;
  f32* pos = (f32*)alloc((u32)count * 3u * 4u);
  if (!pos) return -12;
  i32 at = 0;
  for (const u8* q = d; q + 6 <= end && at < count; q++) {
    if (wordAt(q, end, "vertex") && (q == d || !(q[-1] >= 'a' && q[-1] <= 'z' || q[-1] >= 'A' && q[-1] <= 'Z'))) {
      const u8* r = q + 6;
      f32 x = 0, y = 0, z = 0;
      r = parseNumber(r, end, &x);
      r = parseNumber(r, end, &y);
      r = parseNumber(r, end, &z);
      pos[at * 3] = x; pos[at * 3 + 1] = y; pos[at * 3 + 2] = z;
      at++;
      q = r - 1;
    }
  }
  if (at != count) return -13;
  gPos = pos;
  gTris = count / 3;
  return gTris;
}

static i32 parseBinary(const u8* d, i32 len) {
  if (len < 84) return -20;
  u32 count = readU32(d + 80);
  if (count == 0) return -21;
  if (84u + count * 50u > (u32)len + 1u) return -22;
  if ((u32)count * 9u * 4u > kArenaBytes / 2) return -23;
  f32* pos = (f32*)alloc((u32)count * 9u * 4u);
  if (!pos) return -24;
  const u8* p = d + 84;
  for (u32 t = 0; t < count; t++) {
    p += 12; // stored normal is ignored, the winding gives the normal
    for (i32 v = 0; v < 9; v++) { pos[t * 9 + v] = readF32(p); p += 4; }
    p += 2;
  }
  gPos = pos;
  gTris = (i32)count;
  return gTris;
}

static i32 loadMesh(const u8* data, i32 len) {
  if (!data || len < 15) { gError = -1; return -1; }
  if (len >= 84) {
    u32 count = readU32(data + 80);
    if (count > 0 && 84u + count * 50u == (u32)len) {
      i32 r = parseBinary(data, len);
      gError = r < 0 ? r : 0;
      return r;
    }
  }
  const u8* p = data;
  const u8* end = data + len;
  while (p < end && isSpace(*p)) p++;
  if (wordAt(p, end, "solid")) {
    i32 r = parseAscii(data, len);
    if (r >= 0) { gError = 0; return r; }
  }
  i32 r = parseBinary(data, len);
  gError = r < 0 ? r : 0;
  return r;
}

// --------------------------------------------------------------- results ----

static f32 sqrtf32(f32 x) { return __builtin_sqrtf(x); }

static f32 gDims[3] = {0, 0, 0};
static f32 gZMin = 0;
static f32 gArea = 0;
static i32 gDegenerate = 0;
static f32* gCos = 0;   // per triangle: cosine of the overhang angle
static f32* gAreas = 0;

static void analyse() {
  gDims[0] = gDims[1] = gDims[2] = 0;
  gArea = 0;
  gDegenerate = 0;
  gZMin = 0;
  gCos = 0;
  gAreas = 0;
  if (gTris <= 0 || !gPos) return;

  gCos = (f32*)alloc((u32)gTris * 4u);
  gAreas = (f32*)alloc((u32)gTris * 4u);
  if (!gCos || !gAreas) return;

  f32 mn[3] = {1e30f, 1e30f, 1e30f};
  f32 mx[3] = {-1e30f, -1e30f, -1e30f};

  for (i32 t = 0; t < gTris; t++) {
    const f32* p = gPos + t * 9;
    for (i32 v = 0; v < 3; v++) {
      for (i32 a = 0; a < 3; a++) {
        f32 c = p[v * 3 + a];
        if (c < mn[a]) mn[a] = c;
        if (c > mx[a]) mx[a] = c;
      }
    }
    f32 ux = p[3] - p[0], uy = p[4] - p[1], uz = p[5] - p[2];
    f32 vx = p[6] - p[0], vy = p[7] - p[1], vz = p[8] - p[2];
    f32 nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    f32 len = sqrtf32(nx * nx + ny * ny + nz * nz);
    if (len < 1e-12f) {
      gDegenerate++;
      gCos[t] = 0;
      gAreas[t] = 0;
      continue;
    }
    f32 c = -nz / len;
    if (c < 0) c = 0;
    if (c > 1) c = 1;
    gCos[t] = c;
    gAreas[t] = len * 0.5f;
    gArea += gAreas[t];
  }

  for (i32 a = 0; a < 3; a++) {
    gDims[a] = mx[a] - mn[a];
  }
  gZMin = mn[2];
}

extern "C" {

void oc_reset() {
  gArenaTop = 0;
  gPos = 0;
  gTris = 0;
  gError = 0;
  gCos = 0;
  gAreas = 0;
  gArea = 0;
  gDegenerate = 0;
  gZMin = 0;
  gDims[0] = gDims[1] = gDims[2] = 0;
}

void* oc_alloc(u32 bytes) { return alloc(bytes); }

u32 oc_arena_used() { return gArenaTop; }

// Returns the triangle count, or a negative error code.
i32 oc_load(const u8* data, i32 len) {
  gPos = 0;
  gTris = 0;
  i32 r = loadMesh(data, len);
  if (r > 0) analyse();
  return r;
}

i32 oc_error() { return gError; }
i32 oc_triangles() { return gTris; }
const f32* oc_positions() { return gPos; }
const f32* oc_cosines() { return gCos; }
const f32* oc_areas() { return gAreas; }

// 7 floats: triangles, dx, dy, dz, degenerate, area, lowest z.
void oc_summary(f32* out) {
  out[0] = (f32)gTris;
  out[1] = gDims[0];
  out[2] = gDims[1];
  out[3] = gDims[2];
  out[4] = (f32)gDegenerate;
  out[5] = gArea;
  out[6] = gZMin;
}

} // extern "C"
