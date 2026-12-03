# Code Alive 代码生命体

Code Alive 是人机交互课程实验三的本地 Web 应用。它在浏览器里运行 Python，把源代码、数据实体、控制台和执行时间轴联动起来。访客可运行临时实验。登录后，项目和演示快照保存在 SQLite 中。

## Windows 快速启动

需要 Python 3.11 或更新的兼容版本、Node.js 22.12 或更新的版本、npm 和现代 Chrome 或 Edge。首次安装依赖需要网络。Python 运行所需的 Pyodide 资源随 npm 安装复制到本地，案例和数据库也在本机。

在项目根目录双击 `Start-CodeAlive.cmd`，或在 PowerShell 执行

```powershell
.\Start-CodeAlive.cmd
```

启动后访问 [本地应用](http://127.0.0.1:5173)。后端健康检查位于 [本地 API](http://127.0.0.1:8765/api/health)。窗口中按 Ctrl+C 停止服务，日志在 `.runtime`。已安装依赖时可用 `.\Start-CodeAlive.cmd -SkipInstall` 启动。修改前端时加 `-Dev` 使用热更新。

## 分别启动

后端 PowerShell

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m app.manage init
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8765
```

前端 PowerShell

```powershell
cd frontend
npm ci
npm run dev
```

初始化包括 Alembic 迁移及 35 个案例导入；重复初始化保留已有项目及管理员对案例的修改。默认数据库位于 `backend/data/code-alive.sqlite3`。更改数据库路径或端口时请参照 `.env.example`。环境变量在启动 PowerShell 中设置。

## 同伴测试部署

同伴测试使用单独的 SQLite 数据库和测试码。公网入口需提供 HTTPS，并将请求转发到单独启动的 `app.public:app`。访问者输入测试码后，可以注册自己的账户、运行 Python、保存项目并回放。Python 在访问者浏览器的隔离 iframe 和 Worker 中运行。

在 `frontend` 设置 `VITE_CODE_ALIVE_PUBLIC=1`，然后运行 `npm run build -- --outDir ../.runtime/public-dist`。启动公网实例前设置以下环境变量，并在 `backend` 用 `python -m app.manage init` 建立新的测试数据库。

| 变量 | 值 |
| --- | --- |
| `CODE_ALIVE_PUBLIC_ORIGIN` | 对外提供的完整 HTTPS 站点来源 |
| `CODE_ALIVE_ORIGINS` | 与对外 HTTPS 来源完全相同 |
| `CODE_ALIVE_COOKIE_SECURE` | `1` |
| `CODE_ALIVE_PUBLIC_DIST` | 同伴测试构建输出的绝对路径 |
| `CODE_ALIVE_DB` | 新建测试数据库的绝对路径 |
| `CODE_ALIVE_TEST_ACCESS_CODE` | 至少 16 字符的随机测试码，单独发给测试同伴 |

启动测试实例时可以使用 `python -m uvicorn app.public:app --host 127.0.0.1 --port 8780`，让 HTTPS 转发服务只指向这个端口。临时链接依赖转发进程和测试实例持续运行。

### GitHub Codespaces

把源码放进 GitHub 仓库后，用根目录的开发容器配置创建 Codespace。启动时会构建并运行独立测试站。到 Codespace 的 Ports 面板，将 Code Alive 的 8780 端口设为 Public，复制 HTTPS 地址。运行 `bash scripts/codespaces-test.sh code` 读取测试码，再单独发给同伴。端口默认私有，Codespace 停止后链接暂停服务。

## 创建管理员

在 `backend` 中执行以下命令，按提示输入专用密码。注册页创建普通用户。

```powershell
$env:CODE_ALIVE_ADMIN_NAME = "course-admin"
$env:CODE_ALIVE_ADMIN_EMAIL = "admin@example.com"
.\.venv\Scripts\python.exe -m app.manage admin
```

## 演示与功能

- 首页冒泡排序由浏览器真实执行，支持播放、暂停和步进。
- 实验室可编辑、导入和保存 Python、C、C++、Java、JavaScript。Python 支持`input()`、执行追踪、断点回放、数据实体定位和错误反馈。
- 受支持的算法默认播放问题场景，可随时切换到逐行调试。详见[场景架构与支持清单](docs/11_场景架构与支持清单.md)和[场景升级验收](docs/12_场景升级验收.md)。
- 实验室支持为陌生 Python 程序自动组合实体，也可从「自定义演示」编辑、预览并保存场景。见[通用引擎与配置示例](docs/13_通用实体化引擎.md)和[陌生算法验收](docs/14_陌生算法场景验收.md)。
- 算法库可分类、筛选或收藏。算法对比共用测试输入，两侧可独立播放。
- 登录后可保存、自动保存、复制、导入、导出、软删除和恢复项目，演示记录按运行当时的源码回放。
- 学习帮助、个人设置和管理后台可通过导航及账户菜单访问。管理接口在服务端验证角色。

## 测试

在 `backend` 运行后端测试，在项目根运行案例和原生 Python 轨迹测试，再在 `frontend` 构建并运行浏览器用例。浏览器用例需要已启动的前后端，会创建测试账户及项目。数据库验证可使用独立的 `CODE_ALIVE_DB` 路径。

```powershell
# backend
.\.venv\Scripts\python.exe -m pip install -r requirements-test.txt
.\.venv\Scripts\python.exe -m pytest -q

# frontend (服务启动后)
npm run build
npm test
```

具体命令和证据见 [测试报告](docs/06_测试报告.md)，答辩流程见 [课程答辩指南](docs/09_课程答辩指南.md)。

## 常见问题

- 页面提示后端连接失败时，检查 8765 端口和 `.runtime/backend-error.log`。确认前端和后端都已启动。
- 无法启动 Python 时，确认 `frontend/public/pyodide` 包含 WASM、标准库及锁文件。可在 `frontend` 执行 `node scripts/prepare-runtime.mjs` 重新复制。
- `EOFError` 表示输入行已用完。每次 `input()` 消耗一行。
- 如项目自动保存失败，当前草稿仍可在同一浏览器恢复。网络恢复后点击「重新保存」。
- 执行只在 `127.0.0.1` 或 `localhost` 开放，供可信本地教学使用。执行规则和显示边界见 [执行与动画引擎说明](docs/05_执行与动画引擎说明.md)。

## 工程目录

| 路径 | 用途 |
| --- | --- |
| `frontend/src` | Vue 页面、Monaco 编辑器、Worker 调用、可视化、播放控制 |
| `backend/app`、`backend/migrations` | FastAPI、SQLAlchemy、认证及 Alembic |
| `examples` | 可运行的 Python 案例与输出测试 |
| `docs`、`screenshots` | 课程交付文档与浏览器实测证据 |
| `scripts` | Windows 本地启动脚本 |

