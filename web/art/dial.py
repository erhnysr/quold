"""Draws the vault's dial once, ahead of time, and cuts it into the pictures the page moves (web/src/dial).

    pip install bpy numpy scipy pillow
    python web/art/dial.py            # everything, about ten minutes on two cores
    python web/art/dial.py OUT 0.25   # a small, noisy one into another folder

Units: the dial's radius is 1 and a picture is 3.1 wide. Each layer is rendered with the whole scene around it, so it carries the right
reflections, and only that layer is shown to the camera.
"""
import math, pathlib, sys, tempfile
import bpy, numpy as np
from mathutils import Vector
from PIL import Image
from scipy.ndimage import gaussian_filter as gf, gaussian_filter1d, map_coordinates

OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path(__file__).resolve().parent.parent / "src" / "dial"
SCALE = float(sys.argv[2]) if len(sys.argv) > 2 else 1.0
OUT.mkdir(parents=True, exist_ok=True); TMP = pathlib.Path(tempfile.mkdtemp())
SPAN, TEETH, CH = 3.1, 180, 1.105  # CH: how far out the channel of light lies

# ---- the scene
def lin(h): c=[int(h[i:i+2],16)/255 for i in (1,3,5)]; return [x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4 for x in c]
def fresh(w,h,n,tilt=10):
    bpy.ops.wm.read_factory_settings(use_empty=True); s=bpy.context.scene; s.render.engine='CYCLES'; c=s.cycles; c.device='CPU'; c.samples=n; c.use_denoising=True; c.denoiser='OPENIMAGEDENOISE'; c.max_bounces=8; c.sample_clamp_indirect=4; c.caustics_reflective=False; c.caustics_refractive=False; c.blur_glossy=.6
    s.render.resolution_x,s.render.resolution_y=w,h; s.render.film_transparent=False; s.view_settings.view_transform='Raw'; s.render.image_settings.file_format='OPEN_EXR'; s.render.image_settings.color_depth='32'; s.render.threads_mode='AUTO'
    cam=bpy.data.cameras.new('c'); cam.type='ORTHO'; cam.ortho_scale=3.0; o=bpy.data.objects.new('c',cam); a=math.radians(tilt); o.location=(0,-6*math.sin(a),6*math.cos(a)); o.rotation_euler=(a,0,0); s.collection.objects.link(o); s.camera=o; return s
def add(s,name,v,t,mat,smooth=True):
    m=bpy.data.meshes.new(name); m.from_pydata([tuple(map(float,x)) for x in v],[],[tuple(map(int,x)) for x in t]); 
    if smooth: m.polygons.foreach_set('use_smooth',[True]*len(m.polygons))
    m.materials.append(mat); o=bpy.data.objects.new(name,m); s.collection.objects.link(o); return o
def mat(name,color,rough,metal=0,bump=None,coat=0,emit=None):
    m=bpy.data.materials.new(name); m.use_nodes=True; nt=m.node_tree; b=nt.nodes['Principled BSDF']; b.inputs['Base Color'].default_value=(*color,1); b.inputs['Roughness'].default_value=rough; b.inputs['Metallic'].default_value=metal; b.inputs['Coat Weight'].default_value=coat; b.inputs['Coat Roughness'].default_value=.08
    if emit: b.inputs['Emission Color'].default_value=(*emit[0],1); b.inputs['Emission Strength'].default_value=emit[1]
    if bump:
        n=nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value=bump[0]; n.inputs['Detail'].default_value=1; k=nt.nodes.new('ShaderNodeBump'); k.inputs['Strength'].default_value=bump[1]; k.inputs['Distance'].default_value=bump[2]; tc=nt.nodes.new('ShaderNodeTexCoord'); nt.links.new(tc.outputs['Object'],n.inputs['Vector']); nt.links.new(n.outputs['Fac'],k.inputs['Height']); nt.links.new(k.outputs['Normal'],b.inputs['Normal'])
    return m
