# bs-bot 自动重扫

每天北京时间 9/11/13/15/17 点自动扫描最优算法并部署到 Cloudflare Worker `li`。

## 需要配置的密钥

仓库 → Settings → Secrets and variables → Actions → New repository secret

| 名称 | 值 |
|---|---|
| `CF_TOKEN` | Cloudflare API Token（Edit Cloudflare Workers） |
| `CF_ACCOUNT` | `233067ee41c61493315b5082e6b0da0d` |

## 手动跑一次

Actions 标签 → rescan-worker → Run workflow
