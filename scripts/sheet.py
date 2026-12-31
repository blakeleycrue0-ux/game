# Hoja de contacto: python3 scripts/sheet.py salida columnas nombres...
import sys
from PIL import Image
o,c,n=sys.argv[1],int(sys.argv[2]),sys.argv[3:]
a=[Image.open(f'shots/{x}.png').convert('RGB') for x in n]; w,h=a[0].size
s=Image.new('RGB',(w*c,h*-(-len(a)//c)))
for i,m in enumerate(a): s.paste(m,(i%c*w,i//c*h))
s.save('shots/'+o)
