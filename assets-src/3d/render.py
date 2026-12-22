"""AG Refining metal pieces: modelled, lit and rendered from scratch in Blender (Cycles).

  python render.py OUT [--frames 48] [--size 384] [--samples 24] [--only gold-ring silver-bar ...]

Needs the bpy wheel (Blender as a Python module). Every shape is generated here, no imported models. Loose pieces are
poured with rigid-body physics so they rest the way real metal does. OUT/<metal>-<form>/000.png ... are RGBA.
"""
import bpy, math, os, random, sys, argparse
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

METALS = {  # linear base colour, roughness
    "gold": ((1.0, 0.645, 0.225), .10),
    "silver": ((.97, .96, .935), .09),
    "platinum": ((.60, .60, .615), .12),
    "palladium": ((.52, .495, .47), .14),
}
FORMS = {
    "gold": ["ring", "chain", "earrings", "crown", "scrap", "grain"],
    "silver": ["flatware", "ring", "bar", "coil", "scrap", "grain"],
    "platinum": ["ring", "bar", "coil", "scrap", "grain"],
    "palladium": ["ring", "bar", "crown", "coil", "scrap", "grain"],
}
FONT = os.environ.get("AG_FONT", "")
TAU = math.tau


# ---------- mesh helpers ----------
def mesh(name, verts, faces, smooth=True):
    m = bpy.data.meshes.new(name)
    m.from_pydata([tuple(map(float, v)) for v in verts], [], [tuple(map(int, f)) for f in faces])
    m.validate(); m.update()
    if smooth:
        m.polygons.foreach_set("use_smooth", [True] * len(m.polygons))
    o = bpy.data.objects.new(name, m)
    bpy.context.scene.collection.objects.link(o)
    return o


def grid(rows, close_u=False, close_v=True, caps=False):
    """rows: [n][m] points. v runs along a row."""
    rows = np.asarray(rows, float); n, k = rows.shape[:2]
    verts = list(rows.reshape(-1, 3)); faces = []
    for i in range(n if close_u else n - 1):
        for j in range(k if close_v else k - 1):
            a, b = i * k + j, i * k + (j + 1) % k
            c, d = ((i + 1) % n) * k + (j + 1) % k, ((i + 1) % n) * k + j
            faces.append((a, b, c, d))
    if caps:
        for i, flip in ((0, True), (n - 1, False)):
            c = len(verts); verts.append(rows[i].mean(0))
            for j in range(k):
                a, b = i * k + j, i * k + (j + 1) % k
                faces.append((b, a, c) if flip else (a, b, c))
    return verts, faces


def tube(path, radius, closed=False, seg=14, name="tube"):
    p = np.asarray(path, float); n = len(p)
    t = (np.roll(p, -1, 0) - np.roll(p, 1, 0)) if closed else np.gradient(p, axis=0)
    t /= np.linalg.norm(t, axis=1)[:, None]
    up = np.array([0, 0, 1.0]) if abs(t[0][2]) < .9 else np.array([1.0, 0, 0])
    nrm = np.cross(t[0], up); nrm /= np.linalg.norm(nrm)
    ns = []
    for i in range(n):
        nrm = nrm - t[i] * nrm.dot(t[i]); nrm /= np.linalg.norm(nrm); ns.append(nrm)
    r = np.broadcast_to(np.asarray(radius(np.linspace(0, 1, n)) if callable(radius) else radius, float), (n,))
    a = np.linspace(0, TAU, seg, endpoint=False)
    rows = [p[i] + r[i] * (np.cos(a)[:, None] * ns[i] + np.sin(a)[:, None] * np.cross(t[i], ns[i])) for i in range(n)]
    v, f = grid(rows, close_u=closed, caps=not closed)
    return mesh(name, v, f)


def band(R, w, t, arc=TAU, seg=160, name="band"):
    """Comfort-fit band: softly domed outside, gently curved inside, axis along z."""
    a = np.linspace(0, TAU, 44, endpoint=False)
    c, s = np.cos(a), np.sin(a)
    sup = lambda x, e: np.sign(x) * np.abs(x) ** e
    pr = np.where(c > 0, sup(c, .8) * t * .62, sup(c, .45) * t * .38); pz = sup(s, .55) * w / 2
    th = np.linspace(0, arc, seg, endpoint=arc < TAU)
    rows = [np.stack([(R + pr) * math.cos(x), (R + pr) * math.sin(x), pz], 1) for x in th]
    v, f = grid(rows, close_u=arc >= TAU, caps=arc < TAU)
    return mesh(name, v, f)


