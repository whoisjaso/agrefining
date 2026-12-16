"""Blender 4.3: blender -b -P assets-src/3d/render.py -- /tmp/frames [subject ...]"""
import bpy as b, numpy as np, sys, random
from math import *
from pathlib import Path
from mathutils import Vector

args = sys.argv[sys.argv.index('--')+1:]
out = Path(args[0])
out.mkdir(exist_ok=True, parents=True)
b.ops.wm.read_factory_settings(use_empty=True)
s = b.context.scene
s.render.engine = 'CYCLES'
s.cycles.samples = 5
s.cycles.max_bounces = 3
s.cycles.use_denoising = False
s.cycles.use_adaptive_sampling = False
s.render.resolution_x = s.render.resolution_y = 360
s.render.film_transparent = True
s.render.use_persistent_data = True
s.view_settings.view_transform = 'AgX'
s.view_settings.look = 'AgX - Medium High Contrast'
s.world = b.data.worlds.new('Softboxes')
s.world.use_nodes = True
tree = s.world.node_tree
env = tree.nodes.new('ShaderNodeTexEnvironment')
env.image = b.data.images.new('Studio',1024,512,float_buffer=True)
y,x = np.mgrid[-1:1:512j,-pi:pi:1024j]
light = .024 + .34*(y+.4)**2 + .24*np.exp(-((y+.45)/.24)**2)
for a,h,w,l,p in [(-2,.26,.35,.49,5),(.5,.35,.6,.36,3),(2.2,.14,.12,.6,7),(-.5,-.25,.13,.28,2),(-2.9,.6,.2,.4,3)]:
    light += p*np.exp(-((x-a)/w)**6-((y-h)/l)**6)
env.image.pixels.foreach_set(np.stack([light]*3+[np.ones_like(x)],axis=-1).astype('f').ravel())
tree.links.new(env.outputs[0],tree.nodes['Background'].inputs[0])
s.world.cycles.sampling_method = 'NONE'
b.ops.object.camera_add()
cam = s.camera = b.context.object
cam.data.type = 'ORTHO'
metal = b.data.materials.new('Polished')
metal.use_nodes = True
shader = metal.node_tree.nodes['Principled BSDF'].inputs
shader['Metallic'].default_value = 1
shader['Roughness'].default_value = .105

def finish(bevel=0):
    o = b.context.object
    o.data.materials.append(metal)
    if bevel:
        b.ops.object.transform_apply(location=False,rotation=False,scale=True)
        m = o.modifiers.new('Round','BEVEL')
        m.width, m.segments, m.harden_normals = bevel,5,True
        o.modifiers.new('Face','WEIGHTED_NORMAL')
    for f in o.data.polygons:
        f.use_smooth = True
    return o

def box(pos,size,r):
    b.ops.mesh.primitive_cube_add(size=1,location=pos)
    b.context.object.dimensions = size
    return finish(r)

def loop(pos,r,t,rot=(0,0,0),stretch=1):
    b.ops.mesh.primitive_torus_add(location=pos,major_radius=r,minor_radius=t,rotation=rot,major_segments=64,minor_segments=20)
    o = finish()
    o.scale.x = stretch
    return o

def ring():
    loop((0,0,0),1,.155,(pi/2,0,0)).scale.z=1.5
    for y in [-.18,.18]:
        loop((0,y,0),1,.049,(pi/2,0,0))
    box((0,0,.93),(1.16,1.01,.41),.19)
    box((0,0,1.14),(1.05,.9,.095),.045)
    box((0,0,1.2),(.94,.79,.055),.027)
    for a in range(8):
        t=a*pi/4
        o=box((.18*cos(t),.18*sin(t),1.23),(.26 if a%2==0 else .17,.045,.035),.017)
        o.rotation_euler.z=t

colors = dict(gold=(1,.54,.12), silver=(.95,.94,.91), platinum=(.69,.735,.81), palladium=(.62,.59,.55))
def render(name,build,metals,scale,elev,angle,center=0):
    if args[1:] and name not in args[1:]: return
    for o in list(s.objects):
        if o!=cam: b.data.objects.remove(o,do_unlink=True)
    random.seed(43)
    build()
    cam.data.ortho_scale=scale
    for key in metals:
        shader['Base Color'].default_value=(*colors[key],1)
        for i in range(48):
            t=radians(angle+i*7.5)
            v=Vector((sin(t),-cos(t),tan(radians(elev))))
            cam.location=10*v+Vector((0,0,center))
            cam.rotation_euler=(-v).to_track_quat('-Z','Y').to_euler()
            s.render.filepath=str(out/f'{key}-{name}-{i:02}.png')
            b.ops.render.render(write_still=True)
render('ring',ring,colors,3.12,32,32,.06)

def chain():
    for i in range(32):
        a=i*tau/32
        loop((1.42*cos(a),1.42*sin(a),0),.119,.044,
             ((-1)**i*.8,0,a+pi/2),1.84)

def earrings():
    for x in [-.64,.64]:
        loop((x,0,.96),.19,.07,(pi/2,0,0))
        loop((x,0,.69),.105,.042,(pi/2,0,pi/2))
        for radius in [.45,.31]:
            o=loop((x,0,-.17),radius,.052,(pi/2,0,0))
            o.scale.y=1.65
        b.ops.mesh.primitive_uv_sphere_add(radius=.15,location=(x,0,-.22))
        finish().scale.z=1.9

