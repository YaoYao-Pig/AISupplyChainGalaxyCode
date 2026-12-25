# 推荐接口交接

任务 essp-recommend-public-integration 已完成。

公网入口为 https://ai-supplychain.x-lab.info/recommend 。浏览器按现有协议提交 JSON POST，发送 username 和 limit，默认取前 16 个候选。返回体只有 recommendations 字段，元素为完整模型仓库标识。请求不含 Hugging Face 令牌、图谱数据或本地浏览历史。

HTTPS 入口将 /recommend 转发到同机的只读服务。线上原有 app.js 由站点配置兼容旧推荐地址，代码库中的 src/config.js 直接使用正式域名。更换前端构建时，保留同域推荐路径与图谱数据路径。

后端按发布时的文档向量、ESSP 网络和历史统计预先计算排序。图谱版本为 v1_updated_links。对训练候选内的用户直接计算，对仅有池外仓库记录的用户按共同访问群体汇总候选，至少要求五个可用账号。缺少可用记录时返回空列表，前端继续现有降级流程。数据快照截至 2026 年 4 月 30 日，刷新页面不会自动追加新事件。

## 验证方式

运行 node tools/quality/check-essp-recommendations.js 检查本地契约，实网核查时先将环境变量 GALAXY_SMOKE_USERNAME 设为已知公开测试账号，再增加 --live 请求网站及其公开标签文件。运行 npm run check:vibe 检查模块边界。页面实测使用本机的模拟身份与小图谱，推荐请求访问公网服务，完成 16 张卡片展示、切换、三维定位与退出。

## 回滚

将 recommendationUrl 设为空串并重新构建，前端即可直接使用本地推荐。线上配置可用本次发布前的备份恢复，再验证 Nginx 配置并平滑重载。未在该仓库中保存任何用户索引、模型权重或部署凭据。