def link(L, W, r, squash=1.0):
    s = np.linspace(0, TAU, 40, endpoint=False)
    e = .75
    p = np.stack([np.sign(np.cos(s)) * np.abs(np.cos(s)) ** e * L / 2, np.sign(np.sin(s)) * np.abs(np.sin(s)) ** e * W / 2, 0 * s], 1)
    o = tube(p, r, closed=True, seg=12, name="link")
    o.data.transform(Matrix.Diagonal((1, 1, squash, 1)))
    return o


def bevel(o, w, seg=4):
    m = o.modifiers.new("bevel", "BEVEL"); m.width = w; m.segments = seg; m.limit_method = "ANGLE"; m.angle_limit = math.radians(25)
    return o


# ---------- physics ----------
CACHE = {}                                                    # a pile settles once; every metal reuses it


def settle(objs, key, frames=150, shape="CONVEX_HULL", friction=.8, wall=None):
    if key in CACHE:
        for o, m in zip(objs, CACHE[key]): o.matrix_world = Matrix(m)
        return objs
    sc = bpy.context.scene; fine = {o: o.data for o in objs}; low = {}
    for o in objs:                                            # simulate light stand-ins, render the full shapes
        if o.data.name not in low:
            d = o.modifiers.new("d", "DECIMATE"); d.ratio = min(1, 260 / max(1, len(o.data.polygons) * 2)); bpy.context.view_layer.update()
            low[o.data.name] = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); o.modifiers.remove(d)
    for o in objs: o.data = low[o.data.name]
    if sc.rigidbody_world is None:
        bpy.ops.rigidbody.world_add()
    sc.rigidbody_world.substeps_per_frame = 20; sc.rigidbody_world.solver_iterations = 20
    extra = [mesh("floor", [(-6, -6, 0), (6, -6, 0), (6, 6, 0), (-6, 6, 0)], [(0, 1, 2, 3)], False)]
    if wall:
        a = np.linspace(0, TAU, 40, endpoint=False)
        extra.append(mesh("wall", *grid([np.stack([wall * np.cos(a), wall * np.sin(a), 0 * a + z], 1) for z in (-.1, 7)]), False))
    for o in objs + extra:
        bpy.ops.object.select_all(action="DESELECT"); o.select_set(True); bpy.context.view_layer.objects.active = o
        bpy.ops.rigidbody.object_add(type="ACTIVE" if o in objs else "PASSIVE")
        b = o.rigid_body; b.collision_shape = shape if o in objs else "MESH"; b.friction = friction; b.restitution = .05
        b.use_margin = True; b.collision_margin = .002; b.linear_damping = .2; b.angular_damping = .85
    sc.rigidbody_world.point_cache.frame_end = frames
    for f in range(1, frames + 1):
        sc.frame_set(f)
    dg = bpy.context.evaluated_depsgraph_get()
    final = {o: o.evaluated_get(dg).matrix_world.copy() for o in objs}
    bpy.ops.rigidbody.world_remove(); sc.frame_set(1)
    for o in objs + extra:
        if o.rigid_body:
            with bpy.context.temp_override(object=o, active_object=o, selected_objects=[o]):
                bpy.ops.rigidbody.object_remove()
    for o, m in final.items():
        o.data = fine[o]; o.matrix_world = m
    CACHE[key] = [[list(row) for row in final[o]] for o in objs]
    for o in extra:
        bpy.data.objects.remove(o)
    return objs


def pile(objs, key, wall):
    settle(objs, key + "-pour", 170, friction=.6, wall=wall)
    settle(objs, key + "-rest", 90, friction=1.6)
    keep = [o for o in objs if o.matrix_world.translation.xy.length < 1.12 and -.05 < o.matrix_world.translation.z < 1.1]
    for o in set(objs) - set(keep): bpy.data.objects.remove(o)
    return keep


def place(o, loc=(0, 0, 0), rot=(0, 0, 0)):
    o.location = loc; o.rotation_euler = rot
    return o


