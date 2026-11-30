"""Model Meridian's streets, buildings and relay in Blender and export native SDK7 assets."""

from collections import defaultdict
from math import cos, pi, sin, tau
from pathlib import Path
import json
import random
import struct

import bpy
import numpy as np
from mathutils import Vector


ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "assets/foundry/meridian-urban"
SOURCE = ROOT / "release/meridian-blender/Meridian.blend"
GLOW = {
    "amber": ((1.0, .38, .105), .91), "cream": ((.94, .63, .34), .65),
    "blue": ((.26, .49, .71), .48), "office": ((.57, .65, .59), .47),
    "shaded": ((.58, .32, .18), .25),
}
SURFACES = {
    "granite": ("stone", (.32, .32, .30), .86, 1.03),
    "sandstone": ("stone", (.62, .52, .39), .90, .86),
    "limestone": ("stone", (.64, .56, .45), .85, .83),
    "porcelain": ("stone", (.43, .50, .55), .77, .78),
    "band": ("stone", (.37, .34, .27), .87, .71),
    "bronze": ("metal", (.41, .32, .21), .67, .94),
    "mortar": ("stone", (.17, .18, .17), .94, .79),
    "asphalt": ("asphalt", (.57, .60, .63), .89, 2.40),
    "repair": ("asphalt", (.41, .44, .47), .91, 1.43),
    "brick": ("brick", (.56, .29, .204), .91, .66),
    "sienna": ("brick", (.52, .39, .30), .91, .66),
    "ochre": ("brick", (.60, .40, .24), .89, .62),
    "engineered": ("metal", (.28, .36, .39), .70, 1.20),
    "zinc": ("metal", (.25, .35, .32), .68, 1.17),
    "copper": ("metal", (.56, .29, .15), .73, .92),
    "shingle": ("metal", (.31, .25, .22), .88, .69),
    "awning": (None, (.124, .26, .28), .94, 1.0),
    "skyline": (None, (.048, .057, .080), 1, 1.0),
    "skyline far": (None, (.028, .035, .055), 1, 1.0),
    "roof": ("metal", (.21, .20, .19), .87, 1.19),
    "black": (None, (.035, .045, .053), .80, 1.0),
    "glass": (None, (.050, .086, .119), .30, 1.0),
    "tinted": (None, (.083, .141, .174), .34, 1.0),
    "drape": (None, (.22, .17, .12), .98, 1.0),
    "trim": (None, (.26, .29, .28), .64, 1.0),
    "stripe": (None, (.61, .54, .39), .78, 1.0),
    "traffic": (None, (.64, .35, .115), .82, 1.0),
    "water": (None, (.036, .082, .106), .34, 1.0),
    "earth": (None, (.063, .058, .052), .99, 1.0),
    "plant": (None, (.085, .16, .115), .96, 1.0),
}
MATERIALS = {}
TINTS = {}
rings = defaultdict(list)


def softer(value):
    return np.minimum(1, np.maximum(0, value))


def surface_image(name):
    rng = np.random.default_rng(644 + sum(map(ord, name)))
    count = 512
    ys, xs = np.mgrid[0:count, 0:count] / count
    grain = rng.normal(0, .041, (count, count))
    patina = .066 * np.sin(tau * (3 * xs + 2 * ys)) * np.cos(tau * (7 * ys - xs))
    patina += .035 * np.cos(tau * (13 * xs - ys)) * np.sin(tau * 17 * ys)
    if name == "brick":
        row = np.floor(6 * ys)
        bricks = 3 * xs + .5 * (row % 2)
        u, v = bricks % 1, (6 * ys) % 1
        mortar = (np.minimum(v, 1 - v) < .045) | (np.minimum(u, 1 - u) < .025)
        dark_edge = ((v < .16) | (u < .06)) * .12
        brick_tone = .57 + .15 * np.sin(row * 6.93 + np.floor(bricks) * 3.17)
        site = np.where(mortar, .26, brick_tone - dark_edge) + grain + patina
    elif name == "stone":
        pits = (rng.random((count, count)) > .986) * -.14
        stains = np.sin(tau * (xs * 13 + np.sin(ys * tau) * .09)) * np.cos(tau * ys * 2) * .037
        site = .70 + patina + grain * .65 + pits + stains
    elif name == "asphalt":
        fleck = rng.random((count, count))
        site = .45 + grain * .86 + patina * .68 + (fleck > .974) * .12 - (fleck < .059) * .065
    else:
        u = (2 * xs) % 1
        seam = (u < .009) * -.17
        streak = .045 * np.sin(tau * xs * 145 + np.sin(tau * ys) * .13)
        site = .43 + patina * .64 + grain * .61 + streak + seam
    site = softer(site)
    rgb = np.dstack((site, site, site, np.ones_like(site))).astype(np.float32)
    path = ASSETS / (name + ".png")
    image = bpy.data.images.new("Meridian " + name, width=count, height=count, alpha=False)
    image.pixels.foreach_set(rgb.ravel())
    image.filepath_raw = str(path)
    image.file_format = "PNG"
    image.save()
    image = bpy.data.images.load(str(path), check_existing=False)
    image.pack()
    return image


