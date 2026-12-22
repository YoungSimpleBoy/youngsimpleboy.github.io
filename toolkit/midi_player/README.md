# MIDI Toolkit

三个在线 MIDI 工具。

## 页面

| 文件 | 功能 |
|------|------|
| [index.html](index.html) | 可视化播放器 — 瀑布流/钢琴卷帘实时显示 MIDI 音符，支持多音轨控制 |
| [score_demo.html](score_demo.html) | 五线谱查看器 — MIDI 转标准乐谱，支持分页浏览和跟随播放 |
| [piano.html](piano.html) | 模拟钢琴 — 37 键可弹奏键盘，支持乐器 / GM 音色与音源引擎选择、鼠标、触摸和自定义键盘映射 |

模拟钢琴与可视化播放器共用 Tone.js / FluidSynth 引擎。钢琴页面可选择常用乐器、128 种 GM 音色、鼓组，以及 Tone.js 合成器音色；支持 Arachno 和 GeneralUser 两套高质量音源。切换时会停止当前音符，加载失败会回退到基础合成器。

钢琴页面还提供独立节拍器：30–240 BPM、每小节 1–8 拍、首拍重音和独立音量，拍点指示灯跟随声音。速度、拍数和音量会保存在当前浏览器；切换乐器或引擎时继续打拍，页面隐藏或离开时自动停止，再次打开不会自动启动。

### 用电脑键盘弹奏

新用户默认使用「和弦布局」。原调下，`A S D F G H J K` 依次对应 C4 到 C5 的白键，`W E T Y U` 对应中间五个黑键。按 `A D G` 可以弹 C 大三和弦。原版布局和和弦布局分别保存键位，已有自定义映射的浏览器会沿用原版布局。

| 操作 | 弹奏时的默认键位 |
|------|------|
| 延音 | 空格，可选按住或按一下切换。点屏幕上的延音按钮也可锁定 |
| 临时升半音 | 按住 Shift 再按琴键，只影响新弹的音 |
| 整体移调 | 左右方向键，每次一个半音，范围为 −11 至 +11 |
| 切换八度 | 上下方向键，范围为 −2 至 +2 个八度 |
| 停音 | Esc 松开踏板、停止琴音和试听，保持节拍器运行 |

切换音高时，已按下的音保持原音高，松开时正常结束。琴键标签和跟弹键位按实际发声音高更新，MIDI 目标保持原曲音高。自定义映射优先于方向键快捷键。编辑 BPM 后按回车返回演奏。触屏可滑奏，用琴键下方滑块浏览其他音区。

### 练习和弦

选择「和弦入门 · C 大调 8 小节」并开始跟弹，或上传自己的 MIDI 并选择音轨。金色为目标，绿色为已弹对，红色提示错音。可以选小节循环、慢速试听、自动切换八度。判定依据是按下的音高，踏板延音不计入下一组，不对节奏或时值打分。

- **分步弹**为默认练法。逐个按对即可松手，凑齐后会听到完整和弦。
- **同时弹**需要同时按住目标音，不能多按。重复音需要松开再按。
- **一键和弦**允许用辅助键弹当前整组，也可手动弹。和弦布局默认用 `R`，原版默认用 `F`，如与自定义键位冲突以页面提示为准。单音仍需自己弹。

手动、分步和辅助完成的组数分别统计。大、小三和弦及其转位会标注名称，例如 F/C 表示以 C 为最低音的 F 大三和弦。

请通过 HTTP 服务打开页面，例如在仓库根目录运行 `python3 -m http.server 8000`，访问 `http://localhost:8000/toolkit/midi_player/piano.html`。采样和高质量音源首次加载需要联网；钢琴页面优先读取本地 SF2，若 ZIP 中仅有 Git LFS 指针，则从本仓库 `web_v1.0` 分支的 GitHub LFS media 地址下载同一音源。

## 结构

```
├── index.html / piano.html / score_demo.html
├── css/
│   ├── toolkit-shared.css   # 共享样式（变量、头部栏、底部栏、导航、主题切换）
│   ├── visualizer.css       # 可视化播放器样式
│   └── piano.css            # 模拟钢琴样式
└── js/
    ├── piano.js             # 钢琴交互逻辑
    ├── piano-practice.js    # MIDI 跟弹、和弦判定及小节试听
    ├── score_demo.js        # 五线谱渲染与播放
    ├── core/
    │   ├── midi-utils.js    # MIDI 解析工具
    │   └── metronome.js     # 独立 Web Audio 节拍器
    ├── engines/
    │   ├── audio-engine.js      # 音频引擎基类
    │   ├── tone-engine.js       # Tone.js 快速模式
    │   └── fluidsynth-engine.js # FluidSynth 高质量模式
    └── visualizer/
        └── app.js           # 可视化主程序
```

## 技术栈

- [Tone.js](https://tonejs.github.io/) — 音频合成
- [@tonejs/midi](https://github.com/Tonejs/Midi) — MIDI 文件解析
- [Verovio](https://www.verovio.org/) — MEI 乐谱渲染
- [FluidSynth](https://www.fluidsynth.org/) — 高质量音源
