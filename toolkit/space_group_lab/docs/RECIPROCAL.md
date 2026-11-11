# 倒易空间：约定、来源与实现边界

本模块把既有的 `生成元 → 全部操作 → 实空间轨道` 接到 `对偶基底 → hkl → 反射条件 → 结构因子 → 衍射几何`。对称性和消光必须由当前启用生成元的闭包重新计算，不按空间群编号查一张预绘点阵。

## 对应手册范围

本轮基础范围对应 International Tables B **第二在线版（2010）**的 §1.1（倒易空间与对偶基底）、§1.2（结构因子）、§1.3（傅里叶变换基础）和 §1.4（倒易空间对称）。B 还包括结构解析、统计、Patterson、表示论、漫散射和动力学等大量内容，不能把本模块称为完整 B 卷。2023 年的 Bc 页面列出第三在线版的 early-view 章节，应与 2010 版章节号区分。[2010 目录](https://onlinelibrary.wiley.com/iucr/itc/B/contents/)、[新版入口](https://it.iucr.org/Bc/)。

## 数学约定

沿用现有列向量坐标：实空间位置为 `r = Bx`，`B` 的三列为 a、b、c。采用晶体学 **不含 2π 的倒易基底**：

\[
B^*=B^{-T},\quad B^TB^*=I,\quad
G=B^TB,\quad G^*=G^{-1},\quad
g_{hkl}=B^*h,\quad d_{hkl}^{-2}=h^TG^*h.
\]

`h = (h,k,l)^T`。直接空间平面 `h·x = n` 的法向为 `g_hkl`；相邻等相位面的间距为 `1/|g_hkl|`。非互素指标表示更高阶傅里叶分量，不应一律声称每个等相位面都包含晶格点。`000` 是直射／平均密度项，没有有限的面间距。[ITB §1.1](https://onlinelibrary.wiley.com/iucr/itc/Bb/ch1o1v0001/)、[IUCr 倒易晶格教程](https://www.iucr.org/what-we-do/education/pamphlets/reciprocal-lattice)。

对于 `x′ = Rx+t`，保持配对不变的主动对偶变换为 `h′ = R⁻ᵀh`。平移不移动倒易点，却影响相位。采用正指数的结构因子约定时：

\[
F(h)=\sum_j f_j\exp(2\pi i h^Tx_j),\qquad
F(h)=\exp(2\pi i h^Tt)F(R^Th).
\]

第二式是对称轨道求和的代数推论，不能把其中的 `Rᵀh` 与主动变换 `R⁻ᵀh` 混为一谈。实值散射因子且忽略共振散射时，`F(−h)=F(h)*`，因此 Friedel 对强度相等；一般有复数散射因子时，不应默认这一等式。[IUCr 结构因子](https://dictionary.iucr.org/Structure_factor)、[Friedel 定律](https://dictionary.iucr.org/Friedel%27s_law)。

## 系统消光与格心

令 `G_h` 是全部操作中满足 `Rᵀh=h` 的稳定子。只要其中存在一个操作满足 `h·t ∉ ℤ`，该反射就由空间群强制消光：

\[
R^Th=h,\quad h^Tt\notin\mathbb Z\ \Longrightarrow\ F(h)=0.
\]

对当前闭包逐操作检验，并返回实际操作、相位及其分类作为证据。不能只检查最初几个生成元，也不能用一次选定基元的数值 `|F|≈0` 代替系统消光判定。固定 `h` 后，操作位置相关的平移分量不影响这一判据。原点移动只改变 `F` 的整体相位，不改变消光或强度。[ITA6 §3.3.3.5](https://onlinelibrary.wiley.com/iucr/itc/Ac/ch3o3v0001/sec3o3o3o5/)。

应区分：

- **常规胞 hkl 指数网格**：以当前常规胞的 `B⁻ᵀ` 建立全部整数指标，适合与手册比较。
- **平移晶格的倒易格点**：必须对全部纯平移满足 `h·t ∈ ℤ`。例如 I 要求 `h+k+l` 为偶数；F 要求 h、k、l 同奇偶。
- **螺旋／滑移消光**：在上述格点中仍可有被完整空间群强制置零的反射，通常形成倒易行／网的条件。
- **当前基元的零点**：没有系统消光证据，但所选原子／等权点基元恰好使 F 为零。还可能有特殊 Wyckoff 位置的附加条件；不能泛化为整个空间群的普适条件。

ITB 也允许把常规胞指数网格描述为带零权重点的倒易图像；界面若采用这种表示，应保留“格心条件”标签，避免误认为螺旋／滑移会改变平移晶格本身。[ITB §1.4.4.5](https://onlinelibrary.wiley.com/iucr/itc/Bb/ch1o4v0001/sec1o4o4o5/)、[IUCr 反射条件](https://dictionary.iucr.org/Reflection_conditions)。

## 建议的视觉学习顺序

| 场景 | 交互与必要公式 | 科学含义 |
|---|---|---|
| 对偶 | 同步转动实胞／倒易基底，选择 a 与 a* 等配对 | `aᵢ·aⱼ*=δᵢⱼ`；斜晶胞不是逐轴取倒数 |
| 晶面与 hkl | 点选倒易点，实空间同时显示 `hx+ky+lz=n` 面族 | 向量方向、面间距和指标相联系 |
| 反射条件 | 分层显示格心限制、螺旋／滑移消光与允许点；增删生成元 | 由操作集合实时导出，不是空间群编号点图 |
| 相位 | 选反射，连接各原子复振幅，显示闭合／不闭合矢量多边形 | `F=Σfⱼe²πⁱʰ·ˣʲ`，模型零点与普适消光分开 |
| Ewald | 改 λ、旋转晶体，标出球面与倒易点相交 | 衍射几何条件与结构因子强度是两层约束 |

前端只需要短标签、图形与公式。长解释留在本文件、参考面板和按需提示中。Laue 对称可由倒易点群加入反演产生，但只在注明 Friedel 假设的强度视图中应用；不能把这一附加反演写回原空间群。[IUCr Laue 类](https://dictionary.iucr.org/Laue_class)。

## 强度与 Ewald 边界

等权教学模式应明确 `fⱼ=1`，此时 `I_model∝|F|²`。它不是实际 X 射线／中子衍射强度，也不包括元素散射因子随角度的变化、占位率、温度因子、极化／Lorentz 因子、吸收或多重散射。即使使用真实 CIF 坐标，等权模型仍有此限制。

令入射波矢 `s₀` 长度为 `1/λ`，弹性散射条件为：

\[
s=s_0+g,\quad |s|=|s_0|=1/\lambda,
\qquad |g+s_0|=1/\lambda.
\]

因此倒易原点置于零时，Ewald 球心在 `−s₀`，半径为 `1/λ`。球面通过原点；`|g|≤2/λ` 仅是可达范围，不能直接当作“已激发”。点落在球面上也不意味着其 F 非零。动画中的球面厚度若仅用于拾取，称为**显示容差**，不要冒充真实反射宽度。[IUCr 2021 散射与结构因子教程 §3.2](https://journals.iucr.org/j/issues/2021/02/00/in5043/)。

现有合成晶格度量没有实际长度单位，d 与 λ 必须使用相对单位；只有接入具有 Å 晶胞参数的 CIF 实例后，才可使用 Å 与 Å⁻¹。倒易坐标的点大小表示模型强度时，不能再用同一尺寸暗示几何格点大小。

## 可解析来源与检查记录

检查日期：2026-11-11。以下以官方 HTML 为主，不依赖整册大 PDF；链接到原文，不复制手册图版。

| 来源 | 本次访问观察 |
|---|---|
| [ITB 1.1 全章](https://onlinelibrary.wiley.com/iucr/itc/Bb/ch1o1v0001/) | 可读 HTML，公式图片带数学 alt 文本；用于对偶基底与度量 |
| [ITB 1.3 全章](https://onlinelibrary.wiley.com/iucr/itc/Bb/ch1o3v0001/) | 可读 HTML；用于后续傅里叶扩展，不声称当前覆盖全章算法 |
| [ITB 1.4.4.5](https://onlinelibrary.wiley.com/iucr/itc/Bb/ch1o4v0001/sec1o4o4o5/) | 可读 HTML；含实／倒易 Bravais 对应与指数条件 |
| [ITA 3.3.3.5](https://onlinelibrary.wiley.com/iucr/itc/Ac/ch3o3v0001/sec3o3o3o5/) | 可读 HTML；直接给出固定反射＋非整相位的消光判据 |
| [IUCr 倒易晶格教程](https://www.iucr.org/what-we-do/education/pamphlets/reciprocal-lattice) | 可读 HTML与独立插图 |
| [IUCr 结构因子词条](https://dictionary.iucr.org/Structure_factor) | 可读 HTML；复振幅求和与相位图 |

本次 ITB §1.2 全章请求未取到，§1.4.2 请求超时，不能据此断言所有读者都无权访问；也不能宣称已读过这些全文。HTML 同样需要核验：IUCr 个别词条含公式转录误植，关键公式以上述手册章节及矩阵恒等式交叉确认。

最低检查应覆盖对偶恒等式、非正交晶胞面间距、倒易操作配对、530 Hall 设置的消光与一般轨道复数和交叉验证、原点移动不变性、I/F／螺旋／滑移代表案例，以及允许点的基元偶然零点。科学一致性测试并不等价于完整 ITB 认证。