def make_materials():
    textures = {name: surface_image(name) for name in ("stone", "brick", "asphalt", "metal")}
    for key, (surface, color, roughness, _) in SURFACES.items():
        material = bpy.data.materials.new(key)
        material.use_nodes = True
        material.use_backface_culling = False
        material.diffuse_color = (*color, 1)
        shader = material.node_tree.nodes.get("Principled BSDF")
        shader.inputs["Base Color"].default_value = (*color, 1)
        shader.inputs["Roughness"].default_value = roughness
        shader.inputs["Metallic"].default_value = .27 if surface == "metal" else 0
        if surface:
            if surface == "asphalt":
                shader.inputs["Emission Color"].default_value = (.073,.086,.101,1)
                shader.inputs["Emission Strength"].default_value = .22
            elif surface in ("stone","brick"):
                shader.inputs["Emission Color"].default_value = (*color,1)
                shader.inputs["Emission Strength"].default_value = .070
            node = material.node_tree.nodes.new("ShaderNodeTexImage")
            node.image = textures[surface]
            material.node_tree.links.new(node.outputs["Color"], shader.inputs["Base Color"])
            TINTS[key] = (*color, 1)
        else:
            shader.inputs["Emission Color"].default_value = (*color, 1)
            shader.inputs["Emission Strength"].default_value = .22
        MATERIALS[key] = material
    for key, (color, strength) in GLOW.items():
        material = bpy.data.materials.new(key)
        material.use_nodes = True
        material.diffuse_color = (*color, 1)
        shader = material.node_tree.nodes.get("Principled BSDF")
        shader.inputs["Base Color"].default_value = (*color, 1)
        shader.inputs["Emission Color"].default_value = (*color, 1)
        shader.inputs["Emission Strength"].default_value = strength
        MATERIALS[key] = material


def face(material, *vertices):
    rings[material].append(vertices)


def slab(x, z, w, d, low, top, mat, cut=.06, inset=0):
    cut = min(cut, w / 3, d / 3)
    def outline(level, trim):
        a, b = w / 2 - trim, d / 2 - trim
        t = min(cut, a / 2, b / 2)
        return [(x + u, z + v, level) for u, v in [
            (-a+t, -b), (a-t, -b), (a, -b+t), (a,b-t), (a-t,b), (-a+t,b), (-a,b-t), (-a,-b+t),
        ]]
    lower, upper = outline(low, 0), outline(top, inset)
    face(mat, *upper)
    for i in range(8):
        j = (i + 1) % 8
        face(mat, lower[i], lower[j], upper[j], upper[i])


def quad(x, z, w, d, y, material):
    a, b = w / 2, d / 2
    face(material, (x-a,z-b,y), (x+a,z-b,y), (x+a,z+b,y), (x-a,z+b,y))


def cuboid(x, z, w, d, low, top, mat):
    a, b = w / 2, d / 2
    base = [(x-a,z-b,low), (x+a,z-b,low), (x+a,z+b,low), (x-a,z+b,low)]
    ceiling = [(xx, zz, top) for xx, zz, _ in base]
    face(mat, *ceiling)
    for i in range(4):
        j = (i + 1) % 4
        face(mat, base[i], base[j], ceiling[j], ceiling[i])


def wall_span(at, u, v, lo, hi, depth, mat):
    face(mat, at(u, lo, depth), at(v, lo, depth), at(v, hi, depth), at(u, hi, depth))


def fenestration(at, u, v, low, high, wall, depth, tone, facade_depth=0):
    """An opening with four modeled reveals and glass behind its wall plane."""
    inside = facade_depth - depth
    for a,b,c,d in ((at(u,low,facade_depth),at(v,low,facade_depth),at(v,low,inside),at(u,low,inside)),
                    (at(u,high,inside),at(v,high,inside),at(v,high,facade_depth),at(u,high,facade_depth)),
                    (at(u,low,inside),at(u,high,inside),at(u,high,facade_depth),at(u,low,facade_depth)),
                    (at(v,low,facade_depth),at(v,high,facade_depth),at(v,high,inside),at(v,low,inside))):
        face("mortar",a,b,c,d)
    wall_span(at, u, v, low, high, inside, "black")
    mullion = (u+v)/2
    for index,(a,b) in enumerate(((u+.022,mullion-.015),(mullion+.015,v-.022))):
        wall_span(at,a,b,low+.027,high-.025,inside+.004,"glass" if wall != "engineered" else "tinted")
        if tone:
            pane_tone = "shaded" if index and tone in ("cream","amber") and int((u + low) * 17) % 3 == 0 else tone
            wall_span(at,a+.004,b-.004,low+.04,high-.043,inside+.008,pane_tone)
            if pane_tone == "shaded":
                drop = low + (high - low) * .46
                wall_span(at,a+.005,b-.005,drop,high-.043,inside+.013,"drape")
    face("trim",at(u-.035,low-.031,facade_depth+.050),at(v+.035,low-.031,facade_depth+.050),
         at(v+.035,low,facade_depth-.014),at(u-.035,low,facade_depth-.014))


