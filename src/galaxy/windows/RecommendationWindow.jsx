// src/galaxy/windows/RecommendationWindow.jsx

import React from 'react';
import hfAccountStore from '../store/hfAccountStore.js';
import appEvents from '../service/appEvents.js';
import formatNumber from '../utils/formatNumber.js';
import i18n from '../utils/i18n.js';

module.exports = require('maco')(recommendationWindow, React);

function recommendationWindow(x) {
  x.state = hfAccountStore.getState();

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

  function handleStoreChange(nextState) {
    x.setState(nextState);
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

  function handleItemClick(item, e) {
    if (e) e.stopPropagation();
    if (item.inGalaxy && item.nodeId !== null && item.nodeId !== undefined) {
      appEvents.selectNode.fire(item.nodeId);
    } else if (item.hfUrl && typeof window !== 'undefined') {
      window.open(item.hfUrl, '_blank', 'noopener,noreferrer');
    }
  }

  function handleExternalOpen(item, e) {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (item.hfUrl && typeof window !== 'undefined') {
      window.open(item.hfUrl, '_blank', 'noopener,noreferrer');
    }
  }

  x.render = function () {
    const isAuthenticated = x.state.isAuthenticated;
    const user = x.state.user;
    const items = x.state.recommendations || [];
    const loading = x.state.recommendationsLoading;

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
          <div className='hf-rec-list'>
            {items.map(function (item) {
              return (
                <div
                  key={item.key}
                  className='hf-rec-row'
                  onClick={function (e) { handleItemClick(item, e); }}
                >
                  <div className='hf-rec-row-main'>
                    <div className='hf-rec-title-line'>
                      <span className='hf-rec-model-name' title={item.name}>{item.name}</span>
                      {item.inGalaxy ? (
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
                      {item.inGalaxy ? (
                        <button
                          type='button'
                          className='hf-rec-action-btn locate'
                          onClick={function (e) { handleItemClick(item, e); }}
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
        ) : null}
      </div>
    );
  };
}
