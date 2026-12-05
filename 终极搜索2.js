const fs = require('fs');
let src = fs.readFileSync('/storage/emulated/0/Download/worker.js', 'utf8');
src = src.replace(/export default[\s\S]*$/, '');
src += '\nmodule.exports={fetchRows:fetchRows,backtest:backtest,exclPair:exclPair,TOP100:TOP100,A4:A4};';
fs.writeFileSync('/tmp/s2.js', src);
const m = require('/tmp/s2.js');
const P = (...a) => console.log(a.join(' '));

(async () => {
  const rows = await m.fetchRows(500);
  P('数据', rows.length, '期（' + rows[0].p + ' → ' + rows[rows.length-1].p + '）');

  const mis = a => Math.round(10*(100-(a.h10??a.acc))/100)
                  + Math.round(27*(100-(a.h27??a.acc))/100)
                  + Math.round(50*(100-a.acc)/100);
  const pool = m.TOP100.slice().sort((x,y)=>mis(x)-mis(y));
  P('参数池', pool.length, '组');

  const START = 60;
  const N = rows.length - START;
  P('预计算', N, '期 ×', pool.length, '组…');
  const M = [], act = [];
  for (let i = START; i < rows.length; i++) {
    const hist = rows.slice(0, i);
    const last = hist[hist.length-1];
    const row = [];
    for (const a of pool) row.push(m.A4.indexOf(m.A4[m.exclPair(a, last.p+1, last)]));
    M.push(row);
    act.push(m.A4.indexOf(rows[i].c2));
  }
  // 每组的历史命中率（h50/h10）用于权重
  const h50v = pool.map(a => m.backtest(a, rows, 50));
  const h10v = pool.map(a => m.backtest(a, rows, 10));
  P('预计算完成\n');

  function wf(lookback, poolsize, wmode, warmup=40) {
    const seq = [];
    for (let i = warmup; i < N; i++) {
      const ps = Math.max(0, i-lookback);
      const correct = new Array(pool.length).fill(0);
      for (let k = ps; k < i; k++)
        for (let j = 0; j < pool.length; j++)
          if (M[k][j] === act[k]) correct[j]++;
      const order = correct.map((c,j)=>[c,j]).sort((a,b)=>b[0]-a[0]);
      const chosen = order.slice(0, poolsize);
      const v = [0,0,0,0];
      for (const [c,j] of chosen) {
        let w = 1;
        if (wmode==='hit') w = Math.max(c,1);
        else if (wmode==='hit2') { const x=Math.max(c,1); w=x*x; }
        else if (wmode==='hit3') { const x=Math.max(c,1); w=x*x*x; }
        else if (wmode==='h50') w = Math.max(h50v[j], 0.1);
        else if (wmode==='h10') w = Math.max(h10v[j], 0.1);
        else if (wmode==='lin') w = 1/(1+mis(pool[j]));
        v[M[i][j]] += w;
      }
      let b=0; for (let k=1;k<4;k++) if (v[k]>v[b]) b=k;
      seq.push(act[i]!==b);
    }
    let ch=0,mh=0,cm=0,mm=0;
    for (const x of seq) { if(x){ch++;mh=Math.max(mh,ch);cm=0;} else {cm++;mm=Math.max(mm,cm);ch=0;} }
    return { rate: seq.filter(x=>x).length/seq.length*100, mh, mm };
  }

  const LBS=[10,15,20,25,30,40,50,60,80,100];
  const PSS=[30,50,80,100,120,150,200,250,300];
  const WMS=['eq','hit','hit2','hit3','h50','h10','lin'];
  P('搜索', LBS.length*PSS.length*WMS.length, '组合…');
  const res=[];
  for (const lb of LBS) {
    for (const ps of PSS) {
      if (ps > pool.length) continue;
      for (const wm of WMS) {
        const r = wf(lb, ps, wm);
        res.push({lb, ps, wm, ...r});
      }
    }
    P('  窗口', lb, '完');
  }

  res.sort((a,b)=>b.rate-a.rate || a.mm-b.mm);
  P('\n' + '='.repeat(66));
  P('  630 组合 Top 15（可信）');
  P('='.repeat(66));
  P('窗口      池子      权重    胜率      连中    连挂');
  for (const x of res.slice(0,15))
    P((x.lb+'期').padEnd(10) + ('前'+x.ps).padEnd(10) + x.wm.padEnd(8)
      + (x.rate.toFixed(1)+'%').padEnd(10) + (x.mh+'期').padEnd(8) + x.mm+'期');

  const cur = res.findIndex(x=>x.lb===20 && x.ps===100 && x.wm==='hit2');
  if (cur>=0) {
    const c=res[cur];
    P('\n当前（20期/100组/hit2）: ' + c.rate.toFixed(1) + '% ｜ 连中' + c.mh + ' ｜ 连挂' + c.mm + ' ｜ 排名 ' + (cur+1) + '/' + res.length);
  }
  P('\n🏆 最优: ' + res[0].lb+'期 + 前'+res[0].ps+'组 + '+res[0].wm + ' = ' + res[0].rate.toFixed(1) + '%（连中'+res[0].mh+' 连挂'+res[0].mm+'）');
})();