# ---------- the pieces ----------
def ring(_):
    """Two bands: a slim one lying flat, a wider one leaning on it. Slide the second in until they touch."""
    lo = place(band(.60, .17, .10), (0, 0, .085)); hi = band(.64, .27, .12); tilt = math.radians(52)
    def at(x):
        m = Matrix.Translation((x, 0, 0)) @ Matrix.Rotation(tilt, 4, "Y")
        z = min((m @ v.co).z for v in hi.data.vertices)
        return Matrix.Translation((0, 0, -z)) @ m
    bpy.context.view_layer.update()
    tree = lambda o, m: BVHTree.FromPolygons([m @ v.co for v in o.data.vertices], [tuple(q.vertices) for q in o.data.polygons])
    base = tree(lo, lo.matrix_world); x = 1.4
    while not base.overlap(tree(hi, at(x - .01))) and x > .1: x -= .01
    hi.matrix_world = at(x)
    return [lo, hi]


def chain(_):
    out = []; turns = 2.05
    s = np.linspace(0, 1, 4000); th = s * turns * TAU
    r = .36 + .62 * s + .035 * np.sin(3 * th + .6)
    p = np.stack([r * np.cos(th), r * np.sin(th) * .92, 0 * s], 1)
    d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
    pitch = .118; n = int(d[-1] / pitch)
    base = link(.215, .165, .031); 
    for i in range(n):
        q = np.array([np.interp(i * pitch, d, p[:, k]) for k in range(3)]); q2 = np.array([np.interp(i * pitch + .02, d, p[:, k]) for k in range(3)])
        yaw = math.atan2(q2[1] - q[1], q2[0] - q[0])
        o = base if i == 0 else base.copy()
        if i: bpy.context.scene.collection.objects.link(o)
        o.matrix_world = Matrix.Translation((q[0], q[1], .085)) @ Matrix.Rotation(yaw, 4, "Z") @ Matrix.Rotation(math.radians(42 if i % 2 else -42), 4, "X")
        out.append(o)
    # The end ring hangs through the last link, rolled the other way like every link before it.
    end = tube([(math.cos(a) * .1, math.sin(a) * .1, 0) for a in np.linspace(0, TAU, 40, endpoint=False)], .024, True)
    end.matrix_world = Matrix.Translation((q[0], q[1], .092)) @ Matrix.Rotation(yaw, 4, "Z") @ Matrix.Translation((.148, 0, 0)) @ Matrix.Rotation(math.radians(42 if n % 2 else -42), 4, "X")
    out.append(end)
    return out


def earrings(_):
    out = []
    for x, yaw in ((-.52, .55), (.5, .15)):
        a = np.linspace(-.5 * math.pi, 1.5 * math.pi, 180, endpoint=False)
        p = np.stack([.60 * np.cos(a), 0 * a, .60 * np.sin(a)], 1)
        o = tube(p, lambda s: .032 + .105 * (np.cos(s * TAU) * .5 + .5) ** 1.3, closed=True, seg=28)
        out.append(place(o, (x, .1 if x < 0 else -.12, .60 + .137), (0, 0, yaw)))
    return out


def crown(_):
    k = 220; th = np.linspace(0, TAU, k, endpoint=False); c, s = np.cos(th), np.sin(th)
    n = 3.0; rr = (np.abs(c / .86) ** n + np.abs(s / .78) ** n) ** (-1 / n)
    rr = rr * (1 - .035 * np.exp(-(np.sin(th * 2) / .22) ** 2) * (np.abs(s) > .7))
    def top(x, y):
        z = 0 * x
        for cx, cy, h, sg in ((-.40, -.36, .36, .27), (.38, -.36, .33, .26), (-.40, .36, .31, .28), (.38, .36, .28, .27)):
            z = z + h * np.exp(-((x - cx) ** 2 + (y - cy) ** 2) / (2 * sg ** 2))
        z = z - .10 * np.exp(-(y / .055) ** 2) * np.exp(-(x / .42) ** 4) - .08 * np.exp(-((x + .03) / .05) ** 2) * np.exp(-(y / .5) ** 4)
        return z - .12 * np.exp(-(x * x + y * y) / .10)
    rows = []
    for t in np.linspace(0, 1, 60):                         # wall, inner lip to contour to shoulder
        sc = .84 + .16 * math.sin(min(1, t * 1.7) * math.pi / 2) - .16 * max(0, t - .5) ** 1.6
        rows.append(np.stack([rr * c * sc, rr * s * sc, .03 * np.cos(2 * th) * (1 - t) + .92 * t + 0 * c], 1))
    last = rows[-1]; edge = np.hypot(last[:, 0], last[:, 1]); zt = top(last[:, 0], last[:, 1])
    for q in np.linspace(0, 1, 70)[1:]:                     # over the shoulder and into the chewing surface
        rad = edge * (1 - q) ; x, y = rad * c, rad * s
        blend = 1 - (1 - min(1, q / .34)) ** 2.2
        rows.append(np.stack([x, y, .92 + .06 * blend + top(x, y) * blend], 1))
    inner = [np.stack([rr * c * .78, rr * s * .78, .03 * np.cos(2 * th) + z], 1) for z in (.55, 0)]
    v, f = grid(inner + rows)
    o = mesh("crown", v, f); m = o.modifiers.new("s", "SMOOTH"); m.iterations = 3; m.factor = .4
    w = bpy.context.view_layer; w.update()
    return [place(o, (0, 0, .03), (0, 0, .5))]


