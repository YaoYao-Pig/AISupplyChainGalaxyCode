// src/galaxy/windows/RecommendationViewModel.js

import i18n from '../utils/i18n.js';

export default RecommendationViewModel;

function RecommendationViewModel() {
  this.id = 'hf-recommendations';
  this.class = 'hf-recommendation-window';
  this.className = 'hf-recommendation-window';
  this.title = i18n.t('hf.recommendations');
}
