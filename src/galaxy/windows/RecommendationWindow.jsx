// src/galaxy/windows/RecommendationWindow.jsx

import React from 'react';
import hfAccountStore from '../store/hfAccountStore.js';
import scene from '../store/sceneStore.js';
import formatNumber from '../utils/formatNumber.js';
import i18n from '../utils/i18n.js';

module.exports = require('maco')(recommendationWindow, React);

function recommendationWindow(x) {
  const initialStore = hfAccountStore.getState();
  x.state = {
    user: initialStore.user,
    isAuthenticated: initialStore.isAuthenticated,
    recommendations: initialStore.recommendations,
    recommendationsLoading: initialStore.recommendationsLoading,
    selectedKey: (initialStore.recommendations && initialStore.recommendations.length > 0)
      ? initialStore.recommendations[0].key
      : ''
  };

  x.componentDidMount = function () {
    hfAccountStore.on('changed', handleStoreChange);
    i18n.onChange(handleLanguageChange);
    if (hfAccountStore.isAuthenticated()) {
      hfAccountStore.syncRecommendations();
    }
  };

  x.componentWillUnmount = function () {
    hfAccountStore.off('changed', handleStoreChange);
    i18n.offChange(handleLanguageChange);
  };

  function resolveValidSelectedKey(list, currentKey) {
    if (!Array.isArray(list) || list.length === 0) return '';
    if (currentKey) {
      for (let i = 0; i < list.length; i++) {
        if (list[i].key === currentKey) return currentKey;
      }
    }
    return list[0].key;
  }

  function handleStoreChange(nextState) {
    const nextList = nextState.recommendations || [];
    x.setState({
      user: nextState.user,
      isAuthenticated: nextState.isAuthenticated,
      recommendations: nextList,
      recommendationsLoading: nextState.recommendationsLoading,
      selectedKey: resolveValidSelectedKey(nextList, x.state.selectedKey)
    });
  }

  function handleLanguageChange() {
    if (x.props.viewModel) {
      x.props.viewModel.title = i18n.t('hf.recommendations');
    }
    x.forceUpdate();
  }

  function handleSignInClick() {
    hfAccountStore.openLoginModal();
  }

  function handleRefreshClick() {
    hfAccountStore.refreshRecommendations(true);
  }

  function handleSelectRow(item, e) {
    if (e) e.stopPropagation();
    x.setState({ selectedKey: item.key });
  }

  function handleJumpToItem(item, e) {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (!item) return;
    x.setState({ selectedKey: item.key });
    hfAccountStore.jumpToRecommendedItem(item);
  }

  function handleExternalOpen(item, e) {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (item && item.hfUrl && typeof window !== 'undefined') {
      window.open(item.hfUrl, '_blank', 'noopener,noreferrer');
    }
  }

  function getSelectedItem(items, selectedKey) {
    if (!Array.isArray(items) || items.length === 0) return null;
    for (let i = 0; i < items.length; i++) {
      if (items[i].key === selectedKey) return items[i];
    }
    return items[0];
  }

  x.render = function () {
    const isAuthenticated = x.state.isAuthenticated;
    const user = x.state.user;
    const items = x.state.recommendations || [];
    const loading = x.state.recommendationsLoading;
    const selectedItem = getSelectedItem(items, x.state.selectedKey);
    const selectedNodeId = selectedItem ? hfAccountStore.resolveNodeIdForItem(selectedItem) : null;
    const canJumpSelected = selectedNodeId !== null && selectedNodeId !== undefined;
    const isGraphLoading = scene.isLoading();

    if (!isAuthenticated) {
      return (
        <div className='hf-rec-empty-box'>
          <p className='hf-rec-empty-text'>{i18n.t('hf.rec.loginPrompt')}</p>
          <button type='button' className='hf-primary-btn' onClick={handleSignInClick}>
            {i18n.t('hf.signIn')}
          </button>
        </div>
      );
    }

    return (
      <div className='hf-rec-window-content'>
        <div className='hf-rec-toolbar'>
          <div className='hf-rec-user-chip'>
            {user && user.avatarUrl ? (
              <img className='hf-user-avatar' src={user.avatarUrl} alt={user.username} />
            ) : (
              <span className='hf-user-avatar-fallback'>HF</span>
            )}
            <span className='hf-rec-username'>@{user ? user.username : ''}</span>
          </div>
          <button
            type='button'
            className='hf-secondary-btn'
            onClick={handleRefreshClick}
            disabled={loading}
          >
            {loading ? i18n.t('common.loading') : i18n.t('hf.refresh')}
          </button>
        </div>

        {loading && items.length === 0 ? (
          <div className='hf-rec-empty-box'>
            <p className='hf-rec-empty-text'>{i18n.t('common.loading')}</p>
          </div>
        ) : null}

        {!loading && items.length === 0 ? (
          <div className='hf-rec-empty-box'>
            <p className='hf-rec-empty-text'>{i18n.t('hf.rec.empty')}</p>
          </div>
        ) : null}

        {items.length > 0 ? (
          <div>
            <div className='hf-rec-list'>
              {items.map(function (item) {
                const isSelected = selectedItem && selectedItem.key === item.key;
                const resolvedNodeId = hfAccountStore.resolveNodeIdForItem(item);
                const hasGalaxyPosition = resolvedNodeId !== null && resolvedNodeId !== undefined;
                const rowClass = isSelected ? 'hf-rec-row is-selected' : 'hf-rec-row';

                return (
                  <div
                    key={item.key}
                    className={rowClass}
                    onClick={function (e) { handleSelectRow(item, e); }}
                    onDoubleClick={function (e) { handleJumpToItem(item, e); }}
                  >
                    <div className='hf-rec-row-main'>
                      <div className='hf-rec-title-line'>
                        <span className='hf-rec-model-name' title={item.name}>{item.name}</span>
                        {hasGalaxyPosition ? (
                          <span className='hf-rec-galaxy-badge'>{i18n.t('hf.rec.inGalaxyBadge')}</span>
                        ) : null}
                      </div>
                      {item.tags && item.tags.length > 0 ? (
                        <div className='hf-rec-tags'>
                          {item.tags.map(function (tag, idx) {
                            return (
                              <span key={tag + '-' + idx} className='hf-rec-tag-chip'>
                                {tag}
                              </span>
                            );
                          })}
                        </div>
                      ) : null}
                    </div>

                    <div className='hf-rec-row-side'>
                      <div className='hf-rec-metrics'>
                        {item.likes > 0 ? (
                          <span className='hf-rec-metric' title='Likes'>&#9733; {formatNumber(item.likes)}</span>
                        ) : null}
                        {item.downloads > 0 ? (
                          <span className='hf-rec-metric' title='Downloads'>&darr; {formatNumber(item.downloads)}</span>
                        ) : null}
                      </div>
                      <div className='hf-rec-actions'>
                        {hasGalaxyPosition ? (
                          <button
                            type='button'
                            className='hf-rec-action-btn locate'
                            onClick={function (e) { handleJumpToItem(item, e); }}
                          >
                            {i18n.t('hf.rec.locateInGalaxy')}
                          </button>
                        ) : null}
                        <a
                          className='hf-rec-action-btn external'
                          href={item.hfUrl}
                          target='_blank'
                          rel='noopener noreferrer'
                          onClick={function (e) { handleExternalOpen(item, e); }}
                        >
                          {i18n.t('hf.rec.openOnHf')}
                        </a>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {selectedItem ? (
              <div className='hf-rec-footer'>
                <div className='hf-rec-selected-label' title={selectedItem.name}>
                  {selectedItem.name}
                </div>
                <button
                  type='button'
                  className='hf-primary-btn hf-rec-jump-btn'
                  disabled={!canJumpSelected}
                  onClick={function (e) { handleJumpToItem(selectedItem, e); }}
                >
                  {canJumpSelected
                    ? i18n.t('hf.rec.jumpToSelected')
                    : (isGraphLoading ? i18n.t('hf.rec.graphLoading') : i18n.t('hf.rec.jumpToSelected'))}
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  };
}
