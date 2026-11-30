"""Build the low-poly Canal 07 ferry and three municipal road vehicles."""

from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path

SPEC = spec_from_file_location("transit", Path(__file__).with_name("build-meridian-transit.py"))
transit = module_from_spec(SPEC)
SPEC.loader.exec_module(transit)

box, face, hull, prism = transit.box, transit.face, transit.hull, transit.prism
write, outline = transit.write, transit.dock_outline

transit.PALETTE.update({
    "pearl": ((.67, .66, .53), (.066, .065, .058)),
    "ceramic": ((.25, .32, .35), (.03, .05, .06)),
    "navy": ((.041, .088, .133), (.008, .028, .074)),
    "blue_glass": ((.052, .23, .31), (.046, .12, .17)),
    "warm_glass": ((.18, .171, .118), (.104, .073, .029)),
    "salvage": ((.50, .182, .067), (.094, .044, .019)),
    "seafoam": ((.13, .36, .36), (.028, .074, .069)),
    "red": ((.84, .074, .033), (.97, .068, .018)),
    "yellow_lamp": ((.94, .42, .083), (.61, .22, .051)),
})


def ring_link(a, b, material):
    for index, corner in enumerate(a):
        following = (index + 1) % len(a)
        face(material, corner, b[index], b[following], a[following])


def section(z, width, bottom, edge, crown):
    return [
        (-width * .51, bottom, z), (-width * .92, bottom * .68 + edge * .32, z),
        (-width, edge, z), (-width * .79, crown, z), (width * .79, crown, z),
        (width, edge, z), (width * .92, bottom * .68 + edge * .32, z),
        (width * .51, bottom, z),
    ]


def sculpt_shell(stations, materials):
    rings = [section(*station) for station in stations]
    face(materials[0], *rings[0])
    face(materials[-1], *reversed(rings[-1]))
    for index, (a, b) in enumerate(zip(rings, rings[1:])):
        ring_link(a, b, materials[min(index, len(materials) - 1)])


def rounded_cabin(levels, frames):
    def ring(y, points):
        return [(x, y, z) for x, z in points]

    rings = [ring(y, points) for y, points in levels]
    for (low, high), frame in zip(zip(rings, rings[1:]), frames):
        ring_link(low, high, frame)
    face(frames[-1], *rings[-1])
    return rings


def trimmed_window(outer, glaze, pillar=.09):
    # A narrower inset catches the faceted edge highlights on the inside of the frame.
    center = tuple(sum(point[axis] for point in outer) / len(outer) for axis in range(3))
    inner = [tuple(value + (mid - value) * pillar for mid, value in zip(center, p)) for p in outer]
    face(glaze, *inner)
    for i, a in enumerate(outer):
        j = (i + 1) % len(outer)
        face("trim", a, outer[j], inner[j], inner[i])


def rail(points, height, color="trim"):
    for a, b in zip(points, points[1:]):
        prism(color, a, b, .017, .017, sides=6)
    for x, y, z in points:
        prism("steel", (x, y - height, z), (x, y, z), .0135, .012, sides=5)


def write_vehicle(stem):
    powered = {"light_ivory", "light_cyan", "light_warm", "yellow_lamp", "red"}
    lights = {name: transit.MESH.pop(name) for name in tuple(transit.MESH) if name in powered}
    write(stem)
    transit.MESH.update(lights)
    write(stem + "-lights")


