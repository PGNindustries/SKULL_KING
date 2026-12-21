// =====================================================================
// ILUSTRACIONES: cartas e iconos dibujados en SVG
// .a = color principal de la carta · .b = fondo (huecos) · .c = segundo tono
// =====================================================================
import { html } from 'https://cdn.jsdelivr.net/npm/htm@3.1.1/preact/standalone.module.js';
import { PIRATES, SUITS, cardName } from './engine.js';

const skull = html`
    <path class="a" d="M32 9C19 9 11 18 11 29c0 7 3 12 8 15v9h26v-9c5-3 8-8 8-15C53 18 45 9 32 9z"/>
    <circle class="b" cx="23" cy="30" r="5.5"/><circle class="b" cx="41" cy="30" r="5.5"/>
    <path class="b" d="M32 36l-3 6h6z"/><path class="lb" d="M27 47v6M32 47v6M37 47v6"/>`;

const PIRATE_LOOK = {
    PEDRO:  { hat: '#24476b', beard: '#3a2417' },
    ELIAS:  { hat: '#8a6414', beard: '#c9c2b4' },
    JAVI:   { hat: '#5b2a6e', beard: null },
    SERGIO: { hat: '#1c5c47', beard: '#a4501c' },
    TORRI:  { hat: '#1b1b1f', beard: '#1b1b1f' },
};

const pirate = id => {
    const look = PIRATE_LOOK[id] || PIRATE_LOOK.TORRI;
    return html`
        <circle fill="#e8b98c" cx="32" cy="35" r="14"/>
        ${look.beard && html`<path fill=${look.beard} d="M18 36c0 13 6 21 14 21s14-8 14-21c-3 4-6 5-9 4-3-1-7-1-10 0-3 1-6 0-9-4z"/>`}
        <path stroke="#1a0d08" stroke-width="2.4" stroke-linecap="round" fill="none" d=${look.beard ? 'M28 45c2 2 6 2 8 0' : 'M26 43c3 4 9 4 12 0'}/>
        <circle fill="#1a0d08" cx="26" cy="33" r="2.2"/>
        <path fill="#1a0d08" d="M33 29h11l-2 7c-3 2-6 1-7-1z"/><path stroke="#1a0d08" stroke-width="1.6" d="M19 27l27 5"/>
        <path fill=${look.hat} d="M7 28C9 14 20 8 32 8s23 6 25 20c-8-5-16-6-25-6S15 23 7 28z"/>
        <path class="la" d="M7 28c8-5 16-6 25-6s17 1 25 6"/>
        <circle class="a" cx="32" cy="15" r="3.6"/><path class="a" d="M30 17h4v3h-4z"/>`;
};

const ART = {
    PARROT: html`
        <path class="c" d="M29 42l9 1-3 17-7-2z"/>
        <path class="a" d="M23 15c7-9 23-5 23 9 0 11-5 18-13 23-8-3-13-12-11-22z"/>
        <path class="c" d="M44 25c3 10-2 18-12 22-2-10 2-18 12-22z"/>
        <path class="d" d="M24 15c-8 0-12 6-9 13 2-3 6-5 10-4z"/>
        <circle class="b" cx="31" cy="20" r="3"/><path class="la" d="M14 50h36"/>`,
    MAP: html`
        <path class="a" d="M8 17l16-6 16 6 16-6v36l-16 6-16-6-16 6z"/>
        <path class="c" d="M24 11l16 6v36l-16-6z"/>
        <path class="lb" stroke-dasharray="3 4" d="M14 40c5-9 12-4 16-10s6-7 11-6"/>
        <path class="lb" stroke-width="3" d="M43 20l6 6M49 20l-6 6"/>`,
    CHEST: html`
        <path class="c" d="M10 31c0-11 6-17 15-17h14c9 0 15 6 15 17z"/>
        <path class="a" d="M10 34h44v18H10z"/><path class="lb" d="M20 15v37M44 15v37"/>
        <path class="b" d="M26 28h12v13H26z"/><circle class="d" cx="32" cy="33" r="2.6"/><path class="d" d="M31 34h2v5h-2z"/>`,
    TRUMP: html`<path class="bone" d="M12 46l40 12M52 46L12 58"/>${skull}`,
    escape: html`
        <path class="la" stroke-width="3.5" d="M16 8v49"/>
        <path class="a" d="M18 11c9-6 17 5 32-1v25c-15 6-23-5-32 1z"/><path class="lb" d="M26 17c6 0 10 4 17 3M26 25c6 0 10 4 17 3"/>`,
    skullking: html`<g transform="translate(5 14) scale(.84)">${skull}</g><path class="d" d="M13 21L10 5l11 7L32 3l11 9 11-7-3 16c-12-4-26-4-38 0z"/>`,
    mermaid: html`
        <path class="a" d="M21 6h22c4 14-1 23-6 31-2 4-3 7-3 10h-4c0-3-1-6-3-10-5-8-10-17-6-31z"/>
        <path class="lb" d="M22 15c3 3 7 3 10 0 3 3 7 3 10 0M22 23c3 3 7 3 10 0 3 3 7 3 10 0M26 31c2 2 4 2 6 0 2 2 4 2 6 0"/>
        <path class="c" d="M32 45c-5-5-13-6-21-1 4 7 9 11 17 11l4 3 4-3c8 0 13-4 17-11-8-5-16-4-21 1z"/>`,
    tigress: html`
        <path class="a" d="M12 9l12 6c5-2 11-2 16 0l12-6-1 16c2 4 2 9 1 13-3 9-11 16-20 16s-17-7-20-16c-1-4-1-9 1-13z"/>
        <path class="lb" stroke-width="3" d="M32 15v8M25 17l2 6M39 17l-2 6M12 34l7 1M52 34l-7 1M14 42l6-1M50 42l-6-1"/>
        <path class="b" d="M19 29l9 2-4 4zM45 29l-9 2 4 4z"/><path class="b" d="M28 39h8l-4 5z"/><path class="lb" d="M32 43v3M26 48c3 1 5 0 6-2 1 2 3 3 6 2"/>`,
    kraken: html`
        <path class="tent" d="M20 34c-3 9-12 6-11-2M25 38c-1 12-12 16-17 11M32 39v17M39 38c1 12 12 16 17 11M44 34c3 9 12 6 11-2"/>
        <path class="a" d="M32 6c-10 0-16 8-16 17 0 6 3 11 5 17h22c2-6 5-11 5-17 0-9-6-17-16-17z"/>
        <circle class="b" cx="25" cy="27" r="4"/><circle class="b" cx="39" cy="27" r="4"/><circle class="d" cx="25" cy="27" r="1.6"/><circle class="d" cx="39" cy="27" r="1.6"/>`,
    whale: html`
        <path class="la" d="M24 17c0-7-8-8-10-4M24 17c0-7 8-8 10-4"/>
        <path class="a" d="M6 36c0-9 8-15 19-15 12 0 17 7 21 13 3-1 4-5 2-10 4 0 6 1 7 3 2-2 4-2 6-1-1 10-6 26-24 26H20C11 52 6 45 6 36z"/>
        <path class="c" d="M7 40c9 4 20 4 29 1-2 7-8 11-16 11C13 52 8 47 7 40z"/><circle class="b" cx="17" cy="33" r="2.4"/>`,
    coins: html`
        <circle class="c" cx="40" cy="38" r="17"/><circle class="lb" cx="40" cy="38" r="12" fill="none"/>
        <circle class="b" cx="25" cy="26" r="19"/><circle class="a" cx="25" cy="26" r="17"/><circle class="lb" cx="25" cy="26" r="12" fill="none"/>
        <path class="lb" stroke-width="3" d="M20 26l4 4 7-8"/>`,
};

