import bpy as b, math, random, sys
from math import sin,cos,pi,tau
from mathutils import Vector
from pathlib import Path
root=Path(__file__).resolve().parents[1]
models='models' in sys.argv
s=b.context.scene
b.ops.object.select_all(action='SELECT')
b.ops.object.delete()
s.render.engine='CYCLES'
s.cycles.samples=12
s.view_settings.exposure=-1.85
s.cycles.use_denoising=True
s.cycles.max_bounces=4
s.world.color=(.1,.06,.04)
s.world.use_nodes=False
s.view_settings.view_transform='AgX'
s.view_settings.look='AgX - Medium High Contrast'
s.render.resolution_percentage=100
random.seed(85)
def mat(name,c,metal=0,grain=0,light=0):
 m=b.data.materials.new(name)
 m.use_nodes=True
 n=m.node_tree.nodes
 p=next(x for x in n if x.type=='BSDF_PRINCIPLED')
 p.inputs['Base Color'].default_value=(*c,1)
 p.inputs['Metallic'].default_value=metal
 p.inputs['Roughness'].default_value=.3
 if light:
  p.inputs['Emission Color'].default_value=(*c,1)
  p.inputs['Emission Strength'].default_value=light
 if grain:
  a=n.new('ShaderNodeTexNoise')
  a.inputs['Scale'].default_value=grain
  a.inputs['Detail'].default_value=6
  v=n.new('ShaderNodeVectorMath')
  v.operation='MULTIPLY'
  v.inputs[1].default_value=(1,5,6)
  ramp=n.new('ShaderNodeValToRGB')
  for e,k,t in zip(ramp.color_ramp.elements,[.1,1.35],[.29,.68]):
   e.position=t
   e.color=(*(i*k for i in c),1)
  for o,i in [(n.new('ShaderNodeTexCoord').outputs['Generated'],v.inputs[0]),(v.outputs[0],a.inputs[0]),(a.outputs[0],ramp.inputs[0]),(ramp.outputs[0],p.inputs['Base Color'])]:
   m.node_tree.links.new(o,i)
 return m
gold=mat('Chased brass',(.95,.52,.105),.68)
iv=mat('Inlay',(.98,.77,.43),.19)
w=mat('Jackwood',(.46,.083,.018),0,6)
top=mat('Honey',(.72,.24,.05),0,6)
black=mat('Ebony',(.025,.006,.003))
wine=mat('Lac',(.29,.008,.002))
red=mat('Velvet',(.12,.009,.003),0,32)
floor=mat('Teak',(.22,.049,.012),0,9)
fire=mat('Wick',(1,.32,.035),0,0,12)
def group(name,pos=(0,0,0),angle=0):
 o=b.data.objects.new(name,None)
 s.collection.objects.link(o)
 o.location=pos
 o.rotation_euler[1]=-angle
 return o
g=group('Saraswati veena',(-2.54,0,1.22),.22)
def obj(data,m,pos=(0,0,0)):
 o=b.data.objects.new(m.name,data)
 s.collection.objects.link(o)
 o.parent=g
 o.location=pos
 data.materials.append(m)
 return o
def mesh(v,f,m,pos=(0,0,0)):
 d=b.data.meshes.new(m.name)
 d.from_pydata(v,[],f)
 for p in d.polygons:p.use_smooth=True
 return obj(d,m,pos)
def lat(pos,profile,m,N=64):
 return mesh([(r*cos(i*tau/N),r*sin(i*tau/N),z) for z,r in profile for i in range(N)],[(j*N+i,j*N+(i+1)%N,(j+1)*N+(i+1)%N,(j+1)*N+i) for j in range(len(profile)-1) for i in range(N)],m,pos)
def ball(pos,scale,m):
 o=lat(pos,[(sin(i*pi/16),cos(i*pi/16)) for i in range(-8,9)],m,12 if models else 32)
 o.scale=scale
 return o
def line(points,r,m,loop=False):
 d=b.data.curves.new(m.name,'CURVE')
 d.dimensions='3D'
 d.bevel_depth=r
 d.bevel_resolution=0 if models else 2
 a=d.splines.new('POLY')
 a.points.add(len(points)-1)
 for p,q in zip(a.points,points):p.co=(*q,1)
 a.use_cyclic_u=loop
 return obj(d,m)
