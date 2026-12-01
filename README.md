# Agentus Trace

[中文](README.md) | [English](README.en.md)

在 ChatGPT/Codex 桌面的**当前 Codex 聊天内**查看执行轨迹：用户提问、Agent 输出、公开推理摘要、工具参数与结果、文件 diff 和子 Agent。

**v0.1.3 开发版**，本地只读，无需模型 API Key，也不额外调用模型。

## 0.1.3 更新

- 顶部三轨支持鼠标按下拖动框选，多条记录联动高亮；支持反向拖动、清除与Esc。
- 底部Token面板展示累计/最近请求用量、缓存命中、上下文占用和已记录的回合平均输出速率。
- 归并同一消息的响应/界面镜像及重复用量通知，保留原始引用；不同工具返回仍分别显示。

![多选与Token统计（合成数据）](docs/media/demo-selection.png)

纯生成吞吐需要每次生成耗时，普通日志未保存时显示“未记录”；回合均速含工具与等待，不冒充模型生成速度。已安装旧版请[按步骤更新](docs/USAGE.md#更新与读取范围)。

## 已安装并重启：现在从哪里打开？

**进入目标聊天 → 右侧面板新建标签页 →「打开」右侧的「⋯」→「执行轨迹」。**

1. 在左侧项目/任务列表中，打开你要查看的 **Codex 聊天**。
2. 在该聊天的右侧面板，点击标签栏的 **＋**，进入“新建标签页”。
3. 找到页面中的 **“打开”** 标题，点击它右侧的 **⋯**。
4. 点击菜单里的 **“执行轨迹”**。
5. 面板显示 **“已绑定当前聊天”** 后，核对聊天标题与 ID，再查看记录。

这里的⋯位于**新建标签页的“打开”区域**。聊天标题附近的⋯是另一个菜单。

![新建标签页中“打开”右侧的菜单：执行轨迹](docs/media/native-entry-menu.png)

上图是 Windows 桌面实际入口，只包含通用菜单，没有聊天内容。如果首页已经有 **“执行轨迹”卡片**，直接点击卡片即可；菜单右侧的图钉用于管理快捷入口。

日常使用由桌面自动启动插件服务，**不用再运行 npm run demo、npm run preview 或 npm start**。完整操作见 [使用说明](docs/USAGE.md)。

## 打开后怎么看？

- **看执行顺序**：按轮次查看用户、助手、推理摘要与工具记录，点击顶部“输入／模型／工具”概览定位步骤。
- **看具体操作**：点击一条工具记录，在右侧查看“参数”“结果”“原始”“计时”；文件修改显示 diff。
- **看正在执行的工具**：保持刷新开启。选中详情或向上阅读不会停止刷新；“暂停刷新”才会停止读取。
- **看更多记录**：搜索/筛选作用于已加载窗口；点击加载更早记录，或“回到最新”。明确关联的子 Agent 可进入并返回主聊天。

以下轨迹截图使用合成数据；它展示界面功能，与上面的真实宿主入口截图分开。

![紧凑轨迹与右侧工具检查器（合成数据）](docs/media/demo-details.png)

## 第一次安装

需要 **Node.js 24+**、终端可运行的 **Codex CLI**，以及支持本地 MCP Apps 会话视图的桌面版本。仅适配本机 Codex 记录，不读取普通云端 ChatGPT 聊天历史。

~~~sh
git clone https://github.com/ChenZHIHAO-dev/agentus-trace.git
cd agentus-trace
npm ci --ignore-scripts
npm run build
npm run plugin:install
npm run plugin:verify
~~~

看到“已安装v0.1.3：实际配置启动成功”后，等待正在运行的任务结束，再完整退出并重新打开桌面。然后按本页最上方的步骤进入“执行轨迹”。**已经安装并重启的人直接打开入口，无需重复安装。**

**Windows 重开提示 `Connection for host ID local not found`？** 完整退出后，等待任务管理器中的 ChatGPT 桌面主进程结束，再重新打开；窗口关闭时后台退出可能仍未完成。此签名已有[宿主问题报告](https://github.com/openai/codex/issues/62722)，详见[重开异常排查](docs/USAGE.md#windows重开时提示connection-for-host-id-local-not-found)。

plugin:verify检查独立安装服务；“从桌面菜单打开并显示真实记录”才是原生使用的确认步骤。具体输出含义与找不到入口时的处理见 [使用说明](docs/USAGE.md#找不到入口或打开失败)。

## 三种打开方式分别看谁？

| 方式 | 数据来源 | 用途 |
| --- | --- | --- |
| 聊天内的“执行轨迹” | 宿主提供的当前聊天ID对应的本地记录 | 日常使用，无需手填ID |
| npm run preview | 你在下拉框选择或明确指定ID的真实记录 | 手动查看/排查，不随桌面选中聊天变化 |
| npm run demo | 固定合成会话 | 体验界面，不读取或监视真实聊天 |

手动预览和演示分别执行下列命令，再打开终端输出的完整本地地址：

~~~sh
npm run preview
npm run demo
~~~

首次安装后才运行这些命令时，先完成上面的npm ci和build。预览终端按Ctrl+C停止。

## 验证范围与数据边界

已确认 **Windows 桌面按上述入口打开并显示当前聊天真实记录**，也已验证安装配置、MCP Apps桥接与日志读取。跨聊天切换/重启恢复、多窗口以及macOS桌面仍需分别验收；三平台CI只证明Node构建与测试通过。

首次流式遍历所选日志，之后明文增量读取，压缩变化回放。每会话保留最近3000事件、8MiB详情，单文本256KiB，UI每段最多50000字符；省略/截断会标注。

只显示已保存的可读字段和公开推理摘要，不解密隐藏推理，不从JS声明推断实际执行。普通日志不一定包含每次完整请求或工具Schema；缺失字段显示“未记录”。

## 阅读源码与开发

先看 [源码阅读路线](docs/DEVELOPMENT.md#源码阅读路线)，再从 [数据合同](https://github.com/ChenZHIHAO-dev/agentus-trace/blob/main/src/core/contracts.ts)、[程序入口](https://github.com/ChenZHIHAO-dev/agentus-trace/blob/main/src/cli.ts)、[宿主聊天绑定](https://github.com/ChenZHIHAO-dev/agentus-trace/blob/main/src/host/codex/mcp-server.ts) 顺着读。关键状态转换附有中文注释。

~~~sh
npm run check
python scripts/check_public_files.py --staged
~~~

源码、永久测试和可公开媒体进入Git；AGENTS、详细私人研究/进度、真实聊天、凭据和临时实验留在本地。

## 授权与参考

原创部分采用 [PolyForm Noncommercial 1.0.0](LICENSE)：**源码公开、非商业授权 / source-available**，不是OSI批准的开源许可。

学习参考 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)、[OpenCode](https://github.com/anomalyco/opencode)、[Session Analyzer](https://github.com/Yijia-Zhou/session-analyzer)、[Codex Trace](https://github.com/PixelPaw-Labs/codex-trace) 和 [CC Switch](https://github.com/farion1231/cc-switch)。实现独立编写，依赖保留原许可，见 [第三方声明](THIRD_PARTY_NOTICES.md)。
