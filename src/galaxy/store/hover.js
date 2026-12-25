import React from 'react';
import eventify from 'ngraph.events';

import appEvents from '../service/appEvents.js';
import scene from './sceneStore.js';
import i18n from '../utils/i18n.js';


export default hoverStore();

function hoverStore() {
  let last = null;
  var store = {};
  eventify(store);

  appEvents.nodeHover.on(prepareViewModelAndNotifyConsumers);

  return store;

  function prepareViewModelAndNotifyConsumers(hoverDetails) {
    const id = hoverDetails.nodeIndex;
    const graph = scene.getGraph();
    if (id == null || !graph) {
      if (last) store.fire('changed', null);
      last = null;
      return;
    }
    const {x,y} = hoverDetails.mouseInfo;
    const language = i18n.getLanguage();
    // Only the selected model needs its license and ancestry resolved.
    if (!last || last.id !== id || last.graph !== graph) {
      const data = graph.getRawData();
      const count = list => list ? list.length - (list.indexOf(id) < 0 ? 0 : 1) : 0;
      last = {id, graph, name:data.labels[id],
        children:count(data.inLinks[id]), parents:count(data.outLinks[id])};
    } else if (last.left === x && last.top === y && last.language === language) {
      return;
    }
    last.left = x;
    last.top = y;
    last.language = language;
    store.fire('changed', createDefaultTemplate(last));
  }
}

function createDefaultTemplate(viewModel) {
  const zh = i18n.getLanguage() === 'zh';
  const left = viewModel.left > window.innerWidth - 365;
  const below = viewModel.top < 90;
  const style = {
    left: viewModel.left + (left ? -18 : 18),
    top: viewModel.top + (below ? 14 : -14),
    transform: 'translate(' + (left ? '-100%' : '0') + ',' + (below ? '0' : '-100%') + ')'
  };
  return (
    <div style={style} className="node-hover-tooltip">
      <strong>{viewModel.name}</strong>
      <span>{zh ? '直接衍生' : 'Direct derivatives'} <b>{viewModel.children}</b></span>
      <span>{zh ? '父模型' : 'Parents'} <b>{viewModel.parents}</b></span>
    </div>
  );
}
