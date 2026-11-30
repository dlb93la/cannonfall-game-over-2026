"""Build the canal promenade, footbridges, practical lights and strike debris.

Placement dimensions are in SDK city-local meters. The export mirrors the X axis
once to match Unity Explorer's glTF coordinate conversion.
"""

from importlib import util
from math import atan2, cos, exp, hypot, pi, sin
from pathlib import Path
from random import Random

from PIL import Image, ImageChops, ImageDraw, ImageFilter


spec = util.spec_from_file_location("meridian_mesh", Path(__file__).with_name("build-meridian-transit.py"))
mesh = util.module_from_spec(spec)
spec.loader.exec_module(mesh)

LEFT_BANK, RIGHT_BANK = -8.74, -5.76
CHANNEL = (LEFT_BANK + RIGHT_BANK) / 2
CROSSINGS = ((5.8, 1.24), (13.5, 1.48))
WATER_IMAGE = "colony-streetscape-water.png"
LIGHTS = []
MATERIALS = {
    "water": ((.43, .58, .68), (.006, .016, .025), .17, .37),
    "distant shell": ((.067, .082, .13), (.010, .013, .026), 0, .94),
    "distant trim": ((.085, .093, .143), (.014, .017, .032), 0, .94),
    "basalt": ((.050, .075, .11), (.009, .013, .019), .10, .92),
    "masonry": ((.215, .27, .31), (.023, .032, .041), .18, .76),
    "raised": ((.120, .17, .19), (.014, .021, .028), .16, .69),
    "seam": ((.054, .083, .105), (.009, .013, .020), .09, .87),
    "frame": ((.088, .129, .166), (.014, .022, .030), .31, .50),
    "trim": ((.41, .48, .51), (.055, .065, .073), .40, .46),
    "copper": ((.44, .250, .111), (.044, .021, .007), .37, .61),
    "canopy": ((.067, .25, .29), (.012, .034, .040), .31, .42),
    "glass": ((.073, .23, .31), (.015, .045, .062), .28, .42),
    "plant": ((.070, .213, .173), (.016, .033, .029), .0, .88),
    "leaf": ((.128, .32, .246), (.026, .064, .038), .0, .78),
    "slag": ((.076, .061, .066), (.018, .011, .013), .15, .81),
    "ember": ((.51, .19, .067), (.65, .21, .056), .18, .62),
    "cyan": ((.18, .66, .84), (.20, .62, .88), .06, .50),
    "amber": ((.89, .55, .248), (.74, .43, .16), .05, .50),
}
SURFACES = {
    name: {
        "name": "Meridian promenade " + name,
        "doubleSided": name in {"leaf", "plant"},
        "pbrMetallicRoughness": {
            "baseColorFactor": [*base, 1], "metallicFactor": metalness, "roughnessFactor": roughness,
        },
        "emissiveFactor": emission,
    }
    for name, (base, emission, metalness, roughness) in MATERIALS.items()
}


def block(material, x, y, z, w, h, d):
    mesh.box(material, x, y, z, w, h, d)


def raised(material, x, y, z, w, h, d, cut=.055):
    mesh.hull(material, mesh.dock_outline(x, z, w, d, min(cut, w * .25, d * .25)), y, y + h, .95)


def beam(material, start, end, width, depth=None, sides=4):
    mesh.prism(material, start, end, width / 2, (width if depth is None else depth) / 2, sides=sides)


def quad(material, a, b, c, d):
    mesh.face(material, a, b, c, d)


def lamp(tone, x, y, z, w, h, d):
    LIGHTS.append((tone, x, y, z, w, h, d))


def water_texture():
    rng = Random(516)
    size = 512
    image = Image.new("RGB", (size, size), (12, 25, 40))
    draw = ImageDraw.Draw(image)
    # Soft current bands are wrapped in both directions for seamless tiling.
    for _ in range(420):
        x, y = rng.randrange(size), rng.randrange(size)
        width = rng.randint(19, 179)
        vy = rng.randint(1, 4)
        tint = rng.uniform(.0, 1)
        color = tuple(round(lo + (hi - lo) * tint) for lo, hi in ((18, 96), (37, 133), (51, 160)))
        points = (x, y, x + width * .23, y + vy, x + width * .66, y + vy * 2, x + width, y + vy)
        thickness = rng.choice((1, 1, 2))
        for xx in (-size, 0, size):
            for yy in (-size, 0, size):
                shifted = [coordinate + (xx if i % 2 == 0 else yy) for i, coordinate in enumerate(points)]
                draw.line(shifted, color, thickness)
    image = image.filter(ImageFilter.GaussianBlur(.84))
    glints = Image.new("RGB", image.size)
    streaks = ImageDraw.Draw(glints)
    for x, y, hue in ((74, 174, (25, 83, 115)), (435, 288, (126, 79, 30)), (156, 394, (24, 81, 128))):
        for line in range(26):
            xp = x + rng.randint(-47, 47)
            yp = y + line * 4
            fade = sin(line / 26 * pi) ** 2 * rng.uniform(.4, .86)
            color = tuple(round(channel * fade) for channel in hue)
            length = rng.randint(15, 51)
            streaks.line((xp, yp, xp + length, yp + rng.randint(-1, 1)), color, rng.choice((2, 3)))
    image = ImageChops.screen(image, glints.filter(ImageFilter.GaussianBlur(2.2)))
    image.save(mesh.ROOT / WATER_IMAGE, optimize=True)


