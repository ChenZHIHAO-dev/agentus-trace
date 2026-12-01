# 更新记录 / Changelog

版本以 [package.json](package.json) 与插件清单为准；详细个人开发进度留在本地。

## 0.1.3

- 修复固定阅读位置时只更新旧行、不接收新尾部的问题；新增记录提示保留阅读位置。详情保留旧内容异步刷新，避免慢响应被持续更新饿死。

- 输入、模型、工具概览支持正反向拖选、多条记录联动高亮、清除和Esc。
- 回合按Codex已记录边界固定编号，分页、筛选和折叠不重新从1编号；概览明确显示当前窗口的回合范围。同一执行回合可接收多条补充提问，不按提问拆轮；缺边界时保持未标识。
- 明确工具调用按同回合编号为工具步骤，调用与返回只计一次。无调用ID的孤立返回保留显示，不计额外调用。
- 底部会话统计、Token用量和上下文占用可分别展开。来源累计统计独立于分页，详情淘汰不重置计数。
- Token展示累计/最近请求、缓存读取/写入、未命中缓存输入、输出、推理子集和上下文比例；累计快照不反复相加。
- 展示已记录的回合/工具累计耗时、首Token平均延迟和加权回合均速。纯生成TPS与上下文分类拆分缺失时保持未记录。
- 统一Agent文案，归并消息互补镜像，保留真实重复提问和来源引用。
- 补充Windows实际入口、源码与安装副本的关系、更新及桌面重开异常说明。

English: stable Codex turn/tool-step numbering, range selection, compact session/Token/context statistics, pagination-independent counters and documented timing semantics.

## 0.1.1

- 修正Windows legacy插件配置相对工作目录，解决未展开占位符导致的os error267；完善原生入口与安装验证。

## 0.1.0

- 首版只读Codex日志解析、会话绑定、MCP Apps轨迹面板和可选本地合成预览。
