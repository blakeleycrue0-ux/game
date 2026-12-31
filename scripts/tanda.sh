#!/bin/bash
# tanda.sh <carpeta> <prefijo> <escenas…>: escenas en serie sobre la versión compilada (A=1: sobre la copia v0.6)
d=$1; p=$2; shift 2; h=jugar/mountain-rescue.html; [ -n "$A" ] && h=jugar/anteriores/mountain-rescue-v0.6.html
for n in "$@"; do timeout ${T:-100} node scripts/evidencia.mjs $n --html=$h --dir=Docs/Capturas/$d --pre=$p --size=${S:-1280x720} $X 2>&1 | grep -E "Error|ERROR|sin escena" ; done; true
