"""Build the boarding comic's alien officer as an animated SDK7 GLB."""

import json
from math import cos, hypot, radians, sin, tau
from pathlib import Path
from struct import pack


ARMOR, EDGE, SKIN, SKULL, CAPE, LINING, AMBER = range(7)
colors = [
    ("Charcoal armor", [.029, .023, .045], [.006, .005, .010]),
    ("Indigo armor bevel", [.110, .111, .193], [.015, .014, .029]),
    ("Blue slate skin", [.189, .227, .365], [.018, .024, .044]),
    ("Swept skull facets", [.304, .346, .536], [.023, .029, .054]),
    ("Wine cape", [.279, .029, .072], [.047, .008, .022]),
    ("Cape lining", [.089, .014, .046], [.018, .004, .011]),
    ("Amber eye and gauntlet", [1, .44, .06], [1, .38, .044]),
]
nodes = []
shapes = []


def node(name, translation=(0, 0, 0), parent=None):
    i = len(nodes)
    nodes.append({"name": name, "translation": translation})
    shapes.append({})
    if parent is not None:
        nodes[parent].setdefault("children", []).append(i)
    return i


def face(part, material, *vertices):
    vertices_out = shapes[part].setdefault(material, [])
    start = vertices[0]
    for a, b in zip(vertices[1:], vertices[2:]):
        ux, uy, uz = (x - y for x, y in zip(a, start))
        vx, vy, vz = (x - y for x, y in zip(b, start))
        cross = (uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx)
        length = hypot(*cross)
        if length > 1e-6:
            normal = tuple(value / length for value in cross)
            vertices_out.extend((vertex, normal) for vertex in (start, a, b))


def loft(part, material, bands, facets=None, x=0):
    rings = []
    for height, width, front, back in bands:
        center = (front + back) / 2
        depth = (front - back) / 2
        outline = [(0, 1), (.75, .77), (1, 0), (.66, -.82), (0, -1), (-.66, -.82), (-1, 0), (-.75, .77)]
        rings.append([(x + side * width, height, center + offset * depth) for side, offset in outline])
    face(part, material, *reversed(rings[0]))
    face(part, material, *rings[-1])
    for below, above in zip(rings, rings[1:]):
        for i in range(8):
            j = (i + 1) % 8
            color = facets if facets is not None and i in (1, 4, 6) else material
            face(part, color, below[i], below[j], above[j], above[i])


root = node("Alien guard")
hips = node("Hips", (0, 1.19, 0), root)
loft(hips, ARMOR, [(-.18, .26, .15, -.13), (.05, .33, .18, -.21), (.26, .26, .16, -.17)], EDGE)
torso = node("Chest", (0, .22, 0), hips)
loft(torso, ARMOR, [(-.09, .25, .16, -.17), (.18, .29, .25, -.24),
                   (.47, .39, .27, -.28), (.59, .32, .14, -.20)], EDGE)
loft(torso, ARMOR, [(.48, .23, .17, -.16), (.62, .175, .14, -.145), (.71, .15, .12, -.13)], EDGE)
face(torso, EDGE, (-.30, .48, .236), (0, .31, .277), (.30, .48, .236),
     (.23, .50, .261), (0, .402, .287), (-.23, .50, .261))
face(torso, AMBER, (-.05, .32, .279), (.05, .32, .279), (0, .388, .287))

head = node("Alien head", (0, .64, .04), torso)
loft(head, SKIN, [(-.05, .091, .25, -.116), (.092, .182, .402, -.27), (.219, .255, .392, -.46),
                 (.325, .295, .28, -.58), (.482, .237, .01, -.68), (.45, .080, -.24, -.68)], SKULL)
for side in (-1, 1):
    face(head, ARMOR, (side * .04, .164, .407), (side * .234, .211, .337),
         (side * .267, .181, .292), (side * .102, .127, .390))
    face(head, AMBER, (side * .072, .158, .413), (side * .215, .192, .356),
         (side * .171, .142, .377))

