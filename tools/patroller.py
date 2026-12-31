"""Hornea al patrullero: anatomía MakeHuman (recursos CC0 1.0) + ropa y equipo modelados con campos de distancia.
Uso: python3 tools/patroller.py <makehuman/makehuman/data> [ascii]  ->  src/assets/patroller.bin + src/player/joints.ts"""
import numpy as np, json, sys, zlib
from scipy.spatial import cKDTree
from scipy.ndimage import binary_fill_holes, gaussian_filter, map_coordinates, distance_transform_edt
from skimage.measure import marching_cubes
import fast_simplification
D=sys.argv[1]; rnd=np.random.default_rng(4)
norm=lambda v:v/np.maximum(np.linalg.norm(v,axis=-1,keepdims=True),1e-9)
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))

# ---------------------------------------------------------------- cuerpo
V=[];F=[];grp=''
for l in open(D+'/3dobjs/base.obj'):
    p=l.split()
    if not p: continue
    if p[0]=='v': V.append([float(a) for a in p[1:4]])
    elif p[0]=='g': grp=p[1]
    elif p[0]=='f' and grp=='body':
        i=[int(a.split('/')[0])-1 for a in p[1:]]
        F.append(i[:3])
        if len(i)==4: F.append([i[0],i[2],i[3]])
V=np.array(V); F=np.array(F)
def target(f,w):
    for l in open(D+'/targets/'+f):
        if l[0] in '#\n': continue
        p=l.split(); V[int(p[0])]+=w*np.array([float(a) for a in p[1:4]])
target('macrodetails/caucasian-male-young.target',1)
target('macrodetails/universal-male-young-averagemuscle-averageweight.target',.45)
target('macrodetails/universal-male-young-maxmuscle-averageweight.target',.55)
used=np.unique(F); lo=V[used,1].min(); H=V[used,1].max()-lo
sc=1.80/H; SOLE=.034
V=(V-[0,lo,0])*sc; V=V*[-1,1,-1]; V[:,1]+=SOLE            # mira a -Z, izquierda = -X
sk=json.load(open(D+'/rigs/default.mhskel')); W=json.load(open(D+'/rigs/default_weights.mhw'))['weights']
jt=lambda n:V[sk['joints'][n]].mean(0)
bh=lambda b:jt(sk['bones'][b]['head']); bt=lambda b:jt(sk['bones'][b]['tail'])
# centra en z sobre el tobillo
V[:,2]-=(bh('foot.L')[2]+bh('foot.R')[2])/2-.03

BONES=['pelvis','spine','chest','head','thighL','shinL','footL','uarmL','farmL','handL','thighR','shinR','footR','uarmR','farmR','handR','skiL','skiR','poleL','poleR']
def mapb(b):
    s='L' if b.endswith('.L') else 'R' if b.endswith('.R') else ''; n=b.split('.')[0]
    if n.startswith(('finger','metacarpal','wrist')): return [('hand'+s,1)]
    if n.startswith('lowerarm'): return [('farm'+s,1)]
    if n.startswith('upperarm'): return [('uarm'+s,1)]
    if n.startswith('shoulder'): return [('uarm'+s,.45),('chest',.55)]
    if n.startswith(('clavicle','breast')): return [('chest',1)]
    if n.startswith('upperleg'): return [('thigh'+s,1)]
    if n.startswith('lowerleg'): return [('shin'+s,1)]
    if n.startswith(('foot','toe')): return [('foot'+s,1)]
    if n.startswith('pelvis') or n in('root','spine05'): return [('pelvis',1)]
    if n in('spine04','spine03'): return [('spine',1)]
    if n in('spine02','spine01'): return [('chest',1)]
    if n=='neck01': return [('chest',.6),('head',.4)]
    return [('head',1)]
SW=np.zeros((len(V),len(BONES)))
for b,l in W.items():
    if b not in sk['bones']: continue
    a=np.array(l)
    for n,k in mapb(b): np.add.at(SW[:,BONES.index(n)],a[:,0].astype(int),a[:,1]*k)
SW/=np.maximum(SW.sum(1,keepdims=True),1e-9)

J={'pelvis':(bh('upperleg01.L')+bh('upperleg01.R'))/2,'spine':bh('spine04'),'chest':bh('spine02'),'head':bh('neck02')}
for s in 'LR':
    J['thigh'+s]=bh('upperleg01.'+s);J['shin'+s]=bh('lowerleg01.'+s);J['foot'+s]=bh('foot.'+s)
    J['uarm'+s]=bh('upperarm01.'+s);J['farm'+s]=bh('lowerarm01.'+s);J['hand'+s]=bh('wrist.'+s)
for k in J: 
    if k in('pelvis','spine','chest','head'): J[k][0]=0

# ---- puño: dedos cerrados sobre un tubo
def rot(ax,a):
    x,y,z=norm(np.array(ax,float));c,s=np.cos(a),np.sin(a);C=1-c
    return np.array([[c+x*x*C,x*y*C-z*s,x*z*C+y*s],[y*x*C+z*s,c+y*y*C,y*z*C-x*s],[z*x*C-y*s,z*y*C+x*s,c+z*z*C]])
