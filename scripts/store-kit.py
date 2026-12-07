# Build dist/sitepassport-chrome-store-kit.zip: upload package + copy-paste text + store images.
# Usage: npm run package && python3 scripts/store-kit.py
import re, shutil, zipfile, pathlib
R = pathlib.Path(__file__).resolve().parent.parent
out = R / "dist" / "store-kit"
if out.exists(): shutil.rmtree(out)
(out / "text").mkdir(parents=True)

def section(md, start):
    s = md.split(start, 1)[1]
    s = s.split("\n## ", 1)[0]
    return s.strip() + "\n"
en = (R/"store/listing.en.md").read_text()
zh = (R/"store/listing.zh_CN.md").read_text()

T = {}
T["01-name.txt"] = "English: SitePassport — Website Security Check\n中文: 网站护照 SitePassport — 网站安全检查\n\n（名称和简短描述来自扩展包里的 manifest，上传 zip 后自动出现，后台不能改。这里仅供核对。）\n"
T["02-summary-en.txt"] = "Check any website's ID before you trust it: TLS grade, certificate, server location, domain age and phishing red flags.\n"
T["02-summary-zh.txt"] = "信任一个网站之前，先查验它的“护照”：TLS 评级、证书、服务器所在地、域名年龄和钓鱼风险，一眼看清。\n"
T["03-description-en.txt"] = section(en, "## Detailed description")
T["03-description-zh.txt"] = section(zh, "## 详细描述")
T["04-single-purpose.txt"] = 'SitePassport shows the security "passport" of the website in the current tab: its TLS/certificate status, server location and operator, domain age, and phishing warning signs. That information appears as a toolbar verdict, a popup and a full report.\n'
perms = {
 "storage": "Saves the user's settings, the list of excluded sites, recent check history and cached results on the device.",
 "tabs": "Reads the hostname of the active tab so the toolbar icon can show that site's verdict, and opens the full report in a new tab. No page content is read.",
 "notifications": "Optional alerts when the user visits a brand-new domain, a look-alike address or an unencrypted page, or when a watched site changes. Each alert type can be turned off in Settings.",
 "contextMenus": 'Adds "Check this link with SitePassport" to the right-click menu for links.',
 "favicon": 'Shows the site\'s own favicon as the "photo" on its passport card.',
 "alarms": "Re-checks the sites the user chose to watch about once a day, so certificate expiry or a sudden change can be flagged.",
 "webRequest (optional)": "Only requested at runtime when the user turns on \"Compare with the IP your browser really used\". It reads the server IP of top-level page loads to detect DNS tampering. Request and response bodies are never read.",
 "Host permission <all_urls> (optional)": "Required by the optional webRequest feature above, for the same opt-in purpose. Not requested at install.",
}
T["05-permissions.txt"] = "".join(f"【{k}】\n{v}\n\n" for k, v in perms.items()) + "【Are you using remote code? / 是否使用远程代码】\nNo, I am not using remote code.\n（选“否”。所有代码都在扩展包里，扩展只从检测服务器获取 JSON 数据。）\n"
T["06-data-usage.txt"] = """勾选项（What user data do you plan to collect）：
  [x] Web history（网络记录）—— 只勾这一项
  其余全部不勾：Personally identifiable information, Health, Financial, Authentication, Personal communications, Location, User activity, Website content 都不勾。

如果有说明框，填：
Only the hostname (for example example.com) of a site being checked is sent to the check server, which is the official SitePassport server or one the user hosts. It is used solely to perform that site's security checks. Full URLs, paths, page content, cookies and form data are never collected. Data is not sold, not used for advertising, and not used for creditworthiness or lending.

下面三项声明全部勾选：
  [x] I do not sell or transfer user data to third parties, outside of the approved use cases
  [x] I do not use or transfer user data for purposes that are unrelated to my item's single purpose
  [x] I do not use or transfer user data to determine creditworthiness or for lending purposes

Privacy policy URL（隐私政策网址）:
https://github.com/jiangmuran/sitepassport/blob/main/PRIVACY.md
"""
T["07-test-instructions.txt"] = "No account or login is needed. After installing, open any website (for example https://github.com) and click the toolbar icon: the popup shows the site's passport, and \"Full report\" opens the complete check. To see warnings, visit https://expired.badssl.com (expired certificate) or http://http.badssl.com (no encryption). The extension contacts only its check server, https://sitepass.extapi.muran.tech, and sends only the hostname.\n"
T["08-urls-and-settings.txt"] = """Category（类别）: Privacy & Security
Language（默认语言）: English；再添加 Chinese (Simplified) 本地化商品详情
Homepage URL（官网）: https://jiangmuran.github.io/sitepassport/
Support URL（支持）: https://github.com/jiangmuran/sitepassport/issues
Privacy policy URL: https://github.com/jiangmuran/sitepassport/blob/main/PRIVACY.md
Mature content（成人内容）: No
Distribution（分发）: Public（公开）/ All regions（所有地区）/ Free（免费）
"""
for k, v in T.items(): (out/"text"/k).write_text(v, encoding="utf-8")

