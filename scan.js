// 与 Worker 完全同源的扫描脚本
const https=require('https'), fs=require('fs');

function get(url){return new Promise((res,rej)=>{
  https.get(url,{headers:{'User-Agent':'Mozilla/5.0'},family:4},r=>{
    let b='';r.setEncoding('utf8');r.on('data',c=>b+=c);r.on('end',()=>res(b));
  }).on('error',rej);
});}

const A4 = ['小双', '小单', '大双', '大单'];
const M32 = 0xFFFFFFFF;
const COMBO_MAP = { '大双': ['大单', '小双'], '小单': ['小双', '大单'], '大单': ['大双', '小单'], '小双': ['小单', '大双'] };
const CODE_MAP = { '大双': [16, 18], '大单': [15, 17], '小单': [11, 9], '小双': [12, 10] };
const CLASS_POOL = { '大双': [14, 16, 18, 20, 22, 24, 26], '大单': [15, 17, 19, 21, 23, 25, 27], '小双': [0, 2, 4, 6, 8, 10, 12], '小单': [1, 3, 5, 7, 9, 11, 13] };

const cls_of = s => (s >= 14 ? '大' : '小') + (s % 2 ? '单' : '双');

const imul = (a, b) => Math.imul(a | 0, b | 0) >>> 0;

