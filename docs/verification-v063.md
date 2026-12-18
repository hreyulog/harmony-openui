# Harmony OpenUI 0.6.3 验证记录 / Verification

## 产物与体积 / Artifacts

同一台构建机使用 HarmonyOS Command Line Tools 6.1.1.280、API 24 和项目的 debug 构建流程。基线为 [68e03c7](https://github.com/hreyulog/harmony-openui/commit/68e03c7f5547f2f422d2838b456ca1363352c572) 中的 0.6.2 库。HAP 取两次构建的未签名文件，排除签名差异。0.6.3 示例包含新增的分组预约页面。

Both builds used the same toolchain and debug configuration. The demo comparison uses unsigned HAPs. The 0.6.3 demo includes the new two-form page.

| 文件 / Artifact | 0.6.2 (bytes) | 0.6.3 (bytes) | 降幅 / Reduction |
| --- | ---: | ---: | ---: |
| HAR | 1,202,697 | 785,720 | 34.67% |
| Demo HAP (unsigned) | 7,995,806 | 6,616,385 | 17.25% |

```text
bf6faed400baa31e1b1652f9dcccc1cd65a54ad53b3ec7098f6ef544e2105e8c  harmony-openui-0.6.3.har
```

## 主机和接入验证 / Host and consumer checks

- 217 Node tests and 2 Python tests passed. The host checks include synchronous subscription callbacks, rollback, scoped resets, placeholder handling, native date bounds and shared module hashes.
- A separate Stage project contained no SDK source module. OHPM installed the local HAR as `@hreyulog/harmony-openui`. Both [Chinese](../README.md) and [English](../README.en.md) quick-start pages and the [two-form example](../demo/src/main/ets/pages/Reservations.ets) compiled into a HAP with four native libraries.
- The demo passed `verify-app` and checks against its expected signing certificate and profile. The signed HAP and private signing files are excluded from release assets.

## 真机操作 / Device checks

HUAWEI nova 15 Pro，API 26。覆盖安装示例应用，版本从 0.6.0 (6000001) 升至 0.6.3 (6000004)。通过系统 UI 测试工具操作原生控件，核对界面、宿主回执和示例应用的状态记录。

| 操作 / Action | 实测结果 / Observed result |
| --- | --- |
| 分组预约，两个表单都留空提交，再重置时段 | Both required errors appeared. Resetting the time cleared only its error. The visitor name error remained visible. |
| 选择“下午”，宿主同步锁定，继续编辑，再确认时段 | The locked control retained 下午. The host displayed 已确认时段：下午 from the submitted form. Reset restored 请选择时段 under the 参观时段 label. |
| 图文筛选，选择湖畔慢走 | The host received one action. `evaluations` stayed at 1 and `externalActions` rose from 0 to 1. These counters measure evaluation work, not frame rate. |
| 完善计划，开启出发提醒，选择步行，填入 Park063 并保存 | The host received `planName=Park063`, `mode=walk`, `remind=true` and `accessible=false`. The read-only result showed the same choices. |
| 流式示例，选择方案 B | The same surface displayed B, 08:00 → 08:49 and ¥51.5. |

本轮用本地预设程序验证设备交互，没有调用在线模型，也没有创建真实预约、订单或提醒。日期上下限由主机回归覆盖。最低兼容级别 API 20 未在本轮真机测试。

Device checks used local presets on API 26. They did not exercise a live model, book a service or create a reminder. Date boundaries were checked on the host. API 20 hardware was not tested.