def blade(L, width, spine, thick, cup, n=170, k=40, x0=0.0):
    """A flat, cupped length of metal: width, height and thickness vary along it."""
    t = (1 - np.cos(np.linspace(0, math.pi, n))) / 2 * .5 + np.linspace(0, 1, n) * .5; t = t + .0 * t; a = np.linspace(0, TAU, k, endpoint=False); rows = []
    for q in t:
        u = np.sign(np.cos(a)) * np.abs(np.cos(a)) ** .8; e = np.sin(a)
        w = width(q); th_ = thick(q)
        rows.append(np.stack([x0 + u * w, 0 * a + (q - .5) * L, spine(q) + cup(q) * u ** 2 + e * th_], 1))
    v, f = grid(rows, caps=True)
    return mesh("blade", v, f)


def smooth(a, b, x):
    x = min(1, max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x)


def flatware(_):
    end = lambda q: math.sqrt(max(0, 1 - (1 - min(1, q / .045)) ** 2))
    handle = lambda q: (.105 - .068 * smooth(.02, .40, q)) * end(q) + .0005
    # Spoon
    def sw(q):
        if q < .62: return handle(q)
        b = min(1, (q - .62) / .38); egg = .245 * math.sqrt(max(0, 1 - (2 * b ** .80 - 1) ** 2))
        k = smooth(.0, .22, b); return handle(.62) * (1 - k) + egg * k + .0008 if b < 1 else .0008
    sdepth = lambda q: .115 * math.sin(math.pi * min(1, max(0, (q - .62) / .38)) ** .85)
    arch = lambda q: .05 + .085 * math.sin(math.pi * min(1, q / .66)) ** 1.0
    spoon = blade(2.35, sw, lambda q: arch(q) - sdepth(q) * .55 + .05 * smooth(.6, .7, q), lambda q: .021 - .007 * smooth(.6, .75, q), lambda q: sdepth(q), n=260)
    # Fork: the head runs into four tines
    hw = lambda q: max(handle(min(.6, q * .76)), .037 + (.172 - .037) * smooth(.76, .95, q))
    curve = lambda y: .05 + .085 * math.sin(math.pi * min(1, max(0, y) / .66)) + .13 * max(0, y - .66) * 1.0 - .9 * max(0, y - .74) ** 2 * 1.2
    head = blade(2.35 * .76, hw, lambda q: curve(q * .76), lambda q: .021, lambda q: .02 * smooth(.8, 1, q), n=220)
    head.data.transform(Matrix.Translation((0, -.12 * 2.35, 0)))
    tines = []
    for i in range(4):
        x = (i - 1.5) * .090
        o = blade(2.35 * .29, lambda q: (.027 + .020 * (1 - smooth(0, .22, q))) * math.sqrt(max(0, 1 - max(0, (q - .93) / .07) ** 2)) + .0005,
                  lambda q: curve(.71 + .29 * q), lambda q: .0205 * (1 - .25 * smooth(.2, 1, q)), lambda q: 0, n=80, k=20, x0=x)
        o.data.transform(Matrix.Translation((0, 2.35 * .355, 0))); tines.append(o)
    out = []
    for group, x, yaw in (([spoon], .29, -.13), ([head] + tines, -.29, .13)):
        for o in group:
            o.matrix_world = Matrix.Translation((x, 0, .0)) @ Matrix.Rotation(yaw, 4, "Z"); out.append(o)
    return out


def text(body, size, loc, depth):
    cu = bpy.data.curves.new("t", "FONT"); cu.body = body; cu.size = size; cu.align_x = "CENTER"; cu.align_y = "CENTER"; cu.extrude = depth
    cu.space_character = 1.12
    if FONT: cu.font = bpy.data.fonts.load(FONT, check_existing=True)
    o = bpy.data.objects.new("t", cu); bpy.context.scene.collection.objects.link(o); o.location = loc
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    t = bpy.data.objects.new("tm", me); bpy.context.scene.collection.objects.link(t); t.matrix_world = o.matrix_world.copy(); bpy.data.objects.remove(o)
    return t


