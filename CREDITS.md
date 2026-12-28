# 形象与素材来源

> **设定来源　[小红书 @未腐化UNROT](https://www.xiaohongshu.com/user/profile/6a6cf85d0000000013032000) 老师**　·　小红书号 63607466100
>
> 小鱼机的角色设定、原画和 3D 模型均来自未腐化 UNROT 老师。**本插件已获老师认可，老师同意将原画、角色台词和原版 VRM 模型随本插件一同发布。** 本次许可仅限本插件，原角色包台词署名 DeepSeek。

[前往老师的小红书主页](https://www.xiaohongshu.com/user/profile/6a6cf85d0000000013032000)　·　[举牌原画](https://www.xiaohongshu.com/user/profile/6a6cf85d0000000013032000/6b2605e6000000002903e9d9)　·　[小鱼机跑到桌面上了！](https://www.xiaohongshu.com/user/profile/6a6cf85d0000000013032000/6b21ef59000000002501e357)

## 桌宠软件

| 软件 | 与小鱼机的关系 |
| --- | --- |
| [BUG Clicker](https://github.com/BUG-INVADE/Bug-Clicker-download) · BUG-INVADE | 用来打开 2D 角色包（.cvclk），查看角色互动并取得原始台词。 |
| [MateEngine](https://github.com/shinyflvre/Mate-Engine) · Shinyflvres | 3D 桌宠演示所用软件，供参考 VRM 角色的散步、坐姿与互动表现。 |

两款软件均未随本插件分发，使用时无需安装。角色设定、原画与模型的署名见本页顶部。

## 角色与原画

- **未腐化 UNROT** 的小鱼机原画和模型。2D 使用桌宠 PSD 中 11 个图层。3D 使用内置的 v0.3 VRM 原文件 assets/character.vrm。assets/mini-frame.png 是同一模型在思考栏里的第一帧缓存，供刚打开窗口时显示。
- 角色台词从角色文件经 BUG Clicker 正常导入后取得。25 条原台词按角色包标注署名 DeepSeek。思考栏按顺序显示角色文件已有的句子。
- `assets/tide.png` 来自《鱼尾.png》。按相连轮廓和背景色建立透明蒙版，保留人物、长发和尾鳍。1500 × 1000 像素的 RGB 逐项与原图核对，差异为零。未使用生成图片。
- 插件沿发束轮廓分列显示余额、表情、今日用量和峰谷时段。发梢的明暗由浏览器样式呈现，保留原图透明边缘。安装包没有远程脚本、账号余额、API 密钥或聊天记录。

- 举牌图 `assets/board.png` 来自《小鱼机展示.jpg》。使用手工轮廓蒙版并等比缩小为 1150 × 1500，纸上的实时文字由插件排版。

- `assets/ponder.png` 来自未腐化 UNROT 的「正在思考…」原图。仅处理外围白底和边缘透明度、裁掉留白，保留手绘气泡、文字与连接圆点。静图镜像时，原画中的文字区域单独保持可读方向。

## 静图与表情

全部来自小鱼机图片目录。对原画使用路径、连通区域及透明度蒙版，按比例缩小。纯色小鱼和鱼娃娃的发色与底色相同，头发外边沿依据原有高光、线条和肩部走向手工取舍。保留原图已有裁边，没有用生成工具补画。鱼尾右侧发束的小缝已透明处理，举牌指缝也已修整。

| 本地图名 | 插件内文件 |
| --- | --- |
| 托腮·有泡 | ponder.png |
| 托腮·无泡及思考时的字泡 | ponder-pet.png、ponder-cloud.png |
| 思考表情（仅裁切人物） | ponder-face.png |
| 小鱼机展示 | board.png |
| 鱼娃娃、纯色小鱼 | doll.png、solid.png、solid-icon.png |
| 点头、点赞、耶、纳尼 | nod.png、like.png、yay.png、what.png |
| 我接住你了、限额了 | catch.png、limit.png |
| 小鱼机tag2、立绘1 | tag.png、stand.png |
| ai的专业性显现出来了、26圣诞快乐 | expert.png、xmas.png |

## 余额气泡的素材

默认的「原画」气泡取自未腐化 UNROT 的「正在思考…」。`assets/thought-frame.png` 清除框内文字，`assets/thought-dot.png` 保留连接圆点。余额、对话和思考表情都沿用原画外轮廓，通过调节内侧白底与外轮廓的间距改变线宽，外框位置和尺寸保持不变。人物层和字泡层可以按原位逐像素叠回完整原画。

| 样式 | 现成素材 | 本地处理 |
| --- | --- | --- |
| 晴空 | Bootstrap Icons [Chat square fill](https://icons.getbootstrap.com/icons/chat-square-fill/) | `assets/clear.svg` 分开缩放气泡和下方尖角，按小鱼位置对齐 |
| 夜航 | Bootstrap Icons [Chat fill](https://icons.getbootstrap.com/icons/chat-fill/) | `assets/night.svg` 调整画布，使用深蓝底 |
| 手绘 | qubodup · [Rounded hand drawn speech bubble left](https://openclipart.org/detail/355112/rounded-hand-drawn-speech-bubble-left) · [Openclipart CC0](https://openclipart.org/share) | `assets/ink.svg` 裁去留白，描边调成深蓝 |
| 云朵 | [Blank Speech Bubble](https://www.clipsafari.com/clips/o38593-blank-speech-bubble) · ClipSafari CC0 | `assets/cloud.svg` 移除原阴影，调整画布与颜色 |

两款 Bootstrap Icons 随附 [MIT 许可原文](assets/Bootstrap-LICENSE.txt)。四份图形都允许非等比显示，由插件本地排版，运行时不下载远程素材。

## 已有的录音素材

两条录音来自 Freesound，原页面标明 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)。只裁取单次响声，转码后随包离线播放。没有合成音效或加入音乐。

| 文件 | 原作及署名 | 片段 |
| --- | --- | --- |
| `assets/squeeze.mp3` | [Rubber-Duck_Squeezes.wav](https://freesound.org/people/LamaMakesMusic/sounds/403507/) · LamaMakesMusic | 2.647–2.958 秒 |
| `assets/finish.mp3` | [Glass Ding.flac](https://freesound.org/people/qubodup/sounds/189318/) · qubodup | 0.262–1.722 秒 |

形象、原画和模型归未腐化 UNROT，原角色包台词署名 DeepSeek。发布者已确认取得本次插件连同原版 VRM 的另行分发许可，原文件与元数据保持不变。许可限于本次插件，不能据此推定可单独提取、修改、商用或另行发布素材。请保留署名，只用于非商业 DeepSeek 拟人二创，不用于敏感内容或直播。
