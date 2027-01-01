/** Escenas de visitantes para evidencia.mjs. */
export default ({ ev, film, arg, shot: foto }) => {
  const shot = async (n) => { await ev('E.sim(0.1)'); await foto(n); }; // un paso para que la visibilidad use esta cámara
  /** primer visitante que cumple; la cámara lo busca */
  const near = (f) => `(()=>{const p=g.skiers.list.find((p)=>${f}); return p?{x:p.pos.x,y:p.pos.y,z:p.pos.z,h:p.heading,id:p.id}:null})()`;
  const until = async (f, n = 240) => { for (let i = 0; i < n; i++) { const p = await ev(near(f)); if (p) return p; await ev('E.sim(1)'); } return null; };
  return {
    planta: async () => { for (const [n, x, z, h] of [['cima', 5, 42, 110], ['valle', -8, -1284, 120]]) { await ev(`E.shift(11.5); g.walk.place(${x},${z},0); E.sim(0.3); E.cam([${x},${h},${z}+1],[${x},0,${z}],50)`); await shot(n); } },
    terraza: async () => { await ev(`E.shift(11); g.walk.place(25,38,1.4); E.sim(4); E.cam([27.5,2.1,41.5],[39,0.9,33],56)`); await shot('1'); await ev(`E.cam([38.6,1.5,34.4],[35.6,0.9,30.4],44)`); await shot('2_mesa'); await ev(`E.cam([43.0,1.7,36.4],[46.6,1.1,32.4],46)`); await shot('3_corro'); await ev(`E.cam([44,2.4,27],[52,1,38],60)`); await shot('4_puerta'); await ev(`E.cam([6,1.8,19],[12,1,9],52)`); await shot('5_escuela'); },
    cerca: async () => { await ev(`E.shift(11); g.walk.place(25,38,1.4); E.sim(4); E.cam([38.0,1.25,35.9],[36.1,0.85,38.6],50)`); await shot('1'); await ev(`E.cam([42.9,1.5,31.4],[40.2,0.7,29.0],46)`); await shot('2'); await ev(`E.cam([34.2,1.2,33.3],[34.7,0.2,32.6],50)`); await shot('3_tabla'); await ev(`{const p=g.skiers.list[16].bed;E.cam([p.x+0.9,0.55,p.z+0.9],[p.x,0.05,p.z],50)}`); await shot('3_tabla'); await ev(`{const p=g.locals.list[0].pos;E.cam([p.x-2.2,1.4,p.z+1.5],[p.x,0.8,p.z],48)}`); await shot('4_pala'); },
    clase: async () => { await ev(`E.shift(11); g.walk.place(40,-40,0); E.sim(1.2); const q=g.skiers.list[1]; E.cam([q.pos.x+9,2.2,q.pos.z-17],()=>{const u=g.skiers.list.slice(1,6);return [u.reduce((a,p)=>a+p.pos.x,0)/5,u[2].pos.y+0.8,u.reduce((a,p)=>a+p.pos.z,0)/5]},50)`); for (const n of [1, 2, 3, 4]) { await shot(n); await ev('E.sim(2.2)'); } },
    grupo: async () => { await ev(`E.shift(11); g.walk.place(40,-150,0); E.sim(1); E.seg=()=>{const p=g.skiers.list[7]; E.cam([p.pos.x+5,1.9,p.pos.z-9],[p.pos.x,0.9,p.pos.z+3],56)}; E.seg()`); for (const n of [1, 2, 3, 4]) { await shot(n); await ev('E.sim(2.5);E.seg()'); } },
    valle: async () => { await ev(`E.shift(11); g.walk.place(-30,-1279,-1); E.sim(4); E.cam([-31,2.2,-1276],[-44,0.9,-1287],56)`); await shot('1'); await ev(`E.cam([-46,2.0,-1278.5],[-57,0.9,-1287],50)`); await shot('2_cola'); },
    v_terraza: async () => { await ev(`E.shift(11); g.walk.place(22,42,1.4); let n=0; E.cam(()=>{n+=1/15;return [33.2+Math.min(n,14)*0.45,2.5,24.2+Math.min(n,14)*0.05]},()=>[38.2+Math.min(n,14)*0.1,E.gy(38,33)+0.7,33],56); E.sim(3); n=0`); await film(+arg('sec', 12)); },
    v_clase: async () => { await ev(`E.shift(11); g.walk.place(40,-60,0); E.sim(1); const u=g.skiers.list.slice(1,6),m=()=>[u.reduce((a,p)=>a+p.pos.x,0)/5,u[2].pos.y+0.8,u.reduce((a,p)=>a+p.pos.z,0)/5]; let c=null; E.cam(()=>{const q=m(),w=[q[0]+8,2.3,q[2]-15]; c=c?c.map((v,i)=>v+(w[i]-v)*0.05):w; return c},m,50); E.sim(1)`); await film(+arg('sec', 20)); },
    v_cola: async () => { await ev(`E.shift(11); g.walk.place(-36,-1279,-1); E.cam([-47.5,2.0,-1279.5],[-57,1.0,-1286.5],50); E.sim(150)`); await film(+arg('sec', 16)); },
    v_personal: async () => { await ev(`E.shift(11); g.walk.place(30,42,1.4); E.sim(1); const q=g.locals.list[0]; E.cam(()=>[q.pos.x-3.2,1.5,q.pos.z+2.2],()=>[q.pos.x,q.pos.y+0.8,q.pos.z],46); E.until(()=>q.act==='shovel',120)`); await film(+arg('sec', 9)); },
  };
};
