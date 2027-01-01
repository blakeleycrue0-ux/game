/** Escenas de caídas para evidencia.mjs. Todo ocurre en el juego: se fija la fuerza del golpe o la cámara, nunca la animación. */
export default ({ ev, film, arg, shot: foto }) => {
  const shot = async (n) => { await ev('E.sim(0.05)'); await foto(n); };
  // dados fijos: el primero decide cuántos esquís saltan, el último la postura
  const SET = `const P=game.phys; const fall=(x,z,v,hard,dice)=>{let n=0; P.dice=()=>dice[Math.min(n++,dice.length-1)]; P.reset(x,z,0); g.set('ski'); P.vel.set(0,-v*0.25,-v); game.rig.reset(); E.sim(0.5); n=0; P.crash(hard);}; const side=(r,h,f=0)=>E.cam(()=>[P.pos.x+r,h,P.pos.z+f],()=>[P.pos.x,P.pos.y+0.45,P.pos.z],42);`;
  const KIND = { prono: 0.1, lado: 0.5, supino: 0.95, sentado: 0.7 };
  const HELP = (d) => `${quiet}${SET} fall(20,-300,5,24,[0,0.5,0.9,0.5,${d}]); E.until(()=>P.mode==='down',9); const h=g.skiers.list.find((p)=>p.level===2&&!p.board&&p.kind==='solo'); h.state='esqui'; h.near=false; h.pos.set(P.pos.x+3,0,P.pos.z+9); h.speed=2; window.H=h; side(3.0,1.4,-1.4);`;
  const quiet = `E.shift(11);`;
  const UP = `(game.phys.mode==='down'&&game.phys.modeT>2&&g.recover(),{})`;
  const poses = {};
  for (const [k, d] of Object.entries(KIND)) {
    poses['p_' + k] = async () => { await ev(`${quiet}${SET} g.skiers.on=false; fall(20,-300,5,24,[0,0.5,0.9,0.5,${d}]); side(3.2,1.3,-1.6); E.until(()=>P.mode==='down',9)`); await shot('0'); await ev(`E.sim(1.6);g.recover()`); for (let i = 1; i <= 7; i++) { await ev('E.sim(0.55)'); await shot(i); } };
    poses['v_' + k] = async () => { await ev(`${quiet}${SET} fall(20,-300,8,24,[0,0.5,0.9,0.5,${d}]); side(4.2,1.7,-2.4);`); await film(+arg('sec', 14), UP); };
  }
  /** mandos de un jugador: cae, se levanta al rato, va a por su material, se lo pone y sigue */
  const BOT = `window.BOT=(t)=>{const P=game.phys; if(g.mode==='ski'){ if(P.mode==='down'&&P.modeT>2.2) g.recover(); return P.mode==='ski'&&window.DONE?{tuck:1,steer:0.35}:P.mode==='ski'?{brake:1}:{}; }
    const n=g.spill.nearest(g.pos.x,g.pos.z); if(!n||(!g.spill.skis.length&&n.d>6&&!g.pick)){ if(!g.prep){window.DONE=1; g.swap();} return {}; } if(n.d<0.9){ if(!g.pick) g.gather()?.run(); return {}; } const a=Math.atan2(n.item.p.x-g.pos.x,-(n.item.p.z-g.pos.z))-game.chase.heading; return {x:Math.sin(a)*0.85,y:Math.cos(a)*0.85}; };`;
  const X = 'game.pisteAt(-300)[0]';
  // el jugador esquía de verdad y se fija cuánto de fuerte es el golpe; cámara de televisión, que lo sigue
  const play = (v, hard, dice, D = 5.2) => `${quiet}${SET} const X=${X}-4; g.spill.clear(); P.reset(X,-292,0); g.set('ski'); P.vel.set(0,-v0*0.25,-v0); game.rig.reset(); window.DONE=0; ${BOT} let c=null; E.cam(()=>{const q=g.pos,w=[q.x+${D},1.9,q.z-${D * 0.55}]; c=c?c.map((v,i)=>v+(w[i]-v)*0.10):w; return c;},()=>[g.pos.x,g.pos.y+0.6,g.pos.z],44); E.sim(0.5); let n=0; const d=${JSON.stringify(dice)}; window.FALL=()=>{P.dice=()=>d[Math.min(n++,d.length-1)];P.crash(${hard});}; window.T0=0`.replaceAll('v0', v);
  const go = `(t>1.2&&!window.T0?(window.T0=1,FALL(),{}):window.T0?BOT(t):{steer:0.3})`;
  const near = (k, z) => `const q=g.skiers.list[${k}]; q.state='esqui'; q.near=false; q.path=[]; q.cab=-1; q.sit=0; q.spot=-1; q.halt=0; q.mark=-2000; q.boss=null; q.pos.set(${X},0,${z}); q.speed=7; q.rig.reset(); q.mishap=0;`;
  return { ...poses,
    v_1_leve: async () => { await ev(play(8, 4, [0.9, 0.5, 0.9, 0.3])); await film(13, go); },
    v_2_un_esqui: async () => { await ev(play(9, 13, [0.5, 0.3, 0.9, 0.5])); await film(+arg('sec', 26), go); },
    v_3_dos_esquis: async () => { await ev(play(10, 20, [0, 0.5, 0.1, 0.5, 0.1])); await film(+arg('sec', 34), go); },
    v_4_visitante: async () => { await ev(`${quiet} g.walk.place(${X}+12,-318,0); ${near(0, -285)} let c=null; E.cam(()=>{const w=[q.pos.x+4.6,1.8,q.pos.z-3.2]; c=c?c.map((v,i)=>v+(w[i]-v)*0.10):w; return c;},()=>[q.pos.x,q.pos.y+0.6,q.pos.z],46); E.sim(1.2); window.Q=q; window.T0=0; let n=0; const d=[0,0.5,0.1,0.5,0.9]; window.FALL=()=>{q.phys.dice=()=>d[Math.min(n++,4)]; q.phys.crash(20); q.calls=false;}`); await film(+arg('sec', 36), `(t>1&&!window.T0&&(window.T0=1,FALL()),{})`); },
    v_5_entre_visitantes: async () => { await ev(`${quiet} g.walk.place(${X}+14,-318,0); { ${near(9, -270)} window.H=q; q.pos.x+=4; } ${near(0, -290)} let c=null; E.cam(()=>{const w=[q.pos.x+4.4,1.8,q.pos.z-3.4]; c=c?c.map((v,i)=>v+(w[i]-v)*0.10):w; return c;},()=>[q.pos.x,q.pos.y+0.6,q.pos.z],50); E.sim(1); let n=0; const d=[0,0.5,0.9,0.5,0.9]; q.phys.dice=()=>d[Math.min(n++,4)]; q.phys.crash(20); E.sim(0.05); q.calls=true; E.until(()=>H.aid&&H.path.length&&Math.hypot(H.pos.x-q.pos.x,H.pos.z-q.pos.z)<6,40)`); await film(+arg('sec', 15)); },
    p_esquis: async () => { await ev(`${quiet}${SET} fall(20,-300,5,4,[0.9,0.5,0.9,0.3]); side(3.2,1.3,-1.6); E.until(()=>P.mode==='down',9); E.sim(1.5)`); await shot('0'); await ev(`g.recover()`); for (let i = 1; i <= 7; i++) { await ev('E.sim(0.5)'); await shot(i); } },
    p_ayuda: async () => { await ev(`${HELP(0.1)} E.w=E.until(()=>g.skiers.hand,40)`); await shot('0'); await ev(`g.recover()`); for (let i = 1; i <= 11; i++) { await ev('E.sim(0.42)'); await shot(String(i).padStart(2, '0')); } },
    v_ayuda: async () => { await ev(HELP(0.1)); await film(+arg('sec', 20), `(g.skiers.hand&&g.recover(),{})`); },
  };
};