def ferry():
    stations = [
        (-2.02, .52, -.105, .215, .29), (-1.72, .70, -.25, .245, .31),
        (-.85, .77, -.27, .26, .33), (.79, .79, -.26, .26, .33),
        (1.45, .60, -.185, .26, .37), (1.88, .30, -.095, .304, .408),
        (2.12, .068, .115, .346, .41),
    ]
    sculpt_shell(stations, ("navy", "navy", "navy", "navy", "seafoam", "navy"))
    med = [(z, x * 1.005, y) for z, x, _, y, _ in stations]
    for side in (-1, 1):
        for (z, x, y), (nz, nx, ny) in zip(med, med[1:]):
            face("pearl", (side*x, y-.020, z), (side*nx, ny-.020, nz),
                 (side*nx, ny+.039, nz), (side*x, y+.039, z))
            face("salvage", (side*x, y-.059, z), (side*nx, ny-.059, nz),
                 (side*nx, ny-.034, nz), (side*x, y-.034, z))
        for z in (-1.41, -.84, .80, 1.13):
            box("rubber", side * (.72 if z < 0 else .676), .212, z, .098, .108, .18)
        box("dark", side*.61, .365, -.25, .18, .09, .74)
        box("ivory", side*.664, .373, -.25, .083, .027, .72)
        box("yellow_lamp", side*.728, .392, -.64, .031, .038, .08)
        box("yellow_lamp", side*.728, .392, .135, .031, .038, .08)
        rail([(side*.57, .525, -1.90), (side*.66, .525, -1.53), (side*.70, .525, -1.13),
              (side*.70, .525, -.78)], .147)
        rail([(side*.71, .55, .44), (side*.674, .59, .97), (side*.56, .62, 1.43),
              (side*.33, .625, 1.79), (side*.16, .600, 2.01)], .193)
        box("dark", side*.436, .067, -2.015, .36, .22, .21)
        prism("steel", (side*.424, .069, -2.034), (side*.42, .069, -2.135), .125, .093, sides=8)
        prism("light_cyan", (side*.42, .068, -2.13), (side*.42, .068, -2.141), .042, .039, sides=8)
        box("red", side*.55, .23, -1.97, .109, .044, .033)
        # Highlight the swim platform and twin railings in the canal's stern-on view.
        prism("trim", (side*.15, .23, -2.01), (side*.31, .27, -2.09), .017, .016, 4)
        box("seafoam", side*.43, .348, -1.93, .12, .052, .20)
        prism("salvage", (side*.54, .32, -1.98), (side*.52, .46, -1.93), .042, .041, 6)
    rail([(-.57, .525, -1.90), (-.36, .525, -1.99), (.0, .535, -2.015),
          (.36, .525, -1.99), (.57, .525, -1.90)], .145)

    hull("ceramic", outline(0, -2.02, .63, .23, .05), .236, .299, .83)
    for x in (-.11, 0, .11):
        box("dark", x, .302, -2.02, .029, .013, .15)

    # The clear deck and raised cabin read as a passenger ferry at the station.
    hull("ceramic", outline(0, -.24, 1.29, 2.77, .21), .321, .385, .994)
    hull("seafoam", outline(0, -.34, 1.05, 2.19, .185), .382, .551, .976)
    cabin = [
        (.54, outline(0, -.31, 1.065, 2.11, .19)),
        (.98, outline(0, -.365, .914, 1.87, .17)),
        (1.047, outline(0, -.39, .942, 1.854, .15)),
        (1.114, outline(0, -.45, .815, 1.59, .15)),
    ]
    rings = rounded_cabin(cabin, ("navy", "pearl", "ceramic"))
    for idx in (0, 1, 2, 3, 4, 5, 6, 7):
        j = (idx + 1) % 8
        a, b = rings[0][idx], rings[0][j]
        c, d = rings[1][j], rings[1][idx]
        length = ((b[0] - a[0]) ** 2 + (b[2] - a[2]) ** 2) ** .5
        panes = max(1, round(length / .38))
        def point_along(p, q, t):
            return tuple(m + (n - m) * t for m, n in zip(p, q))
        center = ((a[0]+b[0])*.5, (a[2]+b[2])*.5 + .32)
        def on_glass(p, q, t):
            x, y, z = point_along(p, q, t)
            return x+center[0]*.026, y, z+center[1]*.024
        for i in range(panes):
            u, v = (i+.055)/panes, (i+.945)/panes
            outer = [on_glass(a, b, u), on_glass(a, b, v), on_glass(d, c, v), on_glass(d, c, u)]
            trimmed_window(outer, "warm_glass" if idx in (2, 6) and i in (0, 2) else "blue_glass")
            A, B, C, D = outer
            face("glass", point_along(A, D, .15), point_along(B, C, .15),
                 point_along(B, C, .22), point_along(A, D, .22))

    # Mechanical seating, roof beacon, antenna, lamp housings and bow livery.
    for side in (-1, 1):
        box("seafoam", side*.26, 1.13, -.58, .13, .054, .66)
        for z in (-.86, -.76, -.66, -.56, -.46, -.36):
            box("navy", side*.26, 1.16, z, .111, .014, .024)
        prism("trim", (side*.215, .45, 1.12), (side*.084, .45, 1.76), .012, .013, sides=6)
        box("light_ivory", side*.146, .444, 1.89, .12, .042, .081)
    box("dark", 0, 1.137, -.04, .225, .065, .20)
    box("light_cyan", 0, 1.19, -.041, .193, .031, .065)
    prism("steel", (0, 1.135, -.88), (.044, 1.344, -.93), .011, .012, sides=6)
    box("yellow_lamp", .044, 1.342, -.93, .038, .028, .035)
    write_vehicle("colony-cinematic-ferry")


