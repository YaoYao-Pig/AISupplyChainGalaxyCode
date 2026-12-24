
import appEvents from '../service/appEvents.js';
import scene from '../store/sceneStore.js';
import DegreeWindowViewModel from './degreeWindowViewModel.js';
import getBaseNodeViewModel from '../store/baseNodeViewModel.js';
import eventify from 'ngraph.events';
import resolveNodeLicense from '../utils/resolveNodeLicense.js';

const degreeWindowId = 'degree';

export default nodeDetailsStore();

function nodeDetailsStore() {
  let currentNodeId, degreeVisible = false,
      currentConnectionType;
  let sidebarData = null;
  let lastSelectedNodeId = null;
  let chainFocusIndex = -1;
  let pinnedChain = null;

  const api = {
    getSelectedNode: getSelectedNode,
    getSidebarData: () => sidebarData && pinnedChain ?
      Object.assign({}, sidebarData, {pinnedChain}) : sidebarData,
  };

  appEvents.selectNode.on(updateDetails);
  appEvents.showDegree.on(updateDegreeDetails);
  appEvents.focusNextInChain.on(focusNextInChain);
  appEvents.chainHighlightChanged.on(ids => {
    chainFocusIndex = -1;
    pinnedChain = ids && sidebarData ? {
      ids,
      items: sidebarData.selectedNode.inheritanceChain,
      byName: new Map(ids.map(id => [scene.getNodeInfo(id).name, id]))
    } : null;
    api.fire('changed');
  });

  function focusNextInChain() {
    if (!sidebarData || !sidebarData.selectedNode || !sidebarData.selectedNode.inheritanceChain) return;

    const chain = pinnedChain ? pinnedChain.ids : sidebarData.selectedNode.inheritanceChain;
    if (chain.length === 0) return;

    chainFocusIndex = (chainFocusIndex + 1) % chain.length;

    const nextNodeInChain = chain[chainFocusIndex];
    const nextNodeId = pinnedChain ? nextNodeInChain : scene.getNodeIdByModelId(nextNodeInChain.model);

    if (nextNodeId !== undefined) {
        if (pinnedChain) appEvents.selectNode.fire(nextNodeId);
        appEvents.focusOnNode.fire(nextNodeId, false);
    }
  }

  appEvents.highlightChain.on(chain => {
    if (!Array.isArray(chain)) return;

    const graph = scene.getGraph();
    if (!graph) return;

    const nodesToHighlight = chain
        .map(item => {
            const nodeId = scene.getNodeIdByModelId(item.model);
            if (nodeId === undefined) return null;
            const nodeData = graph.getNodeData(nodeId);
            const compliance = typeof graph.getComplianceDetails === 'function'
              ? graph.getComplianceDetails(nodeId)
              : null;
            const license = resolveNodeLicense(nodeData, compliance);
            return { id: nodeId, license: license };
        })
        .filter(node => node !== null);

    if (nodesToHighlight.length > 0) {
        appEvents.cls.fire();
        appEvents.highlightChainWithData.fire(nodesToHighlight);
        const nodeIds = nodesToHighlight.map(n => n.id);
        appEvents.focusOnArea.fire(nodeIds);
    }
  });

  eventify(api);
  return api;

  function updateDetails(nodeId) {
    // Inspecting another member must not replace the path or recenter the camera.
    chainFocusIndex = pinnedChain ? pinnedChain.ids.indexOf(nodeId) : -1;
    const inspecting = chainFocusIndex >= 0;
    if (!inspecting && lastSelectedNodeId !== null && nodeId !== lastSelectedNodeId) {
        appEvents.highlightNeighbors.fire(lastSelectedNodeId, false);
        appEvents.activeTagChanged.fire(null);
        appEvents.cls.fire();
    }

    if (nodeId === undefined || nodeId === null) {
      sidebarData = null;
    } else {
      if (!inspecting) appEvents.focusOnNode.fire(nodeId, false);

      if (!inspecting && nodeId !== lastSelectedNodeId) {
         appEvents.highlightNeighbors.fire(nodeId, true);
      }
      const nodeInfo = scene.getNodeInfo(nodeId);
      if (nodeInfo) {
        sidebarData = {
          selectedNode: getBaseNodeViewModel(nodeId),
          incoming: scene.getConnected(nodeId, 'in'),
          outgoing: scene.getConnected(nodeId, 'out')
        };
      }
    }

    lastSelectedNodeId = nodeId;
    currentNodeId = nodeId;

    if (currentConnectionType !== undefined && currentConnectionType !== null) {
      updateDegreeDetails(currentNodeId, currentConnectionType);
    } else {
      degreeVisible = false;
      appEvents.hideNodeListWindow.fire(degreeWindowId);
    }

    api.fire('changed');
  }

  function updateDegreeDetails(id, connectionType) {
    currentNodeId = id;
    currentConnectionType = connectionType;
    degreeVisible = currentNodeId !== undefined && currentConnectionType !== undefined && currentConnectionType !== null;

    if (degreeVisible) {
      var rootInfo = scene.getNodeInfo(id);
      var conenctions = scene.getConnected(id, connectionType);
      var viewModel = new DegreeWindowViewModel(rootInfo.name, conenctions, connectionType, id);
      appEvents.showNodeListWindow.fire(viewModel, degreeWindowId);
    } else {
      appEvents.hideNodeListWindow.fire(degreeWindowId);
    }
    api.fire('changed');
  }

  function getSelectedNode() {
    if (currentNodeId === undefined) return;
    return getBaseNodeViewModel(currentNodeId);
  }
}
