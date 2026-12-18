// src/galaxy/service/hfApiClient.js

import Promise from 'bluebird';
import config from '../../config.js';

const HF_BASE_URL = (config && config.hfBaseUrl) ? config.hfBaseUrl.replace(/\/+$/, '') : 'https://huggingface.co';
const OAUTH_PENDING_KEY = 'aiscg.hf.oauth_pending';
const CUSTOM_CLIENT_ID_KEY = 'aiscg.hf.oauth_client_id';
const TRENDING_CACHE_TTL_MS = 5 * 60 * 1000;

let trendingCache = {
  timestamp: 0,
  items: null
};

function requestJson(url, options) {
  const opts = options || {};
  const method = opts.method || 'GET';
  const headers = opts.headers || {};
  const body = opts.body || null;
  const timeoutMs = opts.timeoutMs || 12000;

  return new Promise(function (resolve, reject) {
    const xhr = new XMLHttpRequest();
    let settled = false;

    const timer = setTimeout(function () {
      if (settled) return;
      settled = true;
      try {
        xhr.abort();
      } catch (e) {
        // Ignore abort errors.
      }
      reject(new Error('Request timed out'));
    }, timeoutMs);

    xhr.open(method, url, true);
    Object.keys(headers).forEach(function (headerName) {
      if (headers[headerName] !== undefined && headers[headerName] !== null) {
        xhr.setRequestHeader(headerName, headers[headerName]);
      }
    });

    xhr.onreadystatechange = function () {
      if (xhr.readyState !== 4 || settled) return;
      settled = true;
      clearTimeout(timer);

      const status = xhr.status;
      let parsed = null;
      if (xhr.responseText) {
        try {
          parsed = JSON.parse(xhr.responseText);
        } catch (e) {
          parsed = null;
        }
      }

      if (status >= 200 && status < 300) {
        resolve(parsed);
      } else {
        const message = (parsed && (parsed.error_description || parsed.error || parsed.message))
          ? String(parsed.error_description || parsed.error || parsed.message)
          : ('HTTP ' + status);
        const err = new Error(message);
        err.status = status;
        reject(err);
      }
    };

    xhr.onerror = function () {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new Error('Network request failed'));
    };

    xhr.send(body);
  });
}

function fetchLabRecommendations(username, limit) {
  if (!config.recommendationUrl) return Promise.resolve([]);

  return requestJson(config.recommendationUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, limit }),
    timeoutMs: 2000
  }).then(function (data) {
    return data && Array.isArray(data.recommendations) ? data.recommendations : [];
  }).catch(function () {
    return [];
  });
}

function requestPublicOrAuthJson(url, token) {
  const headers = {};
  if (token) {
    headers.Authorization = 'Bearer ' + token;
  }

  return requestJson(url, { headers: headers }).catch(function (err) {
    if (token && (err.status === 401 || err.status === 403)) {
      return requestJson(url, {});
    }
    throw err;
  });
}

function normalizeAvatarUrl(avatarUrl) {
  if (!avatarUrl || typeof avatarUrl !== 'string') return '';
  if (avatarUrl.indexOf('http://') === 0 || avatarUrl.indexOf('https://') === 0) {
    return avatarUrl;
  }
  if (avatarUrl.charAt(0) === '/') {
    return HF_BASE_URL + avatarUrl;
  }
  return HF_BASE_URL + '/' + avatarUrl;
}

