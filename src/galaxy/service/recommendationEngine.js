// src/galaxy/service/recommendationEngine.js

import classifier from '../utils/hfDomainClassifier.js';

const DEFAULT_TIME_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
const RECENCY_HALF_LIFE_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_INDEXED_GRAPH_CANDIDATES = 5000;

const EVENT_TYPE_WEIGHTS = {
  path: 1.35,
  chain: 1.3,
  ripple: 1.25,
  select: 1.0,
  tag: 0.95,
  focus: 0.75,
  hf_like: 1.15,
  hf_authored: 1.05
};

let cachedLabelsRef = null;
let cachedGraphIndex = null;

function computeRawLogPop(likes, downloads, inDegree) {
  const l = Math.log(1 + Math.max(0, Number(likes) || 0));
  const d = Math.log(1 + Math.max(0, Number(downloads) || 0)) * 0.35;
  const deg = Math.log(1 + Math.max(0, Number(inDegree) || 0) * 15) * 0.6;
  return l + d + deg;
}

function getOrBuildGraphIndex(graphRawData) {
  if (!graphRawData || !Array.isArray(graphRawData.labels)) {
    return null;
  }

  if (cachedLabelsRef === graphRawData.labels && cachedGraphIndex) {
    return cachedGraphIndex;
  }

  const labels = graphRawData.labels;
  const nodeDataList = Array.isArray(graphRawData.nodeData) ? graphRawData.nodeData : [];
  const inLinks = Array.isArray(graphRawData.inLinks) ? graphRawData.inLinks : [];
  const outLinks = Array.isArray(graphRawData.outLinks) ? graphRawData.outLinks : [];

  const lowerNameToNodeId = {};
  const rawNodes = [];
  let maxLogPop = 1;

  for (let nodeId = 0; nodeId < labels.length; nodeId++) {
    const name = labels[nodeId];
    if (!name) continue;

    const strName = String(name);
    const lowerName = strName.toLowerCase();
    lowerNameToNodeId[lowerName] = nodeId;

    const nd = nodeDataList[nodeId] || {};
    const inDeg = Array.isArray(inLinks[nodeId]) ? inLinks[nodeId].length : 0;
    const likes = Number(nd.likes) || 0;
    const downloads = Number(nd.downloads) || 0;
    const rawLogPop = computeRawLogPop(likes, downloads, inDeg);
    if (rawLogPop > maxLogPop) maxLogPop = rawLogPop;

    if (labels.length <= MAX_INDEXED_GRAPH_CANDIDATES || likes > 0 || downloads >= 50 || inDeg > 0) {
      rawNodes.push({
        nodeId: nodeId,
        rawLogPop: rawLogPop
      });
    }
  }

  if (rawNodes.length > MAX_INDEXED_GRAPH_CANDIDATES) {
    rawNodes.sort(function (a, b) {
      return b.rawLogPop - a.rawLogPop;
    });
    rawNodes.length = MAX_INDEXED_GRAPH_CANDIDATES;
  } else if (rawNodes.length === 0 && labels.length > 0) {
    const fallbackCap = Math.min(labels.length, 500);
    for (let k = 0; k < fallbackCap; k++) {
      if (labels[k]) {
        rawNodes.push({ nodeId: k, rawLogPop: 0 });
      }
    }
  }

  const candidates = [];
  for (let i = 0; i < rawNodes.length; i++) {
    const id = rawNodes[i].nodeId;
    const strName = String(labels[id]);
    const lowerName = strName.toLowerCase();
    const nd = nodeDataList[id] || {};
    const inDeg = Array.isArray(inLinks[id]) ? inLinks[id].length : 0;
    const outDeg = Array.isArray(outLinks[id]) ? outLinks[id].length : 0;
    const tags = Array.isArray(nd.tags) ? nd.tags : [];
    const pipelineTag = nd.pipeline_tag || '';
    const parts = strName.split('/');
    const author = nd.author || (parts.length > 1 ? parts[0] : '');

    candidates.push({
      key: lowerName,
      name: strName,
      author: author,
      nodeId: id,
      inGalaxy: true,
      inDegree: inDeg,
      outDegree: outDeg,
      tags: tags,
      pipelineTag: pipelineTag,
      likes: Number(nd.likes) || 0,
      downloads: Number(nd.downloads) || 0,
      rawLogPop: rawNodes[i].rawLogPop,
      signals: classifier.extractSignalTags(tags, pipelineTag),
      domains: classifier.classifyDomains(tags, pipelineTag),
      families: classifier.extractFamilyTokens(strName, tags)
    });
  }

  cachedLabelsRef = labels;
  cachedGraphIndex = {
    lowerNameToNodeId: lowerNameToNodeId,
    candidates: candidates,
    maxLogPop: maxLogPop,
    labels: labels,
    nodeDataList: nodeDataList,
    inLinks: inLinks,
    outLinks: outLinks
  };

  return cachedGraphIndex;
}

