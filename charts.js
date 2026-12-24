/* Graphs for the dashboard. Sizes are set from script because the page's security policy blocks style attributes. */

import { el } from './ui.js';

/** A round number at or above the highest value, split into four or five even steps. */
function scale(highest) {
    const rough = highest / 4;
    const power = 10 ** Math.floor(Math.log10(rough));
    const step = [1, 2, 2.5, 5, 10].find(n => n * power >= rough) * power;
    return { step, top: Math.ceil(highest / step) * step };
}

const short = new Intl.NumberFormat('en-GB', { notation: 'compact', maximumFractionDigits: 1 });
const full = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 });

/**
 * Upright bars over time, with a readout on hover, touch and the arrow keys.
 * points: [{ label, title, value, detail }], show: value as text, unit: how many of the value make one on the scale.
 */
export function columns({ name, points, show, unit = 1, every, everyOnPhone }) {
    const { step, top } = scale(Math.max(...points.map(p => p.value)) / unit);
    const axis = top >= 10000 ? short : full;
    const lines = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => {
        const line = el('span', { class: 'chart-line' }, el('span', {}, axis.format(i * step)));
        line.style.bottom = `${i * step / top * 100}%`;
        return line;
    });
    const last = points.length - 1;
    const slots = points.map((p, i) => {
        const bar = el('span', { class: 'chart-bar' });
        bar.style.height = `${p.value / unit / top * 100}%`;
        const label = (last - i) % every === 0 && el('span', { class: `chart-label${(last - i) % everyOnPhone ? ' is-extra' : ''}` }, p.label);
        return el('div', { class: 'chart-slot' }, bar, label);
    });
    const tip = el('div', { class: 'chart-tip', role: 'status', hidden: true });
    const plot = el('div', { class: 'chart-plot' }, lines, slots, tip);

    let at = -1;
    function pick(i) {
        if (i === at) return;
        slots[at]?.classList.remove('is-picked');
        at = i;
        tip.hidden = i < 0;
        if (i < 0) return;
        slots[i].classList.add('is-picked');
        tip.replaceChildren(el('strong', {}, show(points[i].value)), el('span', {}, points[i].detail), el('span', {}, points[i].title));
        const middle = slots[i].offsetLeft + slots[i].offsetWidth / 2 - tip.offsetWidth / 2;
        tip.style.left = `${Math.max(0, Math.min(middle, plot.clientWidth - tip.offsetWidth))}px`;
    }
    const follow = e => {
        const box = plot.getBoundingClientRect();
        pick(Math.max(0, Math.min(last, Math.floor((e.clientX - box.left) / box.width * points.length))));
    };
    const chart = el('div', {
        class: 'chart', tabindex: 0, role: 'group', 'aria-label': `${name}. Use the left and right arrow keys to read each bar.`,
        onpointermove: follow, onpointerdown: follow,
        onpointerleave: e => { if (e.pointerType === 'mouse') pick(-1); },
        onfocus: () => { if (chart.matches(':focus-visible')) pick(last); },
        onblur: () => pick(-1),
        onkeydown: e => {
            const next = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: last }[e.key];
            if (e.key === 'Escape') pick(-1);
            if (next === undefined) return;
            e.preventDefault();
            pick(Math.max(0, Math.min(last, next)));
        },
    }, plot);
    return chart;
}

/** Lying bars, longest value full width, each with its value written at the end. rows: [{ name, note, value, text }] */
export function bars(rows) {
    const highest = Math.max(...rows.map(r => r.value));
    return el('ul', { class: 'bars' }, rows.map(r => {
        const bar = el('span', { class: 'bars-fill' });
        bar.style.width = `${r.value / highest * 100}%`;
        return el('li', {},
            el('span', { class: 'bars-name' }, r.name, r.note && el('small', {}, r.note)),
            el('span', { class: 'bars-value' }, r.text),
            el('span', { class: 'bars-track', 'aria-hidden': 'true' }, bar));
    }));
}