def lamp(s,loc,to,size,power,color=(1,1,1),spread=180):
    l=bpy.data.lights.new('l','AREA'); l.shape='RECTANGLE'; l.size,l.size_y=size; l.energy=power; l.color=color; l.spread=math.radians(spread); o=bpy.data.objects.new('l',l); o.location=loc; o.rotation_euler=(Vector(to)-Vector(loc)).to_track_quat('-Z','Y').to_euler(); s.collection.objects.link(o); o.visible_camera=False; return o
def card(s,loc,to,size,strength,color=(1,1,1)):
    """A lit panel that only the metal sees."""
    m=bpy.data.materials.new('k'); m.use_nodes=True; nt=m.node_tree; nt.nodes.clear(); e=nt.nodes.new('ShaderNodeEmission'); e.inputs[0].default_value=(*color,1); e.inputs[1].default_value=strength; u=nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(e.outputs[0],u.inputs[0])
    x,y=size[0]/2,size[1]/2; o=add(s,'card',[(-x,-y,0),(x,-y,0),(x,y,0),(-x,y,0)],[(0,1,2,3)],m,False); o.location=loc; o.rotation_euler=(Vector(to)-Vector(loc)).to_track_quat('-Z','Y').to_euler(); o.visible_camera=o.visible_diffuse=o.visible_shadow=False; return o
def world(s,stops,k):
    """The room the metal reflects, as colours by how far up or down (Y) a ray leaves it. The matte parts see an even grey instead."""
    w=bpy.data.worlds.new('w'); s.world=w; w.use_nodes=True; nt=w.node_tree; N=nt.nodes; N.clear(); out=N.new('ShaderNodeOutputWorld'); mix=N.new('ShaderNodeMixShader'); lp=N.new('ShaderNodeLightPath'); A=N.new('ShaderNodeBackground'); B=N.new('ShaderNodeBackground'); A.inputs[0].default_value=(.80,.78,.95,1); A.inputs[1].default_value=k
    tc=N.new('ShaderNodeTexCoord'); sp=N.new('ShaderNodeSeparateXYZ'); mp=N.new('ShaderNodeMapRange'); mp.inputs[1].default_value=-1; r=N.new('ShaderNodeValToRGB'); r.color_ramp.interpolation='EASE'
    wv=N.new('ShaderNodeTexNoise'); wv.inputs['Scale'].default_value=1.3; wv.inputs['Detail'].default_value=0; ad=N.new('ShaderNodeMath'); ad.operation='MULTIPLY_ADD'; ad.inputs[1].default_value=.16
    L=nt.links.new; L(tc.outputs['Generated'],sp.inputs[0]); L(tc.outputs['Generated'],wv.inputs['Vector']); L(wv.outputs['Fac'],ad.inputs[0]); L(sp.outputs['Y'],ad.inputs[2]); L(ad.outputs[0],mp.inputs[0]); L(mp.outputs[0],r.inputs[0]); L(r.outputs[0],B.inputs[0]); B.inputs[1].default_value=1
    e=r.color_ramp.elements
    while len(e)<len(stops): e.new(.5)
    for q,(y,c) in zip(e,stops): q.position=(y+1)/2; q.color=(*c,1)
    L(lp.outputs['Is Glossy Ray'],mix.inputs[0]); L(A.outputs[0],mix.inputs[1]); L(B.outputs[0],mix.inputs[2]); L(mix.outputs[0],out.inputs[0])
def shoot(s,name):
    f=str(TMP/name)+'.exr'; s.render.filepath=f; bpy.ops.render.render(write_still=True); im=bpy.data.images.load(f); a=np.empty(im.size[0]*im.size[1]*4,np.float32); im.pixels.foreach_get(a); print(name,flush=True); return a.reshape(im.size[1],im.size[0],4)[::-1].astype(np.float64)
def lathe(prof,seg,teeth=0,amp=0.,z0=0,z1=0):
    """prof: (r,z) from the outside in. The teeth sit on the part of the side between z0 and z1."""
    a=np.arange(seg)/seg*2*np.pi; V=[];F=[]
    for r,z in prof:
        k=amp*(.5+.5*np.cos(a*teeth))*min(1,(r-.944)/.012) if teeth and z0<=z<=z1 and r>.9 else 0
        V.append(np.stack([(r-k)*np.cos(a),(r-k)*np.sin(a),np.full(seg,z)],1))
    for i in range(len(prof)-1):
        p=np.arange(seg); q=(p+1)%seg; F.append(np.stack([i*seg+p,i*seg+q,(i+1)*seg+q,(i+1)*seg+p],1))
    return np.concatenate(V),np.concatenate(F)
