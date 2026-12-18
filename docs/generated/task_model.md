# AISupplyChainGalaxyCode Agent Integration Task Model

- Task ID: hf-lab-recommendation-first
- Goal: 优先尝试实验室推荐接口，在接口不可用时使用已有推荐算法，保持列表交互和图谱定位行为。
- Current Phase: Verify
- Status: COMPLETED

## Think
- 已登录用户刷新推荐时先请求实验室服务。原推荐算法和窗口交互保持不变。
- 检查网络等待、空响应、异步结果覆盖、图谱节点定位和凭证隔离。

## Execute
- `src/config.js` 指定推荐地址。`src/galaxy/service/hfApiClient.js` 复用 JSON 请求和超时处理。
- `src/galaxy/store/hfAccountStore.js` 按返回顺序匹配图谱节点，将同一份结果交给侧栏和窗口。无可用结果时才加载 HF 活动与热榜并调用现有 `computeRecommendations`。
- 窗口打开时复用正在进行的请求。新刷新或退出会使旧响应失效。没有新增事件、路由或渲染依赖。

## Verify
- AgentKit 状态检查、10 项 Python 测试、`npm run check:vibe` 和未压缩 Webpack 构建通过。
- 模拟网络验证远端优先、超时、空响应、无效数据、缓存、乱序响应和退出。浏览器验证搜索、推荐窗口、侧栏、节点详情及 HTTP 503 兜底。
- 生产压缩在变更前后均因 UglifyJS 解析 `marked/src/helpers.js:15` 失败。实验室服务尚未部署，未联调。