function verifyAccessToken(rawToken, authMethod) {
  const token = String(rawToken || '').trim();
  if (!token) {
    return Promise.reject(new Error('Empty access token'));
  }

  const headers = {
    Authorization: 'Bearer ' + token
  };

  return requestJson(HF_BASE_URL + '/api/whoami-v2', { headers: headers })
    .then(function (payload) {
      const username = payload && (payload.name || payload.preferred_username);
      if (!username) {
        throw new Error('Invalid Hugging Face user response');
      }
      return {
        username: String(username),
        fullname: String(payload.fullname || username),
        avatarUrl: normalizeAvatarUrl(payload.avatarUrl || payload.picture || ''),
        orgs: Array.isArray(payload.orgs)
          ? payload.orgs.map(function (org) { return org && org.name; }).filter(Boolean)
          : [],
        authMethod: authMethod || 'token'
      };
    })
    .catch(function (primaryErr) {
      if (authMethod !== 'oauth') {
        throw primaryErr;
      }
      return requestJson(HF_BASE_URL + '/oauth/userinfo', { headers: headers }).then(function (oidcUser) {
        const username = oidcUser && (oidcUser.preferred_username || oidcUser.name || oidcUser.sub);
        if (!username) {
          throw primaryErr;
        }
        return {
          username: String(username),
          fullname: String(oidcUser.name || username),
          avatarUrl: normalizeAvatarUrl(oidcUser.picture || ''),
          orgs: [],
          authMethod: 'oauth'
        };
      });
    });
}

function getConfiguredOAuthClientId() {
  if (typeof window !== 'undefined') {
    if (
      window.huggingface &&
      window.huggingface.variables &&
      window.huggingface.variables.OAUTH_CLIENT_ID
    ) {
      return String(window.huggingface.variables.OAUTH_CLIENT_ID).trim();
    }
    if (window.HF_OAUTH_CLIENT_ID) {
      return String(window.HF_OAUTH_CLIENT_ID).trim();
    }
  }

  if (config && config.hfOAuthClientId && String(config.hfOAuthClientId).trim()) {
    return String(config.hfOAuthClientId).trim();
  }

  if (typeof localStorage !== 'undefined') {
    try {
      const saved = localStorage.getItem(CUSTOM_CLIENT_ID_KEY);
      if (saved && saved.trim()) return saved.trim();
    } catch (e) {
      // Ignore storage access errors.
    }
  }

  return '';
}

function saveCustomOAuthClientId(clientId) {
  if (typeof localStorage === 'undefined') return;
  try {
    const trimmed = String(clientId || '').trim();
    if (trimmed) {
      localStorage.setItem(CUSTOM_CLIENT_ID_KEY, trimmed);
    } else {
      localStorage.removeItem(CUSTOM_CLIENT_ID_KEY);
    }
  } catch (e) {
    // Ignore storage access errors.
  }
}

function getOAuthRedirectUri() {
  if (typeof window === 'undefined' || !window.location) return '';
  return window.location.origin + window.location.pathname;
}

function generateRandomUrlSafeString(byteLength) {
  const length = byteLength || 32;
  const charset = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~';
  if (typeof window !== 'undefined' && window.crypto && window.crypto.getRandomValues) {
    const bytes = new Uint8Array(length);
    window.crypto.getRandomValues(bytes);
    let out = '';
    for (let i = 0; i < bytes.length; i++) {
      out += charset.charAt(bytes[i] % charset.length);
    }
    return out;
  }

  let fallback = '';
  for (let j = 0; j < length; j++) {
    fallback += charset.charAt(Math.floor(Math.random() * charset.length));
  }
  return fallback;
}