# metal, turned on a lathe: the shine runs around the axis
def metal(name,rough,aniso,rings):
    m=bpy.data.materials.new(name); m.use_nodes=True; nt=m.node_tree; b=nt.nodes['Principled BSDF']; b.inputs['Metallic'].default_value=1; b.inputs['Base Color'].default_value=(.90,.89,.93,1); b.inputs['Roughness'].default_value=rough; b.inputs['Anisotropic'].default_value=aniso
    t=nt.nodes.new('ShaderNodeTangent'); t.direction_type='RADIAL'; t.axis='Z'; nt.links.new(t.outputs[0],b.inputs['Tangent'])
    if rings:
        tc=nt.nodes.new('ShaderNodeTexCoord'); sx=nt.nodes.new('ShaderNodeVectorMath'); sx.operation='LENGTH'; fl=nt.nodes.new('ShaderNodeVectorMath'); fl.operation='MULTIPLY'; fl.inputs[1].default_value=(1,1,0); nt.links.new(tc.outputs['Object'],fl.inputs[0]); nt.links.new(fl.outputs[0],sx.inputs[0])
        no=nt.nodes.new('ShaderNodeTexNoise'); no.noise_dimensions='1D'; no.inputs['Scale'].default_value=210; no.inputs['Detail'].default_value=3; nt.links.new(sx.outputs['Value'],no.inputs['W'])
        mr=nt.nodes.new('ShaderNodeMapRange'); mr.inputs[1].default_value=.3; mr.inputs[2].default_value=.7; mr.inputs[3].default_value=rough*.78; mr.inputs[4].default_value=rough*1.25; nt.links.new(no.outputs['Fac'],mr.inputs[0]); nt.links.new(mr.outputs[0],b.inputs['Roughness'])
        bp=nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value=.10; bp.inputs['Distance'].default_value=.004; nt.links.new(no.outputs['Fac'],bp.inputs['Height']); nt.links.new(bp.outputs[0],b.inputs['Normal'])
    return m
def ring_light(s,a0,a1,power,col=(.62,.50,1.)):
    """A piece of the light in the channel, in degrees, counter-clockwise from three o'clock."""
    n=max(4,int(abs(a1-a0)/1.5)); m=10; V=[];F=[]; R=.0105
    for i in range(n+1):
        a=math.radians(a0+(a1-a0)*i/n)
        for j in range(m):
            b=2*math.pi*j/m; r=CH+R*math.cos(b); V.append((r*math.cos(a),r*math.sin(a),.010+R*.8*math.sin(b)))
    for i in range(n):
        for j in range(m): F.append((i*m+j,i*m+(j+1)%m,(i+1)*m+(j+1)%m,(i+1)*m+j))
    return add(s,'ring',V,F,mat('ring',(1,1,1),.5,emit=(col,power)))
