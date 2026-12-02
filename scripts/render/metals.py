"""AG Refining: studio renders of precious metals on a light ivory set.

These are brand renders (bars, coins, rings and grain), not photographs of the shop. They are made with
Mitsuba 3 (physically based, conductor materials) so gold, silver, platinum and palladium read correctly on a
warm, light ground. Run:

    python3 -m venv .venv && .venv/bin/pip install mitsuba trimesh scipy numpy pillow
    .venv/bin/python scripts/render/metals.py [--spp 256] [--only hero-home]

Output goes to assets/v3/ as .webp at the sizes the site uses.
"""
import argparse
import math
import os
import sys

import numpy as np
import trimesh
import mitsuba as mi
from PIL import Image

mi.set_variant("llvm_ad_rgb")
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, "assets", "v3")
TMP = os.path.join(os.environ.get("TMPDIR", "/tmp"), "ag-metals")
os.makedirs(OUT, exist_ok=True)
os.makedirs(TMP, exist_ok=True)

# ---------------------------------------------------------------- materials
METAL = {
    # gold by its measured normal-incidence reflectance (warmer than the RGB-reduced Au spectrum)
    "gold": {"type": "roughconductor", "material": "none", "alpha": 0.06,
             "specular_reflectance": {"type": "rgb", "value": [1.0, 0.74, 0.32]}},
    "silver": {"type": "roughconductor", "material": "Ag", "alpha": 0.05},
    # platinum and palladium: cooler and warmer white metals, a touch less reflective than silver
    "platinum": {"type": "roughconductor", "material": "none", "alpha": 0.07,
                 "specular_reflectance": {"type": "rgb", "value": [0.66, 0.665, 0.67]}},
    "palladium": {"type": "roughconductor", "material": "none", "alpha": 0.07,
                  "specular_reflectance": {"type": "rgb", "value": [0.70, 0.68, 0.645]}},
    "gold-satin": {"type": "roughconductor", "material": "none", "alpha": 0.16,
                   "specular_reflectance": {"type": "rgb", "value": [1.0, 0.74, 0.32]}},
    "silver-satin": {"type": "roughconductor", "material": "Ag", "alpha": 0.14},
}


# ---------------------------------------------------------------- the studio light
def studio_env(w=1024, h=512):
    """A warm studio: bright soft boxes overhead and to the sides, darker flags between them so polished metal
    shows edges and depth instead of melting into the background."""
    u = (np.arange(w) + 0.5) / w
    v = (np.arange(h) + 0.5) / h
    U, V = np.meshgrid(u, v)
    theta = V * math.pi            # 0 at the top
    phi = U * 2 * math.pi
    base = np.ones((h, w, 3)) * np.array([0.92, 0.86, 0.78]) * 0.55
    # darker band near the horizon (the far walls), warm floor bounce below
    horizon = np.exp(-((theta - math.pi / 2) / 0.22) ** 2)
    base *= (1 - 0.55 * horizon)[..., None]
    floor = (theta > math.pi / 2)
    base[floor] = base[floor] * 0.9 + np.array([0.95, 0.89, 0.80]) * 0.35

    def box(phi0, theta0, dphi, dtheta, power, tint=(1.0, 0.97, 0.92)):
        m = (np.abs(((phi - phi0 + math.pi) % (2 * math.pi)) - math.pi) < dphi) & (np.abs(theta - theta0) < dtheta)
        soft = np.exp(-(((((phi - phi0 + math.pi) % (2 * math.pi)) - math.pi) / dphi) ** 8 + ((theta - theta0) / dtheta) ** 8))
        return (soft * power)[..., None] * np.array(tint), m

    for args in [(-0.6, 0.38, 0.55, 0.22, 9.0), (2.4, 0.5, 0.35, 0.28, 5.5), (math.pi, 0.15, 3.2, 0.12, 6.0),
                 (0.9, 0.75, 0.18, 0.16, 3.5, (1.0, 0.9, 0.78))]:
        add, _ = box(*args)
        base += add
    # two dark flags (black cards) so edges catch contrast
    for p0 in (1.55, -2.1):
        m = (np.abs(((phi - p0 + math.pi) % (2 * math.pi)) - math.pi) < 0.32) & (theta > 0.55) & (theta < 1.45)
        base[m] *= 0.12
    return base.astype(np.float32)