GRIP={}
V0=V.copy()
for s,sx in(('L',-1),('R',1)):
    k1,k4=bh('finger2-1.'+s),bh('finger5-1.'+s); fd=norm(bh('finger3-1.'+s)-bh('wrist.'+s))
    ax=norm(k1-k4); pn=norm(np.cross(ax,fd))
    if np.dot(pn,[-sx,-1,0])<0: pn=-pn
    newV=np.zeros((len(V),3)); acc=np.zeros(len(V))
    for f in range(1,6):
        M=np.eye(4)
        for q in range(1,4):
            b=f'finger{f}-{q}.{s}'; p=(M@np.append(bh(b),1))[:3]
            if f>1:
                a=np.radians([66,82,48][q-1]); axis=np.cross(fd,pn)
            else:
                a=np.radians([22,30,38][q-1]); axis=norm(np.cross(norm(bt(b)-bh(b)),pn*.9-ax*.25+fd*.35))
            R=np.eye(4);R[:3,:3]=rot(axis,a);T=np.eye(4);T[:3,3]=p;Ti=np.eye(4);Ti[:3,3]=-p
            M=T@R@Ti@M
            if b in W:
                l=np.array(W[b]); i=l[:,0].astype(int); w=l[:,1]
                newV[i]+=(np.c_[V0[i],np.ones(len(i))]@M.T)[:,:3]*w[:,None]; acc[i]+=w
    i=acc>0; V[i]=newV[i]+V0[i]*(1-np.minimum(acc[i],1))[:,None]
    pal=(k1+k4)/2
    GRIP[s]=dict(d=fd,ax=ax,pn=pn,c=pal+pn*.030+fd*.012)

tri=V[F]; ar=np.linalg.norm(np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]),axis=1)
NS=700000; fi=rnd.choice(len(F),NS,p=ar/ar.sum()); u=rnd.random((NS,2)); u=np.where(u.sum(1,keepdims=True)>1,1-u,u)
PS=tri[fi,0]+u[:,:1]*(tri[fi,1]-tri[fi,0])+u[:,1:]*(tri[fi,2]-tri[fi,0]); NN=norm(np.cross(tri[fi,1]-tri[fi,0],tri[fi,2]-tri[fi,0]))
tree=cKDTree(PS)
G0=np.array([V[used,0].min()-.06,-.04,V[used,2].min()-.08]);h=.006
dim=np.ceil((np.array([V[used,0].max()+.06,1.95,V[used,2].max()+.08])-G0)/h).astype(int)
occ=np.zeros(dim,bool); ix=np.round((PS-G0)/h).astype(int); occ[tuple(ix.T)]=True
fill=binary_fill_holes(occ)
X,Y,Z=np.meshgrid(*[G0[a]+np.arange(dim[a])*h for a in range(3)],indexing='ij'); P=np.stack([X,Y,Z],-1)
far=distance_transform_edt(~occ)*h; Dm=np.where(fill,-far,far); near=far<.035
q=P[near]; dd,ii=tree.query(q,workers=-1); sg=np.einsum('ij,ij->i',q-PS[ii],NN[ii])
s=np.where(dd<.009,np.sign(sg),np.where(fill[near],-1,1)); Dm[near]=dd*np.where(s==0,1,s)
print('rejilla',dim,'altura',V[used,1].max())
B1=gaussian_filter(Dm,.007/h); B2=gaussian_filter(Dm,.016/h); B3=gaussian_filter(Dm,.028/h)

# ---------------------------------------------------------------- utilidades de campo
def smin(k,*a):
    d=a[0]
    for b in a[1:]:
        t=np.clip(.5+.5*(b-d)/k,0,1); d=b*(1-t)+d*t-k*t*(1-t)
    return d
def smax(k,*a): return -smin(k,*[-b for b in a])
class Fld:
    """campo de cuerpo muestreado en una rejilla propia"""
    def __init__(s,lo,hi,h):
        s.lo=np.array(lo,float);s.h=h;n=np.ceil((np.array(hi)-lo)/h).astype(int)+1
        s.x,s.y,s.z=np.meshgrid(*[s.lo[a]+np.arange(n[a])*h for a in range(3)],indexing='ij'); s.p=np.stack([s.x,s.y,s.z],-1)
    def body(s,A): return map_coordinates(A,((s.p-G0)/h_).reshape(-1,3).T,order=1,mode='nearest').reshape(s.x.shape)
h_=h
def cap(p,a,b,r0,r1,sz=1):
    a,b=np.array(a,float),np.array(b,float);S=np.array([1,1,1/sz]);pa=(p-a)*S;ba=(b-a)*S
    t=np.clip((pa@ba)/(ba@ba),0,1); return np.linalg.norm(pa-t[...,None]*ba,axis=-1)-(r0+(r1-r0)*t)
def ell(p,c,r):
    q=(p-np.array(c))/np.array(r);k=np.linalg.norm(q,axis=-1);return (k-1)*min(r)
