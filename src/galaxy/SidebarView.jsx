// src/galaxy/SidebarView.jsx

import React from 'react';
import appEvents from './service/appEvents.js';
import i18n from './utils/i18n.js';
import '../styles/connections.less';

const maco = require('maco');
import { isCopyleft } from './store/licenseUtils.js';

function renderMetaDataItem(label, value) {
    if (value === null || value === undefined || value === '') return null;
    return (
        <div key={label} className="meta-item">
            <span>{label}</span>
            <strong>{String(value)}</strong>
        </div>
    );
}

function renderInfoList(title, items) {
    if (!Array.isArray(items) || items.length === 0) return null;
    return (
        <div key={title} className="sidebar-list-section">
            <h4>{title}</h4>
            <div className="sidebar-list simple">
                <ul>
                    {items.map((item, index) => <li key={`${item}-${index}`}>{item}</li>)}
                </ul>
            </div>
        </div>
    );
}

function renderTagList(tags, activeTag) {
    const handleTagClick = (tag) => {
        if (typeof tag === 'string' && tag) {
            appEvents.searchByTag.fire(tag);
        }
    };
    const validTags = Array.isArray(tags) ? tags.filter(tag => typeof tag === 'string' && tag) : [];

    return (
        <div className="sidebar-list-section">
            <h4>Tags ({validTags.length})</h4>
            {validTags.length > 0 ? (
                <div className="tag-list">
                    {validTags.map((tag, index) => {
                        const className = (tag === activeTag) ? "tag-item active" : "tag-item";
                        return (
                            <span key={`${tag}-${index}`} className={className} onClick={() => handleTagClick(tag)}>
                                {tag}
                            </span>
                        );
                    })}
                </div>
            ) : ( <p className="no-connections">None</p> )}
        </div>
    );
}

const PAGE_SIZE = 50;
const connectionName = node => node.name || `Node #${node.id}`;

class ConnectionList extends React.Component {
    constructor(props) {
        super(props);
        this.state = {start: 0, query: '', matches: null};
    }

    componentWillReceiveProps(next) {
        if (next.nodes !== this.props.nodes) {
            this.setState({start: 0, query: '', matches: null});
        }
    }

    componentDidUpdate(prevProps, prevState) {
        if (this.list && (prevState.start !== this.state.start || prevState.query !== this.state.query ||
            prevProps.nodes !== this.props.nodes)) {
            this.list.scrollTop = 0;
        }
    }

    filter(query) {
        const term = query.trim().toLowerCase();
        // Search the whole list once per change. Paging only slices the result.
        const matches = term ? this.props.nodes.filter(node =>
            node && String(connectionName(node)).toLowerCase().includes(term)
        ) : null;
        this.setState({start: 0, query, matches});
    }

    renderTools(title, count) {
        const {start, query} = this.state;
        const end = Math.min(start + PAGE_SIZE, count);
        const last = Math.max(0, Math.ceil(count / PAGE_SIZE) - 1) * PAGE_SIZE;
        const pageButton = (name, symbol, offset) => {
            const label = i18n.t('connections.' + name);
            return (
                <button type="button" className={'connection-' + name} title={label} aria-label={label}
                    disabled={offset < 0 || offset > last || offset === start}
                    onClick={() => this.setState({start: offset})}>{symbol}</button>
            );
        };
        const placeholder = i18n.t('connections.filter');
        const clear = i18n.t('connections.clear');
        return (
            <div className="connection-tools" role="group" aria-label={title}>
                <div className="connection-search">
                    <input type="text" className="connection-filter" value={query} autoComplete="off"
                        placeholder={placeholder} aria-label={title + ' · ' + placeholder}
                        ref={el => { this.input = el; }}
                        onChange={event => this.filter(event.target.value)}
                        onKeyDown={event => {
                            if (event.key === 'Escape' && !event.nativeEvent.isComposing) this.filter('');
                        }} />
                    {query && <button type="button" className="connection-clear" title={clear} aria-label={clear}
                        onClick={() => { this.filter(''); this.input.focus(); }}>×</button>}
                </div>
                <div className="connection-pages">
                    <span className="connection-range" aria-live="polite" aria-atomic="true">
                        {count ? `${start + 1}–${end} / ${count}` : '0 / 0'}
                    </span>
                    {pageButton('first', '«', 0)}
                    {pageButton('prev', '‹', start - PAGE_SIZE)}
                    {pageButton('next', '›', start + PAGE_SIZE)}
                    {pageButton('last', '»', last)}
                </div>
            </div>
        );
    }

    render() {
        const {direction, nodes} = this.props;
        const {start, matches} = this.state;
        const title = i18n.t('lineage.' + direction);
        const all = Array.isArray(nodes) ? nodes : [];
        const items = matches || all;
        return (
            <div className="sidebar-list-section sidebar-connections" data-direction={direction}>
                <h4>{title} ({all.length})</h4>
                {all.length > PAGE_SIZE && this.renderTools(title, items.length)}
                <div className="sidebar-list">
                    {items.length > 0 ? (
                        <ul ref={el => { this.list = el; }}>
                            {items.slice(start, start + PAGE_SIZE).map((node, index) => {
                                if (!node || node.id === undefined) return null;
                                const displayName = connectionName(node);
                                return (
                                    <li key={node.id + ':' + index}>
                                        <a href="#" className="node-focus" id={node.id}
                                            title={i18n.t('connections.focus', {name: displayName})}>
                                            {displayName}
                                        </a>
                                    </li>
                                );
                            })}
                        </ul>
                    ) : <p className="no-connections">{i18n.t(matches ? 'connections.noMatch' : 'connections.none')}</p>}
                </div>
            </div>
        );
    }
}

