#!/bin/sh
# Hoja de contacto de varias capturas
cd "$(dirname "$0")/../shots" && python3 - "$@" <<'P'
import sys
from PIL import Image
ims=[Image.open(n+'.png').convert('RGB') for n in sys.argv[2:]]
W=800;ims=[i.resize((W,int(i.height*W/i.width))) for i in ims]
c=2;h=ims[0].height;r=-(-len(ims)//c)
o=Image.new('RGB',(W*c,h*r))
for k,i in enumerate(ims):o.paste(i,((k%c)*W,(k//c)*h))
o.save(sys.argv[1])
P