def box(p,c,b,r,R=None):
    q=p-np.array(c)
    if R is not None:q=q@R
    q=np.abs(q)-(np.array(b)-r);return np.linalg.norm(np.maximum(q,0),axis=-1)+np.minimum(q.max(-1),0)-r
def noise3(p,f,seed):
    r=np.random.default_rng(seed);g=gaussian_filter(r.standard_normal((48,48,48)),1.0,mode='wrap');g/=g.std()
    return map_coordinates(g,(p*f+seed*3.7).reshape(-1,3).T%48,order=1,mode='grid-wrap').reshape(p.shape[:-1])

PARTS=[]   # (verts, faces, normales, mat, pesos, detalle)
def emit(f,d,mat,skin,tris,lod,extra=None):
    v,fa,_,_=marching_cubes(np.pad(d,1,constant_values=.05),0.0); 
    v=(v-1)*f.h+f.lo; fa=fa[:,::-1]
    g=np.stack(np.gradient(d,f.h),-1)
    def nrm(v):
        c=((v-f.lo)/f.h).T; return norm(np.stack([map_coordinates(g[...,a],c,order=1,mode='nearest') for a in range(3)],-1))
    # orientación coherente con el gradiente
    t=v[fa]; n=np.cross(t[:,1]-t[:,0],t[:,2]-t[:,0]); 
    if np.mean(np.einsum('ij,ij->i',n,nrm(t.mean(1))))<0: fa=fa[:,::-1]
    out=[]
    for want in(tris,lod):
        if want==0: out.append(None);continue
        r=max(0,1-want/len(fa)); a,b=fast_simplification.simplify(v.astype(np.float32),fa.astype(np.int32),target_reduction=r) if r>0 else (v,fa)
        out.append((a,b,nrm(a)))
    PARTS.append((out,mat,skin))
def rigid(b): return lambda v:np.eye(len(BONES))[np.full(len(v),BONES.index(b))]
bt_v=cKDTree(V[used]); 
def cloth(only=None,soft=10):
    def f(v):
        d,i=bt_v.query(v,k=soft); w=1/(d+.012)**2; w/=w.sum(1,keepdims=True); s=(SW[used][i]*w[...,None]).sum(1)
        if only is not None:
            m=np.zeros(len(BONES)); m[[BONES.index(b) for b in only]]=1; s=s*m; bad=s.sum(1)<1e-4; s[bad,BONES.index(only[0])]=1
        return s/s.sum(1,keepdims=True)
    return f

hx=J['pelvis']; hem=J['pelvis'][1]-.055; neck=J['head']; top=V[used,1].max()
print({k:np.round(v,3).tolist() for k,v in J.items()})
eye=(jt('eye.L____head')+jt('eye.R____head'))/2; print('ojo',eye,'cima',top)

# ================================================================ chaqueta
wr=[J['hand'+s] for s in 'LR']; el=[J['farm'+s] for s in 'LR']; sh=[J['uarm'+s] for s in 'LR']
f=Fld([-.80,hem-.05,-.26],[.80,neck[1]+.16,.28],.0062); ax=np.abs(f.x)
arm=ss(sh[1][0]+.01,sh[1][0]+.07,ax)
b=f.body(B3)*(1-arm)+f.body(B2)*arm
along=[((f.p-el[i])@norm(wr[i]-el[i])) for i in(0,1)]; L2=np.linalg.norm(wr[1]-el[1]); al=np.where(f.x<0,along[0],along[1])
thick=.021+.010*ss(1.25,hem,f.y)*(1-arm)+.004*arm+.006*arm*ss(.02,L2-.06,al)
# pliegues: arrugas transversales en codo, axila y cintura; caída vertical en el faldón
n1=noise3(f.p*[1,1,1],22,1); n2=noise3(f.p,46,2)
ela=np.where(f.x<0,((f.p-sh[0])@norm(el[0]-sh[0])),((f.p-sh[1])@norm(el[1]-sh[1]))); La=np.linalg.norm(el[1]-sh[1])
wave=lambda t,fq,ph:1-np.abs(np.sin(t*fq+ph))**.8*1.0
elb=np.exp(-((al)/.075)**2)*arm
fold=elb*(wave(al,62,n1*1.1)-.5)*.0085
fold+=arm*np.exp(-((al-L2+.05)/.05)**2)*(wave(al,85,n1*1.0)-.5)*.007
fold+=arm*(wave(ela,30,n1*1.6+f.y*8)-.5)*.0048*ss(-.02,.08,ela)
wst=np.exp(-((f.y-(hem+.17))/.075)**2)*(1-arm)
fold+=wst*(wave(f.y,55,n1*1.4+f.x*7*np.sign(f.x))-.5)*.0085
fold+=(1-arm)*(n1*.0020+ (wave(f.x*.8+f.z*.8,34,n1*1.5)-.5)*.004*ss(hem+.14,hem,f.y))
fold+=n2*.0007
j=b-thick+fold*-1
low=hem-.012*np.cos(f.x*9)+.018*ss(0,.12,f.z)
j=smax(.012,j,low-f.y)
j=smax(.008,j,al-(L2-.012)*1.0+(1-arm)*1.0*-9)
# cuello alto con borde, hueco por dentro
ctop=neck[1]+.062+(-f.z)*.12
j=smax(.010,j,f.y-ctop)
inn=np.maximum(f.body(B1)-.013,neck[1]+.012-f.y+(-f.z)*.2)
j=smax(.004,j,-inn)
# capucha recogida
hood=smin(.03,ell(f.p,[0,neck[1]-.002,neck[2]+.098],[.105,.040,.038]),ell(f.p,[-.075,neck[1]+.012,neck[2]+.055],[.05,.036,.05]),ell(f.p,[.075,neck[1]+.012,neck[2]+.055],[.05,.036,.05]))+n1*.0022
j=smin(.012,j,np.maximum(hood,-(f.body(B1)-.02)))
# puños ajustables y bolsillos con relieve
for i,s in((0,-1),(1,1)):
    a=along[i]; r=np.linalg.norm(f.p-el[i]-a[...,None]*norm(wr[i]-el[i]),axis=-1)
    j=np.where((f.x*s>0),smin(.004,j,np.maximum(j-.0035,np.abs(a-(L2-.032))-.016)),j)