def night(w,h,n,seen,span=SPAN,clear=False,lights=True,ring=None,parts=('ground','groove','side','face'),bare=False):
    s=fresh(w,h,n,tilt=0); cam=s.camera; cam.data.type='PERSP'; cam.data.lens=85*SPAN/span; cam.data.sensor_width=36; cam.data.sensor_fit='HORIZONTAL'; cam.location=(0,0,SPAN*85/36+.25); cam.rotation_euler=(0,0,0); s.render.film_transparent=clear; O={}
    if 'ground' in parts:
        g=mat('g',lin('#6846FF'),.75); g.node_tree.nodes['Principled BSDF'].inputs['Specular IOR Level'].default_value=.12; O['ground']=[add(s,'g',[(-14,-14,0),(14,-14,0),(14,14,0),(-14,14,0)],[(0,1,2,3)],g,False)]
    if 'groove' in parts:
        V,F=lathe([(CH+.020,.0006),(CH+.0155,.0028),(CH+.0125,.0008),(CH-.0125,.0008),(CH-.0155,.0028),(CH-.020,.0006)],720); O['groove']=[add(s,'groove',V,F,mat('groove',(.030,.018,.105),.30,coat=.25))]
    if 'side' in parts:
        side=[(1.0,.015),(1.0,.05),(1.0,.205),(.998,.218),(.992,.230),(.972,.262),(.962,.2725),(.953,.2745),(.920,.262)]; V,F=lathe(side,TEETH*12,TEETH,.0125,.04,.272); O['side']=[add(s,'side',V,F,metal('side',.16,0,False),False)]
    if 'face' in parts:
        L=[]; V,F=lathe([(.953,.258),(.952,.274),(.944,.293),(.931,.3035),(.915,.3065)],720); L.append(add(s,'rim',V,F,metal('rim',.055,0,False)))
        V,F=lathe([(.915,.3065),(.908,.3045),(.80,.2985),(.66,.2955),(.572,.2965),(.556,.2945),(.544,.279),(.540,.238)],720); L.append(add(s,'top',V,F,metal('top',.235,.88,True)))
        V,F=lathe([(.533,.238),(.533,.299),(.526,.311),(.512,.317),(.40,.327),(.25,.334),(.10,.3375),(.001,.338)],512); L.append(add(s,'cap',V,F,mat('cap',(.0025,.002,.007),.045,coat=.5))); O['face']=L
    for k,L in O.items():
        for o in L:
            if k not in seen: o.visible_camera=False
    if bare and 'ground' in O: O['ground'][0].visible_glossy=False; O['groove'][0].visible_glossy=False # bare metal at the edge, not the violet it stands on
    if ring: ring_light(s,*ring).visible_camera=False
    if lights:
        lamp(s,(-2.2,3.2,4.2),(0,0,0),(1.5,1.5),66,(.95,.93,1)); lamp(s,(3.4,-2.2,3.0),(0,0,0),(.8,2.6),9,(.70,.60,1))
        world(s,[(-1,(.03,.02,.10)),(-.4,(.05,.035,.14)),(-.05,(.10,.08,.20)),(.25,(.30,.28,.40)),(.5,(.95,.94,1.0)),(.68,(.62,.60,.72)),(1,(.10,.08,.20))],.034)
        card(s,(-2.0,2.6,4.0),(0,0,.3),(1.1,3.4),9.0); card(s,(2.6,-2.2,3.6),(0,0,.3),(.45,2.8),4.2,(.80,.74,1)); card(s,(2.7,2.4,3.4),(0,0,.3),(.35,2.0),2.4)
    else:
        w=bpy.data.worlds.new('k'); s.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[1].default_value=0
    return s
def day(w,h,n,span):
    """The same ground with the lights on: the room once a payment is approved."""
    s=fresh(w,h,n,tilt=0); cam=s.camera; cam.data.type='PERSP'; cam.data.lens=85*SPAN/span; cam.data.sensor_width=36; cam.data.sensor_fit='HORIZONTAL'; cam.location=(0,0,SPAN*85/36+.25); cam.rotation_euler=(0,0,0)
    g=mat('g',lin('#6846FF'),.62); g.node_tree.nodes['Principled BSDF'].inputs['Specular IOR Level'].default_value=.25; add(s,'g',[(-14,-14,0),(14,-14,0),(14,14,0),(-14,14,0)],[(0,1,2,3)],g,False)
    lamp(s,(-2.6,3.4,4.6),(0,0,0),(2.6,2.6),330,(1,.985,1)); lamp(s,(3.6,-1.2,3.6),(0,0,0),(1.2,3.2),42,(.80,.74,1))
    world(s,[(-1,(.10,.07,.28)),(-.35,(.09,.07,.22)),(-.05,(.20,.18,.33)),(.22,(.42,.40,.52)),(.55,(.95,.94,1.0)),(.8,(.55,.53,.66)),(1,(.22,.20,.34))],.20); return s

