// src/galaxy/store/hfAccountStore.js

import eventify from 'ngraph.events';
import Promise from 'bluebird';
import appEvents from '../service/appEvents.js';
import hfApiClient from '../service/hfApiClient.js';
import recommendationEngine from '../service/recommendationEngine.js';
import classifier from '../utils/hfDomainClassifier.js';
import scene from './sceneStore.js';

const SESSION_STORAGE_KEY = 'aiscg.hf.session.v1';
const INTERACTION_PREFIX = 'aiscg.hf.interactions.v1.';
const ANON_BUCKET = '__guest__';
const MAX_STORED_INTERACTIONS = 120;
const INTERACTION_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
const RECOMMENDATION_LIMIT = 16;

export default createHfAccountStore();

function createHfAccountStore() {
  let state = {
    user: null,
    token: '',
    authLoading: false,
    authError: '',
    loginModalOpen: false,
    recommendations: [],
    recommendationsLoading: false,
    recommendationsError: ''
  };

  let cachedHfActivity = null;
  let cachedTrendingModels = [];
  let refreshSequence = 0;
  let pendingRefresh = null;
  let initialized = false;
  let pendingOpenWindow = false;

  const api = {
    init: init,
    getState: getState,
    isAuthenticated: function () { return !!state.user; },
    consumePendingOpenWindow: consumePendingOpenWindow,
    openLoginModal: openLoginModal,
    closeLoginModal: closeLoginModal,
    loginWithToken: loginWithToken,
    loginWithOAuth: loginWithOAuth,
    logout: logout,
    refreshRecommendations: refreshRecommendations,
    syncRecommendations: syncRecommendations,
    jumpToRecommendedItem: jumpToRecommendedItem,
    resolveNodeIdForItem: resolveNodeIdForItem,
    getConfiguredOAuthClientId: hfApiClient.getConfiguredOAuthClientId,
    getOAuthRedirectUri: hfApiClient.getOAuthRedirectUri
  };

  eventify(api);

  appEvents.selectNode.on(handleSelectNode);
  appEvents.focusOnNode.on(handleFocusOnNode);
  appEvents.searchByTag.on(handleSearchByTag);
  appEvents.highlightChain.on(handleHighlightChain);
  appEvents.showRippleAnimation.on(handleShowRipple);
  appEvents.pathFound.on(handlePathFound);
  appEvents.graphDownloaded.on(handleGraphDownloaded);
  appEvents.openHfLoginModal.on(openLoginModal);

  return api;

  function emitChange() {
    api.fire('changed', getState());
  }

  function getState() {
    return {
      user: state.user,
      isAuthenticated: !!state.user,
      authLoading: state.authLoading,
      authError: state.authError,
      loginModalOpen: state.loginModalOpen,
      recommendations: state.recommendations.slice(),
      recommendationsLoading: state.recommendationsLoading,
      recommendationsError: state.recommendationsError
    };
  }

  function init() {
    if (initialized) return Promise.resolve(getState());
    initialized = true;

    return hfApiClient.consumeOAuthCallbackIfPresent()
      .then(function (oauthResult) {
        if (oauthResult && oauthResult.user) {
          pendingOpenWindow = true;
          applyAuthenticatedSession(oauthResult.user, oauthResult.token);
          appEvents.showRecommendationWindow.fire();
          return getState();
        }

        restorePersistedSession();
        return getState();
      })
      .catch(function (err) {
        restorePersistedSession();
        state.authError = err && err.message ? err.message : 'OAuth login failed';
        state.loginModalOpen = true;
        emitChange();
        return getState();
      });
  }

  function consumePendingOpenWindow() {
    const shouldOpen = pendingOpenWindow;
    pendingOpenWindow = false;
    return shouldOpen;
  }

  function restorePersistedSession() {
    if (typeof localStorage === 'undefined') return;
    try {
      const raw = localStorage.getItem(SESSION_STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (!saved || !saved.token || !saved.user || !saved.user.username) return;

      state.user = saved.user;
      state.token = saved.token;
      emitChange();

      hfApiClient.verifyAccessToken(saved.token, saved.user.authMethod || 'token')
        .then(function (freshUser) {
          state.user = freshUser;
          persistSession(freshUser, saved.token);
          emitChange();
          refreshRecommendations(false);
        })
        .catch(function (err) {
          if (err && (err.status === 401 || err.status === 403)) {
            clearPersistedSession();
            state.user = null;
            state.token = '';
            resetRecommendations();
            emitChange();
          } else {
            refreshRecommendations(false);
          }
        });
    } catch (e) {
      // Ignore corrupt session payload.
    }
  }

  function persistSession(user, token) {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify({
        user: user,
        token: token
      }));
    } catch (e) {
      // Ignore storage quota errors.
    }
  }

  function clearPersistedSession() {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.removeItem(SESSION_STORAGE_KEY);
    } catch (e) {
      // Ignore storage errors.
    }
  }

  function applyAuthenticatedSession(user, token) {
    state.user = user;
    state.token = token;
    state.authLoading = false;
    state.authError = '';
    state.loginModalOpen = false;
    cachedHfActivity = null;
    persistSession(user, token);
    mergeGuestInteractionsIntoUser(user.username);
    emitChange();
    refreshRecommendations(true);
  }

  function openLoginModal() {
    state.loginModalOpen = true;
    state.authError = '';
    emitChange();
  }

  function closeLoginModal() {
    state.loginModalOpen = false;
    state.authError = '';
    emitChange();
  }

  function loginWithToken(rawToken) {
    const trimmed = String(rawToken || '').trim();
    if (!trimmed) {
      state.authError = 'EMPTY_TOKEN';
      emitChange();
      return Promise.resolve(false);
    }

    state.authLoading = true;
    state.authError = '';
    emitChange();

    return hfApiClient.verifyAccessToken(trimmed, 'token')
      .then(function (user) {
        applyAuthenticatedSession(user, trimmed);
        appEvents.showRecommendationWindow.fire();
        return true;
      })
      .catch(function (err) {
        state.authLoading = false;
        state.authError = (err && err.status === 401)
          ? 'INVALID_TOKEN'
          : ((err && err.message) ? err.message : 'LOGIN_FAILED');
        emitChange();
        return false;
      });
  }

  function loginWithOAuth(optionalClientId) {
    state.authLoading = true;
    state.authError = '';
    emitChange();

    return hfApiClient.startOAuthLogin(optionalClientId)
      .catch(function (err) {
        state.authLoading = false;
        state.authError = (err && err.message) ? err.message : 'OAUTH_FAILED';
        emitChange();
        return false;
      });
  }

  function logout() {
    clearPersistedSession();
    state.user = null;
    state.token = '';
    state.authError = '';
    resetRecommendations();
    emitChange();
    appEvents.hideNodeListWindow.fire('hf-recommendations');
  }

  function resetRecommendations() {
    refreshSequence++;
    pendingRefresh = null;
    state.recommendations = [];
    state.recommendationsLoading = false;
    state.recommendationsError = '';
    cachedHfActivity = null;
  }

  function getInteractionStorageKey(username) {
    const bucket = username ? String(username).toLowerCase() : ANON_BUCKET;
    return INTERACTION_PREFIX + bucket;
  }

  function readInteractions(username) {
    if (typeof localStorage === 'undefined') return [];
    try {
      const raw = localStorage.getItem(getInteractionStorageKey(username));
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      const cutoff = Date.now() - INTERACTION_WINDOW_MS;
      return parsed.filter(function (item) {
        return item && typeof item.timestamp === 'number' && item.timestamp >= cutoff;
      });
    } catch (e) {
      return [];
    }
  }

  function writeInteractions(username, list) {
    if (typeof localStorage === 'undefined') return;
    try {
      const trimmed = list.slice(-MAX_STORED_INTERACTIONS);
      localStorage.setItem(getInteractionStorageKey(username), JSON.stringify(trimmed));
    } catch (e) {
      // Ignore storage quota errors.
    }
  }

  function mergeGuestInteractionsIntoUser(username) {
    if (!username) return;
    const guestItems = readInteractions(null);
    if (guestItems.length === 0) return;

    const userItems = readInteractions(username);
    const merged = userItems.concat(guestItems).sort(function (a, b) {
      return (a.timestamp || 0) - (b.timestamp || 0);
    });
    writeInteractions(username, merged);
    writeInteractions(null, []);
  }

  function recordNodeInteraction(nodeId, interactionType) {
    if (nodeId === undefined || nodeId === null) return;
    const graph = scene.getGraph();
    if (!graph) return;

    const info = graph.getNodeInfo(nodeId);
    if (!info || !info.name) return;

    const nd = typeof graph.getNodeData === 'function' ? (graph.getNodeData(nodeId) || {}) : {};
    const tags = Array.isArray(nd.tags) ? nd.tags.slice(0, 25) : [];
    const pipelineTag = nd.pipeline_tag || '';

    appendInteraction({
      type: interactionType,
      modelId: info.name,
      nodeId: nodeId,
      tags: tags,
      pipelineTag: pipelineTag,
      timestamp: Date.now()
    });
  }

  function appendInteraction(entry) {
    const username = state.user ? state.user.username : null;
    const list = readInteractions(username);
    const last = list.length > 0 ? list[list.length - 1] : null;

    if (
      last &&
      last.type === entry.type &&
      last.modelId === entry.modelId &&
      (entry.timestamp - last.timestamp < 2500)
    ) {
      return;
    }

    list.push(entry);
    writeInteractions(username, list);
  }

  function handleSelectNode(nodeId) {
    if (nodeId === undefined || nodeId === null) return;
    recordNodeInteraction(nodeId, 'select');
  }

  function handleFocusOnNode(nodeId) {
    if (nodeId === undefined || nodeId === null) return;
    recordNodeInteraction(nodeId, 'focus');
  }

  function handleSearchByTag(tag) {
    if (!tag || typeof tag !== 'string') return;
    appendInteraction({
      type: 'tag',
      modelId: '',
      tags: [tag],
      pipelineTag: '',
      timestamp: Date.now()
    });
  }

  function handleHighlightChain(chain) {
    if (!Array.isArray(chain) || chain.length === 0) return;
    const first = chain[0];
    if (first && first.model) {
      const nodeId = scene.getNodeIdByModelId(first.model);
      if (nodeId !== undefined) {
        recordNodeInteraction(nodeId, 'chain');
      }
    }
  }

  function handleShowRipple(nodeId) {
    if (nodeId === undefined || nodeId === null) return;
    recordNodeInteraction(nodeId, 'ripple');
  }

  function handlePathFound(pathNodes) {
    if (!Array.isArray(pathNodes)) return;
    if (pathNodes.length > 0) {
      recordNodeInteraction(pathNodes[0], 'path');
    }
    if (pathNodes.length > 1) {
      recordNodeInteraction(pathNodes[pathNodes.length - 1], 'path');
    }
  }

  function handleGraphDownloaded() {
    if (state.user) {
      refreshRecommendations(false);
    }
  }

  function lookupLocalTagsByModelId(modelId) {
    if (!modelId) return null;
    const graph = scene.getGraph();
    if (!graph) return null;
    let nodeId = scene.getNodeIdByModelId(modelId);
    if (nodeId === undefined && typeof graph.getRawData === 'function') {
      const raw = graph.getRawData();
      const labels = raw && Array.isArray(raw.labels) ? raw.labels : [];
      const targetLower = String(modelId).toLowerCase();
      for (let i = 0; i < labels.length; i++) {
        if (labels[i] && String(labels[i]).toLowerCase() === targetLower) {
          nodeId = i;
          break;
        }
      }
    }
    if (nodeId === undefined) return null;
    const nd = typeof graph.getNodeData === 'function' ? graph.getNodeData(nodeId) : null;
    return (nd && Array.isArray(nd.tags)) ? nd.tags : null;
  }

  function mapLabRecommendations(modelIds) {
    const graph = scene.getGraph();
    const username = state.user.username.toLowerCase();
    const seen = new Set();
    const items = [];
    for (let i = 0; i < modelIds.length && items.length < RECOMMENDATION_LIMIT; i++) {
      const name = modelIds[i];
      if (typeof name !== 'string' || !/^\w[\w.-]*(?:\/\w[\w.-]*)?$/.test(name)) continue;
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      const nodeId = graph ? scene.getNodeIdByModelId(name) : null;
      if (graph && nodeId == null) continue;

      const info = graph ? graph.getNodeInfo(nodeId) : {};
      const data = graph ? graph.getNodeData(nodeId) || {} : {};
      const author = data.author || (name.indexOf('/') >= 0 ? name.split('/')[0] : '');
      if (String(author).toLowerCase() === username) continue;
      seen.add(key);
      items.push({
        key, name, author, nodeId,
        inGalaxy: nodeId !== null,
        tags: classifier.extractDisplayTags(data.tags, data.pipeline_tag, 3),
        likes: Number(data.likes) || 0,
        downloads: Number(data.downloads) || 0,
        in: info.in || 0,
        out: info.out || 0,
        hfUrl: hfApiClient.getHfBaseUrl() + '/' + name
      });
    }
    return items;
  }

  function computeFromCachedSources() {
    const graph = scene.getGraph();
    const graphRawData = (graph && typeof graph.getRawData === 'function') ? graph.getRawData() : null;
    const localInteractions = readInteractions(state.user.username);

    return recommendationEngine.computeRecommendations({
      localInteractions: localInteractions,
      hfActivity: cachedHfActivity || [],
      trendingModels: cachedTrendingModels,
      graphRawData: graphRawData,
      currentUsername: state.user.username,
      hfBaseUrl: hfApiClient.getHfBaseUrl(),
      timeWindowMs: INTERACTION_WINDOW_MS,
      limit: RECOMMENDATION_LIMIT
    });
  }

  function resolveNodeIdForItem(item) {
    if (!item) return null;
    if (typeof item.nodeId === 'number' && !isNaN(item.nodeId)) {
      return item.nodeId;
    }
    if (!item.name) return null;

    const directId = scene.getNodeIdByModelId(item.name);
    if (directId !== undefined && directId !== null) {
      return directId;
    }

    const graph = scene.getGraph();
    if (!graph || typeof graph.getRawData !== 'function') return null;
    const raw = graph.getRawData();
    const labels = raw && Array.isArray(raw.labels) ? raw.labels : [];
    const targetLower = String(item.name).toLowerCase();

    for (let i = 0; i < labels.length; i++) {
      if (labels[i] && String(labels[i]).toLowerCase() === targetLower) {
        return i;
      }
    }
    return null;
  }

  function jumpToRecommendedItem(item) {
    if (!item) return false;
    const nodeId = resolveNodeIdForItem(item);
    if (nodeId !== null && nodeId !== undefined) {
      appEvents.selectNode.fire(nodeId);
      return true;
    }
    return false;
  }

  function syncRecommendations() {
    if (!state.user) return Promise.resolve([]);
    return pendingRefresh || refreshRecommendations(false);
  }

  function refreshRecommendations(forceNetwork) {
    if (!state.user) {
      state.recommendations = [];
      emitChange();
      return Promise.resolve([]);
    }

    const seq = ++refreshSequence;
    state.recommendationsLoading = true;
    state.recommendationsError = '';

    pendingRefresh = hfApiClient.fetchLabRecommendations(state.user.username, RECOMMENDATION_LIMIT)
      .then(function (modelIds) {
        if (seq !== refreshSequence) return [];
        const items = mapLabRecommendations(modelIds);
        return items.length ? items : loadFallbackRecommendations(forceNetwork, seq);
      })
      .then(function (items) {
        if (seq === refreshSequence) state.recommendations = items;
        return state.recommendations;
      })
      .catch(function (err) {
        if (seq === refreshSequence) state.recommendationsError = err.message || 'LOAD_FAILED';
        return state.recommendations;
      })
      .finally(function () {
        if (seq !== refreshSequence) return;
        pendingRefresh = null;
        state.recommendationsLoading = false;
        emitChange();
      });
    emitChange();
    return pendingRefresh;
  }

  function loadFallbackRecommendations(forceNetwork, seq) {
    const username = state.user.username;
    const token = state.token;

    const activityPromise = (forceNetwork || !cachedHfActivity)
      ? hfApiClient.fetchUserHfActivity(username, token, lookupLocalTagsByModelId)
      : Promise.resolve(cachedHfActivity);

    const trendingPromise = (forceNetwork || cachedTrendingModels.length === 0)
      ? hfApiClient.fetchTrendingModels(token, !!forceNetwork)
      : Promise.resolve(cachedTrendingModels);

    return Promise.all([activityPromise, trendingPromise])
      .then(function (results) {
        if (seq !== refreshSequence) return;
        cachedHfActivity = Array.isArray(results[0]) ? results[0] : [];
        cachedTrendingModels = Array.isArray(results[1]) ? results[1] : [];
      }, function (err) {
        if (seq === refreshSequence) state.recommendationsError = err.message || 'LOAD_FAILED';
      })
      .then(function () {
        return seq === refreshSequence ? computeFromCachedSources() : [];
      });
  }
}