pk=lambda cx,cy,w,hh:np.maximum(np.maximum(np.abs(ax-cx)-w,np.abs(f.y-cy)-hh),f.z)
j=smin(.006,j,np.maximum(j-.0055,smax(.012,pk(.088,hem+.095,.056,.062),pk(.088,hem+.095,.056,.062))))
j=smin(.006,j,np.maximum(j-.0050,pk(.082,neck[1]-.175,.048,.058)))
emit(f,j,0,cloth(['pelvis','spine','chest','head','uarmL','farmL','uarmR','farmR','thighL','thighR']),9200,1500); JK=(f,j)

# ================================================================ pantalón
ank=J['footL'][1]
f=Fld([-.36,ank-.03,-.26],[.36,hem+.10,.26],.0062); kn=J['shinL'][1]; n1=noise3(f.p,22,5); n2=noise3(f.p,46,6)
b=f.body(B2); c0=.018+.012*ss(kn,ank+.03,f.y)+.004*ss(kn,hem,f.y)
fold=np.exp(-((f.y-kn)/.09)**2)*(wave(f.y,56,n1*1.2+f.x*8)-.5)*.0095*(.55+.45*ss(-.03,.05,f.z))
fold+=np.exp(-((f.y-ank-.075)/.06)**2)*(wave(f.y,74,n1*1.3)-.5)*.0095
fold+=np.exp(-((f.y-hem+.05)/.07)**2)*(wave(f.y*.8+np.abs(f.x)*.9,48,n1*1.4)-.5)*.0075
fold+=(wave(f.x+f.z,26,n1*1.8)-.5)*.0045+n1*.0016+n2*.0006
# la bota ensancha el bajo
bt_=lambda i:cap(f.p,J['foot'+i]+[0,-.05,.005],J['foot'+i]*.45+J['shin'+i]*.55,.092,.074,1.12)
p=smin(.03,b-c0,np.minimum(bt_('L'),bt_('R')))-fold
p=np.minimum(np.where(f.x<0,p,1),np.where(f.x>=0,p,1))
p=smax(.010,p,(ank+.012)-f.y,f.y-(hem+.07))
emit(f,p,1,cloth(['pelvis','thighL','thighR','shinL','shinR']),5200,900)

# ================================================================ cara y cuello
f=Fld([-.12,neck[1]-.05,-.2],[.12,top+.02,.14],.0042)
fc=smax(.004,f.body(Dm),(neck[1]-.03)-f.y); fc=smax(.004,fc,f.y-(eye[1]+.05))
emit(f,fc,2,rigid('head'),2600,260)

# ================================================================ casco
f=Fld([-.17,eye[1]-.17,-.24],[.17,top+.07,.22],.0045); hz=f.z-eye[2]
hs=smin(.05,f.body(B3)-.024,ell(f.p,[0,eye[1]+.055,eye[2]+.085],[.104,.112,.133])-.012)
brim=eye[1]+.052+.10*np.clip(-(hz-.03),-1,0)                          # frente recta, sube apenas
edge=np.where(hz<.045,eye[1]+.048,eye[1]+.048-(hz-.045)*2.2); edge=np.maximum(edge,eye[1]-.088+.10*ss(.10,.17,hz))
shell=smax(.007,hs,edge-f.y)
visor=smax(.006,ell(f.p,[0,eye[1]+.052,eye[2]-.012],[.088,.012,.048]),hz-.03)
shell=smin(.012,shell,visor)
inner=np.maximum(f.body(B1)-.006,-1); shell=smax(.004,shell,-inner)
# ventilaciones alargadas
for cx in(.030,.062):
    v=box(np.stack([np.abs(f.x)-cx,f.y-top,hz-.085],-1),[0,0,0],[.0075,.05,.040],.0070)
    shell=smax(.004,shell,-np.maximum(v,-(hs+.010)))