function normalizeMap(scoreMap) {
  let maxVal = 0;
  Object.keys(scoreMap).forEach(function (k) {
    if (scoreMap[k] > maxVal) {
      maxVal = scoreMap[k];
    }
  });

  const normalized = {};
  if (maxVal <= 0) return normalized;

  Object.keys(scoreMap).forEach(function (k) {
    normalized[k] = scoreMap[k] / maxVal;
  });
  return normalized;
}

function computeRecencyDecay(timestamp, now, timeWindowMs, allowOlderBaseline) {
  if (!timestamp) {
    return allowOlderBaseline ? 0.55 : 0;
  }
  const ageMs = Math.max(0, now - timestamp);
  if (ageMs > timeWindowMs) {
    return allowOlderBaseline ? 0.25 : 0;
  }
  return Math.exp((-Math.LN2 * ageMs) / RECENCY_HALF_LIFE_MS);
}

function buildUserInterestProfile(localInteractions, hfActivity, now, timeWindowMs, currentUsername) {
  const rawTagScores = {};
  const rawDomainScores = {};
  const rawFamilyScores = {};
  const interactedModels = {};
  let signalCount = 0;

  if (currentUsername) {
    interactedModels['__user__:' + String(currentUsername).toLowerCase()] = true;
  }

  function accumulateEntry(entry, allowOlderBaseline) {
    if (!entry) return;
    const decay = computeRecencyDecay(entry.timestamp, now, timeWindowMs, allowOlderBaseline);
    if (decay <= 0) return;

    const eventType = entry.type || entry.sourceType || 'select';
    const baseWeight = EVENT_TYPE_WEIGHTS[eventType] || 1.0;
    const entryWeight = baseWeight * decay;

    if (entry.modelId) {
      interactedModels[String(entry.modelId).toLowerCase()] = true;
    }

    const tags = Array.isArray(entry.tags) ? entry.tags : [];
    const pipelineTag = entry.pipelineTag || '';
    const signals = classifier.extractSignalTags(tags, pipelineTag);
    const domains = classifier.classifyDomains(tags, pipelineTag);
    const families = classifier.extractFamilyTokens(entry.modelId, tags);

    for (let i = 0; i < signals.length; i++) {
      const sig = signals[i];
      const delta = entryWeight * sig.weight;
      rawTagScores[sig.key] = (rawTagScores[sig.key] || 0) + delta;
      signalCount += 1;
    }

    for (let d = 0; d < domains.length; d++) {
      const dom = domains[d];
      rawDomainScores[dom] = (rawDomainScores[dom] || 0) + entryWeight;
      signalCount += 1;
    }

    for (let f = 0; f < families.length; f++) {
      const fam = families[f];
      rawFamilyScores[fam] = (rawFamilyScores[fam] || 0) + entryWeight * 0.7;
    }
  }

  if (Array.isArray(localInteractions)) {
    for (let i = 0; i < localInteractions.length; i++) {
      accumulateEntry(localInteractions[i], false);
    }
  }

  if (Array.isArray(hfActivity)) {
    for (let j = 0; j < hfActivity.length; j++) {
      accumulateEntry(hfActivity[j], true);
    }
  }

  return {
    hasInterests: signalCount > 0,
    tagWeights: normalizeMap(rawTagScores),
    domainWeights: normalizeMap(rawDomainScores),
    familyWeights: normalizeMap(rawFamilyScores),
    interactedModels: interactedModels
  };
}

function scoreCandidateInterest(candidate, profile) {
  if (!profile.hasInterests) return 0;

  const signals = candidate.signals || classifier.extractSignalTags(candidate.tags, candidate.pipelineTag);
  const domains = candidate.domains || classifier.classifyDomains(candidate.tags, candidate.pipelineTag);
  const families = candidate.families || classifier.extractFamilyTokens(candidate.name, candidate.tags);

  let tagAccum = 0;
  for (let i = 0; i < signals.length; i++) {
    const sig = signals[i];
    const userPref = profile.tagWeights[sig.key] || 0;
    if (userPref > 0) {
      tagAccum += userPref * sig.weight;
    }
  }
  const tagScore = 1 - Math.exp(-tagAccum * 0.85);

  let domainScore = 0;
  for (let d = 0; d < domains.length; d++) {
    const domPref = profile.domainWeights[domains[d]] || 0;
    if (domPref > domainScore) {
      domainScore = domPref;
    }
  }

  let familyScore = 0;
  for (let f = 0; f < families.length; f++) {
    const famPref = profile.familyWeights[families[f]] || 0;
    if (famPref > familyScore) {
      familyScore = famPref;
    }
  }

  return 0.62 * tagScore + 0.28 * domainScore + 0.10 * familyScore;
}

