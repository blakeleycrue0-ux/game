"""Hornea la cordillera: relieve real de los Alpes berneses remuestreado al sistema de ejes del juego.
Entrada: mosaicos Terrarium z=12 unidos (ver Docs/RECURSOS.md). Salida: src/assets/alps.bin (deflate)."""
import numpy as np, zlib, sys
from scipy.ndimage import map_coordinates, median_filter
S=sys.argv[1]
H=np.concatenate([np.load(S+'/dem/berna.npy'),np.load(S+'/dem/valais.npy')],0); px=26.3
cy,cx,a,off=452,1663,3.49,1818.38
N,ST,X0,Z0=768,24,-9216,-12800
z,x=np.mgrid[0:N,0:N]; x=x*ST+X0; z=z*ST+Z0+1232
c,s=np.cos(a),np.sin(a)
v=cy+(s*x+c*z)/px; u=cx+(c*x-s*z)/px
print('rango',v.min(),v.max(),u.min(),u.max(),H.shape)
med=median_filter(H,5); bad=np.abs(H-med)>45; H=np.where(bad,med,H); print('espurios',bad.sum())
G=map_coordinates(H,[v,u],order=3,mode='nearest')-off
q=np.round(G*2).astype(np.int32)+2048*2
assert q.min()>=0 and q.max()<65536, (q.min(),q.max())
# predictor de plano: residuos pequeños, comprime mucho mejor
p=np.zeros_like(q); p[1:,1:]=q[1:,:-1]+q[:-1,1:]-q[:-1,:-1]; p[0,1:]=q[0,:-1]; p[1:,0]=q[:-1,0]
d=(q-p); zz=np.where(d>=0,d*2,-d*2-1).astype(np.uint16)
raw=(zz&255).astype(np.uint8).tobytes()+(zz>>8).astype(np.uint8).tobytes()
out=zlib.compress(raw,9)[2:-4]
open('src/assets/alps.bin','wb').write(out); print(len(out),G.min(),G.max())
np.save(S+'/alps.npy',G.astype(np.float32))
