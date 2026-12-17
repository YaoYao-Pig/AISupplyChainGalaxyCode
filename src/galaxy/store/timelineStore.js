import eventify from 'ngraph.events';
import appEvents from '../service/appEvents.js';
import scene from './sceneStore.js';
import timelineIndex from '../utils/timelineIndex.js';

function createTimelineStore() {
    let debounceTimer = null;
    let playInterval = null;
    const state = {
        enabled: false,
        isPlaying: false,
        minDate: '',
        maxDate: '',
        currentDate: '',
        allDates: [],
        totalSteps: 0,
        currentIndex: 0
    };
    const api = { getState: () => state, setCurrentIndex, hideTimeline };
    eventify(api);

    appEvents.graphDownloaded.on(initialize);
    appEvents.toggleTimeline.on(toggleTimeline);
    appEvents.selectNode.on(hideTimeline);
    appEvents.togglePlay.on(togglePlay);
    appEvents.downloadGraphRequested.on(hideTimeline);

    function initialize() {
        stopTimers();
        const graph = scene.getGraph();
        const nodes = graph && graph.getRawData().nodeData;
        const dates = nodes ? timelineIndex(nodes).dates : [];
        state.enabled = false;
        state.allDates = dates;
        state.totalSteps = dates.length;
        state.currentIndex = Math.max(0, dates.length - 1);
        state.minDate = formatDate(dates[0]);
        state.maxDate = formatDate(dates[state.currentIndex]);
        state.currentDate = state.maxDate;
        api.fire('changed');
    }

    function setCurrentIndex(index) {
        if (!state.enabled || !Number.isInteger(index) || index < 0 ||
            index >= state.totalSteps || index === state.currentIndex) return;
        state.currentIndex = index;
        state.currentDate = formatDate(state.allDates[index]);
        if (index === state.totalSteps - 1) pause();
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
            debounceTimer = null;
            if (state.enabled) appEvents.timelineChanged.fire(state.allDates[index]);
        }, 100);
        api.fire('changed');
    }

    function advance() {
        const current = state.allDates[state.currentIndex];
        const year = current.getUTCFullYear();
        const month = current.getUTCMonth() + 1;
        // Clamp January 31 to the last day of February, even in a leap year.
        const day = Math.min(current.getUTCDate(), new Date(Date.UTC(year, month + 1, 0)).getUTCDate());
        const target = Date.UTC(year, month, day);
        let next = state.currentIndex + 1;
        while (next < state.totalSteps - 1 && state.allDates[next] < target) next++;
        setCurrentIndex(next);
    }

    function pause() {
        clearInterval(playInterval);
        playInterval = null;
        state.isPlaying = false;
    }

    function stopTimers() {
        pause();
        clearTimeout(debounceTimer);
        debounceTimer = null;
    }

    function togglePlay() {
        if (!state.enabled || state.totalSteps < 2) return;
        if (state.isPlaying) {
            pause();
        } else {
            if (state.currentIndex === state.totalSteps - 1) setCurrentIndex(0);
            state.isPlaying = true;
            playInterval = setInterval(advance, 2000);
        }
        api.fire('changed');
    }

    function toggleTimeline() {
        if (state.enabled) return hideTimeline();
        if (scene.isLoading() || state.totalSteps < 2) return;
        state.enabled = true;
        appEvents.timelineChanged.fire(state.allDates[state.currentIndex]);
        api.fire('changed');
    }

    function hideTimeline() {
        stopTimers();
        if (!state.enabled) return;
        state.enabled = false;
        appEvents.timelineChanged.fire(null);
        api.fire('changed');
    }

    function formatDate(date) {
        return date ? date.toISOString().slice(0, 10) : '';
    }

    return api;
}

export default createTimelineStore();