def ring(pos,r,t,m):
 x,y,z=pos
 return line([(x+r*cos(i*tau/96),y+r*sin(i*tau/96),z) for i in range(96)],t,m,True)
def box(pos,d,m):
 x,y,z=d
 o=mesh([(a*x/2,c*y/2,e*z/2) for a in (-1,1) for c in (-1,1) for e in (-1,1)],[(0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)],m,pos)
 mod=o.modifiers.new('Polish','BEVEL')
 mod.width=min(d)*.17
 mod.segments=3
 return o
lat((0,0,0),[(-1.17,0),(-1.17,.45),(-1.11,.66),(-.93,.95),(-.64,1.19),(-.29,1.34),(-.08,1.36),(0,1.34),(0,0)],w,128)
lat((0,0,0),[(0,1.36),(.053,1.35),(.054,0)],top,128)
for z,r,t,m in [(.05,1.34,.031,iv),(-.02,1.36,.026,gold),(-.21,1.36,.02,iv),(-.26,1.35,.022,gold),(-.64,1.19,.021,gold),(.062,1.23,.013,black),(.062,1.19,.012,iv),(.062,1.08,.012,gold)]:ring((0,0,z),r,t,m)
for j in range(64):
 a=j*tau/64
 ball((1.36*cos(a),1.36*sin(a),-.116),(.043,.043,.05),gold)
 line([((1.19-.11*sin(t*pi/8))*cos(a+t*tau/512),(1.19-.11*sin(t*pi/8))*sin(a+t*tau/512),.066) for t in range(9)],.012,iv)
for j in range(24):
 a=j*tau/24
 line([(r*cos(a),r*sin(a),z) for z,r in [(-.27,1.35),(-.46,1.296),(-.63,1.2),(-.8,1.08),(-.94,.94),(-1.12,.64)]],.009,gold)
for y in (-.58,.58):
 for r in (.125,.16,.22):ring((.32,y,.065),r,.018,black if r<.2 else iv)
 for j in range(8):ball((.32+.08*sin(j*pi/4),y+.08*cos(j*pi/4),.06),(.035,.035,.01),black)
box((-.25,0,.18),(.32,.85,.23),black)
box((-.25,0,.31),(.22,.82,.06),gold)
box((3.91,0,-.15),(6.28,.69,.48),w)
box((3.53,0,.119),(4.95,.72,.13),black)
for y in (-.35,.35):
 for z,m in [(-.29,gold),(-.21,iv),(.02,iv),(.083,gold),(.17,w)]:
  line([(.95,y,z),(6.96,y,z)],.024,m)
 for j in range(53):
  x=1.08+j*.11
  ball((x,y,-.09),(.036,.02,.046),gold if j%2 else iv)
for j in range(24):
 x=6-6.34*(1-2**(-j/12))
 line([(x,-.31,.16),(x,-.29,.265),(x,.29,.265),(x,.31,.16)],.032,gold)
for j in range(4):
 y=(j-1.5)*.12
 line([(-1.33,y,0),(-.31,y,.354),(6.04,y,.322),(6.18+j*.22,y,.12)],.009,iv)
 x=6.15+j*.23
 sign=(-1)**j
 line([(x,0,.1),(x,.74*sign,.1)],.058,gold)
 ball((x,.77*sign,.1),(.116,.21,.128),black)
 ball((x,.96*sign,.1),(.06,.05,.06),gold)
for x in (2.1,3.25,4.55):
 line([(x,-.35,-.1),(x,-.59,-.1)],.05,gold)
 ball((x,-.64,-.1),(.09,.16,.09),black)
for z in (0,.055,.11):line([(-1.31,-.32,z),(6,-.4,z)],.008,iv)
lat((5.83,0,0),[(-1.84,0),(-1.78,.32),(-1.6,.54),(-1.28,.66),(-1,.64),(-.8,.53),(-.65,.31),(-.54,.25),(-.41,.34),(-.35,0)],wine)
for z,r in [(-1.77,.34),(-1.5,.593),(-1.32,.655),(-1.22,.67),(-1.15,.67),(-.87,.59),(-.64,.32),(-.48,.3)]:
 ring((5.83,0,z),r,.035,gold)
