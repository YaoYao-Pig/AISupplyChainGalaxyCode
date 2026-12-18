# Risk Register

- Task ID: hf-lab-recommendation-first

## Risks
- 服务尚未部署。跨域、HTTPS、网络超时或模型 ID 与当前图谱不一致都可能导致推荐不可用。
- Node 23 下旧版 clean-css 使用已移除的 util.isRegExp。Node 18 下生产压缩在改动前后均因 UglifyJS 无法解析 marked/src/helpers.js 第 15 行而失败。

## Mitigations
- 请求限时 2 秒，失败或无可用结果时执行原算法。部署时核对协议、跨域预检和模型 ID。保留清空地址的开关。
- 已用 Node 18 验证未压缩构建和本地浏览器交互，未调整构建依赖。