# ---------------------------------------------------------------- shapes
def rounded_hull(corners, r=0.035, n=26):
    """Convex hull of small spheres at each corner: a solid with softly rounded edges."""
    s = trimesh.creation.icosphere(subdivisions=1, radius=r).vertices
    pts = np.concatenate([c + s for c in corners])
    return trimesh.convex.convex_hull(pts)


def ingot(length=1.6, width=0.78, height=0.36, taper=0.16, r=0.04):
    L, W, H, t = length / 2, width / 2, height, taper
    bottom = [(x, 0, z) for x in (-L, L) for z in (-W, W)]
    top = [(x * (1 - t * 0.9), H, z * (1 - t * 1.4)) for x in (-L, L) for z in (-W, W)]
    m = rounded_hull(np.array(bottom + top, dtype=float) + np.array([0, r, 0]), r)
    return m


def cast_bar(length=1.4, width=0.62, height=0.26, r=0.05):
    L, W = length / 2, width / 2
    pts = [(x, y, z) for x in (-L, L) for y in (0, height) for z in (-W, W)]
    return rounded_hull(np.array(pts, dtype=float) + np.array([0, r, 0]), r)


def upright(m):
    """trimesh lathes around Z; turn the piece so its axis is Y (lying flat on the floor), faces pointing out."""
    m.apply_transform(trimesh.transformations.rotation_matrix(math.radians(-90), [1, 0, 0]))
    m.fix_normals()
    return m


def coin(radius=0.62, thick=0.11, rim=0.06, reeds=150):
    """A struck coin: raised rim, a recessed field, a beaded inner ring and a raised center, and a reeded edge."""
    R, T = radius, thick
    prof = [(0.0, T * 0.90), (R * 0.30, T * 0.90), (R * 0.34, T * 0.76), (R * 0.70, T * 0.74), (R * 0.72, T * 0.84),
            (R * 0.75, T * 0.84), (R * 0.77, T * 0.74), (R - rim, T * 0.74), (R - rim * 0.55, T), (R - 0.012, T),
            (R, T - 0.02), (R, 0.02), (R - 0.012, 0.0), (0.0, 0.0)]
    m = trimesh.creation.revolve(np.array(prof), sections=reeds * 4)
    v = m.vertices
    r = np.hypot(v[:, 0], v[:, 1])
    edge = r > R - 0.004
    ang = np.arctan2(v[:, 1], v[:, 0])
    k = 1 - 0.008 * (np.cos(ang * reeds) > 0)
    v[edge, 0] *= k[edge]
    v[edge, 1] *= k[edge]
    m.vertices = v
    return upright(m)


def ring(R=0.48, band=0.15, thick=0.07):
    # a comfort-fit band: an elliptical section swept around the axis
    a = np.linspace(0, 2 * math.pi, 48, endpoint=False)
    prof = np.stack([R + thick / 2 + (thick / 2) * np.cos(a), band / 2 + (band / 2) * np.sin(a)], 1)
    prof = np.concatenate([prof, prof[:1]])
    return upright(trimesh.creation.revolve(prof, sections=160))


def grain(n=40, seed=3, spread=0.9):
    rng = np.random.default_rng(seed)
    parts = []
    for _ in range(n):
        s = trimesh.creation.icosphere(subdivisions=2, radius=rng.uniform(0.05, 0.09))
        s.vertices *= rng.uniform(0.8, 1.15, 3)
        x, z = rng.normal(0, spread * 0.35, 2)
        s.apply_translation([x, 0.05, z])
        parts.append(s)
    return trimesh.util.concatenate(parts)


def place(mesh, x=0.0, y=0.0, z=0.0, ry=0.0, rx=0.0, rz=0.0, scale=1.0):
    m = mesh.copy()
    m.apply_scale(scale)
    for ang, axis in ((rx, [1, 0, 0]), (rz, [0, 0, 1]), (ry, [0, 1, 0])):
        if ang:
            m.apply_transform(trimesh.transformations.rotation_matrix(math.radians(ang), axis))
    m.apply_translation([x, y, z])
    return m


def stack(items):
    """Drop each piece so it rests on the floor (y=0) or on what is below it."""
    out = []
    for m, metal in items:
        out.append((m, metal))
    return out


# ---------------------------------------------------------------- scenes
def floor_y(mesh):
    return -mesh.bounds[0][1]


