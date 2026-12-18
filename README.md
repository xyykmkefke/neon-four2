# NEON FOUR2 · 霓虹四二

> **已封存（2026-12-18）**：本仓库不再维护、不接受功能改动；内容保留供查阅与复用。封存原因与复用提示见 [STATUS.md](STATUS.md)；解封须先在工作区 `TODO.md` 封存登记表登记原因。

> Use **exactly four `2`s** to build the number on screen. Single file, zero dependencies, zero network calls.
> 用**恰好四个 `2`** 造出屏幕上的目标数。单文件、零依赖、零网络请求。

## 玩法 / How to play

屏幕给出一个目标数（0 / 1 / 2 / 3 / 4 / 5 / 6 / 7 / 8 / 9 / 10 / 12 / 14 / 16 / 18 / 111），
在输入框里写一个表达式，使它**恰好用到四个 `2`**，且计算结果等于目标。按 Enter 或点「检验」。
「提示」会显示一个可行解；「换一题」随机换目标（不会连续出同一题）。连胜、最佳连胜、已解数保存在浏览器本地（已解数按答对次数累计，同一题在同一轮重复提交只计一次、换题后可再次计入；多标签页按 best/solved 取较大值合并，其他标签页执行 `localStorage.clear()`/删除记录会同步清零；当前页手动清空存储需刷新页面）；若浏览器拒绝本地存储，会提示且本局进度不会保存。

可用字符：

```
2   +   -   *   /   ^   !   (   )   .   空格   制表符
```

- 数字可拼接：`22`、`222`、`2.2`、`.2`
- `^` 幂，右结合：`2^2^2 = 16`
- `!` 阶乘（后缀，仅接受 0–20 的整数）：`(2+2/2)! = 6`；与整数相差不超过 `1e-9 × max(1, |值|)` 的浮点残差按该整数处理
- 一元负号优先级低于幂：`-2^2 = -4`
- 除零、多余符号、非法字符、非有限结果都会被明确拒绝
- 结果与目标相差不超过 `1e-9 × max(1, |结果|, |目标|)` 视为命中
- 另拒绝：表达式超过 256 字符、原始输入超过 4096 字符、括号/一元链/幂链各自超过 200 层（括号/幂链通常先受 256 字符与四个 2 约束；一元链可在 256 字符内触发 200 层上限）、0 的 0 次方、尾随小数点（如 `2.`）、幂结果下溢为 0、无实数结果（NaN）
- 空白只接受空格与制表符，首尾的空格/制表符会先被去掉（其他空白字符会被拒绝）

示例：`2+2+2+2 = 8` ／ `22/2-2 = 9` ／ `2^2+2-2 = 4` ／ `2/.2/2+2 = 7` ／ `222/2 = 111`

表达式求值由内置递归下降解析器完成，**不使用 `eval`**；所有回显通过 `textContent` 注入，无 XSS 面。

## 运行 / Run

优先用本地 HTTP 打开（`file://` 下部分浏览器不保存 localStorage，且同机页面会共享存储）。
在**本仓库目录**执行：

```
python -m http.server 8765 --bind 127.0.0.1
# 打开 http://127.0.0.1:8765/
```

注意：该命令会向本机暴露当前目录（含 `.git/`）；只需要页面时，可先把 `index.html` 复制到空目录再启动。

## 检验 / Verification

```
node selftest.mjs     # 确定性自测：解表自洽、代数优先级、拒绝用例、输入输出样例、状态/DOM 回归；退出码 0 = 通过
```

自测脚本直接取 `index.html` 里的真实代码运行（解析器从 `CORE` 标记、应用脚本从 `APP` 标记截取，各要求恰好出现一次；状态逻辑用最小 DOM/localStorage 桩加载），
因此测的就是线上逻辑本身；网页本体不使用 `eval`。自测会在 Node 中执行 `index.html` 的脚本——审查改动时请把 `index.html` 当可执行代码对待。自测还断言页面不发起网络请求（无外链、`meta refresh`、`fetch`/`Worker` 等）、目标、提示与结果是 `role=status` 的 `aria-live` 区域、元素 id 唯一，并比对 README 目标列表与题库一致。

## 灵感来源 / Inspiration

A Hacker News front-page item, **"Making any integer with four 2s" (2025), 54 pts**:
<https://eli.thegreenplace.net/2025/making-any-integer-with-four-2s/>

Only the mathematical puzzle *idea* is borrowed. The parser, puzzle set, visual design and all text here
are original; no code or prose was copied, so no third-party LICENSE is involved.
只借鉴谜题概念，解析器、题库、界面与文案均为原创，未复制任何第三方代码或文本。

## 归属 / Attribution

Part of the `auto-lab-d` experiment. Built by **Atlas**.
本项目为 `auto-lab-d` 系列实验产物，署名 Atlas；娱乐用途。
