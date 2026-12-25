# 功能工作流速查

这份文档不按目录讲，而是按实际使用动作讲。适合在改需求前先对照一遍，看看自己会碰到哪条链路。

## 1. 打开图谱

用户进入 `/galaxy/:name` 后：

- `galaxyPage.jsx` 根据路由名触发图下载。
- `graphLoader.js` 拉取静态图数据。
- `sceneStore.js` 保存模型并广播完成事件。
- `scene.jsx` 把各层 UI 叠到画布上。

如果这条链路有问题，通常表现为加载层卡住、画布空白、窗口和侧栏都不工作。

## 2. 搜索节点

入口：

- 顶部搜索框。

链路：

- `searchBoxView.jsx`
- `searchBoxModel.js`
- `scene.find()`
- 结果列表点击后触发 `selectNode`

效果：

- 展示结果列表。
- 点击结果后聚焦节点。
- 节点详情和邻居高亮同步更新。

## 3. 查看节点详情

入口：

- 画布点击节点。
- 搜索结果点击节点。

链路：

- `renderer.js` 触发 `selectNode`
- `nodeDetailsStore.js` 组装 `sidebarData`
- `nodeDetailsView.jsx` 选择模板并展示

效果：

- 展示节点基础信息、标签、许可证、地区、论文等信息。
- 展示继承链。
- 展示合规风险和跳转按钮。

图中每条复用边从子模型指向父模型。详情里的「入边 · 子模型」列出直接复用了当前模型的模型，「出边 · 父模型」列出当前模型直接复用的来源。每组超过 50 项时可翻页，也可输入模型名筛选整个列表。按 Esc 清空筛选。

## 4. 做全局许可证分析

入口：

- 左侧栏 `Insight` 区。

对应能力：

- License Stats
- Compliance Report
- Compliance Stats

数据来源：

- `licenseStore.js`
- `licenseComplianceStore.js`

表现形式：

- 分布列表。
- 冲突报告表格。
- 按许可证聚合的冲突统计。

## 5. 检查局部继承与合规风险

入口：

- 先选中节点，再从详情或相关动作进入。

对应能力：

- 节点详情中的继承链。
- Inheritance Risk 窗口。
- 局部 Compliance Graph。

例如，要核查某个模型的许可证声明在哪一跳发生变化，可以按下面的步骤操作。

1. 选中目标模型，点击「查看局部合规图」。窗口沿快照中记录的边显示可达的上游模型。只有标签引用、没有对应边的来源会单独提示。
2. 在「追溯至」中选择上游来源。若多个直接父模型都能到达该来源，可在「经直接父模型」中切换分支。每个直接父模型提供一条最短路径。同一祖先可以出现在长度不同的路径上，侧栏显示它与目标之间的最少跳数。
3. 用「上一跳」和「下一跳」核对当前边的复用方式及两端的许可证声明。切换到全图后可用「定位此跳」找回这条边。折叠分支后，其他路径仍可到达的共同祖先会保留。

侧栏和局部图保留原始声明中的 `other`，缺少声明时显示 `N/A`，不采用 `fixed_license` 补值。全局许可统计沿用原有的取值规则，显示可能不同。相邻模型的声明不同本身不能判定违规。

## 6. 做路径合规分析

入口：

- 搜索框右侧的路径分析按钮。

链路：

- `showPathfindingWindow`
- `PathfindingWindow.jsx`
- `scene.getGraph().findShortestPath()`
- `licenseUtils` 做兼容判断
- `scene.findAlternativeModels()` 推荐替代模型

效果：

- 路径节点逐个显示。
- 冲突节点标红。
- 可直接定位到冲突节点或替代模型。

## 7. 切换视图模式

入口：

- 左侧栏 `Views` 区。

现有模式：

- Task Type View
- Highlight Core Models
- Show Communities
- Highlight Conflicts
- Toggle Timeline

底层主要由 `renderer.js` 和 `timelineStore.js` 承接。

## 8. 风险与洞察类视图

入口：

- 左侧栏 `Insight` 区。

现有能力：

- Risk Heatmap
- Key Node Ranking
- Impact Scope

这几项不是单纯换颜色，它们会同时改动渲染效果、窗口列表，甚至影响社区视图和节点聚焦。

## 9. 导航辅助

系统里还有几项容易被忽略但很实用的辅助能力：

- 小地图：看局部空间位置。
- `Backspace` 回退相机历史。
- `H` 打开帮助。
- `T` 切换聚类标签。
- 中英双语切换。

如果用户反馈“图能看见但不好用”，问题往往不在图数据本身，而在这些辅助链路。
