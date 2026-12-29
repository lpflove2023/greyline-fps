# Greyline FPS

浏览器第一人称射击原型。纯 ES Modules + 本地 vendored three.js，**没有构建步骤、没有 `package.json`**，改完代码刷新浏览器即可生效。

## 快速开始

必须通过 HTTP 访问，`file://` 协议下模块、importmap、gltf 都会加载失败：

```sh
cd greyline-fps
python3 -m http.server 8000
```

打开 <http://localhost:8000> 即可游玩：点击画面部署（锁定鼠标），WASD 移动、左键开火、R 换弹、1/2 切枪、F 战术灯。敌人按波次刷新，清场后补给弹药。

> 入口是 `index.html`，其中包含必须保留的 importmap（见下）。

## Importmap 约定

所有入口 HTML 必须包含这段 importmap，bare import 靠它解析到本地 vendored 文件：

```html
<script type="importmap">
{"imports":{"three":"./vendor/three.module.js","three/addons/":"./vendor/jsm/"}}
</script>
```

新增/重写入口 HTML 时不要丢掉它。

## 目录结构

```
greyline-fps/
├── index.html        # 入口：加载界面、HUD、玩家控制器、波次刷怪、主循环
├── src/                # 游戏代码（ES Modules，直接加载，无打包）
│   ├── world.js        #   场景/房间/碰撞体/灯光（导出 ROOM 边界、PLAYER_START）
│   ├── weapons.js      #   武器逻辑
│   ├── weaponModels.js #   武器模型
│   ├── enemy.js        #   敌人 AI
│   ├── enemyModel.js   #   敌人模型
│   ├── effects.js      #   特效
│   ├── audio.js        #   音频（全部 WebAudio 合成，无音频素材文件）
│   ├── assets.js       #   资产加载（TEXTURE_DEFS / MODEL_IDS 清单）
│   └── utils.js        #   工具函数（clamp/rand/rayAABB 等）
├── vendor/             # 本地 vendored three.js
│   ├── three.module.js
│   └── jsm/            #   addons: GLTFLoader、EffectComposer 等
├── assets/             # 唯一静态资源（约 99MB）
│   ├── models/         #   25 个 gltf 模型（每个含 _1k.gltf + .bin + 贴图）
│   ├── textures/       #   场景贴图（1k/2k jpg，diff/nor/arm 三件套）
│   └── fonts/          #   Rajdhani、Share Tech Mono woff2
└── _inspect.html       # 资产测量工具（见下）
```

## `_inspect.html`：资产测量工具

加载全部 gltf 模型，把每个模型的尺寸 / 中心 / minY / mesh 数 / 三角面数写入 `window.__result`，用于摆位和碰撞体调参。用法：

1. 起本地服务器后打开 <http://localhost:8000/_inspect.html>
2. 在浏览器控制台执行 `copy(window.__result)` 即可拿到全部测量结果

新的模型加入 `assets/models/` 后，把名字加进 `_inspect.html` 里的 `models` 数组即可测量。

## 开发约定

- 没有测试、lint、类型检查；改动后在浏览器里实跑验证。
- 没有音频素材文件：`src/audio.js` 全部用 WebAudio 实时合成，不要指望 `assets/` 里有声音。
- three.js 是 vendored 的本地副本，不要改成 CDN 或 npm 引入。
