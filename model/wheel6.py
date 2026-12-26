"""Local geometry of the lift and handoff turret. Units in metres, +Z faces the viewer."""

import math
from pathlib import Path
import numpy as np
from geometry import box, cylinder, tube, merge, rot_x, rot_z, T
from glb import encode

ROOT = Path(__file__).resolve().parents[1]
COUNT = 8
PITCH = 360 / COUNT
START = 225
P = 0.220  # radial datum of the cassette
RIM = 0.300
HUB = RIM * 0.28
SHAFT = 0.045
SEG = 128
LOADED = (1,)


def angle(station):
    """Number the fixed positions clockwise, looking from positive Z."""
    return (START - (station - 1) * PITCH) % 360


def sector(ri, ro, first, last, thickness, z):
    """Solid annular segment with the same edge tessellation as the cheek rings."""
    steps = round((last - first) * SEG / 360)
    vertices = []

    def quad(a, b, c, d):
        vertices.extend((a, b, c, a, c, d))

    def point(r, deg, sign):
        rad = math.radians(deg)
        return [r * math.cos(rad), r * math.sin(rad), z + sign * thickness / 2]

    pairs = []
    for a in np.linspace(first, last, steps + 1):
        pairs.append([point(ri, a, 1), point(ro, a, 1), point(ro, a, -1), point(ri, a, -1)])
    quad(*reversed(pairs[0]))
    quad(*pairs[-1])
    for left, right in zip(pairs, pairs[1:]):
        for i in range(4):
            j = (i + 1) % 4
            quad(left[i], left[j], right[j], right[i])
    return np.asarray(vertices)


def cheek(side):
    z = side * 0.055
    inner = P - 0.018
    outer = RIM - 0.018
    spokes = []
    for i in range(COUNT):
        mid = (i + 0.5) * PITCH
        spokes.append(sector(inner, outer, mid - 5.625, mid + 5.625, 0.014, z))
    return merge(tube(RIM, outer, 0.014, SEG, z),
                 tube(inner, HUB, 0.014, SEG, z), *spokes)


def cassette():
    """Two side walls butt against one seat. Feet reach the inner cheek faces."""
    return merge(
        *[box(0.082, 0.008, 0.080, P + 0.019, s * 0.026, 0) for s in (1, -1)],
        box(0.012, 0.060, 0.080, P - 0.028, 0, 0),
        *[box(0.012, 0.042, 0.008, P - 0.028, 0, s * 0.044) for s in (1, -1)],
    )


def make_parts():
    parts = []

    def add(code, role, vertices, finish, **metadata):
        suffix = "".join("-" + str(metadata[k]) for k in ("station", "side", "index") if k in metadata)
        parts.append((f"{code}-{role}{suffix}", vertices, finish,
                      dict(partId=code, role=role, **metadata)))

    add("E14", "shaft", cylinder(SHAFT, 0.400, 64), "alloy")
    add("E14", "hub", tube(HUB, SHAFT, 0.220, SEG), "steel")
    for side in (-1, 1):
        add("E14", "collar", tube((HUB + SHAFT) / 2, SHAFT, 0.012, 64, side * 0.116),
            "brass", side=side)
        add("E14", "end", tube(0.039, 0.018, 0.005, 64, side * 0.2025),
            "graphite", side=side)
        add("E15", "plate", cheek(side), "enamel", side=side)
        add("E15", "trim", tube(RIM, RIM - 0.003, 0.002, SEG, side * 0.063),
            "divider", side=side)
        screws = []
        for i in range(8):
            x = HUB + 0.013
            fastener = merge(cylinder(0.008, 0.002, 20, x, 0, side * 0.063),
                             cylinder(0.006, 0.006, 6, x, 0, side * 0.067))
            screws.append(rot_z(fastener, (i + 0.5) * PITCH))
        add("E15", "studs", merge(*screws), "brass", side=side)

    for n in range(1, COUNT + 1):
        a = angle(n)
        add("E15", "divider", rot_z(box(RIM * 0.55, 0.008, 0.096, RIM * 0.68), a - PITCH / 2),
            "divider", index=n)
        add("E45", "pocket", rot_z(cassette(), a), "alloy", station=n, angle=a)
        rivets = merge(*[cylinder(0.0035, 0.003, 12, P + x, s * 0.026, 0.0415)
                         for s in (1, -1) for x in (-0.008, 0.048)])
        add("E45", "caps", rot_z(rivets, a), "steel", station=n, angle=a)

        if n in LOADED:
            add("DEMO", "sample", rot_z(box(0.088, 0.023, 0.055, P + 0.022), a),
                "sample", station=n, angle=a)

    # Two supporting fingers, a crossbar and the stationary lifting frame.
    # Their coordinates are local to station 07, before rotating onto its axis.
    a = angle(7)
    fingers = merge(*[box(0.130, 0.008, 0.012, 0.380, -0.0155, s * 0.018) for s in (-1, 1)])
    add("E28", "fork", rot_z(fingers, a), "brass", angle=a)
    heel = merge(box(0.016, 0.012, 0.070, 0.453, -0.0255, 0),
                 box(0.016, 0.042, 0.070, 0.453, 0.0015, 0))
    add("E28", "heel", rot_z(heel, a), "tool", angle=a)
    support = merge(*[T(rot_x(cylinder(0.012, 0.440, 24), 90), x, -0.255, -0.095)
                      for x in (0.432, 0.484)],
                    *[box(0.096, 0.024, 0.070, 0.458, y, -0.095)
                      for y in (-0.487, -0.023)])
    add("E28", "mast", support, "steel")

    return parts


if __name__ == "__main__":
    parts = make_parts()
    target = ROOT / "assets/wheel6.glb"
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(encode(parts))
    print(f"{target.name} · {len(parts)} meshes · {sum(len(v)//3 for _, v, _, _ in parts)} triangles")
