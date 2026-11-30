"""Import selected Kenney towers and harmonize their palette with Meridian."""
import json
from pathlib import Path
from shutil import copyfile
from struct import pack, unpack_from
import sys


src = Path(sys.argv[1])
out = Path(__file__).resolve().parents[1] / "assets/foundry/third-party/kenney-meridian"
out.mkdir(parents=True, exist_ok=True)
models = src / "Models/GLB format"
for old, new in (("building-m", "relay-annex"), ("building-skyscraper-b", "canal-spire"),
                 ("building-skyscraper-c", "habitat-tower")):
    source = (models / f"{old}.glb").read_bytes()
    length, = unpack_from("<I", source, 12)
    definition = json.loads(source[20:20+length])
    for material in definition["materials"]:
        material["pbrMetallicRoughness"].update(baseColorFactor=[.51, .65, .76, 1], roughnessFactor=.76)
        material["emissiveFactor"] = [.006, .012, .022]
    definition["images"][0]["uri"] = "kenney-meridian-colormap.png"
    metadata = json.dumps(definition, separators=(",", ":")).encode()
    metadata += b" " * (-len(metadata) % 4)
    binary = source[length+20:]
    (out / f"{new}.glb").write_bytes(pack("<4sII", b"glTF", 2, len(metadata) + len(binary) + 20)
                                      + pack("<I4s", len(metadata), b"JSON") + metadata + binary)
copyfile(models / "Textures/colormap.png", out / "kenney-meridian-colormap.png")
copyfile(src / "License.txt", out / "LICENSE.txt")