for i in range(20):
 a=i*tau/20
 line([(5.83+r*cos(a),r*sin(a),z) for z,r in [(-.65,.32),(-.78,.52),(-.94,.64),(-1.14,.666)]],.018,iv)
# Carved scroll and yali
for j in range(28):
 a=j*.16
 x=6.88+.56*sin(a)
 z=-.51+.54*cos(a)
 ball((x,0,z),(.24,.32,.24),w)
 for y in (-.31,.31):ball((x,y,z),(.071,.053,.071),gold)
ball((6.68,0,-.67),(.39,.36,.36),gold)
ball((6.39,0,-.79),(.28,.34,.165),w)
for y in (-.34,.34):
 ball((6.63,y,-.62),(.091,.05,.09),iv)
 ball((6.62,y*1.12,-.618),(.05,.03,.05),black)
 line([(6.26,y,-.81),(6.36,y,-1.01),(6.48,y,-.84)],.034,iv)
 line([(6.46,y,-.48),(6.7,y,-.46),(6.98,y,-.25)],.052,w)
veena=g
g=group('Stage')
for i in range(-7,8):box((0,i*.61,-.08),(28,.605,.16),floor)
box((0,4.8,3),(30,.3,18),red)
for i in range(-48,49):
 x=i*.22
 ball((x,4.39,3),(.22,.22+random.random()*.17,14),red)
for r,t,m in [(4.25,.044,gold),(4.39,.015,iv),(4.57,.101,w),(4.75,.025,gold),(5.21,.09,gold)]:
 line([(r*cos(i*pi/160),3.91,.05+r*sin(i*pi/160)) for i in range(161)],t,m)
for i in range(117):
 a=i*pi/116
 ball((4.94*cos(a),3.91,4.94*sin(a)),(.043,.04,.043),gold)
for x,y,z,k in [(-4.23,2.5,2.66,.83),(4.73,1.9,1.52,.92),(5.16,2.7,3.48,.56),(-3.51,2.84,3.9,.49)]:
 for i in range(39):
  a=i*pi/2
  line([(x+.041*cos(t*pi/10)*cos(a),y+.041*cos(t*pi/10)*sin(a),z+.53*k+i*.137+.099*sin(t*pi/10)) for t in range(20)],.012,gold,True)
 lat((x,y,z),[(h*k,r*k) for h,r in [(-.4,0),(-.29,.091),(-.21,.047),(-.14,.21),(0,.51),(.04,.52),(.03,.32),(.01,.13),(.15,.11),(.18,.16),(.23,.11),(.28,.06),(.45,.1),(.57,0)]],gold)
 for i in range(7):
  a=i*tau/7
  ball((x+.48*k*cos(a),y+.48*k*sin(a),z+.127*k),(.034*k,.034*k,.1*k),fire)
for i in range(115):
 x=random.uniform(-5,6)
 y=random.uniform(-2.75,1.52)
 ball((x,y,.028),(.085,.041,.018),random.choice([wine,top,iv])).rotation_euler[2]=random.random()*pi
def light(pos,aim,power,color,size):
 d=b.data.lights.new('Softbox','AREA')
 o=objLight=b.data.objects.new('Light',d)
 s.collection.objects.link(o)
 o.location=pos
 o.rotation_euler=(Vector(aim)-Vector(pos)).to_track_quat('-Z','Y').to_euler()
 d.energy=power
 d.color=color
 d.shape='DISK'
 d.size=size
light((-3,-4,8),(-1,0,1),1150,(1,.72,.46),4)
light((4,-3,5),(2,0,3),610,(1,.67,.34),3)
light((-1,2.8,5),(0,0,0),1600,(1,.34,.075),3)
light((0,2.3,.4),(0,4,2),330,(1,.21,.045),2)
b.ops.object.camera_add()
cam=s.camera=b.context.object
cam.data.type='ORTHO'
cam.data.ortho_scale=11
cam.location=(0,-20,8.45)
cam.rotation_euler=(Vector((0,0,2.35))-cam.location).to_track_quat('-Z','Y').to_euler()
s.render.image_settings.file_format='WEBP'
s.render.image_settings.quality=94
def render(name,x,y):
 s.render.resolution_x=x
 s.render.resolution_y=y
 s.render.filepath=str(root/'apps/web/public'/(name+'.webp'))
 b.ops.render.render(write_still=True)