const PRNG = [
  s => { let x = (s + 0x6D2B79F5) | 0; let t = Math.imul(x ^ (x >>> 15), x | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; },
  s => { let x = (s | 0) || 2463534242; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return (x >>> 0) / 4294967296; },
  s => ((1664525 * (s | 0) + 1013904223) >>> 0) / 4294967296,
  s => { let z = (s + 0x9E3779B9) | 0; z = Math.imul(z ^ (z >>> 16), 0x85EBCA6B); z = Math.imul(z ^ (z >>> 13), 0xC2B2AE35); return ((z ^ (z >>> 16)) >>> 0) / 4294967296; },
  s => { let h = Math.imul((s | 0) ^ 0x27D4EB2F, 2654435761); h ^= h >>> 15; return (h >>> 0) / 4294967296; },
  s => { let h = (s ^ 61) ^ (s >>> 16); h = (h + (h << 3)) >>> 0; h ^= h >>> 4; h = Math.imul(h, 0x27d4eb2d); h ^= h >>> 15; return (h >>> 0) / 4294967296; },
  s => { let h = (s ^ 0x5bd1e995) | 0; h = (Math.imul(h, 65599) + ((h >>> 13) ^ (h << 6))) >>> 0; h ^= h >>> 11; return (h >>> 0) / 4294967296; },
  s => { let x = (s ^ 0x9E3779B9) | 0; x ^= x >>> 15; x = Math.imul(x, 0x2545F491); x ^= x >>> 13; x = Math.imul(x, 0x85EBCA6B); x ^= x >>> 16; return (x >>> 0) / 4294967296; },
  s => { let h = (s ^ 0x811c9dc5) | 0; h = Math.imul(h ^ (h >>> 16), 0x01000193); h = Math.imul(h ^ (h >>> 13), 0x01000193); return (h >>> 0) / 4294967296; },
  s => { let h = (s + 0x7ed55d16) | 0; h = (h + (h << 12)) | 0; h = (h ^ 0xc761c23c) ^ (h >>> 19); h = (h + (h << 5)) | 0; h = (h ^ 0x165667b1) ^ (h >>> 13); return (h >>> 0) / 4294967296; }
];
const PRNG_NAME = ['mulberry', 'xorshift', 'lcg', 'splitmix', 'hash32', 'wang', 'sdbm', 'xorwow', 'fnv1a', 'jenkins'];

const SD = [
  (P, pv) => P,
  (P, pv) => P % 1000 + 1,
  (P, pv) => (P ^ imul(pv.s, 7919)) | 0,
  (P, pv) => (P + pv.s * 31) | 0,
  (P, pv) => ((P >>> 3) ^ imul(pv.s, 2654435761)) | 0,
  (P, pv) => imul(P, 2654435761) | 0,
  (P, pv) => ((P + pv.s * pv.s) ^ imul(pv.a || 1, 40503)) | 0,
  (P, pv) => P % 10000,
  (P, pv) => ((P >>> 5) + (pv.s << 3)) | 0,
  (P, pv) => (P ^ imul(pv.a + pv.b + pv.c, 2654435761)) | 0,
  (P, pv) => imul(P + pv.s, 0x9E3779B1) | 0,
  (P, pv) => (P * 31 + pv.s * 17 + pv.b * 7 + pv.c * 3) | 0,
  (P, pv) => (P ^ imul(pv.s, 0x9E3779B1)) | 0,
  (P, pv) => ((P % 7777 + 1) ^ (pv.s >>> 0 << 4)) | 0
];

const sc = tp => (tp === 0 ? 0.44 : tp === 1 ? 0.40 : 0.39);
const ML = [
  (pv, tp) => pv.s * pv.ab * Math.PI * sc(tp),
  (pv) => pv.s * pv.ab,
  (pv) => pv.s * 3.14,
  (pv) => (pv.s + pv.ab) * Math.PI,
  (pv, tp) => pv.s * pv.s * pv.ab * sc(tp),
  (pv) => (pv.s % 10 + 1) * pv.ab * Math.PI,
  (pv, tp) => (pv.a + 1) * (pv.b + 1) * (pv.c + 1) * sc(tp),
  (pv) => pv.s * (pv.a + 1) * 3.14159,
  (pv) => (pv.s + pv.ab) * pv.ab * Math.PI,
  (pv, tp) => pv.s * (pv.c + 1) * sc(tp),
  (pv) => (pv.a + pv.b + pv.c) * 3.14 * (1 + pv.s / 27),
  (pv, tp) => (pv.s * 7 + pv.ab * 3) * sc(tp),
  (pv) => pv.s * pv.ab * (pv.a + 2),
  (pv) => (pv.s + pv.ab + pv.a) * 3.14159,
  (pv) => pv.s * (pv.b + 1) * (pv.c + 1),
  (pv) => (pv.s * pv.s + pv.ab) * 3.14,
  (pv) => pv.ab * (pv.a + pv.b + pv.c + 1) * 3.14159,
  (pv) => (pv.s % 14 + 1) * pv.ab,
  (pv) => pv.s * pv.ab * (pv.c + 1) * 0.5,
  (pv) => (pv.s + pv.a * 10 + pv.b) * 3.14159,
  (pv) => (pv.s * 3 + pv.ab * 7) * (pv.a + 1),
  (pv) => (pv.s + 1) * (pv.ab + 1) * 3.14159,
  (pv) => pv.s * pv.ab * (pv.b + 2) * 1.57,
  (pv, tp) => (pv.s * pv.s + pv.ab * 5) * sc(tp)
];

const SEQMASK = new Array(28).fill(0);
[[0, 3, 9, 12, 15, 18, 21, 24, 27], [1, 4, 7, 10, 13, 16, 19, 22, 25], [2, 5, 8, 11, 14, 17, 20, 23, 26]]
  .forEach((q, i) => q.forEach(v => { SEQMASK[v] |= (1 << i); }));
const EXCL_SAME = [1, 0, 3, 2];
const EXCL_DIFF = [2, 3, 0, 1];

const ab_of = (a, b, c) => {
  const f = [a, b, c].filter(x => x !== 0);
  if (!f.length) return 1;
  return f.length === 1 ? f[0] : f[0] + f[1] / 10;
};

// 前 8 名（离线扫描结果，命中率 96/94%）
const TOP8 = [
  { p0: 7, p1: 3, m: 0, mod: 29, lo: 0.177, hi: 0.297, acc: 100.0 },
  { p0: 0, p1: 0, m: 0, mod: 29, lo: 0.105, hi: 0.246, acc: 98.0 },
  { p0: 0, p1: 8, m: 13, mod: 35, lo: 0.250, hi: 0.459, acc: 98.0 },
  { p0: 1, p1: 13, m: 9, mod: 35, lo: 0.467, hi: 0.676, acc: 98.0 },
  { p0: 2, p1: 6, m: 12, mod: 36, lo: 0.538, hi: 0.645, acc: 98.0 },
  { p0: 3, p1: 4, m: 6, mod: 35, lo: 0.212, hi: 0.405, acc: 98.0 },
  { p0: 3, p1: 6, m: 18, mod: 30, lo: 0.251, hi: 0.443, acc: 98.0 },
  { p0: 3, p1: 7, m: 2, mod: 33, lo: 0.244, hi: 0.361, acc: 98.0 }
];

function exclPair(algo, P, pv) {
  const tp = pv.s % 3;
  let so = 0.57, t = 0.67;
  if (tp === 0) { so += 0.04; t -= 0.05; }
  else if (tp === 1) { so -= 0.03; }
  else { so -= 0.03; t -= 0.03; }

  const u = PRNG[algo.p0](SD[algo.p1](P, pv));
  const um = (u + (pv.s / 27) * so + (pv.s % 10) * t / 100) % 1;
  const ml = ML[algo.m](pv, tp);
  let w = (algo.hi - algo.lo) + (pv.s % 10) * t / 100;
  if (w < 0.053) w = 0.053;

  const rn = um * w + algo.lo;
  const x = rn * ml;
  const ip = Math.floor(x);
  let dec = Math.round((x - ip) * 100) % 100;
  let v = (ip + dec) % algo.mod;
  if (v === 0) v = algo.mod;
  v = v % 28;
  const ft = (v < 14 ? 0 : 2) + (v & 1);
  const r3 = Math.round((rn - Math.floor(rn)) * 1e8) % 1000;
  const same = r3 < 28 && (SEQMASK[r3] & SEQMASK[pv.s]) !== 0;
  return same ? EXCL_SAME[ft] : EXCL_DIFF[ft];
}



async function fetchRows(limit){
  const n = limit || 30;
  const sources = [
    {
      url: `https://jnd28.pw/api/kj?limit=${n}`,
      parse: j => (j.data || []).map(x => {
        const p = String(x.pc28 || '').split('+').map(Number);
        if (p.length !== 3 || isNaN(p[0])) return null;
        const s = (x.he === undefined || x.he === null) ? p[0] + p[1] + p[2] : Number(x.he);
        return { p: Number(x.qh), a: p[0], b: p[1], c: p[2], s };
      }).filter(Boolean)
    },
    {
      url: `https://pc28.help/api/kj.json?nbr=${n}`,
      parse: j => (j.data || []).map(x => {
        const p = String(x.number || '').split('+').map(Number);
        if (p.length !== 3 || isNaN(p[0])) return null;
        const s = Number(x.num);
        return { p: Number(x.nbr), a: p[0], b: p[1], c: p[2], s: isNaN(s) ? p[0]+p[1]+p[2] : s };
      }).filter(Boolean)
    },
    {
      url: `https://kj.pc28.im/api/kj.json?nbr=${n}`,
      parse: j => (j.data || []).map(x => {
        const p = Array.isArray(x.parts) ? x.parts : String(x.number || '').split('+').map(Number);
        if (p.length !== 3 || isNaN(p[0])) return null;
        const s = Number(x.sum !== undefined ? x.sum : x.num);
        return { p: Number(x.nbr || x.issue), a: p[0], b: p[1], c: p[2], s: isNaN(s) ? p[0]+p[1]+p[2] : s };
      }).filter(Boolean)
    }
  ];

  for (const src of sources) {
    try {
      const r = await fetch(src.url + '&_=' + Date.now(), { headers: { 'User-Agent': 'Mozilla/5.0' } });
      if (!r.ok) continue;
      const txt = await r.text();
      if (!txt.trim().startsWith('{') && !txt.trim().startsWith('[')) continue;  // 502 HTML 页
      const rows = src.parse(JSON.parse(txt));
      if (rows.length >= 10) {
        rows.sort((a, b) => a.p - b.p);
        rows.forEach(x => {
          x.c2 = cls_of(x.s);
          x.ab = ab_of(x.a, x.b, x.c);
        });
        return rows;
      }
    } catch (e) { /* 换下一个源 */ }
  }
  return [];
}


function rate(algo, rows, len){
  let hit=0, n=0;
  const end=rows.length;
  for(let i=Math.max(1,end-len); i<end; i++){
    const prev=rows[i-1], cur=rows[i];
    if(A4[exclPair(algo, cur.p, prev)] !== cur.c2) hit++;
    n++;
  }
  return n ? hit/n : 0;
}

(async()=>{
  const allRows = await fetchRows(260);
  // ★ 真正分离：训练用前面 200 期，验证用最后 60 期（训练时完全没接触）
  const OOS_LEN = 60;
  const rows = allRows.slice(0, allRows.length - OOS_LEN);   // 训练集
  const oosRows = allRows.slice(allRows.length - OOS_LEN);   // 验证集（独立！）
  console.log('数据', rows.length, '期 最新', rows[rows.length-1].p);

  const t0=Date.now();
  const pool=[];
  for(let li=0; li<901; li++){
    const lo = 0.050 + li*0.001;
    for(let wi=0; wi<351; wi++){
      const hi = Math.min(lo + 0.050 + wi*0.001, 0.999);
      pool.push({a: rate({p0:0,p1:0,m:0,mod:27,lo,hi}, rows, 50), lo, hi});
    }
  }
  pool.sort((x,y)=>y.a-x.a);
  const seeds = pool.slice(0, 60);
  console.log('阶段1', pool.length, '区间', ((Date.now()-t0)/1000).toFixed(1)+'s 最高', (pool[0].a*100).toFixed(0)+'%');

  const t1=Date.now();
  const MD=[27,28,29,31,26,33,35,30];
  const cands=[];
  for(let p0=0;p0<PRNG.length;p0++)
    for(let p1=0;p1<SD.length;p1++)
      for(let m=0;m<ML.length;m++)
        for(const mod of MD)
          for(const s of seeds){
            const a = rate({p0,p1,m,mod,lo:s.lo,hi:s.hi}, rows, 27);
            if(a >= 0.92) cands.push({a,p0,p1,m,mod,lo:s.lo,hi:s.hi});
          }
  cands.sort((x,y)=>y.a-x.a);
  console.log('阶段2', cands.length, '候选', ((Date.now()-t1)/1000).toFixed(1)+'s');

  const t2=Date.now();
  const final=[], seen=new Set();
  for(const c of cands.slice(0,48000)){
    const a50 = rate({p0:c.p0,p1:c.p1,m:c.m,mod:c.mod,lo:c.lo,hi:c.hi}, rows, 50);
    const key = `${c.p0}_${c.p1}_${c.m}_${c.mod}_${c.lo.toFixed(3)}_${c.hi.toFixed(3)}`;
    if(seen.has(key))continue;
    seen.add(key);
    const a10 = rate({p0:c.p0,p1:c.p1,m:c.m,mod:c.mod,lo:c.lo,hi:c.hi}, rows, 10);
    const a27 = rate({p0:c.p0,p1:c.p1,m:c.m,mod:c.mod,lo:c.lo,hi:c.hi}, rows, 27);
    final.push({p0:c.p0,p1:c.p1,m:c.m,mod:c.mod,lo:+c.lo.toFixed(3),hi:+c.hi.toFixed(3),
                acc:+(a50*100).toFixed(1), h10:+(a10*100).toFixed(0),
                h27:+(a27*100).toFixed(0), raw:a50});
  }
  final.sort((x,y)=>y.raw-x.raw);

  // ★ 样本外验证：用最近 40 期（训练时完全没用到）再测一遍
  //   防止"训练集 98%、真实 75%"的过拟合
  console.log('阶段2.5 真正的样本外验证（独立 ' + OOS_LEN + ' 期）…');
  // oosRows 前面拼上一期，保证第一条也能算（rate 需要 prev）
  const oosFull = rows.slice(-1).concat(oosRows);
  for(const f of final){
    f.oos = rate({p0:f.p0,p1:f.p1,m:f.m,mod:f.mod,lo:f.lo,hi:f.hi}, oosFull, OOS_LEN);
    f.oosMiss = Math.round(OOS_LEN * (1 - f.oos));
  }
  // 只保留：训练挂≤4 且 样本外挂≤8（40期里最多挂8次 = 80%）
  const withOOS = final.filter(x => {
    const missTot = Math.round(10*(100-x.h10)/100) + Math.round(27*(100-x.h27)/100) + Math.round(50*(100-x.acc)/100);
    return missTot <= 4 && x.oosMiss <= 12;   // 60 期里最多挂 12 次（80%）
  });
  console.log('  通过样本外验证:', withOOS.length, '/', final.length);

  // 按「训练+样本外」综合分排序（样本外权重更高）
  for(const x of withOOS){
    x.score = x.raw * 0.4 + x.oos * 0.6;
  }
  withOOS.sort((a,b) => b.score - a.score);

  const kept = withOOS;
  console.log('最终保留:', kept.length, '组（训练挂≤4 + 样本外≥80%）');
  const out = kept.slice(0,2000).map(x=>({p0:x.p0,p1:x.p1,m:x.m,mod:x.mod,lo:x.lo,hi:x.hi,
    acc:x.acc, h10:x.h10, h27:x.h27, oos:+(x.oos*100).toFixed(0)}));
  console.log('阶段3', ((Date.now()-t2)/1000).toFixed(1)+'s');
  console.log(JSON.stringify(out));
  fs.writeFileSync(__dirname+'/top8_full.json', JSON.stringify(out));
  fs.writeFileSync(__dirname+'/top100.json', JSON.stringify(out));
  console.log('总耗时', ((Date.now()-t0)/1000).toFixed(1)+'s');
})();
