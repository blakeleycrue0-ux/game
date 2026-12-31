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
    carga_heli: async () => {
      await ev(`E.shift(11); g.crowd=false; g.bag=true; g.kit=3; const m=E.ms.find(q=>q.id==='helicoptero'); g.begin(m); g.script=null; g.calm=88; g.d.hud.hush(); g.goal('Lleva la camilla junto al helicóptero'); const h=g.heli; E.heli(44,-975); E.until(()=>h.landed,80); const D=g.doorway(8.2), M=(r,f)=>{const s=Math.sin(h.heading),c=-Math.cos(h.heading);return [h.pos.x-c*r+s*f,h.pos.z+s*r+c*f]};
        g.patient.place(D.x,D.z,0,'lie'); g.sled.load(true); g.sled.place(D.x,D.z,h.heading+0.3); const w=M(12,2); g.walk.place(w[0],w[1],h.heading-0.8); const c=M(9.5,6.5), t=M(3.2,-0.4); E.cam([c[0],1.9,c[1]],[t[0],0.9,t[1]],50); g.air.arrive(g.airBay(g.sled.pos)); E.sim(1.6)`); await shot('heli_01_bajan');
      await ev(`E.until(()=>g.air.state==='saca'&&g.air.t>1.2,60)`); await shot('heli_02_sacan_camilla'); await ev(`E.until(()=>g.air.state==='espera',60); const G0=game.g; G0.air.take(G0.patient,{x:G0.sled.pos.x,z:G0.sled.pos.z,h:G0.sled.heading},()=>G0.sled.load(false),()=>{}); E.until(()=>g.air.state==='pasa'&&g.air.t>1.3,60)`); await shot('heli_03_pasan_paciente');
      await ev(`E.until(()=>g.air.state==='vuelve',60); E.sim(1.6)`); await shot('heli_04_llevan'); await ev(`E.until(()=>g.air.state==='mete'&&g.air.t>1.4,60)`); await shot('heli_05_cargan'); await ev(`E.until(()=>g.air.state==='monta'&&g.air.t>1.0,60)`); await shot('heli_06_suben'); await ev(`E.until(()=>g.air.done,60); g.heli.hospital(); E.until(()=>g.heli.agl>5,40)`); await shot('heli_07_despega');
    },
    clinica: async () => {
      await ev(`E.shift(11); g.crowd=false; g.bag=true; g.kit=3; const m=E.ms.find(q=>q.id==='esquiador'); g.begin(m); g.script=null; g.calm=88; g.d.hud.hush(); g.goal('Quédate a su lado mientras lo recogen'); g.patient.place(m.x,m.z,0,'lie'); g.sled.load(true); g.sled.place(45,-1258.4,1.2); g.walk.place(47.6,-1255.6,2.9); E.cam([40.6,2.1,-1254],[49.5,1.0,-1261.4],52); E.sim(1); g.clinic.take(g.patient,{x:45,z:-1258.4,h:1.2},()=>g.sled.load(false),()=>{g.patient.on=false}); E.until(()=>g.clinic.state==='pasa'&&g.clinic.t>1.3,60)`); await shot('puesto_1_pasan');
      await ev(`E.until(()=>g.clinic.state==='vuelve',60); E.sim(2.4)`); await shot('puesto_2_entran'); await ev(`E.until(()=>g.clinic.s<1.2,60)`); await shot('puesto_3_dentro'); await ev(`E.until(()=>g.clinic.done,60)`); await shot('puesto_4_cierran');
    },
    esquis: async () => {
      await ev(`E.shift(10.5); g.crowd=false; g.bag=true; g.walk.place(-24,24,0.2); E.cam([-21.4,1.4,21.0],[-24,0.85,23.8],46); E.sim(0.5)`); await shot('esquis_1_a_la_espalda'); await ev(`g.swap(); E.sim(0.5)`); await shot('esquis_2_los_coloca'); await ev(`E.sim(0.8)`); await shot('esquis_3_puestos'); await ev(`g.swap(); E.sim(0.4)`); await shot('esquis_4_los_quita');
    },
    andar: async () => {
      await ev(`E.shift(10.5); g.crowd=false; g.bag=true; g.walk.place(-24,30,0.4); const f=()=>{const c=game.cam,p=g.walk.pos; c.fov=40; c.near=0.12; c.updateProjectionMatrix(); const x=p.x+3.1,z=p.z-1.6; c.position.set(x,E.gy(x,z)+1.25,z); c.lookAt(p.x,p.y+0.92,p.z); c.updateMatrixWorld();}; for(const k of ['walk','update']) game.chase[k]=f; game.chase.heading=0.2; E.sim(0.3)`);
      for (const [n, s, c] of [['1_quieto', 0.8, '{}'], ['2_arranca', 0.35, '{y:1}'], ['3_anda', 0.7, '{y:0.55}'], ['4_corre', 1.0, '{y:1,run:true}'], ['5_esprinta', 1.0, '{y:1,run:true,sprint:true}'], ['6_gira', 0.35, '{x:1,y:0.2,run:true}'], ['7_frena', 0.3, '{}'], ['8_agachado', 1.0, '{low:true}'], ['9_agachado_anda', 0.8, '{low:true,y:0.7}']]) { await ev(`game.sim(${s}, ${c})`); await shot('andar_' + n); }
    },
    lugares: async () => {
      const P = [['base_interior', 11, 'g.walk.place(-49.2,41.5,0); E.cam([-48.6,1.7,44.6],[-55,1.1,39.5],62)'], ['sala_telecabina', 11, 'const L=game.base.lift; g.walk.place(-44,-1262,0); const c=L.cabs.findIndex(q=>q.at===1&&q.k>0.3&&q.k<0.6); E.cam([-35,1.8,-1248],[-46,1.2,-1262],60)'], ['estacion_valle', 15.5, 'g.walk.place(-20,-1250,0); E.cam([-16,2.2,-1272],[-46,3,-1262],50)'],
        ['bosque', 10.5, 'g.walk.place(60,-700,0); E.cam([58,1.7,-690],[84,3.2,-716],55)'], ['bosque_alto', 14, 'g.walk.place(-40,-200,0); E.cam([-38,1.8,-190],[-78,2,-222],55)'], ['pista_manana', 9.3, 'g.walk.place(10,-300,0); E.cam([12,2.2,-292],[4,-10,-380],58)'], ['pista_tarde', 17, 'g.walk.place(10,-300,0); E.cam([12,2.2,-292],[4,-10,-380],58)'], ['noche', 20.5, 'g.walk.place(-26,34,-1.3); E.cam([-20,1.9,24],[-46,2.4,40],55)']];
      const only = arg('solo', ''); for (const [n, h, f] of P) if (!only || only.split(',').includes(n)) { await ev(`E.shift(${h}); g.bag=true; ${f}; E.sim(1.2)`); await shot(n); }
    },
    estacion: async () => {
      const B = '-66,-1292', P = [['llegada', 11, 'E.cam([-46,2.0,-1276],[-64,2.2,-1290],58)'], ['taquilla', 11, 'E.cam([-51.6,1.7,-1294],[-56.5,1.5,-1297.6],58)'], ['esquiero', 11, 'E.cam([-54.6,1.7,-1286.4],[-58.2,0.9,-1292.4],58)'], ['anden', 14, 'E.cam([-60.2,1.75,-1286],[-67,1.7,-1295],64)'], ['cabina_dentro', 11, 'const L=game.base.lift; const q=L.cabs.findIndex(k=>k.at<0)'], ['noche', 18.6, 'E.cam([-46,2.0,-1276],[-64,2.2,-1290],58)'], ['alta', 10, 'E.cam([44,2.0,30],[62,2.2,43],58)']];
      const only = arg('solo', ''); for (const [n, h, f] of P) if (n !== 'cabina_dentro' && (!only || only.split(',').includes(n))) { await ev(`E.shift(${h}); g.bag=true; g.crowd=true; g.walk.place(${n === 'alta' ? '46,38' : '-52,-1281'},0.8); E.sim(30); ${f}; E.sim(0.2)`); await shot(n); }
    },
    cabina: async () => { await ev(`E.shift(11); g.bag=true; const L=game.base.lift; g.walk.place(66,38,0); E.sim(4); let q=-1; const v=()=>{for(let i=0;i<L.cabs.length;i++){const c=L.cabs[i]; if(c&&c.x!==undefined) return i;} return 0}; window.__k=Object.keys(L).join(' ')+' | '+JSON.stringify(L.cabs[0])`); console.log(await p.evaluate(() => window.__k)); },
  };
};