cape = node("Cape", (0, .50, -.23), torso)
for side in (-1, 1):
    face(cape, CAPE, (0, -.02, -.072), (side * .36, 0, -.02),
         (side * .41, -.70, -.16), (side * .44, -1.16, -.33), (0, -1.27, -.43))
    face(cape, LINING, (0, -.02, -.082), (side * .075, -.03, -.079),
         (side * .21, -1.24, -.412), (0, -1.28, -.44))

limbs = []
for side, label in ((-1, "Left"), (1, "Right")):
    shoulder = node(label + " shoulder", (side * .38, .49, 0), torso)
    loft(shoulder, EDGE, [(-.235, .105, .18, -.14), (-.12, .235, .25, -.23), (.03, .20, .24, -.23),
                          (.12, .145, .1, -.13)], ARMOR, x=side * .06)
    loft(shoulder, ARMOR, [(-.38, .102, .085, -.10), (-.14, .127, .116, -.098)], EDGE, x=side * .045)
    face(shoulder, AMBER, (side * .063, -.068, .250), (side * .188, -.075, .225),
         (side * .184, -.102, .222), (side * .071, -.098, .250))
    elbow = node(label + " gauntlet", (side * .052, -.365, .015), shoulder)
    loft(elbow, ARMOR, [(-.35, .097, .115, -.077), (-.19, .15, .146, -.127),
                       (-.045, .123, .138, -.094), (0, .10, .08, -.09)], EDGE)
    loft(elbow, EDGE, [(-.46, .080, .13, -.053), (-.32, .09, .107, -.071)])
    face(elbow, AMBER, (-.07, -.20, .143), (.07, -.20, .143), (.051, -.12, .148), (-.051, -.12, .148))

    hip = node(label + " thigh", (side * .187, -.065, 0), hips)
    loft(hip, ARMOR, [(-.51, .121, .104, -.109), (-.24, .164, .136, -.131),
                     (-.02, .154, .131, -.124)], EDGE)
    knee = node(label + " boot", (0, -.49, 0), hip)
    loft(knee, EDGE, [(-.612, .121, .254, -.123), (-.505, .125, .254, -.142),
                      (-.404, .113, .126, -.117), (-.12, .115, .133, -.121), (.06, .13, .167, -.118)], ARMOR)
    limbs.append((side, shoulder, elbow, hip, knee))


buffer = bytearray()
views = []
accessors = []
meshes = []
animations = []


def accessor(rows, target=None):
    offset = len(buffer)
    size = len(rows[0])
    for row in rows:
        buffer.extend(pack("<" + "f" * size, *row))
    view = {"buffer": 0, "byteOffset": offset, "byteLength": len(buffer) - offset}
    if target:
        view["target"] = target
    views.append(view)
    accessors.append({
        "bufferView": len(views) - 1, "componentType": 5126, "count": len(rows),
        "type": {1: "SCALAR", 3: "VEC3", 4: "VEC4"}[size],
        "min": [min(row[i] for row in rows) for i in range(size)],
        "max": [max(row[i] for row in rows) for i in range(size)],
    })
    return len(accessors) - 1


for i, part in enumerate(shapes):
    if not part:
        continue
    primitives = []
    for material, vertices in part.items():
        positions, normals = zip(*vertices)
        primitives.append({"attributes": {"POSITION": accessor(positions, 34962), "NORMAL": accessor(normals, 34962)},
                           "material": material, "mode": 4})
    nodes[i]["mesh"] = len(meshes)
    meshes.append({"primitives": primitives})


def rotation(axis, degrees):
    half = radians(degrees) / 2
    return tuple(sin(half) if i == axis else 0 for i in range(3)) + (cos(half),)


