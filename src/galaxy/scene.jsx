// src/galaxy/scene.jsx

import React from 'react';
import {findDOMNode} from 'react-dom';
import HoverInfo from './hoverInfo.jsx';
import NodeDetails from './nodeDetails/nodeDetailsView.jsx';
import SidebarView from './SidebarView.jsx';
import LeftSidebarView from './LeftSidebarView.jsx';
import detailModel from './nodeDetails/nodeDetailsStore.js';
import searchBoxModel from './search/searchBoxModel.js';
import SteeringIndicator from './steeringIndicator.jsx';
import SearchBox from './search/searchBoxView.jsx';
import NoWebGL from './noWebgl.jsx';
import Help from './help.jsx';
import About from './about.jsx';
import WindowCollection from './windows/windowCollectionView.jsx';
import createNativeRenderer from './native/renderer.js';
import createKeyboardBindings from './native/sceneKeyboardBinding.js';
import licenseStore from './store/licenseStore.js';
import LicenseWindowViewModel from './windows/LicenseWindowViewModel.js';
import LicenseReportViewModel from './windows/LicenseReportViewModel.js';
import ComplianceStatsViewModel from './windows/ComplianceStatsViewModel.js';
import appEvents from './service/appEvents.js';
import Minimap from './Minimap.jsx';
import ComplianceGraphViewModel from './windows/ComplianceGraphViewModel.js';
import complianceStore from './store/licenseComplianceStore.js';
import { isLicenseCompatible } from './store/licenseUtils.js';
import getBaseNodeViewModel from './store/baseNodeViewModel.js';
import TimelineView from './TimelineView.jsx';
import './store/rippleAnimationStore.js';
import TaskTypeLegend from './TaskTypeLegend.jsx';
import EdgeTypeLegend from './EdgeTypeLegend.jsx';
import LanguageSwitcher from './LanguageSwitcher.jsx';
import HfAccountBar from './HfAccountBar.jsx';
import HfLoginModal from './HfLoginModal.jsx';
import i18n from './utils/i18n.js';

var webglEnabled = require('webgl-enabled')();
module.exports = require('maco')(scene, React);

