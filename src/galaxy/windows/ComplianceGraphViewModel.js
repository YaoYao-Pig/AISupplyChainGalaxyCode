import i18n from '../utils/i18n.js';

function ComplianceGraphViewModel(graphData) {
  this.id = 'compliance-graph';
  this.graph = graphData;
  this.class = 'compliance-graph-window';
  if (graphData.nodes.length <= 3) this.class += ' lg-short';
  if (!graphData.edges.length) this.class += ' lg-solo';
  Object.defineProperty(this, 'title', {get: () => i18n.t('lineage.title')});
}

module.exports = ComplianceGraphViewModel;