def canal():
    quad("water", (LEFT_BANK, .097, -19.75), (LEFT_BANK, .097, 19.5),
         (RIGHT_BANK, .097, 19.5), (RIGHT_BANK, .097, -19.75))

    for side, x in ((-1, LEFT_BANK), (1, RIGHT_BANK)):
        for start, end in ((-19.7, -7.1), (-2.7, 4.85), (6.75, 12.4), (14.6, 19.5)):
            block("basalt", x, .088, (start + end) / 2, .18, .16, end - start)
            block("masonry", x + .018 * side, .171, (start + end) / 2, .23, .068, end - start)
            for offset in (-.11, .11):
                block("seam", x + offset, .200, (start + end) / 2, .014, .025, end - start)
            for i in range(int((end - start) / .75)):
                z = start + i * .75 + .38
                quad("seam", (x - .105, .213, z - .01), (x - .105, .213, z + .01),
                     (x + .105, .213, z + .01), (x + .105, .213, z - .01))
                if i % 4 == 1:
                    block("frame", x + side * .058, .166, z, .16, .08, .39)
                    lamp("cyan", x + side * .033, .177, z, .035, .029, .29)

        # Low promenade apron and service grills. The long run beside Canal 07 stays open.
        walk = x + side * .35
        for start, end in ((-16.8, -6.25), (-2.7, 4.75), (7.2, 11.3), (15.0, 17.6)):
            block("raised", walk, .120, (start + end) / 2, .47, .09, end - start)
            for i in range(int((end - start) / .56)):
                z = start + i * .56 + .22
                quad("seam", (walk - .213, .171, z - .007), (walk - .213, .171, z + .007),
                     (walk + .213, .171, z + .007), (walk + .213, .171, z - .007))
                if i % 9 == 2:
                    block("frame", walk + side * .068, .171, z, .21, .007, .31)
                    for tick in range(6):
                        zz = z + .043 * (tick - 2.5)
                        xx = walk + side * .068
                        quad("trim", (xx - .086, .179, zz - .006), (xx - .086, .179, zz + .006),
                             (xx + .086, .179, zz + .006), (xx + .086, .179, zz - .006))

    # Fender rollers and mooring rings are small enough to read as dock hardware.
    for z in (-5.8, -3.12):
        x = LEFT_BANK - .075
        raised("frame", x, .117, z, .19, .066, .26)
        beam("copper", (x, .181, z), (x, .348, z), .092, sides=8)
        beam("trim", (x, .315, z - .078), (x, .315, z + .078), .037, sides=6)
        block("basalt", LEFT_BANK + .047, .124, z, .085, .13, .31)


