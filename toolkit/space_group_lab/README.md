# Symmetry Atelier · 空间群实验室

由可编辑的仿射生成元生成空间群的静态网页。没有预存的 230 套点坐标；点集始终来自 `生成元 → 闭包 → 起始点的轨道`。

## 本地运行

在仓库根目录运行：

```sh
python3 -m http.server 8765 --bind 127.0.0.1
```

打开 `http://127.0.0.1:8765/toolkit/space_group_lab/`。无构建步骤，计算和科学数据均在浏览器本地运行。在线字体加载失败会使用系统字体。也可直接打开 `index.html`。

## 交互

- **默认观察模式**：一个主画面；“选择空间群”打开目录，“图层”展开筛选与图符设置，“工作台”按需显示生成元。元素清单、操作矩阵和对照投影默认折叠；点选主图后，底部摘要可打开元素详情。倒易空间将统计与消光见证收进“反射详情”，保留消光状态和模型约定。
- **点对称 → 晶格 → 螺旋 → 滑移 → 空间群 → 群与子群**：32 点群、14 布拉维格子、操作案例与 230 空间群图谱。
- **生成工作台**：逐个启停／删除／补入生成元。元素模板包含旋转、螺旋、镜映、滑移、反演、旋转反演与平移；位置可偏离原点；可直接编辑 `{R|t}`。
- **闭包与识别**：按 Seitz 乘法计算有限商群，显示操作的生成元乘积。与数据库同基底、同原点的操作集精确比对。不能匹配不代表不是空间群，也不自动猜测变基。
- **整数平移**：`+a / +b / +c` 播放未折回的晶胞平移。这些平移属于隐含的 ℤ³，在有限代表列表中等价于恒等操作。
- **完整对称元素**：从全部操作提取轴、面、中心，包含只触及晶胞角／棱的元素。生成元、操作和元素位置分别统计；每个位置保留全部关联操作。
- **视图与分层**：手册投影、三维结构、单元素三种视图；六类元素可分别开关，Shift 点击或双击某类可单独显示。点选图符或列表可检查元素位置。
- **三维视图**：轴有方向端帽，镜面／滑移面分色分线型，反演中心为空圈。单元素模式可播放完整操作，或拆为固定轴／面上的点操作与内禀平移；保留未折回坐标。
- **正交投影**：沿 a/b/c，分别显示一般位置与对称元素；点击投影可放大。支持 SVG 导出和生成元／操作 JSON 导出。
- **排版与大小**：主图默认占据完整宽度；“图层”中可将图符与高度字号在 60%–120% 调节，默认 85%。调整的是标记尺寸，不移动实际轴、面和中心。高度按实际图符包围盒避让；测量在独立离屏 SVG 中进行，不依赖对照区是否展开。无法无碰撞放置的高度保留在悬停提示和元素详情中。平行面的胞外角标按滑移方向分组，避免不同高度的 d 滑移箭头被错误合并。
- **真实原型**：7 个有原始 CIF 支持的结构；真实原子数与一般位置轨道数分开显示。
- **倒易空间 · B**：实／倒易双视图、保度量的 hkl 截面、结构因子相位多边形与三维 Ewald 球。晶面族、倒易星、消光见证和等权强度均由当前闭包计算，停用螺旋／滑移生成元即更新。区分格心条件、系统消光和模型零点；默认相对长度单位，CIF 原型使用 Å。支持点选、拖动旋转、波长／方位调节和 SVG 导出。

## 数学约定

分数坐标为列向量，`r′ = Rr + t`。乘积 `(R₁|t₁)(R₂|t₂)` 先作用右侧操作。平移代表模常规胞的 ℤ³，格心平移仍包含在代表列表中；完整空间群还包含全部整数平移。

`R` 为整数矩阵且行列式为 ±1；添加操作时验证它保持当前晶格度量。生成闭包最多 384 个代表，超出时拒绝添加并报告原因，避免无限或异常组合拖住浏览器。自定义超胞的更大商群不在当前工作台范围。

螺旋／滑移的内禀平移由 `(I+R+…+Rⁿ⁻¹)t/n` 得出；其余平移用于确定轴／面的位置。图形使用同一套度量、几何元素和分数坐标。镜映／反演动画是分段示意，非连续刚性对称运动。

## 数据与规范覆盖

