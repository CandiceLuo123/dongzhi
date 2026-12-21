# 冬至 · 今夜最长

> 今晚，夜很长。进来坐会儿，读一封信，吃一碗热的，给惦记的人留一盏灯，听一首原创小曲《夜归》。

一个安静、温暖的冬至问候页面：从冬夜窗外的一盏灯，走到信笺、热食，再到雪夜里为惦记的人点亮的村庄。

- **在线地址**：https://candiceluo123.github.io/dongzhi/
- **给某个人的专属链接**：`https://candiceluo123.github.io/dongzhi/?to=妈妈`（把 `妈妈` 换成 TA 的称呼即可）
- **源码仓库**：https://github.com/Candiceluo123/dongzhi

![冬至 · 今夜最长 封面](public/og-cover.jpg)

## 页面里有什么

| 段落 | 内容与交互 |
| --- | --- |
| **夜 · 开场** | 拱窗、雪檐、梅花、汤圆、窗台上的猫、垂挂的纸灯笼和飘雪。点「点亮灯，进屋坐坐」会点亮窗灯、淡入原创音乐《夜归》，并平滑滚到信笺；也可以点「直接看信」，不强制播放音乐。 |
| **01 · 一封信** | 写在米色纸上的冬至来信，左侧是「见字如面」与朱砂印。所有正文都是纯 HTML 文本，可被选择、朗读和搜索引擎读取。 |
| **02 · 今晚吃什么** | 「一碗汤圆 / 一盘饺子」切换：俯视手绘 SVG 餐垫、瓷碗或瓷盘、筷子与梅花会交替换场，配文也随之改变。 |
| **03 · 留一盏灯** | 写下称呼（或点「妈妈 / 外婆 / 自己」快捷填入）为一盏灯命名；提交后生成一张祝福卡，同时雪夜小村庄里的一扇扇窗依次亮起。卡片上只显示祝福语、不直接露出网址；点「复制祝福语」或「直接分享」时，专属链接会一起带上，也支持在兼容设备上调用系统分享。 |
| **音乐播放器** | 右下角常驻小胶囊：播放 / 暂停、状态提示与跳动均衡器。右下角按钮同时也是音频出错时的重试入口。 |
| **页脚** | 「今夜最长，此后渐长。」＋ 年份、原创音乐说明与回到顶部。 |

### 专属链接 `?to=`

- 打开 `/?to=妈妈`（或任何人名）时，页面会自动进入「给妈妈留了灯」的状态：标题、开场文案、信件称呼、卡片与村庄窗灯、灯牌都会随之变化。
- 点灯后地址栏会用 `history.replaceState` 更新为 `?to=...`，方便直接复制分享，或刷新后保留。
- 称呼会去掉首尾空格、合并连续空白并限制为 12 个字符，始终以纯文本写入页面（`textContent`），不会解析为 HTML。
- 收件人打开链接时**不会自动播放音乐**，保留浏览器的用户手势策略，把播放的主动权留给 TA。
- 「换一个人，再点一盏」会清除专属状态并回到通用页面。

### 音乐《夜归》

- 原创曲目，约 2 分 17 秒，D 大调，63 BPM，结构为「前奏 4 小节 + A 8 + B 8 + A' 8 + 尾声 8」，共 36 小节。
- 完全由 `scripts/make_music.py` 用数学合成生成，没有使用任何采样或第三方歌曲：毛毡钢琴（非谐泛音叠加、轻微失谐、柔和槌击声）、暖色合成铺底、低音、钢片琴式高音点缀、大厅卷积混响与极轻的冬夜空气底噪。
- 输出 `public/audio/yegui.mp3`（160 kbps）。首次点灯后音量在约 2.4 秒内淡入到 62%，播放器可随时暂停 / 继续；支持 `Media Session` 的设备会在系统媒体面板显示曲目信息。
- 重新生成：`python scripts/make_music.py`（依赖见 `scripts/requirements.txt`）。

### 字体（全部自托管，无任何外部请求）

| 字体 | 用途 | 作者 / 许可 |
| --- | --- | --- |
| **Noto Serif SC**（可变字重） | 标题、重点句、界面 | Google / SIL Open Font License 1.1 |
| **LXGW WenKai 霞鹜文楷** | 信件正文、旁白 | LXGW / SIL Open Font License 1.1 |
| **Ma Shan Zheng 马善政毛笔楷书** | 「见字如面」「冬至安康」、印章 | Ma ShanZheng / SIL Open Font License 1.1 |
| **Cormorant Garamond**（可变字重） | 章节序号等拉丁小字 | Christian Thalmann / SIL Open Font License 1.1 |