g=smax(.003,np.abs(hs+.000)-.0022,np.abs(np.abs(f.x)-.0455+hz*.05)-.0016)
shell=smax(.002,shell,-np.maximum(np.abs(np.abs(f.x)-.0460)-.0016,-(hs+.0035)))
emit(f,shell,3,rigid('head'),3000,420)
# ---- gafas: marco, lente y cinta
f=Fld([-.15,eye[1]-.09,-.26],[.15,eye[1]+.11,.20],.0036); hz=f.z-eye[2]
R0=.108; cyl=np.sqrt((f.x*.93)**2+(f.z-(eye[2]+.062))**2)-R0
gy=f.y-(eye[1]-.002); w=np.abs(f.x)
prof=smax(.02,w-.083,np.abs(gy)-.043)+.0; nose=np.sqrt(f.x**2+(gy+.052)**2)-.024; prof=smax(.012,prof,-nose)
lens=np.maximum(np.abs(cyl-.004-.010*np.exp(-(gy/.05)**2))-.004,prof+.0065); 
emit(f,smax(.002,lens,hz-.03),4,rigid('head'),900,130)
frame=smax(.004,np.abs(cyl+.012)-.022,prof); frame=smax(.003,frame,-np.maximum(prof+.0095,-(cyl+.004))); frame=np.maximum(frame,-(f.body(B1)-.001))
emit(f,smax(.003,frame,hz-.045),5,rigid('head'),1500,160)
hs=smin(.05,f.body(B3)-.024,ell(f.p,[0,eye[1]+.055,eye[2]+.085],[.104,.112,.133])-.012)
band=smax(.002,np.abs(hs-.0015)-.0030,np.abs(gy-.012-hz*.10)-.019); band=np.maximum(band,.018-hz)
emit(f,band,5,rigid('head'),900,140)

# ================================================================ guantes
for s,sx in(('L',-1),('R',1)):
    w=J['hand'+s];g=GRIP[s];c=g['c']; lo=np.minimum(w,c)-.10;hi=np.maximum(w,c)+.10
    f=Fld(lo,hi,.0042); d=smin(.010,f.body(Dm)-.0050,f.body(B1)-.0045)
    r=f.p-c; ta=r@g['ax']; tube=np.linalg.norm(r-ta[...,None]*g['ax'],axis=-1)-.0145
    d=smax(.004,d,-np.maximum(tube,np.abs(ta)-.09))
    aw=(f.p-w)@norm(g['d']); d=smax(.004,d,-aw-.028)
    fa=norm(w-J['farm'+s]); cu=cap(f.p,w-fa*.035,w+g['d']*.022,.047,.040); cu=smax(.004,cu,-aw-.030)
    d=smin(.010,d,cu)
    # acolchado del dorso
    n=noise3(f.p,40,9); d=d-.0014*n*0-.0022*np.exp(-(((r@-g['pn'])-.045)/.02)**2)*(wave(aw,95,0)-.4)
    emit(f,d,6,rigid('hand'+s),1700,220)

# ================================================================ botas
for s,sx in(('L',-1),('R',1)):
    a=J['foot'+s]; cx=a[0]; f=Fld([cx-.09,-.006,-.24],[cx+.09,ank+.24,.17],.0050)
    x=f.x-cx; q=np.stack([x,f.y,f.z],-1)
    lower=smin(.03,box(q,[0,.052,-.045],[.050,.046,.150],.034),box(q,[0,.085,.040],[.046,.085,.068],.036))
    lower=smin(.03,lower,ell(q,[0,.085,-.075],[.044,.040,.085]))
    sole=smin(.006,box(q,[0,.010,-.128],[.036,.011,.062],.006),box(q,[0,.012,.075],[.036,.013,.052],.006))
    cuff=cap(q,[0,ank+.02,.030],[0,ank+.185,-.022],.060,.066,1.16)
    cuff=smax(.008,cuff,f.y-(ank+.20)+(f.z)*-.25,-(f.y-(ank-.028)+f.z*.25))
    bt=smin(.010,smin(.008,lower,sole),cuff)
    bt=smax(.003,bt,-np.maximum(np.abs(f.y-(ank-.024)+f.z*.25)-.0022,-(bt+.004)))
    for yy,zz in((.074,-.105),(.098,-.050),(ank+.045,-.038),(ank+.105,-.055)):
        bk=box(q,[0,yy,zz],[.078,.0075,.0125],.004); bt=np.minimum(bt,np.maximum(bk,bt-.0055))
        bt=np.minimum(bt,box(q,[sx*.058,yy+.002,zz+.004],[.008,.0085,.024],.003))
    bt=np.minimum(bt,np.maximum(bt-.0035,np.abs(f.y-(ank+.165)-f.z*.25)-.016))
    def bsk(v,s=s):
        w=np.zeros((len(v),len(BONES)));k=ss(ank+.005,ank+.085,v[:,1]);w[:,BONES.index('foot'+s)]=1-k;w[:,BONES.index('shin'+s)]=k;return w
    emit(f,bt,7,bsk,2000,240)

