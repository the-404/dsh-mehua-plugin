# DSH 梅花易数插件（@local/dsh-meihua）

把 [meihua-skill](https://github.com/the-404/meihua-skill) 转换成的 DeepSeek Harness（DSH）插件：

- 注册运行时技能 **`meihua`**（包含原 `SKILL.md` 的触发条件、工作流程、解读规范和 `references/` 参考文档）
- 注册模型可调用的工具 **`meihua_paipan`**，在 DSH 内完成梅花易数起卦（纯本地计算）
- 原 Python 算法（`scripts/meihua.py`）已 1:1 移植为 JavaScript，**不再需要 Python**，也不调用任何模型或网络

插件行 id 为 `meihua`，包名为 `@local/dsh-meihua`。

GitHub 仓库：<https://github.com/the-404/dsh-mehua-plugin>

## 使用方式

在对话中正常触发即可，例如：

- 「用 3 和 6 起卦，问近期事业走向」
- 「梅花易数，上卦 8、下卦 1，测一下这次合作」
- 「上卦 3、下卦 6、动爻 4」

Agent 会加载 `meihua` 技能（或直接根据工具描述），调用：

```json
{"shang": 3, "xia": 6, "info": "近期事业走向"}
```

工具返回结构化 JSON（与原始命令行脚本 `python3 scripts/meihua.py --shang 3 --xia 6 --info "近期事业走向"` 的输出一致），例如：

```json
{
  "询问事项": "近期事业走向",
  "起卦输入": {
    "上卦数(原始)": 3,
    "上卦数(取模8)": 3,
    "下卦数(原始)": 6,
    "下卦数(取模8)": 6,
    "动爻数(原始)": 9,
    "动爻数(取模6)": 3,
    "动爻数来源": "报数起卦自动计算：上卦数 + 下卦数 = 3 + 6 = 9"
  },
  "体用格局": "上体下用",
  "本卦": {
    "上卦": { "名称": "离", "五行": "火", "原象": "火", "二进制": "101", "体用": "体" },
    "下卦": { "名称": "坎", "五行": "水", "原象": "水", "二进制": "010", "体用": "用" },
    "卦辞": "火水未济：未济卦：事业未竟",
    "体用生克": "被克",
    "二进制": "101010"
  },
  "互卦": { "...": "略" },
  "变卦": { "...": "略" },
  "动爻位置": "第3爻（下卦）"
}
```

之后由 Agent 根据 `SKILL.md` 的解读规范做语义解读（本插件只负责生成卦盘）。

## 工具契约

工具名：`meihua_paipan`

| 参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `shang` | integer | 是 | 上卦数；任意整数，按 `% 8` 取模（负数按数学取模：`-3 % 8 = 5`） |
| `xia` | integer | 是 | 下卦数；任意整数，按 `% 8` 取模 |
| `dong` | integer | 否 | 动爻数；省略时按 `(shang + xia) % 6` 自动计算，显式给出时按 `% 6` 取模，0 记为 6 |
| `info` | string | 否 | 询问事项，仅原样记录到输出；超过 500 个 Unicode 码点会截断 |

- 输入必须是安全整数（`±9007199254740991` 以内）；`shang + xia` 也必须在安全整数范围内。
- 显式给出 `dong` 时输出没有 `动爻数来源` 字段；自动计算时该字段为 `报数起卦自动计算：上卦数 + 下卦数 = a + b = sum`。
- 输出字段：`询问事项`、`起卦输入`、`体用格局`、`本卦`、`互卦`、`变卦`、`动爻位置`；每个卦含 `上卦`、`下卦`、`卦辞`、`体用生克`、`二进制`。字段含义见 `skill/references/output-fields.md`。
- 工具声明 `host: 'independent'`（纯计算，不依赖执行主机），可并发调用；输入不合法时抛出带中文说明的错误，由 DSH 作为工具错误返回。

## 技能注册

- 技能名：`meihua`（`source: 'bundled'`，`provider: 'dsh-meihua'`）
- 技能正文来自 `skill/SKILL.md`（去掉 frontmatter 后注册为 `content`）
- 资源目录：`skill/`，技能加载结果会提示 Agent 以该目录为基准读取 `references/qigua.md`、`references/output-fields.md`、`references/wuhang-bagua.md`
- 插件做两层注册：先在宿主全局层注册运行时技能，再为每个现有 Agent（`agents.list()`）和之后新建的 Agent（`agent/created`）在 Agent 自身作用域内注册同名技能。
- Web profile 中，本地文件系统技能 provider 挂载在每个 Agent preset 的 standing composition 内（预设作用域），同名的用户技能 `~/.agents/skills/meihua` 位于该层，会遮住单纯的宿主全局运行时技能。Agent 自身作用域比预设作用域更近，所以在每个 Agent 作用域内再注册一次后，Agent 实际加载的是本插件的 `skill/SKILL.md`。实测 `skill({name: "meihua"})` 的 Base directory 已指向本插件 `skill/` 目录，旧 `~/.agents/skills/meihua` 不再被选中。
- 因此不需要删除 `~/.agents/skills/meihua`；如果以后想用回自己的同名技能，禁用或移除本插件即可（或修改本插件技能名）。
- 若 profile 没有 `skills` 服务，插件仍会注册工具，只是不注册技能；没有 `agents` 服务时只做全局注册。

## 与原始 meihua-skill 的对应关系

| 原始 | 插件中 |
|---|---|
| `scripts/meihua.py`（Python） | `src/data.js` + `src/meihua.js`（JavaScript 移植，输出一致） |
| `SKILL.md` | `skill/SKILL.md`：触发条件和解读规范保留，步骤 2 从「运行脚本」改为「调用 `meihua_paipan` 工具」 |
| `references/*.md` | `skill/references/*.md`：仅把 `scripts/meihua.py` / 命令行参数说明改为工具及参数说明 |
| 命令行 `--shang/--xia/--dong/--info/--indent` | 工具参数 `shang/xia/dong/info`；`--indent` 不再需要（工具渲染时固定输出 2 空格缩进的 JSON） |
| 外部安装到 `~/.agents/skills/meihua` | DSH 插件注册运行时技能，随插件启用/禁用 |

行为一致性（由测试覆盖）：

- 体用生克方向（体→用）与原始注释、`references/wuhang-bagua.md` 一致
- 动爻默认用原始 `shang + xia` 再 `% 6`，不是取模 8 之后相加
- 互卦取本卦第 2、3、4、5 爻；变卦翻转动爻
- 负数按 Python 的数学取模规则处理（`-3 % 8 = 5`）
- 未传 `dong` 时附加 `动爻数来源`；显式传 `dong` 时不附加
- `info` 超过 500 个 Unicode 码点截断
- 64 卦卦辞表、八卦数据、五行生克表与原脚本逐项一致

## 目录结构

```text
dsh-mehua-plugin/
├── package.json                 # bundle 清单、engines.dsh、exports、files
├── cordis.patch.yml             # 插入行 id: meihua
├── index.js                     # Host 入口：注册工具、全局技能与每个 Agent 作用域技能
├── src/
│   ├── data.js                  # 八卦、五行、64 卦辞数据表
│   ├── meihua.js                # analyze()/cast() 纯计算算法
│   ├── tool.js                  # DSH 工具定义、输入/输出 schema
│   └── skill.js                 # 读取 SKILL.md、全局注册、按 Agent 作用域注册
├── skill/
│   ├── SKILL.md                 # 适配后的技能正文（frontmatter + 指令）
│   └── references/              # qigua.md / output-fields.md / wuhang-bagua.md
├── locale/en.json, zh.json      # 插件管理器标题与描述
├── icon.svg                     # 六爻（未济卦）图标
├── .gitignore                   # 忽略本地密钥/配置、依赖和系统文件
├── LICENSE                      # MIT 许可证
├── README.md
└── test/
    ├── meihua.test.js           # 12 项测试
    ├── generate-reference-fixture.py
    └── fixtures/reference-cases.json  # 36 个用例，来自原 Python 命令行输出
```

## 开发与测试

```bash
cd dsh-mehua-plugin
npm test   # node --test test/*.test.js
```

测试不依赖网络或 Python（fixture 已预生成），覆盖：

- 与 Python 参考实现的 36 个输出逐项比对（含负数、大数、显式/自动动爻、500 字符截断、emoji）
- 原 Python 单元测试覆盖的体用方向、互卦、动爻口径、变卦、数据完整性、输出结构
- JS 工具定义/输出 schema、技能文件解析与注册、插件 `apply`（全局注册、每个 Agent 作用域注册、无 `skills`/`agents` 服务及 Agent 无 `skills` 场景）
- 非法参数错误

若原始 `meihua-skill` 的算法或数据有更新，可重新生成对照 fixture：

```bash
python3 test/generate-reference-fixture.py /path/to/meihua-skill/scripts/meihua.py
npm test
```

## 安装与启用

本插件是 Host-only bundle，没有配置项，也不需要安装任何 npm/pip 依赖。

### 从 GitHub 安装

```bash
dsh plugin --profile <profile> add github:the-404/dsh-mehua-plugin
```

或在 DSH 会话中通过 `plugin_manager` 的 `install_bundle`，`target` 填：

```text
github:the-404/dsh-mehua-plugin
```

需要固定版本时，把完整 40 位 commit 附在 `#` 后：

```text
github:the-404/dsh-mehua-plugin#<40位commit>
```

本插件是纯 JavaScript、无 `prepare` 构建步骤，从 GitHub 安装不需要额外的 `allowBuilds` 授权。安装前请确认 DSH 版本满足 `engines.dsh`（当前为 `^0.3.0-rc.2`）。

### 从本地目录安装

- 在 DSH 会话中通过 `plugin_manager` 的 `install_bundle`，`target` 指向本目录的绝对路径
- 或在 DSH 的插件管理界面添加本地插件目录

安装后插件行 `include:meihua` 启用；修改本地文件后按 DSH 的本地 bundle 规则重新组合（`set_plugin` 启用该行）或重启 DSH 即可加载。可用 `cordis_inspect` 的 Host `Tool.listTools` 确认 `meihua_paipan` 已出现在工具列表，用 `skill({name: "meihua"})` 确认技能资源目录指向本插件的 `skill/` 目录。

## 限制

- 只接受整数报数起卦；不做时间、文字笔画等换算（与原技能一致，由用户自行换算成两个数字）。
- 插件不做卦象解读，解读由 Agent 完成；不调用外部 AI，不联网。
- 不包含原命令行脚本及 Python 测试；原仓库见 <https://github.com/the-404/meihua-skill>。
- 没有 Web UI 面板或持久化状态。

## 许可证

[MIT](LICENSE)（允许使用、修改、再分发）。
