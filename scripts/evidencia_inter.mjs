// Evidencias de las interacciones (rama v0.9-interacciones). Uso: node scripts/evidencia.mjs <escena> --dir=…
export default ({ ev, shot, film, arg }) => {
  /** Vuelo de rescate real: el guion de la misión pide subir; se llega andando y se pulsa la acción. */
  const near = `game.begin(); g.startFlight(); game.hud.hush(); g.callT=1e9; const W=g.doorway(4.2,1); g.walk.place(W.x,W.z,g.heli.heading-Math.PI/2); game.chase.snapWalk(g.walk); E.sim(.3);`;
  /** Patrulla en el valle con el paciente en el trineo; la ambulancia llega por la carretera. Cámaras fijas en ejes de la furgoneta. */
  const call = `E.shift(${arg('h', '11')}); g.crowd=false; g.kit=3; const m={...E.ms.find(q=>q.id==='ambulancia')}; g.bag=true; g.begin(m); g.script=null; g.calm=88; g.goal('Entrega al paciente a la ambulancia'); game.hud.hush(); g.say=()=>{}; g.vanWant=true; g.patient.place(m.x,m.z,0,'lie'); g.sled.load(true); g.sled.place(12.6,-1286.6,1.9); g.walk.place(8.6,-1291.5,0.9); game.chase.snapWalk(g.walk); g.van.call(); const u=g.amb.update.bind(g.amb); let asked=false; g.amb.update=(d)=>{u(d); if(g.amb.state==='espera'&&!asked){asked=true; g.amb.take(g.patient,{x:g.sled.pos.x,z:g.sled.pos.z,h:g.sled.heading},()=>g.sled.load(false),()=>{})}};
    window.VC=(p,t,fov=46)=>{const R=g.van.van.root,V=game.cam.position.constructor; const f=()=>{const c=game.cam; R.updateMatrixWorld(); c.fov=fov; c.near=.1; c.updateProjectionMatrix(); c.position.copy(new V(...p).applyMatrix4(R.matrixWorld)); c.lookAt(new V(...t).applyMatrix4(R.matrixWorld)); c.updateMatrixWorld();}; for(const k of ['walk','update','heli','cabin']) game.chase[k]=f;}; window.T=g.amb.trip;`;
  const BACK = `VC([1.5,1.9,8.2],[-.1,1.15,2.6],46);`, SIDE = `VC([5.2,1.9,7.6],[0,1.0,3.6],46);`, INNER = `VC([-.15,1.85,3.15],[.1,1.1,.9],72);`;
  return {
    a_lado: async () => { await ev(call + `E.until(()=>g.van.parked,150); E.sim(.1); VC([5.2,1.8,1.5],[0,1.4,.9],50);`); await shot('dcha'); await ev(`VC([-5.2,1.8,1.5],[0,1.4,.9],50);`); await shot('izq'); await ev(INNER); await shot('dentro'); await ev(`VC([.5,1.75,.35],[-.45,1.2,2.6],75);`); await shot('dentro2'); },
    a_baja: async () => {
      await ev(call + `E.until(()=>g.van.parked,150); E.sim(.1);` + INNER); await shot('0_dentro'); await ev(BACK);
      for (const [n, c] of [['1_abre', 'T.tr>=4.6'], ['2_baja_estribo', 'T.tr>=7.3'], ['3_suelta_anclaje', 'T.tf>=2.1'], ['4_empuja', 'T.tf>=4.6'], ['5_relevo', 'T.d>-.3']]) { await ev(`E.until(()=>${c},60); for(let i=0;i<3;i++){E.sim(1/30);game.present(1/30)}`); await shot(n); }
      await ev(SIDE); for (const [n, c] of [['6_patas', 'T.d>.45'], ['7_fuera', 'T.d>1.6'], ['8_segundo_baja', 'T.tf>=8.4'], ['9_listos', "g.amb.state!=='descarga'"]]) { await ev(`E.until(()=>${c},60); for(let i=0;i<3;i++){E.sim(1/30);game.present(1/30)}`); await shot(n); }
    },
    a_sube: async () => {
      await ev(call + `E.until(()=>g.amb.state==='vuelve',260); E.sim(2.5);` + SIDE); await shot('0_lo_llevan');
      for (const [n, c] of [['1_eleva', "g.amb.state==='alza'&&T.lift>.95"], ['2_entra', 'T.d<1.2'], ['3_pliega', 'T.d<.3']]) { await ev(`E.until(()=>${c},60); for(let i=0;i<3;i++){E.sim(1/30);game.present(1/30)}`); await shot(n); }
      await ev(BACK); for (const [n, c] of [['4_sube', 'T.tf>1.6'], ['5_tira', 'T.tf>6'], ['6_ancla', 'T.tf>7.85'], ['7_sube_el_otro', 'T.tr>1.7'], ['8_cierra_una', 'T.tr>5.9'], ['9_cierra_otra', 'T.tr>7.7']]) { await ev(`E.until(()=>${c},60); for(let i=0;i<3;i++){E.sim(1/30);game.present(1/30)}`); await shot(n); }
      await ev(`E.until(()=>g.amb.done,60); E.sim(.2);` + INNER); await shot('a_sentados'); await ev(`E.until(()=>g.van.state==='sale'&&g.van.speed>5,30); E.sim(.1); game.present(1/30)`); await shot('b_en_marcha'); await ev(`VC([2.4,2.0,10.5],[0,1.2,2],40)`); await shot('c_se_va');
    },
    v_ambulancia_descarga: async () => { await ev(call + `E.until(()=>g.van.parked,150);` + `VC([4.4,2.2,10.6],[-.3,1.0,4.2],46);`); await film(+arg('sec', 22), '{}', 15); },
    v_ambulancia_carga: async () => { await ev(call + `E.until(()=>g.amb.state==='vuelve',260); E.sim(2.6);` + `VC([4.4,2.2,10.6],[-.3,1.0,4.2],46);`); await film(+arg('sec', 34), '{}', 15); },
    v_ambulancia_traslado: async () => { await ev(call + `E.until(()=>g.amb.state==='va',200); VC([5.6,2.2,11.0],[-1.0,.8,6.2],50);`); await film(+arg('sec', 16), '{}', 15); },
    v_ambulancia_marcha: async () => { await ev(call + `E.until(()=>g.amb.state==='alza'&&T.tr>11,260);` + INNER); await film(+arg('sec', 14), '{}', 15); },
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