function renderInheritanceChain(selected, pinned, onHighlightClick, onNextClick) {
    const chain = pinned ? pinned.items : selected.inheritanceChain;
    if (!Array.isArray(chain) || chain.length === 0) {
        return null;
    }

    const handleContaminationClick = (modelName) => {
        // 这里的逻辑保持不变
        const modelNode = chain.find(item => item.model === modelName);
        if (modelNode) {
          appEvents.showLicenseContamination.fire(modelNode.model);
        }
    };

    return (
        <div className="sidebar-list-section">
            <div className="section-header">
                <h4>{i18n.t('chain.title')}</h4>
                <div className="button-group">
                    <button type="button" onClick={onHighlightClick} className="highlight-btn" aria-pressed={!!pinned}>
                        {i18n.t(pinned ? 'chain.clear' : 'chain.highlight')}
                    </button>
                    {(pinned ? pinned.ids : chain).length > 1 &&
                        <button type="button" onClick={onNextClick} className="next-btn">{i18n.t('chain.next')}</button>}
                </div>
            </div>
            {pinned && <p className="chain-controls-hint">
                <strong>{i18n.t('chain.direction')}</strong><br />
                {i18n.t('chain.hint')}
            </p>}
            <ul className="inheritance-list">
                {
                    chain.map(item => {
                        const id = pinned ? pinned.byName.get(item.model) : undefined;
                        let itemClass = "chain-item";
                        if (pinned ? item.model === selected.name : item.level === 0) itemClass += " current";
                        if (item.isRoot) itemClass += " root";

                        const isContagious = isCopyleft(item.license);

                        return (
                            <li key={item.id} className={itemClass}>
                                {item.level > 0 ? 
                                    <span className="level-indicator" title={i18n.t('lineage.minimum')}>{i18n.t('lineage.distance', {n: item.level})}</span> :
                                    <span className="level-indicator self">{i18n.t(pinned ? 'chain.start' : 'chain.current')}</span>
                                }
                                {id === undefined ? <span className="model-name">{item.model}</span> :
                                    <button type="button" className="model-name chain-inspect"
                                        onClick={() => appEvents.selectNode.fire(id)}>{item.model}</button>}
                                <div className="license-and-status">
                                    {isContagious && (
                                        <div className="contagious-license-container">
                                            <span className="contagious-icon" title="This is a copyleft (viral) license.">⚠️</span>
                                            <button 
                                                onClick={() => handleContaminationClick(item.model)} 
                                                className="analysis-btn-small"
                                                title={`Analyze downstream impact of ${item.license}`}>
                                                Analyze Impact
                                            </button>
                                        </div>
                                    )}

                                    <span className="license-badge">{item.license}</span>
                                </div>
                            </li>
                        );
                    })
                }
            </ul>
        </div>
    );
}

function renderAnalysisSection() {
    const handleShowReport = () => {
        appEvents.showLicenseReport.fire();
    };

    return (
        <div className="sidebar-list-section">
            <h4>Analysis</h4>
            <button onClick={handleShowReport} className="analysis-btn">
                {i18n.t('lineage.open')}
            </button>
        </div>
    );
}

function renderRippleSection(selectedNode) {
    const handleShowRipple = () => {
        if (selectedNode && selectedNode.id !== undefined) {
            appEvents.showRippleAnimation.fire(selectedNode.id);
        }
    };

    return (
        <div className="sidebar-list-section">
            <h4>Inheritance Explorer</h4>
            <button onClick={handleShowRipple} className="analysis-btn">
                Show Inheritance Ripple
            </button>
        </div>
    );
}

module.exports = require('maco')((x) => {
    const handleClose = () => {
        appEvents.selectNode.fire(undefined);
    };

    x.render = function () {
        const { data, isOpen, activeTag } = x.props;
        const containerClass = isOpen ? "sidebar-container open" : "sidebar-container";

        if (!data || !data.selectedNode) {
            return <div className={containerClass}></div>;
        }

        const { selectedNode, incoming, outgoing } = data;

        const handleHighlightChain = () => {
            if (data.pinnedChain) {
                appEvents.cls.fire();
                appEvents.focusScene.fire();
                return;
            }
            if (selectedNode && selectedNode.inheritanceChain) {
                appEvents.highlightChain.fire(selectedNode.inheritanceChain);
            }
        };

        const handleNextClick = () => {
            appEvents.focusNextInChain.fire();
        };

        return (
            <div className={containerClass}>
                <div className="sidebar-header">
                    <h3 title={selectedNode.name}>{selectedNode.name}</h3>
                    <button onClick={handleClose} className="close-btn" title="Close">&times;</button>
                </div>
                <div className="sidebar-content">
                    <div className="sidebar-metadata detailed">
                        {renderMetaDataItem("Author", selectedNode.author)}
                        {renderMetaDataItem("Downloads", selectedNode.downloads)}
                        {renderMetaDataItem("Likes", selectedNode.likes)}
                        {renderMetaDataItem("License", selectedNode.license)}
                    </div>
                    <hr />
                    
                    {renderInheritanceChain(selectedNode, data.pinnedChain, handleHighlightChain, handleNextClick)}
                    
                    {renderInfoList("Region", selectedNode.regions)}
                    {renderInfoList("ArXiv", selectedNode.arxivs)}
                    
                    {renderTagList(selectedNode.tags, activeTag)}
                    <hr />
                    
                    <ConnectionList key={'in:' + selectedNode.id} direction="incoming" nodes={incoming} />
                    <ConnectionList key={'out:' + selectedNode.id} direction="outgoing" nodes={outgoing} />
                    <hr />
                    {renderAnalysisSection()}
                    {renderRippleSection(selectedNode)}
                </div>
            </div>
        );
    };
}, React);