def facade_block(x, z, w, d, low, high, floors, wall, rng, retail=False, detail_faces=(0, 3)):
    story = (high - low) / floors
    for side, (cx, cz, tx, tz, nx, nz, length) in enumerate((
        (x,z-d/2,1,0,0,-1,w), (x+w/2,z,0,1,1,0,d),
        (x,z+d/2,-1,0,0,1,w), (x-w/2,z,0,-1,-1,0,d),
    )):
        def at(u, h, depth=0):
            return (cx + tx*u + nx*depth, cz + tz*u + nz*depth, h)
        edge = length / 2
        model_depth = side in detail_faces
        if not model_depth:
            wall_span(at, -edge, edge, low, high, 0, wall)
        bays = max(1, round(length / (.63 if wall != "engineered" else .83)))
        for floor in range(floors):
            base = low + floor * story
            rim = base + story
            commercial = floor == 0 and retail and model_depth
            shell = ("granite" if commercial else wall)
            window_start = base + story * (.13 if commercial else .27)
            window_end = base + story * (.80 if commercial else .83)
            column = length / bays
            if model_depth:
                wall_span(at, -edge, edge, base, window_start, 0, shell)
                wall_span(at, -edge, edge, window_end, rim, 0, shell)
            for bay in range(bays):
                left = -edge + column * bay
                size = column * (.73 if commercial else .58 if wall != "engineered" else .77)
                mid = left + column / 2
                a, b = mid-size/2, mid+size/2
                if model_depth:
                    wall_span(at, left, a, window_start, window_end, 0, shell)
                    wall_span(at, b, left+column, window_start, window_end, 0, shell)
                occupied = rng.random() < (.82 if commercial else .48)
                colors = ("amber", "cream", "cream", "blue") if wall != "engineered" else ("office", "office", "blue")
                tone = rng.choice(colors) if occupied else None
                if model_depth:
                    fenestration(at,a,b,window_start,window_end,shell,.071 if commercial else .041,tone)
                else:
                    wall_span(at,a,b,window_start,window_end,.001,"glass")
                    if tone:
                        wall_span(at,a+.025,b-.025,window_start+.04,window_end-.032,.004,tone)
            if commercial:
                near_y = rim - .052
                face("awning",at(-edge,near_y-.075,.24),at(edge,near_y-.075,.24),
                     at(edge,near_y+.03,.003),at(-edge,near_y+.03,.003))
                wall_span(at,-edge,edge,near_y-.130,near_y-.075,.24,"zinc")
            if floor == floors-1 or (wall == "engineered" and floor % 3 == 2):
                wall_span(at,-edge,edge,rim-.054,rim+.022,.027,"trim")
    quad(x,z,w,d,high,"roof")


def roofline(x,z,w,d,y,mat,rise,kind):
    a,b = w*.52,d*.53
    if kind == "gable":
        p,q,r,s = (x-a,z-b,y),(x+a,z-b,y),(x+a,z+b,y),(x-a,z+b,y)
        ridge1,ridge2 = (x,z-b,y+rise),(x,z+b,y+rise)
        face(mat,p,ridge1,ridge2,s)
        face(mat,ridge1,q,r,ridge2)
        face("sienna",p,q,ridge1)
        face("sienna",r,s,ridge2)
    elif kind == "saw":
        for tier in range(3):
            start=z-b+2*b*tier/3
            end=z-b+2*b*(tier+1)/3
            face(mat,(x-a,start,y),(x+a,start,y),(x+a,end,y+rise),(x-a,end,y+rise))
            face("tinted",(x-a,end,y),(x+a,end,y),(x+a,end,y+rise),(x-a,end,y+rise))
            face("engineered",(x-a,start,y),(x-a,end,y+rise),(x-a,end,y))
            face("engineered",(x+a,start,y),(x+a,end,y),(x+a,end,y+rise))


def chamfered_beam(a, b, radius, material, sides=6):
    start, end = Vector(a), Vector(b)
    axis = (end-start).normalized()
    across = axis.cross(Vector((0,0,1)) if abs(axis.z)<.90 else Vector((0,1,0))).normalized()
    up = axis.cross(across)
    profile = [radius*(across*cos(i*tau/sides)+up*sin(i*tau/sides)) for i in range(sides)]
    for i in range(sides):
        j=(i+1)%sides
        face(material,tuple(start+profile[i]),tuple(start+profile[j]),tuple(end+profile[j]),tuple(end+profile[i]))
    face(material,*(tuple(end+v) for v in profile))


def terrace_balcony(x,z,w,y):
    slab(x,z,w,.33,y,y+.060,"limestone",.067)
    for r in (-1,1):
        xx=x+r*w*.43
        cuboid(xx,z-.11,.029,.031,y+.03,y+.32,"engineered")
        face("trim",(xx,z-.15,y+.271),(xx,z+.115,y+.271),(xx,z+.115,y+.304),(xx,z-.15,y+.304))
    for bar in range(5):
        xx=x+(bar-2)*w*.175
        cuboid(xx,z-.143,.015,.018,y+.076,y+.293,"trim")
    cuboid(x,z-.145,w*.93,.036,y+.283,y+.316,"engineered")


