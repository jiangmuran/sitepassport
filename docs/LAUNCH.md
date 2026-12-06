# 发布与推广手册

目标：让真正用得上的人看到网站护照，带来真实的 Star 和安装量。**不要刷 Star。** GitHub 会定期清理异常 Star，被识别后仓库可能被降权，也会砸掉“安全工具”最需要的信任。

## 节奏建议

| 时间 | 做什么 |
|---|---|
| D-3 | 官方服务器上线，扩展提交 Chrome 应用商店和 Edge 加载项（审核约 1–3 个工作日） |
| D-1 | 用不同网站检查一遍：普通站、过期证书站（expired.badssl.com）、HTTP 站。确认 README、官网、截图都是最新的 |
| D0 上午 | **中文首发**：V2EX → 即刻 → Linux.do。前两小时守着回复评论，最关键 |
| D0 晚上（北京时间 21–23 点 ≈ 美西早上） | **英文首发**：Hacker News「Show HN」 |
| D1 | Reddit、X/Twitter；投稿 HelloGitHub、阮一峰《科技爱好者周刊》 |
| D2–D7 | 少数派、掘金、知乎写一篇“我是怎么做的”的技术文；给 awesome 列表提 PR |
| 上架后 | Product Hunt（周二到周四发，提前一周预热） |

原则：
- 每个平台的帖子都要单独写，不要复制粘贴（下面已经分开写好）。
- 别在帖子里直接求 Star。讲清楚它解决什么问题、怎么做到的，Star 自然会来。
- 认真回复每一条批评，尤其是关于隐私和准确性的。安全工具靠的就是信任。

---

## V2EX（节点：分享创造）

**标题：** 做了个浏览器扩展：给每个网站发一本“护照”，三天前注册的钓鱼站一眼就能看出来

> 浏览器地址栏的小锁只能说明“连接加密了”。可钓鱼网站基本都有 HTTPS，小锁说明不了什么。
>
> 所以我做了「网站护照 SitePassport」，一个开源的 Chrome / Edge 扩展。每打开一个网站，工具栏图标就变成绿、黄或红色，点开是一本“护照”：
>
> - **服务器所在地 / 运营方**：实际连到的服务器在哪、是阿里云、AWS 还是家用宽带
> - **注册于**：域名年龄。注册不到 30 天直接标红，这是钓鱼站的头号特征
> - **品牌冒充**：`paypal.com.secure-verify.top` 这类地址会被标上 FAKE
> - **形近字符**：apple 里混一个西里尔字母 а 也能识别（本地完成）
> - **连接**：TLS 1.3 / 1.2、前向保密、是否支持后量子密钥交换
> - **常去的网站突然变了**：证书签发方、国家或运营商变化时提醒你
> - 完整报告里有 60 多项被动检查，最后给一个 A+ 到 F 的印章
>
> 技术上有点意思的地方：浏览器不给扩展看 TLS 细节，所以检测放在一个零依赖的 Cloudflare Worker 里。它自己拼 TLS ClientHello、推导 TLS 1.3 握手密钥来读证书、自己解析 X.509。服务端可以一条命令部署到你自己的 Cloudflare 账号。
>
> 隐私：只发送域名，不发网址、页面内容和 Cookie，内网地址永远不查。
>
> 开源（MIT）：https://github.com/jiangmuran/sitepassport
> 官网：https://jiangmuran.github.io/sitepassport/?lang=zh
>
> 欢迎拍砖，尤其想听听误报的例子。

## 即刻（圈子：产品设计 / 独立开发 / 一起开源）

> 做了个小东西：网站护照 🛂
>
> 浏览器的小锁只说明“加密了”，可钓鱼网站也都有小锁。所以我给每个网站发了一本护照：服务器在哪、谁在运营、域名注册多久、证书谁签的、是不是在冒充 PayPal 或 Apple。三天前才注册的网站，图标直接变红。
>
> 开源，服务端可以自部署，只发送域名。
> github.com/jiangmuran/sitepassport
>
> （配图：store/images/promo-marquee-1400x560-zh.png + 一张弹窗截图）

## Linux.do / 掘金 / 少数派 / 知乎（长文）

**题目候选：**
- 《在 Cloudflare Worker 里手搓 TLS 1.3 握手：我是怎么做「网站护照」的》（适合掘金、Linux.do）
- 《钓鱼网站也有小锁：我做了个扩展，帮你看清网站的“护照”》（适合少数派、知乎）

