"""Build the demo STLs: a 20 mm cube upright, turned 30 degrees and 45 degrees.

Each cube is turned about the X axis and moved up until its lowest point sits
on z = 0, which is how a part sits on a build plate.
"""

import math
import struct
from pathlib import Path

FACES = [
    (0, 2, 1), (0, 3, 2), (4, 5, 6), (4, 6, 7),
    (0, 1, 5), (0, 5, 4), (1, 2, 6), (1, 6, 5),
    (2, 3, 7), (2, 7, 6), (3, 0, 4), (3, 4, 7),
]


def cube(size, degrees):
    corners = [
        (0, 0, 0), (size, 0, 0), (size, size, 0), (0, size, 0),
        (0, 0, size), (size, 0, size), (size, size, size), (0, size, size),
    ]
    a = math.radians(degrees)
    ca, sa = math.cos(a), math.sin(a)
    turned = [(x, y * ca - z * sa, y * sa + z * ca) for x, y, z in corners]
    low = min(p[2] for p in turned)
    moved = [(x, y, z - low) for x, y, z in turned]
    return [(moved[a], moved[b], moved[c]) for a, b, c in FACES]


def write(path, tris):
    data = bytearray(84)
    data[0:24] = b"Overhang Check sample   "
    struct.pack_into("<I", data, 80, len(tris))
    for a, b, c in tris:
        data += struct.pack("<3f", 0.0, 0.0, 0.0)
        for v in (a, b, c):
            data += struct.pack("<3f", *v)
        data += b"\0\0"
    Path(path).write_bytes(bytes(data))


out = Path(__file__).resolve().parent.parent / "docs" / "samples"
out.mkdir(parents=True, exist_ok=True)

write(out / "cube-upright.stl", cube(20, 0))
write(out / "cube-30deg.stl", cube(20, 30))
write(out / "cube-45deg.stl", cube(20, 45))
print("wrote 3 files to", out)
