## Decision Log Entry
- Task ID: ui-style-unification-20260316
- Step: 1
- Decision: Use `DraggableWindow` as the single popup shell instead of styling each window separately.
- Rationale: The shared shell already wraps most popup types, so visual consistency is cheapest and lowest risk there.

## Decision Log Entry
- Task ID: ui-style-unification-20260316
- Step: 2
- Decision: Keep search behavior unchanged and only add styling hooks/classes.
- Rationale: The request is format unification, not search feature redesign; preserving `searchBoxModel` avoids behavior regressions.

## Decision Log Entry
- Task ID: ui-style-unification-20260316
- Step: 3
- Decision: Replace inheritance risk inline styles with stylesheet classes.
- Rationale: That popup was the most visually isolated component and inline styles made future consistency harder.


## Decision Log Entry
- Task ID: agentkit-mandatory-bootstrap
- Step: 2
- Decision: COMPLETED
- Rationale: Task bootstrapped through AgentKit pipeline: Make repository tasks enter AgentKit pipeline before implementation begins


## Decision Log Entry
- Task ID: starter-task-001
- Step: 1
- Decision: COMPLETED
- Rationale: Action executed successfully.


## Decision Log Entry
- Task ID: agentkit-mandatory-bootstrap
- Step: 3
- Decision: COMPLETED
- Rationale: Task bootstrapped through AgentKit pipeline: Make repository tasks enter AgentKit pipeline before implementation begins


## Decision Log Entry
- Task ID: agentkit-mandatory-entrypoint
- Step: 1
- Decision: COMPLETED
- Rationale: Task bootstrapped through AgentKit pipeline: Make repository tasks enter AgentKit pipeline before implementation begins


## Decision Log Entry
- Task ID: progress-bar-for-loading-overlay
- Step: 1
- Decision: COMPLETED
- Rationale: Task bootstrapped through AgentKit pipeline: Replace startup numeric loading indicator with a progress bar and move it to an adaptive top-left position that avoids the search box


## Decision Log Entry
- Task ID: avoid-node-detail-panel-overlap
- Step: 1
- Decision: COMPLETED
- Rationale: Task bootstrapped through AgentKit pipeline: Keep the bottom-left node detail panel visible when the left sidebar is present so the sidebar no longer covers it


## Decision Log Entry
- Task ID: restore-bottom-left-node-detail-placement
- Step: 1
- Decision: COMPLETED
- Rationale: Task bootstrapped through AgentKit pipeline: Keep the node detail panel anchored at the bottom-left while still avoiding overlap with the left sidebar


## Decision Log Entry
- Task ID: diagnose-pipeline-invalid-string-length
- Step: 1
- Decision: COMPLETED
- Rationale: Task bootstrapped through AgentKit pipeline: Investigate hf-data pipeline failure with RangeError: Invalid string length after compliance analysis, identify root cause, and prepare a safe fix path.


## Decision Log Entry
- Task ID: diagnose-pipeline-invalid-string-length
- Step: 2
- Decision: Replace one-shot JSON writes with streamed output for large node and compliance payloads.
- Rationale: The failure occurs in JSON.stringify during fs.writeJson on oversized objects, so streaming removes the large intermediate string without changing the downstream file shape.


## Decision Log Entry
- Task ID: make-hf-data-filter-deterministic
- Step: 1
- Decision: COMPLETED
- Rationale: Task bootstrapped through AgentKit pipeline: Remove nondeterministic node filtering in hf-data so repeated pipeline runs produce stable filtered input sizes and easier debugging.


## Decision Log Entry
- Task ID: reset-stale-layout-resume-snapshots
- Step: 1
- Decision: COMPLETED
- Rationale: Task bootstrapped through AgentKit pipeline: Prevent hf-data convert_script.js from resuming ngraph layout from stale .bin snapshots when graph node counts change across runs.


## Decision Log Entry
- Task ID: task
- Step: 1
- Decision: COMPLETED
- Rationale: Task bootstrapped through AgentKit pipeline: 根据现有源码和功能效果，按模块整理项目技术文档并写入 docs 目录，保持技术文档风格且贴近人工写作语气

## Decision Log Entry
- Task ID: task
- Step: 2
- Decision: 按“系统总览 + 数据流 + 模块分册 + 功能工作流”组织文档，而不是只按目录平铺文件说明。
- Rationale: 用户要的是后续能维护项目的文档，不只是目录清单；把源码结构和用户可见功能一起写清楚，文档才有实际使用价值。

## Decision Log Entry
- Task ID: task
- Step: 3
- Decision: 正式整理稿落在 `docs/`，不顺手修改应用内 `/docs` 页面的数据来源。
- Rationale: 当前任务是整理仓库文档，不是重做文档系统；继续扩到 `src/docs` 路由层会放大影响面，也会混淆“业务改动”和“文档整理”。


