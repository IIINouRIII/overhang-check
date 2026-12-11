// Native test for the Overhang Check core. Builds boxes in memory, upright and
// turned, and checks the cosine of the overhang angle against the geometry.

#include <cmath>
#include <cstdio>
#include <cstring>
#include <vector>

extern "C" {
int oc_load(const unsigned char* data, int len);
void oc_reset();
void oc_summary(float* out);
int oc_triangles();
const float* oc_areas();
const float* oc_cosines();
}

static int failures = 0;

static void check(bool ok, const char* what) {
  std::printf("%s %s\n", ok ? "PASS" : "FAIL", what);
  if (!ok) failures++;
}

static void push(std::vector<unsigned char>& out, const void* p, size_t n) {
  const unsigned char* b = (const unsigned char*)p;
  out.insert(out.end(), b, b + n);
}

struct Vec { float x, y, z; };

static void face(std::vector<unsigned char>& out, Vec a, Vec b, Vec c) {
  float n[3] = {0, 0, 0};
  push(out, n, 12);
  for (Vec v : {a, b, c}) { float p[3] = {v.x, v.y, v.z}; push(out, p, 12); }
  unsigned short attr = 0;
  push(out, &attr, 2);
}

static const int FACES[12][3] = {
  {0,2,1},{0,3,2},{4,5,6},{4,6,7},{0,1,5},{0,5,4},
  {1,2,6},{1,6,5},{2,3,7},{2,7,6},{3,0,4},{3,4,7}
};

// A cube of side s, turned by angle degrees about the X axis, then moved up so
// the lowest point sits at z = 0.
static std::vector<unsigned char> boxStl(float s, float angle) {
  Vec v[8] = {
    {0, 0, 0}, {s, 0, 0}, {s, s, 0}, {0, s, 0},
    {0, 0, s}, {s, 0, s}, {s, s, s}, {0, s, s}
  };
  float a = angle * 3.14159265358979f / 180.0f;
  float ca = std::cos(a), sa = std::sin(a);
  float lowest = 1e30f;
  for (auto& p : v) {
    float y = p.y * ca - p.z * sa;
    float z = p.y * sa + p.z * ca;
    p.y = y;
    p.z = z;
    if (z < lowest) lowest = z;
  }
  for (auto& p : v) p.z -= lowest;

  std::vector<unsigned char> out(84, 0);
  unsigned count = 0;
  for (auto& f : FACES) {
    face(out, v[f[0]], v[f[1]], v[f[2]]);
    count++;
  }
  std::memcpy(out.data() + 80, &count, 4);
  return out;
}

static bool run(const std::vector<unsigned char>& stl, float* s) {
  oc_reset();
  if (oc_load(stl.data(), (int)stl.size()) <= 0) return false;
  oc_summary(s);
  return true;
}

int main() {
  float s[7];

  // An upright 20 mm cube: the bottom is a flat ceiling, every other face is a
  // wall or a top.
  check(run(boxStl(20, 0), s), "upright cube loads");
  check(s[0] == 12, "upright cube has 12 triangles");
  check(s[1] > 19.99f && s[1] < 20.01f, "cube is 20 mm wide");
  check(s[5] > 2399 && s[5] < 2401, "cube surface is 2400 mm2");
  check(s[6] > -0.001f && s[6] < 0.001f, "cube sits on z = 0");

  const float* c = oc_cosines();
  int flat = 0, walls = 0;
  for (int t = 0; t < 12; t++) {
    if (c[t] > 0.999f) flat++;
    if (c[t] < 0.001f) walls++;
  }
  check(flat == 2, "two bottom triangles point straight down");
  check(walls == 10, "ten triangles are walls or the top");

  // Turned 45 degrees: the two faces that pointed down or sideways now lie at
  // 45 degrees, cos = 0.7071.
  check(run(boxStl(20, 45), s), "45 degree cube loads");
  check(s[5] > 2399 && s[5] < 2401, "surface does not change when it is turned");
  c = oc_cosines();
  float best = 0;
  for (int t = 0; t < 12; t++) if (c[t] > best) best = c[t];
  check(std::fabs(best - 0.7071f) < 0.002f, "45 degree cube has a 45 degree overhang");
  int at45 = 0;
  for (int t = 0; t < 12; t++) if (std::fabs(c[t] - 0.7071f) < 0.002f) at45++;
  check(at45 == 4, "two 45 degree faces, four triangles");

  // 30 degrees: cos 30 = 0.8660.
  check(run(boxStl(20, 30), s), "30 degree cube loads");
  c = oc_cosines();
  best = 0;
  for (int t = 0; t < 12; t++) if (c[t] > best) best = c[t];
  check(std::fabs(best - 0.8660f) < 0.002f, "30 degree cube has a 30 degree overhang");

  // Upside down: the old top is now a flat ceiling.
  check(run(boxStl(20, 180), s), "turned cube loads");
  c = oc_cosines();
  flat = 0;
  for (int t = 0; t < 12; t++) if (c[t] > 0.999f) flat++;
  check(flat == 2, "an upside-down cube has a flat ceiling");

  // A degenerate triangle is counted and gets no angle.
  std::vector<unsigned char> bad = boxStl(20, 0);
  face(bad, {1, 1, 1}, {1, 1, 1}, {2, 2, 2});
  unsigned thirteen = 13;
  std::memcpy(bad.data() + 80, &thirteen, 4);
  check(run(bad, s), "file with a degenerate triangle loads");
  check((int)s[4] == 1, "degenerate triangle is counted");

  // Rejections.
  oc_reset();
  unsigned char junk[8] = {0};
  check(oc_load(junk, 8) < 0, "short file is rejected");

  std::printf("%s\n", failures ? "FAILED" : "ALL PASS");
  return failures ? 1 : 0;
}
