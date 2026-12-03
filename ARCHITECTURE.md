# 架构

浏览器 React 工作台通过同源 REST 操作资源，通过 /ws 接收持久化后的事件。SQLite 是任务状态、运行记录、日志、活动和设置的权威数据源。UI 在推送、重新连接和页面刷新时重新读取数据。

- `shared/` 保存 JSON 数据契约、状态枚举和执行接口。
- `server/data/` 管理版本化迁移、约束、默认 Agent 和持久化。
- `server/api/` 负责参数验证、资源生命周期与错误映射。
- `server/engine/` 实现调度、Mock Provider、事件、审批、取消、恢复与有限重试。
- `client/` 实现七个页面和统一的视觉组件。组件通过 HTTP 客户端访问服务。
- `tests/` 和模块测试覆盖数据库、接口、执行与浏览器场景。

一个任务可以有多次运行，每条日志属于某次运行。每次状态推进先提交 SQLite，再广播事件。批准是持久化的执行边界。调度器负责依赖、并发与角色可用性。删除项目只操作数据库记录。

选择 Node 24 内置 SQLite 驱动以减少 Windows 上原生扩展的编译依赖。生产使用单个本地 Node 进程。未来模型集成可替换 AgentProvider，真实代码执行需单独的隔离模块。

## 持久化与一致性

启动时启用 SQLite 外键和 WAL，按 `schema_migrations` 顺序在事务中应用迁移。第一次迁移创建设置和五个角色。迁移失败时回滚，遇到未知版本时拒绝启动。新增迁移应追加到版本列表末尾。

| 表 | 关系与用途 |
| --- | --- |
| projects | 本地目录、状态、创建与活动时间 |
| agents | 稳定的内置角色标识、自定义名称、能力和可用性 |
| tasks | 所属项目、可选负责人、优先级、截止时间和当前状态 |
| task_dependencies | 任务与前置任务组成联合主键，写入时检查同项目约束和环 |
| task_runs | 一次执行或重试对应一行，保存阶段、进度、计划、报告和错误 |
| task_logs | 关联任务、运行和可选 Agent，按时间读取 |
| activity_events | 记录事件类型、描述和可选关联对象，支持按条件过滤 |
| settings | 本机单例配置，目录由启动参数决定 |

写入使用参数化 SQL，Dashboard 用 Drizzle 构造统计查询。Store 在同步事务内暂存通知，提交成功后才向 LocalBus 发布。回滚会丢弃待发通知。独立锁文件 `engine-lock.sqlite` 持有 SQLite 排他事务，进程退出后操作系统释放锁。

## 调度和恢复

任务创建为 Pending。执行后建立 Ready 运行，调度器检查依赖、优先级和并发空位。每个 Agent 同一时刻只能领取一个阶段。Planner 完成计划后释放角色，任务进入 WaitingApproval。批准后开发、测试和审查依次运行，最终写入 Completed 和报告。运行失败进入 Failed，手动重试会创建新的运行。取消会中止提供商并阻止迟到的进度写入。

重启时引擎重新读取队列，释放中断运行中的角色占用，从最新持久化检查点继续。审批状态保持等待。Mock 的阶段操作可重复，未来真实工具必须独立处理副作用和幂等性。

## 接口与前端

生产由 Fastify 提供静态页面、REST 和 WebSocket。页面使用 hash 路由。开发时 Vite 转发同源请求。浏览器监听事件并合并短时间内的刷新请求，断线后退避重连，每 15 秒重新同步。用户可在请求失败后重试。

| 路径 | 操作 |
| --- | --- |
| `/api/health`、`/api/dashboard` | GET 服务状态和数据库统计 |
| `/api/projects`、`/api/agents`、`/api/tasks` | GET 列表、POST 创建；追加 `/:id` 后可 GET、PATCH、DELETE |
| `/api/directories` | POST 可选本机路径，返回当前目录、父目录和直接子目录 |
| `/api/tasks/:id/{execute,approve,pause,cancel,retry}` | POST 调度控制，暂停的运行通过 approve 恢复到原阶段 |
| `/api/tasks/:id/logs` | GET 日志，可按 runId 筛选 |
| `/api/activity` | GET 事件，可按 type、projectId、taskId、agentId 和 limit 筛选 |
| `/api/settings` | GET、PATCH 本地设置 |
| `/ws` | 推送事件类型、时间和资源标识，客户端按需重新读取持久记录 |

Zod 校验请求体、参数和查询。错误响应统一为 `{error:{code,message}}`。服务只绑定回环地址，检查 Host 和浏览器 Origin。日志和活动描述在写入前进行常见敏感格式脱敏。Mock 不调用 Shell。界面使用本地字体与资源。
