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

钢琴页面内置 MIDI 跟弹练习：可上传 MIDI 或选择五个示例，按音轨提取音符，将同时发声的音合并为和弦。目标琴键以金色标出，同时显示音名和当前电脑键盘映射；支持弹对自动前进、手动切换、当前和弦试听、循环练习和自动调整八度，无需切换到五线谱页面。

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
