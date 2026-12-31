# Hoja de contacto: python3 scripts/hoja.py salida.jpg columnas ancho imagen...
import sys
from PIL import Image
o,c,w,n=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]),sys.argv[4:]
a=[Image.open(x).convert('RGB') for x in n]; a=[i.resize((w,round(i.height*w/i.width)),Image.LANCZOS) for i in a]; h=max(i.height for i in a)
s=Image.new('RGB',(w*c,h*-(-len(a)//c)))
for i,m in enumerate(a): s.paste(m,(i%c*w,i//c*h))
s.save(o,quality=86)
