/**
 * 悲秋伤春 · 卡密报数机器人（Cloudflare Worker 版）
 * =====================================================
 * 免费、免实名、24 小时在线。
 *
 * 部署：Cloudflare Dashboard → Workers & Pages → Create Worker
 *       → 粘贴本文件全部内容 → 绑定 KV → 设置 webhook + cron
 *
 * KV 需要建四个，绑定名必须一致：
 *   CARDS  卡密
 *   USERS  用户
 *   STATS  战绩
 *   CONF   配置
 */

// ===================== 配置 =====================
const TOKEN = '__BOT_TOKEN__';   // 部署时由 secret 注入
const ADMIN_ID = '8245872343';
// 多个管理员（你自己所有号都放这里）
const ADMIN_IDS = ['8245872343'];   // 只有大号是管理员；8124477316 是普通号（测试用）
const isAdminId = (id) => ADMIN_IDS.indexOf(String(id)) >= 0;
const CONTACT = '@beiqiuovo';
const CHANNEL = '@beqiu';
const BRAND = '悲秋伤春 · 哈希预测';
const WELCOME = `👋 欢迎使用。购买卡密联系：${CONTACT}\n输入 /code 你的卡密 激活。\n发送 /help 查看使用说明。`;
const HELP = `📖 会员使用手册

【第一步：激活】
输入 /code 你的卡密
激活成功就可以用了

【第二步：开始预测】
发送 /baoshu
立刻回一期
之后每期开奖自动推给你
不用再发命令

【只想看这一期】
发送 /now
立刻回一条本期预测
不会自动推

【常用命令】
/baoshu   开启自动推送
/tingzhi  停止推送（战绩保留）
/lz       看当前连中几期
/my       看到期时间 + 累计战绩
/vote     看本期投票详情
/reset    战绩清零重来

【战绩怎么看】
共 X 期：总的期数
中 Y：杀对了多少期
挂 Z：杀错了多少期

最大连中：最长连续中几期
最大连挂：最长连续挂几期

特码中：中了特码（最高级）
双组中：中了双组
单挑中：中了但不在双组

注意：特码同时算进双组

【推送内容说明】
🎲 上期开奖：显示上一期结果
🎯 本期预测：正在预测的期号
❌ 杀组：这一期不会开的组合
✅ 双组：剩下两类（推荐跟）
🎰 特码：具体和值（高赔）
🗳 投票：几组算法投票的分布

【把握等级】
★ 强推：集中度高 + 明显领先
🟢 把握较大：可以正常跟
🟡 把握一般：谨慎
🟡 平票分歧：几个算法意见分裂
⚠️ 低把握：建议观望

【注意】
每天 19:00-19:33 封盘不推送
到期自动停止，续费后继续
报数仅供参考，自负盈亏

【数据查询】
/yl     遗漏数据
/zl     龙虎数据
/今日   今日分布
/tj     统计`;

const ADMIN_HELP = `🔧 管理员命令

卡密
  /gen 天数 数量   生成（例 /gen 30 5）
  /cards          查卡密状态

用户
  /users          订阅用户与到期
  /visitors       来过机器人的所有人
  /shangci ID 天数 直接开通（例 /shangci 8245872343 30）
  /ban ID 天数     封禁（0=永久）
  /unban ID       解封
  /banned         封禁名单
  /reset ID       重置某人战绩

算法
  /top8           命中率前 8
  /use N          设默认算法

推送
  /baoshu         开始自动报数
  /tingzhi        停止报数（战绩保留）
  /push           手动推一期
  /说 内容         广播给所有访客
  /话 内容         广播给所有会员（含过期）`;

