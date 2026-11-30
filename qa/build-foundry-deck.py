"""Build the cannon deck and pressure bulkhead without gameplay colliders."""
from importlib import import_module

mesh = import_module("build-meridian-transit")
box, prism, write = mesh.box, mesh.prism, mesh.write
mesh.PALETTE.update({
    "optics_rim": ((.095, .37, .51), (.054, .25, .34)),
    "safety": ((.75, .32, .068), (.19, .075, .014)),
})


def aft_bulkhead():
    box("dark", 0, 16.9, 1.8, 39.4, 13.9, .55)
    for x in (-15.7, -7.85, 0, 7.85, 15.7):
        box("steel", x, 16.2, 2.11, 7.7, 11.8, .29)
        box("dark", x, 16.2, 2.32, 7.23, 11.26, .24)
        for y in (13.25, 17.0, 20.75):
            box("trim", x, y, 2.46, 6.89, .16, .15)
    for side in (-1, 1):
        for offset in (3.92, 11.76, 19.60):
            x = side * offset
            prism("steel", (x, 10.2, 2.57), (x, 22.9, 2.57), .31, .28, 4)
            box("optics_rim", x, 17.8, 2.88, .16, 2.35, .12)
            box("light_cyan", x, 17.8, 2.95, .09, 2.14, .04)
    write("aft-bulkhead")

def foundry_deck():
    # The ceiling stays outside the shot. The wall carries the impact into it.
    for z in (10.75, 24, 36.75):
        for side in (-1, 1):
            prism("steel", (side*19.5, 24.0, z), (side*15.17, 26.92, z), .31, .23, 4)
            box("copper", side*19.7, 23.5, z, .75, .95, 1.66)

    # Channel lips and cooling outfalls sit below the tile collision plane.
    for x in (-18.8, -6.5, 6.5, 18.8):
        for z in (12, 25, 37):
            box("dark", x, 8.65, z, .78, .78, 5.6)
            box("copper", x, 9.025, z, .45, .074, 5.4)
    for sign in (-1, 1):
        x = sign * 20.55
        for z in (10.8, 22.9, 35.1):
            box("dark", x, 11.7, z, .64, 3.35, 3.6)
            box("steel", x - sign*.32, 12.6, z, .26, .18, 3.15)
            box("safety", x - sign*.43, 11.72, z, .044, .07, 2.91)
        for z in (25.8, 33):
            box("dark", x, 19.7, z, .88, 4.74, 4.36)
            for offset in (-1.58, 1.58):
                prism("copper", (x-sign*.61, 17.55, z+offset), (x-sign*.61, 21.88, z+offset*.45), .24, .20, 4)
        for z in (9.5, 17, 24, 31, 38.5):
            box("dark", x, 10.38, z, .67, .32, 2)
            box("safety", x-sign*.34, 10.42, z, .08, .08, 1.56)
    write("foundry-deck")

def cannon_relay():
    # Thick buses trace the connection from the deck to the outer sides of the accelerator ring.
    for side in (-1, 1):
        for i in range(2):
            nodes = ((side*(18.2+i*.71), 9.3+i*.62, 34.4), (side*(18.2+i*.71), 13.7+i*.62, 42.1),
                     (side*(17.4+i*.71), 20.2+i*.63, 43.9), (side*(13.1+i*.71), 23.3+i*.49, 44.1))
            for left, right in zip(nodes, nodes[1:]):
                prism("trim", left, right, .21, .20, 6)
                near = lambda p: (p[0]-side*.16, p[1]+.04, p[2]-.16)
                prism("safety", near(left), near(right), .082, .071, 4)
        box("dark", side*13.95, 15.5, 43.02, 5.40, 1.48, .48)
        box("trim", side*13.95, 14.76, 42.73, 5.36, .11, .10)
    write("cannon-relay")

def security_hatch():
    rim = [(-.76,-.55),(-.55,-.76),(.55,-.76),(.76,-.55),
           (.76,.55),(.55,.76),(-.55,.76),(-.76,.55)]
    mesh.hull("dark", rim, -.014, .05, 1)
    for side in (-1, 1):
        box("safety", side*.67, .065, 0, .11, .016, 1)
        box("steel", side*.48, .074, 0, .21, .036, 1.23)
    box("rubber", 0, .065, 0, .72, .016, 1.22)
    write("security-hatch")

if __name__ == "__main__":
    aft_bulkhead()
    foundry_deck()
    cannon_relay()
    security_hatch()
