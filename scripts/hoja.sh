#!/bin/bash
# hoja.sh <columnas> <salida> <escena...>: capturas en tres procesos y hoja de contacto
c=$1; o=$2; shift 2; a=("$@"); n=${#a[@]}
for i in 0 1 2; do l=(); for ((k=i;k<n;k+=3)); do l+=("${a[k]}"); done; [ ${#l[@]} -gt 0 ] && timeout 100 node scripts/shots.mjs "${l[@]}" --q=${Q:-alta} --size=${S:-960x600} --pre=n_ & done 2>&1 | grep -iE "error|warn" | head; wait
python3 scripts/sheet.py $o $c "${a[@]/#/n_}"