# ---- the renders
P=max(120,round(1200*SCALE/2)*2); W=(max(60,round(420*SCALE)),max(140,round(1000*SCALE))); n=lambda k:max(4,round(k*SCALE)); ALL=('ground','groove','side','face'); R={}
R['face']=shoot(night(P,P,n(72),('face',),clear=True,bare=True),'face')
R['side']=shoot(night(P,P,n(64),('side',),clear=True,bare=True),'side')
R['plain']=shoot(night(P//2,P//2,n(64),('ground',),parts=('ground',)),'plain')
R['base']=shoot(night(P,P,n(56),('ground','groove')),'base')
R['wide']=shoot(night(*W,n(64),('ground',),span=4.2,parts=('ground',)),'wide')
R['day']=shoot(day(*W,n(64),4.2),'day')
R['seg']=shoot(night(P//2,P//2,n(160),ALL,lights=False,ring=(-1.5,1.5,900.)),'seg') # a short piece of the ring, for how far its light spreads
R['full_g']=shoot(night(P,P,n(48),('ground','groove','face'),lights=False,ring=(0,360,20.)),'full_g')
R['full_s']=shoot(night(P,P,n(48),('side',),lights=False,ring=(0,360,20.),clear=True),'full_s')
rd=lambda k:R[k].copy()

# ---- the pictures
def tone(a,knee=.80,top=1.02):
    x=np.maximum(a[...,:3],0); q=np.where(x<=.0031308,x*12.92,1.055*np.power(np.maximum(x,1e-9),1/2.4)-.055); return np.clip(np.where(q<knee,q,knee+(top-knee)*(1-np.exp(-(q-knee)/(top-knee)))),0,1)
sb=lambda a,s:np.dstack([gf(a[...,i],s) for i in range(a.shape[-1])])
def put(n,c,al=None,q=90,**k):
    v=np.clip(c,0,1); v=v if al is None else np.dstack([v,np.clip(al,0,1)]); Image.fromarray((v*255+.5).astype(np.uint8)).save(OUT/f'{n}.webp',quality=q,method=6,**{**({'alpha_quality':94} if al is not None else {}),**k}); print(n,v.shape,(OUT/f'{n}.webp').stat().st_size//1024,'KB')
yy,xx=np.mgrid[0:P,0:P]; X,Y=(xx+.5-P/2)/P*3.1,(yy+.5-P/2)/P*3.1; r=np.hypot(X,Y); th=np.degrees(np.arctan2(Y,X))
edge=np.clip((1.55-r)/.42,0,1); edge=edge*edge*(3-2*edge)
f,s,base=rd('face'),rd('side'),rd('base'); fa,sa=np.clip(f[...,3],0,1),np.clip(s[...,3],0,1)
# the face; the shine on its glass is a layer of its own, so what is written there stays under it
un=lambda a:tone(np.dstack([a[...,:3]/np.maximum(np.clip(a[...,3:],0,1),1e-4)]))
F=un(f); cap=r<.553; lum=F.max(-1); floor=.085-.035*np.clip(Y/.55,-1,1); g=np.clip((lum-floor-.03)/(1-floor),0,1)*np.clip((.553-r)/.012,0,1)
dark=np.dstack([floor*.82,floor*.74,floor*1.18]); F2=np.where((cap&(r<.535))[...,None],np.minimum(F,dark),F)
put('face',F2,fa,92); put('gloss',np.ones((P,P,3))*np.array([.97,.95,1.]),g*.92,88); put('side',un(s),sa,90)
# the shadow and the channel, as one dark layer that fits any ground
pl=rd('plain')[...,:3]; pl=np.kron(sb(pl,3),np.ones((2,2,1))); ratio=np.clip((base[...,:3].sum(-1))/np.maximum(pl.sum(-1),1e-5),0,1); lin2=lambda v:np.power(v,1/2.2)
put('shadow',np.ones((P,P,3))*np.array([.030,.016,.115]),(1-lin2(ratio))*edge*1.02,60,alpha_quality=100)
# the light: what the full ring adds on the screen
fg,fs=rd('full_g')[...,:3],rd('full_s'); side_only=sa*(1-fa); tint=np.array([.72,.97,1.06]); fg=fg*tint; fs[...,:3]*=tint; E=fg*(1-side_only[...,None])+fs[...,:3]*(1-fa[...,None])
bl=lambda a,k:sum(sb(np.minimum(a,7.),q*k)*w for q,w in((4,.24),(16,.21),(56,.18),(130,.13)))
A=base[...,:3]*(1-sa[...,None])*(1-fa[...,None])+s[...,:3]*(1-fa[...,None])+f[...,:3]
gain=1.0; lit=tone(A+gain*(E+bl(E,1))); D=np.clip(lit-tone(A),0,1)*edge[...,None]; D*=np.clip((r-.50)/.10,0,1)[...,None]
w=gf(side_only,.8)[...,None]; put('light',D*(1-w),None,90); put('teeth',D*w,None,88)
# how far a point of the ring reaches: by distance and by angle, summed up (light.js reads it to show any part of the ring)
S=rd('seg')[...,:3].sum(-1)*3; S=S+sum(gf(np.minimum(S,S.max()),q/2)*k for q,k in((4,.24),(16,.21),(56,.18),(130,.13)))
H=S.shape[0]; nr,na=64,256; rr=(np.arange(nr)+.0)/(nr-1)*1.6; aa=np.linspace(-180,180,na*4,endpoint=False); RR,AA=np.meshgrid(rr,np.radians(aa),indexing='ij')
q=map_coordinates(gf(S,1.0),[(RR*np.sin(AA))/3.1*H+H/2-.5,(RR*np.cos(AA))/3.1*H+H/2-.5],order=1,mode='nearest'); q=.5*(q+q[:,(-np.arange(na*4))%(na*4)]); q=gaussian_filter1d(q,3,axis=1,mode='wrap'); q=gaussian_filter1d(q,.7,axis=0); q=np.maximum(q,q.max(1,keepdims=True)*1e-6)
C=np.cumsum(q,1); C=C/C[:,-1:]; C=np.concatenate([np.zeros((nr,1)),C],1); xs=np.linspace(0,na*4,na); C=np.stack([np.interp(xs,np.arange(na*4+1),c) for c in C]); v=(np.clip(C,0,1)*65535+.5).astype(np.uint32); Image.fromarray(np.dstack([v>>8,v&255,0*v]).astype(np.uint8)).save(OUT/'spread.png',optimize=True); print('spread.png')
# fine scratches that turn with the dial
rng=np.random.default_rng(9); Q=np.zeros((420,2880)); 
for _ in range(5200):
    i=rng.integers(0,420); L=int(rng.uniform(60,760)); k=rng.integers(0,2880); v=rng.normal()*rng.random()**2; e=np.hanning(L)*v; Q[i,(k+np.arange(L))%2880]+=e
Q=gf(Q,(.55,2),mode=('nearest','wrap')); Q/=Q.std(); B=map_coordinates(Q,[(r-.575)/(.925-.575)*419,((th+180)%360)/360*2880],order=1,mode='grid-wrap'); band=np.clip((r-.585)/.02,0,1)*np.clip((.918-r)/.02,0,1)
lobe=.35+.65*np.clip(tone(f).mean(-1)*1.3-.35,0,1); al=np.clip(np.abs(B)*.055,0,.20)*band; sm=lambda a:np.array(Image.fromarray((np.clip(a,0,1)*255).astype(np.uint8)).resize((900,900),Image.LANCZOS))/255.; put('brush',np.dstack([sm(np.where(B>0,1.,0.))]*3),sm(al),45,alpha_quality=55)
# the room
def room(a,n,k=1.): w=sb(tone(a*k),6); w=sb(w,8); put(n,w,None,96); return w
N=room(rd('wide'),'night'); room(rd('day'),'day',.74)
m=384; n=np.random.default_rng(5).normal(0,1,(m,m)); n=n-gf(n,1.6,mode='wrap'); n/=n.std(); G=np.zeros((m,m,2),np.uint8); G[...,0]=np.where(n>0,255,0); G[...,1]=np.clip(np.abs(n)*5,0,18).round(); Image.fromarray(G,'LA').save(OUT/'grain.png',optimize=True); print('grain.png')