def ingot(L, W, H, draft, words):
    x, y = L / 2, W / 2; X, Y = x - draft, y - draft
    # Cast upside down in the mould: wide at the foot, drawn in towards the stamped face.
    o = mesh("bar", [(-x, -y, 0), (x, -y, 0), (x, y, 0), (-x, y, 0), (-X, -Y, H), (X, -Y, H), (X, Y, H), (-X, Y, H)],
             [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], False)
    bevel(o, .045, 6); o.data.materials.append(bpy.data.materials["bar"])
    for body, size, dy in words:
        t = text(body, size, (0, dy, H), .03)
        b = o.modifiers.new("cut", "BOOLEAN"); b.operation = "DIFFERENCE"; b.object = t; b.solver = "EXACT"; b.material_mode = "TRANSFER"; t.data.materials.append(bpy.data.materials["stamp"])
        t["cutter"] = True
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    o.modifiers.clear(); o.data = me
    for t in [q for q in bpy.data.objects if q.get("cutter")]: bpy.data.objects.remove(t)
    w = o.modifiers.new("b2", "BEVEL"); w.width = .004; w.segments = 2; w.limit_method = "ANGLE"; w.angle_limit = math.radians(50)
    return o


def bar(metal):
    bpy.data.materials.new("bar"); st = bpy.data.materials.new("stamp"); st.use_nodes = True; b = st.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*[c * .16 for c in METALS[metal][0]], 1); b.inputs["Metallic"].default_value = 1; b.inputs["Roughness"].default_value = .5
    name = metal.upper()
    a = ingot(1.95, .92, .40, .10, [(name, .25 if len(name) < 8 else .205, .11), ("999", .17, -.18)])
    return [place(a, (0, 0, 0), (0, 0, .0))]


def coil(_):
    rnd = random.Random(4); out = []; loops = 15; pts = []
    a = np.linspace(0, loops * TAU, loops * 90)
    ph = [rnd.uniform(0, TAU) for _ in range(5)]
    q = a / TAU
    R = .80 + .085 * np.sin(q * 2.39 + ph[0]) + .02 * np.sin(a * 2 + ph[1])
    z = .165 + .10 * np.sin(q * 3.71 + ph[2]) + .012 * np.sin(a * 3 + ph[3])
    pts = np.stack([R * np.cos(a), R * np.sin(a), z], 1)
    out.append(tube(pts, .036, seg=12))
    for an in (.5, .5 + TAU / 3, .5 + 2 * TAU / 3):          # three wraps hold the coil together
        w = np.linspace(0, 3.2 * TAU, 180)
        rr = .80 + .148 * np.cos(w); zz = .17 + .152 * np.sin(w); th = an + (w / (3.2 * TAU) - .5) * .13
        out.append(tube(np.stack([rr * np.cos(th), rr * np.sin(th), zz], 1), .020, seg=10))
    return out


def scrap(_):
    rnd = random.Random(11); o = []
    def drop(x): 
        i = len(o); place(x, (rnd.uniform(-.40, .40), rnd.uniform(-.40, .40), .15 + i * .20), (rnd.uniform(-.35, .35), rnd.uniform(-.35, .35), rnd.uniform(0, TAU))); o.append(x)
    for L, w in ((.9, .17), (.75, .24), (.62, .13), (.8, .11), (.5, .28), (.55, .2), (.7, .15), (.45, .22), (.6, .12), (.52, .17)):   # sheet offcuts, curled
        n = 30; t = np.linspace(-.5, .5, n); curl = rnd.uniform(.12, .5); rows = []
        for q in t:
            y = np.array([-w / 2, w / 2, w / 2, -w / 2]); z = np.array([-.013, -.013, .013, .013])
            rows.append(np.stack([0 * y + q * L, y * (1 + .25 * q), z + curl * q * q], 1))
        x = mesh("strip", *grid(rows, caps=True), False); bevel(x, .006, 2); drop(x)
    drop(band(.40, .17, .085, arc=TAU * .88)); drop(band(.36, .10, .07)); drop(band(.42, .22, .075, arc=TAU * .55)); drop(band(.33, .13, .08, arc=TAU * .93))
    for _ in range(8): drop(link(.30, .21, .036))
    for L in (.8, .65, .9):
        t = np.linspace(0, 1, 60); drop(tube(np.stack([L * (t - .5), .10 * np.sin(t * 5 + L), .07 * np.cos(t * 4)], 1), .024))
    for r in (.17, .13, .2, .15, .11):
        a = np.linspace(0, TAU, 60, endpoint=False)
        x = mesh("disc", *grid([np.stack([r * np.cos(a), r * np.sin(a), 0 * a + z], 1) for z in (-.018, .018)], caps=True), False); bevel(x, .008, 3); drop(x)
    bpy.context.view_layer.update()
    rnd.shuffle(o)
    for i, x in enumerate(o): x.location = (rnd.uniform(-.4, .4), rnd.uniform(-.4, .4), .12 + i * .13)
    return pile(o, "scrap", .82)