## Decision Log Entry
- Task ID: task
- Step: 1
- Decision: COMPLETED
- Rationale: Task bootstrapped through AgentKit pipeline: 根据现有源码和功能效果，按模块整理项目技术文档并写入 docs 目录，保持技术文档风格且贴近人工写作语气

## Decision Log Entry
- Task ID: task
- Step: 4
- Decision: 文档浏览器只接入 `docs/` 下的正式文档白名单，不把 `docs/generated/` 和 `docs/templates/` 直接暴露到前端。
- Rationale: 用户要的是可直接阅读的正式文档，不是任务状态快照和模板源文件；白名单方式比扫整个 `docs/` 目录更稳，也更容易控噪。

## Decision Log Entry
- Task ID: task
- Step: 5
- Decision: 保留现有 `DocsPage` UI，只替换 Markdown 来源和少量提示文案。
- Rationale: 这次任务的目标是打通正式文档浏览，不是重做文档浏览器；改来源层风险最小，也不影响现有路由和交互习惯。


## Decision Log Entry
- Task ID: group-doc-browser-sections
- Step: 1
- Decision: COMPLETED
- Rationale: Task bootstrapped through AgentKit pipeline: 让应用内文档浏览器按正式文档和历史文档分组展示，同时保留 docs 作为正式来源、src/docs 作为历史来源

## Decision Log Entry
- Task ID: group-doc-browser-sections
- Step: 2
- Decision: 不把历史文档立刻迁移到 `docs/legacy/`，而是在浏览器层先按来源分组。
- Rationale: 这轮目标是改善阅读入口，不是做文档迁移；先分组能立刻让正式文档和历史文档并存且边界清晰，影响最小。

## Decision Log Entry
- Task ID: group-doc-browser-sections
- Step: 3
- Decision: 继续使用单一 `docs` 状态数组和现有 `activeIndex` / `doc=` 深链，只在渲染前按 `section` 分组。
- Rationale: 这样可以复用现有搜索、选中、正文渲染和 TOC 逻辑，避免为了分组把文档浏览器内部状态整体重写。


## Decision Log Entry
- Task ID: frontend-docs-file-tree-display
- Step: 1
- Decision: COMPLETED
- Rationale: Task bootstrapped through AgentKit pipeline: Make the project documentation frontend preserve and display per-file structure instead of a flattened list.

## Decision Log Entry
- Task ID: frontend-docs-file-tree-display
- Step: 2
- Decision: 在 `DocsPage` 渲染层按 section 内的相对路径构建目录树，而不是改动文档来源或新增 store。
- Rationale: 当前文档数据本身已经保留 `filePath`，结构信息丢失发生在侧边栏渲染阶段；直接基于路径构树可以最小改动恢复层级，同时保留搜索、`doc=` 深链和正文 TOC。

## Decision Log Entry
- Task ID: frontend-docs-file-tree-display
- Step: 3
- Decision: 目录树默认展开，仅增加视觉层级，不引入新的折叠状态管理。
- Rationale: 这轮目标是恢复文件结构感知，不是扩展新的交互状态；默认展开实现更稳，也避免额外状态影响移动端和深链选择行为。


## Decision Log Entry
- Task ID: fix-sidebar-license-metadata-missing
- Step: 1
- Decision: COMPLETED
- Rationale: Task bootstrapped through AgentKit pipeline: Restore license and related metadata display in the right sidebar node details without breaking existing download/like rendering.

## Decision Log Entry
- Task ID: fix-sidebar-license-metadata-missing
- Step: 2
- Decision: Introduce a small shared license resolver and use it in the sidebar view-model path instead of patching `SidebarView.jsx` itself.
- Rationale: The render layer was still intact; the regression was upstream in metadata resolution, so fixing the shared data path restores the license row without changing sidebar presentation behavior.

## Decision Log Entry
- Task ID: fix-sidebar-license-metadata-missing
- Step: 3
- Decision: Preserve the existing precedence of `license:` tag and `nodeData.license`, and only fall back to `fixed_license` when those are missing.
- Rationale: This restores missing data for newer payloads while minimizing behavior changes for graphs that already render the expected license value.

## Decision Log Entry
- Task ID: fix-sidebar-license-metadata-missing
- Step: 4
- Decision: Change the shared resolver to prefer `license_name` over normalized `fixed_license` for sidebar display.
- Rationale: `fixed_license` is produced for compliance analysis and can legitimately collapse many nodes to placeholders like `None`; the sidebar should show the user-facing license text instead.

## Decision Log Entry
- Task ID: fix-sidebar-license-metadata-missing
- Step: 5
- Decision: Treat placeholder license tags such as `license:None` as invalid display values and continue resolving from `license_name` / raw `license`.
- Rationale: The Python export pipeline derives `license` from tags and writes `None` when no concrete license tag exists, while `license_name` can still contain the human-readable license text needed by the sidebar.