function cloneIndexedCandidate(base) {
  return {
    key: base.key,
    name: base.name,
    author: base.author,
    nodeId: base.nodeId,
    inGalaxy: base.inGalaxy,
    inDegree: base.inDegree,
    outDegree: base.outDegree,
    tags: base.tags,
    pipelineTag: base.pipelineTag,
    likes: base.likes,
    downloads: base.downloads,
    rawLogPop: base.rawLogPop,
    liveTrendingNorm: 0,
    signals: base.signals,
    domains: base.domains,
    families: base.families
  };
}

function computeRecommendations(options) {
  const opts = options || {};
  const now = opts.now || Date.now();
  const timeWindowMs = opts.timeWindowMs || DEFAULT_TIME_WINDOW_MS;
  const limit = opts.limit || 16;
  const hfBaseUrl = (opts.hfBaseUrl || 'https://huggingface.co').replace(/\/+$/, '');
  const currentUsername = opts.currentUsername ? String(opts.currentUsername) : '';
  const currentUserLower = currentUsername.toLowerCase();

  const localInteractions = Array.isArray(opts.localInteractions) ? opts.localInteractions : [];
  const hfActivity = Array.isArray(opts.hfActivity) ? opts.hfActivity : [];
  const trendingModels = Array.isArray(opts.trendingModels) ? opts.trendingModels : [];
  const graphRawData = opts.graphRawData || null;

  const profile = buildUserInterestProfile(
    localInteractions,
    hfActivity,
    now,
    timeWindowMs,
    currentUsername
  );

  const candidateMap = {};
  let maxLogPop = 1;

  const graphIndex = getOrBuildGraphIndex(graphRawData);
  if (graphIndex) {
    if (graphIndex.maxLogPop > maxLogPop) {
      maxLogPop = graphIndex.maxLogPop;
    }
    for (let i = 0; i < graphIndex.candidates.length; i++) {
      const cloned = cloneIndexedCandidate(graphIndex.candidates[i]);
      candidateMap[cloned.key] = cloned;
    }
  }

  const trendingCount = trendingModels.length;
  for (let t = 0; t < trendingCount; t++) {
    const tr = trendingModels[t];
    if (!tr || !tr.id) continue;

    const lowerId = String(tr.id).toLowerCase();
    const rankScore = 1 - (t / Math.max(1, trendingCount + 4)) * 0.68;
    const rawLogPop = computeRawLogPop(tr.likes, tr.downloads, 0);
    if (rawLogPop > maxLogPop) maxLogPop = rawLogPop;

    if (!candidateMap[lowerId] && graphIndex && graphIndex.lowerNameToNodeId[lowerId] !== undefined) {
      const matchedNodeId = graphIndex.lowerNameToNodeId[lowerId];
      const matchedName = String(graphIndex.labels[matchedNodeId]);
      const nd = graphIndex.nodeDataList[matchedNodeId] || {};
      const inDeg = Array.isArray(graphIndex.inLinks[matchedNodeId]) ? graphIndex.inLinks[matchedNodeId].length : 0;
      const outDeg = Array.isArray(graphIndex.outLinks[matchedNodeId]) ? graphIndex.outLinks[matchedNodeId].length : 0;
      const mergedTags = (Array.isArray(nd.tags) && nd.tags.length > 0)
        ? nd.tags
        : (Array.isArray(tr.tags) ? tr.tags : []);
      const mergedPipeline = nd.pipeline_tag || tr.pipelineTag || '';

      candidateMap[lowerId] = {
        key: lowerId,
        name: matchedName,
        author: nd.author || tr.author || '',
        nodeId: matchedNodeId,
        inGalaxy: true,
        inDegree: inDeg,
        outDegree: outDeg,
        tags: mergedTags,
        pipelineTag: mergedPipeline,
        likes: Math.max(Number(nd.likes) || 0, Number(tr.likes) || 0),
        downloads: Math.max(Number(nd.downloads) || 0, Number(tr.downloads) || 0),
        rawLogPop: Math.max(rawLogPop, computeRawLogPop(nd.likes, nd.downloads, inDeg)),
        liveTrendingNorm: rankScore,
        signals: null,
        domains: null,
        families: null
      };
    } else if (candidateMap[lowerId]) {
      const existing = candidateMap[lowerId];
      existing.liveTrendingNorm = Math.max(existing.liveTrendingNorm, rankScore);
      if (tr.likes > existing.likes) existing.likes = tr.likes;
      if (tr.downloads > existing.downloads) existing.downloads = tr.downloads;
      if (!existing.pipelineTag && tr.pipelineTag) {
        existing.pipelineTag = tr.pipelineTag;
        existing.signals = null;
        existing.domains = null;
      }
      if ((!existing.tags || existing.tags.length === 0) && tr.tags && tr.tags.length > 0) {
        existing.tags = tr.tags;
        existing.signals = null;
        existing.domains = null;
        existing.families = null;
      }
      if (rawLogPop > existing.rawLogPop) existing.rawLogPop = rawLogPop;
    } else {
      candidateMap[lowerId] = {
        key: lowerId,
        name: String(tr.id),
        author: tr.author || '',
        nodeId: null,
        inGalaxy: false,
        inDegree: 0,
        outDegree: 0,
        tags: Array.isArray(tr.tags) ? tr.tags : [],
        pipelineTag: tr.pipelineTag || '',
        likes: Number(tr.likes) || 0,
        downloads: Number(tr.downloads) || 0,
        rawLogPop: rawLogPop,
        liveTrendingNorm: rankScore,
        signals: null,
        domains: null,
        families: null
      };
    }
  }

  const scoredFresh = [];
  const scoredSeenFallback = [];

  Object.keys(candidateMap).forEach(function (lowerKey) {
    const cand = candidateMap[lowerKey];
    if (currentUserLower && cand.author && String(cand.author).toLowerCase() === currentUserLower) {
      return;
    }

    const communityPopNorm = Math.min(1, cand.rawLogPop / maxLogPop);
    const hotnessScore = cand.liveTrendingNorm > 0
      ? (0.72 * cand.liveTrendingNorm + 0.28 * communityPopNorm)
      : (0.58 * communityPopNorm);

    const interestScore = scoreCandidateInterest(cand, profile);

    if (profile.hasInterests && interestScore < 0.02 && cand.liveTrendingNorm <= 0 && communityPopNorm < 0.25) {
      return;
    }
    if (!profile.hasInterests && cand.liveTrendingNorm <= 0 && communityPopNorm < 0.15) {
      return;
    }

    const finalScore = profile.hasInterests
      ? (0.64 * interestScore + 0.36 * hotnessScore + (cand.inGalaxy ? 0.03 : 0))
      : (0.86 * hotnessScore + (cand.inGalaxy ? 0.14 : 0));

    if (finalScore <= 0) return;

    const item = {
      candidate: cand,
      baseScore: finalScore
    };

    if (profile.interactedModels[lowerKey]) {
      scoredSeenFallback.push(item);
    } else {
      scoredFresh.push(item);
    }
  });

  scoredFresh.sort(function (a, b) {
    return b.baseScore - a.baseScore;
  });

  const topPool = scoredFresh.slice(0, Math.max(limit * 6, 80));
  const selected = [];
  const authorCounts = {};
  const usedKeys = {};

  while (selected.length < limit && topPool.length > 0) {
    let bestIdx = -1;
    let bestAdjusted = -1;

    for (let i = 0; i < topPool.length; i++) {
      const entry = topPool[i];
      if (usedKeys[entry.candidate.key]) continue;

      const authorKey = String(entry.candidate.author || entry.candidate.name.split('/')[0] || '').toLowerCase();
      const prevByAuthor = authorKey ? (authorCounts[authorKey] || 0) : 0;
      const penalty = Math.pow(0.8, prevByAuthor);
      const adjusted = entry.baseScore * penalty;

      if (adjusted > bestAdjusted) {
        bestAdjusted = adjusted;
        bestIdx = i;
      }
    }

    if (bestIdx < 0) break;

    const winner = topPool[bestIdx].candidate;
    usedKeys[winner.key] = true;
    const winAuthorKey = String(winner.author || winner.name.split('/')[0] || '').toLowerCase();
    if (winAuthorKey) {
      authorCounts[winAuthorKey] = (authorCounts[winAuthorKey] || 0) + 1;
    }
    selected.push(winner);
  }

  if (selected.length < limit && scoredSeenFallback.length > 0) {
    scoredSeenFallback.sort(function (a, b) {
      return b.baseScore - a.baseScore;
    });
    for (let s = 0; s < scoredSeenFallback.length && selected.length < limit; s++) {
      const fb = scoredSeenFallback[s].candidate;
      if (!usedKeys[fb.key]) {
        usedKeys[fb.key] = true;
        selected.push(fb);
      }
    }
  }

  return selected.map(function (cand) {
    const cleanTags = classifier.extractDisplayTags(cand.tags, cand.pipelineTag, 3);
    return {
      key: cand.key,
      name: cand.name,
      author: cand.author,
      nodeId: cand.nodeId,
      inGalaxy: cand.inGalaxy,
      tags: cleanTags,
      likes: cand.likes,
      downloads: cand.downloads,
      in: cand.inDegree,
      out: cand.outDegree,
      hfUrl: hfBaseUrl + '/' + cand.name
    };
  });
}

export default {
  computeRecommendations: computeRecommendations,
  DEFAULT_TIME_WINDOW_MS: DEFAULT_TIME_WINDOW_MS
};