function base64UrlEncodeBytes(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function createPkceChallenge(verifier) {
  if (
    typeof window !== 'undefined' &&
    window.crypto &&
    window.crypto.subtle &&
    typeof TextEncoder !== 'undefined'
  ) {
    const data = new TextEncoder().encode(verifier);
    return Promise.resolve(window.crypto.subtle.digest('SHA-256', data))
      .then(function (digestBuffer) {
        return {
          challenge: base64UrlEncodeBytes(new Uint8Array(digestBuffer)),
          method: 'S256'
        };
      })
      .catch(function () {
        return { challenge: verifier, method: 'plain' };
      });
  }

  return Promise.resolve({ challenge: verifier, method: 'plain' });
}

function startOAuthLogin(optionalClientId) {
  const clientId = String(optionalClientId || getConfiguredOAuthClientId() || '').trim();
  if (!clientId) {
    return Promise.reject(new Error('MISSING_OAUTH_CLIENT_ID'));
  }

  saveCustomOAuthClientId(clientId);

  const redirectUri = getOAuthRedirectUri();
  const codeVerifier = generateRandomUrlSafeString(64);
  const state = generateRandomUrlSafeString(24);
  const returnHash = (typeof window !== 'undefined' && window.location && window.location.hash)
    ? window.location.hash
    : '';

  return createPkceChallenge(codeVerifier).then(function (pkce) {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(OAUTH_PENDING_KEY, JSON.stringify({
        clientId: clientId,
        redirectUri: redirectUri,
        codeVerifier: codeVerifier,
        state: state,
        returnHash: returnHash,
        createdAt: Date.now()
      }));
    }

    const scope = (
      typeof window !== 'undefined' &&
      window.huggingface &&
      window.huggingface.variables &&
      window.huggingface.variables.OAUTH_SCOPES
    ) ? String(window.huggingface.variables.OAUTH_SCOPES) : 'openid profile';

    const params = [
      'client_id=' + encodeURIComponent(clientId),
      'redirect_uri=' + encodeURIComponent(redirectUri),
      'response_type=code',
      'scope=' + encodeURIComponent(scope),
      'state=' + encodeURIComponent(state),
      'code_challenge=' + encodeURIComponent(pkce.challenge),
      'code_challenge_method=' + encodeURIComponent(pkce.method)
    ].join('&');

    window.location.assign(HF_BASE_URL + '/oauth/authorize?' + params);
    return true;
  });
}

function parseQueryParams(search) {
  const result = {};
  if (!search || typeof search !== 'string') return result;
  const trimmed = search.charAt(0) === '?' ? search.substring(1) : search;
  if (!trimmed) return result;

  trimmed.split('&').forEach(function (pair) {
    if (!pair) return;
    const idx = pair.indexOf('=');
    if (idx < 0) {
      result[decodeURIComponent(pair)] = '';
    } else {
      const k = decodeURIComponent(pair.substring(0, idx));
      const v = decodeURIComponent(pair.substring(idx + 1).replace(/\+/g, ' '));
      result[k] = v;
    }
  });
  return result;
}

function consumeOAuthCallbackIfPresent() {
  if (typeof window === 'undefined' || !window.location) {
    return Promise.resolve(null);
  }

  const query = parseQueryParams(window.location.search);
  if (!query.code && !query.error) {
    return Promise.resolve(null);
  }

  let pending = null;
  if (typeof sessionStorage !== 'undefined') {
    try {
      const raw = sessionStorage.getItem(OAUTH_PENDING_KEY);
      if (raw) {
        pending = JSON.parse(raw);
      }
      sessionStorage.removeItem(OAUTH_PENDING_KEY);
    } catch (e) {
      pending = null;
    }
  }

  const targetHash = (pending && pending.returnHash) ? pending.returnHash : (window.location.hash || '');
  if (window.history && typeof window.history.replaceState === 'function') {
    window.history.replaceState(null, '', window.location.pathname + targetHash);
  }

  if (query.error) {
    return Promise.reject(new Error(query.error_description || query.error));
  }

  if (!pending || !pending.clientId || !pending.codeVerifier) {
    return Promise.reject(new Error('OAuth session expired'));
  }

  if (pending.state && query.state !== pending.state) {
    return Promise.reject(new Error('OAuth state mismatch'));
  }

  const formBody = [
    'grant_type=authorization_code',
    'code=' + encodeURIComponent(query.code),
    'client_id=' + encodeURIComponent(pending.clientId),
    'redirect_uri=' + encodeURIComponent(pending.redirectUri),
    'code_verifier=' + encodeURIComponent(pending.codeVerifier)
  ].join('&');

  return requestJson(HF_BASE_URL + '/oauth/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: formBody
  }).then(function (tokenPayload) {
    const accessToken = tokenPayload && tokenPayload.access_token;
    if (!accessToken) {
      throw new Error('Missing OAuth access token');
    }
    return verifyAccessToken(accessToken, 'oauth').then(function (user) {
      return {
        token: accessToken,
        user: user
      };
    });
  });
}