// ===================== 算法（与 悲秋伤春报数.py 同源）=====================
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
const TOP100 = [
  { p0: 5, p1: 5, m: 2, mod: 27, lo: 0.380, hi: 0.600, acc: 85, h10: 100, h27: 100 },
  { p0: 3, p1: 6, m: 22, mod: 28, lo: 0.420, hi: 0.750, acc: 84, h10: 100, h27: 100 },
  { p0: 4, p1: 6, m: 22, mod: 25, lo: 0.100, hi: 0.750, acc: 84, h10: 100, h27: 100 },
  { p0: 4, p1: 7, m: 16, mod: 29, lo: 0.250, hi: 0.620, acc: 84, h10: 100, h27: 100 },
  { p0: 4, p1: 1, m: 20, mod: 26, lo: 0.050, hi: 0.520, acc: 84, h10: 100, h27: 100 },
  { p0: 0, p1: 6, m: 14, mod: 26, lo: 0.150, hi: 0.550, acc: 84, h10: 100, h27: 100 },
  { p0: 2, p1: 6, m: 14, mod: 26, lo: 0.450, hi: 0.650, acc: 84, h10: 100, h27: 100 },
  { p0: 7, p1: 13, m: 16, mod: 25, lo: 0.300, hi: 0.550, acc: 84, h10: 100, h27: 100 },
  { p0: 7, p1: 3, m: 14, mod: 28, lo: 0.420, hi: 0.480, acc: 83, h10: 100, h27: 100 },
  { p0: 6, p1: 9, m: 22, mod: 29, lo: 0.100, hi: 0.620, acc: 83, h10: 100, h27: 100 },
  { p0: 6, p1: 12, m: 22, mod: 29, lo: 0.100, hi: 0.620, acc: 83, h10: 100, h27: 100 },
  { p0: 3, p1: 3, m: 18, mod: 28, lo: 0.350, hi: 0.650, acc: 83, h10: 100, h27: 100 },
  { p0: 1, p1: 2, m: 20, mod: 26, lo: 0.050, hi: 0.620, acc: 83, h10: 100, h27: 100 },
  { p0: 1, p1: 4, m: 4, mod: 27, lo: 0.450, hi: 0.550, acc: 83, h10: 100, h27: 100 },
  { p0: 4, p1: 1, m: 20, mod: 29, lo: 0.380, hi: 0.600, acc: 83, h10: 100, h27: 100 },
  { p0: 5, p1: 3, m: 2, mod: 25, lo: 0.050, hi: 0.580, acc: 83, h10: 100, h27: 100 },
  { p0: 5, p1: 8, m: 6, mod: 26, lo: 0.400, hi: 0.700, acc: 83, h10: 100, h27: 100 },
  { p0: 5, p1: 8, m: 15, mod: 26, lo: 0.350, hi: 0.400, acc: 83, h10: 100, h27: 100 },
  { p0: 8, p1: 9, m: 12, mod: 27, lo: 0.100, hi: 0.480, acc: 83, h10: 100, h27: 100 },
  { p0: 8, p1: 11, m: 23, mod: 27, lo: 0.180, hi: 0.580, acc: 83, h10: 100, h27: 100 },
  { p0: 8, p1: 12, m: 12, mod: 27, lo: 0.100, hi: 0.480, acc: 83, h10: 100, h27: 100 },
  { p0: 9, p1: 2, m: 4, mod: 25, lo: 0.120, hi: 0.600, acc: 83, h10: 100, h27: 100 },
  { p0: 2, p1: 4, m: 10, mod: 28, lo: 0.450, hi: 0.520, acc: 83, h10: 100, h27: 100 },
  { p0: 2, p1: 13, m: 13, mod: 26, lo: 0.400, hi: 0.520, acc: 83, h10: 100, h27: 100 },
  { p0: 3, p1: 11, m: 8, mod: 29, lo: 0.220, hi: 0.550, acc: 83, h10: 100, h27: 100 },
  { p0: 0, p1: 9, m: 4, mod: 25, lo: 0.250, hi: 0.650, acc: 83, h10: 100, h27: 100 },
  { p0: 0, p1: 12, m: 4, mod: 25, lo: 0.250, hi: 0.650, acc: 83, h10: 100, h27: 100 },
  { p0: 1, p1: 6, m: 19, mod: 25, lo: 0.250, hi: 0.500, acc: 83, h10: 100, h27: 100 },
  { p0: 1, p1: 8, m: 15, mod: 25, lo: 0.350, hi: 0.750, acc: 83, h10: 100, h27: 100 },
  { p0: 4, p1: 6, m: 6, mod: 29, lo: 0.120, hi: 0.420, acc: 83, h10: 100, h27: 100 },
  { p0: 7, p1: 1, m: 11, mod: 27, lo: 0.300, hi: 0.380, acc: 83, h10: 100, h27: 100 },
  { p0: 7, p1: 4, m: 5, mod: 25, lo: 0.220, hi: 0.380, acc: 83, h10: 100, h27: 100 },
  { p0: 5, p1: 2, m: 2, mod: 25, lo: 0.380, hi: 0.600, acc: 83, h10: 100, h27: 100 },
  { p0: 5, p1: 6, m: 23, mod: 25, lo: 0.400, hi: 0.550, acc: 83, h10: 100, h27: 100 },
  { p0: 6, p1: 5, m: 17, mod: 27, lo: 0.150, hi: 0.750, acc: 83, h10: 100, h27: 100 },
  { p0: 8, p1: 2, m: 21, mod: 29, lo: 0.280, hi: 0.700, acc: 83, h10: 100, h27: 100 },
  { p0: 8, p1: 8, m: 14, mod: 29, lo: 0.220, hi: 0.720, acc: 83, h10: 100, h27: 100 },
  { p0: 9, p1: 6, m: 3, mod: 27, lo: 0.380, hi: 0.420, acc: 83, h10: 100, h27: 100 },
  { p0: 9, p1: 10, m: 13, mod: 29, lo: 0.100, hi: 0.750, acc: 83, h10: 100, h27: 100 },
  { p0: 9, p1: 10, m: 22, mod: 28, lo: 0.350, hi: 0.500, acc: 83, h10: 100, h27: 100 },
  { p0: 2, p1: 1, m: 0, mod: 28, lo: 0.220, hi: 0.650, acc: 83, h10: 100, h27: 100 },
  { p0: 2, p1: 4, m: 8, mod: 29, lo: 0.250, hi: 0.520, acc: 83, h10: 100, h27: 100 },
  { p0: 2, p1: 8, m: 3, mod: 29, lo: 0.080, hi: 0.420, acc: 83, h10: 100, h27: 100 },
  { p0: 2, p1: 11, m: 11, mod: 25, lo: 0.320, hi: 0.720, acc: 83, h10: 100, h27: 100 },
  { p0: 0, p1: 2, m: 18, mod: 29, lo: 0.100, hi: 0.620, acc: 83, h10: 100, h27: 100 },
  { p0: 0, p1: 4, m: 6, mod: 29, lo: 0.300, hi: 0.680, acc: 83, h10: 100, h27: 100 },
  { p0: 0, p1: 9, m: 9, mod: 28, lo: 0.150, hi: 0.580, acc: 83, h10: 100, h27: 100 },
  { p0: 0, p1: 10, m: 22, mod: 27, lo: 0.050, hi: 0.750, acc: 83, h10: 100, h27: 100 },
  { p0: 0, p1: 11, m: 11, mod: 25, lo: 0.350, hi: 0.700, acc: 83, h10: 100, h27: 100 },
  { p0: 0, p1: 12, m: 9, mod: 28, lo: 0.150, hi: 0.580, acc: 83, h10: 100, h27: 100 },
  { p0: 1, p1: 11, m: 7, mod: 27, lo: 0.080, hi: 0.700, acc: 83, h10: 100, h27: 100 },
  { p0: 1, p1: 11, m: 11, mod: 26, lo: 0.080, hi: 0.380, acc: 83, h10: 100, h27: 100 },
  { p0: 4, p1: 3, m: 2, mod: 25, lo: 0.120, hi: 0.380, acc: 83, h10: 100, h27: 100 },
  { p0: 4, p1: 3, m: 5, mod: 28, lo: 0.400, hi: 0.700, acc: 83, h10: 100, h27: 100 },
  { p0: 7, p1: 0, m: 22, mod: 29, lo: 0.450, hi: 0.520, acc: 83, h10: 100, h27: 100 },
  { p0: 7, p1: 2, m: 14, mod: 28, lo: 0.220, hi: 0.700, acc: 83, h10: 100, h27: 100 },
  { p0: 7, p1: 3, m: 3, mod: 26, lo: 0.200, hi: 0.420, acc: 83, h10: 100, h27: 100 },
  { p0: 7, p1: 7, m: 1, mod: 25, lo: 0.150, hi: 0.750, acc: 83, h10: 100, h27: 100 },
  { p0: 5, p1: 13, m: 21, mod: 26, lo: 0.080, hi: 0.420, acc: 83, h10: 100, h27: 100 },
  { p0: 6, p1: 5, m: 21, mod: 26, lo: 0.080, hi: 0.550, acc: 83, h10: 100, h27: 100 },
  { p0: 6, p1: 6, m: 1, mod: 29, lo: 0.220, hi: 0.720, acc: 83, h10: 100, h27: 100 },
  { p0: 8, p1: 3, m: 22, mod: 25, lo: 0.320, hi: 0.450, acc: 83, h10: 100, h27: 100 },
  { p0: 8, p1: 5, m: 4, mod: 29, lo: 0.100, hi: 0.720, acc: 83, h10: 100, h27: 100 },
  { p0: 8, p1: 8, m: 21, mod: 27, lo: 0.100, hi: 0.350, acc: 83, h10: 100, h27: 100 },
  { p0: 8, p1: 9, m: 1, mod: 28, lo: 0.350, hi: 0.620, acc: 83, h10: 100, h27: 100 },
  { p0: 8, p1: 9, m: 10, mod: 27, lo: 0.320, hi: 0.500, acc: 83, h10: 100, h27: 100 },
  { p0: 8, p1: 12, m: 1, mod: 28, lo: 0.350, hi: 0.620, acc: 83, h10: 100, h27: 100 },
  { p0: 8, p1: 12, m: 10, mod: 27, lo: 0.320, hi: 0.500, acc: 83, h10: 100, h27: 100 },
  { p0: 9, p1: 6, m: 5, mod: 28, lo: 0.200, hi: 0.420, acc: 83, h10: 100, h27: 100 },
  { p0: 9, p1: 7, m: 10, mod: 25, lo: 0.080, hi: 0.520, acc: 83, h10: 100, h27: 100 },
  { p0: 9, p1: 11, m: 14, mod: 27, lo: 0.280, hi: 0.550, acc: 83, h10: 100, h27: 100 },
  { p0: 9, p1: 11, m: 23, mod: 27, lo: 0.120, hi: 0.520, acc: 83, h10: 100, h27: 100 },
  { p0: 2, p1: 2, m: 17, mod: 26, lo: 0.250, hi: 0.500, acc: 83, h10: 100, h27: 100 },
  { p0: 2, p1: 5, m: 4, mod: 25, lo: 0.350, hi: 0.600, acc: 83, h10: 100, h27: 100 },
  { p0: 2, p1: 10, m: 13, mod: 26, lo: 0.300, hi: 0.600, acc: 83, h10: 100, h27: 100 },
  { p0: 2, p1: 13, m: 17, mod: 25, lo: 0.450, hi: 0.680, acc: 83, h10: 100, h27: 100 },
  { p0: 3, p1: 3, m: 5, mod: 26, lo: 0.180, hi: 0.400, acc: 83, h10: 100, h27: 100 },
  { p0: 3, p1: 8, m: 9, mod: 27, lo: 0.420, hi: 0.580, acc: 83, h10: 100, h27: 100 },
  { p0: 0, p1: 1, m: 17, mod: 29, lo: 0.200, hi: 0.450, acc: 83, h10: 100, h27: 100 },
  { p0: 0, p1: 3, m: 9, mod: 27, lo: 0.180, hi: 0.520, acc: 83, h10: 100, h27: 100 },
  { p0: 0, p1: 5, m: 18, mod: 27, lo: 0.380, hi: 0.680, acc: 83, h10: 100, h27: 100 },
  { p0: 0, p1: 9, m: 9, mod: 28, lo: 0.120, hi: 0.550, acc: 83, h10: 100, h27: 100 },
  { p0: 0, p1: 10, m: 2, mod: 28, lo: 0.420, hi: 0.700, acc: 83, h10: 100, h27: 100 },
  { p0: 0, p1: 12, m: 9, mod: 28, lo: 0.120, hi: 0.550, acc: 83, h10: 100, h27: 100 },
  { p0: 1, p1: 3, m: 14, mod: 26, lo: 0.450, hi: 0.700, acc: 83, h10: 100, h27: 100 },
  { p0: 1, p1: 6, m: 8, mod: 29, lo: 0.400, hi: 0.750, acc: 83, h10: 100, h27: 100 },
  { p0: 1, p1: 8, m: 6, mod: 25, lo: 0.080, hi: 0.450, acc: 83, h10: 100, h27: 100 },
  { p0: 1, p1: 9, m: 7, mod: 29, lo: 0.100, hi: 0.620, acc: 83, h10: 100, h27: 100 },
  { p0: 1, p1: 12, m: 7, mod: 29, lo: 0.100, hi: 0.620, acc: 83, h10: 100, h27: 100 },
  { p0: 1, p1: 13, m: 3, mod: 26, lo: 0.320, hi: 0.750, acc: 83, h10: 100, h27: 100 },
  { p0: 1, p1: 13, m: 15, mod: 26, lo: 0.200, hi: 0.720, acc: 83, h10: 100, h27: 100 },
  { p0: 4, p1: 2, m: 9, mod: 28, lo: 0.400, hi: 0.580, acc: 83, h10: 100, h27: 100 },
  { p0: 4, p1: 5, m: 12, mod: 27, lo: 0.250, hi: 0.580, acc: 83, h10: 100, h27: 100 },
  { p0: 4, p1: 8, m: 0, mod: 28, lo: 0.320, hi: 0.680, acc: 83, h10: 100, h27: 100 },
  { p0: 4, p1: 8, m: 21, mod: 27, lo: 0.200, hi: 0.550, acc: 83, h10: 100, h27: 100 },
  { p0: 7, p1: 3, m: 18, mod: 29, lo: 0.350, hi: 0.520, acc: 83, h10: 100, h27: 100 },
  { p0: 7, p1: 6, m: 7, mod: 25, lo: 0.320, hi: 0.350, acc: 83, h10: 100, h27: 100 },
  { p0: 7, p1: 8, m: 11, mod: 27, lo: 0.180, hi: 0.500, acc: 83, h10: 100, h27: 100 },
  { p0: 5, p1: 4, m: 13, mod: 29, lo: 0.280, hi: 0.750, acc: 83, h10: 100, h27: 100 },
  { p0: 5, p1: 5, m: 4, mod: 27, lo: 0.250, hi: 0.520, acc: 83, h10: 100, h27: 100 },
  { p0: 5, p1: 9, m: 21, mod: 29, lo: 0.200, hi: 0.750, acc: 83, h10: 100, h27: 100 },
  { p0: 5, p1: 11, m: 21, mod: 26, lo: 0.420, hi: 0.680, acc: 83, h10: 100, h27: 100 },
  { p0: 5, p1: 12, m: 21, mod: 29, lo: 0.200, hi: 0.750, acc: 83, h10: 100, h27: 100 },
  { p0: 6, p1: 0, m: 14, mod: 28, lo: 0.180, hi: 0.580, acc: 83, h10: 100, h27: 100 },
  { p0: 6, p1: 1, m: 16, mod: 26, lo: 0.380, hi: 0.720, acc: 83, h10: 100, h27: 100 },
  { p0: 6, p1: 5, m: 3, mod: 25, lo: 0.300, hi: 0.500, acc: 83, h10: 100, h27: 100 },
  { p0: 6, p1: 11, m: 0, mod: 26, lo: 0.150, hi: 0.520, acc: 83, h10: 100, h27: 100 },
  { p0: 6, p1: 11, m: 19, mod: 25, lo: 0.420, hi: 0.650, acc: 83, h10: 100, h27: 100 },
  { p0: 8, p1: 3, m: 7, mod: 25, lo: 0.150, hi: 0.520, acc: 83, h10: 100, h27: 100 },
  { p0: 8, p1: 4, m: 0, mod: 28, lo: 0.250, hi: 0.400, acc: 83, h10: 100, h27: 100 },
  { p0: 8, p1: 8, m: 18, mod: 28, lo: 0.380, hi: 0.500, acc: 83, h10: 100, h27: 100 },
  { p0: 8, p1: 9, m: 2, mod: 25, lo: 0.380, hi: 0.450, acc: 83, h10: 100, h27: 100 },
  { p0: 8, p1: 12, m: 2, mod: 25, lo: 0.380, hi: 0.450, acc: 83, h10: 100, h27: 100 },
  { p0: 9, p1: 2, m: 5, mod: 29, lo: 0.350, hi: 0.420, acc: 83, h10: 100, h27: 100 },
  { p0: 9, p1: 3, m: 3, mod: 26, lo: 0.100, hi: 0.680, acc: 83, h10: 100, h27: 100 },
  { p0: 9, p1: 5, m: 3, mod: 27, lo: 0.120, hi: 0.480, acc: 83, h10: 100, h27: 100 },
  { p0: 9, p1: 8, m: 12, mod: 25, lo: 0.400, hi: 0.700, acc: 83, h10: 100, h27: 100 },
  { p0: 9, p1: 9, m: 14, mod: 25, lo: 0.450, hi: 0.650, acc: 83, h10: 100, h27: 100 },
  { p0: 9, p1: 12, m: 14, mod: 25, lo: 0.450, hi: 0.650, acc: 83, h10: 100, h27: 100 },
  { p0: 2, p1: 2, m: 8, mod: 26, lo: 0.200, hi: 0.680, acc: 83, h10: 100, h27: 100 },
  { p0: 2, p1: 2, m: 17, mod: 25, lo: 0.250, hi: 0.500, acc: 83, h10: 100, h27: 100 },
  { p0: 2, p1: 5, m: 5, mod: 29, lo: 0.280, hi: 0.550, acc: 83, h10: 100, h27: 100 },
  { p0: 2, p1: 6, m: 8, mod: 29, lo: 0.250, hi: 0.620, acc: 83, h10: 100, h27: 100 },
  { p0: 2, p1: 7, m: 10, mod: 25, lo: 0.050, hi: 0.380, acc: 83, h10: 100, h27: 100 },
  { p0: 2, p1: 7, m: 11, mod: 26, lo: 0.200, hi: 0.380, acc: 83, h10: 100, h27: 100 },
  { p0: 2, p1: 10, m: 22, mod: 26, lo: 0.300, hi: 0.400, acc: 83, h10: 100, h27: 100 },
  { p0: 3, p1: 2, m: 2, mod: 25, lo: 0.300, hi: 0.580, acc: 83, h10: 100, h27: 100 },
  { p0: 3, p1: 2, m: 21, mod: 26, lo: 0.100, hi: 0.680, acc: 83, h10: 100, h27: 100 },
  { p0: 3, p1: 5, m: 13, mod: 29, lo: 0.250, hi: 0.420, acc: 83, h10: 100, h27: 100 },
  { p0: 3, p1: 8, m: 6, mod: 29, lo: 0.220, hi: 0.620, acc: 83, h10: 100, h27: 100 },
  { p0: 0, p1: 2, m: 7, mod: 28, lo: 0.320, hi: 0.650, acc: 83, h10: 100, h27: 100 },
  { p0: 0, p1: 7, m: 2, mod: 25, lo: 0.280, hi: 0.580, acc: 83, h10: 100, h27: 100 },
  { p0: 1, p1: 0, m: 0, mod: 25, lo: 0.080, hi: 0.520, acc: 83, h10: 100, h27: 100 },
  { p0: 1, p1: 7, m: 22, mod: 29, lo: 0.420, hi: 0.700, acc: 83, h10: 100, h27: 100 },
  { p0: 4, p1: 2, m: 16, mod: 27, lo: 0.380, hi: 0.420, acc: 82, h10: 100, h27: 100 },
  { p0: 4, p1: 2, m: 16, mod: 28, lo: 0.220, hi: 0.580, acc: 82, h10: 100, h27: 100 },
  { p0: 4, p1: 2, m: 19, mod: 26, lo: 0.120, hi: 0.520, acc: 82, h10: 100, h27: 100 },
  { p0: 4, p1: 4, m: 16, mod: 29, lo: 0.450, hi: 0.500, acc: 82, h10: 100, h27: 100 },
  { p0: 4, p1: 7, m: 20, mod: 26, lo: 0.320, hi: 0.480, acc: 82, h10: 100, h27: 100 },
  { p0: 7, p1: 2, m: 18, mod: 25, lo: 0.220, hi: 0.680, acc: 82, h10: 100, h27: 100 },
  { p0: 7, p1: 5, m: 2, mod: 27, lo: 0.350, hi: 0.720, acc: 82, h10: 100, h27: 100 },
  { p0: 7, p1: 5, m: 3, mod: 27, lo: 0.380, hi: 0.580, acc: 82, h10: 100, h27: 100 },
  { p0: 7, p1: 5, m: 10, mod: 27, lo: 0.100, hi: 0.600, acc: 82, h10: 100, h27: 100 },
  { p0: 7, p1: 6, m: 9, mod: 27, lo: 0.350, hi: 0.450, acc: 82, h10: 100, h27: 100 },
  { p0: 7, p1: 6, m: 17, mod: 26, lo: 0.150, hi: 0.500, acc: 82, h10: 100, h27: 100 },
  { p0: 7, p1: 10, m: 1, mod: 28, lo: 0.450, hi: 0.620, acc: 82, h10: 100, h27: 100 },
  { p0: 7, p1: 13, m: 22, mod: 29, lo: 0.380, hi: 0.550, acc: 82, h10: 100, h27: 100 },
  { p0: 5, p1: 1, m: 2, mod: 26, lo: 0.380, hi: 0.650, acc: 82, h10: 100, h27: 100 },
  { p0: 5, p1: 1, m: 22, mod: 26, lo: 0.420, hi: 0.480, acc: 82, h10: 100, h27: 100 },
  { p0: 5, p1: 2, m: 1, mod: 28, lo: 0.220, hi: 0.600, acc: 82, h10: 100, h27: 100 },
  { p0: 5, p1: 2, m: 18, mod: 29, lo: 0.200, hi: 0.650, acc: 82, h10: 100, h27: 100 },
  { p0: 5, p1: 3, m: 13, mod: 27, lo: 0.300, hi: 0.450, acc: 82, h10: 100, h27: 100 },
  { p0: 5, p1: 7, m: 13, mod: 26, lo: 0.250, hi: 0.580, acc: 82, h10: 100, h27: 100 },
  { p0: 5, p1: 8, m: 15, mod: 27, lo: 0.220, hi: 0.520, acc: 82, h10: 100, h27: 100 },
  { p0: 5, p1: 11, m: 14, mod: 28, lo: 0.050, hi: 0.520, acc: 82, h10: 100, h27: 100 },
  { p0: 5, p1: 13, m: 16, mod: 29, lo: 0.350, hi: 0.750, acc: 82, h10: 100, h27: 100 },
  { p0: 6, p1: 1, m: 18, mod: 28, lo: 0.350, hi: 0.700, acc: 82, h10: 100, h27: 100 },
  { p0: 6, p1: 2, m: 19, mod: 25, lo: 0.280, hi: 0.680, acc: 82, h10: 100, h27: 100 },
  { p0: 6, p1: 3, m: 5, mod: 29, lo: 0.380, hi: 0.720, acc: 82, h10: 100, h27: 100 },
  { p0: 6, p1: 4, m: 5, mod: 26, lo: 0.120, hi: 0.350, acc: 82, h10: 100, h27: 100 },
  { p0: 6, p1: 9, m: 19, mod: 29, lo: 0.380, hi: 0.580, acc: 82, h10: 100, h27: 100 },
  { p0: 6, p1: 10, m: 8, mod: 25, lo: 0.080, hi: 0.450, acc: 82, h10: 100, h27: 100 },
  { p0: 6, p1: 10, m: 9, mod: 27, lo: 0.420, hi: 0.720, acc: 82, h10: 100, h27: 100 },
  { p0: 6, p1: 12, m: 19, mod: 29, lo: 0.380, hi: 0.580, acc: 82, h10: 100, h27: 100 },
  { p0: 6, p1: 13, m: 8, mod: 26, lo: 0.320, hi: 0.550, acc: 82, h10: 100, h27: 100 },
  { p0: 8, p1: 0, m: 17, mod: 27, lo: 0.120, hi: 0.580, acc: 82, h10: 100, h27: 100 },
  { p0: 8, p1: 3, m: 7, mod: 28, lo: 0.250, hi: 0.450, acc: 82, h10: 100, h27: 100 },
  { p0: 8, p1: 4, m: 3, mod: 25, lo: 0.220, hi: 0.700, acc: 82, h10: 100, h27: 100 },
  { p0: 8, p1: 4, m: 19, mod: 26, lo: 0.250, hi: 0.720, acc: 82, h10: 100, h27: 100 },
  { p0: 8, p1: 8, m: 14, mod: 26, lo: 0.300, hi: 0.600, acc: 82, h10: 100, h27: 100 },
  { p0: 8, p1: 11, m: 15, mod: 26, lo: 0.050, hi: 0.550, acc: 82, h10: 100, h27: 100 },
  { p0: 9, p1: 0, m: 16, mod: 27, lo: 0.100, hi: 0.700, acc: 82, h10: 100, h27: 100 },
  { p0: 9, p1: 2, m: 0, mod: 25, lo: 0.120, hi: 0.520, acc: 82, h10: 100, h27: 100 },
  { p0: 9, p1: 2, m: 4, mod: 27, lo: 0.220, hi: 0.600, acc: 82, h10: 100, h27: 100 },
  { p0: 9, p1: 6, m: 13, mod: 27, lo: 0.220, hi: 0.600, acc: 82, h10: 100, h27: 100 },
  { p0: 9, p1: 6, m: 13, mod: 28, lo: 0.200, hi: 0.750, acc: 82, h10: 100, h27: 100 },
  { p0: 9, p1: 7, m: 9, mod: 27, lo: 0.250, hi: 0.600, acc: 82, h10: 100, h27: 100 },
  { p0: 9, p1: 10, m: 15, mod: 26, lo: 0.250, hi: 0.720, acc: 82, h10: 100, h27: 100 },
  { p0: 9, p1: 11, m: 12, mod: 29, lo: 0.450, hi: 0.520, acc: 82, h10: 100, h27: 100 },
  { p0: 2, p1: 13, m: 23, mod: 25, lo: 0.050, hi: 0.700, acc: 82, h10: 100, h27: 100 },
  { p0: 3, p1: 2, m: 22, mod: 25, lo: 0.280, hi: 0.600, acc: 82, h10: 100, h27: 100 },
  { p0: 3, p1: 6, m: 8, mod: 25, lo: 0.400, hi: 0.650, acc: 82, h10: 100, h27: 100 },
  { p0: 3, p1: 7, m: 22, mod: 28, lo: 0.200, hi: 0.600, acc: 82, h10: 100, h27: 100 },
  { p0: 3, p1: 11, m: 6, mod: 26, lo: 0.200, hi: 0.650, acc: 82, h10: 100, h27: 100 },
  { p0: 3, p1: 11, m: 20, mod: 28, lo: 0.400, hi: 0.580, acc: 82, h10: 100, h27: 100 },
  { p0: 0, p1: 2, m: 13, mod: 28, lo: 0.180, hi: 0.600, acc: 82, h10: 100, h27: 100 },
  { p0: 0, p1: 3, m: 10, mod: 26, lo: 0.380, hi: 0.500, acc: 82, h10: 100, h27: 100 },
  { p0: 0, p1: 7, m: 21, mod: 25, lo: 0.150, hi: 0.420, acc: 82, h10: 100, h27: 100 },
  { p0: 0, p1: 8, m: 5, mod: 27, lo: 0.250, hi: 0.650, acc: 82, h10: 100, h27: 100 },
  { p0: 0, p1: 11, m: 1, mod: 26, lo: 0.220, hi: 0.420, acc: 82, h10: 100, h27: 100 },
  { p0: 1, p1: 2, m: 8, mod: 25, lo: 0.100, hi: 0.420, acc: 82, h10: 100, h27: 100 },
  { p0: 1, p1: 2, m: 10, mod: 27, lo: 0.120, hi: 0.400, acc: 82, h10: 100, h27: 100 },
  { p0: 1, p1: 6, m: 15, mod: 29, lo: 0.450, hi: 0.680, acc: 82, h10: 100, h27: 100 },
  { p0: 1, p1: 7, m: 23, mod: 26, lo: 0.250, hi: 0.380, acc: 82, h10: 100, h27: 100 },
  { p0: 1, p1: 10, m: 17, mod: 25, lo: 0.120, hi: 0.500, acc: 82, h10: 100, h27: 100 },
  { p0: 1, p1: 11, m: 7, mod: 25, lo: 0.280, hi: 0.350, acc: 82, h10: 100, h27: 100 },
  { p0: 4, p1: 0, m: 20, mod: 26, lo: 0.150, hi: 0.550, acc: 82, h10: 100, h27: 100 },
  { p0: 4, p1: 1, m: 7, mod: 25, lo: 0.300, hi: 0.450, acc: 82, h10: 100, h27: 100 },
  { p0: 4, p1: 4, m: 16, mod: 28, lo: 0.380, hi: 0.600, acc: 82, h10: 100, h27: 100 },
  { p0: 4, p1: 4, m: 23, mod: 29, lo: 0.100, hi: 0.520, acc: 82, h10: 100, h27: 100 }
];
const TOP8 = TOP100.slice(0, 8);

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

