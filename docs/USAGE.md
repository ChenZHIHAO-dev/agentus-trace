# 使用说明

## 演示

在项目目录执行 npm ci --ignore-scripts、npm run build、npm run demo。复制终端给出的完整本地地址，也可让Codex在内置浏览器中打开。

合成演示包含工具读取、失败测试、修复、重试和并行子Agent，不读取真实会话。

- 轨迹：按顺序看用户、Agent、公开摘要和工具。
- 并行时间线：横条来自明确区间，圆点表示单点或未知时长。
- 展开详情：参数、结果、diff和保留的原始JSON结构按需显示。
- 搜索/筛选：作用于当前会话已加载事件，可加载更早记录。
- 向上阅读暂停自动跟随；点“回到最新”恢复。
- 截断和诊断标记表示当前视图不完整。

## 原生插件

前提是Node.js24+、终端中codex --version可用、桌面支持本地MCP Apps。

~~~sh
npm run plugin:install
~~~

安装器只复制构建产物、许可和必要说明到被忽略的本地安装目录，再注册agentus-local marketplace和本插件。绝不复制整个项目。安装副本使用当前Node的绝对路径，减少macOS GUI找不到brew/nvm Node的问题。

完成当前任务后完整退出并重启ChatGPT桌面应用，确认Plugins中Agentus Trace启用，在聊天内容/插件入口打开“执行轨迹”。不保证任意宿主顶栏都有固定按钮。当前运行的聊天不一定支持热加载，不要为测试中断任务。

原生入口使用宿主metadata.threadId绑定，后续使用能力令牌。缺少身份时提示；不通过额外模型消息维持刷新，不用目录或mtime猜聊天。

## 真实记录的手动预览

~~~sh
npm run preview -- --session <聊天ID>
npm run preview -- --home "/path/to/.codex" --session <聊天ID>
~~~

默认数据目录为CODEX_HOME或~/.codex。未指定ID的手动预览提供最多30条最近候选供你选择，不是自动识别当前聊天。

只读sessions/archived_sessions；支持.jsonl、.jsonl.zst、.jsonl.zstd，不读auth.json，不修改原日志、数据库、模型或代理。服务仅监听127.0.0.1；URL中#后的令牌用于本地访问，关闭进程后失效。请勿分享真实预览地址或截图，反馈使用合成演示。

首次需流式遍历所选日志；之后明文增量读取，压缩变化后回放。每会话3000事件、8MiB详情预算，单段文本256KiB、UI每段50000字符；被淘汰记录不会自动回读。

## 更新和停止

更新源码后重新运行npm ci --ignore-scripts、npm run build、npm run plugin:install。

预览在终端按Ctrl+C停止。原生服务由宿主管理；隐藏或暂停后不轮询，没有后台文件watcher。跨窗口进程数由宿主管理，本版保证单服务实例内缓存有界，不承诺全局单进程。

移除请在Codex Plugins中卸载。生成的.local/install-marketplace是安装产物，不是规划备份。仅准备包、不注册：

~~~sh
npm run plugin:install -- --prepare-only
~~~

## 常见情况

| 情况 | 处理 |
| --- | --- |
| Node/codex不可用 | 在同一终端确认Node24+与CLI，再运行安装 |
| 安装后没有入口 | 完成任务后重启，确认插件启用和宿主MCP Apps支持 |
| 宿主未提供聊天ID | 当前入口路径不兼容；先用明确ID预览，附桌面版本反馈 |
| 找不到会话 | 核对CODEX_HOME、ID和本地记录是否存在 |
| metadata身份不匹配 | 可能是继承/fork格式，首版不按文件名放行；不要改原日志 |
| 输出/历史不完整 | 查看截断与诊断，保留窗口有限 |
| 没有新记录 | 不等于Agent失败或停止，可能还没落盘 |
| 端口占用 | 加--port 0自动选端口，或指定其他端口 |

macOS原生面板、不同宿主版本的聊天恢复需实机验收；协议测试与网页截图不能代替。
