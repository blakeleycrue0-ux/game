// Escenas de la ambulancia, la radio, la gente y el mundo abierto. Todas ocurren dentro de la partida compilada.
export default ({ ev, shot, film, arg }) => {
  const van = `const V=g.van, P=(f,r,h)=>{const s=Math.sin(V.heading),c=-Math.cos(V.heading);return [V.pos.x+s*f-c*r,h,V.pos.z+c*f+s*r]};`;
  // patrulla en el valle con el paciente en la camilla, esperando a la ambulancia
  const setup = (h = 11) => `E.shift(${h}); g.crowd=${arg('crowd', '0') === '1'}; g.kit=3; const m={...(await E.missions()).find(q=>q.id==='ambulancia')}; g.bag=true; g.begin(m); g.script=null; g.calm=88; g.goal('Baja con suavidad hasta la ambulancia'); g.d.hud.hush(); g.vanWant=true; g.patient.place(m.x,m.z,0,'lie'); g.sled.load(true); g.sled.place(12.6,-1286.6,1.9); g.walk.place(8.6,-1291.5,0.9); g.d.chase.snapWalk(g.walk); window.g=g;`;
  const serve = `const g0=game.g; g0.patient.act='lie'; g0.amb.take(g0.patient,{x:g0.sled.pos.x,z:g0.sled.pos.z,h:g0.sled.heading},()=>g0.sled.load(false),()=>{});`;
  return {
    van: async () => { await ev(setup(+arg('h', 11)) + `g.van.call(); E.until(()=>g.van.parked,120);`); for (const [n, f, r, h, tx, th, fov] of [['delante', 7.5, 5.5, 1.7, 0, 1.2, 42], ['costado', 0.5, -9, 1.5, 0, 1.3, 42], ['detras', -8.5, 3.2, 1.8, -1, 1.2, 42], ['frente', 9, 0.3, 2.4, 2.2, 1.2, 40]]) { await ev(van + `const p=P(${f},${r},${h}), t=P(${tx},0,${th}); E.cam(p,[t[0],${th},t[2]],${fov});`); await shot('ambulancia_' + n); } },
    dentro: async () => { await ev(setup() + `g.van.call(); E.until(()=>g.amb.state==='abre'&&g.amb.t>1.5,120); g.amb.root.visible=false; for(const p of [g.amb.a,g.amb.b]) p.on=false;` + van + `const p=P(-6.2,0.25,1.75), t=P(0,0,1.45); E.cam(p,[t[0],1.45,t[2]],40); g.present(0.05);`); await shot('ambulancia_interior'); },
    entrega: async () => {
      await ev(setup() + `g.van.call(); E.cam([9.2,1.9,-1280.6],[15.6,0.95,-1287.8],50); E.until(()=>g.van.left<9,120);`); await shot('entrega_01_llega');
      await ev(`E.until(()=>g.amb.state==='abre'&&g.amb.t>1.2,60)`); await shot('entrega_02_puertas'); await ev(`E.until(()=>g.amb.state==='sale'&&g.amb.s>2.2,60)`); await shot('entrega_03_sacan_camilla'); await ev(`E.until(()=>g.amb.state==='espera',60);` + serve + `E.sim(2.0)`); await shot('entrega_04_se_acercan');
      await ev(`E.until(()=>g.amb.state==='coge'&&g.amb.t>1.6,60)`); await shot('entrega_05_colocados'); await ev(`E.until(()=>g.amb.state==='pasa'&&g.amb.t>1.3,60)`); await shot('entrega_06_pasan_paciente'); await ev(`E.until(()=>g.amb.state==='vuelve',60); E.sim(2.2)`); await shot('entrega_07_llevan');
      await ev(`E.until(()=>g.amb.state==='vuelve'&&g.amb.s<1.6,60)`); await shot('entrega_08_suben'); await ev(`E.until(()=>g.amb.state==='cierra'&&g.amb.t>1.5,60)`); await shot('entrega_09_cierran'); await ev(`E.until(()=>g.van.state==='sale'&&g.van.s>16,60)`); await shot('entrega_10_se_va');
    },
    v_entrega: async () => { await ev(setup() + `g.van.call(); E.cam([8.6,2.0,-1280.0],[16,0.95,-1288],52); E.until(()=>g.van.left<30,120); const u=g.amb.update.bind(g.amb); let asked=false; g.amb.update=(d)=>{u(d); if(g.amb.state==='espera'&&!asked){asked=true;${serve}}};`); await film(+arg('sec', 46), '({})', 'entrega_ambulancia'); },
    radio: async () => {
      await ev(`E.shift(10.5); g.crowd=false; g.kit=3; g.walk.place(-24,30,0.4); g.d.chase.snapWalk(g.walk); g.ringing=true; g.d.hud.ring(true); g.goal('Contesta a la radio'); E.sim(0.5)`); await shot('radio_1_llamada');
      await ev(`g.answered=true; g.callT=-1; g.choose=()=>MIS; `.replace('MIS', `(E.ms.find(q=>q.id==='ambulancia'))`) + `E.sim(1)`); await shot('radio_2_aviso_con_respuestas'); await ev(`g.d.hud.pick(0); E.sim(0.8)`); await shot('radio_3_respondes'); await ev(`g.d.hud.hush(); g.calm=88; g.radio(); E.sim(0.6)`); await shot('radio_4_opciones');
      await ev(`g.d.hud.hush(); g.script=(function*(){yield* g.transport(g.mission)})(); E.sim(0.6)`); await shot('radio_5_transporte');
    },
    tabla: async () => {
      await ev(`E.shift(10.5); g.walk.place(30,-300,0.4); const L=g.skiers.list, s=L.find(q=>q.board&&q.state==='esqui'); window.S=s; s.near=false; s.pos.set(s.line(-230),0,-230); s.mishap=0; s.heading=0; s.speed=9; g.walk.place(s.pos.x+14,-300,0.4);
        E.sim(1.5); E.cam([0,0,0],[0,0,0],38); for (const k of ['walk','update']) game.chase[k]=()=>{const c=game.cam,p=S.pos; c.fov=40; c.near=0.12; c.updateProjectionMatrix(); const x=p.x+4.2,z=p.z-3.6; c.position.set(x,E.gy(x,z)+1.5,z); c.lookAt(p.x,p.y+0.85,p.z); c.updateMatrixWorld();}`);
      for (let i = 1; i <= 6; i++) { await ev('E.sim(0.7)'); await shot('snowboard_' + i); } await ev('S.phys.crash(); E.sim(1.2)'); await shot('snowboard_7_caida'); await ev('E.until(()=>S.phys.mode==="ski"&&S.phys.speed>3,15)'); await shot('snowboard_8_se_levanta');
    },
    v_tabla: async () => { await ev(`E.shift(10.5); const L=g.skiers.list, s=L.find(q=>q.board&&q.state==='esqui'); window.S=s; s.near=false; s.pos.set(s.line(-230),0,-230); s.mishap=0; s.heading=0; s.speed=9; g.walk.place(s.pos.x+14,-300,0.4); E.sim(1.5); E.cam([0,0,0],[0,0,0],38); for (const k of ['walk','update']) game.chase[k]=()=>{const c=game.cam,p=S.pos; c.fov=40; c.near=0.12; c.updateProjectionMatrix(); const x=p.x+4.2,z=p.z-3.6; c.position.set(x,E.gy(x,z)+1.5,z); c.lookAt(p.x,p.y+0.85,p.z); c.updateMatrixWorld();}`); await film(+arg('sec', 9), '({})'); },
    gente: async () => {
      await ev(`E.shift(11); const q=game.base.lift; g.walk.place(-38,-1262,0.6); E.sim(40)`);
      await ev(`const L=g.skiers.list; const s=L.filter(q=>q.state==='cola'||q.state==='andar'); window.S=s[0]; if(S){E.cam([S.pos.x-4.5,1.9,S.pos.z-3.4],[S.pos.x,1.0,S.pos.z],52)}`); await shot('cola_con_material');
      await ev(`E.free(); g.walk.place(44,28,0.6); const L=g.skiers.list; E.until(()=>L.some(q=>q.state==='prepara'&&q.t<3.4&&q.t>2),90); const s=L.find(q=>q.state==='prepara'); E.cam([s.pos.x-3,1.6,s.pos.z-3],[s.pos.x,0.6,s.pos.z],48)`); await shot('preparan_material');
    },
  };
};