function scene(x) {
  var nativeRenderer, keyboard, delegateClickHandler;
  var featureIntroStorageKey = 'featureIntroDismissed';

  x.state = {
    sidebarData: null,
    activeTag: null,
    showHelpToast: false,
    showFeatureIntro: shouldShowFeatureIntro()
  };

  x.render = function() {
    if (!webglEnabled) {
      return <NoWebGL />;
    }
    const isMobile = window.orientation !== undefined;
    const sidebarData = x.state.sidebarData;
    const activeTag = x.state.activeTag;

    return (
      <div>
        <div ref='graphContainer' className='graph-full-size'/>
        {isMobile &&
          <button className='mobile-controls-toggle' onClick={this.toggleMobileControls}>
            {i18n.t('galaxy.mobileSwitch')}
          </button>
        }
        <div className='scene-toolbar'>
          <HfAccountBar className='scene-hf-account' />
          <LanguageSwitcher className='scene-language-switcher' />
        </div>
        <HfLoginModal />
        {x.state.showFeatureIntro && (
          <div className='feature-intro-panel'>
            <div className='feature-intro-header'>
              <h4>{i18n.t('galaxy.featureIntro.title')}</h4>
              <button type='button' className='feature-intro-close' onClick={dismissFeatureIntro} title={i18n.t('common.close')}>
                &times;
              </button>
            </div>
            <p>{i18n.t('galaxy.featureIntro.desc')}</p>
            <ul>
              <li>{i18n.t('galaxy.featureIntro.item1')}</li>
              <li>{i18n.t('galaxy.featureIntro.item2')}</li>
              <li>{i18n.t('galaxy.featureIntro.item3')}</li>
            </ul>
            <button type='button' className='feature-intro-dismiss' onClick={dismissFeatureIntro}>
              {i18n.t('galaxy.featureIntro.dismiss')}
            </button>
          </div>
        )}
        <LeftSidebarView />
        <HoverInfo />
        <NodeDetails />

        <SidebarView
            data={sidebarData}
            isOpen={!!sidebarData}
            activeTag={activeTag}
        />

        <SteeringIndicator />
        <SearchBox />
        <Minimap />
        <WindowCollection />
        <Help />
        <About />
        <TimelineView />
        <TaskTypeLegend />
        <EdgeTypeLegend />
        {x.state.showHelpToast && (
          <div className='toast-notification'>
            {i18n.t('galaxy.helpToast')}
          </div>
        )}
      </div>
    );
  };

  x.toggleMobileControls = function() {
    appEvents.toggleMobileControls.fire();
  };

  x.componentDidMount = function() {
    if (!webglEnabled) return;
    var container = findDOMNode(x.refs.graphContainer);
    nativeRenderer = createNativeRenderer(container);
    keyboard = createKeyboardBindings(container);
    delegateClickHandler = container.parentNode;
    delegateClickHandler.addEventListener('click', handleDelegateClick);

    detailModel.on('changed', updateSidebar);
    appEvents.activeTagChanged.on(updateActiveTag);
    appEvents.showLicenseReport.on(showLicenseReportWindow);
    appEvents.showGlobalLicenseStats.on(showGlobalLicenseStats);
    appEvents.showGlobalComplianceStats.on(showGlobalComplianceStats);
    appEvents.showGlobalLicenseReport.on(showGlobalLicenseReport);
    i18n.onChange(handleLanguageChange);

    setTimeout(function () {
      x.setState({ showHelpToast: true });
      setTimeout(function () {
        x.setState({ showHelpToast: false });
      }, 7000);
      localStorage.setItem('helpToastShown', 'true');
    }, 3000);
  };

  x.componentWillUnmount = function() {
    if (nativeRenderer) nativeRenderer.destroy();
    if (keyboard) keyboard.destroy();
    if (delegateClickHandler) delegateClickHandler.removeEventListener('click', handleDelegateClick);

    detailModel.off('changed', updateSidebar);
    appEvents.activeTagChanged.off(updateActiveTag);
    appEvents.showLicenseReport.off(showLicenseReportWindow);
    appEvents.showGlobalLicenseStats.off(showGlobalLicenseStats);
    appEvents.showGlobalComplianceStats.off(showGlobalComplianceStats);
    appEvents.showGlobalLicenseReport.off(showGlobalLicenseReport);
    i18n.offChange(handleLanguageChange);
  };

  function handleLanguageChange() {
    x.forceUpdate();
  }

  function shouldShowFeatureIntro() {
    try {
      return localStorage.getItem(featureIntroStorageKey) !== '1';
    } catch (e) {
      return true;
    }
  }

  function dismissFeatureIntro() {
    x.setState({ showFeatureIntro: false });
    try {
      localStorage.setItem(featureIntroStorageKey, '1');
    } catch (e) {
      // Ignore storage failures.
    }
  }

  function showGlobalLicenseStats() {
    const licenseData = licenseStore.getLicenseData();
    const viewModel = new LicenseWindowViewModel(licenseData);
    appEvents.showNodeListWindow.fire(viewModel, viewModel.id);
  }

  function showGlobalLicenseReport() {
    const viewModel = new LicenseReportViewModel();
    appEvents.showNodeListWindow.fire(viewModel, viewModel.id);
  }

  function showGlobalComplianceStats() {
    const viewModel = new ComplianceStatsViewModel();
    appEvents.showNodeListWindow.fire(viewModel, viewModel.id);
  }

  function updateActiveTag() {
      x.setState({
          activeTag: searchBoxModel.getActiveTag()
      });
  }

  function showLicenseReportWindow() {
    const sidebarData = detailModel.getSidebarData();
    if (!sidebarData || !sidebarData.selectedNode) {
        console.warn('No node selected. Cannot build local graph.');
        return;
    }

    const selectedNode = sidebarData.selectedNode;
    const outgoing = sidebarData.outgoing;
    const addedNodeIds = new Set();
    const nodes = [];
    const edges = [];
    let edgeCounter = 0;

    const addNode = function (node) {
        if (!addedNodeIds.has(node.id)) {
            nodes.push(node);
            addedNodeIds.add(node.id);
        }
    };

    if (selectedNode.inheritanceChain && selectedNode.inheritanceChain.length > 0) {
        const chain = selectedNode.inheritanceChain;

        chain.forEach(function (item) {
            addNode({
                id: item.model,
                label: item.model,
                color: item.level === 0 ? '#4CAF50' : (item.isRoot ? '#f44336' : '#2196F3')
            });
        });

        for (let i = 0; i < chain.length - 1; i++) {
            const child = chain[i];
            const parent = chain[i + 1];

            edges.push({
                id: `e${edgeCounter++}`,
                source: child.model,
                target: parent.model,
                type: 'arrow',
                fromLicense: child.license,
                toLicense: parent.license,
                isValue: isLicenseCompatible(child.license, parent.license)
            });
        }
    }

    if (outgoing && outgoing.length > 0) {
        outgoing.forEach(function (childNodeInfo) {
            const childViewModel = getBaseNodeViewModel(childNodeInfo.id);

            addNode({
                id: childViewModel.name,
                label: childViewModel.name,
                color: '#FF9800'
            });

            edges.push({
                id: `e${edgeCounter++}`,
                source: selectedNode.name,
                target: childViewModel.name,
                type: 'arrow',
                fromLicense: selectedNode.license,
                toLicense: childViewModel.license,
                isValue: isLicenseCompatible(childViewModel.license, selectedNode.license)
            });
        });
    }

    const localGraphData = { nodes: nodes, edges: edges };
    const viewModel = new ComplianceGraphViewModel(localGraphData);

    appEvents.showNodeListWindow.fire(viewModel, viewModel.id);
  }

  function updateSidebar() {
      x.setState({
          sidebarData: detailModel.getSidebarData()
      });
  }

  function handleDelegateClick(e) {
    var clickedEl = e.target;
    var classList = clickedEl.classList;
    var nodeId;

    if (classList.contains('in-degree') || classList.contains('out-degree')) {
      nodeId = parseInt(clickedEl.id, 10);
      var connectionType = classList.contains('in-degree') ? 'in' : 'out';
      appEvents.showDegree.fire(nodeId, connectionType);
    }

    if (classList.contains('node-focus')) {
      e.preventDefault();
      nodeId = parseInt(clickedEl.id, 10);
      appEvents.focusOnNode.fire(nodeId);
    }
  }
}