def bridge(z, depth, high):
    west, east = LEFT_BANK - .62, RIGHT_BANK + .62
    width = east - west
    points = [west + i * width / 8 for i in range(9)]

    def deck(x):
        t = (x - west) / width
        return .205 + high * sin(t * pi)

    for side in (-1, 1):
        edge = z + side * depth / 2
        near = edge - side * .12
        for a, b in zip(points, points[1:]):
            cap = ((a, deck(a), near), (b, deck(b), near), (b, deck(b), edge), (a, deck(a), edge))
            quad("masonry", *(cap if side < 0 else cap[::-1]))
            beam("frame", (a, deck(a) - .13, edge), (b, deck(b) - .13, edge), .12, .19)
            beam("trim", (a, deck(a) + .74, edge), (b, deck(b) + .74, edge), .041, .053)
            beam("copper", (a, deck(a) + .36, edge), (b, deck(b) + .36, edge), .022, .027)
        for i, x in enumerate(points):
            h = deck(x)
            raised("frame", x, h - .02, edge, .135, .094, .139, .024)
            beam("trim", (x, h + .03, edge), (x, h + .736, edge), .065, .042)
            if i % 2 == 0:
                block("frame", x, h + .684, edge, .084, .117, .087)
                lamp("amber", x, h + .696, edge - side * .047, .053, .059, .019)
    for a, b in zip(points, points[1:]):
        left, right = z - depth / 2 + .12, z + depth / 2 - .12
        quad("raised", (a, deck(a) + .004, right), (b, deck(b) + .004, right),
             (b, deck(b) + .004, left), (a, deck(a) + .004, left))
        pivot = (a + b) / 2
        block("seam", pivot, deck(pivot) + .014, z, .014, .012, depth - .27)
    # Trusses sit against the banks. The clear channel still fits the moving ferry.
    for side in (-1, 1):
        for x, distance in ((west, 1), (east, -1)):
            edge = z + side * depth / 2
            beam("basalt", (x + .34 * distance, .09, edge),
                 (x + .96 * distance, deck(x + .96 * distance) - .115, edge), .086, .075)
            beam("copper", (x + .24 * distance, .10, edge),
                 (x + .75 * distance, deck(x + .75 * distance) - .106, edge), .035, .032)
    for x in (west + .46, east - .46):
        raised("basalt", x, .06, z, .24, .15, depth - .05)


def planter(x, z, long, seed):
    rng = Random(seed)
    depth = .55
    raised("frame", x, .12, z, .63, .34, long, .11)
    raised("trim", x, .427, z, .657, .062, long + .021, .105)
    raised("basalt", x, .478, z, .56, .028, long - .095, .082)
    for i in range(max(3, int(long / .22))):
        dz = z + (-.43 + .86 * (i + .5) / max(3, int(long / .22))) * long
        top = .58 + rng.uniform(.12, .43)
        tilt = rng.uniform(-.09, .09)
        shade = "leaf" if i % 3 == 1 else "plant"
        # A handful of bent blades silhouette against the pavement in the canal shots.
        for angle in (0, 1.03, 2.09):
            dx, dz2 = .12 * cos(angle), .12 * sin(angle)
            quad(shade, (x - dx, .51, dz - dz2), (x - dx * .55 + tilt, top - .045, dz - dz2 * .45),
                 (x + dx * .36 + tilt, top, dz + dz2 * .35), (x + dx, .51, dz + dz2))


def bench(x, z):
    for zz in (z - .51, z + .51):
        raised("frame", x, .12, zz, .30, .055, .17, .033)
        beam("frame", (x + .072, .17, zz), (x - .04, .48, zz), .064, sides=6)
        beam("trim", (x + .095, .17, zz), (x + .149, .74, zz), .055, sides=6)
        beam("trim", (x - .19, .58, zz), (x + .166, .62, zz), .042, sides=6)
    for i in range(4):
        block("copper", x + .104 * (i - 1.5), .482, z, .085, .043, 1.24)
    for i in range(3):
        block("copper", x + .133 + .020 * i, .595 + .072 * i, z, .039, .056, 1.24)


def kiosk(x, z):
    raised("basalt", x, .114, z, .44, .066, .48)
    beam("frame", (x, .14, z), (x + .02, .98, z), .116, .095, sides=6)
    raised("trim", x, .77, z, .24, .54, .361)
    block("frame", x + .125, 1.063, z, .033, .306, .307)
    block("glass", x + .145, 1.068, z, .012, .246, .257)
    lamp("cyan", x + .153, 1.145, z + .015, .018, .021, .184)
    for i in range(3):
        lamp("cyan", x + .153, 1.095 - i * .037, z + .028 * i, .016, .012, .136 - i * .024)
    lamp("amber", x + .143, .865, z + .100, .019, .022, .029)


def promenade():
    canal()
    for (z, depth), arch in zip(CROSSINGS, (.24, .37)):
        bridge(z, depth, arch)
    # Keep the direct Canal 07 shot free of posts and other head-height props.
    for i, (x, z, long) in enumerate(((-10.15, -6.72, 1.10), (-10.1, -1.20, .84), (-4.85, -4.25, 1.45),
                                       (-4.89, 1.2, 1.38), (-9.72, 7.65, 1.15), (-4.83, 8.55, .94))):
        planter(x, z, long, 208 + i * 4)
    for x, z in ((-9.6, -6.55), (-4.57, -1.55), (-9.48, 9.54)):
        bench(x, z)
    for x, z in ((-4.67, -2.78), (-9.57, 6.75)):
        kiosk(x, z)

    for x, z in ((-9.33, -7.4), (-9.42, -1.65), (-4.67, -6.46), (-4.71, 2.53), (-9.29, 6.88), (-4.67, 11.55)):
        raised("frame", x, .13, z, .145, .061, .142, .022)
        beam("frame", (x, .18, z), (x, .65, z), .091, sides=8)
        beam("copper", (x, .48, z), (x, .55, z), .103, sides=8)
        beam("trim", (x, .643, z), (x, .674, z), .106, sides=8)
        lamp("amber", x, .631, z, .080, .023, .093)