- **230 类、530 个 Hall 设置**：spglib 2.7.0 的完整操作参考，包含非冗余的计算生成元。参考操作只用于匹配与校验；视图由实时闭包生成。
- **默认设置**：唯一轴 b；有选择时优先原点 2；菱方群优先 H 轴。界面始终显示具体设置，不将默认选择说成唯一标准。
- **投影符号**：50 个共享图例覆盖旋转／螺旋／反演／反轴／复合轴、平行和倾斜轴、镜面与滑移线型。复合轴由实际元素集合决定。倾斜轴通过整数晶格平移规范到投影胞；倾斜面的局部圆形图由真实法向与晶格度量计算，每个圆有明确三维中心及高度。布局为计算排版，尚不宣称与每张 ITA 印刷图版逐符号、逐高度配对完全等同。
- **边界计数**：显示闭晶胞中的元素位置，含周期边界副本及退化接触。例如 P−1 有 27 个闭胞可见反演中心，但只有 8 个模整数平移的独立位置。有限点群模式不加入整数平移副本，−1 只显示原点的 1 个中心。
- **A1**：10 个带仿射嵌入、原点位移、t/k 分类和指数的验证示例，**不是完整 A1 极大子群数据库**。没有伪造缺失关系。
- **晶体**：7 个 AFLOW 原型 CIF；晶格参数属于对应来源原型，不宣称通用的室温测量值。
- **用户手册**：对照了所提供 33 页 ITA6 示例中的 #26 与 #230；未把示例当作全册。

详见 [REFERENCES.md](REFERENCES.md)、[data/PROVENANCE.md](data/PROVENANCE.md) 与 [spglib 许可证](data/SPGLIB-LICENSE.txt)。

## 验证

使用 Node.js（无需安装项目依赖）：

```sh
node toolkit/space_group_lab/scripts/validate-data.cjs
node toolkit/space_group_lab/tests/core.test.cjs
node toolkit/space_group_lab/tests/generation.test.cjs
node toolkit/space_group_lab/tests/learning.test.cjs
node toolkit/space_group_lab/tests/projection-symbols.test.cjs
node toolkit/space_group_lab/tests/element-inventory.test.cjs
node toolkit/space_group_lab/tests/element-reference.test.cjs
node toolkit/space_group_lab/tests/reciprocal.test.cjs
```

覆盖全部 530 设置的闭包重建、逆元与精确乘积、晶格度量、轨道、内禀平移、几何位置、动画端点，以及生成元移除／恢复。CIF 与 Hall 操作集合逐项核对，所有子群嵌入验证包含、指数和 t/k 类型。另在独立浏览器中实测生成元增删、非法模板拦截、整数平移、230 号图、晶体切换、投影与移动布局。

## 文件

- `core/crystal.js`：仿射代数、几何、晶格度量和轨迹。
- `core/projection-symbols.js`：投影符号、复合元素、局部圆图与共享图例。
- `core/element-inventory.js`：从全操作提取完整元素；整数平移枚举具有有限边界推导，保留共轴反轴的不同中心。
- `core/reciprocal.js`、`core/reciprocal-view.js`、`reciprocal-app.js`：倒易数学、SVG 绘图和交互。530 设置共 65,720 个反射以三组一般位置轨道复数和及原点变换交叉验证；可选浏览器回归为 `tests/browser-reciprocal.test.cjs`。
- `data/space-groups.js`：生成元及独立参考操作。
- `data/learning.js`、`data/crystals/`：实例、关系与原始 CIF。
- `scripts/generate_space_groups.py`：固定版本的数据重建脚本。
- `app.js`、`index.html`、`styles.css`：交互和响应式界面。
- `layout.js`、`layout.css`：目录弹窗、工具展开、工作台与信息层级；保持科学计算和所有控件 ID 不变。

## 更易解析的学习资料

优先使用 [IUCr 图案教程](https://www.iucr.org/what-we-do/education/pamphlets/space-group-patterns) 的 HTML，以及 [矩阵与晶体学对称](https://www.iucr.org/what-we-do/education/pamphlets/matrices-mappings-and-crystallographic-symmetry) 的 §3.5 和 §5.2。[Bilbao MATRIX](https://cryst.ehu.es/cryst/help/mat.html) 描述操作到元素的几何分解，[GENPOS XML 说明](https://www.cryst.ehu.es/html/cryst/xml/gen.html) 提供机器可读入口，[Gemmi](https://gemmi.readthedocs.io/en/latest/symmetry.html#groups-of-operations) 有可执行的 Hall 生成元／闭包示例。完整 ITA 章节的访问权限应单独核实。

项目随个人主页的 `web_v1.0` 分支由 GitHub Pages 发布，入口为 [空间群实验室](https://youngsimpleboy.github.io/toolkit/space_group_lab/)，也可从“关于”页的“妙妙工具”进入。

B 卷本轮覆盖对偶、结构因子、反射条件与衍射几何基础；并非完整 B 卷，也不把等散射点模型当作实验衍射强度。可解析的官方章节、公式和实现边界见 [docs/RECIPROCAL.md](docs/RECIPROCAL.md)。实空间已有复杂图符的局部叠合仍需继续排版核对，本次未声称全部消除。
