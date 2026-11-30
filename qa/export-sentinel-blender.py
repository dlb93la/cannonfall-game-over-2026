"""Export the approved Blender Sentinel study for Cannonfall.

Run with Blender's Python by opening the Motion Study blend first.
The system Python needs Pillow for atlas compression.
The four rigid arms keep their authored joint positions and sampled poses.
"""
from array import array
from math import exp
from pathlib import Path
import json
import struct
import subprocess
from tempfile import TemporaryDirectory
import zlib

import bpy
from mathutils import Vector, noise

PROJECT = Path(__file__).resolve().parents[1]
DESTINATION = PROJECT / "assets/foundry/sentinel-ash"
SCENE = bpy.context.scene
RIG = next(group for group in SCENE.collection.children if group.name.startswith("00 · Sentinel motion"))
ROOT = next(obj for obj in RIG.objects if obj.parent is None)
ARMS = ("Port grappler", "Starboard grappler", "Port dorsal", "Starboard dorsal")
JOINTS = ("shoulder", "elbow", "wrist", "talon 1", "talon 2", "talon 3")
NAMES = ("port-grapple", "starboard-grapple", "port-dorsal", "starboard-dorsal")
JOINT_ASSETS = ("shoulder", "elbow", "wrist", "outer-jaw", "inner-jaw", "center-jaw")
FRAMES = sorted(set(range(1, 326, 4)) | {65, 78, 96, 115, 151, 166, 171, 177, 194, 215, 221, 225, 258, 263, 271, 295, 325})
MATERIALS = [
    {"name": "Weathered armor", "doubleSided": True, "pbrMetallicRoughness": {
        "baseColorFactor": [1, 1, 1, 1], "baseColorTexture": {"index": 0},
        "metallicFactor": .19, "roughnessFactor": .77},
        "emissiveTexture": {"index": 0}, "emissiveFactor": [.17, .14, .11]},
    {"name": "Dark mechanical assembly", "doubleSided": True, "pbrMetallicRoughness": {
        "baseColorFactor": [1, 1, 1, 1], "baseColorTexture": {"index": 0},
        "metallicFactor": .32, "roughnessFactor": .69},
        "emissiveTexture": {"index": 0}, "emissiveFactor": [.086, .071, .059]},
    {"name": "Forge status lamps", "doubleSided": True, "pbrMetallicRoughness": {
        "metallicFactor": .05, "roughnessFactor": .48, "baseColorFactor": [1, .45, .12, 1]},
        "emissiveFactor": [1, .245, .021]},
]


def png(path, width, height, channels, rows):
    def chunk(name, data):
        payload = name + data
        return struct.pack(">I", len(data)) + payload + struct.pack(">I", zlib.crc32(payload))
    filtered = b"".join(b"\0" + row for row in rows)
    path.write_bytes(b"\x89PNG\r\n\x1a\n" +
                     chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, channels, 0, 0, 0)) +
                     chunk(b"IDAT", zlib.compress(filtered, 9)) + chunk(b"IEND", b""))


ATLAS_SIDE = 2048
TILE = ATLAS_SIDE // 4
PAD = 6
WEATHER_MATERIALS = (
    "Ash-caked ceramic", "Fired iron and rust", "Sooted gunmetal", "Unpainted heat shield", "Bright steel",
)
FLAT_MATERIALS = ("Gasket and soot", "Ceramic paint chip", "Heat stained brass", "Enamel safety stripe", "Foundry base")
BOUNDS = ((-6.4, 6.4), (-2.6, 2.6), (-3.1, 4.4))