def export_model(name,parent):
 # Export the original group transforms. Bake ambient shading and a light
 # grain into vertex colours, independent of the realtime key light.
 folder=root/'.local'/'models'
 folder.mkdir(parents=True,exist_ok=True)
 for o in list(s.objects):
  o.select_set(o.parent==parent)
  if o.parent!=parent:continue
  m=o.data.materials[0]
  p=next(x for x in m.node_tree.nodes if x.type=='BSDF_PRINCIPLED')
  for link in list(p.inputs['Base Color'].links):m.node_tree.links.remove(link)
  if o.type!='MESH':continue
  colors=o.data.color_attributes.new(name="Tone",type='BYTE_COLOR',domain='POINT')
  for v in o.data.vertices:
   x,y,z=v.co
   ambient=.76+.24*v.normal.z
   if m in (w,top,floor):
    ambient*=.88+.12*sin(11*x+33*y+5*sin(17*z))
   colors.data[v.index].color=(ambient,ambient,ambient,1)
 b.ops.export_scene.gltf(filepath=str(folder/(name+'.glb')),use_selection=True,export_apply=True,export_vertex_color='ACTIVE')
if models:export_model('veena',veena)
if 'preview' in sys.argv:render('draft',770,448)
else:
 if 'cards' not in sys.argv:
  for o in veena.children:o.hide_render=True
  render('stage',1441,838)
  for o in veena.children:o.hide_render=False
  for o in g.children:o.hide_render=True
  s.render.film_transparent=True
  render('veena',1760,1024)
 if 'cards' in sys.argv:
  for o in list(s.objects):
   if o.parent:o.hide_render=True
  s.render.film_transparent=True
  cam.location=(0,-12,4)
  cam.rotation_euler=(-cam.location).to_track_quat('-Z','Y').to_euler()
  cam.data.ortho_scale=5.5
  def card(name):
   if models:export_model(name,g)
   elif 'hall' not in sys.argv:render(name,576,414)
   for o in g.children:o.hide_render=True
  g=group('Mridangam')
  g.rotation_euler=(.35,1.28,.35)
  lat((0,0,0),[(-1.85,.84),(-1.74,.89),(-.7,1.07),(0,1.12),(.93,.99),(1.85,.79)],w)
  for i in range(18):
   a=i*tau/18
   for shift in (-.018,.018):
    line([(r*cos(a+shift+t*.16),r*sin(a+shift+t*.16),t*1.81) for t,r in [(-1,.95),(-.45,1.13),(0,1.17),(.5,1.06),(1,.89)]],.03,iv)
  for sign,r in [(-1,.93),(1,.86)]:
   for j in range(4):ring((0,0,sign*(1.73+j*.055)),r,.049,top if j%2 else iv)
   ball((0,0,sign*1.89),(r,r,.04),iv)
   ball((0,0,sign*1.94),(.37,.37,.02),black)
   ring((0,0,sign*1.925),r*.83,.022,w)
  card('drum')
  g=group('Ghatam',(0,0,0),-.26)
  lat((0,0,0),[(-1.56,0),(-1.52,.64),(-1.2,1.22),(-.52,1.58),(.06,1.61),(.55,1.38),(.95,.74),(1.17,.65),(1.42,.78),(1.48,.56),(1.15,.5),(.3,1.15),(-1,0)],top)
  for z,r in [(.97,.727),(1.08,.695),(1.39,.78),(.55,1.38)]:ring((0,0,z),r,.045,w)
  card('pot')
  g=group('Tambura',(-1.32,0,-.6),.49)
  ball((0,0,0),(1,1,.83),w)
  ball((0,0,.53),(.86,.86,.098),top)
  for r in (.78,.84):ring((0,0,.57),r,.024,iv)
  box((2.48,0,.33),(3.74,.43,.46),w)
  for y in [-.22,.22]:line([(.8,y,.53),(4.3,y,.53)],.022,iv)
  box((0,0,.69),(.28,.55,.16),black)
  for j in range(4):
   y=(j-1.5)*.09
   line([(-.89,y,.34),(0,y,.8),(3.54,y,.69),(3.62+j*.17,y,.49)],.01,iv)
   ball((3.62+j*.17,.32*(-1)**j,.35),(.085,.28,.095),gold)
  card('tambura')
  g=group('Violin',(-1,0,-.5),.47)
  for z,m in [(0,w),(.29,top)]:
   pts=[(x,y*r,z) for y in [1,-1] for x,r in ([(-1.23,0),(-1.16,.43),(-.99,.71),(-.66,.84),(-.38,.81),(-.15,.71),(-.09,.79),(0,.55),(.21,.47),(.41,.53),(.48,.71),(.57,.59),(.86,.66),(1.14,.55),(1.37,.29),(1.4,0)][::y])]
   mesh(pts+[(x,y,z-.31) for x,y,z in pts],[tuple(range(32))]+[(i,i+32,(i+1)%32+32,(i+1)%32) for i in range(32)],m)
   line(pts,.018,black,True)
  box((2,0,.29),(1.52,.24,.19),w)
  box((1.5,0,.416),(2,.31,.085),black)
  box((-.85,0,.38),(.65,.31,.096),black)
  box((.03,0,.44),(.07,.54,.31),iv)
  for sign in [-1,1]:line([(x,sign*y,.315) for x,y in [(-.27,.36),(-.22,.41),(.26,.28),(.36,.31)]],.031,black)
  for i in range(4):
   y=(i-1.5)*.07
   line([(-.95,y,.45),(.03,y,.62),(2.55,y,.48)],.008,iv)
   ball((2.54+i*.14,.21*(-1)**i,.33),(.08,.16,.08),black)
  ball((3,0,.32),(.2,.15,.22),top)
  card('violin')
  g=group('Demo hall')
  box((0,0,-.1),(14,16,.2),floor)
  box((0,5,.47),(12,4.4,.94),w)
  for i in range(-25,26):box((i*.24,7+sin(i*2)*.1,3),(.28,.35,6),red)
  for x in [-5,5]:
   for i in range(4):box((x+i*.16,3.22,3),(.19,.58,6),red)
   box((x,3,3),(.12,.12,6),gold)
  for x in [-2,0,2]:
   ball((x,4,1.08),(.85,.65,.15),wine)
   line([(x-.5,3.4,1),(x-.5,3.4,1.74),(x-.11,3.7,1.85)],.023,black)
   ball((x-.11,3.7,1.85),(.09,.05,.05),gold)
  for x in [-6,6]:
   box((x,0,3),(.4,16,6),red)
   for y in range(-7,8):box((x*.96,y,3),(.15,.24,6),w)
  box((0,0,6.1),(14,16,.2),w)
  for r in (4.31,4.46,4.7):
   line([(r*cos(i*pi/96),6.42,1+r*sin(i*pi/96)) for i in range(97)],.044,gold)
  for x in [-3.3,3.3]:
   line([(x,5.3,3),(x,5.3,6)],.025,gold)
   lat((x,5.3,3),[(-.24,0),(-.18,.11),(0,.37),(.07,.37),(.08,.1),(.23,.025)],gold)
   for i in range(6):ball((x+.32*cos(i*pi/3),5.3+.32*sin(i*pi/3),3.14),(.03,.03,.09),fire)
  for m,c in [(w,(.18,.039,.009)),(floor,(.12,.042,.013)),(red,(.19,.008,.008))]:
   p=next(x for x in m.node_tree.nodes if x.type=='BSDF_PRINCIPLED')
   for link in list(p.inputs['Base Color'].links):m.node_tree.links.remove(link)
   p.inputs['Base Color'].default_value=(*c,1)
  for o in list(s.objects):o.select_set(o.parent==g)
  if models:export_model('hall',g)
  else:b.ops.export_scene.gltf(filepath=str(root/'apps/web/public/hall.glb'),use_selection=True,export_apply=True)
