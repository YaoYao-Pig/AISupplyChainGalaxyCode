# Handoff Note

- Task ID: hf-lab-recommendation-first
- Status: COMPLETED

## 前端接口
- `hfApiClient.fetchLabRecommendations(username, limit)` 向 `src/config.js` 中的 `recommendationUrl` 发送 JSON。默认地址为 `//8.159.137.183:8000/recommend`，方法为 `POST`。
- 请求示例为 `{"username":"demoqa","limit":16}`。请求不含登录令牌、浏览记录或图数据。
- 响应示例为 `{"recommendations":["Lab/Beta","Lab/Alpha"]}`。使用图谱中的完整模型 ID 和原始大小写。前端去重、排除本人模型，图谱加载后只展示匹配节点。若没有可用项则执行原算法。

## 验证
- 本地模拟验证了 2 秒超时、异常、顺序、缓存与旧请求失效。浏览器验证了远端和 503 兜底两种情况下的推荐及定位。
- 未压缩构建和模块边界检查通过。生产压缩的既有依赖问题见本次风险记录。

## 联调与回滚
- 服务部署时需允许前端来源的跨域预检和 JSON POST。使用 HTTPS 页面时服务需提供匹配地址的可信证书，也可将地址改为同源代理路径。
- 将 `recommendationUrl` 设为空字符串后重新构建即可直接使用原算法。原评分实现未改动。
