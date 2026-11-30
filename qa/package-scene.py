from hashlib import sha256
import json
from pathlib import Path, PurePosixPath
from urllib.request import Request, urlopen
from zipfile import ZIP_DEFLATED, ZipFile


root = Path(__file__).resolve().parents[1]
scene = json.loads((root / "scene.json").read_text(encoding="utf-8"))
request = Request(
    "http://127.0.0.1:8057/content/entities/active",
    json.dumps({"pointers": [scene["scene"]["base"]]}).encode("utf-8"),
    {"Content-Type": "application/json"},
)
with urlopen(request, timeout=10) as response:
    active, = json.load(response)
paths = sorted(entry["file"] for entry in active["content"])
required = {
    "scene.json", "main.crdt", scene["main"], scene["display"]["navmapThumbnail"],
    "assets/foundry/cannonfall-wordmark.png",
}
if not required.issubset(paths) or len(paths) != len(set(paths)):
    raise ValueError("Preview returned an incomplete or duplicate scene manifest")
for name in paths:
    path = PurePosixPath(name)
    if path.is_absolute() or ".." in path.parts or name not in required and not name.startswith("assets/"):
        raise ValueError(f"Unexpected deployment file {name!r}")

# The Windows preview lowercases some paths. Keep the disk spelling used by deploy.
paths = sorted((root / name).resolve(strict=True).relative_to(root).as_posix() for name in paths)
if len(paths) != len(set(paths)):
    raise ValueError("Canonical scene paths contain duplicates")

bundle = (root / scene["main"]).read_bytes()
if b"sourceMappingURL=data:" in bundle or b"OrbitalAuditNative" in bundle:
    raise ValueError("Run npm run build -- --production before packaging")

release = root / "release"
release.mkdir(exist_ok=True)
archive_path = release / "cannonfall-scene.zip"
draft = archive_path.with_suffix(".tmp")
with ZipFile(draft, "w", ZIP_DEFLATED, compresslevel=7) as archive:
    for name in paths:
        archive.writestr(name, (root / name).read_bytes())
with ZipFile(draft) as archive:
    if archive.testzip() or archive.namelist() != paths or archive.read(scene["main"]) != bundle:
        raise ValueError("The scene archive failed verification")
draft.replace(archive_path)
(release / "scene-manifest.txt").write_text("\n".join(paths) + "\n", encoding="utf-8")

kit_path = release / "cannonfall-itch-kit.zip"
previous_kit = kit_path if kit_path.exists() else release / "orbital-foundry-itch-kit.zip"
kit_files = {
    "cannonfall-cover.png": root / "docs" / "images" / "cannonfall-promo.png",
    "itch-page.md": root / "ITCH.md",
    "asset-credits.md": root / "CREDITS.md",
    "audio-credits.md": root / "AUDIO.md",
}
for capture in (
    "17-meridian-canal.webp", "18-boarding-breach.webp",
    "19-orbital-strike.webp", "20-meridian-relief.webp",
):
    source = root / "docs" / "images" / capture
    if source.is_file():
        kit_files[capture] = source

draft = kit_path.with_suffix(".tmp")
with ZipFile(draft, "w", ZIP_DEFLATED, compresslevel=7) as current:
    for name, source in kit_files.items():
        current.writestr(name, source.read_bytes())
    if previous_kit.exists():
        with ZipFile(previous_kit) as previous:
            for name in previous.namelist():
                if (name not in kit_files and PurePosixPath(name).suffix.lower() in {".jpg", ".webp"}
                        and "/" not in name):
                    current.writestr(name, previous.read(name))
with ZipFile(draft) as archive:
    if archive.testzip() or not kit_files.keys() <= set(archive.namelist()):
        raise ValueError("The itch.io archive failed verification")
draft.replace(kit_path)

archives = [path for path in (archive_path, kit_path) if path.is_file()]
(release / "SHA256SUMS.txt").write_text(
    "".join(f"{sha256(path.read_bytes()).hexdigest()}  {path.name}\n" for path in archives), encoding="ascii"
)
print(f"Packaged {len(paths)} scene files, {len(bundle):,} bundle bytes, {archive_path.stat().st_size:,} ZIP bytes")