def grain(_):
    rnd = random.Random(7); o = []; protos = []
    for i in range(12):                                       # casting grain: drops of metal frozen in water
        bpy.ops.mesh.primitive_uv_sphere_add(segments=36, ring_count=24, radius=1); x = bpy.context.object
        sx, sy, sz = rnd.uniform(.85, 1.35), rnd.uniform(.8, 1.05), rnd.uniform(.5, .8); tail = rnd.choice([0, 0, .5, .8]); dim = rnd.uniform(.1, .45); p1, p2 = rnd.uniform(0, 6), rnd.uniform(0, 6)
        for v in x.data.vertices:
            c = v.co; wob = 1 + .07 * math.sin(3 * c.x + p1) * math.cos(2.5 * c.y + p2) + .05 * math.sin(4 * c.z + p2)
            d = dim * math.exp(-((c.x + .1) ** 2 + c.y ** 2) / .18) * (c.z > 0) * c.z
            v.co = Vector((c.x * sx * wob + tail * max(0, c.x) ** 5, c.y * sy * wob * (1 - .35 * tail * max(0, c.x)), (c.z - d) * sz * wob))
        x.data.polygons.foreach_set("use_smooth", [True] * len(x.data.polygons)); protos.append(x.data); bpy.data.objects.remove(x)
    for i in range(150):
        me = protos[i % 12]; x = bpy.data.objects.new("g", me); bpy.context.scene.collection.objects.link(x)
        r = rnd.uniform(.085, .165); a = rnd.uniform(0, TAU); q = .5 * math.sqrt(rnd.random())
        x.scale = (r,) * 3; place(x, (q * math.cos(a), q * math.sin(a), .15 + i * .06), [rnd.uniform(0, TAU) for _ in range(3)]); o.append(x)
    bpy.context.view_layer.update()
    return pile(o, "grain", .80)


PIECES = dict(ring=ring, chain=chain, earrings=earrings, crown=crown, flatware=flatware, bar=bar, coil=coil, scrap=scrap, grain=grain)
# framing per form: camera pitch in degrees, how much of the frame the piece fills
VIEW = dict(ring=(24, .82), chain=(42, .94), earrings=(14, .90), crown=(33, .74), flatware=(52, .96), bar=(30, .94), coil=(36, .94), scrap=(38, .92), grain=(32, .92))
FINISH = dict(bar=.05, scrap=.07, grain=.03, crown=.0, coil=.05)