## Decision Log Entry
- Task ID: repair-export-pipeline-regressions
- Step: 1
- Decision: COMPLETED
- Rationale: Task bootstrapped through AgentKit pipeline: Fix export-script-driven regressions affecting sidebar license display, conflict highlighting, and timeline behavior without breaking the existing graph UI.

## Decision Log Entry
- Task ID: repair-export-pipeline-regressions
- Step: 2
- Decision: Add a frontend-side compatibility normalization layer in `graph.js` instead of relying only on a future re-export.
- Rationale: The user already has broken exported data; normalizing at load time restores current datasets immediately while preserving compatibility with older correct exports.

## Decision Log Entry
- Task ID: repair-export-pipeline-regressions
- Step: 3
- Decision: Restore the export contract in `hf-data/convert_script.js` by writing scalar license fields and array-shaped `nodeData.json`.
- Rationale: The regression came from data contract drift, not UI intent; fixing the exporter prevents the same timeline/conflict/license breakage from recurring on the next export.

## Decision Log Entry
- Task ID: repair-export-pipeline-regressions
- Step: 4
- Decision: Route `licenseComplianceStore` and `licenseStore` through the shared license resolver instead of relying on their own legacy tag parsing.
- Rationale: Load-time normalization alone was insufficient because conflict highlighting and license statistics still bypassed the compatibility path and kept reintroducing placeholder values.

## Decision Log Entry
- Task ID: repair-export-pipeline-regressions
- Step: 5
- Decision: Normalize `createdAt` and `lastModified` inside `graph.js` during node record hydration.
- Rationale: Timeline and community-by-date logic compare JavaScript dates directly; old exports can contain numeric or numeric-string timestamps that need canonical ISO conversion at the compatibility boundary.


## Decision Log Entry
- Task ID: hf-account-login-and-project-recommendation
- Step: 1
- Decision: COMPLETED
- Rationale: Task bootstrapped through AgentKit pipeline: Support Hugging Face OAuth and token login, combine recent in-app interactions with HF user activity and trending models for weighted recommendations without showing algorithm text in UI

## Decision Log Entry
- Task ID: hf-account-login-and-project-recommendation
- Step: 2
- Decision: Support both Hugging Face OAuth 2.0 (PKCE) and Access Token login in pure frontend via `hfApiClient.js` and `hfAccountStore.js`.
- Rationale: Allows immediate deployment and remote testing as a static build without requiring a separate backend daemon, while supporting both one-click token testing and OAuth 2.0 PKCE redirects.

## Decision Log Entry
- Task ID: hf-account-login-and-project-recommendation
- Step: 3
- Decision: Combine rolling time-windowed in-app interactions with Hugging Face account activity and live Hugging Face trending models inside `recommendationEngine.js`, keeping all scoring/logic invisible in the UI.
- Rationale: Satisfies personalized tag/domain + trending weighted recommendations while keeping the user interface clean and free of any recommendation logic explanations, weights, or score labels.

## Decision Log Entry
- Task ID: hf-account-login-and-project-recommendation
- Step: 4
- Decision: Propagate live Hugging Face trending heat onto loaded Galaxy graph nodes and add explicit selection state plus a dedicated "Jump to Galaxy Position" button in `RecommendationWindow` and `LeftSidebarView`.
- Rationale: Ensures every recommended item corresponds to an actual 3D node in the loaded galaxy snapshot and lets users select any recommendation and fly directly to its 3D coordinates without the window obscuring the viewport center.


## Decision Log Entry
- Task ID: hf-lab-recommendation-first
- Step: 1
- Decision: COMPLETED
- Rationale: Task bootstrapped through AgentKit pipeline: 优先尝试实验室推荐接口，在接口不可用时使用已有推荐算法，保持列表交互和图谱定位行为。

## hf-lab-recommendation-first · 接口与降级
- 用户确认服务器为 `8.159.137.183`，暂用端口 `8000`。路径暂定 `POST /recommend`，协议跟随页面。
- 请求只包含用户名和条数。服务端按顺序返回模型 ID，前端从当前图谱读取节点、标签和统计数据。
- 实验室请求最多等待 2 秒。有可用结果时保留其顺序，跳过 HF 活动、热榜和本地评分。请求失败或无可用 ID 时沿用原算法。

## essp-recommend-public-integration · 公网接入

原前端采用 IP 与独立端口。现有站点使用 HTTPS 域名下的 /recommend，开发分支同步使用该域名。线上保留服务失效后本地降级，访问请求只包含用户名和条数。

训练主机生成可匹配线上图谱的排序快照，公网节点按账号查询，无需在站点上加载神经网络。历史推荐算法、节点跳转事件及用户已有界面改动均予以保留。
