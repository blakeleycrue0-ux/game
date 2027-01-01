/** Escenas de choques para evidencia.mjs. Preparan la situación; lo que pasa después lo decide la física del juego. */
export default ({ ev, film }) => {
  const base = `E.shift(10.5); g.pace=0; const L=g.skiers.list, X=(z)=>game.pisteAt(z)[0]; window.put=(k,x,z,v,keep)=>{ if(!keep) L.forEach((q)=>{q.state='casa';q.on=false;q.t=-1e9;}); const p=L[k]; p.on=true; p.state='esqui'; p.near=false; p.cab=-1; p.place(x,z,0); p.speed=v; p.care=0; p.mishap=0; p.hurt=0; return p; };`;
  const side = (x, z, t, f = 46) => `E.cam([${x},1.7,${z}],${t},${f});`;
  return {
    v_choque_jugador: async () => { await ev(`${base} const x=X(-420); const p=put(0,x,-432,3); p.v=4; p.line=()=>x; const w=put(3,x+7,-424,4,1); w.care=1; w.v=6; game.free(); g.free=null; g.callT=1e9; g.set('ski'); game.phys.reset(x,-414,0); game.phys.vel.set(0,-2,-9); game.chase.snap(game.phys); E.sim(0.05); ${side('x+9', -443, '()=>[game.phys.pos.x,game.phys.pos.y+0.7,game.phys.pos.z]')}`); await film(9, '{brake:t>2.4?1:0}', 15); },
    v_choque_visitantes: async () => { await ev(`${base} const x=X(-420); const va=put(0,x,-428,2), vc=put(1,x,-410,9,1), w=put(3,x-6,-404,5,1); va.v=2.4; vc.v=12; va.line=vc.line=()=>x; w.care=1; w.v=6; g.walk.place(x+11,-436,-1.2); E.sim(0.05); ${side('x+10', -441, '()=>[g.skiers.list[0].pos.x,g.skiers.list[0].pos.y+0.7,g.skiers.list[0].pos.z]')}`); await film(10, '{}', 15); },
    v_choque_emergencia: async () => { await ev(`${base} const x=X(-420); const p=put(0,x,-430,2); p.v=3; p.line=()=>x; const w=put(3,x+4,-416,6,1); w.care=1; w.v=8; game.free(); g.free=null; g.callT=1e9; g.set('ski'); game.phys.reset(x,-418,0); game.phys.vel.set(0,-3,-18); game.chase.snap(game.phys); E.sim(0.05);`); await film(21, '({brake:t>1?1:0,act:t>10&&t<10.4})', 10); },
  };
};
