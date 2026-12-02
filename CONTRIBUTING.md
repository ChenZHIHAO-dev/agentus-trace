# 参与开发

运行时使用TypeScript、Node.js 24与原生DOM。安装和维护命令见[README](README.md#快速入手)，预览见[使用说明](docs/USAGE.md)，本地修改安装、模块职责和构建检查见[开发说明](docs/DEVELOPMENT.md)。

本地功能验证使用 `node scripts/install.mjs` 安装当前源码；`node scripts/update.mjs` 安装的是公开发行版，不部署本地修改。仅修订文档时无需提升运行时版本或创建 Release。

1. 在独立分支修改，每次聚焦一个问题；Git保留历史，不提交备份副本。
2. 运行npm ci --ignore-scripts、npm run check；UI变化另做真实浏览器检查，合成宿主测试与原生桌面验收分别记录。
3. 使用人工合成测试数据。临时脚本、实验输出放.scratch；个人指令、详细计划和真实会话留在被忽略的本地目录。
4. 提交前检查git diff --staged，运行python scripts/check_public_files.py --staged。路径检查通过后仍需审阅内容。
5. 修改能力或安装方式时同步两种README、使用说明和CHANGELOG；借用第三方代码须保留来源与许可。

请在问题报告中给出版本、系统、发生步骤和预期结果。分享诊断材料前删除聊天正文、个人路径和凭据，尽量提供合成重现。

原创材料采用PolyForm Noncommercial 1.0.0，第三方依赖保留原许可；详见LICENSE和THIRD_PARTY_NOTICES.md。

English: Node.js 24 + TypeScript. Run npm run check, use synthetic fixtures, keep local instructions and private traces out of Git, and update bilingual documentation with behavior changes.