def scene_dict(pieces, cam, look, fov, ground=(0.97, 0.90, 0.80), w=1600, h=1000, spp=256):
    d = {
        "type": "scene",
        "integrator": {"type": "path", "max_depth": 10},
        "sensor": {
            "type": "perspective", "fov": fov, "fov_axis": "x",
            "to_world": mi.ScalarTransform4f().look_at(origin=cam, target=look, up=[0, 1, 0]),
            "sampler": {"type": "multijitter", "sample_count": spp},
            "film": {"type": "hdrfilm", "width": w, "height": h, "rfilter": {"type": "gaussian"}},
        },
        "env": {"type": "envmap", "bitmap": mi.Bitmap(studio_env()), "scale": 1.0,
                "to_world": mi.ScalarTransform4f().rotate([0, 1, 0], 25)},
        "floor": {
            "type": "rectangle",
            "to_world": mi.ScalarTransform4f().rotate([1, 0, 0], -90).scale(40),
            "bsdf": {"type": "roughplastic", "distribution": "ggx", "alpha": 0.32,
                     "diffuse_reflectance": {"type": "rgb", "value": list(ground)}},
        },
    }
    for i, (mesh, metal) in enumerate(pieces):
        path = os.path.join(TMP, f"p{i}.ply")
        mesh.export(path)
        d[f"piece{i}"] = {"type": "ply", "filename": path, "face_normals": False, "bsdf": METAL[metal]}
    return d


def tonemap(img, exposure=1.0):
    x = np.clip(np.asarray(img) * exposure, 0, None)
    # a gentle filmic curve that keeps highlights on metal from clipping hard
    a, b, c, d, e = 2.51, 0.03, 2.43, 0.59, 0.14
    y = np.clip((x * (a * x + b)) / (x * (c * x + d) + e), 0, 1)
    # a light warm grade so the set lands on the site's light beige (about #f3ece0)
    y = np.clip(np.power(y, 1 / 2.2) * np.array([1.043, 1.026, 1.0]), 0, 1)
    return (y * 255 + 0.5).astype(np.uint8)


def render(name, pieces, cam, look, fov, w, h, spp, exposure=1.22, sizes=()):
    sc = mi.load_dict(scene_dict(pieces, cam, look, fov, w=w, h=h, spp=spp))
    img = mi.render(sc)
    rgb = tonemap(img, exposure)[..., :3]
    im = Image.fromarray(rgb)
    base = os.path.join(OUT, name)
    im.save(f"{base}-{w}.webp", quality=86, method=6)
    for s in sizes:
        r = im.resize((s, round(s * h / w)), Image.LANCZOS)
        r.save(f"{base}-{s}.webp", quality=84, method=6)
    print("rendered", name, w, h)


def rest(mesh):
    return place(mesh, y=floor_y(mesh))


SCENES = {}


def scene(fn):
    SCENES[fn.__name__.replace("_", "-")] = fn
    return fn


@scene
def hero_home(spp):
    """Gold bars stacked, a silver bar, platinum and silver coins, and a gold ring: every metal, one glance."""
    p = []
    g = rest(ingot())
    p += [(place(g, x=-0.15, z=0.05, ry=-18), "gold"), (place(g, x=1.15, z=-0.55, ry=-24), "gold")]
    h = g.bounds[1][1]
    p += [(place(g, x=0.45, y=h - 0.02, z=-0.25, ry=-21), "gold")]
    p += [(place(rest(cast_bar()), x=-1.55, z=-0.75, ry=12), "silver")]
    c = rest(coin())
    for i in range(4):
        p.append((place(c, x=1.75, y=i * 0.112, z=0.75, ry=i * 31), "silver"))
    p += [(place(c, x=0.95, z=1.15, rx=-0.0), "platinum")]
    r = ring()
    p += [(place(r, x=-1.25, y=r.bounds[1][1] * 0 + 0.0, z=0.95, rx=0), "gold")]
    render("hero-home", p, cam=[0.75, 5.0, 6.3], look=[0.25, 0.15, 0.25], fov=42, w=2000, h=1250, spp=spp,
           sizes=(1600, 1000, 800))


@scene
def hero_home_mobile(spp):
    p = []
    g = rest(ingot())
    h = g.bounds[1][1]
    p += [(place(g, x=0, z=0.3, ry=-16), "gold"), (place(g, x=0.1, y=h - 0.02, z=0.15, ry=-8), "gold")]
    c = rest(coin())
    for i in range(3):
        p.append((place(c, x=0.95, y=i * 0.112, z=1.35, ry=i * 40), "silver"))
    p += [(place(rest(cast_bar()), x=-0.7, z=-0.9, ry=20), "silver")]
    p += [(place(c, x=-0.9, z=1.45), "platinum")]
    render("hero-home-mobile", p, cam=[0.25, 4.5, 5.3], look=[0.1, 0.15, 0.45], fov=40, w=1200, h=900, spp=spp,
           sizes=(800,))