img = out / "images"
for d in ["en", "zh"]: (img/d).mkdir(parents=True)
shutil.copy(R/"store/images/icon-128.png", img/"icon-128x128.png")
for d, suf in [("en", ""), ("zh", "-zh")]:
    for i in range(1, 6): shutil.copy(R/f"store/screenshots/{d}/{i}.png", img/d/f"screenshot-{i}-1280x800.png")
    shutil.copy(R/f"store/images/promo-small-440x280{suf}.png", img/d/"small-promo-tile-440x280.png")
    shutil.copy(R/f"store/images/promo-marquee-1400x560{suf}.png", img/d/"marquee-promo-tile-1400x560.png")
shutil.copy(R/"dist/sitepassport-4.1.0.zip", out/"sitepassport-4.1.0.zip")

(out/"00-先看我-填写顺序.txt").write_text("""网站护照 SitePassport · Chrome 应用商店上架材料包
====================================================

开发者后台：https://chrome.google.com/webstore/devconsole

第 1 步　上传扩展包
  点“新建项目 / New item”，上传本目录里的 sitepassport-4.1.0.zip（不要解压）。
  上传后，名称和简短描述会从扩展包里自动读出，可以和 text/01、text/02 核对。

第 2 步　商品详情 Store listing（默认语言 English）
  说明 Description ............ text/03-description-en.txt（全文复制）
  类别 Category ............... Privacy & Security
  语言 Language ............... English
  商店图标 Store icon ......... images/icon-128x128.png
  屏幕截图 Screenshots ........ images/en/screenshot-1 到 5（按顺序上传）
  小型宣传图 Small promo tile . images/en/small-promo-tile-440x280.png
  顶部宣传图 Marquee .......... images/en/marquee-promo-tile-1400x560.png
  官网 / 支持网址 ............. text/08-urls-and-settings.txt
  成人内容 .................... No

第 3 步　添加中文（简体）本地化
  在商品详情右上角的语言下拉里选 Chinese (Simplified)：
  说明 ........................ text/03-description-zh.txt
  截图 ........................ images/zh/screenshot-1 到 5
  小型宣传图 / 顶部宣传图 ..... images/zh/ 里对应的两张

第 4 步　隐私权 Privacy practices
  单一用途 Single purpose ..... text/04-single-purpose.txt
  权限理由 Permission justification：text/05-permissions.txt，每个权限一段，按名字对应填写
  远程代码 Remote code ........ No
  数据使用 Data usage ......... text/06-data-usage.txt（勾选项、三项声明和隐私政策网址都在里面）

第 5 步　测试说明（Privacy practices 或 Account 页里的 Test instructions，没有就跳过）
  text/07-test-instructions.txt

第 6 步　分发 Distribution
  公开 Public、所有地区 All regions、免费 Free

第 7 步　点“提交审核 / Submit for review”
  审核一般 1–3 个工作日。通过后告诉 Claude，替换 README 和官网里的商店链接。

Edge 加载项也能直接用这个包：同一个 zip，Edge 的商店图标用 images/icon-128x128.png 也可以，
推荐用仓库里的 store/images/logo-300.png；字段对照见 docs/PUBLISHING.md 第 3b 节。
""", encoding="utf-8")
shutil.copy(R/"store/images/logo-300.png", img/"edge-logo-300x300.png")

z = R/"dist"/"sitepassport-chrome-store-kit.zip"
if z.exists(): z.unlink()
with zipfile.ZipFile(z, "w", zipfile.ZIP_DEFLATED) as zf:
    for f in sorted(out.rglob("*")):
        if f.is_file(): zf.write(f, "sitepassport-chrome-store-kit/" + str(f.relative_to(out)))
print(z, z.stat().st_size)
