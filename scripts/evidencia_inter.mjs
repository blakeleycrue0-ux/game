// Evidencias de las interacciones (rama v0.9-interacciones). Uso: node scripts/evidencia.mjs <escena> --dir=…
export default ({ ev, shot, film, arg, page }) => {
  /** cámara en ejes del helicóptero (derecha, arriba, atrás) */
  const H = `const H=(x,y,z)=>{ const p=g.heli.root.localToWorld(new game.THREE.Vector3(x,y,z)); return [p.x,p.y,p.z]; };`;
  return {
    h_dentro: async () => {
      await ev(`E.shift(12); g.walk.place(-30,20,0); E.sim(.5); window.M=g.heli.root.children; window.HH=(x,y,z)=>{ const v=g.heli.pos.clone().set(x,y,z).applyMatrix4(g.heli.root.matrixWorld); return [v.x,v.y-game.world.height(v.x,v.z),v.z]; }; for(const i of [0,1,3]) M[i].visible=false; g.heli.doors.fill(1); g.heli.craft.doors.fill(1);
        E.cam(HH(0.02,7,-1),HH(0,0,-1.02),40); E.sim(.1)`); await shot('planta');
      await ev(`E.cam(HH(6,1.6,-1),HH(0,1.2,-1),36); E.sim(.1)`); await shot('lado');
      await ev(`for(const i of [0,1,3]) M[i].visible=true; E.cam(HH(3.2,1.9,-0.2),HH(0,1.1,-0.4),60); E.sim(.1)`); await shot('puerta');
      await ev(`E.cam(HH(0.2,1.75,0.5),HH(0,1.35,-3),80); E.sim(.1)`); await shot('atras');
    },
  };
};
