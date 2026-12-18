# AISupplyChainGalaxyCode AgentKit Project Charter

- Task ID: hf-lab-recommendation-first
- Mission: HF lab recommendation first
- Goal: 优先尝试实验室推荐接口，在接口不可用时使用已有推荐算法，保持列表交互和图谱定位行为。

## Scope
本次仅调整前端推荐请求、配置及 HF 账号状态管理。保留原评分算法、界面和图谱渲染逻辑。

## Constraints
- 保留工作区中已有的推荐与界面改动
- 不添加代码注释，不部署服务

## Success Criteria
- 有效远端推荐优先，失败或超时才走原算法
- 验证推荐分支和模块边界