def workshop_entry(x,z,w,y,rise):
    # The arch voussoirs are actual volume with a recessed storefront behind them.
    width=w/2
    shoulder=y+.43
    for i in range(10):
        a,b=pi*i/10,pi*(i+1)/10
        def arch(t,size,depth):
            return (x+cos(t)*(width+size),z-depth,shoulder+sin(t)*(rise+size))
        a0,b0,a1,b1=arch(a,0,.063),arch(b,0,.063),arch(a,.075,.063),arch(b,.075,.063)
        face("limestone",a0,b0,b1,a1)
        face("granite",arch(a,0,-.035),arch(b,0,-.035),b0,a0)
    for sign in (-1,1):
        cuboid(x+sign*(width+.036),z-.028,.077,.20,y,shoulder,"limestone")
    glass=[(x-width,z-.024,y),(x+width,z-.024,y)]
    glass += [(x+cos(pi*i/10)*width,z-.024,shoulder+sin(pi*i/10)*rise) for i in range(11)]
    face("glass",*glass)
    for sx in (-.29,.29):
        for sy in (y+.16,y+.36):
            wall_span(lambda u,h,d:(x+u,z-.025-d,h),sx*w-.105,sx*w+.105,sy,sy+.16,0,"amber")
    cuboid(x,z-.04,.036,.023,y,shoulder+rise,"engineered")


def roof_plant(x,z,w,d,y,seed):
    slab(x,z,w,d,y,y+.12,"granite",.09)
    slab(x,z,w-.105,d-.09,y+.11,y+.16,"earth",.08)
    for i in range(3):
        center=(x+(i-1)*w*.26,z+(.09 if i%2 else -.057),y+.15)
        a=.13+(seed+i)%3*.037
        for j in range(5):
            t=j*tau/5
            k=(j+1)*tau/5
            face("plant",(center[0]+cos(t)*a,center[1]+sin(t)*a,center[2]),
                 (center[0]+cos(k)*a,center[1]+sin(k)*a,center[2]),
                 (center[0]-.04,center[1]+.01,center[2]+a*1.48))


