# Agentus Trace

[中文](README.md) | [English](README.en.md)

在 Codex 聊天旁边查看提问、Agent 回复、公开推理摘要、工具参数与结果、文件修改和并行时间线。

**v0.1.0 开发版**。本地只读日志可视化，不需要模型 API Key，不额外调用模型，也不代理模型通信。

## 首版功能

- 官方 MCP Apps 聊天面板入口，以宿主提供的聊天 ID 绑定记录。
- 紧凑轨迹与并行跨度；工具参数、结果、diff、保留的原始结构按需展开。
- 类型筛选、当前会话搜索、历史分页、暂停跟随和回到最新。
- JSONL 增量读取与 Node.js 24 Zstandard 压缩历史；有限缓存，隐藏时不持续轮询。
- 合成演示与真实数据分离。

## 效果预览

以下截图全部使用合成数据。并行跨度与工具详情可在同一面板中切换查看。

![Parallel timeline](docs/media/demo-timeline.png)

<details>
<summary>工具参数、结果与文件修改</summary>

![Tool details](docs/media/demo-details.png)

</details>

## 安装到 Codex

需要 **Node.js 24+**、可用的 Codex CLI，以及支持 MCP Apps 聊天面板的 ChatGPT 桌面版本。

~~~sh
git clone https://github.com/ChenZHIHAO-dev/agentus-trace.git
cd agentus-trace
npm ci --ignore-scripts
npm run build
npm run plugin:install
~~~

完成当前任务后重启桌面应用，在聊天内容/插件入口打开 **执行轨迹**。位置取决于宿主版本。安装器只注册本插件，不修改模型、认证或网络代理配置。

原生入口与切换恢复仍需具体桌面版本实机验收；安装成功不等于全部宿主兼容。缺少可信聊天 ID 时明确提示，不猜测另一条聊天。

## 先看效果

~~~sh
npm run demo
~~~

打开终端给出的完整本地地址，展示人工构造的会话，不读取真实数据。网页预览不代表原生插件自动跟随已通过。

手动查看真实记录：

~~~sh
npm run preview -- --session <聊天ID>
~~~

也可在 Codex 内置浏览器打开该地址。仅监听回环地址，访问令牌位于 URL 片段；不要转发真实会话地址。详见 [使用说明](docs/USAGE.md)。

## 边界

Windows 本地构建、协议、日志读取与合成测试已验证；macOS 桌面尚未实机验收。CI 分别检查三平台的 Node 构建与测试。

首次打开流式遍历所选日志；之后明文只读新增，压缩变化需回放。每会话保留最近3000个事件，详情正文预算8MiB，单段文本256KiB；UI每段最多呈现50000字符，截断均标明。

不解密隐藏推理，不把JS声明当实际执行，不能从历史转录恢复每次请求的精确上下文。首条 metadata 必须可验证；坏头、超限或身份不匹配的继承/fork日志明确报错。当前只适配本地Codex，不读取普通云端ChatGPT历史。

## 开发与发布边界

~~~sh
npm run check
python scripts/check_public_files.py --staged
~~~

按 DTO、DAO、服务、宿主和展示层划分，保持一个小项目。参见 [开发说明](docs/DEVELOPMENT.md)。

只公开源码、永久测试和合成/脱敏媒体。AGENTS、详细研究/进度、真实会话、凭据、数据库及临时实验保留本地。

## 授权与致谢

原创部分采用 [PolyForm Noncommercial 1.0.0](LICENSE)：**源码公开、非商业授权 / source-available**，不是 OSI 批准的开源许可。

学习参考 [Session Analyzer](https://github.com/Yijia-Zhou/session-analyzer)、[Codex Trace](https://github.com/PixelPaw-Labs/codex-trace)、[DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 和 [CC Switch](https://github.com/farion1231/cc-switch) 的事件组织与阅读思路；实现独立编写。依赖保留原许可，见 [第三方声明](THIRD_PARTY_NOTICES.md)。