function parseTimestamp(rawDate) {
  if (!rawDate) return null;
  const ms = new Date(rawDate).getTime();
  return isNaN(ms) ? null : ms;
}

function parseLikedEntries(payload) {
  const entries = [];
  if (!payload) return entries;

  const list = Array.isArray(payload)
    ? payload
    : (Array.isArray(payload.likes) ? payload.likes : []);

  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    if (!item) continue;

    if (typeof item === 'string') {
      entries.push({
        modelId: item,
        repoType: 'model',
        tags: [],
        pipelineTag: '',
        timestamp: null,
        sourceType: 'hf_like'
      });
      continue;
    }

    const repoObj = item.repo || {};
    const repoData = item.repoData || item;
    const repoType = String(repoObj.type || repoData.type || 'model').toLowerCase();
    const modelId = repoObj.name || repoData.id || repoData.modelId || item.id || '';
    if (!modelId) continue;

    entries.push({
      modelId: String(modelId),
      repoType: repoType,
      tags: Array.isArray(repoData.tags) ? repoData.tags : [],
      pipelineTag: repoData.pipeline_tag || '',
      likes: typeof repoData.likes === 'number' ? repoData.likes : 0,
      downloads: typeof repoData.downloads === 'number' ? repoData.downloads : 0,
      timestamp: parseTimestamp(item.createdAt || item.likedAt || repoData.lastModified),
      sourceType: 'hf_like'
    });
  }

  if (Array.isArray(payload.models)) {
    payload.models.forEach(function (repoId) {
      if (typeof repoId === 'string' && repoId) {
        entries.push({
          modelId: repoId,
          repoType: 'model',
          tags: [],
          pipelineTag: '',
          timestamp: null,
          sourceType: 'hf_like'
        });
      }
    });
  }

  return entries;
}

function fetchModelMetadata(modelId, token) {
  const encodedPath = String(modelId)
    .split('/')
    .map(function (seg) { return encodeURIComponent(seg); })
    .join('/');

  return requestPublicOrAuthJson(HF_BASE_URL + '/api/models/' + encodedPath, token)
    .then(function (data) {
      if (!data) return null;
      return {
        modelId: data.id || data.modelId || modelId,
        tags: Array.isArray(data.tags) ? data.tags : [],
        pipelineTag: data.pipeline_tag || '',
        likes: typeof data.likes === 'number' ? data.likes : 0,
        downloads: typeof data.downloads === 'number' ? data.downloads : 0
      };
    })
    .catch(function () {
      return null;
    });
}

function fetchUserHfActivity(username, token, localLookupFn) {
  if (!username) {
    return Promise.resolve([]);
  }

  const encodedUser = encodeURIComponent(username);
  const likesPromise = requestPublicOrAuthJson(
    HF_BASE_URL + '/api/users/' + encodedUser + '/likes',
    token
  ).then(parseLikedEntries).catch(function () {
    return [];
  });

  const authoredModelsPromise = requestPublicOrAuthJson(
    HF_BASE_URL + '/api/models?author=' + encodedUser + '&sort=lastModified&direction=-1&limit=25',
    token
  ).then(function (models) {
    if (!Array.isArray(models)) return [];
    return models.map(function (m) {
      return {
        modelId: String(m.id || m.modelId || ''),
        repoType: 'model',
        tags: Array.isArray(m.tags) ? m.tags : [],
        pipelineTag: m.pipeline_tag || '',
        likes: typeof m.likes === 'number' ? m.likes : 0,
        downloads: typeof m.downloads === 'number' ? m.downloads : 0,
        timestamp: parseTimestamp(m.lastModified || m.createdAt),
        sourceType: 'hf_authored'
      };
    }).filter(function (m) {
      return !!m.modelId;
    });
  }).catch(function () {
    return [];
  });

  return Promise.all([likesPromise, authoredModelsPromise]).then(function (parts) {
    const combined = parts[0].concat(parts[1]);
    const missingMetadataItems = [];

    for (let i = 0; i < combined.length; i++) {
      const entry = combined[i];
      if (entry.tags && entry.tags.length > 0) continue;

      if (typeof localLookupFn === 'function') {
        const localTags = localLookupFn(entry.modelId);
        if (Array.isArray(localTags) && localTags.length > 0) {
          entry.tags = localTags;
          continue;
        }
      }

      if (entry.repoType === 'model' && missingMetadataItems.length < 8) {
        missingMetadataItems.push(entry);
      }
    }

    if (missingMetadataItems.length === 0) {
      return combined;
    }

    return Promise.all(missingMetadataItems.map(function (entry) {
      return fetchModelMetadata(entry.modelId, token).then(function (meta) {
        if (meta) {
          entry.tags = meta.tags;
          entry.pipelineTag = meta.pipelineTag || entry.pipelineTag;
        }
      });
    })).then(function () {
      return combined;
    });
  });
}