def building(x,z,w,d,height,style,seed,detail_faces):
    rng = random.Random(seed)
    base=.106
    wall = {"row":"brick" if seed%2 else "ochre","hall":"sienna","market":"sandstone",
            "tower":"engineered","loft":"limestone" if seed%2 else "porcelain"}[style]
    front=z-d/2
    slab(x,z,w+.095,d+.095,.031,base,"granite",.08)
    if style == "tower":
        podium = base + 1.32
        trim_y = height*.69
        facade_block(x,z,w,d,base,podium,2,"granite",rng,True,detail_faces)
        slab(x,z,w+.073,d+.076,podium-.066,podium+.053,"engineered",.13)
        facade_block(x+.047,z-.08,w*.86,d*.85,podium+.04,trim_y,max(2,round((trim_y-podium)/.63)),wall,rng,False,detail_faces)
        setback_x=x+(.16 if seed%2 else -.18)
        slab(setback_x,z,w*.71,d*.70,trim_y-.06,trim_y+.045,"zinc",.11)
        facade_block(setback_x,z,w*.66,d*.64,trim_y+.02,height,max(2,round((height-trim_y)/.61)),wall,rng,False,detail_faces)
        slab(setback_x,z,w*.70,d*.68,height-.025,height+.105,"engineered",.14,inset=.041)
        slab(setback_x,z,w*.37,d*.35,height+.079,height+.33,"mortar",.052,inset=.026)
        if seed%3==1:
            for sign in (-1,1):
                run_x=x+sign*w*.35
                chamfered_beam((run_x,front+.14,podium),(run_x+sign*.035,front+.29,height*.91),.047,"copper",5)
                chamfered_beam((x+sign*w*.19,z-.27,height+.10),(x+sign*w*.13,z-.22,height+.79),.067,"zinc",5)
            slab(x,z,w*.38,d*.32,height+.39,height+.46,"engineered",.075)
        else:
            cuboid(setback_x+.11,z+.02,.045,.045,height+.26,height+.82,"trim")
            cuboid(setback_x+.11,z+.02,.057,.055,height+.81,height+.85,"amber")
    else:
        terraced = style == "loft" and detail_faces and height >= 4
        main_roof = height - .47 if terraced else height
        floors = max(1,round(main_roof/(.64 if style != "hall" else 1.06)))
        facade_block(x,z,w,d,base,main_roof,floors,wall,rng,style in ("market","loft"),detail_faces)
        slab(x,z,w+.15,d+.14,main_roof-.04,main_roof+.052,"granite" if style=="row" else "engineered",.065)
        if terraced:
            facade_block(x-w*.09,z+d*.13,w*.68,d*.69,main_roof+.041,height,1,"band",rng,False,detail_faces)
            slab(x-w*.09,z+d*.13,w*.720,d*.75,height-.015,height+.135,"zinc",.17,inset=.095)
            for sign in (-1,1):
                xx=x+sign*w*.318
                cuboid(xx,front-.066,.076,.15,.49,main_roof-.1,"bronze")
                chamfered_beam((xx,front-.145,main_roof-.20),(xx,front+.27,height+.026),.042,"copper",5)
        if style == "row" or style == "hall":
            roofline(x,z,w,d,height+.05,"zinc" if style=="hall" else "roof",.43 if style=="hall" else .54,
                     "saw" if style=="hall" else "gable")
            if style=="row":
                for sign in (-1,1):
                    cuboid(x+.15*sign,z+d*.29,.15,.18,height+.29,height+.60,wall)
                if detail_faces:
                    workshop_entry(x,front-.005,min(.52,w*.26),base,.14)
                    for sign in (-1,1):
                        bx=x+sign*w*.26
                        cuboid(bx,front-.02,.28,.26,height+.112,height+.32,"sienna")
                        roofline(bx,front-.01,.29,.32,height+.32,"shingle",.12,"gable")
            elif detail_faces:
                workshop_entry(x,front-.03,.69,base,.33)
                roof_plant(x,z-d*.18,.82,.36,height+.052,seed)
        else:
            for sign in (-1,1):
                cuboid(x+w*.472*sign,z,.10,d*.92,main_roof+.02,main_roof+.19,"granite")
                cuboid(x,z+d*.469*sign,w*.95,.085,main_roof+.024,main_roof+.19,"granite")
            if not terraced:
                cuboid(x+.14,z-.15,w*.31,d*.26,main_roof+.05,main_roof+.32,"engineered")
            if detail_faces:
                for level in (.70,1.34):
                    if level < height-.26:
                        for bx in (-.24,.24):
                            terrace_balcony(x+bx*w,front-.12,w*.37,level)
                for sign in (-1,1):
                    px=x+sign*w*.463
                    cuboid(px,front-.023,.105,.115,base,height-.1,"band")
                    cuboid(px,front-.04,.147,.123,height-.18,height-.12,"limestone")
                slab(x,z,w+.079,d+.063,main_roof+.036,main_roof+.09,"limestone",.085)
                roof_plant(x+w*.23,z-d*.34,w*.36,.37,main_roof+.092,seed)
                for side in (-1,1):
                    xx=x+side*w*.32
                    chamfered_beam((xx,front+.03,.59),(xx,front-.109,.59),.023,"bronze",5)
                    cuboid(xx,front-.121,.073,.064,.56,.654,"bronze")
                    cuboid(xx,front-.177,.048,.013,.578,.631,"shaded")
                if style=="market":
                    workshop_entry(x,front-.021,.76,base,.23)
                    cuboid(x-w*.35,front-.212,.48,.028,.691,.868,"engineered")
                    cuboid(x-w*.35,front-.233,.38,.015,.726,.773,"blue")


BLOCKS = (
    ((-.85,-2.55,5.15,2.32,2.94,"loft"),(1.33,1.44,2.66,2.55,3.83,"market"),(-2.54,1.49,2.52,2.19,2.41,"hall")),
    ((-2.28,-2.55,2.12,2.53,2.75,"market"),(-.05,-2.55,2.11,2.53,2.94,"row"),(2.32,-2.55,2.21,2.58,3.22,"loft"),
     (-2.53,1.59,2.02,2.42,2.33,"row"),(.11,1.74,2.59,2.39,3.65,"loft"),(2.45,1.59,1.91,2.45,2.92,"row")),
    ((-.12,-2.8,3.16,2.35,4.81,"tower"),(2.91,-.69,1.64,2.21,2.95,"loft"),(-2.5,1.87,2.15,2.32,2.52,"hall"),(.18,2.17,2.50,2.39,2.75,"market")),
    ((1.1,-1.92,3.87,2.63,4.28,"loft"),(-2.52,-2.1,2.18,2.22,2.55,"row"),(-2.56,2.12,2.48,2.32,3.18,"market"),(1.39,2.16,3.30,2.56,4.30,"tower")),
    ((-3.25,-3.30,1.67,2.34,2.68,"market"),(3.24,-3.31,1.78,2.35,3.41,"loft"),
     (-3.2,3.42,1.74,2.48,2.36,"hall"),(3.13,3.47,1.95,2.44,4.21,"tower")),
    ((-2.61,-2.11,2.28,2.41,4.78,"tower"),(.84,-2.20,3.65,2.76,3.52,"market"),(-2.7,2.04,2.63,2.38,2.71,"row"),(1.2,2.15,3.81,2.96,4.31,"loft")),
    ((.42,-1.91,4.32,2.44,4.93,"loft"),(-2.78,1.67,2.61,2.78,3.20,"market"),(1.37,2.21,3.01,2.72,6.78,"tower")),
    ((-2.66,-2.31,2.12,2.68,3.38,"row"),(.72,-2.13,3.85,2.94,4.42,"loft"),(-2.12,1.99,2.65,2.63,6.62,"tower"),
     (1.52,2.16,3.29,2.79,8.15,"tower")),
    ((-2.44,-2.23,2.22,2.66,4.70,"loft"),(.97,-2.31,3.62,2.62,4.33,"hall"),(-2.51,1.92,2.46,2.88,6.10,"tower"),
     (1.11,2.17,3.15,2.90,7.49,"tower")),
)