# ================================================================ mochila médica, tirantes y radio
back=V[used][(np.abs(V[used,1]-(neck[1]-.22))<.05)&(np.abs(V[used,0])<.05),2].max()+.018; cy=neck[1]-.235
f=Fld([-.21,cy-.27,back-.04],[.21,cy+.27,back+.24],.0056); x,y,z=np.abs(f.x),f.y-cy,f.z-back
q=np.stack([f.x,y,z],-1); n1=noise3(f.p,16,12)
bulge=.010*np.cos(np.clip(f.x/.15,-1,1)*1.4)*np.cos(np.clip(y/.22,-1,1)*1.4)
m=box(q,[0,-.005,.070],[.142,.212,.068],.045)-bulge
lid=box(q,[0,.196,.070],[.136,.040,.078],.034)
pock=box(q,[0,-.070,.140],[.108,.108,.034],.026)-bulge*.5
side=box(np.stack([x-.150,y+.085,z-.062],-1),[0,0,0],[.022,.088,.044],.020)
pk=smin(.008,m,lid); pk=smin(.007,pk,pock,side)-n1*.0016
pk=smax(.003,pk,-np.maximum(np.abs(y-.150)-.0022,-(pk+.005)))
emit(f,pk,8,cloth(['chest']),3000,420)
# correas de compresión, asa y casa portaesquís
st=np.minimum(np.maximum(np.maximum(np.abs(x-.074)-.0100,np.abs(pk-.0008)-.0040),-(z-.03)),np.maximum(np.maximum(np.abs(y-.062)-.0080,np.abs(pk-.0008)-.0040),-(z-.02)))
st=np.minimum(st,box(np.stack([x-.074,y-.112,z-.142],-1),[0,0,0],[.015,.017,.006],.003))
hd=np.abs(np.sqrt((f.x/.9)**2+(y-.225)**2)-.036)-.0055; hd=np.maximum(np.maximum(hd,.222-y),np.abs(z-.03)-.008); st=np.minimum(st,hd)
emit(f,st,9,rigid('chest'),1500,130)
jf,jd=JK
f=Fld([-.22,hem+.02,-.26],[.22,neck[1]+.09,.22],.0056); jj=map_coordinates(jd,((f.p-jf.lo)/jf.h).reshape(-1,3).T,order=1,mode='nearest').reshape(f.x.shape)
x=np.abs(f.x); cxs=.092+.022*ss(neck[1]-.02,neck[1]-.24,f.y)*(f.z<0.02)
off=np.abs(jj-.006)-.0065
sp=smax(.004,off,np.abs(x-cxs)-(.029-.010*ss(neck[1]-.17,neck[1]-.23,f.y)*(f.z<0)),cy-.02-f.y,f.y-(neck[1]-.040))
bl=smax(.003,np.abs(jj-.004)-.0035,np.abs(f.y-(neck[1]-.150))-.0095,f.z,x-.125)
hb=smax(.004,np.abs(jj-.006)-.0060,np.abs(f.y-(hem+.155))-.0185)
hb=np.minimum(hb,np.maximum(box(np.stack([f.x,f.y-(hem+.155),f.z],-1),[0,0,0],[.030,.022,.4],.006),np.maximum(np.abs(jj-.011)-.008,f.z)))
hb=np.minimum(hb,np.maximum(box(np.stack([f.x,f.y-(neck[1]-.150),f.z],-1),[0,0,0],[.016,.014,.4],.004),np.maximum(np.abs(jj-.008)-.006,f.z)))
emit(f,np.minimum(np.minimum(sp,bl),hb),9,cloth(['chest','spine','pelvis'],24),3400,420)
# radio en el tirante izquierdo (pecho) con antena y cable
fr=V[used][(np.abs(V[used,1]-(neck[1]-.13))<.03)&(np.abs(V[used,0]+.10)<.03),2].min()-.045
f=Fld([-.17,neck[1]-.24,fr-.05],[-.03,neck[1]+.12,fr+.07],.0040); q=f.p-[-.101,neck[1]-.125,fr]
rd=box(q,[0,0,0],[.0280,.050,.0165],.007); rd=np.minimum(rd,box(q,[.012,.056,.002],[.0065,.010,.0065],.003)); 
rd=np.minimum(rd,cap(q,[-.017,.05,.003],[-.019,.118,.006],.0062,.0042)); rd=smax(.002,rd,-box(q,[0,-.018,-.018],[.018,.018,.004],.002))
rd=np.minimum(rd,cap(q,[.012,-.052,0],[.050,-.085,.022],.0035,.0035))
emit(f,rd,10,rigid('chest'),900,110)