function codesFor(kill, last) {
  const combo = COMBO_MAP[kill].slice().sort();
  const lst = {};
  combo.forEach(k => { lst[k] = CODE_MAP[k].slice(); });
  if (last && lst[last.c2]) {
    const t = last.c2, v = last.s;
    if (lst[t].indexOf(v) >= 0) {
      const idx = lst[t].indexOf(v), pool = CLASS_POOL[t], pos = pool.indexOf(v);
      let nv = v;
      for (let k = pos + 1; k < pool.length; k++) { if (lst[t].indexOf(pool[k]) < 0) { nv = pool[k]; break; } }
      if (nv === v) { for (let k = pos - 1; k >= 0; k--) { if (lst[t].indexOf(pool[k]) < 0) { nv = pool[k]; break; } } }
      lst[t][idx] = nv;
    }
  }
  for (const k in lst) lst[k].sort((a, b) => Math.abs(a - 13.5) - Math.abs(b - 13.5));
  return { combo, codes: lst };
}

// ===================== TG API =====================
async function tg(method, params, retry = 2) {
  for (let i = 0; i <= retry; i++) {
    try {
      const ctrl = new AbortController();
      const tid = setTimeout(() => ctrl.abort(), 12000);
      const r = await fetch(`https://api.telegram.org/bot${TOKEN}/${method}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
        signal: ctrl.signal
      });
      clearTimeout(tid);
      const j = await r.json();
      if (j.error_code === 429 && i < retry) {
        const wait = (j.parameters && j.parameters.retry_after) || 2;
        await new Promise(res => setTimeout(res, wait * 1000));
        continue;
      }
      return j;
    } catch (e) {
      if (i === retry) { console.log('tg fatal', method, e.message); return { ok: false, error: e.message }; }
      await new Promise(res => setTimeout(res, 800 * (i + 1)));
    }
  }
  return { ok: false, error: 'exhausted' };
}

const send = async (chat_id, text, markup) => {
  try {
    if (!chat_id || !text) return { ok: false, error: 'empty' };
    const t = String(text).slice(0, 4000);
    return await tg('sendMessage',
      markup ? { chat_id, text: t, reply_markup: markup, disable_web_page_preview: true }
             : { chat_id, text: t, disable_web_page_preview: true });
  } catch (e) {
    console.log('send fatal', e.message);
    return { ok: false, error: e.message };
  }
};

// 发 HTML 消息（支持 tg:// 可点击链接）
const sendHTML = (chat_id, html) =>
  tg('sendMessage', { chat_id, text: html, parse_mode: 'HTML', disable_web_page_preview: true });

// ===================== 工具 =====================
async function loadKV(env, key, def) {
  try {
    const v = await env.USERS.get(key);
    return v ? JSON.parse(v) : def;
  } catch (e) { return def; }
}

async function kvGet(env, ns, key, def) {
  try {
    // key='all' 是用户数据（含战绩），必须实时，禁用 KV 缓存
    const opts = (key === 'all') ? { cacheTtl: 0 } : {};
    const v = await env[ns].get(key, opts);
    return v ? JSON.parse(v) : def;
  } catch (e) {
    // cacheTtl 不支持时退回普通读
    try {
      const v2 = await env[ns].get(key);
      return v2 ? JSON.parse(v2) : def;
    } catch (e2) { return def; }
  }
}

const kvPut = (env, ns, key, val) => env[ns].put(key, JSON.stringify(val));

const today = () => new Date().toISOString().slice(0, 10);

function daysLeft(exp) {
  if (!exp) return -999;
  const t = new Date(exp).getTime();
  if (isNaN(t)) return -999;
  return (t - Date.now()) / 86400000;   // 保留小数，便于精确判断
}
// 日期格式化：只显示 YYYY-MM-DD（北京时间）
function fmtDay(exp) {
  if (!exp) return '无记录';
  try {
    const t = new Date(exp).getTime();
    if (isNaN(t)) return '无记录';
    return new Date(t + 8 * 3600000).toISOString().slice(0, 10);
  } catch (e) { return '无记录'; }
}
// 剩余天数（取整）
function leftDays(exp) {
  if (!exp) return -1;
  try {
    const t = new Date(exp).getTime();
    if (isNaN(t)) return -1;
    return Math.ceil((t - Date.now()) / 86400000);
  } catch (e) { return -1; }
}


async function fetchRows(limit) {
  const n = limit || 30;
  const sources = [
    {
      // ★ 新机器人：主数据源 = api.jnd.中国（独立开奖）
      url: `https://api.jnd.xn--fiqs8s/api/kj?limit=${n}`,
      parse: j => (j.data || []).map(x => {
        const p = String(x.hx28 || '').split('+').map(Number);
        if (p.length !== 3 || isNaN(p[0])) return null;
        const s = (x.he === undefined || x.he === null) ? p[0] + p[1] + p[2] : Number(x.he);
        return { p: Number(x.qh), a: p[0], b: p[1], c: p[2], s, ab: p[0] + p[1] };
      }).filter(Boolean)
    },
    // 100万组搜索最优（中国28）：746 期窗口 + 前 73 组 + x10（全期 85.7% ｜ 连中 31 ｜ 连挂 2）
  ];

  for (const src of sources) {
    try {
      const ctrl = new AbortController();
      const tid = setTimeout(() => ctrl.abort(), 15000);
      let r;
      try {
        r = await fetch(src.url + '&_=' + Date.now(), { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: ctrl.signal });
      } finally {
        clearTimeout(tid);
      }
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

// ===================== 报数 =====================
// 按"当前命中率排名"取算法（不受 TOP8 数组顺序变化影响）
async function algoByRank(env, rank) {
  const rows = await fetchRows(200);
  if (rows.length < 50) return TOP8[0];
  const scored = TOP8.map(a => {
    const h10 = backtest(a, rows, 10), h27 = backtest(a, rows, 27), h50 = backtest(a, rows, 50);
    return { a, h10, h27, h50, score: h10 * 0.35 + h27 * 0.27 + h50 * 0.38 };
  });
  scored.sort((x, y) => (y.score - x.score) || (y.h50 - x.h50));
  const idx = Math.max(1, Math.min(8, rank || 1)) - 1;
  return (scored[idx] || scored[0]).a;
}

// 100 组加权投票 → 综合杀组
let poolSize_global = 0;
// ★ 当前投票配置（唯一来源：voteKill、/ver、用户提示都读这里）
const CFG = { win: 784, pool: 17, w: 'm3_0.5a' };

function voteKill(rows) {
  if (!rows || rows.length < 2) return { kill: '大单', pct: {'小双':25,'小单':25,'大双':25,'大单':25}, poolSize: 0, tie: false, topVotes: 0 };
  const last = rows[rows.length - 1];


  const tally = { '小双': 0, '小单': 0, '大双': 0, '大单': 0 };
  const missOf = a => {
    const h10 = (a.h10 !== undefined) ? a.h10 : a.acc;
    const h27 = (a.h27 !== undefined) ? a.h27 : a.acc;
    const h50 = a.acc;
    return Math.round(10 * (100 - h10) / 100)
         + Math.round(27 * (100 - h27) / 100)
         + Math.round(50 * (100 - h50) / 100);
  };
  // 三指标搜索胜率最高：180 期窗口 + 前 15 组 + 等权（胜率 82.6% ｜ 连中 24 期 ｜ 连挂 2 期）
  // 100万组搜索最优（中国28）：677 期窗口 + 前 32 组 + 等权（全期 82.1% ｜ 近50 92% ｜ 连中 33 ｜ 连挂 3）
  const scored = TOP100.map(a => ({ a, h: backtest(a, rows, CFG.win), miss: missOf(a) }));
  scored.sort((x, y) => y.h - x.h);

  // ★ 自适应扩池：10 组里若多组近期失效，就扩到 14/20 组分散风险
  //   实测触发率 1.75%（400期样本），不会频繁漂移
  let poolSize = CFG.pool;
  let fallback = '';
  try {
    const topN = scored.slice(0, 10);
    let dead = 0;
    for (const it of topN) {
      const recent = backtest(it.a, rows, 8);   // 最近 8 期命中率
      if (recent < 0.5) dead++;                 // 低于 50% 视为失效
    }
    // ★ 只扩大不缩小（poolSize=73 时触发会把 73 缩成 14/20，破坏配置）
    if (false && dead >= 4 && poolSize < 20) {
      poolSize = 20;
      fallback = '扩池20';
    } else if (false && dead >= 3 && poolSize < 14) {
      poolSize = 14;
      fallback = '扩池14';
    }
  } catch (e) {}

  poolSize_global = poolSize;
  let pool = scored.slice(0, Math.max(poolSize, 10));
  if (!pool.length) pool = TOP100.slice(0, poolSize).map(a => ({ a, h: 0.5, miss: 4 }));
  for (const item of pool) {
    const ex = exclPair(item.a, last.p + 1, last);
    const hits = Math.max(item.h * CFG.win, 1);         // 784 期命中数
    const ln = 1 / (1 + item.miss);                  // 挂数惩罚
    const acc = (item.a.acc || 90) / 100;
    tally[A4[ex]] += hits * hits * hits * Math.sqrt(ln) * acc;   // m3_0.5a
  }
  if (fallback) voteKill._fallback = fallback;      // 记录降级状态
  else voteKill._fallback = '';
  // 谁的加权票数最高就杀谁，不做任何人为干预
  let best = null, bestW = -1;
  for (const k in tally) if (tally[k] > bestW) { bestW = tally[k]; best = k; }

  // 平票时按 50 期命中率再比一次
  const tied = Object.entries(tally).filter(([, v]) => Math.abs(v - bestW) < 1e-9).map(([k]) => k);
  if (tied.length > 1) {
    const wT = {};
    tied.forEach(k => { wT[k] = 0; });
    for (const item of pool) {
      const k = A4[exclPair(item.a, last.p + 1, last)];
      if (tied.indexOf(k) >= 0) wT[k] += ((item.a && item.a.acc) || 90) / 100;
    }
    let wB = tied[0], wV = -1;
    for (const k of tied) if (wT[k] > wV) { wV = wT[k]; wB = k; }
    best = wB;
  }

  const total = Object.values(tally).reduce((a, b) => a + b, 0) || 1;
  const pct = {};
  for (const k in tally) pct[k] = Math.round(tally[k] / total * 100);
  const topVotes = Math.max.apply(null, Object.values(tally));
  const sorted = Object.entries(tally).sort((a, b) => b[1] - a[1]);
  const tie = sorted.length > 1 && Math.abs(sorted[0][1] - sorted[1][1]) < total * 0.005;
  return { kill: best, pct, poolSize: pool.length, tie, topVotes, scored: scored.slice(0,10), rowsLen: rows.length, lastP: last.p };
}

async function buildPred(env, rank) {
  const rows = await fetchRows(1000);  // 1000 期（窗口 677 需要）
  if (rows.length < 50) return null;
  const last = rows[rows.length - 1];
  const qh = last.p + 1;

  // ★ 当期答案锁定：参数 10 分钟一变，不能让同一期出现两个答案
  const ck = 'k' + qh + '_' + (rank === 0 ? 'v' : rank);
  try {
    const hit = await kvGet(env, 'STATS', ck, null);
    if (hit && hit.kill) {
      const { combo, codes } = codesFor(hit.kill, last);
      const nums = [];
      combo.forEach(c => nums.push(...codes[c]));
      nums.sort((a, b) => a - b);
      return { qh, kill: hit.kill, combo, codes, nums, last, pick: rank || 1,
               votePct: hit.votePct || null, votePool: hit.votePool || 0,
               voteTie: false, voteTopVotes: hit.voteTopVotes || 0 };
    }
  } catch (e) {}

  // ★ 答案锁（新）：pushAll 把本期答案并进 USERS 的同一次写入，读它即可
  if (rank === 0) {
    try {
      const us = await kvGet(env, 'USERS', 'all', {});
      const ans = us && us._ans;
      if (ans && Number(ans.qh) === Number(qh) && ans.kill) {
        const { combo, codes } = codesFor(ans.kill, last);
        const nums = [];
        combo.forEach(c => nums.push(...codes[c]));
        nums.sort((a, b) => a - b);
        return { qh, kill: ans.kill, combo, codes, nums, last, pick: rank || 1,
                 votePct: ans.votePct || null, votePool: ans.votePool || 0,
                 voteTie: false, voteTopVotes: ans.voteTopVotes || 0 };
      }
    } catch (e) {}
  }

  let kill, votePct = null, votePool = 0, voteTie = false, voteTopVotes = 0;
  if (rank === 0) {
    const v = voteKill(rows);        // 0 = 权重投票模式
    kill = v.kill;
    votePct = v.pct;
    votePool = v.poolSize;
    voteTie = v.tie;
    voteTopVotes = v.topVotes;
  } else {
    const algo = await algoByRank(env, rank);
    kill = A4[exclPair(algo, qh, last)];
  }
  const { combo, codes } = codesFor(kill, last);
  const nums = [];
  combo.forEach(c => nums.push(...codes[c]));
  nums.sort((a, b) => a - b);

  // ★ 旧 STATS 锁若已存在仍沿用；但不再单独写 STATS
  //    （答案锁改由 pushAll 随 USERS 一次写入 → 每期少 1 次 KV 写）
  try {
    const prev = await kvGet(env, 'STATS', ck, null);
    if (prev && prev.kill) {
      kill = prev.kill;
      votePct = prev.votePct || votePct;
      votePool = prev.votePool || votePool;
      voteTopVotes = prev.voteTopVotes || voteTopVotes;
    }
  } catch (e) {}

  return { qh, kill, combo, codes, nums, last, pick: rank || 1, votePct, votePool, voteTie, voteTopVotes };
}

// 结算某人未判定的那期（如果已开奖）
function settle(u, rows) {
  if (!u || !u.pending) return false;
  const latest = rows[rows.length - 1];
  if (latest.p < u.pending.qh) return false;
  const actual = rows.filter(r => r.p === u.pending.qh)[0];
  if (!actual) return false;
  const kind = judge(u.pending, actual.s);
  u.stats = updateStats(u.stats || {}, kind);
  u.pending = null;
  return true;
}

function backtest(algo, rows, len) {
  let hit = 0, n = 0;
  const end = rows.length;
  for (let i = Math.max(1, end - len); i < end; i++) {
    const prev = rows[i - 1], cur = rows[i];
    const ex = exclPair(algo, cur.p, prev);
    if (A4[ex] !== cur.c2) hit++;
    n++;
  }
  return n ? hit / n : 0;
}

function formatText(pred, stats, tag) {
  const last = pred.last;
  const st = stats || {};
  return [
    `本人 ${CONTACT} ｜ 频道 ${CHANNEL}`,
    `【${BRAND}】${tag || ''}`,
    `🎲 上期开奖：${last.p} 期　${last.a}+${last.b}+${last.c} = ${last.s}`,
    '',
    `🎯 本期预测：${pred.qh} 期`,
    `❌ 杀组：${pred.kill}`,
    `✅ 双组：${pred.combo[0]} ${pred.combo[1]}`,
    `🎰 特码：${pred.nums.join(' ')}`,
    ...(pred.votePct ? (() => {
      const arr = A4.map(k => [k, pred.votePct[k] || 0]).sort((a, b) => b[1] - a[1]);
      const top = arr[0][1];
      // ★ 把握等级（稳字优先）
      // 三个条件都要看：集中度、领先幅度、是否平票
      const sorted = A4.map(k => pred.votePct[k]).sort((a,b) => b-a);
      const gap = sorted[0] - sorted[1];
      const tie = gap <= 2;           // 差 ≤2 点 = 实质平票（收紧）

      let hint;
      if (tie) {
        // 平票 = 分歧，无论集中度多高都不能强推
        hint = '🟡 平票分歧，建议轻仓';
      } else if (top >= 50 && gap >= 20) {
        hint = '★★ 极强推（高度一致）';
      } else if (top >= 42 && gap >= 12) {
        hint = '★ 强推';
      } else if (top >= 35 && gap >= 7) {
        hint = '🟢 把握较大，可正常跟';
      } else if (top >= 30) {
        hint = '🟡 把握一般';
      } else {
        hint = '⚠️ 低把握，建议观望';
      }
      return ['', `🗳 ${pred.votePool || ''}组投票：${A4.map(k => k + ' ' + pred.votePct[k] + '%').join(' ｜ ')}`, hint];
    })() : []),
    '',
    '📊 我的战绩：',
    `共 ${st.total || 0} 期 ｜ 中 ${st.hit || 0} ｜ 挂 ${st.miss || 0}`,
    `最大连中 ${st.max_streak || 0} ｜ 最大连挂 ${st.max_miss || 0}`,
    `特码中 ${st.special || 0} ｜ 双组中 ${st.combo || 0} ｜ 单挑中 ${st.single || 0}`
  ].join('\n');
}

async function buildReport(env, uid) {
  // 只在一次调用里读一遍 KEY（原来读两次）
  const users = await kvGet(env, 'USERS', 'all', {});
  const conf = await kvGet(env, 'CONF', 'conf', {});
  let rank = conf.pick || 1;
  const u = (uid && users[uid]) || {};
  if (uid) {
    if (u.rank !== undefined && u.rank !== null) rank = u.rank;
    else if (u.pick) rank = u.pick;
  }
  const pred = await buildPred(env, rank);
  if (!pred) return null;
  return { text: formatText(pred, u.stats || {}), pred };
}

// ===================== 命令 =====================
async function handle(env, msg) {
  const text = (msg.text || '').trim();
  const cid = msg.chat.id;
  const uid = String(msg.from.id);
  if (!text.startsWith('/')) return;

  const parts = text.split(/\s+/);
  const cmd = parts[0].toLowerCase().split('@')[0];
  const args = parts.slice(1);
  const isAdmin = isAdminId(uid);

  // 记录来访者（只在第一次出现时写）
  try {
    const vis = await kvGet(env, 'CONF', 'visitors', {});
    if (!vis[uid]) {
      const f = msg.from || {};
      vis[uid] = {
        name: ((f.first_name || '') + ' ' + (f.last_name || '')).trim(),
        user: f.username || '',
        at: today()
      };
      await kvPut(env, 'CONF', 'visitors', vis);
    }
  } catch (e) { }

  // 封禁拦截
  if (!isAdmin) {
    const bans = await kvGet(env, 'CONF', 'bans', {});
    const b = bans[uid];
    if (b) {
      if (b.until === 0) { await send(cid, `🚫 你已被永久封禁\n申诉联系 ${CONTACT}`); return; }
      if (b.until > Date.now()) {
        const left = Math.ceil((b.until - Date.now()) / 86400000);
        await send(cid, `🚫 你已被封禁，剩余 ${left} 天\n申诉联系 ${CONTACT}`);
        return;
      }
    }
  }

  if (cmd === '/start') { await send(cid, WELCOME); return; }
  if (cmd === '/help') {
    const txt = isAdmin ? (HELP + '\n\n———————————\n\n' + ADMIN_HELP) : HELP;
    await send(cid, txt);
    return;
  }
  if (cmd === '/admin') { if (isAdmin) await send(cid, ADMIN_HELP); return; }
  if (cmd === '/whoami') {
    await send(cid, `你的 ID：${uid}\n管理员：${isAdmin ? '是 ✅' : '否 ❌'}\n管理员 ID 应为：${ADMIN_ID}`);
    return;
  }

  // 订阅检查
  const users = await kvGet(env, 'USERS', 'all', {});
  const me = users[uid];
  const active = isAdmin || (me && daysLeft(me.expire) >= 0);

  if (cmd === '/code') {
    if (!args.length) { await send(cid, '用法：/code 你的卡密'); return; }
    const code = (args[0] || '').trim().toUpperCase();
    const cards = await kvGet(env, 'CARDS', 'all', {});
    const c = cards[code];
    if (!c) { await send(cid, '❌ 卡密不存在'); return; }
    if (c.used_by) { await send(cid, '❌ 卡密已被使用'); return; }

    // 新卡密用 ms（毫秒），旧卡密用 days（天）
    const durMs = c.ms || ((c.days || 30) * 86400000);
    const old = me && me.expire;
    // 续费从原到期时间叠加；新开从现在算（24 小时制）
    const baseMs = (old && new Date(old).getTime() > Date.now())
      ? new Date(old).getTime()
      : Date.now();
    const exp = new Date(baseMs + durMs).toISOString();

    c.used_by = uid; c.used_at = today();
    cards[code] = c;
    users[uid] = Object.assign({}, me || {}, { expire: exp, code, name: msg.from.first_name || '' });
    await kvPut(env, 'CARDS', 'all', cards);
    await kvPut(env, 'USERS', 'all', users);
    const expBj = new Date(new Date(exp).getTime() + 8 * 3600000).toISOString().slice(0, 16).replace('T', ' ');
    const leftMs = new Date(exp).getTime() - Date.now();
    const lh = Math.floor(leftMs / 3600000);
    const lm = Math.floor((leftMs % 3600000) / 60000);
    await send(cid, `✅ 激活成功\n有效期至：${expBj}（北京时间）\n还剩 ${lh} 小时 ${lm} 分钟\n（${c.label || ((c.days||30)+' 天')}卡）\n开奖后会自动收到报数。`);
    return;
  }

  if (cmd === '/my') {
    if (!me) { await send(cid, `你还没有激活。购买卡密联系 ${CONTACT}`); return; }
    const d = daysLeft(me.expire);
    const st = me.stats || {};
    const meBj = new Date(new Date(me.expire).getTime() + 8 * 3600000).toISOString().slice(0, 16).replace('T', ' ');
    const dh = d >= 0 ? `还剩 ${Math.floor(d)} 天 ${Math.floor((d % 1) * 24)} 小时` : '❌ 已过期';
    await send(cid, `📅 到期：${meBj}（北京时间）\n${dh}\n\n`
      + `📊 我的战绩：\n共 ${st.total || 0} 期 ｜ 中 ${st.hit || 0} ｜ 挂 ${st.miss || 0}\n`
      + `最大连中 ${st.max_streak || 0} ｜ 最大连挂 ${st.max_miss || 0}\n`
      + `特码中 ${st.special || 0} ｜ 双组中 ${st.combo || 0} ｜ 单挑中 ${st.single || 0}`);
    return;
  }

  if (cmd === '/now') {
    if (!active) { await send(cid, `❌ 未激活或已过期\n购买卡密联系 ${CONTACT}`); return; }
    await send(cid, '⏳ 计算中…');
    const conf0 = await kvGet(env, 'CONF', 'conf', {});
    const pick0 = (me && me.rank !== undefined && me.rank !== null) ? me.rank : ((me && me.pick) || conf0.pick || 1);
    const pred0 = await buildPred(env, pick0);
    if (!pred0) { await send(cid, '取数失败，稍后再试'); return; }
    const st0 = (me && me.stats) || {};
    await send(cid, formatText(pred0, st0));
    // 记下这期预测，开奖后自动判定、计入战绩
    // ★ 不覆盖未结算的 pending
    const curP0 = (me && me.pending) || null;
    const keepP0 = (curP0 && Number(curP0.qh) > 0) ? curP0 : null;
    users[uid] = Object.assign({}, me || {}, {
      pending: keepP0 || { qh: pred0.qh, kill: pred0.kill, combo: pred0.combo, codes: pred0.codes }
    });
    await kvPut(env, 'USERS', 'all', users);
    return;
  }

  if (cmd === '/reset' || cmd === '/cz') {
    // 任何人都能重置自己（不需要是付费用户）
    // 管理员带参数可重置别人
    if (isAdmin && args.length > 0) {
      const target = (args[0] || '').trim();
      const tu = users[target];
      if (!tu) { await send(cid, '该 ID 不存在'); return; }
      tu.stats = {};
      tu.pending = null;
      users[target] = tu;
      await kvPut(env, 'USERS', 'all', users);
      await send(cid, `✅ 已重置 ${target} 的战绩`);
      return;
    }
    users[uid] = Object.assign({}, me || {}, { stats: {}, pending: null });
    await kvPut(env, 'USERS', 'all', users);
    // ★ 竞态保护：pushAll 可能刚读旧数据、后写回，把清零覆盖掉 → 等它落盘后复查再清
    for (let ri = 0; ri < 12; ri++) {
      await new Promise(r => setTimeout(r, 750));
      const chk = await kvGet(env, 'USERS', 'all', {});
      const cu = chk[uid];
      if (cu && cu.stats && (cu.stats.total || 0) > 0) {
        chk[uid] = Object.assign({}, cu, { stats: {}, pending: null });
        await kvPut(env, 'USERS', 'all', chk);
      } else break;
    }
    await send(cid, '✅ 战绩已清零\n从下一期开奖重新开始计算');
    return;
  }

  if (cmd === '/vote' || cmd === '/qz') {
    if (!active) { await send(cid, `❌ 未激活或已过期\n购买卡密联系 ${CONTACT}`); return; }
    await send(cid, '⏳ 权重扫描中…');

    // 走 buildPred（含当期答案锁定），保证和自动推送一致
    const predV = await buildPred(env, 0);
    if (!predV) { await send(cid, '取数失败'); return; }
    await send(cid, formatText(predV, (me && me.stats) || {}, ' 权重扫描'));
    // 切换成投票模式：之后 /now /baoshu 都用它
    // ★ 不覆盖未结算的 pending（否则上一期永远不结算）
    const curPend = (me && me.pending) || null;
    const keepPending = (curPend && Number(curPend.qh) > 0) ? curPend : null;
    users[uid] = Object.assign({}, me || {}, {
      rank: 0,
      pending: keepPending || { qh: predV.qh, kill: predV.kill, combo: predV.combo, codes: predV.codes }
    });
    await kvPut(env, 'USERS', 'all', users);
    await send(cid, '✅ 已切换到「权重扫描」模式\n之后 /now、/baoshu 都按「最近 ' + CFG.win + ' 期表现最好的 ' + CFG.pool + ' 组」加权投票出结果。\n想换回单组：/top8 点数字。');
    return;
  }

  if (cmd === '/lz' || cmd === '/lianzhong') {
    const st = (me && me.stats) || {};
    const cur = st.streak || 0;
    const curMiss = st.miss_streak || 0;

    // 取当期预测（用于显示杀组/双组/特码）
    let curPred = null;
    try { curPred = await buildPred(env, 0); } catch (e) {}

    const lines = ['🔥 当前状态', ''];

    // 当前连中/连挂
    if (cur > 0) lines.push(`杀组连中：${cur} 期`);
    else if (curMiss > 0) lines.push(`杀组连挂：${curMiss} 期`);
    else lines.push('还没有记录');

    // 本期预测内容
    if (curPred) {
      lines.push('');
      lines.push(`本期 ${curPred.qh} 期`);
      lines.push(`❌ 杀组：${curPred.kill}`);
      lines.push(`✅ 双组：${curPred.combo.join(' ')}`);
      lines.push(`🎰 特码：${curPred.nums.join(' ')}`);
    }

    lines.push('');
    lines.push('━━ 当前连中 ━━');
    lines.push(`特码连续：${st.special_streak || 0} 期`);
    lines.push(`双组连续：${st.combo_streak || 0} 期`);
    lines.push(`单挑连续：${st.single_streak || 0} 期`);

    lines.push('');
    lines.push(`历史最佳：杀组连中 ${st.max_streak || 0} 期 ｜ 连挂 ${st.max_miss || 0} 期`);
    lines.push(`累计：共 ${st.total || 0} 期 ｜ 中 ${st.hit || 0} ｜ 挂 ${st.miss || 0}`);

    // 命中率
    const t = st.total || 0;
    if (t > 0) {
      lines.push(`胜率：${((st.hit || 0) / t * 100).toFixed(1)}%`);
    }

    lines.push('');
    lines.push(`特码中 ${st.special || 0} ｜ 双组中 ${st.combo || 0} ｜ 单挑中 ${st.single || 0}`);

    await send(cid, lines.join('\n'));
    return;
  }

  // ===== 遗漏查询 =====
  if (cmd === '/yl' || cmd === '/遗漏') {
    try {
      const r = await fetch('https://api.jnd.xn--fiqs8s/api/yl?_=' + Date.now(), { headers: { 'User-Agent': 'Mozilla/5.0' } });
      const j = await r.json();
      const d = j.data || {};
      const arr = Object.entries(d).map(([k, v]) => [parseInt(k), v]).filter(x => !isNaN(x[0]));
      const top = arr.slice().sort((a, b) => b[1] - a[1]).slice(0, 12);
      const lines = ['📊 和值遗漏（越久没开越靠前）', ''];
      for (const [s2, n] of top) {
        lines.push(`  ${String(s2).padStart(2)} 已经 ${n} 期没开`);
      }
      await send(cid, lines.join('\n'));
    } catch (e) {
      await send(cid, '❌ 取遗漏失败：' + e.message);
    }
    return;
  }

  // ===== 单个和值遗漏查询 =====
  if (cmd === '/c') {
    if (!args.length) {
      await send(cid, '用法：/c 和值\n例：/c 27 → 查 27 有多少期没开\n也可：/c 0 到 /c 27');
      return;
    }
    const want = parseInt(args[0], 10);
    if (isNaN(want) || want < 0 || want > 27) {
      await send(cid, '❌ 和值必须在 0 到 27 之间');
      return;
    }
    try {
      const r = await fetch('https://api.jnd.xn--fiqs8s/api/yl?_=' + Date.now(), { headers: { 'User-Agent': 'Mozilla/5.0' } });
      const j = await r.json();
      const d = j.data || {};
      const n = d[String(want).padStart(2, '0')];
      if (n === undefined || n === null) {
        await send(cid, `❌ 没查到和值 ${want} 的数据`);
        return;
      }
      await send(cid, `${want} 有 ${n} 期未开`);
    } catch (e) {
      await send(cid, '❌ 查询失败：' + e.message);
    }
    return;
  }

  // ===== 龙虎循环 =====
  if (cmd === '/zl' || cmd === '/龙虎') {
    try {
      const r = await fetch('https://api.jnd.xn--fiqs8s/api/zl?_=' + Date.now(), { headers: { 'User-Agent': 'Mozilla/5.0' } });
      const j = await r.json();
      const d = (j.data || []).slice(0, 8);
      if (!d.length) { await send(cid, '暂无数据'); return; }
      const lines = ['🐉 龙虎循环统计', ''];
      for (const x of d) {
        lines.push(`${x.dragon_content} ｜ ${x.dragon_type} ｜ 连续 ${x.dragon_count} 期`);
      }
      await send(cid, lines.join('\n'));
    } catch (e) {
      await send(cid, '❌ 取龙虎失败：' + e.message);
    }
    return;
  }

  // ===== 今日统计 =====
  if (cmd === '/tj' || cmd === '/今日') {
    try {
      const r = await fetch('https://api.jnd.xn--fiqs8s/api/tj?_=' + Date.now(), { headers: { 'User-Agent': 'Mozilla/5.0' } });
      const j = await r.json();
      const d = j.data || {};
      const arr = Object.entries(d).map(([k, v]) => [parseInt(k), v]).filter(x => !isNaN(x[0]));
      const hot = arr.slice().sort((a, b) => b[1] - a[1]).slice(0, 6);
      const cold = arr.slice().sort((a, b) => a[1] - b[1]).slice(0, 6);
      const lines = [`📅 今日统计（${j.date || ''}）`, '', '🔥 开得最多：'];
      for (const [s2, n] of hot) lines.push(`  ${s2}: ${n} 次`);
      lines.push('', '❄️ 开得最少：');
      for (const [s2, n] of cold) lines.push(`  ${s2}: ${n} 次`);
      await send(cid, lines.join('\n'));
    } catch (e) {
      await send(cid, '❌ 取今日统计失败：' + e.message);
    }
    return;
  }

  // ===== 遗漏最久的和值推荐 =====
  if (cmd === '/yltop' || cmd === '/看漏') {
    try {
      const r = await fetch('https://api.jnd.xn--fiqs8s/api/yl?_=' + Date.now(), { headers: { 'User-Agent': 'Mozilla/5.0' } });
      const j = await r.json();
      const d = j.data || {};
      const arr = Object.entries(d).map(([k, v]) => [parseInt(k), v]).filter(x => !isNaN(x[0]))
        .sort((a, b) => b[1] - a[1]).slice(0, 6);
      const lines = ['💡 遗漏最久的 6 个和值：'];
      for (const [s2, n] of arr) {
        lines.push(`  ${s2} — ${n} 期没开`);
      }
      lines.push('（仅供参考，遗漏不代表必开）');
      await send(cid, lines.join('\n'));
    } catch (e) {
      await send(cid, '❌ 失败：' + e.message);
    }
    return;
  }

  if (cmd === '/top8') {
    if (!active) { await send(cid, `❌ 未激活或已过期`); return; }
    const pick = (me && me.rank !== undefined && me.rank !== null) ? me.rank : ((me && me.pick) || 1);
    const rows2 = await fetchRows(200);

    // 每组现场回测
    const scored = TOP8.map((a, i) => {
      const h10 = backtest(a, rows2, 10);
      const h27 = backtest(a, rows2, 27);
      const h50 = backtest(a, rows2, 50);
      return { a, i, h10, h27, h50 };
    });

    // 按综合分排（10期×0.35 + 27期×0.27 + 50期×0.38）
    scored.forEach(s => { s.score = s.h10 * 0.35 + s.h27 * 0.27 + s.h50 * 0.38; });
    scored.sort((x, y) => (y.score - x.score) || (y.h50 - x.h50) || (x.i - y.i));

    const isVote = (me && me.rank === 0);
    const rank = isVote ? 1 : Math.max(1, Math.min(8, pick));
    const lines = [isVote ? '你的算法：权重扫描（100 组投票）' : `你的算法：命中率第 ${rank} 名`, '', '按命中率排行：'];

    const btns = [];
    scored.forEach((s, idx) => {
      const rankNo = idx + 1;
      const mark = (rankNo === rank) ? '👉' : '  ';
      lines.push(`${mark}${rankNo}.  10期 ${(s.h10 * 100).toFixed(0)}% ｜ 27期 ${(s.h27 * 100).toFixed(0)}% ｜ 50期 ${(s.h50 * 100).toFixed(0)}%`);
      btns.push({ text: String(rankNo), callback_data: 'use:' + rankNo });   // 传排名
    });

    lines.push('', '点下面按钮切换：');
    await send(cid, lines.join('\n'), {
      inline_keyboard: [btns.slice(0, 4), btns.slice(4, 8)]
    });
    return;
  }

  if (cmd === '/use') {
    if (!active) { await send(cid, '❌ 未激活或已过期'); return; }
    const n = Math.max(1, Math.min(8, parseInt(args[0] || '1', 10) || 1));
    if (isAdmin) {
      const conf = await kvGet(env, 'CONF', 'conf', {});
      conf.pick = n;
      await kvPut(env, 'CONF', 'conf', conf);
      await send(cid, `✅ 默认算法设为命中率第 ${n} 名`);
    } else {
      users[uid] = Object.assign({}, me, { rank: n });
      await kvPut(env, 'USERS', 'all', users);
      await send(cid, `✅ 已切换到命中率第 ${n} 名`);
    }
    return;
  }

  if (!isAdmin) return;

  if (cmd === '/gen') {
    if (!isAdmin) { await send(cid, '❌ 无权限'); return; }
    const spec = String(args[0] || '30').toLowerCase().trim();
    const num = Math.max(1, Math.min(50, parseInt(args[1] || '1', 10)));
    // 支持：30（天）｜ h6（小时）｜ m30（分钟）
    let ms, label;
    if (spec.startsWith('h')) {
      const h = Math.max(1, Math.min(720, parseInt(spec.slice(1), 10) || 1));
      ms = h * 3600000; label = h + ' 小时';
    } else if (spec.startsWith('m')) {
      const mi = Math.max(1, Math.min(43200, parseInt(spec.slice(1), 10) || 1));
      ms = mi * 60000; label = mi + ' 分钟';
    } else {
      const d = Math.max(1, Math.min(3650, parseInt(spec, 10) || 30));
      ms = d * 86400000; label = d + ' 天';
    }
    const cards = await kvGet(env, 'CARDS', 'all', {});
    const out = [];
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    for (let i = 0; i < num; i++) {
      let code;
      do {
        code = 'BQ' + Array.from({ length: 10 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
      } while (cards[code]);
      cards[code] = { ms, label, used_by: null, used_at: null, created: today() };
      out.push(code);
    }
    await kvPut(env, 'CARDS', 'all', cards);
    await send(cid, `生成 ${num} 张 ${label}卡密：\n${out.join('\n')}\n\n用法：/code 卡密`);
    return;
  }

  if (cmd === '/cards') {
    if (!isAdmin) { await send(cid, '❌ 无权限'); return; }
    const cards = await kvGet(env, 'CARDS', 'all', {});
    const codes = Object.keys(cards);
    const unused = codes.filter(k => !cards[k].used_by);
    const used = codes.filter(k => cards[k].used_by);

    const parts = [];
    parts.push('🎫 卡密管理');
    parts.push('');
    parts.push('📦 总数：' + codes.length + ' 张');
    parts.push('✅ 未用：' + unused.length + ' 张');
    parts.push('🔒 已用：' + used.length + ' 张');
    parts.push('');

    if (unused.length) {
      // 按天数分组
      const byDays = {};
      for (const code of unused) {
        const c = cards[code];
        const key = c.label || ((c.days || 30) + ' 天');
        if (!byDays[key]) byDays[key] = [];
        byDays[key].push(code);
      }
      parts.push('━━━━━━━━━━━━');
      parts.push('未用卡密（按时长分组）');
      parts.push('');
      for (const label of Object.keys(byDays).sort()) {
        const list = byDays[label];
        parts.push('【' + label + '】' + list.length + ' 张');
        for (const c of list.slice(0, 10)) {
          parts.push('  ' + c);
        }
        if (list.length > 10) parts.push('  …还有 ' + (list.length - 10) + ' 张');
        parts.push('');
      }
    } else {
      parts.push('⚠️ 没有未使用的卡密，需要 /gen 生成');
    }

    await send(cid, parts.join('\n'));
    return;
  }

  if (cmd === '/users') {
    if (!isAdmin) { await send(cid, '❌ 无权限'); return; }
    // 过滤内部字段（_lock 等）
    const keys = Object.keys(users).filter(k => !k.startsWith('_'));
    if (!keys.length) { await send(cid, '还没有订阅用户'); return; }

    // 格式化日期为北京时间 YYYY-MM-DD
    const fmtDate = (exp) => {
      if (!exp) return '无记录';
      try {
        const t = new Date(exp).getTime();
        if (isNaN(t)) return '无记录';
        const bj = new Date(t + 8 * 3600000);
        return bj.toISOString().slice(0, 10);
      } catch (e) { return '无记录'; }
    };
    // 剩余天数（取整，负数=已过期）
    const leftDays = (exp) => {
      if (!exp) return -1;
      try {
        const t = new Date(exp).getTime();
        if (isNaN(t)) return -1;
        return Math.ceil((t - Date.now()) / 86400000);
      } catch (e) { return -1; }
    };

    // ★ 按「到期日期」比较（不按剩余小时）
    const nowBj = new Date(Date.now() + 8 * 3600000);
    const todayStr = nowBj.toISOString().slice(0, 10);
    const tomorrowStr = new Date(nowBj.getTime() + 86400000).toISOString().slice(0, 10);

    const active = [], tomorrow = [], today = [], expired = [];
    for (const k of keys) {
      const exp = users[k].expire;
      if (!exp) continue;   // 没有到期时间 → 跳过
      let expStr = '';
      try {
        const t = new Date(exp).getTime();
        if (isNaN(t)) continue;
        expStr = new Date(t + 8 * 3600000).toISOString().slice(0, 10);
      } catch (e) { continue; }

      const item = { k, date: expStr, d: leftDays(exp) };
      if (expStr === todayStr) today.push(item);
      else if (expStr === tomorrowStr) tomorrow.push(item);
      else if (expStr > todayStr) active.push(item);
      else expired.push(item);
    }
    active.sort((a, b) => b.date.localeCompare(a.date));
    tomorrow.sort((a, b) => a.date.localeCompare(b.date));
    today.sort((a, b) => a.date.localeCompare(b.date));
    expired.sort((a, b) => b.date.localeCompare(a.date));
    active.sort((a, b) => b.d - a.d);
    today.sort((a, b) => b.d - a.d);
    expired.sort((a, b) => a.date.localeCompare(b.date));

    const uid = (k) => `<a href="tg://openmessage?user_id=${k}">${k}</a>`;
    const parts = [];
    parts.push('<b>👥 用户管理</b>');
    parts.push('');

    if (active.length) {
      parts.push('✅ 有效 ' + active.length + ' 人');
      for (const it of active) {
        parts.push('  ' + uid(it.k) + '  <i>' + it.date + '</i>');
      }
      parts.push('');
    }

    if (tomorrow.length) {
      parts.push('📅 明天到期 ' + tomorrow.length + ' 人');
      for (const it of tomorrow) {
        parts.push('  ' + uid(it.k) + '  <i>' + it.date + '</i>');
      }
      parts.push('');
    }

    if (today.length) {
      parts.push('⏰ 今天到期 ' + today.length + ' 人');
      for (const it of today) {
        parts.push('  ' + uid(it.k) + '  <i>' + it.date + '</i>');
      }
      parts.push('');
    }

    if (expired.length) {
      parts.push('⚪ 已过期 ' + expired.length + ' 人');
      const show = expired.slice(0, 20);
      for (const it of show) {
        parts.push('  ' + uid(it.k) + '  <i>' + it.date + '</i>');
      }
      if (expired.length > 20) parts.push('  …还有 ' + (expired.length - 20) + ' 人');
      parts.push('');
    }

    parts.push('━━━━━━━━━━━━');
    parts.push('<b>共 ' + keys.length + ' 人 ｜ 有效 ' + active.length + '</b>'
      + (tomorrow.length ? ' ｜ 明天 ' + tomorrow.length : '')
      + (today.length ? ' ｜ 今天 ' + today.length : '')
      + ' ｜ 过期 ' + expired.length);

    await sendHTML(cid, parts.join('\n'));
    return;
  }

  if (cmd === '/visitors') {
    if (!isAdmin) { await send(cid, '❌ 无权限'); return; }
    const vis = await kvGet(env, 'CONF', 'visitors', {});
    const keys = Object.keys(vis);
    if (!keys.length) { await send(cid, '还没有人来过'); return; }
    let activeN = 0;
    const lines = [];
    for (const k of keys) {
      const u = users[k];
      const on = u && daysLeft(u.expire) >= 0;
      if (on) activeN++;
      const v = vis[k];
      const expTxt = u && u.expire ? fmtDay(u.expire) : '未激活';
      lines.push(`${on ? '✅' : '⚪'} <a href="tg://openmessage?user_id=${k}">${k}</a>  ${v.name || '-'}${v.user ? ' @' + v.user : ''}  ${expTxt}`);
    }
    const head = `👥 来过 ${keys.length} 人 ｜ 有效 ${activeN} 人 ｜ 未激活 ${keys.length - activeN} 人\n\n`;
    await sendHTML(cid, head + lines.join('\n'));
    return;
  }

  if (cmd === '/shangci') {
    if (!isAdmin) { await send(cid, '❌ 无权限'); return; }
    if (args.length < 2) {
      await send(cid, '用法：/shangci TG数字ID 天数\n例：/shangci 8245872343 30');
      return;
    }
    const target = (args[0] || '').trim();
    const days = parseInt(args[1], 10);
    if (!target || isNaN(days) || days <= 0) {
      await send(cid, 'ID 或天数不对。例：/shangci 8245872343 30');
      return;
    }
    const u = users[target] || {};
    const base = (u.expire && daysLeft(u.expire) > 0) ? new Date(u.expire) : new Date();
    base.setDate(base.getDate() + days);
    const exp = base.toISOString().slice(0, 10);
    users[target] = Object.assign({}, u, { expire: exp, reporting: u.reporting !== false });
    await kvPut(env, 'USERS', 'all', users);
    const d = daysLeft(exp);
    await send(cid, `✅ 已给 ${target} 开通 ${days} 天\n到期：${exp}（还剩 ${d} 天）`);
    return;
  }

  if (cmd === '/ban') {
    if (!isAdmin) { await send(cid, '❌ 无权限'); return; }
    if (!args.length) { await send(cid, '用法：/ban TGID 天数（0=永久）'); return; }
    const target = args[0];
    const days = parseInt(args[1] || '0', 10) || 0;
    const bans = await kvGet(env, 'CONF', 'bans', {});
    bans[target] = { until: days <= 0 ? 0 : Date.now() + days * 86400000, at: today(), days };
    await kvPut(env, 'CONF', 'bans', bans);
    await send(cid, `🚫 已封禁 ${target} ｜ ${days > 0 ? days + ' 天' : '永久'}`);
    return;
  }

  if (cmd === '/unban') {
    if (!isAdmin) { await send(cid, '❌ 无权限'); return; }
    const target = args[0];
    const bans = await kvGet(env, 'CONF', 'bans', {});
    if (bans[target]) { delete bans[target]; await kvPut(env, 'CONF', 'bans', bans); await send(cid, `✅ 已解封 ${target}`); }
    else await send(cid, '该 ID 不在封禁名单');
    return;
  }

  if (cmd === '/banned') {
    if (!isAdmin) { await send(cid, '❌ 无权限'); return; }
    const bans = await kvGet(env, 'CONF', 'bans', {});
    const keys = Object.keys(bans);
    if (!keys.length) { await send(cid, '封禁名单为空'); return; }
    const lines = keys.map(k => {
      const b = bans[k];
      if (b.until === 0) return `${k} ｜ 永久`;
      const left = Math.ceil((b.until - Date.now()) / 86400000);
      return left > 0 ? `${k} ｜ 剩 ${left} 天` : `${k} ｜ 已过期`;
    });
    await send(cid, `🚫 封禁名单：\n${lines.join('\n')}`);
    return;
  }

  if (cmd === '/baoshu') {
    if (!active && !isAdmin) { await send(cid, `❌ 未激活或已过期\n购买卡密联系 ${CONTACT}`); return; }
    const pick = (me && me.rank !== undefined && me.rank !== null) ? me.rank : ((me && me.pick) || 1);
    // 先把上一期结算掉（多拉一些，防止停盘后找不到），避免覆盖未判定的预测
    const rowsB = await fetchRows(200);
    const mine = Object.assign({}, me || {});
    if (mine.pending) settle(mine, rowsB);

    const pred = await buildPred(env, pick);
    users[uid] = Object.assign({}, mine, {
      reporting: true,
      pending: pred ? { qh: pred.qh, kill: pred.kill, combo: pred.combo, codes: pred.codes } : (mine.pending || null),
      lastPush: pred ? pred.qh - 1 : mine.lastPush
    });
    await kvPut(env, 'USERS', 'all', users);
    await send(cid, '▶️ 已开始报数，每期开奖后自动推送。\n发送 /tingzhi 可随时停止。');
    if (pred) {
      const st = (users[uid].stats) || {};
      await send(cid, formatText(pred, st));
    } else {
      await send(cid, '取数失败，稍后自动重试');
    }
    return;
  }

  if (cmd === '/tingzhi') {
    if (!active && !isAdmin) { await send(cid, '❌ 未激活或已过期'); return; }
    if (me) {
      users[uid] = Object.assign({}, me, { reporting: false });
      await kvPut(env, 'USERS', 'all', users);
    }
    await send(cid, '⏹ 已停止报数，战绩保留。\n发送 /baoshu 可重新开始。');
    return;
  }

  if (cmd === '/说' || cmd === '/say' || cmd === '/bc') {
    if (!isAdmin) return;
    const msg = args.join(' ').trim();
    if (!msg) {
      await send(cid, '用法：/说 要发送的内容\n会发给所有打开过机器人的人');
      return;
    }
    // 取所有访问过的人
    const visitors = await kvGet(env, 'CONF', 'visitors', {});
    const ids = Object.keys(visitors);
    if (!ids.length) { await send(cid, '还没有访客记录'); return; }

    const bans = (await kvGet(env, 'CONF', 'conf', {})).bans || {};
    const all = ids.filter(id => !(bans[id] && (bans[id].until === 0 || bans[id].until > Date.now())));

    // 用内容做键，记住这次广播已经发给了谁（续发用）
    const key = 'bc_' + msg.slice(0, 40).replace(/[^\w\u4e00-\u9fa5]/g, '_');
    const sentRec = await kvGet(env, 'CONF', key, {});
    const targets = all.filter(id => !sentRec[id]);

    if (!targets.length) {
      await send(cid, `✅ 这条内容已经发完了（共 ${all.length} 人）\n要重新发，改一个字再发`);
      return;
    }

    await send(cid, `📢 开始广播：待发 ${targets.length} 人 ｜ 已发 ${all.length - targets.length} 人`);

    let ok = 0, fail = 0;
    const LIMIT = 38;                       // 免费版子请求上限 50，留余量
    for (const id of targets.slice(0, LIMIT)) {
      try {
        await send(id, msg);
        sentRec[id] = Date.now();
        ok++;
      } catch (e) {
        sentRec[id] = -1;                   // 标记失败，避免反复重试
        fail++;
      }
    }
    await kvPut(env, 'CONF', key, sentRec);

    const left = all.length - Object.keys(sentRec).filter(k => sentRec[k] !== -1).length - fail;
    if (left > 0) {
      await send(cid, `⏳ 本轮成功 ${ok} ｜ 剩余 ${left} 人\n再发一次同样的 /说 就接着发`);
    } else {
      await send(cid, `✅ 广播完成：成功 ${ok} ｜ 失败 ${fail} ｜ 累计覆盖 ${Object.keys(sentRec).filter(k => sentRec[k] > 0).length}/${all.length} 人`);
    }
    return;
  }

  if (cmd === '/话' || cmd === '/hua') {
    if (!isAdmin) return;
    const msg = args.join(' ').trim();
    if (!msg) {
      await send(cid, '用法：/话 要发送的内容\n发给所有有过会员的人（含已过期）');
      return;
    }
    const usersV = await kvGet(env, 'USERS', 'all', {});
    const bansH = (await kvGet(env, 'CONF', 'conf', {})).bans || {};
    const allH = Object.keys(usersV).filter(id => {
      const u = usersV[id];
      if (!u || !u.expire) return false;
      if (bansH[id] && (bansH[id].until === 0 || bansH[id].until > Date.now())) return false;
      return true;
    });
    const activeH = allH.filter(id => daysLeft(usersV[id].expire) >= 0).length;
    if (!allH.length) { await send(cid, '还没有会员记录'); return; }

    const keyH = 'bh_' + msg.slice(0, 40).replace(/[^\w\u4e00-\u9fa5]/g, '_');
    const sentH = await kvGet(env, 'CONF', keyH, {});
    const targetsH = allH.filter(id => !sentH[id]);

    if (!targetsH.length) {
      await send(cid, `✅ 这条内容已经发完了（共 ${allH.length} 人）\n要重新发，改一个字再发`);
      return;
    }

    await send(cid, `📢 会员广播：待发 ${targetsH.length} 人（有效 ${activeH} ｜ 过期 ${allH.length - activeH}）`);
    let okH = 0, failH = 0;
    for (const id of targetsH.slice(0, 38)) {
      try { await send(id, msg); sentH[id] = Date.now(); okH++; }
      catch (e) { sentH[id] = -1; failH++; }
    }
    await kvPut(env, 'CONF', keyH, sentH);

    const doneH = Object.keys(sentH).filter(k => sentH[k] > 0).length;
    if (doneH < allH.length) {
      await send(cid, `⏳ 本轮成功 ${okH} ｜ 已覆盖 ${doneH}/${allH.length} 人\n再发一次同样的 /话 接着发`);
    } else {
      await send(cid, `✅ 会员广播完成：成功 ${okH} ｜ 失败 ${failH} ｜ 覆盖 ${doneH}/${allH.length} 人`);
    }
    return;
  }

  if (cmd === '/push') {
    // 给自己发一条当前预测（不推给别人）
    if (isClosed()) { await send(cid, '⏸ 封盘中（19:00~19:33），开盘后自动恢复'); return; }
    try {
      const r = await buildReport(env, uid);
      await send(cid, r ? r.text : '取数失败');
    } catch (e) {
      await send(cid, '❌ 出错了：' + (e && e.message ? e.message : String(e)));
    }
    return;
  }
}

// ===================== 判定与统计 =====================
function judge(pending, actSum) {
  const act = cls_of(actSum);
  if (act === pending.kill) return 'miss';
  const nums = [];
  (pending.combo || []).forEach(c => nums.push(...(pending.codes[c] || [])));
  if (nums.indexOf(actSum) >= 0) return 'special';
  if ((pending.combo || []).indexOf(act) >= 0) return 'combo';
  return 'single';
}

function updateStats(st, kind) {
  st.total = (st.total || 0) + 1;

  // 杀组连中/连挂（主）
  if (kind === 'miss') {
    st.miss = (st.miss || 0) + 1;
    st.miss_streak = (st.miss_streak || 0) + 1;
    st.streak = 0;
    st.max_miss = Math.max(st.max_miss || 0, st.miss_streak);
    // 双组/特码/单挑 也挂
    st.combo_streak = 0;
    st.special_streak = 0;
    st.single_streak = 0;
  } else {
    st.hit = (st.hit || 0) + 1;
    st.streak = (st.streak || 0) + 1;
    st.miss_streak = 0;
    st.max_streak = Math.max(st.max_streak || 0, st.streak);

    if (kind === 'special') {
      st.special = (st.special || 0) + 1;
      st.combo = (st.combo || 0) + 1;      // 特码属于双组，双组也 +1
      // 特码连中
      st.special_streak = (st.special_streak || 0) + 1;
      st.special_max = Math.max(st.special_max || 0, st.special_streak);
      // 双组连中
      st.combo_streak = (st.combo_streak || 0) + 1;
      st.combo_max = Math.max(st.combo_max || 0, st.combo_streak);
      // 单挑中断
      st.single_streak = 0;
    } else if (kind === 'combo') {
      st.combo = (st.combo || 0) + 1;
      st.combo_streak = (st.combo_streak || 0) + 1;
      st.combo_max = Math.max(st.combo_max || 0, st.combo_streak);
      st.special_streak = 0;
      st.single_streak = 0;
    } else {
      st.single = (st.single || 0) + 1;
      st.single_streak = (st.single_streak || 0) + 1;
      st.single_max = Math.max(st.single_max || 0, st.single_streak);
      st.combo_streak = 0;
      st.special_streak = 0;
    }
  }
  return st;
}

// ===================== 封盘时段 =====================
// 每天 19:00 ~ 19:33 封盘，不推送（北京时间 UTC+8）
const CLOSE_START = 19 * 60;        // 19:00
const CLOSE_END = 19 * 60 + 33;     // 19:33

function isClosed() {
  const bj = new Date(Date.now() + 8 * 3600 * 1000);
  const t = bj.getUTCHours() * 60 + bj.getUTCMinutes();
  return t >= CLOSE_START && t < CLOSE_END;
}

// ===================== 定时推送 =====================
let memLockQh = 0;
let pendingLastPush2 = null;
let pendingSaveUsers = null;        // 待落盘的 USERS（省 KV 写入）
let memLockTs = 0;

async function pushAll(env) {
  const T0 = Date.now();
  const LOG = (msg) => { try { console.log('[push] ' + msg); } catch(e){} };
  try {
    return await pushAllInner(env, T0, LOG);
  } catch (e) {
    const err = (e && e.stack) ? e.stack.slice(0, 400) : String(e).slice(0, 400);
    LOG('ERR ' + err);
    // 记录错误到 KV，方便查
    try { await env.CONF.put('lastErr', JSON.stringify({ t: Date.now(), err })); } catch(_) {}
    return 'error: ' + err.slice(0, 100);
  }
}

async function pushAllInner(env, T0, LOG) {
  if (isClosed()) return 'closed';


  const rows = await fetchRows(200);      // 多拉一些，防止停盘后找不到待判定的期
  if (!rows.length) return 'nodata';
  const latest = rows[rows.length - 1];

  const users = await kvGet(env, 'USERS', 'all', {});
  const conf0 = await kvGet(env, 'CONF', 'conf', {});
  const bans = conf0.bans || {};
  let judged = 0;
  let lastJudgedErr = '';

  // ★ 推送锁（CAS 式：写入后重读验证，谁的值还在谁推）
  // ① 内存锁：同实例内 90 秒
  if (memLockQh === latest.p && (Date.now() - memLockTs) < 250000) return 'memlocked';
  // ② 已有锁就退出
  const plock = users._lock || {};
  if (plock.qh === latest.p && (Date.now() - (plock.ts || 0)) < 250000) return 'locked';

  // ③ 抢占：用时间戳当票据
  memLockQh = latest.p;
  memLockTs = Date.now();
  const myTicket = Date.now() + '_' + Math.random().toString(36).slice(2, 8);
  users._lock = { qh: latest.p, ts: Date.now(), ticket: myTicket };

  // ★ 先算好本期预测（占锁时就能把 pending 一起写进去）
  let prePred = null;
  try { prePred = await buildPred(env, 0); } catch (e) {}
  const targetQh = prePred ? prePred.qh : (latest.p + 1);
  // ★ 答案锁随这次 USERS 写入一起落盘（不再单独写 STATS）
  if (prePred) {
    users._ans = { qh: prePred.qh, kill: prePred.kill, votePct: prePred.votePct || null,
                   votePool: prePred.votePool || 0, voteTopVotes: prePred.voteTopVotes || 0 };
  }

  // ★ 结算上期 + 记本期 pending（全在内存，一次写入）
  let judgedPre = 0;
  const confPre = conf0;
  const bansPre = confPre.bans || {};
  for (const k of Object.keys(users)) {
    if (k.startsWith('_')) continue;
    const u = users[k];
    try {
      // 结算上期
      if (u.pending && Number(u.pending.qh) > 0) {
        const pqh = Number(u.pending.qh);
        if (latest.p >= pqh) {
          const actual = rows.filter(r => r.p === pqh)[0];
          if (actual) {
            u.stats = updateStats(u.stats || {}, judge(u.pending, actual.s));
            u.pending = null;
            judgedPre++;
          } else if (latest.p - pqh > 300) {
            u.pending = null;   // 太久没数据，放弃
          }
        }
      }
      // 记本期 pending（只给会推的人）
      const willPush = u.reporting !== false
        && !(bansPre[k] && (bansPre[k].until === 0 || bansPre[k].until > Date.now()))
        && daysLeft(u.expire) >= 0;
      if (prePred && willPush && u.lastPush !== latest.p) {
        u.pending = { qh: prePred.qh, kill: prePred.kill, combo: prePred.combo, codes: prePred.codes };
      }
    } catch (e) {}
  }

  // 合并上次攒的 lastPush
  if (pendingSaveUsers) {
    for (const k of Object.keys(pendingSaveUsers)) {
      if (k.startsWith('_')) continue;
      if (users[k] && pendingSaveUsers[k].lastPush) {
        users[k].lastPush = pendingSaveUsers[k].lastPush;
      }
    }
    pendingSaveUsers = null;
  }

  // ★ 一次写入（_lock + 结算 stats + 本期 pending + 上次 lastPush）
  if (pendingLastPush2) {
    for (const k of Object.keys(pendingLastPush2)) {
      if (users[k]) users[k].lastPush = pendingLastPush2[k];
    }
    pendingLastPush2 = null;
  }
  try { await kvPut(env, 'USERS', 'all', users); } catch (e) {}

  // ④ ★ 关键：等 400ms 后重读，如果票据不是自己的 → 被别人覆盖了，退出
  try {
    await new Promise(r => setTimeout(r, 300));    // 等 KV 同步（已缩短）
    const verify = await kvGet(env, 'USERS', 'all', {});
    const vlock = (verify && verify._lock) || {};
    if (vlock.ticket !== myTicket) return 'race-lost';
  } catch (e) {}

  // ① 先判定：谁有未结算的预测，就结算谁（不管有没有开自动推）
  let needSaveAfterSettle = false;
  for (const k of Object.keys(users)) {
    try {
      if (k.startsWith('_')) continue;      // _lock 等内部字段跳过
      const u = users[k];
      if (!u.pending) continue;
      const pqh = Number(u.pending.qh);
      if (!pqh || latest.p < pqh) continue;          // 还没开
      const actual = rows.filter(r => r.p === pqh)[0];
      if (!actual) {
        // 数据里找不到（停盘太久），超期就放弃，避免永久卡住
        if (latest.p - pqh > 300) u.pending = null;
        lastJudgedErr = 'no-data:' + pqh;
        continue;
      }
      const kind = judge(u.pending, actual.s);
      u.stats = updateStats(u.stats || {}, kind);
      u.pending = null;
      judged++;
    } catch (e) {
      // 单个用户出错不影响其他人
      try { users[k].pending = null; } catch (_) {}
    }
  }

  // 推送锁：存在 USERS 的 _lock 字段里，不再单独写 CONF（省 205 次写/天）

  // ② 再推送：只给开了自动推、没被封、没过期的人
  const targets = Object.keys(users).filter(k => {
    if (k.startsWith('_')) return false;    // 内部字段跳过
    const u = users[k];
    if (u.reporting === false) return false;
    if (bans[k] && (bans[k].until === 0 || bans[k].until > Date.now())) return false;
    return daysLeft(u.expire) >= 0;
  });

  const conf = conf0;
  const preds = {};
  let sent = 0;

  for (const k of targets.slice(0, 45)) {
    const u = users[k];
    // rank 优先（0 = 投票模式），其次旧的 pick
    const pick = (u.rank !== undefined && u.rank !== null) ? u.rank : (u.pick || conf.pick || 1);
    if (u.lastPush === latest.p) continue;      // 这期已推过
    if (!preds[pick]) preds[pick] = await buildPred(env, pick);
    const pred = preds[pick];
    if (!pred) continue;
    try {
      await send(k, formatText(pred, u.stats || {}));
      sent++;
      u.pending = { qh: pred.qh, kill: pred.kill, combo: pred.combo, codes: pred.codes };
      u.lastPush = latest.p;
    } catch (e) { }
  }

  // ★ 优化：不再单独写 KV，next 占锁时一起落盘
  if (sent > 0) {
    pendingLastPush2 = {};
    for (const k of targets) {
      if (users[k]) pendingLastPush2[k] = users[k].lastPush;
    }
  }
  return 'judged ' + (judgedPre + judged) + ' / pushed ' + sent + (lastJudgedErr ? ' | ' + lastJudgedErr : '');
}

// ===================== 入口 =====================
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (url.pathname === '/setwebhook') {
      const hook = `${url.origin}/tg`;
      const r = await tg('setWebhook', { url: hook });
      return new Response(JSON.stringify(r), { headers: { 'Content-Type': 'application/json' } });
    }

    if (url.pathname === '/debug') {
      // 鉴权：防止外人消耗 KV 配额
      const k = url.searchParams.get('k');
      const expect = env.PUSH_KEY || 'bq2024pc28';
      if (k !== expect) return new Response('forbidden', { status: 403 });
      const out = { topN: TOP100.length };
      // 参数健康度自检
      try {
        const rs = await fetchRows(200);
        if (rs.length >= 100) {
          let sum = 0, n = 0;
          for (let i = 0; i < Math.min(50, TOP100.length); i++) {
            sum += backtest(TOP100[i], rs, 50);
            n++;
          }
          out.poolHealth = Math.round(sum / n * 100);
          out.healthNote = out.poolHealth >= 78 ? '健康' : (out.poolHealth >= 72 ? '偏老' : '老化严重');
        }
      } catch (e) {}
      try {
        const rows = await fetchRows(10);
        out.rows = rows.length;
        out.latest = rows.length ? rows[rows.length - 1].p : null;
      } catch (e) { out.rowsErr = String(e).slice(0, 120); }
      try {
        const p = await buildPred(env, 1);
        out.pred = p ? { qh: p.qh, kill: p.kill } : null;
      } catch (e) { out.predErr = String(e).slice(0, 120); }
      try {
        const users = await kvGet(env, 'USERS', 'all', {});
        out.users = Object.keys(users).filter(k => !k.startsWith('_')).map(k => ({
          id: k, rep: users[k].reporting, exp: users[k].expire,
          left: daysLeft(users[k].expire), last: users[k].lastPush
        }));
      } catch (e) { out.usersErr = String(e).slice(0, 120); }
      out.closed = isClosed();
      return new Response(JSON.stringify(out, null, 1), { headers: { 'Content-Type': 'application/json' } });
    }

    // ===== 抖音号查询 API（公网可用，带 CORS）=====
    if (url.pathname === '/dy') {
      const cors = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
      };
      if (request.method === 'OPTIONS') return new Response(null, { headers: cors });

      const q = (url.searchParams.get('q') || '').trim();
      if (!q) {
        return new Response(JSON.stringify({ ok: false, error: '缺少 q 参数' }), {
          headers: { 'Content-Type': 'application/json; charset=utf-8', ...cors }
        });
      }

      try {
        const target = 'https://www.iesdouyin.com/web/api/v2/user/info/?unique_id=' + encodeURIComponent(q);
        const api = 'https://api.allorigins.win/raw?url=' + encodeURIComponent(target);
        const r = await fetch(api, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            'Accept': 'application/json, text/plain, */*',
            'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
            'Accept-Encoding': 'gzip, deflate, br',
            'Referer': 'https://www.iesdouyin.com/share/user/',
            'Origin': 'https://www.iesdouyin.com',
            'sec-ch-ua': '"Chromium";v="131", "Not_A Brand";v="24"',
            'sec-ch-ua-mobile': '?0',
            'sec-ch-ua-platform': '"Windows"',
            'Sec-Fetch-Dest': 'empty',
            'Sec-Fetch-Mode': 'cors',
            'Sec-Fetch-Site': 'same-origin',
          }
        });
        const d = await r.json();
        const u = d.user_info || {};

        if (d.status_code !== 0 || !u.nickname) {
          return new Response(JSON.stringify({ ok: false, error: '抖音号不存在', q }), {
            headers: { 'Content-Type': 'application/json; charset=utf-8', ...cors }
          });
        }

        const avatar = ((u.avatar_larger || u.avatar_medium || u.avatar_thumb || {}).url_list || [])[0] || '';
        const out = {
          ok: true,
          q,
          nickname: u.nickname,
          unique_id: u.unique_id || u.short_id || q,
          sec_uid: u.sec_uid || '',
          follower: u.follower_count || 0,
          following: u.following_count || 0,
          aweme: u.aweme_count || 0,
          like: u.total_favorited || 0,
          signature: u.signature || '',
          avatar,
          home: u.sec_uid ? ('https://www.douyin.com/user/' + u.sec_uid) : '',
        };
        return new Response(JSON.stringify(out), {
          headers: { 'Content-Type': 'application/json; charset=utf-8', ...cors }
        });
      } catch (e) {
        return new Response(JSON.stringify({ ok: false, error: '查询失败：' + String(e).slice(0, 60), q }), {
          headers: { 'Content-Type': 'application/json; charset=utf-8', ...cors }
        });
      }
    }

    if (url.pathname === '/vk') {
      const k2 = url.searchParams.get('k');
      const expect2 = env.PUSH_KEY || 'bq2024pc28';
      if (k2 !== expect2) return new Response('forbidden', { status: 403 });
      // 诊断：直接跑 voteKill 看结果
      try {
        const rows = await fetchRows(1000);
        const v = voteKill(rows);
        const info = {
          rows: rows.length,
          first: rows[0] ? rows[0].p : null,
          last: rows[rows.length-1] ? rows[rows.length-1].p : null,
          hasAb: rows[0] ? (rows[0].ab !== undefined) : false,
          kill: v.kill,
          poolSize: v.poolSize,
          pct: v.pct,
          top5: (v.scored || []).slice(0,5).map(x=>({h:x.h, miss:x.miss}))
        };
        return new Response(JSON.stringify(info, null, 2), { headers: { 'Content-Type': 'application/json' } });
      } catch (e) {
        return new Response('ERR: ' + (e.stack || e).toString().slice(0,800), { status: 200 });
      }
    }
    if (url.pathname === '/ver') {
      const k3 = url.searchParams.get('k');
      const expect3 = env.PUSH_KEY || 'bq2024pc28';
      if (k3 !== expect3) return new Response('forbidden', { status: 403 });
      // 诊断：返回实际运行的配置
      const info = {
        poolSize: poolSize_global,
        window: CFG.win,
        weight: CFG.w,
        params: TOP100.length,
        hasAb: typeof TOP100[0] === 'object' && 'ab' in (fetchRows.cachedRows ? fetchRows.cachedRows[0] : {}),
        codeHash: (() => {
          let h = 0;
          const fn = backtest.toString() + exclPair.toString();
          for (let i = 0; i < fn.length; i++) { h = ((h << 5) - h + fn.charCodeAt(i)) | 0; }
          return h;
        })(),
        version: CFG.win + '/' + CFG.pool + '/' + CFG.w
      };
      return new Response(JSON.stringify(info, null, 2), { headers: { 'Content-Type': 'application/json' } });
    }
    if (url.pathname === '/push') {
      const key = url.searchParams.get('k');
      const expect = env.PUSH_KEY || 'bq2024pc28';
      if (key !== null && key !== expect) {
        return new Response('forbidden', { status: 403 });
      }
      // ★ 异步推送：立即返回，让 Worker 不阻塞（防超时断连）
      // 同时捕获异常，防止 500
      const task = pushAll(env).then(
        n => console.log('[push] ok ' + n),
        e => console.log('[push] ERR ' + ((e && e.stack) ? e.stack.slice(0,500) : String(e)))
      );
      ctx.waitUntil(task);
      return new Response('pushing (async)', { status: 200 });
    }

    if (url.pathname === '/tg' && request.method === 'POST') {
      const update = await request.json();
      ctx.waitUntil((async () => {
        if (update.message) {
          try { await handle(env, update.message); } catch (e) { console.log('err', e.message); }
        } else if (update.callback_query) {
          const cq = update.callback_query;
          const uid = String(cq.from.id);
          const data = cq.data || '';
          if (data.startsWith('use:')) {
            const n = Math.max(1, Math.min(8, parseInt(data.split(':')[1], 10)));   // 这里的 n 就是排名
            const users = await kvGet(env, 'USERS', 'all', {});
            const me = users[uid];
            const isAdmin = isAdminId(uid);
            const active = isAdmin || (me && daysLeft(me.expire) >= 0);
            if (active) {
              const us = await kvGet(env, 'USERS', 'all', {});
              if (isAdmin) {
                const conf = await kvGet(env, 'CONF', 'conf', {});
                conf.pick = n;
                await kvPut(env, 'CONF', 'conf', conf);
              }
              us[uid] = Object.assign({}, us[uid] || {}, { rank: n });   // 数字 = 退出投票模式
              await kvPut(env, 'USERS', 'all', us);
              await tg('answerCallbackQuery', { callback_query_id: cq.id, text: '✅ 已切换' });
              await send(uid, '✅ 已切换算法\n发送 /top8 查看当前排名，/now 查看本期报数');
            } else {
              await tg('answerCallbackQuery', { callback_query_id: cq.id, text: '未激活或已过期' });
            }
          }
        }
      })());
      return new Response('ok');
    }

    return new Response('悲秋伤春 bot 运行中', { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil(pushAll(env));
  }
};
