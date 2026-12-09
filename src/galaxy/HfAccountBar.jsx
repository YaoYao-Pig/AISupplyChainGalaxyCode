// src/galaxy/HfAccountBar.jsx

import React from 'react';
import hfAccountStore from './store/hfAccountStore.js';
import appEvents from './service/appEvents.js';
import i18n from './utils/i18n.js';

export default class HfAccountBar extends React.Component {
  constructor(props) {
    super(props);
    this.state = hfAccountStore.getState();
    this.handleStoreChange = this.handleStoreChange.bind(this);
    this.handleLanguageChange = this.handleLanguageChange.bind(this);
    this.handleSignIn = this.handleSignIn.bind(this);
    this.handleSignOut = this.handleSignOut.bind(this);
    this.handleOpenRecommendations = this.handleOpenRecommendations.bind(this);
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
    this.setState(nextState);
  }

  handleLanguageChange() {
    this.forceUpdate();
  }

  handleSignIn() {
    hfAccountStore.openLoginModal();
  }

  handleSignOut() {
    hfAccountStore.logout();
  }

  handleOpenRecommendations() {
    if (this.props.isHome && typeof window !== 'undefined') {
      window.location.hash = '#/galaxy/my_model_galaxy?cx=0&cy=0&cz=0&l=1';
      setTimeout(function () {
        appEvents.showRecommendationWindow.fire();
      }, 250);
      return;
    }
    appEvents.showRecommendationWindow.fire();
  }

  render() {
    const isAuthenticated = this.state.isAuthenticated;
    const user = this.state.user;
    const className = this.props.className ? ('hf-account-bar ' + this.props.className) : 'hf-account-bar';

    if (!isAuthenticated || !user) {
      return (
        <div className={className}>
          <button type='button' className='hf-signin-pill' onClick={this.handleSignIn}>
            <span className='hf-pill-badge'>HF</span>
            <span>{i18n.t('hf.signInShort')}</span>
          </button>
        </div>
      );
    }

    return (
      <div className={className}>
        <div className='hf-user-pill'>
          {user.avatarUrl ? (
            <img className='hf-user-avatar' src={user.avatarUrl} alt={user.username} />
          ) : (
            <span className='hf-pill-badge'>HF</span>
          )}
          <span className='hf-pill-username' title={user.fullname || user.username}>
            {user.username}
          </span>
          <button
            type='button'
            className='hf-pill-action primary'
            onClick={this.handleOpenRecommendations}
          >
            {i18n.t('hf.recommendationsShort')}
          </button>
          <button
            type='button'
            className='hf-pill-action'
            onClick={this.handleSignOut}
            title={i18n.t('hf.signOut')}
          >
            {i18n.t('hf.signOut')}
          </button>
        </div>
      </div>
    );
  }
}
