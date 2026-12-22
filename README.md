# Harmony OpenUI

![Harmony OpenUI — 鸿蒙原生生成式 UI](docs/images/harmony-openui-banner.png)

简体中文 | [English](README.en.md)

**Harmony OpenUI 是 OpenUI Lang 的 HarmonyOS 社区原生渲染器。** 它复用 OpenUI 官方解析器、状态存储和表达式引擎，将受支持的组件声明交给 AGenUI 1.6.0 和预编译的 ArkUI 控件渲染。用户可以在手机上筛选列表、填写表单和点击按钮，宿主应用负责提供数据、调用模型和处理业务动作。[组件与操作清单](schemas/openui-mapped-support-v1.json)

0.6.3 保留了 19 类通用组件声明，修复了跨表单重置和下拉框提示文字，并减少了点击操作引起的重复求值。[0.6.3 验证记录](docs/verification-v063.md)

## 安装与快速上手

从 GitHub Release 下载 [harmony-openui-0.6.3.har](https://github.com/hreyulog/harmony-openui/releases/download/v0.6.3/harmony-openui-0.6.3.har) 和 [SHA256SUMS](https://github.com/hreyulog/harmony-openui/releases/download/v0.6.3/SHA256SUMS)。将 HAR 放到宿主模块的 `libs/` 目录。在模块目录执行第一条命令，核对输出的 SHA-256 与清单中的同名文件一致，再执行安装命令。

```powershell
Get-FileHash ./libs/harmony-openui-0.6.3.har -Algorithm SHA256
ohpm install ./libs/harmony-openui-0.6.3.har
```

包名为 `@hreyulog/harmony-openui`，目标 SDK 为 API 24，最低兼容 API 20。OHPM 会解析 HAR 声明的 AGenUI 依赖。将下面的代码放入 Stage 模型工程的 `entry/src/main/ets/pages/Index.ets`，即可用本地声明显示一张可交互的卡片。

```ts
import { OpenUiActionReceipt, OpenUiMappedRuntime, OpenUiView } from '@hreyulog/harmony-openui';

const program: string = '$choice = "尚未选择"\n' +
  'root = Stack([Card([CardHeader("周末计划"), TextContent($choice), ' +
  'Button("选择公园", @Set($choice, "已选公园")), ' +
  'Button("确认", @ToAssistant("确认选择", {choice:$choice}))])])';

@Entry
@Component
struct Index {
  private runtime: OpenUiMappedRuntime = new OpenUiMappedRuntime('answer', {
    onAction: (event: OpenUiActionReceipt): void => {
      console.info(event.name + ' ' + JSON.stringify(event.context));
    }
  });

  aboutToAppear(): void {
    this.runtime.replace(program);
  }

  aboutToDisappear(): void {
    this.runtime.dispose();
  }

  build() {
    Column() {
      OpenUiView({ controller: this.runtime.controller, surfaceId: 'answer' })
    }.width('100%')
  }
}
```

点击“选择公园”，卡片会在本地显示“已选公园”。再点“确认”，宿主的 `onAction` 会收到 `continue_conversation` 事件，所选值在 `event.context` 中。接入模型时，用 `OpenUiMappedRuntime.systemPrompt()` 提供组件目录，将返回的完整 OpenUI Lang 程序传给 `replace(source)`。[映射说明](docs/mapping.md) · [公开 API](openui/Index.ets)

## v0.6 历史真机验证

**v0.6：把原生视觉层级落实到渲染器。** 统一标题、正文、说明、卡片和三级按钮；筛选使用等分列，偏好开关和表单分组，结果突出实际提交值，示例调试工具默认收起。映射目录仍为 19 类，没有新增业务专用控件。[视觉规则](docs/visual-design.md)

Nova 上已完成 **真实模型图文列表 → 本地筛选排序 → 中文填写与选择 → 模型只读结果**。最终流程 4 次实际模型请求，包含 1 次有界结果修正；本地交互无需模型。196 项 Node、2 项 Python 检查通过，实际列表另通过 24 组主机回放。[v0.6 验证](docs/verification-v06.md) · [原始截图对比](docs/visual-review-v06.html) · [模型程序与回执](docs/evidence/2026-10-21-v06/acceptance.json)

| 图文结果与次级动作 | 分组表单与选中状态 | 主动作与文字动作 | 模型生成的只读结果 |
| --- | --- | --- | --- |
| <img src="docs/images/nova-v06-20261021/result-cards.jpeg" width="210" alt="分离的白色图文卡片与居中次级按钮"> | <img src="docs/images/nova-v06-20261021/preference-form.jpeg" width="210" alt="中文输入和原生偏好控件"> | <img src="docs/images/nova-v06-20261021/form-actions.jpeg" width="210" alt="蓝色保存按钮与透明重置动作"> | <img src="docs/images/nova-v06-20261021/model-result.jpeg" width="210" alt="标签和值分层且保留实际中文提交的结果"> |

<details>
<summary>v0.5 历史真机证据：数据列表与选择控件</summary>

**v0.5：数据驱动图文列表、原生单选与偏好开关。** 映射目录增至 **19 类**，继续复用相同的 22 类原生 IR。列表直接使用官方 `Each / Filter / Sort / Count`，模型不用逐条手写筛选条件。[映射架构](docs/mapping.md) · [OpenUI / ArkUI 缺口对照](docs/gaps-v05.md)

已在 Nova 上跑通 **真实模型列表 → 筛选排序并选择 → 原生单选与独立开关 → 模型只读结果**。最终候选共 3 次模型请求，无修正请求；本地交互不请求模型。实际列表另通过全部 24 种筛选与排序组合回放，最终“公共交通 / 提醒已选 / 无障碍未选”与提交一致。186 项 Node、2 项 Python 检查通过。[v0.5 验证](docs/verification-v05.md) · [实际程序和回执](docs/evidence/2026-10-21-v05/acceptance.json)

| 反向排序后的图文列表 | 单选、开关与说明 | 中文必填校验 | 保留实际选择的模型结果 |
| --- | --- | --- | --- |
| <img src="docs/images/nova-v05-20261021/reverse-results.jpeg" width="210" alt="反向排序后的林间步道和书店"> | <img src="docs/images/nova-v05-20261021/choice-form.jpeg" width="210" alt="提醒开启、无障碍关闭和公共交通单选"> | <img src="docs/images/nova-v05-20261021/form-required.jpeg" width="210" alt="计划名和单选组的中文必填提示"> | <img src="docs/images/nova-v05-20261021/model-result.jpeg" width="210" alt="准确保留名称备注出行方式和两项偏好的结果"> |

</details>

<details>
<summary>v0.4 历史真机证据：输入、多选与实时表单</summary>

**v0.4：模型生成图文列表 → 本地筛选与选择 → 原生表单 → 模型生成结果。** 通用映射目录现有 15 类组件，新增输入、多选记录与具名表单；复用既有 ArkUI 控件、官方状态和表达式引擎。[映射架构](docs/mapping.md)

已在 Nova 上用真实 MiniMax 请求走完整流程，验证连续输入焦点、多选聚合、中文必填提示、重置和实时提交值。列表另通过全部 12 种筛选组合回放，表单与结果通过 9 项实际源码回放。此次实际请求共 5 次，含 2 次有界修正；筛选、输入和重置无需请求模型。[v0.4 验证记录](docs/verification-v04.md) · [模型程序与回执](docs/evidence/2026-10-20-v04/acceptance.json)

| 筛选后的图文结果 | 中文必填校验 | 原生输入与多选 | 模型整理结果 |
| --- | --- | --- | --- |
| <img src="docs/images/nova-v04-20261020/filtered-forest.jpeg" width="210" alt="本地筛选后的林间步道"> | <img src="docs/images/nova-v04-20261020/form-required.jpeg" width="210" alt="空提交显示中文必填提示"> | <img src="docs/images/nova-v04-20261020/form-filled.jpeg" width="210" alt="填写名称备注并选中两件物品"> | <img src="docs/images/nova-v04-20261020/model-result.jpeg" width="210" alt="模型生成准确保留提交值的只读结果"> |

</details>

<details>
<summary>v0.3 历史真机证据：图文筛选、重置与选择</summary>

**v0.3：模型生成图文结果列表，用户在原生控件里交叉筛选、重置和选择。** 新入口 `OpenUiMappedRuntime` 将常用上游组件映射到现成的 AGenUI／ArkUI 组件，筛选使用官方 `$state`、绑定和条件表达式，在手机本地更新，不再请求模型。旧的 v0.2 表单入口继续保留。[映射架构与示例](docs/mapping.md)

v0.3 已在 Nova 真机完成 **MiniMax 实际生成 → 类型与时长交叉筛选 → 空结果 → 重置 → 四个条目正确回传**。整个验收流程仅请求模型一次，两个原生 Select 保持相同节点身份。相同模型程序另通过全部 12 种筛选组合回放。[v0.3 验证记录](docs/verification-v03.md) · [实际模型输出与回执](docs/evidence/2026-10-20-v03/acceptance.json)

| 交叉筛选与配图 | 展馆结果 | 空结果 | 宿主收到选择 |
| --- | --- | --- | --- |
| <img src="docs/images/nova-v03-20261020/filtered-forest.jpeg" width="210" alt="原生筛选后的林间步道"> | <img src="docs/images/nova-v03-20261020/filtered-museum.jpeg" width="210" alt="展馆类型和时长筛选"> | <img src="docs/images/nova-v03-20261020/empty-result.jpeg" width="210" alt="不匹配的筛选显示空结果"> | <img src="docs/images/nova-v03-20261020/selection-receipt.jpeg" width="210" alt="选择街角书店后的宿主回传"> |

</details>

<details>
<summary>v0.2 历史真机证据：表单、选择与确认弹层</summary>

v0.2 已在 Nova 真机跑通 **模型生成表单 → 填写与校验 → 原生确认弹层 → 模型生成结果**，并验证日期重开、连续修改时间、取消不提交及原生图片加载。出行只是验收示例，库没有内置订票业务。[v0.2 验证记录](docs/verification-v02.md) · [模型输出与构建回执](docs/evidence/2026-10-20-v02/acceptance.json)

| 模型表单 | 原生选择 | 用户确认 | 模型结果与图片 |
| --- | --- | --- | --- |
| <img src="docs/images/nova-v02-20261020/model-form.jpeg" width="210" alt="模型生成的原生出行表单"> | <img src="docs/images/nova-v02-20261020/preferences.jpeg" width="210" alt="原生输入与选择控件"> | <img src="docs/images/nova-v02-20261020/confirmation.jpeg" width="210" alt="用户触发的原生确认弹层"> | <img src="docs/images/nova-v02-20261020/result-image.jpeg" width="210" alt="模型结果中的列表和已加载图片"> |

</details>

<details>
<summary>v0.1 历史真机证据：方案选择、主题与卡片隔离</summary>

v0.1 已在 Nova 真机跑通 **MiniMax 实际生成 → 点击方案 → 同一张卡片显示模型结果**，并验证深浅主题、详情展开、同名卡片隔离及动态缩窄。以下资料为虚构演示，未接入 Sofia。

| 模型生成选择 | 选择后的结果 | 深色结果 | 窄卡片与独立主题 |
| --- | --- | --- | --- |
| <img src="docs/images/nova-20261020/model-choice.jpeg" width="210" alt="Nova 模型生成的两个选项"> | <img src="docs/images/nova-20261020/model-result.jpeg" width="210" alt="点击方案 B 后的模型结果"> | <img src="docs/images/nova-20261020/model-result-dark.jpeg" width="210" alt="同一结果切换深色主题"> | <img src="docs/images/nova-20261020/isolation-narrow.jpeg" width="210" alt="缩窄 A 后重新换行，B 保持独立"> |

[真机验证与产物哈希](docs/verification.md) · [实际模型输出与验证回执](docs/evidence/2026-10-20/acceptance.json)

</details>

```mermaid
flowchart LR
  App[宿主应用 / Agent] -->|组件目录与真实数据| Model[任意模型]
  Model -->|OpenUI Lang / 分块文本| Parser[官方 lang-core 解析器]
  Parser --> Adapter[鸿蒙适配器与校验]
  Adapter --> State[Surface 状态]
  State --> Native[AGenUI + ArkUI 原生组件]
  Native -->|用户操作与当前 revision| App
  App -->|下一步数据或结果| Model
```

## 复用了什么，实现了什么

可以把本项目理解为 **OpenUI Lang 的鸿蒙原生适配与运行层**：复用官方语言解析，在其后接上鸿蒙组件、状态和事件处理。各层职责如下：

| 层 | 来源 | 职责 |
| --- | --- | --- |
| 语言与响应式执行 | OpenUI 官方 `@openuidev/lang-core@1.0.1` | 解析器，以及映射入口中的 `createStore`、`evaluateRoot`、`resolveStateField` 和 Action 表达式执行；随 HAR 打包。 |
| 组件目录与适配 | 本项目 | 定义支持的组件、生成 schema／提示词，将解析结果转换为原生中间表示并校验。 |
| 状态与交互 | 本项目 | Surface、revision、表单值与校验、快照、选中／只读状态、旧回调隔离和事件去重。 |
| 原生显示 | AGenUI 1.6.0 + 本项目的 ArkUI 组件 | 基础布局、原生桥接，以及卡片、表单控件、图片、列表和确认弹层的显示和测量。 |
| 模型与业务 | 宿主应用 | 提供模型接口与数据，决定如何响应用户操作、调用工具或生成下一步界面。 |

映射入口支持本地状态、输入与选择绑定、具名表单、条件组件和 Set／Reset；Query／Mutation 仍未接入。现有表单入口与新映射入口使用不同组件签名，必须分别使用对应的系统提示词。具体范围见[映射说明](docs/mapping.md)。

## v0.5 新增什么

- 新增 RadioItem、RadioGroup、SwitchItem、SwitchGroup，复用现成原生控件和状态桥。
- 开放四类官方数据计算；排序后旧按钮事件与新的条目上下文隔离。
- 单选说明保留为原生文字和基础无障碍标签。SwitchGroup 遵循上游独立容器语义，不冒充 FormControl 输入。
- 结果先由宿主规范化为明确中文事实，再交给模型排版；真实错误模型输出保留为回归样例。

## v0.4 保留的表单能力

- 新增 `Input`、`TextArea`、`CheckBoxItem`、`CheckBoxGroup`、`Buttons`、`Form` 六类映射，共 15 类。
- 文本与多行输入复用已有 ArkUI 控件；多选记录由官方 store 保存，适配成已有原生 Checkbox。
- 普通必填和“多选至少选一项”校验；提交返回当前 `formName` / `formState`，不靠模型猜用户答案。
- 编辑后保留其余未解决错误，Reset 清除相关表单的校验提示。新程序使用其声明的默认值。
- 输入回调栈内的结构更新会合并延后，避免中途进入原生解析器或销毁控件。
- 独立“图文筛选 → 完善计划 → 整理结果”流程，模型与业务数据仍由示例宿主提供。

以下 v0.3 能力继续保留：

## 保留的映射能力

- 一份集中式映射目录生成 schema、模型提示词、支持清单，并执行原生投影。
- 对齐上游签名的 `Stack`、`Card`、`CardHeader`、`TextContent`、`Image`、`Button`、`Select`、`SelectItem`、`FormControl` 子集。
- 官方本地状态与表达式引擎；`@Set`／`@Reset` 在本地执行，`@ToAssistant` 保留第二参数业务上下文。
- 响应式结构更新保留当前原生 manager 和仍存在节点的身份；移除后重现的节点使用新身份。
- 独立图文筛选示例；没有修改或接入 Sofia。

旧的 `OpenUiLanguageStream` 表单入口仍包含以下能力：

## 保留的 v0.2 能力

- 实际打包的 `@openuidev/lang-core@1.0.1`，及从同一组件目录生成的 schema 和模型提示词。
- 增量解析、保留上一次有效界面、完整程序替换；不完整的原生属性不会中断文本流。
- 原生 `Stack`、`Row`、`Card`、`Text`、`Button`、`Option`、`Facts`、`Status`、`Details`。
- 新增 `Form`、`TextInput`、`TextArea`、`Search`、`Checkbox`、`Toggle`、`Select`、`RadioGroup`、`Slider`、`DatePicker`、`TimePicker`、`Image`、`List`、`Dialog`，共 23 类模型组件；这不是完整 ArkUI 映射。
- 真实字段值与模型声明分开保存；原生编辑不增加文档 revision、不重建整张卡片。`@Submit` 由控制器校验后附上当前用户值。
- 独立 Surface、主题、选中与只读状态、快照、渲染回执、旧回调隔离和事件去重。
- 独立示例 App：选择 → 结果，以及出行资料 → 偏好 → 结果的表单流程；首表单和最终结果可由真实模型生成，中间偏好页是宿主提供的示例。
- 可选的 A2UI v0.9 / v0.9.1 NDJSON 子集入口。它与 OpenUI Lang 共用状态和渲染层。

宿主决定模型接口、真实数据、工具执行、权限、历史和存储。库本身没有模型网络请求，不会因为点选而自动下单、付款或操作其他 App。

## 旧版流式入口与表单

`OpenUiLanguageStream` 使用独立的组件签名。用 `OpenUiLanguageStream.systemPrompt()` 生成提示词，按顺序调用 `append(chunk)`，结束时调用 `append('', true)`。下面的表单示例使用这个目录。[组件定义](tools/lang/library.mjs) · [语言 schema](schemas/openui-lang-v0.1.json)

模型使用同一个目录声明表单，不生成 ArkTS，也不在 Action 中拼装用户答案：

```text
root = Stack([trip])
trip = Form("trip", [name, seat, date, send])
name = TextInput("traveler", "乘车人", "", "请输入姓名", true)
seat = Select("seat", "席别", [{label:"二等座",value:"second"},{label:"一等座",value:"first"}], "second", true)
date = DatePicker("date", "出发日期", "2026-10-23", "2026-10-20", "2026-12-31", true)
send = Button("继续", @Submit("trip"))
```

`@Submit("trip")` 的声明只有 `{ form: 'trip' }`。用户实际输入并通过必填、选项、日期与数值等校验后，宿主收到 `name: 'submit', context: { form: 'trip', fields: { traveler: '…', seat: 'second', date: '…' } }`。字段对象由控制器收集，拒绝模型 Action 或原生回调直接指定 `fields`；只读、禁用、旧 revision 和重复事件仍会校验。初始值的事实来源由宿主负责，格式校验不代表资料真实。宿主再决定更新下一步表单、调用业务工具或生成结果。

`onFieldChange` 可接收编辑通知；`getFormValues(surfaceId, formName)` 可读当前值，`validateForm` 触发校验，`setFieldValue` 支持宿主更新字段。需要中文或其他语言的错误提示时，通过 `validationMessage(code, component)` 提供文案。表单不能嵌套，字段名在同一表单内唯一；禁用字段不进入提交结果。日期格式为 `YYYY-MM-DD`，支持 `0001-01-01` 至 `5000-12-31`；时间为 24 小时 `HH:mm`。

`Image` 只接受宿主提供的 HTTPS 地址和替代文字，由原生图片组件加载；`List` 是 120–480 vp 的有限滚动视口；`Dialog` 由用户点击后打开原生确认弹层，取消不会派发 Action。完整约束见[协议与状态](docs/protocol.md)和[架构](docs/architecture.md)。

## 构建与测试

需要 Python 3.10+、Node.js 22.18+ 或 24、pnpm 11.25.0、Git，以及华为官方 HarmonyOS Command Line Tools 6.1.1、API 24 SDK 和 DevEco JBR（Java 17）。Windows PowerShell 示例：

```powershell
pnpm install --frozen-lockfile --ignore-scripts
pnpm run build:lang
pnpm test
python -m unittest discover -s tests -p 'test_*.py'

# 构建到源码之外的新目录；不向仓库写入 SDK 缓存或签名。
python tools/build.py --target har --work-dir D:/openui-build/har-01 `
  --cli-home <HarmonyOS-command-line-tools> --java-home <JBR>

# 编译独立示例，未签名 HAP 不能直接安装。
python tools/build.py --target all --unsigned --work-dir D:/openui-build/demo-01 `
  --cli-home <HarmonyOS-command-line-tools> --java-home <JBR>
```

构建脚本在独立目录冻结源码、安装锁定依赖、生成解析器并编译，写出日志、依赖校验和产物哈希。公开 OHPM 的 AGenUI 1.6.0 会验证归档完整性和安装后文件字节。每次构建使用新的 `--work-dir`；可通过 `--node` / `--pnpm` 指定执行文件。

真机示例包名为 `com.hreyulog.harmonyopenui.demo`。在 AGC 为此包名单独创建调试 Profile，然后用 `--signing-config <源码外的私密JSON>` 构建。签名材料不得提交；脚本拒绝包名不匹配的 Profile。更多细节见 [构建说明](docs/building.md)。

## 示例与验证边界

v0.6 的映射示例由“图文筛选与排序”进入“完善计划”：列表、编辑卡片和最终结果分别由模型生成。筛选和输入在本地更新，提交分别携带当前具名表单的原始值与独立开关的业务 context。示例宿主在显示列表前检查全部 24 种筛选排序组合，并把提交值转换为明确的显示事实交给结果模型。模型程序不满足约定时，最多请求模型修正一次，不手动改写生成程序。SDK 不包含这些示例数据或模型请求。

示例使用明确标注的虚构资料检查交互；不是实际订票查询。模型接口支持 OpenAI-compatible 与 Anthropic-compatible HTTPS 请求，API Key 在配置界面输入后仅存在内存。可选的开发者私有配置也必须留在应用私有目录，不能打进包。

示例宿主接收完整的模型 HTTP 响应。旧版 `OpenUiLanguageStream` 可按顺序接收网络文本分块，通用接口 `OpenUiMappedRuntime.replace(source)` 接收完整程序。点击选择后，同一个 Surface 显示宿主处理后的结果。

新增“原生表单”示例分为 `trip → preferences → result` 三步。选择“模型表单”后，真实模型生成首张出行表单；用户提交后，宿主提供固定的偏好表单，原生确认弹层通过后再把两步的实际字段交给模型生成只读结果、列表和项目横幅。选择“重置示例”则全程使用本地演示数据。模型是否生成成功、字段是否正确提交与图片是否实际加载，需要分别检查；流程不查询、预订或付款。

Host 测试检验解析、状态与回调契约；HAR / HAP 构建检验 ArkTS 和 API 兼容性。真机的实际显示、触摸、滚动和主题须另行验证，不能由 host 测试代替。

2026-10-20 的 v0.2 候选包通过 91 项 Node、2 项 Python 检查，完成 HAR／签名 HAP 编译与 Nova API 26 的上述真机流程。[验证记录](docs/verification-v02.md)列出了实际字段、截图、产物哈希和验收边界。原生内容测量使用 API 20 的 `LayoutPolicy.fixAtIdealSize`，最低版本为 API 20。

## 当前限制

- 新映射入口支持 `$state`、条件和本地 Set／Reset；尚未接入 Query／Mutation、图表、视频、导航、任意绘图和完整上游／ArkUI 目录。现有表单仍由宿主串联提交，没有通用业务工作流引擎。
- 映射入口的本地结构更新走增量 patch；新程序替换、主题／宽度或组件身份改变仍安全重挂。旧 stream 的完整结构更新保留原有替换语义。模型 HTTP 示例使用完整响应，映射入口目前没有流式程序编辑接口。
- 图片需要宿主提供 HTTPS 地址和联网权限／环境；库不会搜索图片，也不保证远端资源的可用性。列表是有界数据和视口，不支持远端分页或无限加载。
- 兼容 A2UI 的受限子集，不宣称完整协议兼容。
- SDK 与示例独立开发，尚未集成到 Sofia。

文档：[v0.5 真机验证](docs/verification-v05.md) · [缺口对照](docs/gaps-v05.md) · [映射层](docs/mapping.md) · [架构](docs/architecture.md) · [协议与状态](docs/protocol.md) · [渲染与主题](docs/rendering.md) · [构建](docs/building.md) · [验证记录](docs/verification.md)

依据：[OpenUI 官方架构](https://www.openui.com/docs/openui-lang/architecture) · [组件目录](https://www.openui.com/docs/openui-lang/defining-components) · [ArkUI](https://developer.huawei.com/consumer/cn/arkui/) · [AGenUI](https://github.com/AGenUI/AGenUI)

## License

本项目的适配器、状态层、渲染集成、示例与工具采用 [MITNC-1.0](LICENSE)（MIT + NO CLAUDE）许可。除第 2 条所列的 Anthropic、其关联实体及相关主体外，其他用户可依条款商用、修改和分发。

官方 OpenUI 解析器和 Zod 保留 MIT；AGenUI 主体为 Apache-2.0，其原生依赖保留 LGPL-2.1、MIT 等许可。见 [LICENSE](LICENSE)、[NOTICE](NOTICE)、[THIRD_PARTY_NOTICES](THIRD_PARTY_NOTICES) 与 [原生依赖说明](docs/third-party-native.md)。