def metal_material(metal, extra=0.0):
    col, rough = METALS[metal]; m = bpy.data.materials.new(metal); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes["Principled BSDF"]; b.inputs["Base Color"].default_value = (*col, 1); b.inputs["Metallic"].default_value = 1
    tc = nt.nodes.new("ShaderNodeTexCoord")
    n = nt.nodes.new("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = 5; n.inputs["Detail"].default_value = 6
    mr = nt.nodes.new("ShaderNodeMapRange"); mr.inputs["To Min"].default_value = max(.05, rough + extra - .05); mr.inputs["To Max"].default_value = rough + extra + .09
    f = nt.nodes.new("ShaderNodeTexNoise"); f.inputs["Scale"].default_value = 42; f.inputs["Detail"].default_value = 3
    bp = nt.nodes.new("ShaderNodeBump"); bp.inputs["Strength"].default_value = .035 + extra * .7; bp.inputs["Distance"].default_value = .012
    L = nt.links.new
    L(tc.outputs["Object"], n.inputs["Vector"]); L(tc.outputs["Object"], f.inputs["Vector"]); L(n.outputs[0], mr.inputs["Value"]); L(mr.outputs[0], b.inputs["Roughness"])
    L(f.outputs[0], bp.inputs["Height"]); L(bp.outputs["Normal"], b.inputs["Normal"])
    return m


def softbox(loc, target, w, h, power, warm=(1, 1, 1), falloff=True):
    """A studio softbox: brightest in the middle so polished metal gets a gradient, never a flat white patch."""
    o = mesh("box", [(-w / 2, -h / 2, 0), (w / 2, -h / 2, 0), (w / 2, h / 2, 0), (-w / 2, h / 2, 0)], [(0, 1, 2, 3)], False)
    uv = o.data.uv_layers.new(); [setattr(uv.data[i], "uv", c) for i, c in enumerate(((0, 0), (1, 0), (1, 1), (0, 1)))]
    d = Vector(target) - Vector(loc); o.matrix_world = Matrix.Translation(loc) @ d.to_track_quat("Z", "Y").to_matrix().to_4x4()
    m = bpy.data.materials.new("box"); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial"); em = nt.nodes.new("ShaderNodeEmission"); em.inputs[0].default_value = (*warm, 1)
    if falloff:
        tc = nt.nodes.new("ShaderNodeTexCoord"); mp = nt.nodes.new("ShaderNodeMapping"); mp.inputs["Location"].default_value = (-1, -1, 0); mp.inputs["Scale"].default_value = (2, 2, 1)
        g = nt.nodes.new("ShaderNodeTexGradient"); g.gradient_type = "QUADRATIC_SPHERE"; r = nt.nodes.new("ShaderNodeMapRange"); r.inputs["To Min"].default_value = power * .10; r.inputs["To Max"].default_value = power * 1.5
        nt.links.new(tc.outputs["UV"], mp.inputs[0]); nt.links.new(mp.outputs[0], g.inputs[0]); nt.links.new(g.outputs[1], r.inputs[0]); nt.links.new(r.outputs[0], em.inputs[1])
    else: em.inputs[1].default_value = power
    nt.links.new(em.outputs[0], out.inputs[0]); o.data.materials.append(m); o.visible_camera = False; o.visible_shadow = False; o.visible_diffuse = loc[2] > 0
    return o


def studio(samples, size, floor=True):
    sc = bpy.context.scene; sc.render.engine = "CYCLES"; c = sc.cycles
    c.device = "CPU"; c.samples = samples; c.use_adaptive_sampling = True; c.adaptive_threshold = .05; c.adaptive_min_samples = 8; c.use_denoising = True; c.denoiser = "OPENIMAGEDENOISE"
    c.max_bounces = 5; c.glossy_bounces = 4; c.sample_clamp_indirect = 4; c.seed = 3
    sc.render.film_transparent = True; sc.render.resolution_x, sc.render.resolution_y = size; sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = "PNG"; sc.render.image_settings.color_mode = "RGBA"; sc.render.use_persistent_data = True
    sc.view_settings.view_transform = "AgX"; sc.view_settings.look = "AgX - Medium High Contrast"; sc.view_settings.exposure = .25
    # Surroundings: pale overhead, a clear dark band at the horizon, soft light from below. Polished metal is all reflection.
    w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True; nt = w.node_tree; bg = nt.nodes["Background"]
    tc = nt.nodes.new("ShaderNodeTexCoord"); sx = nt.nodes.new("ShaderNodeSeparateXYZ"); mr = nt.nodes.new("ShaderNodeMapRange"); mr.inputs["From Min"].default_value = -1
    cr = nt.nodes.new("ShaderNodeValToRGB"); e = cr.color_ramp.elements
    e[0].position = 0; e[0].color = (.34, .33, .32, 1); e[1].position = 1; e[1].color = (.50, .52, .56, 1)
    for pos, v in ((.20, .24), (.34, .09), (.47, .035), (.56, .02), (.72, .16)): k = e.new(pos); k.color = (v, v * 1.02, v * 1.08, 1)
    L = nt.links.new; L(tc.outputs["Generated"], sx.inputs[0]); L(sx.outputs[2], mr.inputs[0]); L(mr.outputs[0], cr.inputs[0]); L(cr.outputs[0], bg.inputs[0])
    bg.inputs[1].default_value = 1.0
    softbox((-1.0, 2.8, 5.0), (0, 0, .3), 5.0, 3.0, 7.0)                             # overhead key, behind
    softbox((-4.8, -2.2, 2.4), (0, 0, .4), 1.7, 4.6, 8.0, (1, .97, .92))             # strip, front left
    softbox((4.8, -1.2, 2.0), (0, 0, .4), 1.1, 4.4, 7.0, (.92, .96, 1))              # strip, front right
    softbox((.9, -5.6, 3.0), (0, 0, .3), 2.2, 1.6, 3.4)                              # front fill
    under = [softbox((-3.4, -4.2, -1.9), (0, 0, .3), 1.5, 4.2, 4.2, (1, .97, .92)), softbox((3.6, -3.2, -2.2), (0, 0, .3), .8, 4.0, 3.0, (.93, .96, 1))]
    for o in under: o.data.materials[0].cycles.emission_sampling = "NONE"
    if floor:
        f = mesh("ground", [(-9, -9, 0), (9, -9, 0), (9, 9, 0), (-9, 9, 0)], [(0, 1, 2, 3)], False); f.is_shadow_catcher = True; f.visible_glossy = False
        m = bpy.data.materials.new("navy"); m.use_nodes = True; b = m.node_tree.nodes["Principled BSDF"]; b.inputs["Base Color"].default_value = (.010, .022, .045, 1); b.inputs["Roughness"].default_value = .6
        f.data.materials.append(m)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system = "NONE"


def build(metal, form):
    objs = PIECES[form](metal); mat = metal_material(metal, FINISH.get(form, 0))
    seen = set()
    for o in objs:
        if o.data.name in seen: continue
        seen.add(o.data.name)
        if len(o.data.materials) > 1:                         # the bar keeps its stamped letters
            o.data.materials[0] = mat; continue
        o.data.materials.clear(); o.data.materials.append(mat)
    bpy.context.view_layer.update()
    return objs


def bounds(objs):
    pts = []
    for o in objs:
        v = np.empty(len(o.data.vertices) * 3); o.data.vertices.foreach_get("co", v); v = v.reshape(-1, 3)
        m = np.array(o.matrix_world); pts.append(v @ m[:3, :3].T + m[:3, 3])
    return np.concatenate(pts)


def camera(loc, target, lens=85):
    cam = bpy.data.cameras.new("c"); cam.lens = lens; o = bpy.data.objects.new("c", cam); bpy.context.scene.collection.objects.link(o)
    o.location = loc; o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler(); bpy.context.scene.camera = o
    return o


def turntable(metal, form, out, frames, size, samples, total=48):
    reset(); objs = build(metal, form); studio(samples, (size, size)); sc = bpy.context.scene
    p = bounds(objs); mid = (p.min(0) + p.max(0)) / 2; p = p - [mid[0], mid[1], 0]
    root = bpy.data.objects.new("root", None); sc.collection.objects.link(root)
    for o in objs:
        o.matrix_world = Matrix.Translation((-mid[0], -mid[1], 0)) @ o.matrix_world
    bpy.context.view_layer.update()
    for o in objs:
        w = o.matrix_world.copy(); o.parent = root; o.matrix_world = w
    # Fit the widest turn, so the piece never leaves the frame or changes size.
    pitch, fill = VIEW[form]; a = math.radians(pitch); R = np.hypot(p[:, 0], p[:, 1]); z = p[:, 2]
    up = np.concatenate([z * math.cos(a) + R * math.sin(a), z * math.cos(a) - R * math.sin(a)]); hi, lo = up.max(), up.min()
    half = max(R.max(), (hi - lo) / 2) / fill; cy = (hi + lo) / 2
    dist = 85 / 36 * 2 * half * 1.04; tgt = np.array([0, 0, 0]) + cy * np.array([0, math.sin(a), math.cos(a)])
    camera(tuple(tgt + dist * np.array([0, -math.cos(a), math.sin(a)])), tuple(tgt))
    folder = os.path.join(out, f"{metal}-{form}"); os.makedirs(folder, exist_ok=True)
    for i in frames:
        f = os.path.join(folder, f"{i:03d}.png")
        if os.path.exists(f): continue
        root.rotation_euler[2] = -i * TAU / total + math.radians({"flatware": 20, "bar": -24, "ring": 0, "earrings": 0}.get(form, 0)); sc.render.filepath = f
        bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("out"); ap.add_argument("--frames", type=int, default=48); ap.add_argument("--first", action="store_true")
    ap.add_argument("--size", type=int, default=384); ap.add_argument("--samples", type=int, default=24); ap.add_argument("--only", nargs="*")
    q = ap.parse_args(sys.argv[1:])
    for metal, forms in FORMS.items():
        for form in forms:
            if q.only and f"{metal}-{form}" not in q.only: continue
            turntable(metal, form, os.path.abspath(q.out), [0] if q.first else range(q.frames), q.size, q.samples, q.frames)
            print("done", metal, form, flush=True)