字体按页面实际用字做了子集化，四个 WOFF2 合计约 230 KB。子集不包含的生僻人名会自然回退到系统字体（宋体 / 楷体）。许可证全文随站点发布在 `public/licenses/`，构建后位于 `docs/licenses/`。重新生成子集：`python scripts/subset_fonts.py`（源字体放在 `.cache/`，来源见脚本说明）。

## 体验与技术细节

- **零运行时依赖**：原生 HTML / CSS / ES Modules，由 Vite 打包；没有框架、CDN、统计脚本或外部字体请求。所有图标和插画（拱窗、猫、灯笼、汤圆、饺子、雪村）都是手写内联 SVG。
- **画面**：墨蓝冬夜 `#0b1521` + 琥珀灯光 `#f4b66b` + 米色纸笺 `#f3e9d7` + 朱砂 `#b84830`；细颗粒纸纹、两层 Canvas 飘雪（DPR 适配、离屏与后台标签页自动暂停）与确定性星空。
- **动效**：滚动渐显、蒸汽、灯笼与灯牌轻摆、烟囱炊烟、汤圆 / 饺子交叉换场；全部在 `prefers-reduced-motion: reduce` 下降级为静态画面，并跳过平滑滚动与音量淡入。
- **无障碍**：语义化标题层级、跳转链接、可见的 `:focus-visible` 焦点环、`aria-live` 状态播报、表单错误 `role="alert"`、切换按钮 `aria-pressed`、SVG 标题与说明、播放器 `aria-pressed` 与动态标签。
- **性能**：页面 HTML 约 56 KB（gzip ~14 KB）、JS 约 16 KB（gzip ~7 KB）、CSS 约 39 KB（gzip ~10 KB）、字体 ~230 KB、音频约 2.6 MB；图片为零（除 OG 封面和 favicon）。
- **部署**：`vite.config.js` 设置 `base: './'`、`build.outDir: 'docs'`，因此构建产物里的资源全部是相对路径，可直接放在 GitHub Pages 的项目子路径 `/dongzhi/` 下。

## 本地运行与修改

```bash
npm install
npm run dev       # http://127.0.0.1:5173/
npm run build     # 生成到 docs/
npm run preview   # http://127.0.0.1:4173/
```

修改文案或样式时：

1. 文案例在 `index.html`，交互与动态文案在 `src/main.js`。**如果新增了中文用字**，请重新运行 `python scripts/subset_fonts.py`，否则新字会回退到系统字体。
2. 样式按层次拆在 `src/css/base.css`（变量、首屏、播放器）、`paper.css`（信与食物）、`night.css`（点灯与页脚）、`responsive.css`（断点与减动效），入口是 `src/style.css`。
3. 改完执行 `npm run build` 更新 `docs/`，提交并推送到 `main` 分支即可更新线上站点（GitHub Pages 来源设置为 `main` 分支的 `/docs` 目录）。

### 定制清单

- **换称呼 / 分享文案**：`src/main.js` 里的 `COPY`、`shareIntro`、`buildDisplayMessage`（卡片上显示的文字）与 `buildShareMessage`（复制/分享时带链接的完整文字）。
- **换音乐**：替换 `public/audio/yegui.mp3` 并重新构建，或改 `scripts/make_music.py` 重新合成。
- **改为自定义域名或用户主页**：若部署在域名根路径，可把 `vite.config.js` 的 `base` 改为 `'/'`，并更新 `index.html` 里 `og:image` 等绝对地址（以及 `src/main.js` 中 Media Session 封面路径若需固定）。
- **去掉播放器**：删除 `index.html` 中 `.player` 与 `<audio>` 节点，并移除 `src/main.js` 的音乐部分；其余功能不受影响。

## 目录

```
index.html              页面结构、文案与内联 SVG 插画
src/
  main.js               个性化、点灯、复制分享、餐食切换、播放器
  snow.js               飘雪 Canvas 引擎与星空生成
  style.css             字体声明与样式入口
  css/                  分层样式
public/
  audio/yegui.mp3       原创音乐《夜归》
  fonts/                四个子集化字体（WOFF2）
  licenses/             字体 OFL 许可全文
  favicon.svg           站点图标
  og-cover.jpg          1200×630 分享封面
scripts/
  make_music.py         音乐合成与母带、编码脚本
  subset_fonts.py       字体子集化脚本
  requirements.txt      仅重新生成素材时需要的 Python 依赖
  e2e_check.mjs         可选的浏览器端交互自检脚本
docs/                   GitHub Pages 发布目录（npm run build 的结果）
```

## 说明

- 页面不收集、不上传任何数据，没有后端、Cookie 或第三方请求；称呼只存在于当前地址栏、页面 DOM 与剪贴板中。
- 背景音乐及页面文案均为本项目原创；字体依据 SIL OFL 1.1 使用，许可与版权声明见 `public/licenses/`。