def road_vehicle(name, color, half_length, width, cabin_height, cargo=False):
    # Forward is -Z to match the arena's existing traffic heading.
    base = width / 2
    stations = [
        (-half_length, base*.73, .21, .355, .43),
        (-half_length+.18, base*.98, .16, .402, .51),
        (-half_length+.55, base, .137, .43, .555),
        (half_length-.27, base*.98, .145, .428, .504 if not cargo else .57),
        (half_length, base*.85, .19, .411, .462 if not cargo else .53),
    ]
    sculpt_shell(stations, ("navy", color, color, "navy"))
    size = half_length * 2
    cabin_center = size*(.083 if cargo else -.049)
    cabin_depth = size * (.69 if cargo else .59)
    cabin_w = width * .83
    shell = [
        (.468 if not cargo else .53, outline(0, cabin_center, cabin_w, cabin_depth, .137)),
        (cabin_height-.081, outline(0, cabin_center+.092, cabin_w*.88, cabin_depth*(.92 if cargo else .74), .14)),
        (cabin_height, outline(0, cabin_center+.101, cabin_w*.87, cabin_depth*(.90 if cargo else .72), .16)),
    ]
    rings = rounded_cabin(shell, ("blue_glass", color))
    for i, a in enumerate(rings[0]):
        j = (i+1)%8
        b, c, d = rings[0][j], rings[1][j], rings[1][i]
        midpoint = ((a[0]+b[0])*.5, (a[2]+b[2])*.5 - cabin_center)
        shifted = [(x+midpoint[0]*.046, y, z+midpoint[1]*.035) for x, y, z in [a,b,c,d]]
        trimmed_window(shifted, "glass" if i == 4 else "navy", .14)

    dark_radius = width*.203
    for side in (-1, 1):
        for z in (-half_length+.40, half_length-.35):
            prism("rubber", (side*(base-.052), dark_radius, z), (side*(base+.012), dark_radius, z),
                  dark_radius*.94, dark_radius, sides=14)
            prism("trim", (side*(base+.013), dark_radius, z), (side*(base+.036), dark_radius, z),
                  dark_radius*.61, dark_radius*.61, sides=10)
            prism("navy", (side*(base+.037), dark_radius, z), (side*(base+.044), dark_radius, z),
                  dark_radius*.335, dark_radius*.335, sides=8)
        box("pearl", side*(base-.007), .416, 0, .018, .054, size*.62)
        box("navy", side*(base+.012), .393, .085, .024, .024, .134)
        box("light_ivory", side*(base*.64), .379, -half_length-.005, width*.196, .051, .032)
        box("yellow_lamp", side*(base*.815), .354, -half_length+.055, .031, .034, .13)
        box("red", side*(base*.70), .359, half_length+.012, width*.17, .052, .028)
        prism("dark", (side*(base*.862), .52, -half_length+.47),
              (side*(base+.095), .523, -half_length+.41), .029,.025,sides=6)
    box("dark", 0, .245, -half_length-.007, width*.57, .085, .056)
    for x in (-.23, -.15, -.075, 0, .075, .15, .23):
        box("ceramic", x*width, .243, -half_length-.038, .025, .056, .012)
    if cargo:
        box("navy", 0, cabin_height+.018, cabin_center+.29, width*.71, .053, size*.28)
        for side in (-1, 1):
            box("trim", side*(base*.63), cabin_height+.07, cabin_center+.29, .038, .048, size*.29)
            box("yellow_lamp", side*(base*.46), cabin_height+.056, cabin_center+.01, .106, .024, .056)
        for index in range(5):
            box("ceramic", 0, cabin_height+.051, cabin_center+index*.125, width*.62, .021, .043)
    elif name == "taxi":
        hull("dark", outline(0, cabin_center, width*.53, .22, .054), cabin_height, cabin_height+.101, .89)
        box("light_cyan", 0, cabin_height+.064, cabin_center-.107, width*.38, .035, .037)
        box("light_cyan", 0, cabin_height+.064, cabin_center+.107, width*.38, .035, .037)
    else:
        box("glass", 0, cabin_height+.003, cabin_center+.15, width*.62, .007, cabin_depth*.40)
    write_vehicle(f"colony-cinematic-{name}")


if __name__ == "__main__":
    ferry()
    road_vehicle("taxi", "seafoam", 1.17, 1.02, .78)
    road_vehicle("patrol", "pearl", 1.26, 1.10, .81)
    road_vehicle("cargo", "salvage", 1.46, 1.18, 1.045, cargo=True)