# ================================================================ esquís, fijaciones y bastones (en su propio espacio)
def loft():
    L0,L1,N=-1.02,.74,34;p=[];fa=[]
    half=lambda z:(lambda t:(.0375+.0225*(abs(t-.56)/.56)**2)*(np.sqrt(max(0,1-(1-t/.075)**2*.985)) if t<.075 else 1)*(np.sqrt(1-((t-.975)/.025)**2*.6) if t>.975 else 1))((z-L0)/(L1-L0))
    lift=lambda z:.13*(max(0,L0+.26-z)/.26)**2.1+.022*(max(0,z-(L1-.1))/.1)**2
    rows=[(-1,0),(-1,.011),(-.80,.0165),(.80,.0165),(1,.011),(1,0)]
    for i in range(N+1):
        t=i/N; z=L0+(L1-L0)*((t/.2)**1.5*.2 if t<.2 else t); th=.75+.6*np.exp(-((z+.02)/.42)**2)
        for a,b in rows:p.append([a*half(z),lift(z)+b*th,z])
    m=len(rows)
    for i in range(N):
        for k in range(m):
            a=i*m+k;b=i*m+(k+1)%m;fa+=[[a,b,a+m],[b,b+m,a+m]]
    return np.array(p),np.array(fa)
def flat(v,fa):   # vértices partidos por arista viva
    t=v[fa];n=norm(np.cross(t[:,1]-t[:,0],t[:,2]-t[:,0]));key={};vv=[];nn=[];ff=[]
    for i,tr in enumerate(fa):
        r=[]
        for q in tr:
            k=(q,)+tuple(np.round(n[i]*2.2).astype(int))
            if k not in key:key[k]=len(vv);vv.append(v[q]);nn.append(np.zeros(3))
            nn[key[k]]+=n[i];r.append(key[k])
        ff.append(r)
    return np.array(vv),np.array(ff),norm(np.array(nn))
sv,sf=loft(); t=sv[sf]; 
if np.mean(np.cross(t[:,1]-t[:,0],t[:,2]-t[:,0])[:,1]*np.where(t.mean(1)[:,1]>.012,1,0))<0: sf=sf[:,::-1]
S_=flat(sv,sf)
f=Fld([-.055,.006,-.32],[.055,.105,.26],.0046);q=f.p
bd=np.minimum(box(q,[0,.034,-.195],[.032,.018,.050],.009),box(q,[0,.058,-.180],[.027,.016,.028],.009))
bd=np.minimum(bd,np.minimum(box(q,[0,.034,.150],[.031,.018,.060],.009),smin(.008,box(q,[0,.062,.165],[.027,.026,.030],.010),box(q,[0,.075,.205],[.019,.007,.036],.005))))
bd=np.minimum(bd,box(q,[0,.024,0],[.026,.006,.20],.004))
for s in 'LR':
    PARTS.append(([S_,S_],11,rigid('ski'+s))); emit(f,bd,5,rigid('ski'+s),700,70)
def tube(rings,k=8,ax=1):
    p=[];fa=[]
    for y,r in rings:
        for i in range(k):a=i/k*2*np.pi;p.append([np.cos(a)*r,y,np.sin(a)*r])
    for j in range(len(rings)-1):
        for i in range(k):a=j*k+i;b=j*k+(i+1)%k;fa+=[[a,b,a+k],[b,b+k,a+k]]
    v=np.array(p);fa=np.array(fa);t=v[fa];n=np.cross(t[:,1]-t[:,0],t[:,2]-t[:,0]);c=t.mean(1)*[1,0,1]
    if np.einsum('ij,ij->i',n,c).sum()<0:fa=fa[:,::-1]
    return flat(v,fa)
for s in 'LR':
    PARTS.append(([tube([(-1.12,.0045),(-1.07,.0056),(-.07,.0088)],7),tube([(-1.12,.006),(-.07,.009)],3)],12,rigid('pole'+s)))
    gp=tube([(.082,.004),(.080,.0165),(.055,.0175),(.030,.0148),(.0,.0142),(-.04,.0140),(-.075,.0135),(-.080,.009)],9); PARTS.append(([gp,None],5,rigid('pole'+s)))
    bk=tube([(-1.075,.006),(-1.070,.030),(-1.062,.045),(-1.057,.045),(-1.052,.010)],12); PARTS.append(([bk,None],5,rigid('pole'+s)))

# ---------------------------------------------------------------- oclusión con todo el equipo puesto
RIG={'skiL','skiR','poleL','poleR'}
allv=[];
for out,mat,skin in PARTS[:-10 if False else None]:
    v,fa,n=out[0]
    if mat in(11,12) or np.abs(v[:,1]).max()<.3 and mat==5 or v[:,1].min()<-.5: continue
    t=v[fa];a=np.linalg.norm(np.cross(t[:,1]-t[:,0],t[:,2]-t[:,0]),axis=1)
    k=min(120000,int(a.sum()*150000)+500);fi=rnd.choice(len(fa),k,p=a/a.sum());u=rnd.random((k,2));u=np.where(u.sum(1,keepdims=True)>1,1-u,u)
    allv.append(t[fi,0]+u[:,:1]*(t[fi,1]-t[fi,0])+u[:,1:]*(t[fi,2]-t[fi,0]))