def relay():
    slab(0,0,4.44,4.47,.04,.16,"granite",.54)
    slab(0,0,3.55,3.52,.15,.34,"limestone",.40,inset=.09)
    slab(0,0,2.63,2.56,.32,1.02,"granite",.33,inset=.08)
    slab(0,0,1.44,1.42,.86,5.70,"black",.25,inset=.09)
    for i in range(8):
        angle=tau*i/8
        nx,nz=sin(angle),-cos(angle)
        tx,tz=cos(angle),sin(angle)
        def at(u,y,r):
            return (tx*u+nx*r,tz*u+nz*r,y)
        for lo,hi,base,top in ((.62,2.2,1.14,.91),(2.24,4.36,.91,.78),(4.40,5.45,.78,1.06)):
            for sign in (-1,1):
                inn,out=.21*sign,.47*sign
                face("limestone",at(inn,lo,base),at(out,lo,base),at(out*.77,hi,top),at(inn*.69,hi,top))
                face("engineered",at(out,lo,base),at(out+sign*.15,lo,base-.20),
                     at(out*.77+sign*.12,hi,top-.16),at(out*.77,hi,top))
            face("glass",at(-.20,lo+.12,base-.16),at(.20,lo+.12,base-.16),
                 at(.13,hi-.06,top-.12),at(-.13,hi-.06,top-.12))
            face("blue",at(-.02,lo+.19,base-.13),at(.025,lo+.19,base-.13),
                 at(.025,hi-.09,top-.10),at(-.02,hi-.09,top-.10))
    for level in (2.16,4.35,5.37):
        d=1.92 if level<4.0 else 1.78 if level<5.0 else 2.52
        slab(0,0,d,d,level,level+.125,"engineered",.36,inset=.08)
    slab(0,0,2.44,2.28,5.48,5.81,"zinc",.44,inset=.18)
    slab(0,0,1.22,1.22,5.78,6.22,"engineered",.28,inset=.12)
    for i in range(4):
        angle=tau*(i+.5)/4
        x,z=.36*cos(angle),.36*sin(angle)
        slab(x,z,.21,.21,5.79,6.55,"trim",.04,inset=.035)
        cuboid(x,z,.095,.091,6.47,6.58,"amber")
    slab(0,0,.30,.30,6.045,6.735,"black",.068,inset=.035)
    slab(0,0,.24,.24,6.58,6.74,"blue",.05,inset=.05)


def streets():
    cuboid(0,0,46.80,46.80,-.48,-.008,"earth")
    canals=[(-8.74,-5.76),(5.16,7.94)]
    banks=[(-22.34,-8.78),(-5.73,5.12),(7.99,22.34)]
    for a,b in banks:
        quad((a+b)/2,0,b-a,44.8,.020,"asphalt")
    quad(6.55,0,2.78,40.04,.064,"water")
    for a,b in canals:
        for x in (a,b):
            if a<0:
                continue
            slab(x,0,.17,40.03,.015,.18,"granite",.055)
            for z in range(-18,19,4):
                slab(x,z,.19,.68,.161,.234,"limestone",.05)
    for row, z in enumerate((-13,0,13)):
        for col, x in enumerate((-13.27,0,13)):
            # Leave the full 2.98 m Canal 07 cross-section open along the west quay.
            width = 9.0 if col == 0 else 9.54
            slab(x,z,width,9.45,.015,.092,"sandstone" if row == 1 and col == 1 else "granite",.36)
            slab(x,z,width-.10,9.35,.088,.104,"limestone" if row == 1 and col == 1 else "mortar",.32)
            for side in (-1,1):
                zz=z+side*4.62
                cuboid(x,zz,width-.71,.14,.066,.118,"limestone")
                if col==1:
                    for i in range(8):
                        xx=x-3.58+i*.98
                        quad(xx,zz-side*.203,.95,.019,.106,"granite")
            for side in (-1,1):
                cuboid(x+side*(width/2-.08),z,.13,8.78,.065,.117,"granite")
    for z in (-6.88,6.82):
        for a,b in banks:
            # Separate road markings from the paved aprons and keep the canal crossing clear.
            for n in range(1,int((b-a)/.8)):
                x=a+n*.8
                quad(x,z-.38,.28,.026,.026,"stripe")
            for edge in (-.94,.94):
                quad((a+b)/2,z+edge,b-a-.14,.033,.025,"stripe")
    for x in (-19.47,19.46):
        for s in (-1,1):
            quad(x+s*.95,0,.02,43.2,.025,"stripe")
        for n in range(-21,22):
            quad(x+.46,n,.029,.36,.026,"traffic")
    for x,z in ((-10.05,-6.88),(-4.02,-6.88),(4.17,-6.88),(9.05,6.82),(-18.40,6.82),(18.56,-6.88)):
        for dx in (-.20,-.10,0,.10,.20):
            quad(x+dx,z,.045,1.14,.029,"stripe")
        quad(x+.43,z-.86,.13,.029,.025,"traffic")
    for x,z in ((-10.7,-7.74),(-4.32,-8.23),(-4.36,1.82),(9.25,7.8),(4.65,-7.9),(-11.9,8.15),
                (15.05,-7.8),(2.91,5.1),(-3.72,-4.32),(18.24,7.28),(-18.15,-6.72)):
        slab(x,z,.172,.177,.027,.16,"repair",.045)
        cuboid(x,z,.035,.045,.142,1.14,"engineered")
        cuboid(x+.13,z,.259,.089,1.095,1.166,"engineered")
        quad(x+.15,z,.11,.069,1.092,"cream")
        for sign in (-1,1):
            quad(x+sign*.32,z,.20,.48,.022,"repair")
    for x,z in ((-10.26,-8.21),(-4.71,-7.75),(4.66,6.00),(8.45,8.08),(16.12,7.89)):
        # The trench is paved, with damp repairs around its bolted drainage cover.
        quad(x,z,.63,.47,.035,"repair")
        slab(x,z,.35,.24,.034,.051,"engineered",.023)
        for bar in range(5):
            quad(x+(bar-2)*.052,z,.012,.178,.054,"black")
    for x,z,w,d in ((-12.9,-7.86,1.7,.17),(-9.39,-2.8,.13,1.7),(4.75,-6.01,.23,1.56),
                     (9.08,-7.81,1.21,.26),(2.7,7.80,2.18,.21)):
        slab(x,z,w,d,.019,.049,"engineered",.037)
        for s in range(9):
            u=(s-4)/9
            quad(x+u*w if w>d else x,z if w>d else z+u*d,.024 if w>d else w*.84,d*.76 if w>d else .025,.051,"black")


