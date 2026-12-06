// 读取 top8_full.json → 改写 worker.js 的 TOP8 → 部署到 Cloudflare
const fs = require('fs');
const path = require('path');

const TOKEN = process.env.CF_TOKEN;
const ACC = process.env.CF_ACCOUNT;
const BOT = process.env.BOT_TOKEN;
if (!TOKEN || !ACC) { console.error('缺少 CF_TOKEN 或 CF_ACCOUNT'); process.exit(1); }
if (!BOT) { console.error('缺少 BOT_TOKEN'); process.exit(1); }

const KV = {
  CARDS: 'f14de95a0f534d47879aaecfb127fbfd',
  USERS: '09d178bb58114755a9d7ad8803c2185a',
  STATS: 'c6fc4f873fcb4b6c84736c20fbe4dce2',
  CONF:  'addb6743431040308eadba6ed21effd3',
};

const top = JSON.parse(fs.readFileSync(path.join(__dirname, 'top8_full.json'), 'utf8'));
console.log('扫描结果：' + top.length + ' 组，前3 ' + top.slice(0, 3).map(a => a.acc + '%').join(', '));

// ★ 按质量门控（不是按数量）
const MIN_POOL = 50;          // 最少 50 组
const MIN_OOS = 80;           // 样本外平均命中率 ≥80%

if (top.length < MIN_POOL) {
  console.log('⛔ 参数只有 ' + top.length + ' 组（< ' + MIN_POOL + '），太少，跳过部署');
  process.exit(0);
}

// 算样本外平均
const withOOS = top.filter(a => typeof a.oos === 'number');
const avgOOS = withOOS.length ? withOOS.reduce((s,a)=>s+a.oos,0) / withOOS.length : null;

if (avgOOS !== null && avgOOS < MIN_OOS) {
  console.log('⛔ 样本外平均 ' + avgOOS.toFixed(1) + '%（< ' + MIN_OOS + '%），质量不足，跳过部署');
  console.log('   保留线上现有参数不动');
  process.exit(0);
}

console.log('✓ 质量门控通过：' + top.length + ' 组' + (avgOOS !== null ? '，样本外 ' + avgOOS.toFixed(1) + '%' : ''));

// ★ 只有「新参数质量 ≥ 现行参数」时才替换
const fs2 = require('fs');
const wp2 = path.join(__dirname, 'worker.js');
let existSrc = '';
try { existSrc = fs2.readFileSync(wp2, 'utf8'); } catch (e) {}
const existMatch = existSrc.match(/const TOP100 = \[([\s\S]*?)\n\];/);
let existAvg = 0, existN = 0;
if (existMatch) {
  for (const line of existMatch[1].split('\n')) {
    if (!line.includes('p0:')) continue;
    const m2 = line.match(/acc: ([\d.]+)/);
    if (m2) { existAvg += parseFloat(m2[1]); existN++; }
  }
  if (existN) existAvg /= existN;
}

const newAvg = top.reduce((s,a)=>s+(a.acc||0),0) / top.length;
console.log('现行参数: ' + existN + ' 组，平均 ' + existAvg.toFixed(2) + '%');
console.log('新参数:   ' + top.length + ' 组，平均 ' + newAvg.toFixed(2) + '%');

if (existN > 0 && newAvg < existAvg - 0.5) {
  console.log('⛔ 新参数平均比现行低 ' + (existAvg - newAvg).toFixed(2) + ' 个点，跳过部署');
  console.log('   保留线上现有参数');
  process.exit(0);
}
// ★ 默认不自动部署（避免劣质参数覆盖）
// 只有环境变量 AUTO_DEPLOY=1 时才真正部署
if (process.env.AUTO_DEPLOY !== '1') {
  console.log('⏸ 自动部署已关闭（AUTO_DEPLOY != 1）');
  console.log('   新参数质量达标，但需人工确认后部署');
  console.log('   扫描结果已保存，手动部署：AUTO_DEPLOY=1 node deploy.js');
  process.exit(0);
}
console.log('✓ 新参数不差于现行，继续部署');

// 生成 TOP100 代码块
const lines = top.map(a =>
  `  { p0: ${a.p0}, p1: ${a.p1}, m: ${a.m}, mod: ${a.mod}, lo: ${a.lo.toFixed(3)}, hi: ${a.hi.toFixed(3)}, acc: ${a.acc.toFixed(1)}, h10: ${a.h10 !== undefined ? a.h10 : a.acc}, h27: ${a.h27 !== undefined ? a.h27 : a.acc} }`);
const block = 'const TOP100 = [\n' + lines.join(',\n') + '\n];\nconst TOP8 = TOP100.slice(0, 8);';

const wp = path.join(__dirname, 'worker.js');
let src = fs.readFileSync(wp, 'utf8');
src = src.replace(/const TOP100 = \[[\s\S]*?\n\];\nconst TOP8 = TOP100\.slice\(0, 8\);/, block);
src = src.replace('__BOT_TOKEN__', BOT);      // 部署时才注入真 token
console.log('已更新 worker.js（token 已注入）');

(async () => {
  const boundary = '----gh' + Math.random().toString(36).slice(2);
  const meta = {
    main_module: 'worker.js',
    compatibility_date: '2024-11-01',
    bindings: Object.entries(KV).map(([name, id]) => ({ type: 'kv_namespace', name, namespace_id: id })),
  };
  const body =
    `--${boundary}\r\nContent-Disposition: form-data; name="metadata"\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(meta)}\r\n` +
    `--${boundary}\r\nContent-Disposition: form-data; name="worker.js"; filename="worker.js"\r\nContent-Type: application/javascript+module\r\n\r\n` +
    src +
    `\r\n--${boundary}--\r\n`;

  const res = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${ACC}/workers/scripts/li`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${TOKEN}`,
        'Content-Type': `multipart/form-data; boundary=${boundary}`,
      },
      body,
    }
  );
  const j = await res.json();
  if (!j.success) { console.error('部署失败', JSON.stringify(j.errors)); process.exit(1); }
  console.log('✅ 部署成功');
})();