def clip(name, times, offsets, turns):
    timeline = accessor([(time,) for time in times])
    channels = []
    samplers = []
    for part, path, rows in [(hips, "translation", [(0, 1.19 + delta, 0) for delta in offsets])] + [
        (part, "rotation", [rotation(axis, amount) for amount in angles]) for part, axis, angles in turns
    ]:
        channels.append({"sampler": len(samplers), "target": {"node": part, "path": path}})
        samplers.append({"input": timeline, "output": accessor(rows), "interpolation": "LINEAR"})
    animations.append({"name": name, "channels": channels, "samplers": samplers})


cycle = [sin(tau * i / 8) for i in range(9)]
stride = [(torso, 2, [3 * step for step in cycle]), (cape, 0, [-5 + 3 * step for step in cycle])]
pulse = [(torso, 0, [0, 9, 16, 4, 1, 0]), (cape, 0, [0, -4, -9, 6, 3, 0])]
fall = [(torso, 0, [0, -17, 12, 44, 51]), (cape, 0, [0, 13, 19, 25, 27])]
idle = [(torso, 0, [0, 2, 0, -1, 0]), (head, 0, [0, -3, 0, 3, 0]), (cape, 0, [0, -2, 0, 1, 0])]
for side, shoulder, elbow, hip, knee in limbs:
    stride.extend([
        (hip, 0, [side * step * 32 for step in cycle]),
        (knee, 0, [max(0, side * step) * 21 for step in cycle]),
        (shoulder, 0, [-side * step * 23 for step in cycle]),
        (elbow, 0, [-10 - max(0, -side * step) * 11 for step in cycle]),
    ])
    pulse.extend([(shoulder, 0, [0, -38, -64, -93, -26, 0]), (elbow, 0, [0, -22, -39, -9, -15, 0]),
                  (hip, 0, [0, -8, -15, -8, 0, 0]), (knee, 0, [0, 10, 20, 11, 0, 0])])
    fall.extend([(hip, 0, [0, -7, -33, -62, -69]), (knee, 0, [0, 12, 40, 57, 61]),
                 (shoulder, 0, [0, -30, -34, 9, 21]), (elbow, 0, [0, -10, -15, -34, -37])])
    idle.extend((part, 0, [0] * 5) for part in (shoulder, elbow, hip, knee))

clip("Idle", [0, .42, .84, 1.26, 1.68], [0, .015, 0, .016, 0], idle)
clip("March", [i * .0875 for i in range(9)], [.016 + abs(step) * .018 for step in cycle], stride + [(head, 0, [0] * 9)])
clip("Pulse", [0, .32, .70, .90, 1.08, 1.29], [0, -.06, -.13, -.03, -.015, 0], pulse + [(head, 0, [0] * 6)])
clip("Fall", [0, .11, .32, .52, .66], [0, .045, -.23, -.62, -.77], fall + [(head, 0, [0, -10, -4, 14, 16])])

materials = [{"name": name, "doubleSided": True, "emissiveFactor": glow,
              "pbrMetallicRoughness": {"baseColorFactor": [*base, 1], "metallicFactor": .23, "roughnessFactor": .64}}
             for name, base, glow in colors]
document = {
    "asset": {"version": "2.0", "generator": "Orbital Foundry alien guard modeler"},
    "scene": 0, "scenes": [{"nodes": [root]}], "nodes": nodes, "meshes": meshes, "materials": materials,
    "animations": animations, "accessors": accessors, "bufferViews": views, "buffers": [{"byteLength": len(buffer)}],
}
metadata = json.dumps(document, separators=(",", ":")).encode()
metadata += b" " * (-len(metadata) % 4)
output = Path(__file__).resolve().parents[1] / "assets/foundry/alien-guard.glb"
output.write_bytes(pack("<4sII", b"glTF", 2, len(metadata) + len(buffer) + 28)
                   + pack("<I4s", len(metadata), b"JSON") + metadata
                   + pack("<I4s", len(buffer), b"BIN\0") + buffer)
print(f"{output.name}: {sum(len(vertices) for part in shapes for vertices in part.values()) // 3} triangles, "
      f"{len(animations)} clips")
