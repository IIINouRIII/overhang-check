// overhang - command line front end for the Overhang Check core.
//
// Usage: overhang model.stl [--limit 45] [--json]

#include <cmath>
#include <cstdio>
#include <cstdlib>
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

static bool readFile(const char* path, std::vector<unsigned char>& out) {
  FILE* f = std::fopen(path, "rb");
  if (!f) return false;
  std::fseek(f, 0, SEEK_END);
  long size = std::ftell(f);
  std::fseek(f, 0, SEEK_SET);
  if (size <= 0) { std::fclose(f); return false; }
  out.resize((size_t)size);
  size_t got = std::fread(out.data(), 1, out.size(), f);
  std::fclose(f);
  return got == out.size();
}

static double degrees(float c) {
  if (c <= 0) return 90.0;
  if (c >= 1) return 0.0;
  return std::acos((double)c) * 180.0 / 3.14159265358979;
}

int main(int argc, char** argv) {
  const char* path = 0;
  double limit = 45.0;
  bool json = false;

  for (int i = 1; i < argc; i++) {
    if (!std::strcmp(argv[i], "--json")) json = true;
    else if (!std::strcmp(argv[i], "--limit") && i + 1 < argc) limit = std::atof(argv[++i]);
    else if (argv[i][0] != '-') path = argv[i];
  }

  if (!path) {
    std::fprintf(stderr, "usage: overhang model.stl [--limit 45] [--json]\n");
    return 2;
  }

  std::vector<unsigned char> bytes;
  if (!readFile(path, bytes)) {
    std::fprintf(stderr, "overhang: cannot read %s\n", path);
    return 2;
  }

  oc_reset();
  int tris = oc_load(bytes.data(), (int)bytes.size());
  if (tris <= 0) {
    std::fprintf(stderr, "overhang: not a usable STL (error %d)\n", tris);
    return 1;
  }

  float s[7];
  oc_summary(s);
  const float* areas = oc_areas();
  const float* cosines = oc_cosines();

  double total = 0, below = 0;
  int belowFaces = 0, measured = 0;
  double lowest = 90.0;
  for (int t = 0; t < tris; t++) {
    if (areas[t] <= 0) continue;
    measured++;
    total += areas[t];
    double angle = degrees(cosines[t]);
    if (angle < lowest) lowest = angle;
    if (angle < limit) { below += areas[t]; belowFaces++; }
  }
  double share = total > 0 ? 100.0 * below / total : 0.0;

  if (json) {
    std::printf("{\n");
    std::printf("  \"file\": \"%s\",\n", path);
    std::printf("  \"triangles\": %d,\n", tris);
    std::printf("  \"degenerateTriangles\": %d,\n", (int)s[4]);
    std::printf("  \"sizeMm\": [%.4f, %.4f, %.4f],\n", s[1], s[2], s[3]);
    std::printf("  \"areaMm2\": %.4f,\n", s[5]);
    std::printf("  \"lowestZ\": %.4f,\n", s[6]);
    std::printf("  \"limitDegrees\": %.1f,\n", limit);
    std::printf("  \"lowestAngleDegrees\": %.2f,\n", measured ? lowest : 0.0);
    std::printf("  \"facesNeedingSupport\": %d,\n", belowFaces);
    std::printf("  \"areaNeedingSupportPercent\": %.2f\n", share);
    std::printf("}\n");
    return 0;
  }

  std::printf("file        %s\n", path);
  std::printf("triangles   %d", tris);
  if ((int)s[4] > 0) std::printf(" (%d degenerate)", (int)s[4]);
  std::printf("\n");
  std::printf("size        %.3f x %.3f x %.3f mm\n", s[1], s[2], s[3]);
  std::printf("area        %.2f mm2\n", s[5]);
  std::printf("lowest z    %.3f mm\n", s[6]);
  std::printf("lowest      %.1f degrees from horizontal\n", measured ? lowest : 0.0);
  std::printf("below %.0f   %d faces, %.2f %% of the area\n", limit, belowFaces, share);
  return 0;
}