def outskirts():
    # Low, irregular silhouettes sit behind the fog and below the navigation horizon.
    rng = Random(914)
    for axis in (0, 1):
        for side in (-1, 1):
            for index in range(13):
                across = -20.2 + index * 3.35 + rng.uniform(-.32, .32)
                edge = side * rng.uniform(21.85, 22.60)
                if axis == 0 and side == -1 and -9.3 < across < -5.0:
                    continue
                x, z = (across, edge) if axis == 0 else (edge, across)
                height = rng.uniform(.84, 3.5)
                width, depth = (rng.uniform(.85, 2.7), .73) if axis == 0 else (.73, rng.uniform(.85, 2.7))
                block("distant shell", x, height / 2 - .12, z, width, height, depth)
                if index % 3 != 1:
                    block("distant trim", x, height + .09, z, width * .68, .44, depth * .75)
                if index % 4 == 2:
                    block("distant shell", x + .15, height + .47, z, .05, .49, .063)
    write("-outskirts")


def damage():
    rng = Random(82)
    for x, z in ((-9.12, -6.0), (-5.35, -3.12), (-4.9, 1.8), (-8.74, 3.25), (3.25, -6.7), (6.4, 2.5)):
        for i in range(9):
            dx = rng.uniform(-.60, .60)
            dz = rng.uniform(-.72, .72)
            radius = rng.uniform(.07, .25)
            dy = rng.uniform(.09, .31)
            outline = mesh.dock_outline(x + dx, z + dz, radius * 1.63, radius * 1.38, radius * .25)
            mesh.hull(("masonry", "frame", "basalt")[i % 3], outline, .075, dy, rng.uniform(.56, .95))
        for i in range(3):
            start = (x + rng.uniform(-.28, .28), rng.uniform(.20, .34), z + rng.uniform(-.45, .44))
            end = (start[0] + rng.uniform(-.52, .52), .10, start[2] + rng.uniform(-.67, .67))
            beam("trim" if i == 1 else "copper", start, end, .041, .078)


def impact_textures():
    edge = Image.new("RGBA", (512, 512))
    ground = Image.new("RGBA", edge.size)
    streaks, burn = [], []
    for y in range(512):
        for x in range(512):
            xx, yy = (x - 255.5) / 255.5, (y - 255.5) / 255.5
            angle, radius = atan2(yy, xx), hypot(xx, yy)
            irregularity = sin(angle * 31 + sin(angle * 11)) * .007 + sin(angle * 13) * .008
            leading = exp(-((radius - .88 - irregularity) / .022) ** 2)
            dust = exp(-((radius - .835 - irregularity * 1.4) / .058) ** 2)
            strength = .76 + .14 * sin(angle * 17) + .10 * cos(angle * 53)
            alpha = round(min(1, (.89 * leading + .32 * dust) * strength) * 255)
            streaks.append((252, 229 - round(44 * dust), 187 - round(66 * dust), alpha))

            uneven = .73 + .069 * sin(7 * angle) + .042 * sin(17 * angle + .2) + .026 * sin(31 * angle)
            falloff = max(0, min(1, (uneven + .15 - radius) / .22))
            char = max(0, min(1, (uneven - radius) / .30))
            veins = exp(-abs(sin(angle * 12 + radius * 13 + sin(yy * 22) * .31)) * 16)
            veins *= (.22 + .78 * sin(radius * 16 + angle * 3) ** 2) * char
            patches = (.53 + .18 * cos(xx * 35 + yy * 21) + .16 * sin(xx * 58 - yy * 46))
            flare = max(0, (patches - .57) * 1.5 * (1 - radius)) * char
            heat = min(1, flare + .57 * veins)
            burn.append((round(25 + 221 * heat), round(19 + 82 * heat), round(27 + 11 * heat),
                         round(falloff * (199 + 42 * char))))
    edge.putdata(streaks)
    ground.putdata(burn)
    edge.save(mesh.ROOT / "colony-streetscape-shock.png", optimize=True)
    ground.save(mesh.ROOT / "colony-streetscape-burn.png", optimize=True)


