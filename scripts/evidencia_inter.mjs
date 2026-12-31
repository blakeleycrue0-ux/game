// Evidencias de las interacciones (rama v0.9-interacciones). Uso: node scripts/evidencia.mjs <escena> --dir=…
export default ({ ev, shot, film, arg }) => {
  /** Vuelo de rescate real: el guion de la misión pide subir; se llega andando y se pulsa la acción. */
  const near = `game.begin(); g.startFlight(); game.hud.hush(); g.callT=1e9; const W=g.doorway(4.2,1); g.walk.place(W.x,W.z,g.heli.heading-Math.PI/2); game.chase.snapWalk(g.walk); E.sim(.3);`;
  return {
    h_sube: async () => {
      await ev(near); await shot('0_se_acerca'); await ev(`E.sim(.9,{y:1})`); await shot('1_junto_puerta'); await ev(`E.until(()=>g.cur&&/Subir al/.test(g.cur.label),3,{y:.5}); E.sim(.06,{act:true});`);
      for (const [n, ph, t] of [['2_deja_esquis', 'esquis', 1.5], ['3_abre', 'sube', 1.1], ['4_agarra', 'sube', 2.6], ['5_pisa_patin', 'sube', 3.5], ['6_sube', 'sube', 4.3], ['7_entra', 'sube', 5.2], ['8_gira', 'sube', 6.1], ['9_sentado', 'sube', 7.0], ['a_cierra', 'sube', 8.3]]) { await ev(`E.until(()=>g.boarding.phase==='${ph}'&&g.boarding.t>=${t},20); game.present(1/30)`); await shot(n); }
      await ev(`E.until(()=>g.boarding.inside,5); for(let i=0;i<60;i++){E.sim(1/30);game.present(1/30)}`); await shot('b_interior'); await ev(`game.chase.drag(-190,0,true)`); await shot('c_lateral'); await ev(`g.swap(); for(let i=0;i<45;i++){E.sim(1/30);game.present(1/30)}`); await shot('d_exterior');
    },
    h_baja: async () => {
      await ev(near + `E.sim(.9,{y:1}); E.until(()=>g.cur&&/Subir al/.test(g.cur.label),3,{y:.5}); E.sim(.06,{act:true}); E.until(()=>g.heli.phase==='crucero',90); for(let i=0;i<60;i++){E.sim(1/30);game.present(1/30)}`); await shot('0_vuelo');
      await ev(`E.until(()=>g.cur&&/Bajar del/.test(g.cur.label),200); game.present(1/30); E.sim(.1); E.sim(.06,{act:true}); game.present(1/30)`);
      for (const [n, t] of [['1_abre', 1.3], ['2_levanta', 2.4], ['3_gira', 3.3], ['4_patin', 4.4], ['5_suelo', 5.6], ['6_segundo_pie', 6.3]]) { await ev(`E.until(()=>g.boarding.phase==='baja'&&g.boarding.t>=${t},20); for(let i=0;i<3;i++)game.present(1/30)`); await shot(n); }
      await ev(`E.until(()=>g.boarding.phase==='recoge'&&g.boarding.t>1.2,10); game.present(1/30)`); await shot('7_recoge'); await ev(`E.until(()=>g.mode==='walk',10); for(let i=0;i<30;i++){E.sim(1/30);game.present(1/30)}`); await shot('8_control'); await ev(`E.sim(1.2,{y:.8})`); await shot('9_anda');
    },
    /** la versión anterior, para comparar: se pulsa «Subir» y se fotografía justo antes y justo después */
    h_antes: async () => { await ev(near + `E.sim(.9,{y:1}); E.until(()=>g.cur&&/Subir al/.test(g.cur.label),3,{y:.5});`); await shot('1_antes_de_pulsar'); await ev(`E.sim(.07,{act:true}); game.present(1/30)`); await shot('2_un_instante_despues'); },
    v_sube: async () => { await ev(near); await film(+arg('sec', 21), `({y:t<1.5?.8:g.mode==='walk'?.35:0,act:g.mode==='walk'&&g.cur&&/Subir al/.test(g.cur.label)})`.replaceAll('g.', 'game.g.'), 15); },
    v_baja: async () => { await ev(near + `E.sim(.9,{y:1}); E.until(()=>g.cur&&/Subir al/.test(g.cur.label),3,{y:.5}); E.sim(.06,{act:true}); E.until(()=>g.heli.phase==='contacto'||g.heli.agl<1&&g.heli.t>20,200); for(let i=0;i<30;i++){E.sim(1/30);game.present(1/30)}`); await film(+arg('sec', 20), `({y:game.g.mode==='walk'?.8:0,act:!!(game.g.cur&&/Bajar del/.test(game.g.cur.label))})`, 15); },
  };
};