def distant_city():
    rng=random.Random(1056)
    # The background remains modeled. Irregular roofs and staggered depth conceal the scene boundary.
    for axis,sign in ((0,1),(0,-1),(1,1),(1,-1)):
        for index in range(13):
            along=-21.6+(index+.25)*3.55+rng.uniform(-.32,.32)
            if axis==0 and sign==-1 and -9.9<along<-5:
                continue
            depth=sign*(21.15+rng.uniform(0,1.30))
            x,z=(along,depth) if axis==0 else (depth,along)
            w,d=rng.uniform(.72,1.92),rng.uniform(.77,1.73)
            if axis==1:
                w,d=d,w
            y=rng.uniform(1.2,4.1)
            surface="skyline far" if index%2==1 else "skyline"
            slab(x,z,w,d,-.16,y,surface,.14)
            if index%3:
                slab(x-w*.09,z,w*.76,d*.73,y-.018,y+rng.uniform(.32,1.04),surface,.13,inset=.05)
            if index%4==2:
                roofline(x,z,w*.93,d*.89,y,surface,.24,"saw")


def export_group(name):
    model = {}; detail = {}
    for material, facets in rings.items():
        (detail if material in GLOW else model)[material]=facets
    export_mesh(name, model)
    if detail:
        export_mesh(name+"-lights", detail)
    rings.clear()


def export_mesh(name, materials):
    collection=bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(collection)
    pos, polys, modes=[],[],[]
    for index,(mat,facets) in enumerate(materials.items()):
        for vertices in facets:
            offset=len(pos)
            pos.extend((-x,-z,y) for x,z,y in vertices)
            polys.append(tuple(range(offset,offset+len(vertices))))
            modes.append((index,mat))
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(pos,[],polys)
    mesh.update()
    for mat in materials:
        mesh.materials.append(MATERIALS[mat])
    bindings=mesh.uv_layers.new(name="Surface")
    lighting=mesh.color_attributes.new(name="Urban light",type="FLOAT_COLOR",domain="CORNER")
    mesh.color_attributes.active_color = lighting
    for polygon,(index,mat) in zip(mesh.polygons,modes):
        polygon.material_index=index
        normal = polygon.normal
        size=SURFACES.get(mat,(None,None,None,1))[3]
        for loop in polygon.loop_indices:
            xyz=mesh.vertices[mesh.loops[loop].vertex_index].co
            if abs(normal.z)>.64:
                u,v=xyz.x,xyz.y
            elif abs(normal.x) > abs(normal.y):
                u,v=xyz.y,xyz.z
            else:
                u,v=xyz.x,xyz.z
            bindings.data[loop].uv=(u/size,v/size)
            if mat not in GLOW:
                # Give the shaded sides a cool bounce. Let the roof catch the last daylight.
                contact = .78 + .22 * min(1, max(0, xyz.z) / 2.85)
                sky = .86 + .14 * max(0, normal.z)
                moon = .79 + .20 * max(0, normal.x) + .11 * max(0, -normal.y)
                value = min(1, contact * sky * moon)
                lighting.data[loop].color = (value*.90,value*.98,min(1,value*1.07),1)
            else:
                lighting.data[loop].color = (1,1,1,1)
    obj=bpy.data.objects.new(name,mesh)
    collection.objects.link(obj)
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active=obj
    obj.select_set(True)
    path=ASSETS/(name+".glb")
    bpy.ops.export_scene.gltf(filepath=str(path),export_format="GLB",use_selection=True,
                              export_extras=False,export_vertex_color="ACTIVE")
    share_maps(path)
    mesh.calc_loop_triangles()
    print(f"MERIDIAN {name}: {len(mesh.loop_triangles):,} triangles",flush=True)
    return obj