A=np.concatenate(allv); g0=A.min(0)-.12; hh=.008; dm=np.ceil((A.max(0)+.12-g0)/hh).astype(int)
oc=np.zeros(dm,bool);oc[tuple(np.round((A-g0)/hh).astype(int).T)]=True;oc=binary_fill_holes(oc)
OD=gaussian_filter((distance_transform_edt(~oc)-distance_transform_edt(oc)).astype(float)*hh,.7)
def ao(v,n,mat):
    r=np.zeros(len(v));w=0
    for d,k in((.018,1),(.036,1.1),(.065,1.1),(.11,.9)):
        s=map_coordinates(OD,((v+n*d-g0)/hh).T,order=1,mode='nearest'); r+=k*np.clip(s/d,0,1);w+=k
    return np.clip(r/w*1.12,.12,1)

raw=[];info=[]
allp=np.concatenate([o[0][0] for o,_,_ in PARTS]);qo=allp.min(0)-.001;qs=(allp.max(0)+.001-qo)/65535
for lod in(0,1):
    P_,N_,M_,A_,I_,W_,Fz=[],[],[],[],[],[],[];base=0
    for out,mat,skin in PARTS:
        o=out[lod]
        if o is None: continue
        v,fa,n=o; w=skin(v); od=np.argsort(-w,1)[:,:3]; ww=np.take_along_axis(w,od,1); ww/=ww.sum(1,keepdims=True)
        # reordena para caché y compresión
        world=mat in(11,12) or skin(v[:1])[0,16:].any()
        P_.append(v);N_.append(n);M_.append(np.full(len(v),mat));A_.append(np.ones(len(v)) if world else ao(v,n,mat));I_.append(od);W_.append(ww);Fz.append(np.asarray(fa)+base);base+=len(v)
    P_,N_,M_,A_,I_,W_,Fz=map(np.concatenate,(P_,N_,M_,A_,I_,W_,Fz))
    # orden por primera aparición
    fl=Fz.reshape(-1);_,first=np.unique(fl,return_index=True);order=fl[np.sort(first)];inv=np.full(len(P_),-1);inv[order]=np.arange(len(order));Fz=inv[Fz];P_,N_,M_,A_,I_,W_=[a[order] for a in(P_,N_,M_,A_,I_,W_)]
    n_=len(P_);wi=np.round(W_[:,:2]*255).astype(np.uint8)
    qp=np.round((P_-qo)/qs).astype(np.int64)
    def dz(a):d=np.diff(a,axis=0,prepend=0)&0xffff;d=np.where(d>32767,d-65536,d);z=np.where(d>=0,2*d,-2*d-1).astype(np.uint32)&0xffff;return z
    z=dz(qp); zf=dz(Fz.reshape(-1,1)&0xffff)[:,0]
    assert n_<65536
    for a in(z[:,0],z[:,1],z[:,2],zf):raw+=[(a&255).astype(np.uint8).tobytes(),(a>>8).astype(np.uint8).tobytes()]
    nq=np.round(norm(N_)*127).astype(np.int8)
    for a in range(3):raw.append(np.diff(nq[:,a].astype(np.int16),prepend=0).astype(np.uint8).tobytes())
    raw+=[M_.astype(np.uint8).tobytes(),np.round(A_*255).astype(np.uint8).tobytes()]
    for a in range(3):raw.append(I_[:,a].astype(np.uint8).tobytes())
    for a in range(2):raw.append(wi[:,a].tobytes())
    info.append((n_,len(Fz)));print('lod',lod,n_,'vértices',len(Fz),'triángulos')
b=zlib.compress(b''.join(raw),9)[2:-4];open('src/assets/patroller.bin','wb').write(b);print(len(b)/1024,'KB')
r=lambda a:[round(float(x),4) for x in a]
eyeY=float(eye[1])
open('src/player/joints.ts','w').write(f'''/** Generado por tools/patroller.py. Pose de reposo (m), mirando a -Z, derecha = +X. */
export const BONES = {json.dumps(BONES)} as const;
export type BoneName = (typeof BONES)[number];
type V3 = [number, number, number];
export const REST: Record<string, V3> = {json.dumps({k:r(v) for k,v in J.items()})};
/** Agarre: centro del tubo, eje (hacia el pulgar), dirección de los nudillos y normal de la palma. */
export const GRIP: Record<'L' | 'R', {{ c: V3; ax: V3; d: V3; pn: V3 }}> = {json.dumps({s:{k:r(g[k]) for k in('c','ax','d','pn')} for s,g in GRIP.items()})};
export const EYE: V3 = {json.dumps(r(eye))};
export const HEM = {hem:.4f}, NECK = {neck[1]:.4f}, PACK_Y = {cy:.4f}, PACK_Z = {back:.4f}, ANKLE = {ank:.4f};
export const MESH = {{ lods: {json.dumps(info)}, o: {json.dumps([float(a) for a in qo])}, s: {json.dumps([float(a) for a in qs])} }};
''')
