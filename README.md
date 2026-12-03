# AgentDock

**The AI Development Command Center** · Phase 01 · 0.1.0

AgentDock 是本地优先的开发工作台。你可以登记本机项目、配置 Agent、提交自然语言任务、审批执行计划，并在浏览器中跟踪每个阶段。当前内置 Mock Provider，按固定检查点模拟开发、测试和审查。任务状态、审批、日志、失败重试和报告均写入本机 SQLite。

![运行过一个任务后的工作台](docs/screenshots/dashboard.png)

![等待用户批准计划的指挥中心](docs/screenshots/command-center.png)

截图来自独立测试工作区。首次启动时会创建五个默认 Agent，项目和任务从零开始。

## 安装与启动

准备 Node.js 24.12 或更高版本和 pnpm 11。验收使用 Node.js 24.18 和 pnpm 11.25。缺少包管理器时可运行 `npm install --global pnpm@11.25.0`。首次安装需要访问 npm 仓库。

Windows 可直接双击根目录的 `start.cmd`。脚本会在缺少依赖或构建产物时安装、构建，随后在当前窗口运行服务。也可以在项目根目录逐条执行以下命令。

```sh
pnpm install --frozen-lockfile
pnpm run build
pnpm start
```

打开 [本地工作台](http://127.0.0.1:4317/)。在前台运行时按 Ctrl+C 停止。源码更新后重新执行构建。Windows PowerShell 若限制脚本执行，可将命令中的 `pnpm` 写成 `pnpm.cmd`。

默认数据文件是 `.agentdock/agentdock.sqlite`。同一目录同时只允许一个执行引擎。需要切换目录或端口时，先停止当前实例，再设置环境变量。

```powershell
$env:AGENTDOCK_DATA_DIR = 'D:\AgentData'
$env:AGENTDOCK_PORT = '4318'
pnpm.cmd start
```

备份时先停止服务，复制整个数据目录。删除项目会移除对应的数据库记录和任务历史，保留磁盘上的项目文件。

## 第一次运行

1. 在 **Projects → New project** 填写名称。输入已有目录的绝对路径，或点 **Browse folders**，选择后点 **Use this folder**。跨盘时可先填盘符根目录。
2. 在 **Agents** 查看 Planner、Developer、Designer、Tester 和 Reviewer。可以编辑角色、能力标签和可用性，也可以新建自定义 Agent。
3. 打开 **Command Center**，选择项目，输入 `Build a modern 3D game website with interactive scenes.`，点击 **Execute**。
4. Planner 生成计划后，检查内容并点击 **Approve plan**。审批前可刷新页面，系统会继续等待。右侧的 **Run logs** 和 **Task events** 展示执行过程。
5. Developer、Tester、Reviewer 依次完成模拟阶段。查看 **Final report**，刷新或重启后可在 **Tasks → Execution history** 找回每次尝试的报告与日志。

## 页面与行为

| 页面 | 用途 |
| --- | --- |
| Dashboard | 查看项目、Agent、进行中与结束任务、最近活动和按 UTC 日期汇总的七日执行趋势 |
| Projects | 新建、打开、编辑、归档和移除本地项目记录 |
| Agents | 编辑默认角色，创建、启停和删除自定义 Agent |
| Tasks | 分配负责人、设置优先级和截止时间、选择同项目依赖，执行、取消或重试任务 |
| Command Center | 提交指令、审批、查看人员状态、进度、运行时间、日志和报告 |
| Activity | 按项目、类型、关键字筛选历史事件，展开查看关联对象 |
| Settings | 配置名称、主题、并发数、模拟速度、重试上限、隐私偏好和日志保留时间 |

按 Ctrl+K 或 ⌘K 搜索页面和资源。任务开始前可编辑。指定负责人会让该 Agent 承担开发阶段。Designer 可作为负责人参与。前置任务完成后，调度器才会启动依赖它的任务。截止时间用于记录和展示。

体验失败重试时，可在空闲状态禁用 Tester，提交并批准一个测试任务。查看失败记录后重新启用 Tester，点击 **Retry task** 并批准新计划。默认上限为两次手动重试。

## 技术栈与目录

前端使用 React、严格模式 TypeScript、Vite、Tailwind CSS、Lucide 和本地打包字体。按钮采用 shadcn/ui 常用的 Radix Slot 与 CVA 组合方式，弹窗使用原生 dialog。后端使用 Fastify、Zod、REST、WebSocket、Node 内置 SQLite 和 Drizzle 查询构造器。使用参数化 SQL 实现写入、迁移和调度事务，减少 Windows 原生驱动安装依赖。

| 路径 | 内容 |
| --- | --- |
| `client/` | 应用外壳、七个页面、管理表单、实时刷新和样式 |
| `server/api/` | HTTP 路由、输入校验 |
| `server/data/` | SQLite 迁移、资源操作、脱敏和统计 |
| `server/engine/` | 调度、执行器、提供商、检查点与独占锁 |
| `shared/` | JSON 类型、接口、错误和事件总线 |
| `scripts/`、`start.cmd` | 开发和 Windows 启动入口 |
| `tests/` | Vitest、真实传输测试、Playwright 浏览器测试 |
| `docs/screenshots/` | 实际运行截图 |

## 开发与验证

先停止使用相同数据目录的实例。执行 `pnpm dev` 后打开 [开发页面](http://127.0.0.1:5173/)。Vite 代理 REST 和 WebSocket，后端由 Node 监听源码变化。建议通过环境变量为开发实例分配单独数据目录。

```sh
pnpm run typecheck
pnpm run lint
pnpm run build
pnpm test
pnpm run test:e2e
```

浏览器测试使用最新构建。Windows 默认使用标准路径下的 Chrome。其他环境先运行 `pnpm exec playwright install chromium`，或用 `AGENTDOCK_BROWSER_CHANNEL` 指定已安装的浏览器通道。每项测试会创建独立临时数据目录。设置 `AGENTDOCK_CAPTURE=1` 再运行浏览器测试可以更新文档截图。

## 路线图与贡献

Phase 02 优先接入只生成计划的真实模型，验证结构化输出与人工审批，再建设隔离工作区、变更预览和可回滚的执行能力。更完整的建议见 [后续计划与限制](KNOWN_ISSUES.md)。

提交贡献前请说明复现步骤或使用场景，保持共享类型、接口和迁移兼容，给关键行为添加测试。运行上述检查并在变更说明中附结果。界面调整请附截图。提交前排除本机数据库、环境变量文件和凭据。公开发布前需由项目所有者确定开源许可证。

更多资料见 [项目概览](PROJECT_OVERVIEW.md)、[架构](ARCHITECTURE.md)、[开发进度](DEVELOPMENT_PLAN.md)、[验收报告](TEST_REPORT.md) 和 [变更记录](CHANGELOG.md)。
