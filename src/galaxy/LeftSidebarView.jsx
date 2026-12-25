// src/galaxy/LeftSidebarView.jsx

import React from 'react';
import appEvents from './service/appEvents.js';
import complianceStore from './store/licenseComplianceStore.js';
import timelineStore from './store/timelineStore.js';
import detailModel from './nodeDetails/nodeDetailsStore.js';
import InsightsListWindowViewModel from './windows/InsightsListWindowViewModel.js';
import hfAccountStore from './store/hfAccountStore.js';
import i18n from './utils/i18n.js';

const scene = require('./store/sceneStore.js');

module.exports = require('maco')((x) => {
  x.state = {
    isPanelOpen: false,
    activeSection: 'guide',
    conflictCount: 0,
    selectedLicense: 'none',
    isSimulating: false,
    simulationProgress: 0,
    isCoreHighlighted: false,
    isCommunityView: false,
    isTaskTypeView: false,
    isRiskHeatmap: false,
    hfState: hfAccountStore.getState(),
    selectedRecKey: ''
  };

  x.componentDidMount = function() {
    complianceStore.on('changed', updateConflictCount);
    updateConflictCount();
    appEvents.simulationStatusUpdate.on(updateSimulationStatus);
    appEvents.cls.on(handleCls);
    appEvents.timelineChanged.on(handleTimelineUpdate);
    hfAccountStore.on('changed', handleHfStateChange);
    i18n.onChange(handleLanguageChange);
  };

  x.componentWillUnmount = function() {
    complianceStore.off('changed', updateConflictCount);
    appEvents.simulationStatusUpdate.off(updateSimulationStatus);
    appEvents.timelineChanged.off(handleTimelineUpdate);
    appEvents.cls.off(handleCls);
    hfAccountStore.off('changed', handleHfStateChange);
    i18n.offChange(handleLanguageChange);
  };

  const handleHfStateChange = (nextHfState) => {
    x.setState({ hfState: nextHfState });
  };

  const handleLanguageChange = () => x.forceUpdate();

  const handleCls = () => {
    x.setState({
      isTaskTypeView: false,
      isCommunityView: false,
      isCoreHighlighted: false,
      isRiskHeatmap: false
    });
    appEvents.showTaskTypeLegend.fire(false);
  };

  const handleTimelineUpdate = (date) => {
    if (x.state.isCommunityView && date) {
      const communitiesToRender = scene.calculateCommunitiesForDate(date);
      appEvents.showCommunities.fire(communitiesToRender);
    } else if (!date && x.state.isCommunityView) {
      const communitiesToRender = scene.getCommunities();
      appEvents.showCommunities.fire(communitiesToRender);
    }
  };

  const updateSimulationStatus = (status) => {
    x.setState({
      isSimulating: status.running,
      simulationProgress: status.progress || 0
    });
  };

  const updateConflictCount = () => {
    x.setState({
      conflictCount: complianceStore.getConflictList().length
    });
  };

  const handleSectionToggle = (sectionId) => {
    x.setState(function (state) {
      if (state.isPanelOpen && state.activeSection === sectionId) {
        return { isPanelOpen: false };
      }

      return {
        isPanelOpen: true,
        activeSection: sectionId
      };
    });
  };

  const handleClosePanel = () => {
    x.setState({ isPanelOpen: false });
  };

  const handleGlobalStats = () => appEvents.showGlobalLicenseStats.fire();
  const handleGlobalReport = () => appEvents.showGlobalLicenseReport.fire();
  const handleGlobalComplianceStats = () => appEvents.showGlobalComplianceStats.fire();

  const handleHighlightClick = () => {
    const conflictNodeIds = complianceStore.getConflictList().map(function (item) {
      return item.nodeId;
    });
    appEvents.highlightLicenseConflicts.fire(conflictNodeIds);
  };

  const handleToggleRiskHeatmap = () => {
    const next = !x.state.isRiskHeatmap;
    if (next) {
      appEvents.cls.fire();
    }
    appEvents.toggleRiskHeatmap.fire(next);
    x.setState({ isRiskHeatmap: next });
  };

  const handleShowKeyNodeRanking = () => {
    const topByCentrality = scene.getTopNModelsByCentrality(50);
    const topByRisk = scene.getTopNModelsByRisk(20);
    const merged = [];
    const seen = new Set();

    topByRisk.forEach(function (node) {
      if (seen.has(node.id)) return;
      seen.add(node.id);
      merged.push({ id: node.id, name: `[Risk ${node.riskCount}] ${node.name}`, in: node.in || 0, out: node.out || 0 });
    });

    topByCentrality.forEach(function (node) {
      if (seen.has(node.id)) return;
      seen.add(node.id);
      merged.push({ id: node.id, name: `[Core] ${node.name}`, in: node.in || 0, out: node.out || 0 });
    });

    const viewModel = new InsightsListWindowViewModel({
      id: 'key-node-ranking',
      title: i18n.t('leftSidebar.window.keyNodes'),
      list: merged
    });

    appEvents.showNodeListWindow.fire(viewModel, viewModel.id);
  };

  const handleShowImpactScope = () => {
    const selected = detailModel.getSelectedNode();
    if (!selected || selected.id === undefined) {
      console.warn('[ImpactScope] ' + i18n.t('leftSidebar.warning.selectNode'));
      return;
    }

    const impact = scene.calculateImpactScope(selected.id, 3, 300);
    const title = impact.summary.truncated
      ? i18n.t('leftSidebar.window.impactScopeTruncated', { name: impact.summary.startName, count: impact.summary.totalImpacted })
      : i18n.t('leftSidebar.window.impactScope', { name: impact.summary.startName, count: impact.summary.totalImpacted });

    const viewModel = new InsightsListWindowViewModel({
      id: 'impact-scope-window',
      title: title,
      list: impact.nodes
    });

    appEvents.showNodeListWindow.fire(viewModel, viewModel.id);
    appEvents.showLicenseContamination.fire(selected.name);
  };

  const handleSimulate = () => {
    const selectedLicense = x.state.selectedLicense;
    if (selectedLicense === 'none') {
      appEvents.runLicenseSimulation.fire(null);
    } else {
      appEvents.runLicenseSimulation.fire(selectedLicense);
    }
  };

  const handleHighlightCore = () => {
    const currentlyHighlighted = x.state.isCoreHighlighted;
    if (currentlyHighlighted) {
      appEvents.cls.fire();
    } else {
      appEvents.cls.fire();
      appEvents.highlightCoreModels.fire(50);
    }
    x.setState({ isCoreHighlighted: !currentlyHighlighted });
  };

  const handleShowCommunities = () => {
    const currentlyShowing = x.state.isCommunityView;
    if (currentlyShowing) {
      appEvents.cls.fire();
      x.setState({ isCommunityView: false });
      return;
    }

    appEvents.cls.fire();

    const timelineState = timelineStore.getState();
    let communitiesToRender;

    if (timelineState.enabled && timelineState.currentDate) {
      const date = timelineState.allDates[timelineState.currentIndex];
      communitiesToRender = scene.calculateCommunitiesForDate(date);
    } else {
      communitiesToRender = scene.getCommunities();
    }

    appEvents.showCommunities.fire(communitiesToRender);
    x.setState({ isCommunityView: true });
  };

  const handleLicenseChange = (e) => x.setState({ selectedLicense: e.target.value });
  const handleToggleTimeline = () => appEvents.toggleTimeline.fire();

  const handleShowTaskTypeView = () => {
    const isTaskTypeView = x.state.isTaskTypeView;
    if (isTaskTypeView) {
      appEvents.cls.fire();
      appEvents.showTaskTypeLegend.fire(false);
    } else {
      appEvents.cls.fire();
      appEvents.showTaskTypeView.fire();
      appEvents.showTaskTypeLegend.fire(true);
    }
    x.setState({ isTaskTypeView: !isTaskTypeView });
  };

  function renderGuideSection() {
    return (
      <div className='sidebar-intro-card'>
        <h4>{i18n.t('leftSidebar.featureGuide.title')}</h4>
        <p>{i18n.t('leftSidebar.featureGuide.desc')}</p>
        <ul>
          <li>{i18n.t('leftSidebar.featureGuide.item1')}</li>
          <li>{i18n.t('leftSidebar.featureGuide.item2')}</li>
          <li>{i18n.t('leftSidebar.featureGuide.item3')}</li>
        </ul>
      </div>
    );
  }

  function renderInsightSection() {
    const riskHeatButtonText = x.state.isRiskHeatmap ? i18n.t('leftSidebar.button.disableRiskHeatmap') : i18n.t('leftSidebar.button.riskHeatmap');

    return (
      <div className='left-sidebar-section-body'>
        <button onClick={handleGlobalStats} className='analysis-btn'>{i18n.t('leftSidebar.button.licenseStats')}</button>
        <button onClick={handleGlobalReport} className='analysis-btn'>{i18n.t('leftSidebar.button.complianceReport')}</button>
        <button onClick={handleGlobalComplianceStats} className='analysis-btn'>{i18n.t('leftSidebar.button.complianceStats')}</button>
        <button onClick={handleToggleRiskHeatmap} className='analysis-btn'>{riskHeatButtonText}</button>
        <button onClick={handleShowKeyNodeRanking} className='analysis-btn'>{i18n.t('leftSidebar.button.keyNodeRanking')}</button>
        <button onClick={handleShowImpactScope} className='analysis-btn'>{i18n.t('leftSidebar.button.impactScope')}</button>
      </div>
    );
  }

  function renderViewSection() {
    const conflictCount = x.state.conflictCount;
    const coreButtonText = x.state.isCoreHighlighted ? i18n.t('leftSidebar.button.showAllModels') : i18n.t('leftSidebar.button.highlightCore');
    const communityButtonText = x.state.isCommunityView ? i18n.t('leftSidebar.button.defaultView') : i18n.t('leftSidebar.button.showCommunities');
    const taskTypeButtonText = x.state.isTaskTypeView ? i18n.t('leftSidebar.button.defaultView') : i18n.t('leftSidebar.button.taskTypeView');

    return (
      <div className='left-sidebar-section-body'>
        <button onClick={handleShowTaskTypeView} className='analysis-btn'>{taskTypeButtonText}</button>
        <button onClick={handleHighlightCore} className='analysis-btn'>{coreButtonText}</button>
        <button onClick={handleShowCommunities} className='analysis-btn'>{communityButtonText}</button>
        <button
          onClick={handleHighlightClick}
          className='analysis-btn highlight'
          disabled={conflictCount === 0}
        >
          {i18n.t('leftSidebar.button.highlightConflicts', { count: conflictCount })}
        </button>
        <button onClick={handleToggleTimeline} className='analysis-btn'>{i18n.t('leftSidebar.button.toggleTimeline')}</button>
      </div>
    );
  }

  function renderLicenseSection() {
    const selectedLicense = x.state.selectedLicense;
    const isSimulating = x.state.isSimulating;
    const simulationProgress = x.state.simulationProgress;
    const licenses = ['MIT', 'Apache-2.0', 'GPL-3.0', 'AGPL-3.0'];

    return (
      <div className='simulator-controls'>
        <p>{i18n.t('leftSidebar.licenseSimulator')}</p>
        <select value={selectedLicense} onChange={handleLicenseChange} disabled={isSimulating}>
          <option value='none'>{i18n.t('leftSidebar.licensePlaceholder')}</option>
          {licenses.map(function (license) {
            return <option key={license} value={license}>{license}</option>;
          })}
        </select>

        {isSimulating ? (
          <div className='progress-bar-container'>
            <div className='progress-bar' style={{ width: `${simulationProgress}%` }} />
            <span className='progress-label'>{Math.round(simulationProgress)}%</span>
          </div>
        ) : (
          <button onClick={handleSimulate} className='analysis-btn' disabled={isSimulating}>
            {selectedLicense === 'none' ? i18n.t('leftSidebar.button.resetView') : i18n.t('leftSidebar.button.simulate')}
          </button>
        )}
      </div>
    );
  }

  function renderRecommendSection() {
    const hfState = x.state.hfState || hfAccountStore.getState();
    if (!hfState.isAuthenticated || !hfState.user) {
      return (
        <div className='left-sidebar-section-body'>
          <div className='sidebar-intro-card'>
            <p>{i18n.t('hf.rec.loginPrompt')}</p>
          </div>
          <button
            type='button'
            onClick={() => hfAccountStore.openLoginModal()}
            className='analysis-btn'
          >
            {i18n.t('hf.signIn')}
          </button>
        </div>
      );
    }

    const previewItems = (hfState.recommendations || []).slice(0, 6);
    let selectedPreview = previewItems.length > 0 ? previewItems[0] : null;
    if (x.state.selectedRecKey) {
      for (let i = 0; i < previewItems.length; i++) {
        if (previewItems[i].key === x.state.selectedRecKey) {
          selectedPreview = previewItems[i];
          break;
        }
      }
    }
    const canJumpSelected = selectedPreview && hfAccountStore.resolveNodeIdForItem(selectedPreview) !== null;

    return (
      <div className='left-sidebar-section-body'>
        <div className='hf-sidebar-user-card'>
          <span className='hf-sidebar-username'>@{hfState.user.username}</span>
          <button
            type='button'
            className='hf-sidebar-signout'
            onClick={() => hfAccountStore.logout()}
          >
            {i18n.t('hf.signOut')}
          </button>
        </div>

        <button
          type='button'
          onClick={() => appEvents.showRecommendationWindow.fire()}
          className='analysis-btn'
        >
          {i18n.t('hf.rec.openWindow')}
        </button>

        {previewItems.length > 0 ? (
          <div className='hf-sidebar-preview-list'>
            {previewItems.map(function (item) {
              const isSelected = selectedPreview && selectedPreview.key === item.key;
              const hasNode = hfAccountStore.resolveNodeIdForItem(item) !== null;
              const itemClass = isSelected ? 'hf-sidebar-preview-item is-selected' : 'hf-sidebar-preview-item';

              return (
                <div
                  key={item.key}
                  className={itemClass}
                  onClick={function () {
                    x.setState({ selectedRecKey: item.key });
                  }}
                  onDoubleClick={function () {
                    x.setState({ selectedRecKey: item.key });
                    hfAccountStore.jumpToRecommendedItem(item);
                  }}
                >
                  <span className='hf-sidebar-preview-name' title={item.name}>{item.name}</span>
                  {hasNode ? (
                    <button
                      type='button'
                      className='hf-rec-action-btn locate'
                      onClick={function (e) {
                        e.stopPropagation();
                        x.setState({ selectedRecKey: item.key });
                        hfAccountStore.jumpToRecommendedItem(item);
                      }}
                    >
                      {i18n.t('hf.rec.locateInGalaxy')}
                    </button>
                  ) : null}
                </div>
              );
            })}

            {selectedPreview ? (
              <button
                type='button'
                className='hf-primary-btn hf-sidebar-jump-btn'
                disabled={!canJumpSelected}
                onClick={function () {
                  hfAccountStore.jumpToRecommendedItem(selectedPreview);
                }}
              >
                {i18n.t('hf.rec.jumpToSelected')}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  }

  function renderPanelContent(sectionId) {
    if (sectionId === 'recommend') return renderRecommendSection();
    if (sectionId === 'insight') return renderInsightSection();
    if (sectionId === 'view') return renderViewSection();
    if (sectionId === 'license') return renderLicenseSection();
    return renderGuideSection();
  }

  x.render = function() {
    const sections = [
      { id: 'guide', label: i18n.t('leftSidebar.tab.guide'), title: i18n.t('leftSidebar.featureGuide.title') },
      { id: 'recommend', label: i18n.t('hf.recommendationsShort'), title: i18n.t('hf.recommendations') },
      { id: 'insight', label: i18n.t('leftSidebar.tab.insight'), title: i18n.t('leftSidebar.section.dataInsight') },
      { id: 'view', label: i18n.t('leftSidebar.tab.view'), title: i18n.t('leftSidebar.section.viewSwitch') },
      { id: 'license', label: i18n.t('leftSidebar.tab.license'), title: i18n.t('leftSidebar.section.license') }
    ];
    const activeSection = x.state.activeSection;
    const activeConfig = sections.find(function (section) {
      return section.id === activeSection;
    }) || sections[0];
    const containerClass = x.state.isPanelOpen ? 'left-sidebar-container open' : 'left-sidebar-container';

    return (
      <div className={containerClass}>
        <div className='left-sidebar-rail'>
          {sections.map(function (section) {
            const isActive = x.state.isPanelOpen && activeSection === section.id;
            const buttonClass = isActive ? 'left-sidebar-tab active' : 'left-sidebar-tab';

            return (
              <button
                key={section.id}
                type='button'
                className={buttonClass}
                onClick={() => handleSectionToggle(section.id)}
                title={section.title}
              >
                <span className='left-sidebar-tab-label'>{section.label}</span>
              </button>
            );
          })}
        </div>

        <div className='left-sidebar-panel'>
          <div className='left-sidebar-panel-header'>
            <div>
              <span className='left-sidebar-panel-kicker'>{activeConfig.label}</span>
              <h4>{activeConfig.title}</h4>
            </div>
            <button
              type='button'
              className='left-sidebar-close'
              onClick={handleClosePanel}
              title={i18n.t('common.close')}
            >
              &times;
            </button>
          </div>
          <div className='left-sidebar-content'>
            {renderPanelContent(activeSection)}
          </div>
        </div>
      </div>
    );
  };
}, React);
