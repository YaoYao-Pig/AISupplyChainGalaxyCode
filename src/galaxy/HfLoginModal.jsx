// src/galaxy/HfLoginModal.jsx

import React from 'react';
import hfAccountStore from './store/hfAccountStore.js';
import i18n from './utils/i18n.js';

export default class HfLoginModal extends React.Component {
  constructor(props) {
    super(props);
    const storeState = hfAccountStore.getState();
    const configuredClientId = hfAccountStore.getConfiguredOAuthClientId();

    this.state = {
      open: storeState.loginModalOpen,
      authLoading: storeState.authLoading,
      authError: storeState.authError,
      activeTab: configuredClientId ? 'oauth' : 'token',
      tokenInput: '',
      clientIdInput: configuredClientId || ''
    };

    this.handleStoreChange = this.handleStoreChange.bind(this);
    this.handleLanguageChange = this.handleLanguageChange.bind(this);
    this.handleClose = this.handleClose.bind(this);
    this.handleBackdropClick = this.handleBackdropClick.bind(this);
    this.handleTokenChange = this.handleTokenChange.bind(this);
    this.handleClientIdChange = this.handleClientIdChange.bind(this);
    this.handleTokenSubmit = this.handleTokenSubmit.bind(this);
    this.handleOAuthSubmit = this.handleOAuthSubmit.bind(this);
  }

  componentDidMount() {
    hfAccountStore.on('changed', this.handleStoreChange);
    i18n.onChange(this.handleLanguageChange);
  }

  componentWillUnmount() {
    hfAccountStore.off('changed', this.handleStoreChange);
    i18n.offChange(this.handleLanguageChange);
  }

  handleStoreChange(nextState) {
    const updates = {
      open: nextState.loginModalOpen,
      authLoading: nextState.authLoading,
      authError: nextState.authError
    };
    if (nextState.loginModalOpen && !this.state.open) {
      const configured = hfAccountStore.getConfiguredOAuthClientId();
      if (configured && !this.state.clientIdInput) {
        updates.clientIdInput = configured;
      }
    }
    if (nextState.isAuthenticated) {
      updates.tokenInput = '';
    }
    this.setState(updates);
  }

  handleLanguageChange() {
    this.forceUpdate();
  }

  handleClose() {
    if (this.state.authLoading) return;
    hfAccountStore.closeLoginModal();
  }

  handleBackdropClick(e) {
    if (e.target === e.currentTarget) {
      this.handleClose();
    }
  }

  handleTokenChange(e) {
    this.setState({ tokenInput: e.target.value });
  }

  handleClientIdChange(e) {
    this.setState({ clientIdInput: e.target.value });
  }

  handleTokenSubmit(e) {
    e.preventDefault();
    hfAccountStore.loginWithToken(this.state.tokenInput);
  }

  handleOAuthSubmit(e) {
    e.preventDefault();
    hfAccountStore.loginWithOAuth(this.state.clientIdInput);
  }

  renderError(rawError) {
    if (!rawError) return null;
    let message = rawError;
    if (rawError === 'EMPTY_TOKEN') {
      message = i18n.t('hf.error.emptyToken');
    } else if (rawError === 'INVALID_TOKEN') {
      message = i18n.t('hf.error.invalidToken');
    } else if (rawError === 'MISSING_OAUTH_CLIENT_ID') {
      message = i18n.t('hf.error.missingClientId');
    } else {
      message = i18n.t('hf.error.generic', { message: rawError });
    }

    return <div className='hf-login-error'>{message}</div>;
  }

  render() {
    if (!this.state.open) return null;

    const activeTab = this.state.activeTab;
    const loading = this.state.authLoading;
    const redirectUri = hfAccountStore.getOAuthRedirectUri();
    const hasPresetClientId = !!hfAccountStore.getConfiguredOAuthClientId();

    return (
      <div className='hf-modal-backdrop' onClick={this.handleBackdropClick}>
        <div className='hf-modal-card window-surface'>
          <div className='window-header hf-modal-header'>
            <h4>{i18n.t('hf.loginModal.title')}</h4>
            <button
              type='button'
              className='window-close-btn'
              onClick={this.handleClose}
              title={i18n.t('common.close')}
            >
              &times;
            </button>
          </div>

          <div className='hf-modal-body'>
            <div className='hf-modal-tabs'>
              <button
                type='button'
                className={'hf-modal-tab' + (activeTab === 'token' ? ' active' : '')}
                onClick={() => this.setState({ activeTab: 'token' })}
              >
                {i18n.t('hf.loginModal.tabToken')}
              </button>
              <button
                type='button'
                className={'hf-modal-tab' + (activeTab === 'oauth' ? ' active' : '')}
                onClick={() => this.setState({ activeTab: 'oauth' })}
              >
                {i18n.t('hf.loginModal.tabOAuth')}
              </button>
            </div>

            {this.renderError(this.state.authError)}

            {activeTab === 'token' ? (
              <form className='hf-login-form' onSubmit={this.handleTokenSubmit}>
                <label className='hf-form-label'>{i18n.t('hf.loginModal.tokenLabel')}</label>
                <input
                  type='password'
                  className='hf-form-input'
                  value={this.state.tokenInput}
                  onChange={this.handleTokenChange}
                  placeholder={i18n.t('hf.loginModal.tokenPlaceholder')}
                  disabled={loading}
                  autoFocus
                />
                <div className='hf-form-helper'>
                  <a
                    href='https://huggingface.co/settings/tokens'
                    target='_blank'
                    rel='noopener noreferrer'
                  >
                    {i18n.t('hf.loginModal.getTokenLink')}
                  </a>
                </div>
                <button type='submit' className='hf-primary-btn hf-full-btn' disabled={loading}>
                  {loading ? i18n.t('hf.loginModal.signingIn') : i18n.t('hf.loginModal.submitToken')}
                </button>
              </form>
            ) : (
              <form className='hf-login-form' onSubmit={this.handleOAuthSubmit}>
                <p className='hf-oauth-desc'>{i18n.t('hf.loginModal.oauthDesc')}</p>
                {!hasPresetClientId ? (
                  <div>
                    <label className='hf-form-label'>{i18n.t('hf.loginModal.clientIdLabel')}</label>
                    <input
                      type='text'
                      className='hf-form-input'
                      value={this.state.clientIdInput}
                      onChange={this.handleClientIdChange}
                      placeholder={i18n.t('hf.loginModal.clientIdPlaceholder')}
                      disabled={loading}
                    />
                    {redirectUri ? (
                      <div className='hf-redirect-hint'>
                        {i18n.t('hf.loginModal.redirectUriHint', { url: redirectUri })}
                      </div>
                    ) : null}
                  </div>
                ) : null}
                <button type='submit' className='hf-primary-btn hf-full-btn' disabled={loading}>
                  {loading ? i18n.t('hf.loginModal.signingIn') : i18n.t('hf.loginModal.submitOAuth')}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    );
  }
}
