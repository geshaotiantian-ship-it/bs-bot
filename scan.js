// 优化版扫描：内联热点、缓存局部变量，目标 10 秒内出 100%
const https=require('https'), fs=require('fs');

function get(url){return new Promise((res,rej)=>{
  https.get(url,{headers:{'User-Agent':'Mozilla/5.0'},family:4},r=>{
    let b='';r.setEncoding('utf8');r.on('data',c=>b+=c);r.on('end',()=>res(b));
  }).on('error',rej);
});}

const A4=['小双','小单','大双','大单'];
let PR,SQ,EXS,EXD,MLS;

function init(){
  // 从 悲秋伤春报数.py 无法直接取，这里内置与 worker 一致的实现
  const imul=(a,b)=>Math.imul(a|0,b|0)>>>0;
  PR=[
   s=>{let x=(s+0x6D2B79F5)|0,t=Math.imul(x^(x>>>15),x|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296;},
   s=>{let x=(s|0)||2463534242;x^=x<<13;x^=x>>>17;x^=x<<5;return(x>>>0)/4294967296;},
   s=>((1664525*(s|0)+1013904223)>>>0)/4294967296,
   s=>{let z=(s+0x9E3779B9)|0;z=Math.imul(z^(z>>>16),0x85EBCA6B);z=Math.imul(z^(z>>>13),0xC2B2AE35);return((z^(z>>>16))>>>0)/4294967296;},
   s=>{let h=Math.imul((s|0)^0x27D4EB2F,2654435761);h^=h>>>15;return(h>>>0)/4294967296;},
   s=>{let h=(s^61)^(s>>>16);h=(h+(h<<3))>>>0;h^=h>>>4;h=Math.imul(h,0x27d4eb2d);h^=h>>>15;return(h>>>0)/4294967296;},
   s=>{let h=(s^0x5bd1e995)|0;h=(Math.imul(h,65599)+((h>>>13)^(h<<6)))>>>0;h^=h>>>11;return(h>>>0)/4294967296;},
   s=>{let x=(s^0x9E3779B9)|0;x^=x>>>15;x=Math.imul(x,0x2545F491);x^=x>>>13;x=Math.imul(x,0x85EBCA6B);x^=x>>>16;return(x>>>0)/4294967296;},
   s=>{let h=(s^0x811c9dc5)|0;h=Math.imul(h^(h>>>16),0x01000193);h=Math.imul(h^(h>>>13),0x01000193);return(h>>>0)/4294967296;},
   s=>{let h=(s+0x7ed55d16)|0;h=(h+(h<<12))|0;h=(h^0xc761c23c)^(h>>>19);h=(h+(h<<5))|0;h=(h^0x165667b1)^(h>>>13);return(h>>>0)/4294967296;}
  ];
}

const SD=[
 (P,pv)=>P,(P,pv)=>P%1000+1,(P,pv)=>(P^Math.imul(pv.s,7919))|0,(P,pv)=>(P+pv.s*31)|0,
 (P,pv)=>((P>>>3)^Math.imul(pv.s,2654435761))|0,(P,pv)=>Math.imul(P,2654435761)|0,
 (P,pv)=>((P+pv.s*pv.s)^Math.imul(pv.a||1,40503))|0,(P,pv)=>P%10000,
 (P,pv)=>((P>>>5)+(pv.s<<3))|0,(P,pv)=>(P^Math.imul(pv.a+pv.b+pv.c,2654435761))|0,
 (P,pv)=>Math.imul(P+pv.s,0x9E3779B1)|0,(P,pv)=>(P*31+pv.s*17+pv.b*7+pv.c*3)|0,
 (P,pv)=>(P^Math.imul(pv.s,0x9E3779B1))|0,(P,pv)=>((P%7777+1)^(pv.s>>>0<<4))|0
];
const scf=tp=>(tp===0?0.44:tp===1?0.40:0.39);
const ML=[
 (pv,tp)=>pv.s*pv.ab*Math.PI*scf(tp),(pv)=>pv.s*pv.ab,(pv)=>pv.s*3.14,(pv)=>(pv.s+pv.ab)*Math.PI,
 (pv,tp)=>pv.s*pv.s*pv.ab*scf(tp),(pv)=>(pv.s%10+1)*pv.ab*Math.PI,
 (pv,tp)=>(pv.a+1)*(pv.b+1)*(pv.c+1)*scf(tp),(pv)=>pv.s*(pv.a+1)*3.14159,
 (pv)=>(pv.s+pv.ab)*pv.ab*Math.PI,(pv,tp)=>pv.s*(pv.c+1)*scf(tp),
 (pv)=>(pv.a+pv.b+pv.c)*3.14*(1+pv.s/27),(pv,tp)=>(pv.s*7+pv.ab*3)*scf(tp),
 (pv)=>pv.s*pv.ab*(pv.a+2),(pv)=>(pv.s+pv.ab+pv.a)*3.14159,
 (pv)=>pv.s*(pv.b+1)*(pv.c+1),(pv)=>(pv.s*pv.s+pv.ab)*3.14,
 (pv)=>pv.ab*(pv.a+pv.b+pv.c+1)*3.14159,(pv)=>(pv.s%14+1)*pv.ab,
 (pv)=>pv.s*pv.ab*(pv.c+1)*0.5,(pv)=>(pv.s+pv.a*10+pv.b)*3.14159,
 (pv)=>(pv.s*3+pv.ab*7)*(pv.a+1),(pv)=>(pv.s+1)*(pv.ab+1)*3.14159,
 (pv)=>pv.s*pv.ab*(pv.b+2)*1.57,(pv,tp)=>(pv.s*pv.s+pv.ab*5)*scf(tp)
];
const MD=[27,28,29,31,26,33,35,30,32,34,36,37,38];
SQ=new Array(28).fill(0);
[[0,3,9,12,15,18,21,24,27],[1,4,7,10,13,16,19,22,25],[2,5,8,11,14,17,20,23,26]]
 .forEach((q,i)=>q.forEach(v=>{SQ[v]|=(1<<i);}));
EXS=[1,0,3,2]; EXD=[2,3,0,1];
const clsOf=s=>(s>=14?'大':'小')+(s%2?'单':'双');
const abOf=(a,b,c)=>{const f=[a,b,c].filter(x=>x!==0);if(!f.length)return 1;return f.length===1?f[0]:f[0]+f[1]/10;};

(async()=>{
  init();
  const txt=await get('https://jnd28.pw/api/kj?limit=200');
  const j=JSON.parse(txt);
  const rows=(j.data||[]).map(x=>{
    const n=String(x.pc28||'').split('+').map(Number);
    if(n.length!==3||isNaN(n[0]))return null;
    const s=(x.he===undefined||x.he===null)?(n[0]+n[1]+n[2]):Number(x.he);
    return {p:Number(x.qh),a:n[0],b:n[1],c:n[2],s,ab:abOf(n[0],n[1],n[2]),c2:clsOf(s)};
  }).filter(Boolean).sort((x,y)=>x.p-y.p);

  const N=rows.length, end=N;
  console.log('数据',N,'期 最新',rows[N-1].p);
  const AT=new Uint8Array(N);
  for(let i=0;i<N;i++) AT[i]=A4.indexOf(rows[i].c2);

  // 预计算每个变体的 um / ml / tail / sm（只算一次）
  const K=rows.length;
  const UMF=[], MLF=[], TLF=[], SMF=[];
  for(let v=0;v<10*14*24;v++){
    const p0=(v/336)|0, p1=((v/24)|0)%14, m=v%24;
    const um=new Float64Array(K),ml=new Float64Array(K),tl=new Float64Array(K),sm=new Uint8Array(K);
    const pf=PR[p0],sf=SD[p1],mf=ML[m];
    for(let i=1;i<K;i++){
      const pv=rows[i-1],tp=pv.s%3;
      let so=0.57,t=0.67;
      if(tp===0){so+=0.04;t-=0.05;}else if(tp===1){so-=0.03;}else{so-=0.03;t-=0.03;}
      um[i]=(pf(sf(rows[i].p,pv))+(pv.s/27)*so+(pv.s%10)*t/100)%1;
      ml[i]=mf(pv,tp);
      tl[i]=(pv.s%10)*t/100;
      sm[i]=SQ[pv.s];
    }
    UMF.push(um);MLF.push(ml);TLF.push(tl);SMF.push(sm);
  }
  console.log('上下文预计算完成');

  function hits(vi,lo,hi,mod,from,to,out){
    const um=UMF[vi],ml=MLF[vi],tl=TLF[vi],sm=SMF[vi];
    let h=0,n=0;
    const w0=(hi-lo);
    for(let i=from;i<to;i++){
      let w=w0+tl[i]; if(w<0.053)w=0.053;
      const rn=um[i]*w+lo, x=rn*ml[i];
      const ip=Math.floor(x);
      let dec=Math.round((x-ip)*100)%100;
      let v=(ip+dec)%mod; if(v===0)v=mod; v=v%28;
      const ft=(v<14?0:2)+(v&1);
      const r3=Math.round((rn-Math.floor(rn))*1e8)%1000;
      const same=(r3<28)&&((SQ[r3]&sm[i])!==0);
      if(AT[i]!==(same?EXS[ft]:EXD[ft]))h++;
      n++;
    }
    return n?h/n:0;
  }

  const LO0=0.100,LOS=0.001,LON=791,W0=0.100,WS=0.001,WN=151;
  const pool=[];
  const t0=Date.now();
  for(let li=0;li<LON;li++){
    const lo=LO0+li*LOS;
    for(let wi=0;wi<WN;wi++){
      const hi=Math.min(lo+W0+wi*WS,0.999);
      pool.push({a:hits(0,lo,hi,27,end-50,end),lo,hi});
    }
  }
  pool.sort((x,y)=>y.a-x.a);
  const seeds=pool.slice(0,80);
  console.log('阶段1',pool.length,'区间',((Date.now()-t0)/1000).toFixed(1)+'s 最高',(pool[0].a*100).toFixed(0)+'%');

  const t1=Date.now();
  const cands=[];
  for(let vi=0;vi<UMF.length;vi++){
    for(let mi=0;mi<MD.length;mi++){
      const mod=MD[mi];
      for(let si=0;si<seeds.length;si++){
        const s=seeds[si];
        const a=hits(vi,s.lo,s.hi,mod,end-27,end);
        if(a>=0.92) cands.push({a,vi,mod,lo:s.lo,hi:s.hi});
      }
    }
  }
  cands.sort((x,y)=>y.a-x.a);
  console.log('阶段2',cands.length,'候选',((Date.now()-t1)/1000).toFixed(1)+'s');

  const t2=Date.now();
  const final=[];
  const seen=new Set();
  for(const c of cands.slice(0,4000)){
    const a=hits(c.vi,c.lo,c.hi,c.mod,end-50,end);
    const p0=(c.vi/336)|0, p1=((c.vi/24)|0)%14, m=c.vi%24;
    const key=p0+'_'+p1+'_'+m+'_'+c.mod+'_'+c.lo.toFixed(3)+'_'+c.hi.toFixed(3);
    if(seen.has(key))continue;
    seen.add(key);
    final.push({a,p0,p1,m,mod:c.mod,lo:+c.lo.toFixed(3),hi:+c.hi.toFixed(3),acc:+(a*100).toFixed(1)});
  }
  final.sort((x,y)=>y.a-x.a);
  const top=final.slice(0,8);
  console.log('阶段3',((Date.now()-t2)/1000).toFixed(1)+'s');
  console.log(JSON.stringify(top.map(x=>({p0:x.p0,p1:x.p1,m:x.m,mod:x.mod,lo:x.lo,hi:x.hi,acc:x.acc}))));
  fs.writeFileSync(__dirname+'/top8_full.json', JSON.stringify(top.map(x=>({p0:x.p0,p1:x.p1,m:x.m,mod:x.mod,lo:x.lo,hi:x.hi,acc:x.acc}))));
  console.log('总耗时',((Date.now()-t0)/1000).toFixed(1)+'s');
})();
