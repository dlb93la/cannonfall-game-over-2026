"""Create the in-scene Hard victory outfits and party hat."""

import importlib
import json
import math
import struct
from io import BytesIO
from pathlib import Path

from PIL import Image, ImageDraw

transit = importlib.import_module("build-meridian-transit")
ROOT = Path(__file__).resolve().parents[1] / "assets" / "foundry"
UNIFORM = ROOT / "uniform"


def write_glb(path, document, binary):
    document["buffers"][0]["byteLength"] = len(binary)
    metadata = json.dumps(document, separators=(",", ":")).encode()
    metadata += b" " * (-len(metadata) % 4)
    path.write_bytes(struct.pack("<4sII", b"glTF", 2, len(metadata) + len(binary) + 28)
                     + struct.pack("<I4s", len(metadata), b"JSON") + metadata
                     + struct.pack("<I4s", len(binary), b"BIN\0") + binary)



def wardrobe_texture(image, outfit):
    original = image.convert("RGBA")
    output = original.copy()
    original_pixels = original.load()
    pixels = output.load()
    width, height = original.size
    for y in range(height):
        for x in range(width):
            r, g, b, a = original_pixels[x, y]
            is_trim = r >= 1.18 * g and g >= 1.32 * b and r >= 95
            weave = ((x ^ y) & 3) - 1
            if is_trim:
                light = .26 + r / 350
                if outfit == "elite":
                    shade = (75, 114, 150) if (x + y * 2) % 44 < 37 else (164, 180, 187)
                else:
                    shade = [(53, 208, 195), (116, 87, 209), (238, 94, 159)][((y + x // 4) // 67) % 3]
                pixels[x, y] = tuple(min(255, int(channel * light) + weave) for channel in shade) + (a,)
            elif b < 85:
                if outfit == "elite":
                    pixels[x, y] = (int(r * .68) + 8, int(g * 1.1) + 13 + weave, int(b * 1.29) + 21, a)
                else:
                    pixels[x, y] = (int(r * .79) + 27 + weave, int(g * .66) + 17, int(b * 1.04) + 47, a)

    draw = ImageDraw.Draw(output)
    if outfit == "elite":
        for x in (188, 331, 702, 842):
            draw.rounded_rectangle((x-26, 571, x+26, 674), 7, fill=(46,68,89), outline=(146,173,185), width=4)
            draw.rounded_rectangle((x-21, 577, x+21, 665), 5, fill=(112,139,156), outline=(177,201,204), width=2)
            draw.line((x-18, 586, x+18, 586), fill=(222,227,220), width=3)
            draw.line((x-18, 653, x+18, 653), fill=(50,79,102), width=4)
            for y in (597, 642):
                for bolt in (-16, 16):
                    draw.ellipse((x+bolt-2,y-2,x+bolt+2,y+2), fill=(225,164,75))
            for y in (615, 625, 635):
                draw.line((x-10,y-2,x,y+3,x+10,y-2), fill=(49,79,99), width=3)
        for x, y in ((203,333), (768,320), (292,397), (844,399)):
            draw.polygon(((x-22,y-31),(x+22,y-31),(x+21,y+7),(x,y+25),(x-21,y+7)),
                         fill=(33,53,70), outline=(220,169,79), width=3)
            draw.line((x-12,y-2,x,y+5,x+12,y-2),fill=(146,221,231),width=4)
            draw.line((x-9,y+7,x,y+13,x+9,y+7),fill=(223,171,75),width=3)
    else:
        for x, y in ((201,305),(321,620),(735,367),(822,655),(166,707),(791,486)):
            draw.rounded_rectangle((x-19,y-18,x+19,y+18), 8, fill=(71,42,110), outline=(244,151,171), width=2)
            draw.polygon(((x,y-12),(x+5,y-4),(x+14,y),(x+5,y+4),(x,y+12),(x-5,y+4),(x-14,y),(x-5,y-4)),
                         fill=(255,213,117))
        for x in (188, 331, 702, 842):
            for row in range(3):
                for col in range(4):
                    dx = x - 21 + col * 12
                    dy = 572 + row * 8
                    draw.line((dx,dy,dx+4,dy+3), fill=(124,240,221), width=2)
    return output


def create_wardrobe():
    for body in ("a", "b"):
        p = UNIFORM / f"foundry-{body}_upper_body.glb"
        glb = p.read_bytes()
        json_size, = struct.unpack_from("<I", glb, 12)
        source = json.loads(glb[20:20 + json_size])
        binary = glb[28 + json_size:]
        texture = source["materials"][0]["pbrMetallicRoughness"]["baseColorTexture"]["index"]
        image_index = source["textures"][texture]["source"]
        view_index = source["images"][image_index]["bufferView"]
        view = source["bufferViews"][view_index]
        start = view["byteOffset"]
        image = Image.open(BytesIO(binary[start:start + view["byteLength"]]))
        # Retain mesh UVs, stock skin texture, node order, bone weights and bind matrices.
        # Replace only the cloth PNG and lay out the original remaining buffer views.
        buffer_views = sorted(enumerate(source["bufferViews"]), key=lambda item:item[1].get("byteOffset",0))
        for outfit in ("elite", "party"):
            png = BytesIO()
            wardrobe_texture(image, outfit).save(png, format="PNG", optimize=True)
            document = json.loads(glb[20:20 + json_size])
            combined = bytearray()
            for i, original in buffer_views:
                old_start = original.get("byteOffset", 0)
                block = png.getvalue() if i == view_index else binary[old_start:old_start + original["byteLength"]]
                combined.extend(b"\0" * (-len(combined) % 4))
                document["bufferViews"][i]["byteOffset"] = len(combined)
                document["bufferViews"][i]["byteLength"] = len(block)
                combined.extend(block)
            combined.extend(b"\0" * (-len(combined) % 4))
            document["images"][image_index]["name"] = f"meridian-{outfit}-cloth"
            write_glb(UNIFORM / f"{outfit}-{body}_upper_body.glb", document, combined)


def celebrate_crew(index):
    t = transit
    face_colors = ((.69,.38,.21),(.47,.25,.15),(.83,.51,.30),(.59,.34,.21))
    hair_colors = ((.47,.11,.026),(.053,.047,.048),(.16,.073,.042),(.047,.034,.035))
    accent_colors = ((.92,.46,.09),(.13,.67,.78),(.84,.43,.12),(.37,.70,.43))
    for key, rgb in (("crew_skin",face_colors[index]),("crew_hair",hair_colors[index]),("crew_trim",accent_colors[index]),
                     ("crew_navy",(.047,.074,.11)),("crew_steel",(.16,.24,.32))):
        t.PALETTE[key]=(rgb,tuple(v*.048 for v in rgb))
    for side in (-1,1):
        side_x = side * .126
        t.prism("crew_navy",(side_x,.12,.018*side),(side_x*.83,.815,-.03),.086,.071,7)
        t.hull("dark",t.dock_outline(side_x,.048+side*.020,.18,.327,.036),.035,.155,.85)
        t.hull("crew_trim",t.dock_outline(side_x,.082+side*.02,.183,.274,.042),.011,.048,.94)
        t.box("crew_steel",side_x,.497,.063,.082,.193,.053)
    t.hull("crew_navy",t.dock_outline(0,0,.475,.278,.060),.735,1.315,1.025)
    t.hull("crew_steel",t.dock_outline(0,.009,.52,.300,.065),1.245,1.364,.77)
    t.hull("crew_trim",t.dock_outline(0,.017,.258,.241,.048),1.302,1.387,.8)
    t.box("crew_trim",0,.797,.138,.406,.039,.034)
    for side in (-1,1):
        t.prism("crew_trim",(side*.155,1.295,.136),(side*.125,.88,.145),.025,.031,5)
        t.box("crew_steel",side*.188,1.002,.137,.126,.118,.049)
    t.box("light_cyan",-.102,1.211,.163,.075,.033,.018)
    t.box("crew_steel",.117,1.193,.164,.077,.086,.028)
    t.box("crew_trim",.117,1.207,.185,.039,.026,.012)
    t.prism("crew_skin",(0,1.359,.032),(0,1.48,.038),.055,.062,7)
    t.form("crew_skin",0,1.562,.062,(.127,.151,.122),9)
    t.form("crew_hair",0,1.66,.006,(.137,.099,.128),9)
    t.form("crew_hair",0,1.58,-.050,(.127,.119,.059),8)
    if index == 0:
        for spike in range(5):
            x = -.10 + spike*.046
            t.prism("crew_hair",(x,1.674,.047),(x+.032,1.757+(spike%3)*.019,.018),.051,.039,4)
    elif index == 1:
        t.form("crew_hair",.024,1.739,-.072,(.074,.076,.070),8)
    elif index == 2:
        t.form("crew_hair",-.062,1.676,.079,(.073,.081,.047),8)
    else:
        t.hull("crew_steel",t.dock_outline(0,.058,.285,.251,.034),1.645,1.682,1.0)
        t.box("crew_trim",0,1.666,.168,.083,.038,.014)
    for side in (-1,1):
        t.form("crew_skin",side*.126,1.57,.035,(.025,.034,.026),5)
        t.box("dark",side*.048,1.579,.168,.036,.02,.009)
        shoulder=(side*.24,1.268,.015)
        if side == (-1 if index % 2 else 1):
            elbow=(side*.431,1.387,.068)
            wrist=(side*.452,1.65,.112)
        else:
            elbow=(side*.305,1.053,.054)
            wrist=(side*.30,.909,.167)
        t.prism("crew_navy",shoulder,elbow,.068,.081,7)
        t.prism("crew_steel",shoulder,tuple(a*.60+b*.40 for a,b in zip(shoulder,elbow)),.087,.094,7)
        t.prism("crew_navy",elbow,wrist,.052,.061,7)
        t.form("crew_skin",*wrist,(.046,.06,.038),6)
        t.form("light_cyan",*(a*.79+b*.21 for a,b in zip(wrist,elbow)),(.065,.032,.061),7)
    t.write(f"celebration-crew-{index + 1}")


def vanguard_pauldron():
    t = transit
    t.PALETTE["vanguard_base"] = ((.084,.12,.18),(.004,.007,.012))
    t.PALETTE["vanguard_steel"] = ((.54,.61,.66),(.025,.030,.037))
    t.PALETTE["vanguard_brass"] = ((.90,.61,.22),(.093,.050,.017))
    t.form("vanguard_base",0,0,0,(.126,.128,.128),8)
    t.form("vanguard_steel",0,-.022,0,(.122,.114,.123),8)
    t.form("vanguard_brass",0,-.048,0,(.104,.099,.107),8)
    t.form("vanguard_steel",0,-.058,0,(.093,.097,.097),8)
    t.write("vanguard-pauldron")


def party_hat():
    t=transit
    t.PALETTE["party_purple"]=((.50,.15,.65),(.022,.007,.045))
    t.PALETTE["party_pink"]=((.80,.24,.50),(.086,.014,.045))
    for side in range(12):
        a = side * math.tau / 12
        b = (side + 1) * math.tau / 12
        radius = .119
        def ring(angle, size, y):
            return (math.sin(angle)*size,y,math.cos(angle)*size)
        t.face("party_purple" if side % 2 else "party_pink", ring(a,radius,0),ring(b,radius,0),(0,.265,0))
        t.face("light_warm",ring(a,radius*1.04,-.013),ring(b,radius*1.04,-.013),ring(b,radius*1.04,.027),ring(a,radius*1.04,.027))
    for y in (.076, .147, .212):
        radius = .12 * (1 - y / .265)
        for i in range(12):
            a = i * math.tau / 12
            b = (i + 1) * math.tau / 12
            t.face("light_warm", ring(a, radius, y), ring(b, radius, y),
                   ring(b, radius * .93, y + .01), ring(a, radius * .93, y + .01))
    t.form("light_cyan",0,.267,0,(.041,.040,.041),8)
    t.write("celebration-party-hat")


if __name__ == "__main__":
    create_wardrobe()
    for i in range(4):
        celebrate_crew(i)
    party_hat()
    vanguard_pauldron()