def ruptured_plaza():
    rng = Random(302)
    # Keep the fault line between the taxi lane and the west canal.
    for side in range(24):
        angle = side * 2 * pi / 24 + rng.uniform(-.05, .05)
        r = rng.uniform(2.33, 4.42)
        x, z = cos(angle) * r, sin(angle) * r
        for run in range(3):
            x1 = x + cos(angle) * run * .23 + rng.uniform(-.24, .24)
            z1 = z + sin(angle) * run * .26 + rng.uniform(-.22, .22)
            width, depth = rng.uniform(.22,.66), rng.uniform(.21,.57)
            rise = rng.uniform(.06, .26)
            outline = mesh.dock_outline(x1, z1, width, depth, min(width, depth) * .24)
            mesh.hull("slag" if run else "basalt", outline, .035, .045 + rise, rng.uniform(.52,.87))
            if side % 3 == 0 and run != 2:
                beam("frame", (x1 - width*.23, .073, z1 - depth*.28),
                     (x1 + width*.39, .056 + rise*.90, z1 + depth*.52), .022, sides=4)
            if run == 0 and side % 2:
                block("ember", x1, .059, z1, width * .77, .017, depth * .69)
    write("-rupture")


def impact_assets():
    impact_textures()
    ruptured_plaza()
    # These pivot at street level, so the runtime can tip them into the curb on contact.
    raised("basalt", 0, 0, 0, .31, .13, .34)
    beam("frame", (0, .13, 0), (0, 1.44, 0), .095, sides=8)
    for y in (.17, .34, 1.23):
        beam("trim", (0, y, 0), (0, y + .06, 0), .116, sides=8)
    raised("frame", .03, 1.15, .012, .23, .40, .17)
    block("trim", .03, 1.36, -.08, .18, .33, .042)
    for y in (1.27, 1.38, 1.49):
        beam("glass", (.03, y, -.11), (.03, y, -.151), .088, sides=8)
        block("frame", .03, y + .046, -.141, .126, .026, .12)
    write("-signal")

    for i in range(3):
        rng = Random(188 + 23 * i)
        outline = [(x + rng.uniform(-.08,.08), z + rng.uniform(-.07,.07)) for x,z in
                   ((-.58,-.4),(-.13,-.53),(.49,-.31),(.52,.06),(.22,.47),(-.39,.36))]
        if i == 0:
            mesh.hull("masonry", outline, -.16,.02,.86)
            mesh.hull("basalt", outline, .01,.10,.92)
            quad("trim",(-.35,.106,-.29),(.35,.106,-.20),(.36,.106,-.14),(-.34,.106,-.23))
            for x in (-.36,.22):
                beam("frame",(x,-.065,-.19),(x+.061,-.135,.52),.051,sides=6)
        elif i == 1:
            mesh.hull("frame", outline, -.059,.072,.90)
            for a, b in zip(outline,outline[1:]+outline[:1]):
                beam("trim",(a[0],.081,a[1]),(b[0],.081,b[1]),.072,sides=6)
            for x in (-.23,0,.23):
                beam("copper",(x,.069,-.30),(x+.046,.084,.29),.045,sides=4)
        else:
            mesh.hull("canopy", outline, -.045,.08,.82)
            mesh.hull("glass", [(-.24,-.05),(.31,-.19),(.18,.34),(-.10,.32)], .078,.108,.76)
            beam("trim",(-.39,.096,.19),(.31,.112,-.27),.042,sides=6)
            beam("trim",(.21,.08,.34),(.52,.125,-.04),.040,sides=6)
        write(f"-fragment-{i+1}")


def mirror_x(vector):
    return (-vector[0], vector[1], vector[2])


def water_uv(position, _normal):
    x, _, z = position
    return ((x + RIGHT_BANK) / (RIGHT_BANK - LEFT_BANK), (z + 19.75) / 13.1)


def write(name, water=False):
    for verts in mesh.MESH.values():
        for i in range(0, len(verts), 3):
            verts[i:i+3] = [(mirror_x(position), mirror_x(normal))
                             for position, normal in (verts[i], verts[i+2], verts[i+1])]
    mesh.write("colony-streetscape" + name, materials=SURFACES,
               surface_texture=(WATER_IMAGE, {"water"}, water_uv) if water else None)


if __name__ == "__main__":
    water_texture()
    promenade()
    write("", water=True)
    for light in LIGHTS:
        block(*light)
    write("-lights")
    damage()
    write("-damage")
    impact_assets()
    outskirts()