**大纲：**
1. 起因：小锁的误导，加上一个真实的钓鱼案例（新注册域名、品牌冒充）
2. 产品：护照的比喻，以及六个字段为什么是这六个
3. 技术：
   - Worker 里只有 `connect()`，没有 TLS 库，怎么办
   - 手写 ClientHello，读 ServerHello 拿到版本和密钥交换组
   - TLS 1.3 的证书是加密的，所以要用 X25519 做密钥推导来解密 Certificate
   - 自己写 ASN.1 / X.509 解析
   - DoH、RDAP 查域名年龄、Team Cymru 查 ASN
4. 隐私设计：只发域名、可自部署、可排除网站
5. 设计：为什么做成护照，配色和印章怎么来的
6. 开源地址，欢迎贡献翻译和新的检查项

## Hacker News（Show HN）

**Title:** Show HN: SitePassport – a passport for every website (TLS, server location, domain age)

> Hi HN, I built SitePassport, an open-source browser extension that shows a "passport" for whatever site you're on: where the server actually is and who runs it (cloud/CDN/ISP), how old the domain is, who issued the certificate, the TLS version (including post-quantum key exchange), plus brand-impersonation and look-alike-address warnings. The toolbar icon turns green, amber or red, so you notice a 3-day-old domain before typing a password.
>
> Extensions can't see TLS details, so the measuring happens in a zero-dependency Cloudflare Worker. It builds raw ClientHellos over `connect()`, derives TLS 1.3 handshake keys to decrypt and read the certificate, and parses X.509 itself. Everything is passive: handshakes, a single GET, DoH and RDAP lookups. Only the hostname leaves the browser, and you can deploy the Worker to your own account in a couple of commands.
>
> Limitations I know about: Workers can't open TLS sockets into Cloudflare's own network, so Cloudflare-fronted sites show the edge defaults and are marked "not measured". Geolocation for CDN IPs is the edge, not the origin.
>
> Code (MIT): https://github.com/jiangmuran/sitepassport
>
> I'd love feedback on false positives and on the scoring.

Tips: post from a personal account, stay in the thread for the first 2–3 hours, and answer technical questions in depth. Don't ask for upvotes anywhere.

## Reddit

- **r/chrome_extensions**, **r/privacy**, **r/selfhosted** (lead with the self-hostable Worker), **r/CloudFlare** (the TLS-in-a-Worker angle).
- Use a different title for each subreddit, for example:
  - r/selfhosted: *I made a self-hostable website security checker that runs on a single Cloudflare Worker (free tier)*
  - r/privacy: *An open-source extension that tells you how old a domain is and where its server really is, sending only the hostname*
- Read each subreddit's self-promotion rules first. Some only allow it on a set day.

## X / Twitter（英文推文串）

1. The padlock only says the connection is encrypted. Phishing sites have padlocks too. So I built SitePassport: a passport for every website. 🛂 (attach demo-en.webp)
2. Server location + operator, domain age (3-day-old domain → red), brand impersonation (paypal.com.secure-verify.top → FAKE), TLS 1.3 / post-quantum.
3. Fun part: browsers hide TLS details from extensions, so a zero-dependency Cloudflare Worker does raw TLS 1.3 handshakes and parses X.509 itself. Self-hostable.
4. Open source (MIT): github.com/jiangmuran/sitepassport

## 投稿与收录（中文社区带 Star 最有效的几个）

- **HelloGitHub 月刊**：在 `521xueweihan/HelloGitHub` 仓库提 issue 自荐，按模板写一句话介绍和亮点
- **阮一峰《科技爱好者周刊》**：在 `ruanyf/weekly` 仓库提 issue 投稿“工具 / 资源”
- **少数派 Matrix**：投稿长文
- **掘金**：发技术文，并加话题标签

## awesome 列表（提 PR）

提交前先确认列表仍在维护、格式要求，以及是否接受新项目；每个 PR 只加一行，并严格放到正确的分类。

- `pluja/awesome-privacy` 等隐私类列表：浏览器扩展 / 安全分类
- 各类 `awesome-chrome-extensions`、`awesome-browser-extensions` 列表：安全分类
- `awesome-cloudflare` 类列表：Workers 项目分类
- `awesome-selfhosted`：注意它要求项目有一定成熟度，可以等 Star 多一些、发过几个版本后再提

## Product Hunt（上架之后）

- **Tagline:** *A passport for every website: know who you're talking to*
- 准备 4–6 张图（直接用 `store/screenshots/en/*.png`）和一张缩略图（`store/images/icon-128.png`）
- Maker 首评：讲清做这个的原因，加上隐私承诺和“欢迎自部署”

## 产品里的 Star 引导（已经做在扩展里）

用户检查过 15 个以上的网站后，报告页底部会出现一张小卡片：“觉得有用？在 GitHub 点个 Star”。只出现一次，可以关掉，关掉后不再出现。设置页的“关于”里也有固定入口。这符合 Chrome 应用商店政策：不弹窗、不打断、不和功能挂钩。