def share_maps(path):
    data=path.read_bytes()
    size,=struct.unpack_from("<I",data,12)
    doc=json.loads(data[20:20+size]); binary=data[28+size:]
    views=doc.get("bufferViews",[])
    discard=set()
    for image in doc.get("images",[]):
        discard.add(image.pop("bufferView"))
        name=image["name"].split(" ")[-1].split(".")[0]
        assert name in ("stone","brick","asphalt","metal"),image["name"]
        image["uri"]=name+".png"
        image.pop("mimeType",None)
    reindex={}
    packed=bytearray()
    for old, view in enumerate(views):
        if old in discard:
            continue
        start=view.get("byteOffset",0)
        length=view["byteLength"]
        reindex[old]=len(reindex)
        view["byteOffset"]=len(packed)
        packed.extend(binary[start:start+length])
        packed.extend(b"\0"*(-len(packed)%4))
    doc["bufferViews"]=[view for old,view in enumerate(views) if old not in discard]
    for accessor in doc["accessors"]:
        accessor["bufferView"]=reindex[accessor["bufferView"]]
    for material in doc["materials"]:
        if material["name"] in TINTS:
            material["pbrMetallicRoughness"]["baseColorFactor"]=TINTS[material["name"]]
    doc["buffers"][0]["byteLength"]=len(packed)
    metadata=json.dumps(doc,separators=(",",":")).encode()
    metadata+=b" "*(-len(metadata)%4)
    path.write_bytes(struct.pack("<4sII",b"glTF",2,len(metadata)+len(packed)+28)+
                     struct.pack("<I4s",len(metadata),b"JSON")+metadata+
                     struct.pack("<I4s",len(packed),b"BIN\0")+packed)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    ASSETS.mkdir(parents=True,exist_ok=True)
    SOURCE.parent.mkdir(parents=True,exist_ok=True)
    make_materials()
    streets()
    export_group("avenues")
    distant_city()
    export_group("skyline")
    for index, block in enumerate(BLOCKS):
        for ordinal,(x,z,w,d,h,style) in enumerate(block):
            faces = (0, 1) if index in (0, 3) else (0, 3) if index in (1, 4) else ()
            building(x,z,w,d,h,style,723+index*17+ordinal*7,faces)
        export_group(f"block-{index}")
        for name in (f"block-{index}",f"block-{index}-lights"):
            bpy.data.objects[name].location=(-((index%3)-1)*13,-((index//3)-1)*13,0)
    relay()
    export_group("relay")
    scene=bpy.context.scene
    scene.world=bpy.data.worlds.new("Meridian Blue Hour")
    scene.world.use_nodes=True
    scene.world.node_tree.nodes["Background"].inputs["Color"].default_value=(.12,.18,.29,1)
    scene.world.node_tree.nodes["Background"].inputs["Strength"].default_value=.29
    for name,location,target,color,energy,size in (("Blue Hour",(-10,3,22),(0,0,0),(.58,.73,1),1660,24),
                                                   ("Harbor Bounce",(8,10,6),(-1,2,1), (1,.57,.30),300,8)):
        light=bpy.data.lights.new(name,"AREA"); light.energy=energy; light.color=color; light.shape="DISK"; light.size=size
        obj=bpy.data.objects.new(name,light); scene.collection.objects.link(obj); obj.location=location
        obj.rotation_euler=(Vector(target)-obj.location).to_track_quat("-Z","Y").to_euler()
    cam=bpy.data.cameras.new("Canal 07 view")
    eye=bpy.data.objects.new(cam.name,cam); scene.collection.objects.link(eye)
    eye.location=(9.2,14.0,4.3); eye.rotation_euler=(Vector((4.2,-2.0,2.8))-eye.location).to_track_quat("-Z","Y").to_euler()
    cam.lens=31; scene.camera=eye
    # Restore the runtime texture tint to the editable Blender scene after GLB export.
    for key, tint in TINTS.items():
        nodes = MATERIALS[key].node_tree.nodes
        links = MATERIALS[key].node_tree.links
        shader = nodes.get("Principled BSDF")
        image = shader.inputs["Base Color"].links[0].from_socket
        multiply = nodes.new("ShaderNodeMixRGB")
        multiply.blend_type = "MULTIPLY"
        multiply.inputs[0].default_value = 1
        multiply.inputs[2].default_value = tint
        links.new(image,multiply.inputs[1])
        links.new(multiply.outputs[0],shader.inputs["Base Color"])
    bpy.context.preferences.filepaths.save_version=0
    bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE))


if __name__ == "__main__":
    main()
