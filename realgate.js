// 给 deploy.js 用的真实回测模块
const fs = require('fs');
const https = require('https');

function fetchJSON(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers: { 'User-Agent': 'Mozilla/5.0' } }, res => {
      let d = '';
      res.on('data', c => d += c);
      res.on('end', () => {
        try { resolve(JSON.parse(d)); } catch (e) { reject(e); }
      });
    });
    req.on('error', reject);
    req.setTimeout(25000, () => { req.destroy(); reject(new Error('timeout')); });
  });
}

async function getRows() {
  const j = await fetchJSON('https://jnd28.pw/api/kj?limit=500');
  return (j.data || []).map(x => {
    const p = String(x.pc28 || '').split('+').map(Number);
    if (p.length !== 3 || isNaN(p[0])) return null;
    const s = (x.he == null) ? p[0]+p[1]+p[2] : Number(x.he);
    return { p: Number(x.qh), a: p[0], b: p[1], c: p[2], s,
             c2: (s>=14?'大':'小') + (s%2?'单':'双') };
  }).filter(Boolean).sort((a,b)=>a.p-b.p);
}

// 用参数池跑投票回测
function backtestPool(pool, rows, workerModule) {
  if (!rows || rows.length < 300) return null;
  const A4 = workerModule.A4;
  const exclPair = workerModule.exclPair;
  const misOf = a => {
    const h10 = (a.h10 !== undefined) ? a.h10 : a.acc;
    const h27 = (a.h27 !== undefined) ? a.h27 : a.acc;
    const h50 = a.acc;
    return Math.round(10*(100-h10)/100) + Math.round(27*(100-h27)/100) + Math.round(50*(100-h50)/100);
  };
  const sorted = pool.slice().sort((x,y)=>misOf(x)-misOf(y));
  const NP = sorted.length;
  const START = 60, N = rows.length - START;
  if (N < 260) return null;

  const M = [], ACT = [];
  for (let i = START; i < rows.length; i++) {
    const last = rows[i-1];
    const row = [];
    for (let j = 0; j < NP; j++) {
      row.push(A4.indexOf(A4[exclPair(sorted[j], last.p+1, last)]));
    }
    M.push(row);
    ACT.push(A4.indexOf(rows[i].c2));
  }

  let hit = 0, n = 0;
  for (let i = 250; i < N; i++) {
    const lo = Math.max(0, i-250);
    const cw = [];
    for (let j = 0; j < NP; j++) {
      let c = 0;
      for (let k = lo; k < i; k++) if (M[k][j] === ACT[k]) c++;
      cw.push({ c, j });
    }
    cw.sort((a,b)=>b.c-a.c);
    const v = [0,0,0,0];
    for (const {c,j} of cw.slice(0, 5)) {
      const hits = Math.max(c, 1);
      const acc = (sorted[j].acc || 90) / 100;
      const quality = 1 / (1 + misOf(sorted[j]));
      v[M[i][j]] += hits * quality * acc;
    }
    let b = 0;
    for (let k = 1; k < 4; k++) if (v[k] > v[b]) b = k;
    if (ACT[i] !== b) hit++;
    n++;
  }
  return n > 0 ? hit / n * 100 : null;
}

module.exports = { getRows, backtestPool };