const artOf = card => (card.type === 'suit' ? ART[card.suit] : card.type === 'pirate' ? pirate(card.pirateId) : ART[card.type]);
const kindOf = card => (card.type === 'suit' ? card.suit.toLowerCase() : card.type);

export const CardArt = ({ card }) => html`<svg viewBox="0 0 64 64" aria-hidden="true">${artOf(card)}</svg>`;

export const Card = ({ card, onClick, className = '', label, disabled }) => {
    const isNumber = card.type === 'suit';
    const name = isNumber ? SUITS[card.suit].label : card.type === 'pirate' ? PIRATES[card.pirateId].name : cardName(card).replace(/ \(.*/, '');
    const body = html`
        <span class="card-corner">${isNumber && html`<b>${card.value}</b>`}<${CardArt} card=${card}/></span>
        <span class="card-art"><${CardArt} card=${card}/></span>
        <span class="card-name">${name}</span>
        ${card.bonus > 0 && html`<span class="card-bonus">+${card.bonus}</span>`}
        ${card.playedAs && html`<span class="card-as">${card.playedAs === 'pirate' ? 'Pirata' : 'Huida'}</span>`}`;
    const cls = `card card-${kindOf(card)} ${className}`;
    return onClick
        ? html`<button type="button" class=${cls} onClick=${onClick} aria-label=${label || cardName(card)} aria-disabled=${disabled ? 'true' : undefined} title=${card.type === 'pirate' ? PIRATES[card.pirateId].desc : undefined}>${body}</button>`
        : html`<div class=${cls} role="img" aria-label=${label || cardName(card)}>${body}</div>`;
};

const ICONS = {
    exit:   'M14 4h5v16h-5M4 12h11M8 8l-4 4 4 4',
    help:   'M9 9a3 3 0 1 1 4.5 2.6c-1 .6-1.5 1.2-1.5 2.4M12 17.5v.5M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z',
    scores: 'M4 6h2M4 12h2M4 18h2M10 6h10M10 12h10M10 18h10',
    sound:  'M4 9.5v5h4l5 4v-13l-5 4zM16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11',
    mute:   'M4 9.5v5h4l5 4v-13l-5 4zM17 9.5l5 5M22 9.5l-5 5',
    hint:   'M9 18h6M10 21h4M8.5 15c-2-1.4-3-3.2-3-5.5a6.500 6.500 0 0 1 13 0c0 2.300-1 4.100-3 5.500z',
    chat:   'M4 5h16v11h-9l-5 4v-4H4z',
    close:  'M6 6l12 12M18 6L6 18',
    check:  'M5 12.500l4.500 4.500L19 7',
    plus:   'M12 5v14M5 12h14',
    minus:  'M5 12h14',
    copy:   'M9 9h11v11H9zM5 15H4V4h11v1',
    down:   'M12 4v15M6 13l6 6 6-6',
};
export const Icon = ({ name }) => html`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d=${ICONS[name]}/></svg>`;
