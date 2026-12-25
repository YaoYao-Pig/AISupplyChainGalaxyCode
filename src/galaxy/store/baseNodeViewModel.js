// src/galaxy/store/baseNodeViewModel.js

import getGraphSpecificInfo from './graphSepcific/graphSpecificInfo.js';
import scene from './sceneStore.js';
import formatNumber from '../utils/formatNumber.js';
import buildUpstreamGraph from '../utils/upstreamGraph.js';

export default getBaseNodeViewModel;

function getBaseNodeViewModel(nodeId) {
    var graphName = scene.getGraphName();
    var graphSpecificInfo = getGraphSpecificInfo(graphName);
    var nodeInfo = scene.getNodeInfo(nodeId) || { name: 'loading...', id: nodeId, in: 0, out: 0};
    var nodeData = {};
    const graphModel = scene.getGraph();

    if (graphModel && typeof graphModel.getNodeData === 'function') {
        const data = graphModel.getNodeData(nodeId);
        if (data) { nodeData = data; }
    }

    // --- [修复 1] 获取合规性数据 (之前这里缺失了！) ---
    let compliance = { isCompliant: true, risks: [], reasons: [] };
    if (graphModel && typeof graphModel.getComplianceDetails === 'function') {
        compliance = graphModel.getComplianceDetails(nodeId);
    }
    // --------------------------------------------------

    const prefixes = {
        license: 'license:',
        base_model: 'base_model:',
        region: 'region:',
        arxiv: 'arxiv:'
    };

    const topology = buildUpstreamGraph(graphModel, nodeInfo.id, false);
    const resolvedLicense = topology.nodes.length ? topology.nodes[0].license : 'N/A';

    const generalTags = (nodeData.tags || []).filter(t => !Object.values(prefixes).some(p => typeof t ==='string' && t.startsWith(p)));
    const regions = (nodeData.tags || []).filter(t => typeof t === 'string' && t.startsWith(prefixes.region)).map(t => t.substring(prefixes.region.length));
    const arxivs = (nodeData.tags || []).filter(t => typeof t === 'string' && t.startsWith(prefixes.arxiv)).map(t => t.substring(prefixes.arxiv.length));

    return {
        name: nodeInfo.name,
        id: nodeInfo.id,
        inDegree: formatNumber(nodeInfo.in || 0),
        outDegree: formatNumber(nodeInfo.out || 0),
        author: nodeData.author,
        license: resolvedLicense,
        downloads: formatNumber(nodeData.downloads || 0),
        likes: formatNumber(nodeData.likes || 0),
        tags: generalTags,
        regions: regions,
        arxivs: arxivs,
        inheritanceChain: topology.nodes,
        upstream: topology,
        // --- [修复 2] 必须返回 compliance 字段 ---
        compliance: compliance 
        // ----------------------------------------
    };
}