def single(name, pieces, cam=(0.3, 2.4, 4.6), look=(0, 0.25, 0), fov=36, spp=256):
    render(name, pieces, cam=list(cam), look=list(look), fov=fov, w=1280, h=960, spp=spp, sizes=(800,))


@scene
def metal_gold(spp):
    g = rest(ingot(1.3, 0.64, 0.3))
    c = rest(coin(0.5))
    r = ring(0.4, 0.13, 0.06)
    single("metal-gold", [(place(g, x=-0.35, z=-0.1, ry=-20), "gold"), (place(c, x=0.85, z=0.45), "gold"),
                          (place(c, x=0.95, y=0.112, z=0.4, ry=30), "gold"), (place(r, x=-0.55, z=1.05), "gold")], spp=spp)


@scene
def metal_silver(spp):
    b = rest(cast_bar())
    c = rest(coin())
    single("metal-silver", [(place(b, x=-0.4, z=-0.2, ry=14), "silver"),
                            *[(place(c, x=0.85, y=i * 0.112, z=0.55, ry=i * 33), "silver") for i in range(3)]], spp=spp)


@scene
def metal_platinum(spp):
    b = rest(ingot(1.2, 0.58, 0.28))
    r = ring(0.4, 0.13, 0.06)
    single("metal-platinum", [(place(b, x=-0.3, z=-0.1, ry=-30), "platinum"), (place(r, x=0.75, z=0.7), "platinum"),
                              (place(rest(coin(0.45)), x=-0.55, z=1.0), "platinum")], spp=spp)


@scene
def metal_palladium(spp):
    b = rest(cast_bar(1.1, 0.52, 0.22))
    single("metal-palladium", [(place(b, x=-0.25, z=-0.15, ry=-12), "palladium"),
                               (place(b, x=0.15, y=b.bounds[1][1] - 0.01, z=-0.1, ry=8), "palladium"),
                               (place(rest(coin(0.42)), x=0.95, z=0.75), "palladium")], spp=spp)


@scene
def metal_coins(spp):
    c = rest(coin(0.55))
    p = [(place(c, x=-0.6, y=i * 0.112, z=0.0, ry=i * 27), "silver") for i in range(5)]
    p += [(place(c, x=0.55, y=i * 0.112, z=0.2, ry=i * 19), "gold") for i in range(3)]
    p += [(place(c, x=0.1, z=1.0), "silver"), (place(c, x=1.25, z=1.05), "platinum")]
    single("metal-coins", p, spp=spp)


@scene
def metal_jewelry(spp):
    r = ring(0.42, 0.14, 0.065)
    single("metal-jewelry", [(place(r, x=-0.6, z=0.1), "gold"), (place(r, x=0.35, z=-0.25, scale=0.92), "silver"),
                             (place(r, x=0.6, z=0.75, scale=0.85), "platinum")],
           cam=(0.2, 2.6, 4.0), spp=spp)


@scene
def metal_industrial(spp):
    sheet = rest(cast_bar(1.7, 1.1, 0.06, r=0.02))
    single("metal-industrial", [(place(sheet, x=-0.2, z=-0.35, ry=8), "silver-satin"),
                                (place(rest(grain(48)), x=0.55, z=0.75), "silver"),
                                (place(rest(cast_bar(0.7, 0.32, 0.18)), x=-0.85, z=0.75, ry=-25), "silver-satin")], spp=spp)


@scene
def metal_bars(spp):
    g = rest(ingot(1.3, 0.62, 0.3))
    h = g.bounds[1][1]
    p = [(place(g, x=-0.66, z=0, ry=0), "silver"), (place(g, x=0.66, z=0, ry=0), "silver"),
         (place(g, x=0, y=h - 0.02, z=0, ry=0), "silver"), (place(g, x=0.1, z=1.05, ry=-10), "gold")]
    single("metal-bars", p, spp=spp)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--spp", type=int, default=256)
    ap.add_argument("--only", nargs="*")
    a = ap.parse_args()
    for name, fn in SCENES.items():
        if a.only and name not in a.only:
            continue
        fn(a.spp)


if __name__ == "__main__":
    main()
