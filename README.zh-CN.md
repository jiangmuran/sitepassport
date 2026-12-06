<p align="center">
  <img src="brand/logo.png" alt="SitePassport 网站护照" width="420">
</p>

<p align="center"><b>信任一个网站之前，先查验它的护照。</b><br>
TLS 评级、证书、服务器所在地、域名年龄、钓鱼风险，一键看清。</p>

<p align="center">
  <a href="#安装">安装</a> ·
  <a href="docs/SELF_HOSTING.md">自部署</a> ·
  <a href="PRIVACY.md">隐私</a> ·
  <a href="docs/API.md">API</a> ·
  <a href="README.md">English</a>
</p>

<p align="center">
  <img src="store/images/promo-marquee-1400x560-zh.png" alt="网站护照" width="100%">
</p>

## 为什么做这个

浏览器的小锁只能说明连接加密了。它不会告诉你这个网站**三天前才注册**，不会告诉你地址里的“а”其实是西里尔字母、专门用来冒充你的银行，也不会告诉你服务器在一个你意想不到的地方。

网站护照给每个网站发一本**护照**：

| 护照字段 | 对你意味着什么 |
|---|---|
| **服务器所在地** | 你实际连到的服务器在哪个国家、哪个城市 |
| **运营方** | 云服务、CDN、机房还是家用宽带：阿里云、AWS、Cloudflare…… |
| **注册于** | 域名年龄。新注册的域名是钓鱼网站的头号特征 |
| **连接** | TLS 1.3 / 1.2、前向保密、**后量子**密钥交换 |
| **证书签发机构 / 到期** | 谁为这个网站担保，担保到什么时候 |
| **印章** | 综合 60 多项被动检查得出的 A+ 到 F 评级 |

## 功能

- **每个网站都有工具栏结论**：图标本身变成绿、黄或红色，角标显示 `1.3`、`NEW`、`HTTP` 或 `IDN!`。
- **钓鱼预警**：域名注册不到 30 天，或者地址混用了形近字符（punycode 同形攻击）时弹出通知。仿冒检测在本地完成，不需要服务器。
- **完整安全报告**，覆盖这些检查：
  - TLS 各版本与弱套件、后量子支持
  - 证书链与证书透明度
  - HSTS、CSP 等安全头和 Cookie
  - CAA、DNSSEC、ECH
  - SPF、DMARC
  - RDAP/WHOIS
  - 服务器网络归属
- **DNS 劫持检测（可选）**：对比浏览器实际连接的 IP 和公共 DNS 的解析结果。
- **分享与徽章**：下载护照分享卡片，或者在 README 里嵌入实时评级徽章。
- **右键任意链接 →“用网站护照检查这个链接”**。
- **隐私优先**：只发送域名，从不发送网址、网页内容或 Cookie。可以设置排除列表，内网地址永远不检测。
- **官方服务器免费用，也能自部署**：在设置里一键切换到自己的 Cloudflare Worker。
- **中英双语**、浅色/深色主题、快捷键 <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>P</kbd>。

<p align="center">
  <img src="store/screenshots/zh/1.png" width="49%"> <img src="store/screenshots/zh/2.png" width="49%">
  <img src="store/screenshots/zh/3.png" width="49%"> <img src="store/screenshots/zh/5.png" width="49%">
</p>

## 安装

- **Chrome 应用商店**：即将上架。
- **从源码安装**：下载本仓库，打开 `chrome://extensions`，开启“开发者模式”，点“加载已解压的扩展程序”，选择 `extension/` 文件夹。

支持 Chrome、Edge、Brave、Arc 等 Chromium 内核浏览器（116 及以上）。

## 工作原理

浏览器不允许扩展读取 TLS 细节，所以测量交给一个小服务器（Cloudflare Worker）。它在零依赖的 Worker 里完成这些事：
- 自己构造 TLS ClientHello
- 推导 TLS 1.3 握手密钥来读取证书
- 自己解析 X.509
- 通过 DNS over HTTPS 查询记录

所有检查都是**被动的**：TLS 握手、单次 `GET` 请求和 DNS 查询。接口说明见 [docs/API.md](docs/API.md)。

## 自部署

```sh
cd server && npm install && npx wrangler deploy
npx wrangler secret put AUTH_TOKEN      # 可选：设为私有
```
然后在扩展的“设置 → 检测服务器 → 自部署”里填入地址，点“测试连接”。完整指南见 [docs/SELF_HOSTING.md](docs/SELF_HOSTING.md)（也可以不用命令行，把打包好的单文件直接粘贴到 Cloudflare 控制台）。

## 从 TLS 1.3 Warn 3.x 升级

4.0 是一次全面重构，主要变化：
- 新的服务端 API（`/v1/*`）
- 不再强制要求令牌：支持公开模式，也可以设置私有令牌
- 检测结果改为语言无关的代码，扩展负责翻译

旧版 Worker 不兼容。如果你在用自部署，请重新部署 `server/`。

## 限制

- **托管在 Cloudflare 的网站**：Worker 无法直接和 Cloudflare 自己的网络做 TLS 握手。这类网站按 Cloudflare 默认配置显示为 TLS 1.3，并标注“未实测”。其他检查照常进行。
- **经过 CDN 的网站**：看到的是 CDN 节点的位置，不是源站。
- **城市级定位有误差**，云和 CDN 的 IP 尤其明显。

## 参与贡献

欢迎提 issue 和 PR，尤其欢迎新语言翻译和新的检查项。见 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 许可

[MIT](LICENSE)