def wear_atlas(size):
    # Bake the original Blender shader ramps into a shared projected atlas.
    # Rest-space UVs remain fixed when the mechanical parts articulate.
    def byte(value):
        value = max(0, min(1, value))
        return round(255 * (value * 12.92 if value < .00313 else 1.055 * value ** (1 / 2.4) - .055))

    atlas = bytearray(size * size * 3)
    for projection in range(3):
        axes = tuple(axis for axis in range(3) if axis != projection)
        for v in range(TILE):
            for u in range(TILE):
                coordinate = Vector((.23, -.83, .36))
                for axis, px in zip(axes, (u, v)):
                    lo, hi = BOUNDS[axis]
                    coordinate[axis] = lo + (hi - lo) * max(0, min(1, (px - PAD) / (TILE - PAD * 2)))
                field = noise.fractal(coordinate * 4.7, .89, 2.1, 5)
                coast = noise.noise(coordinate * 2.2)
                pitting = noise.fractal(coordinate * 40, .9, 2.1, 3)
                soot = max(0, -coast - .32) * (.50 + max(0, pitting) * .23)
                base = .58 + .53 * field + .11 * coast - soot
                for category, name in enumerate(WEATHER_MATERIALS):
                    slot = category * 3 + projection
                    weight = max(0, min(1, base + (.055 if category == 0 else -.015)))
                    color = COLOR_RAMPS[name].evaluate(weight)
                    grey = sum(channel * factor for channel, factor in zip(color, (.248, .647, .105)))
                    warmth = .22 if category in (0, 1) else .32
                    ash = (.955, .994, 1.045) if category in (0, 2, 4) else (.995, .984, .96)
                    brightness = .97 + max(-.29, min(.21, pitting * .27))
                    pixel = ((slot // 4 * TILE + v) * size + slot % 4 * TILE + u) * 3
                    atlas[pixel:pixel + 3] = bytes(byte((channel * warmth + grey * (1 - warmth)) * tint * brightness)
                                                  for channel, tint in zip(color, ash))

    # Keep constant-color metal fittings in padded 64-pixel swatches.
    for index, name in enumerate(FLAT_MATERIALS):
        raw = bpy.data.materials[name].diffuse_color[:3]
        color = bytes(byte(v) for v in ((.071, .068, .063) if name == "Ceramic paint chip" else raw))
        for v in range(64):
            pixel = ((3 * TILE + 24 + v) * size + 3 * TILE + 16 + index * 88) * 3
            atlas[pixel:pixel + 64 * 3] = color * 64
    return (bytes(atlas[row:row + size * 3]) for row in range(0, len(atlas), size * 3))


def atlas_uv(name, position, projection):
    if name not in COLOR_RAMPS:
        index = FLAT_MATERIALS.index(name)
        return ((3 * TILE + 48 + index * 88) / ATLAS_SIDE, (3 * TILE + 56) / ATLAS_SIDE)
    index = WEATHER_MATERIALS.index(name) * 3 + projection
    uv = []
    for axis, tile in zip((axis for axis in range(3) if axis != projection), (index % 4, index // 4)):
        lo, hi = BOUNDS[axis]
        value = max(0, min(1, (position[axis] - lo) / (hi - lo)))
        uv.append((TILE * tile + PAD + value * (TILE - 2 * PAD - 1) + .5) / ATLAS_SIDE)
    return uv


COLOR_RAMPS = {name: next(node.color_ramp for node in bpy.data.materials[name].node_tree.nodes
                         if node.type == "VALTORGB") for name in WEATHER_MATERIALS}


def core_rows(size):
    from math import atan2, cos, hypot, pi
    for row in range(size):
        pixels = bytearray()
        y = .67 - (row + .5) / size * 1.34
        for col in range(size):
            x = (col + .5) / size * 1.34 - .67
            width = (y + .54) * (.593 / .885)
            alpha = max(0, min(1, 205 * min(.345 - y, width - abs(x))))
            radius = hypot(x, y)
            circuit = max(0, cos(radius * 119 + atan2(y, x) * 12 + cos(radius * 41))) ** 11
            edge = max(abs(x) / max(.001, width), (y + .54) / .885)
            traces = .31 * circuit * min(1, radius * 3)
            value = min(1, .13 + exp(-radius * 21) * 1.18 + traces + .81 * max(0, edge - .83) / .17)
            level = round(value * 255)
            pixels.extend((level, level, level, round(alpha * 255)))
        yield bytes(pixels)


def sdk_pos(v):
    return [round(v.x, 5), round(v.z, 5), round(v.y, 5)]


def gltf_vec(v):
    return (-v.x, v.z, v.y)


def sdk_rotation(q):
    return [round(-q.x, 5), round(-q.z, 5), round(-q.y, 5), round(q.w, 5)]


def parts(root, control):
    return [obj for obj in bpy.data.objects if obj.parent == control and obj.type in {"MESH", "CURVE"}
            and not (control == root and obj.name.startswith(("Triangular core glass", "Circuit triangle", "Reactor focal node")))]


def simplify(obj):
    # Reserve authored bevels for the large forms seen from the fight camera.
    priority = ("Brow", "Lower mandibular", "floating armor", "curved jaw", "Three-part refractory")
    for modifier in obj.modifiers:
        if modifier.type == "BEVEL":
            modifier.show_viewport = any(name in obj.name for name in priority)
            modifier.segments = 1
    if obj.type == "CURVE":
        obj.data.resolution_u = 4
        obj.data.bevel_resolution = 0
    hidden_fittings = ("Rear containment seam", "Dished reactor recess", "Burnt underbody drive collar",
                       "heat shield collar", "elbow retention plate")
    if obj.type == "MESH" and any(name in obj.name for name in hidden_fittings):
        detail = obj.modifiers.new("Runtime fitting budget", "DECIMATE")
        detail.ratio = .54


def render_primitives(objects, origin):
    mesh_primitives = {}
    depsgraph = bpy.context.evaluated_depsgraph_get()
    for obj in objects:
        evaluated = obj.evaluated_get(depsgraph)
        mesh = evaluated.to_mesh()
        mesh.calc_loop_triangles()
        matrix = obj.matrix_world
        norm_matrix = matrix.to_3x3().inverted().transposed()
        positions = [matrix @ v.co for v in mesh.vertices]
        corners = mesh.corner_normals
        for triangle in mesh.loop_triangles:
            material = mesh.materials[mesh.polygons[triangle.polygon_index].material_index]
            kind = (2 if material.name in {"Amber coil", "Heated red seam", "Core filament", "Liquid core"}
                    else 0 if "ceramic" in material.name or material.name == "Ceramic paint chip" else 1)
            positions_out, normals, uvs, indices, indexed = mesh_primitives.setdefault(
                kind, (array("f"), array("f"), array("f"), array("I"), {}))
            normal = norm_matrix @ triangle.normal
            dominant = max(range(3), key=lambda axis: abs(normal[axis]))
            for loop in triangle.loops:
                vertex = mesh.loops[loop].vertex_index
                position = positions[vertex]
                direction = (norm_matrix @ corners[loop].vector).normalized()
                key = (obj.name, material.name, vertex, dominant, *(round(v, 4) for v in direction))
                index = indexed.get(key)
                if index is None:
                    index = len(positions_out) // 3
                    indexed[key] = index
                    positions_out.extend(gltf_vec(position - origin))
                    normals.extend(gltf_vec(direction))
                    uvs.extend(atlas_uv(material.name, position, dominant) if kind != 2 else (0, 0))
                indices.append(index)
        evaluated.to_mesh_clear()
    return mesh_primitives


def write_glb(path, primitives):
    binary = bytearray()
    doc = {
        "asset": {"version": "2.0", "generator": "Cannonfall Sentinel Blender exporter"},
        "scene": 0, "scenes": [{"nodes": [0]}], "nodes": [{"mesh": 0, "name": path.stem}],
        "meshes": [{"primitives": []}], "materials": MATERIALS,
        "images": [{"uri": "foundry-patina.jpg"}],
        "textures": [{"sampler": 0, "source": 0}],
        "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071}],
        "bufferViews": [], "accessors": [],
    }

    def store(data, kind, width, component_type, *, normalized=False, bounds=False):
        offset = len(binary)
        encoded = bytes(data)
        binary.extend(encoded)
        binary.extend(b"\0" * (-len(binary) % 4))
        view = len(doc["bufferViews"])
        doc["bufferViews"].append({"buffer": 0, "byteOffset": offset, "byteLength": len(encoded)})
        entry = {"bufferView": view, "componentType": component_type, "type": kind, "count": len(data) // width}
        if normalized:
            entry["normalized"] = True
        if bounds:
            entry["min"] = [min(data[a::width]) for a in range(width)]
            entry["max"] = [max(data[a::width]) for a in range(width)]
        doc["accessors"].append(entry)
        return len(doc["accessors"]) - 1

    for mat, (positions, normals, uvs, indices, _) in sorted(primitives.items()):
        attrs = {
            "POSITION": store(positions, "VEC3", 3, 5126, bounds=True),
            "NORMAL": store(normals, "VEC3", 3, 5126),
            "TEXCOORD_0": store(uvs, "VEC2", 2, 5126),
        }
        doc["meshes"][0]["primitives"].append({
            "attributes": attrs, "indices": store(array("H", indices), "SCALAR", 1, 5123), "material": mat, "mode": 4,
        })
    doc["buffers"] = [{"byteLength": len(binary)}]
    header = json.dumps(doc, separators=(",", ":")).encode("utf-8")
    header += b" " * (-len(header) % 4)
    size = 28 + len(header) + len(binary)
    path.write_bytes(struct.pack("<4sII", b"glTF", 2, size) +
                     struct.pack("<I4s", len(header), b"JSON") + header +
                     struct.pack("<I4s", len(binary), b"BIN\0") + binary)
    return sum(len(item[3]) // 3 for item in primitives.values())


def export():
    DESTINATION.mkdir(parents=True, exist_ok=True)
    controls = [[bpy.data.objects[f"{arm} · {joint}"] for joint in JOINTS] for arm in ARMS]
    angles = []
    for frame in FRAMES:
        SCENE.frame_set(frame)
        angles.append([value for arm in controls for joint in arm
                       for value in sdk_rotation(joint.matrix_basis.to_quaternion())])
    for handle in RIG.objects:
        handle.animation_data_clear()
        handle.rotation_euler = (0, 0, 0)
    ROOT.location = (0, 0, 0)
    bpy.context.view_layer.update()
    pairs = [("body", ROOT)] + [(f"{name}-{asset}", handle) for name, arm in zip(NAMES, controls)
                                for asset, handle in zip(JOINT_ASSETS, arm)]
    for _name, handle in pairs:
        for obj in parts(ROOT, handle):
            simplify(obj)
    bpy.context.view_layer.update()
    totals = {}
    for name, handle in pairs:
        primitives = render_primitives(parts(ROOT, handle), handle.matrix_world.translation)
        totals[name] = write_glb(DESTINATION / (name + ".glb"), primitives)
    arm_data = [{"assets": [f"sentinel-ash/{name}-{asset}" for asset in JOINT_ASSETS],
                 "offsets": [sdk_pos(joint.matrix_world.translation - joint.parent.matrix_world.translation)
                             for joint in arm]} for name, arm in zip(NAMES, controls)]
    (PROJECT / "src/sentinel-motion.json").write_text(json.dumps({
        "body": "sentinel-ash/body", "arms": arm_data, "frames": FRAMES, "rotations": angles,
    }, separators=(",", ":")) + "\n", encoding="utf-8")
    with TemporaryDirectory(prefix="cannonfall-sentinel-") as temporary:
        raw_atlas = Path(temporary) / "patina.png"
        png(raw_atlas, ATLAS_SIDE, ATLAS_SIDE, 2, wear_atlas(ATLAS_SIDE))
        subprocess.run(["python", "-c",
                        "from PIL import Image; import sys; "
                        "Image.open(sys.argv[1]).convert('RGB').save(sys.argv[2], format='JPEG', "
                        "quality=91, subsampling=0, optimize=True)",
                        str(raw_atlas), str(DESTINATION / "foundry-patina.jpg")], check=True)
    png(DESTINATION / "reactor.png", 256, 256, 6, core_rows(256))
    print(f"Sentinel exported {len(totals)} meshes, {sum(totals.values()):,} triangles and {len(FRAMES)} poses.")
    print(totals)


export()
