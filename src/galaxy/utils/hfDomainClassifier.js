// src/galaxy/utils/hfDomainClassifier.js

const TASK_CATEGORIES = {
  'Multimodal': [
    'Any-to-Any',
    'Audio-Text-to-Text',
    'Document Question Answering',
    'Visual Document Retrieval',
    'Image-Text-to-Text',
    'Video-Text-to-Text',
    'Visual Question Answering',
    'Feature Extraction'
  ],
  'Natural Language Processing': [
    'Fill-Mask',
    'Question Answering',
    'Sentence Similarity',
    'Summarization',
    'Table Question Answering',
    'Text Classification',
    'Text Generation',
    'Text2Text Generation',
    'Text Ranking',
    'Token Classification',
    'Translation',
    'Zero-Shot Classification',
    'Conversational'
  ],
  'Computer Vision': [
    'Depth Estimation',
    'Image Classification',
    'Image Feature Extraction',
    'Image Segmentation',
    'Image-to-Image',
    'Image-to-Text',
    'Image-to-Video',
    'Keypoint Detection',
    'Mask Generation',
    'Object Detection',
    'Video Classification',
    'Text-to-Image',
    'Text-to-Video',
    'Unconditional Image Generation',
    'Zero-Shot Image Classification',
    'Zero-Shot Object Detection',
    'Text-to-3D',
    'Image-to-3D'
  ],
  'Audio': [
    'Audio Classification',
    'Audio-to-Audio',
    'Automatic Speech Recognition',
    'Text-to-Speech',
    'Text-to-Audio',
    'Voice Activity Detection'
  ],
  'Tabular': [
    'Tabular Classification',
    'Tabular Regression',
    'Tabular-to-Text',
    'Time Series Forecasting',
    'Reinforcement Learning'
  ]
};

const IGNORED_TAG_PREFIXES = [
  'license:',
  'arxiv:',
  'region:',
  'doi:',
  'dataset:',
  'eval:'
];

const BOILERPLATE_TAGS = {
  endpointscompatible: true,
  autotraincompatible: true,
  textgenerationinference: true,
  safetensors: true,
  pytorch: true,
  transformers: true,
  tensorboard: true,
  hasspace: true,
  customcode: true,
  modelindex: true,
  evalresults: true,
  en: true,
  us: true
};

const FAMILY_KEYWORDS = [
  'qwen', 'llama', 'deepseek', 'mistral', 'mixtral', 'gemma', 'phi',
  'yi', 'glm', 'chatglm', 'baichuan', 'internlm', 'internvl', 'falcon',
  'flux', 'sdxl', 'stablediffusion', 'whisper', 'bert', 'roberta',
  'bge', 'jina', 'clip', 'siglip', 'llava', 'smollm', 'codellama',
  'starcoder', 't5', 'bart', 'vit', 'yolo', 'sam'
];

function normalizeKey(raw) {
  if (!raw || typeof raw !== 'string') return '';
  return raw.trim().toLowerCase().replace(/[-_\s]+/g, '');
}

const TASK_KEY_TO_DOMAIN = {};
const NORMALIZED_TASK_KEYS = {};

Object.keys(TASK_CATEGORIES).forEach(function (domain) {
  TASK_CATEGORIES[domain].forEach(function (taskName) {
    const key = normalizeKey(taskName);
    if (key) {
      TASK_KEY_TO_DOMAIN[key] = domain;
      NORMALIZED_TASK_KEYS[key] = taskName;
    }
  });
});

function isMetadataPrefixTag(tag) {
  if (!tag || typeof tag !== 'string') return true;
  const lower = tag.trim().toLowerCase();
  for (let i = 0; i < IGNORED_TAG_PREFIXES.length; i++) {
    if (lower.indexOf(IGNORED_TAG_PREFIXES[i]) === 0) {
      return true;
    }
  }
  return false;
}

function extractBaseModelFromTag(tag) {
  if (!tag || typeof tag !== 'string') return null;
  const trimmed = tag.trim();
  const lower = trimmed.toLowerCase();
  if (lower.indexOf('base_model:') !== 0) return null;
  const rest = trimmed.substring('base_model:'.length);
  const parts = rest.split(':');
  return parts[parts.length - 1] || null;
}

function extractSignalTags(tags, pipelineTag) {
  const results = [];
  const seen = {};

  function pushTag(rawTag) {
    if (!rawTag || typeof rawTag !== 'string') return;
    const trimmed = rawTag.trim();
    if (!trimmed || isMetadataPrefixTag(trimmed)) return;

    const baseRef = extractBaseModelFromTag(trimmed);
    if (baseRef) {
      const baseKey = 'base:' + baseRef.toLowerCase();
      if (!seen[baseKey]) {
        seen[baseKey] = true;
        results.push({ key: baseKey, label: baseRef, weight: 0.9, isDisplay: false });
      }
      return;
    }

    const key = normalizeKey(trimmed);
    if (!key || seen[key]) return;
    seen[key] = true;

    let weight = 0.8;
    let isDisplay = true;

    if (NORMALIZED_TASK_KEYS[key]) {
      weight = 1.0;
    } else if (BOILERPLATE_TAGS[key]) {
      weight = 0.12;
      isDisplay = false;
    }

    results.push({
      key: key,
      label: trimmed,
      weight: weight,
      isDisplay: isDisplay
    });
  }

  if (pipelineTag) {
    pushTag(pipelineTag);
  }
  if (Array.isArray(tags)) {
    for (let i = 0; i < tags.length; i++) {
      pushTag(tags[i]);
    }
  }

  return results;
}

function extractDisplayTags(tags, pipelineTag, maxCount) {
  const limit = maxCount || 3;
  const signals = extractSignalTags(tags, pipelineTag);
  const display = [];

  for (let i = 0; i < signals.length; i++) {
    if (signals[i].isDisplay) {
      display.push(signals[i].label);
      if (display.length >= limit) break;
    }
  }

  return display;
}

function classifyDomains(tags, pipelineTag) {
  const domains = [];
  const seen = {};

  function checkTag(rawTag) {
    const key = normalizeKey(rawTag);
    if (!key) return;
    const domain = TASK_KEY_TO_DOMAIN[key];
    if (domain && !seen[domain]) {
      seen[domain] = true;
      domains.push(domain);
    }
  }

  if (pipelineTag) {
    checkTag(pipelineTag);
  }
  if (Array.isArray(tags)) {
    for (let i = 0; i < tags.length; i++) {
      checkTag(tags[i]);
    }
  }

  return domains;
}

function extractFamilyTokens(repoId, tags) {
  const tokens = [];
  const seen = {};
  const haystack = normalizeKey(String(repoId || '') + ' ' + (Array.isArray(tags) ? tags.join(' ') : ''));

  for (let i = 0; i < FAMILY_KEYWORDS.length; i++) {
    const kw = FAMILY_KEYWORDS[i];
    if (haystack.indexOf(kw) >= 0 && !seen[kw]) {
      seen[kw] = true;
      tokens.push(kw);
    }
  }

  return tokens;
}

export default {
  normalizeKey: normalizeKey,
  extractSignalTags: extractSignalTags,
  extractDisplayTags: extractDisplayTags,
  classifyDomains: classifyDomains,
  extractFamilyTokens: extractFamilyTokens
};