def cylinder(z,r,h):
    b.ops.mesh.primitive_cylinder_add(vertices=96,radius=r,depth=h,location=(0,0,z))
    return finish(.035)

def spool():
    cylinder(0,.63,1.68)
    for side in [-1,1]:
        cylinder(side*.76,1.06,.115)
        loop((0,0,side*.827),.49,.047)
        cylinder(side*.83,.35,.07)
    for i in range(18):
        loop((0,0,(i-8.5)*.077),.91,.039)
    path=b.data.curves.new('Lead','CURVE')
    path.dimensions='3D'
    path.bevel_depth=.038
    path.materials.append(metal)
    spline=path.splines.new('BEZIER')
    spline.bezier_points.add(3)
    for p,co in zip(spline.bezier_points,[(0,-.91,.65),(.72,-.96,.56),(1.19,-.8,.21),(1.44,-.62,-.41)]):
        p.co=co
        p.handle_left_type=p.handle_right_type='AUTO'
    s.collection.objects.link(b.data.objects.new('Tail',path))

def bar(symbol):
    box((0,0,0),(1.53,2.68,.49),.14)
    box((0,0,.243),(1.31,2.44,.042),.02)
    for y,label,size in [(.64,symbol,.48),(-.06,'•',.31),(-.72,'BULLION',.23)]:
        b.ops.object.text_add(location=(0,y,.265))
        o=b.context.object
        o.data.body=label
        o.data.align_x=o.data.align_y='CENTER'
        o.data.size=size
        o.data.extrude=.009
        o.data.bevel_depth=.008
        o.data.materials.append(metal)

white=['silver','platinum','palladium']
render('chain',chain,['gold'],3.72,40,0)
render('earrings',earrings,['gold'],3.46,15,19,.08)
render('spool',spool,white,3.52,29,15)
for k,symbol in zip(white,['Ag','Pt','Pd']):
    render('bar',lambda:bar(symbol),[k],3.52,49,32)

def grain(pos,r):
    b.ops.mesh.primitive_ico_sphere_add(subdivisions=3,radius=r,location=pos)
    o=finish()
    for v in o.data.vertices:
        v.co*=random.uniform(.85,1.14)
    o.scale=(1,.89,.75)
    o.modifiers.new('Soften','SUBSURF').render_levels=1

def nuggets():
    for x,y,r in [(-.5,.3,.65),(.55,.25,.51),(.17,-.59,.37),(-.6,-.69,.22),(.8,-.47,.16),(.49,-.96,.11),(-.23,-.98,.08)]:
        grain((x,y,.68*r),r)

def scrap():
    for i in range(14):
        a=i*2.4
        r=.29*sqrt(i)
        o=box((r*cos(a),r*sin(a),.48-r*.43),(.68,.36,.14),.034)
        o.rotation_euler=(sin(a)*.55,cos(a)*.51,a*3)
    loop((-.44,-.46,.48),.46,.075,(.71,.31,.3))
    for i in range(4):
        loop((.22+i*.22,-.53+i*.2,.63),.18,.043,(i%2*1.4,0,.72),1.4)
    for i in range(6):
        grain((.8*cos(i),.8*sin(i),.37),.16)

def surface(rows,n,point):
    mesh=b.data.meshes.new('Profile')
    mesh.from_pydata([point(j,i*tau/n) for j in range(rows) for i in range(n)],[],
        [(k,k-i+(i+1)%n,k-i+(i+1)%n+n,k+n) for k in range((rows-1)*n) for i in [k%n]])
    o=b.data.objects.new('Form',mesh)
    s.collection.objects.link(o)
    b.context.view_layer.objects.active=o
    finish()
    o.modifiers.new('Smooth','SUBSURF').render_levels=2
    return o

def crown():
    profile=[(.01,.13),(.55,.17),(.64,-.38),(.63,-.81),(.78,-.83),(.86,-.55),(1,.02),
             (1,.42),(.87,.67),(.68,.78),(.48,.59),(.29,.36),(.01,.32)]
    def point(j,a):
        r,z=profile[j]
        cusp=cos(4*a)
        r*=1-.084*cusp+.035*sin(3*a)
        z+=(-.18*cusp+.046*sin(3*a))*min(1,r*3) if j>=7 else .074*cos(2*a)*r
        return (r*cos(a),r*.92*sin(a),z)
    surface(len(profile),64,point)

def flatware():
    for x in [-.42,.42]:
        handle=[(-1.53,.01),(-1.51,.13),(-1.39,.16),(-1.12,.13),(-.5,.085),(.32,.068),(.52,.094)]
        def point(j,a):
            y,w=handle[j]
            return (x+w*cos(a),y,.04*sin(a)+.055*cos(y*2))
        surface(len(handle),28,point)
    def bowl(j,a):
        r=(j+.01)/12.01
        return (.42+.398*r*cos(a)*(1+.16*sin(a)),.964+.61*r*sin(a),.18*r*r-.14)
    o=surface(13,48,bowl)
    o.modifiers.new('Rim','SOLIDIFY').thickness=.032
    box((-.42,.61,0),(.49,.31,.089),.044)
    for i in range(4):
        o=box((-.42+(i-1.5)*.136,1.114,.06),(.078,.837,.058),.028)
        o.rotation_euler.x=.16
render('flatware',flatware,['silver'],3.65,63,23)
render('crown',crown,['gold','palladium'],2.99,34,23)
render('scrap',scrap,colors,3.49,38,28,.28)
render('grain',nuggets,colors,2.95,32,27,.34)