function normalizeTrendingItem(raw, index) {
  if (!raw) return null;
  const item = raw.repoData || raw;
  const id = item.id || item.modelId || '';
  if (!id) return null;

  const parts = String(id).split('/');
  const author = item.author || (parts.length > 1 ? parts[0] : '');

  return {
    id: String(id),
    author: author,
    tags: Array.isArray(item.tags) ? item.tags : [],
    pipelineTag: item.pipeline_tag || '',
    likes: typeof item.likes === 'number' ? item.likes : 0,
    downloads: typeof item.downloads === 'number' ? item.downloads : 0,
    trendingScore: typeof item.trendingScore === 'number' ? item.trendingScore : 0,
    rank: index
  };
}

function fetchTrendingModels(token, forceRefresh) {
  const now = Date.now();
  if (!forceRefresh && trendingCache.items && (now - trendingCache.timestamp < TRENDING_CACHE_TTL_MS)) {
    return Promise.resolve(trendingCache.items);
  }

  return requestPublicOrAuthJson(
    HF_BASE_URL + '/api/models?sort=trendingScore&direction=-1&limit=60',
    token
  ).then(function (list) {
    if (!Array.isArray(list) || list.length === 0) {
      throw new Error('Empty trendingScore response');
    }
    return list.map(normalizeTrendingItem).filter(Boolean);
  }).catch(function () {
    return requestPublicOrAuthJson(HF_BASE_URL + '/api/trending?type=model', token)
      .then(function (payload) {
        const rawList = payload && Array.isArray(payload.recentlyTrending)
          ? payload.recentlyTrending
          : (Array.isArray(payload) ? payload : []);
        if (rawList.length === 0) {
          throw new Error('Empty trending fallback');
        }
        return rawList.map(normalizeTrendingItem).filter(Boolean);
      });
  }).catch(function () {
    return requestPublicOrAuthJson(
      HF_BASE_URL + '/api/models?sort=likes&direction=-1&limit=60',
      token
    ).then(function (list) {
      if (!Array.isArray(list)) return [];
      return list.map(normalizeTrendingItem).filter(Boolean);
    });
  }).catch(function () {
    return [];
  }).then(function (items) {
    if (items.length > 0) {
      trendingCache = {
        timestamp: Date.now(),
        items: items
      };
    }
    return items;
  });
}

export default {
  getHfBaseUrl: function () { return HF_BASE_URL; },
  verifyAccessToken: verifyAccessToken,
  getConfiguredOAuthClientId: getConfiguredOAuthClientId,
  saveCustomOAuthClientId: saveCustomOAuthClientId,
  getOAuthRedirectUri: getOAuthRedirectUri,
  startOAuthLogin: startOAuthLogin,
  consumeOAuthCallbackIfPresent: consumeOAuthCallbackIfPresent,
  fetchLabRecommendations: fetchLabRecommendations,
  fetchUserHfActivity: fetchUserHfActivity,
  fetchTrendingModels: fetchTrendingModels
};
