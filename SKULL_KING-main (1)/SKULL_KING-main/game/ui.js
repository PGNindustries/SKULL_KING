// =====================================================================
// PANTALLAS
// Preact + htm: componentes como los de React, sin paso de compilación.
// =====================================================================
import { html, render, useEffect, useRef, useState } from 'https://cdn.jsdelivr.net/npm/htm@3.1.1/preact/standalone.module.js';
import {
    EMOTES, MAX_PLAYERS, PIRATES, STATE_VERSION, SUITS,
    canPlay, cardName, cleanName, createGame, current, inGame, resolveCards, sortHand, suitToFollow, waitingFor,
} from './engine.js';
import { LEVELS, decide, step } from './ai.js';
import { Card, CardArt, Icon } from './art.js';
import { play, setMuted } from './sound.js';
import { cleanCode, connect, explain } from './net.js';

const CONFIG = window.SK_CONFIG || {};
const LOCAL_ID = 'yo';

// El navegador puede bloquear el almacenamiento dentro de un iframe: se juega igual, sin guardar.
const store = {
    get(key, fallback = null) { try { const v = localStorage.getItem(`sk_${key}`); return v === null ? fallback : JSON.parse(v); } catch { return fallback; } },
    set(key, value) { try { value === null ? localStorage.removeItem(`sk_${key}`) : localStorage.setItem(`sk_${key}`, JSON.stringify(value)); } catch { /* sin almacenamiento */ } },
};

const copyText = async text => {
    try { await navigator.clipboard.writeText(text); return true; } catch { /* iframe sin permiso: método clásico */ }
    const area = Object.assign(document.createElement('textarea'), { value: text });
    document.body.append(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
};

const inviteLink = code => {
    try {
        const { origin, pathname } = window.parent.location;
        return origin.startsWith('http') ? `${origin}${pathname.replace(/~\/\+\/$/, '')}?sala=${code}` : null;
    } catch { return null; }
};

const savedGame = () => { const g = store.get('partida'); return g && g.version === STATE_VERSION && inGame(g) ? g : null; };
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const nameList = players => players.map(p => p.name).join(', ');
const ranking = players => [...players].sort((a, b) => b.score - a.score);

// ── Partida: estado, envío de jugadas y relojes ──────────────────────
const useGame = notify => {
    const [game, setGame] = useState(null);
    const [session, setSession] = useState(null); // { mode: 'local' } o { mode: 'online', code, net }
    const [busy, setBusy] = useState(false);
    const live = useRef(null);
    const sending = useRef(false);

    const show = state => { live.current = state; setGame(state); };
    const uid = !session ? null : session.mode === 'local' ? LOCAL_ID : session.net.uid;

    const send = async action => {
        try {
            if (session.mode === 'local') {
                let next = step(live.current, action);
                // En solitario no hay sala de espera: la revancha empieza al momento.
                if (action.type === 'REMATCH') next = step(next, { type: 'START', uid });
                show(next);
                store.set('partida', inGame(next) && next.phase !== 'GAME_END' ? next : null);
                return true;
            }
            // Las jugadas automáticas no bloquean las del jugador, pero un doble toque no se envía dos veces.
            const manual = action.type !== 'AUTO' && action.type !== 'RESOLVE';
            if (manual && sending.current) return false;
            if (manual) { sending.current = true; setBusy(true); }
            try { await session.net.send(session.code, action); } finally { if (manual) { sending.current = false; setBusy(false); } }
            return true;
        } catch (error) {
            if (!error.silent) notify(explain(error));
            return false;
        }
    };

    useEffect(() => {
        if (!session || session.mode !== 'online') return undefined;
        return session.net.watch(session.code, show, error => { notify(explain(error)); setSession(null); show(null); });
    }, [session]);

    // Quien mueve a la máquina: primero el capitán. Si no responde, lo hace el siguiente
    // jugador un poco después, así la partida no depende de que el capitán siga conectado.
    useEffect(() => {
        if (!game || !session) return undefined;
        const humans = game.players.filter(p => !p.bot && !p.away).sort((a, b) => (b.uid === game.hostId) - (a.uid === game.hostId));
        const turn = humans.findIndex(p => p.uid === uid);
        if (turn === -1) return undefined;
        let action = null, delay = 0;
        if (game.phase === 'TRICK_RESOLVING') {
            action = { type: 'RESOLVE', tick: game.tick };
            delay = 2600;
        } else {
            const waiting = waitingFor(game);
            const auto = waiting.find(p => p.bot || p.away);
            const limit = session.mode === 'online' ? game.options.turnSeconds : 0;
            if (auto) { action = { type: 'AUTO', uid: auto.uid, tick: game.tick }; delay = game.phase === 'BIDDING' ? 350 : 950; }
            else if (waiting.length && limit) { action = { type: 'AUTO', uid: waiting[0].uid, tick: game.tick }; delay = limit * 1000; }
        }
        if (!action) return undefined;
        let timer = setTimeout(function fire() {
            send(action);
            timer = setTimeout(fire, 4000); // reintenta si falló la red
        }, delay + turn * 2500);
        return () => clearTimeout(timer);
    }, [game && game.tick, session]);

    return {
        game, uid, busy, send,
        online: Boolean(session && session.mode === 'online'),
        startLocal({ name, rivals, level, rounds }) {
            let state = createGame({ roomId: 'SOLO', uid: LOCAL_ID, name, options: { rounds, mermaidRule: store.get('sirena', 'casa'), turnSeconds: 0 } });
            for (let i = 0; i < rivals; i++) state = step(state, { type: 'ADD_BOT', uid: LOCAL_ID, level });
            state = step(state, { type: 'START', uid: LOCAL_ID });
            store.set('partida', state);
            show(state);
            setSession({ mode: 'local' });
        },
        resumeLocal() { show(savedGame()); setSession({ mode: 'local' }); },
        async enterOnline(name, code) {
            setBusy(true);
            try {
                const net = await connect(CONFIG.firebase);
                const room = code || await net.create(name);
                if (code) await net.send(code, { type: 'JOIN', uid: net.uid, name });
                store.set('sala', room);
                show(null);
                setSession({ mode: 'online', code: room, net });
            } catch (error) { notify(explain(error)); } finally { setBusy(false); }
        },
        async leave() {
            if (session.mode === 'online') {
                if (!live.current || !inGame(live.current) || live.current.phase === 'GAME_END') store.set('sala', null);
                await send({ type: 'LEAVE', uid });
            }
            setSession(null);
            show(null);
        },
    };
};

// ── Piezas comunes ───────────────────────────────────────────────────
const Dialog = ({ title, onClose, children, className = '' }) => {
    const ref = useRef(null);
    useEffect(() => { const d = ref.current; d.showModal(); return () => d.close(); }, []);
    return html`
        <dialog ref=${ref} class=${`dialog ${className}`} aria-label=${title}
            onCancel=${e => { e.preventDefault(); if (onClose) onClose(); }}
            onClick=${e => { if (onClose && e.target === ref.current) onClose(); }}>
            <div class="dialog-body">
                <div class="dialog-head"><h2>${title}</h2>${onClose && html`<button class="icon-btn" onClick=${onClose} aria-label="Cerrar"><${Icon} name="close"/></button>`}</div>
                ${children}
            </div>
        </dialog>`;
};

const Choice = ({ label, value, options, onChange }) => html`
    <div class="field" role="group" aria-label=${label}>
        <span class="label">${label}</span>
        <div class="choice">${options.map(([id, text]) => html`
            <button type="button" key=${id} aria-pressed=${value === id} onClick=${() => onChange(id)}>${text}</button>`)}
        </div>
    </div>`;

const Stepper = ({ label, value, min, max, onChange }) => html`
    <div class="field"><span class="label">${label}</span>
        <div class="stepper">
            <button type="button" class="icon-btn" aria-label="Quitar uno" disabled=${value <= min} onClick=${() => onChange(value - 1)}><${Icon} name="minus"/></button>
            <output>${value}</output>
            <button type="button" class="icon-btn" aria-label="Añadir uno" disabled=${value >= max} onClick=${() => onChange(value + 1)}><${Icon} name="plus"/></button>
        </div>
    </div>`;

const LEVEL_OPTIONS = Object.entries(LEVELS).map(([id, l]) => [id, l.label]);

// ── Reglas ───────────────────────────────────────────────────────────
const RULE_CARDS = [
    [{ type: 'skullking' }, 'Skull King', 'Gana a todo, salvo a la Sirena.'],
    [{ type: 'pirate', pirateId: 'PEDRO' }, 'Piratas', 'Ganan a las Sirenas y a todos los números. Entre piratas, gana el primero. Cada uno tiene un poder al ganar.'],
    [{ type: 'mermaid' }, 'Sirenas', 'Ganan a los números y al Skull King. Pierden contra los piratas.'],
    [{ type: 'tigress' }, 'Tigresa', 'Al jugarla eliges si cuenta como pirata o como huida.'],
    [{ type: 'suit', suit: 'TRUMP', value: 14 }, 'Jolly Roger', 'Triunfo del 1 al 14. Gana a los otros palos. Cuando hay uno en la mesa, nadie tiene que seguir palo.'],
    [{ type: 'suit', suit: 'PARROT', value: 14 }, 'Loro, Mapa y Cofre', 'Del 1 al 14. Gana el número más alto del palo que salió primero.'],
    [{ type: 'escape' }, 'Huida', 'Pierde siempre. Si todos huyen, gana quien huyó primero.'],
    [{ type: 'kraken' }, 'Kraken', 'Destruye la baza: no la gana nadie. Quien lo jugó empieza la siguiente.'],
    [{ type: 'whale' }, 'Ballena', 'Anula a los especiales. Gana el número más alto, sea del palo que sea.'],
    [{ type: 'coins' }, 'Alianza', 'Pierde la baza y te alía con quien la gana: 20 puntos para cada uno si los dos acertáis vuestra apuesta.'],
];

const Rules = ({ onClose, mermaidRule }) => {
    const [tab, setTab] = useState('partida');
    return html`
        <${Dialog} title="Reglas" onClose=${onClose} className="wide">
            <${Choice} label="Apartado" value=${tab} onChange=${setTab} options=${[['partida', 'Partida'], ['cartas', 'Cartas'], ['puntos', 'Puntos'], ['piratas', 'Piratas']]}/>
            <div class="rules">
            ${tab === 'partida' && html`
                <ol>
                    <li><b>Reparto.</b> En la ronda 1 recibes una carta, en la 2 dos cartas, y así hasta la 10. Con 8 jugadores, la última ronda es de 9 porque no hay más cartas.</li>
                    <li><b>Apuesta.</b> Di cuántas bazas vas a ganar. Puede ser cero. Las apuestas se ven cuando todos han elegido.</li>
                    <li><b>Baza.</b> Cada uno juega una carta. Si la primera carta con número es Loro, Mapa o Cofre, hay que seguir ese palo si lo tienes. Los especiales y el Jolly Roger se pueden jugar siempre.</li>
                    <li><b>Siguiente.</b> Quien gana la baza empieza la siguiente. Quien abre una ronda es quien ganó la última baza de la anterior.</li>
                </ol>
                <p>Se trata de acertar tu apuesta exacta, ni una baza más ni una menos.</p>`}
            ${tab === 'cartas' && html`<ul class="rule-cards">${RULE_CARDS.map(([card, name, text]) => html`
                <li key=${name}><${Card} card=${card}/><div><h3>${name}</h3><p>${text}${name === 'Sirenas' && mermaidRule !== 'oficial' ? ' Con la regla de la casa, solo vencen al Skull King si se juegan después de él.' : ''}</p></div></li>`)}</ul>`}
            ${tab === 'puntos' && html`
                <table class="rule-table"><tbody>
                    <tr><th>Aciertas una apuesta de 1 o más</th><td>20 por baza</td></tr>
                    <tr><th>Aciertas una apuesta de cero</th><td>10 × ronda</td></tr>
                    <tr><th>Fallas una apuesta de 1 o más</th><td>−10 por baza de diferencia</td></tr>
                    <tr><th>Fallas una apuesta de cero</th><td>−10 × ronda</td></tr>
                </tbody></table>
                <h3>Puntos extra, solo si aciertas</h3>
                <table class="rule-table"><tbody>
                    <tr><th>Un 14 de Loro, Mapa o Cofre en tu baza</th><td>10</td></tr>
                    <tr><th>El 14 de Jolly Roger en tu baza</th><td>20</td></tr>
                    <tr><th>Tu pirata captura una Sirena</th><td>20</td></tr>
                    <tr><th>Tu Skull King captura un pirata</th><td>30 cada uno</td></tr>
                    <tr><th>Tu Sirena captura al Skull King</th><td>40</td></tr>
                    <tr><th>Alianza cumplida</th><td>20 a cada aliado</td></tr>
                </tbody></table>`}
            ${tab === 'piratas' && html`
                <p>Si ganas una baza con uno de estos piratas, usas su poder. En la última baza de la ronda solo actúan Pedro y Elías.</p>
                <ul class="rule-cards">${Object.entries(PIRATES).map(([id, p]) => html`
                    <li key=${id}><${Card} card=${{ type: 'pirate', pirateId: id }}/><div><h3>${p.name}</h3><p>${p.desc}</p></div></li>`)}</ul>`}
            </div>
        <//>`;
};

// ── Portada ──────────────────────────────────────────────────────────
const COVER = [{ type: 'suit', suit: 'PARROT', value: 14 }, { type: 'mermaid' }, { type: 'skullking' }, { type: 'pirate', pirateId: 'TORRI' }, { type: 'suit', suit: 'TRUMP', value: 14 }];

const Home = ({ api, notify, onRules }) => {
    const invited = cleanCode(CONFIG.room);
    const [name, setName] = useState(store.get('nombre', ''));
    const [mode, setMode] = useState(invited ? 'online' : 'solo');
    const [setup, setSetup] = useState(store.get('ajustes', { rivals: 3, level: 'normal', rounds: 10 }));
    const [code, setCode] = useState(invited || store.get('sala', '') || '');
    const saved = savedGame();
    const stats = store.get('marcas');
    const change = patch => { const next = { ...setup, ...patch }; setSetup(next); store.set('ajustes', next); };
    const go = action => {
        try { const clean = cleanName(name); store.set('nombre', clean); action(clean); }
        catch (error) { notify(error.message); document.getElementById('nombre').focus(); }
    };
    return html`
        <main class="home">
            <section class="cover">
                <h1>Skull King</h1>
                <p>Juego de bazas para 2 a ${MAX_PLAYERS} piratas. Apuesta cuántas bazas vas a ganar y clávalo, solo contra la máquina o con tus amigos.</p>
                <div class="fan" aria-hidden="true">${COVER.map((c, i) => html`<${Card} key=${i} card=${c}/>`)}</div>
            </section>
            <form class="panel setup" onSubmit=${e => {
                e.preventDefault();
                if (mode === 'solo') go(n => api.startLocal({ name: n, ...setup }));
                else if (cleanCode(code)) go(n => api.enterOnline(n, cleanCode(code)));
                else go(n => api.enterOnline(n));
            }}>
                ${saved && html`<button type="button" class="btn resume" onClick=${api.resumeLocal}>Continuar partida (ronda ${saved.round})</button>`}
                <div class="field">
                    <label class="label" for="nombre">Tu nombre de pirata</label>
                    <input id="nombre" maxlength="16" autocomplete="nickname" value=${name} onInput=${e => setName(e.target.value)}/>
                </div>
                <${Choice} label="Modo" value=${mode} onChange=${setMode} options=${[['solo', 'Contra la máquina'], ['online', 'Con amigos']]}/>
                ${mode === 'solo' ? html`
                    <${Stepper} label="Rivales" value=${setup.rivals} min=${1} max=${MAX_PLAYERS - 1} onChange=${rivals => change({ rivals })}/>
                    <${Choice} label="Nivel" value=${setup.level} onChange=${level => change({ level })} options=${LEVEL_OPTIONS}/>
                    <${Choice} label="Duración" value=${setup.rounds} onChange=${rounds => change({ rounds })} options=${[[5, '5 rondas'], [10, '10 rondas']]}/>
                    <button class="btn primary">Empezar partida</button>
                    ${stats && html`<p class="note">Has ganado ${stats.won} de ${plural(stats.played, 'partida', 'partidas')}. Tu récord: ${stats.best} puntos.</p>`}`
                : CONFIG.firebase ? html`
                    <button type="button" class="btn primary" disabled=${api.busy} onClick=${() => go(n => api.enterOnline(n))}>${api.busy ? 'Conectando…' : 'Crear sala'}</button>
                    <div class="field">
                        <label class="label" for="codigo">O entra con un código</label>
                        <div class="row"><input id="codigo" class="code" maxlength="5" autocomplete="off" placeholder="ABC23" value=${code} onInput=${e => setCode(cleanCode(e.target.value))}/>
                        <button class="btn" disabled=${api.busy || cleanCode(code).length < 5}>Entrar</button></div>
                    </div>`
                : html`<p class="note">Para jugar online hay que configurar Firebase una vez. Los pasos están en el archivo README.md. Mientras tanto puedes jugar contra la máquina.</p>`}
                <button type="button" class="btn quiet" onClick=${onRules}>Ver reglas</button>
            </form>
        </main>`;
};

// ── Sala de espera ───────────────────────────────────────────────────
const Lobby = ({ api, notify, onRules }) => {
    const { game, uid, send } = api;
    const [level, setLevel] = useState('normal');
    const host = game.hostId === uid;
    const option = patch => send({ type: 'OPTIONS', uid, options: patch });
    const o = game.options;
    const link = inviteLink(game.roomId);
    const copy = async text => notify(await copyText(text) ? `Copiado: ${text}` : `Cópialo a mano: ${text}`, 'good');
    return html`
        <main class="lobby">
            <section class="panel">
                <h1>Sala <b>${game.roomId}</b></h1>
                <p>Pasa este código a tus amigos para que entren.</p>
                <div class="row">
                    <button class="btn" onClick=${() => copy(game.roomId)}><${Icon} name="copy"/>Copiar código</button>
                    ${link && html`<button class="btn" onClick=${() => copy(link)}><${Icon} name="copy"/>Copiar enlace</button>`}
                </div>
                <h2>Tripulación (${game.players.length} de ${MAX_PLAYERS})</h2>
                <ul class="crew">${game.players.map(p => html`
                    <li key=${p.uid}><span>${p.name}${p.uid === uid ? ' (tú)' : ''}</span>
                        <small>${p.uid === game.hostId ? 'Capitán de la sala' : p.bot ? `Máquina, nivel ${LEVELS[p.bot].label}` : ''}</small>
                        ${host && p.uid !== uid && html`<button class="icon-btn" aria-label=${`Quitar a ${p.name}`} onClick=${() => send({ type: 'REMOVE', uid, targetId: p.uid })}><${Icon} name="close"/></button>`}
                    </li>`)}</ul>
            </section>
            <section class="panel">
                <h2>Opciones</h2>
                ${host ? html`
                    <${Choice} label="Duración" value=${o.rounds} onChange=${rounds => option({ rounds })} options=${[[5, '5 rondas'], [10, '10 rondas']]}/>
                    <${Choice} label="Tiempo por turno" value=${o.turnSeconds} onChange=${turnSeconds => option({ turnSeconds })} options=${[[30, '30 s'], [60, '60 s'], [0, 'Sin límite']]}/>
                    <${Choice} label="La Sirena vence al Skull King" value=${o.mermaidRule} onChange=${mermaidRule => option({ mermaidRule })} options=${[['casa', 'Si va después'], ['oficial', 'Siempre']]}/>
                    <${Choice} label="Nivel de la máquina" value=${level} onChange=${setLevel} options=${LEVEL_OPTIONS}/>
                    <button class="btn" disabled=${api.busy || game.players.length >= MAX_PLAYERS} onClick=${() => send({ type: 'ADD_BOT', uid, level })}><${Icon} name="plus"/>Añadir rival de la máquina</button>
                    <button class="btn primary" disabled=${api.busy || game.players.length < 2} onClick=${() => send({ type: 'START', uid })}>${game.players.length < 2 ? 'Falta otro jugador' : 'Empezar partida'}</button>`
                : html`<p>${o.rounds} rondas, ${o.turnSeconds ? `${o.turnSeconds} segundos por turno` : 'sin límite de tiempo'}. La Sirena vence al Skull King ${o.mermaidRule === 'casa' ? 'solo si se juega después' : 'siempre'}.</p>
                    <p class="note" role="status">Esperando a que el capitán empiece la partida.</p>`}
                <div class="row"><button class="btn quiet" onClick=${onRules}>Ver reglas</button><button class="btn quiet" onClick=${api.leave}>Salir de la sala</button></div>
            </section>
        </main>`;
};

// ── Clasificación y bitácora ─────────────────────────────────────────
const Scores = ({ game, uid }) => html`
    <h2>Clasificación</h2>
    <ol class="ranking">${ranking(game.players).map(p => html`<li key=${p.uid} class=${p.uid === uid ? 'me' : ''}><span>${p.name}</span><b>${p.score}</b></li>`)}</ol>
    ${game.lastTrick && html`
        <h2>Última baza</h2>
        <ul class="last-trick">${game.lastTrick.cards.map(c => html`
            <li key=${c.playerId} class=${c.playerId === game.lastTrick.winnerId ? 'won' : ''}><span>${game.players.find(p => p.uid === c.playerId).name}</span><span>${cardName(c.card)}</span></li>`)}</ul>
        ${!game.lastTrick.winnerId && html`<p class="note">El Kraken la destruyó.</p>`}`}
    ${game.history.length > 0 && html`
        <h2>Puntos por ronda</h2>
        <div class="table-scroll"><table class="log"><thead><tr><th><span class="sr">Ronda</span></th>${game.players.map(p => html`<th key=${p.uid} title=${p.name}>${p.name.slice(0, 6)}</th>`)}</tr></thead>
        <tbody>${game.history.map(h => html`<tr key=${h.round}><th>${h.round}</th>${h.rows.map(r => html`<td key=${r.uid} class=${r.total < 0 ? 'neg' : ''}>${r.total}</td>`)}</tr>`)}</tbody></table></div>`}`;

// ── Fin de ronda y de partida ────────────────────────────────────────
const RoundEnd = ({ api, onLeave }) => {
    const { game, uid, send, busy } = api;
    const final = game.phase === 'GAME_END';
    const { rows, round } = game.history[game.history.length - 1];
    const order = [...rows].sort((a, b) => b.score - a.score);
    const winners = order.filter(r => r.score === order[0].score).map(r => game.players.find(p => p.uid === r.uid));
    const mine = rows.find(r => r.uid === uid);
    const title = !final ? `Fin de la ronda ${round}`
        : winners.length > 1 ? `Empate: ${nameList(winners)}` : winners[0].uid === uid ? 'Has ganado la partida' : `Gana ${winners[0].name}`;
    return html`
        <${Dialog} title=${title} className="wide">
            ${final && winners.some(w => w.uid === uid) && html`<div class="rain" aria-hidden="true">${Array.from({ length: 18 }, (_, i) => html`<i key=${i} style=${`left:${(i * 37) % 100}%;animation-delay:${(i % 6) * 0.18}s`}></i>`)}</div>`}
            <p>${mine.bid === mine.won ? `Has acertado tu apuesta de ${mine.bid}` : `Apostaste ${mine.bid} y ganaste ${plural(mine.won, 'baza', 'bazas')}`}: ${mine.total > 0 ? '+' : ''}${mine.total} puntos.</p>
            <div class="table-scroll"><table class="results">
                <thead><tr><th>Pirata</th><th>Apuesta</th><th>Bazas</th><th class="opt">Base</th><th class="opt">Extra</th><th>Ronda</th><th>Total</th></tr></thead>
                <tbody>${order.map(r => html`
                    <tr key=${r.uid} class=${r.uid === uid ? 'me' : ''}><th>${game.players.find(p => p.uid === r.uid).name}</th><td>${r.bid}</td><td>${r.won}</td>
                    <td class="opt">${r.base}</td><td class="opt">${r.bonus + r.elias + r.alliance}</td><td class=${r.total < 0 ? 'neg' : 'pos'}>${r.total > 0 ? '+' : ''}${r.total}</td><td><b>${r.score}</b></td></tr>`)}
                </tbody></table></div>
            <div class="row end">
                <button class="btn quiet" onClick=${onLeave}>Salir</button>
                <button class="btn primary" disabled=${busy} onClick=${() => send({ type: final ? 'REMATCH' : 'NEXT_ROUND', uid })}>${final ? 'Jugar otra vez' : `Empezar ronda ${round + 1}`}</button>
            </div>
        <//>`;
};

// ── Mesa ─────────────────────────────────────────────────────────────
const statusText = (game, uid, me) => {
    const who = p => (p.uid === uid ? 'Tú' : p.name);
    switch (game.phase) {
        case 'BIDDING': return me.bid === null ? '¿Cuántas bazas vas a ganar?' : `Faltan por apostar: ${nameList(waitingFor(game))}`;
        case 'PLAYING': {
            const p = current(game);
            if (p.uid !== uid) return `Juega ${p.name}`;
            if (!game.trickCards.length) return 'Te toca abrir la baza';
            const lead = suitToFollow(me.hand, game.trickCards);
            return lead ? `Te toca: sigue ${SUITS[lead].label}, Jolly Roger o especial` : 'Te toca: puedes jugar cualquier carta';
        }
        case 'TRICK_RESOLVING': {
            const { winnerId, bonuses } = game.result;
            if (!winnerId) return 'El Kraken se queda la baza';
            const extra = bonuses.reduce((s, b) => s + b.pts, 0);
            const p = game.players.find(x => x.uid === winnerId);
            return `${p.uid === uid ? 'Ganas' : `${p.name} gana`} la baza${extra ? `, con ${extra} puntos extra en juego` : ''}`;
        }
        case 'PIRATE_ACTION': {
            const p = game.players.find(x => x.uid === game.pending.winnerId);
            return p.uid === uid ? `Usa el poder de ${PIRATES[game.pending.pirateId].name}` : `${who(p)} usa el poder de ${PIRATES[game.pending.pirateId].name}`;
        }
        default: return '';
    }
};

const BidPanel = ({ game, me, uid, send, busy, advice }) => (me.bid !== null
    ? html`<div class="ask"><p class="big">Has apostado ${me.bid}</p></div>`
    : html`<div class="ask"><div class="bids">${Array.from({ length: game.handSize + 1 }, (_, n) => html`
        <button key=${n} class=${`bid ${advice && advice.amount === n ? 'advised' : ''}`} disabled=${busy} aria-label=${`Apostar ${n}`} onClick=${() => send({ type: 'BID', uid, amount: n })}>${n}</button>`)}</div>
        <p>${plural(game.handSize, 'carta', 'cartas')} en esta ronda</p></div>`);

const PowerPanel = ({ game, me, uid, send, busy }) => {
    const { pirateId } = game.pending;
    const use = extra => send({ type: 'POWER', uid, ...extra });
    const others = game.players.filter(p => p.uid !== uid);
    const options = {
        PEDRO:  [[{ mod: -1 }, 'Bajar 1', me.bid <= 0], [{ mod: 0 }, `Dejar en ${me.bid}`], [{ mod: 1 }, 'Subir 1', me.bid >= game.handSize]],
        ELIAS:  [[{ bet: 0 }, 'Nada'], [{ bet: 10 }, '10 puntos'], [{ bet: 20 }, '20 puntos']],
        JAVI:   [[{}, 'Que gane el más bajo']],
        SERGIO: game.players.map(p => [{ targetId: p.uid }, p.uid === uid ? 'Empiezo yo' : p.name]),
        TORRI:  [...others.map(p => [{ targetId: p.uid }, p.name]), [{}, 'Quedarme mi mano']],
    }[pirateId];
    return html`
        <div class="ask power"><${Card} card=${{ type: 'pirate', pirateId }}/>
            <div><p>${PIRATES[pirateId].desc}</p>
            ${pirateId === 'PEDRO' && html`<p>Llevas ${plural(me.tricksWon, 'baza', 'bazas')} y apostaste ${me.bid}.</p>`}
            <div class="row wrap">${options.map(([extra, text, off]) => html`<button key=${text} class="btn" disabled=${busy || off} onClick=${() => use(extra)}>${text}</button>`)}</div></div>
        </div>`;
};

const Trick = ({ game, uid }) => {
    const n = game.players.length;
    const first = game.trickCards.length ? game.players.findIndex(p => p.uid === game.trickCards[0].playerId) : game.turnIndex;
    const seats = Array.from({ length: n }, (_, i) => game.players[(first + i) % n]);
    const settled = game.phase === 'TRICK_RESOLVING';
    const leading = settled ? game.result.winnerId : resolveCards(game.trickCards, { lowWins: game.lowWins, mermaidRule: game.options.mermaidRule }).winnerId;
    const sunk = game.trickCards.some(p => p.card.type === 'kraken');
    return html`
        <ol class=${`trick n${n}`} aria-label="Cartas en la mesa">${seats.map(p => {
            const move = game.trickCards.find(c => c.playerId === p.uid);
            const state = move ? (sunk ? 'sunk' : leading === p.uid ? (settled ? 'winner' : 'leading') : settled ? 'lost' : '') : current(game).uid === p.uid ? 'next' : 'empty';
            return html`<li key=${p.uid} class=${state}>
                ${move ? html`<${Card} card=${move.card} className="dealt"/>` : html`<div class="slot"></div>`}
                <span>${p.uid === uid ? 'Tú' : p.name}</span></li>`;
        })}</ol>`;
};

const Rivals = ({ game, uid }) => {
    const mine = game.players.findIndex(p => p.uid === uid);
    const rivals = [...game.players.slice(mine + 1), ...game.players.slice(0, mine)];
    const active = waitingFor(game).map(p => p.uid);
    return html`
        <ul class="rivals" style=${`--n:${rivals.length}`} aria-label="Rivales">${rivals.map(p => html`
            <li key=${p.uid} class=${active.includes(p.uid) ? 'active' : ''}>
                <span class="who">${p.name}</span>
                <span class="tally">${game.phase === 'BIDDING' ? (p.bid === null ? 'Pensando' : 'Lista') : html`<b class=${p.tricksWon === p.bid ? 'ok' : p.tricksWon > p.bid ? 'over' : ''}>${p.tricksWon}</b> de ${p.bid}`}</span>
                <span class="pts">${p.score}</span>
                ${p.away && html`<span class="away">Juega la máquina</span>`}
                <${Bubble} game=${game} uid=${p.uid}/>
            </li>`)}</ul>`;
};

const Bubble = ({ game, uid }) => {
    const [text, setText] = useState(null);
    const seen = useRef(game.emote ? game.emote.id : 0);
    const id = game.emote && game.emote.id;
    useEffect(() => {
        if (!id || id === seen.current) return undefined;
        seen.current = id;
        if (game.emote.uid !== uid) { setText(null); return undefined; }
        setText(EMOTES[game.emote.index]);
        const t = setTimeout(() => setText(null), 3500);
        return () => clearTimeout(t);
    }, [id]);
    return text && html`<span class="bubble" role="status">${text}</span>`;
};

const EventBanner = ({ event }) => {
    const [shown, setShown] = useState(null);
    const seen = useRef(event ? event.id : 0); // al recargar no se repite el último aviso
    const id = event && event.id;
    useEffect(() => {
        if (!id || id === seen.current) return undefined;
        seen.current = id;
        setShown(event);
        const t = setTimeout(() => setShown(null), 2600);
        return () => clearTimeout(t);
    }, [id]);
    return shown && html`<div class=${`event ${shown.kind}`} role="status" key=${shown.id}>
        ${['kraken', 'whale'].includes(shown.kind) && html`<${CardArt} card=${{ type: shown.kind }}/>`}<span>${shown.text}</span></div>`;
};

const touch = window.matchMedia('(hover: none)').matches;

const Hand = ({ game, uid, me, send, notify, busy, advice }) => {
    const [picked, setPicked] = useState(null);
    const [tigress, setTigress] = useState(null);
    const myTurn = game.phase === 'PLAYING' && current(game).uid === uid;
    useEffect(() => { setPicked(null); setTigress(null); }, [game.tick]);
    const playCard = (card, as) => { setTigress(null); setPicked(null); send({ type: 'PLAY', uid, cardId: card.id, as }); };
    const tap = card => {
        if (busy) return;
        if (!myTurn) { if (game.phase === 'PLAYING') notify(`Espera tu turno: juega ${current(game).name}.`); return; }
        if (!canPlay(card, me.hand, game.trickCards)) { notify(`Tienes que seguir ${SUITS[suitToFollow(me.hand, game.trickCards)].label}, o jugar Jolly Roger o un especial.`); return; }
        // En móvil las cartas se solapan: el primer toque la levanta y el segundo la juega.
        if (touch && picked !== card.id) { setPicked(card.id); return; }
        if (card.type === 'tigress') setTigress(card); else playCard(card);
    };
    const hand = sortHand(me.hand);
    return html`
        <section class="hand-area" aria-label="Tu mano">
            <div class="my-bar">
                <span class="who">${me.name}</span>
                ${me.bid !== null && html`<span class="tally"><b class=${me.tricksWon === me.bid ? 'ok' : me.tricksWon > me.bid ? 'over' : ''}>${me.tricksWon}</b> de ${plural(me.bid, 'baza', 'bazas')}</span>`}
                ${me.eliasBet > 0 && html`<span class="tag">Extra de Elías: ${me.eliasBet}</span>`}
                ${touch && picked && html`<span class="tag">Toca otra vez para jugarla</span>`}
                <span class="pts">${plural(me.score, 'punto', 'puntos')}</span>
                <${Bubble} game=${game} uid=${uid}/>
            </div>
            ${me.away && html`<button class="btn primary back" disabled=${busy} onClick=${() => send({ type: 'JOIN', uid, name: me.name })}>La máquina juega por ti. Volver a jugar</button>`}
            <div class="hand" style=${`--count:${hand.length}`}>${hand.map(card => {
                const ok = canPlay(card, me.hand, game.trickCards);
                const cls = [myTurn ? (ok ? 'playable' : 'blocked') : '', picked === card.id ? 'picked' : '', advice && advice.cardId === card.id ? 'advised' : ''].join(' ');
                return html`<div key=${card.id} class=${`hold ${cls}`}><${Card} card=${card} disabled=${!myTurn || !ok} onClick=${() => tap(card)}
                    label=${`${cardName(card)}${myTurn && !ok ? ', no se puede jugar ahora' : ''}`}/></div>`;
            })}</div>
            ${tigress && html`<${Dialog} title="¿Cómo juegas la Tigresa?" onClose=${() => setTigress(null)}>
                <div class="row">
                    <button class="btn primary" onClick=${() => playCard(tigress, 'pirate')}>Como pirata</button>
                    <button class="btn" onClick=${() => playCard(tigress, 'escape')}>Como huida</button>
                </div>
            <//>`}
        </section>`;
};

const useGameSounds = (game, uid) => {
    const before = useRef(null);
    useEffect(() => {
        const old = before.current;
        before.current = game;
        if (!old || old.tick === game.tick) return;
        const newEvent = game.event && (!old.event || old.event.id !== game.event.id);
        if (newEvent && ['kraken', 'whale'].includes(game.event.kind)) play('beast');
        else if (newEvent && game.event.kind === 'power') play('power');
        else if (game.trickCards.length > old.trickCards.length) play('card');
        if (game.phase !== old.phase) {
            if (game.phase === 'TRICK_RESOLVING' && game.result.winnerId === uid) play('win');
            if (game.phase === 'GAME_END') play('finale');
            if (game.phase === 'ROUND_END') { const r = game.history[game.history.length - 1].rows.find(x => x.uid === uid); play(r.total > 0 ? 'win' : 'lose'); }
        }
        const mine = g => g.phase === 'PLAYING' && current(g).uid === uid;
        if (mine(game) && !mine(old)) play('turn');
    }, [game]);
};

const Table = ({ api, notify, muted, toggleSound, onRules }) => {
    const { game, uid, send, busy, online } = api;
    const me = game.players.find(p => p.uid === uid);
    const [drawer, setDrawer] = useState(false);
    const [chat, setChat] = useState(false);
    const [leaving, setLeaving] = useState(false);
    const [advice, setAdvice] = useState(null);
    useGameSounds(game, uid);
    useEffect(() => setAdvice(null), [game.tick]);

    const myMove = waitingFor(game).some(p => p.uid === uid);
    const canAdvise = myMove && game.phase !== 'PIRATE_ACTION';
    const ended = game.phase === 'ROUND_END' || game.phase === 'GAME_END';
    const limit = online && waitingFor(game).length && !waitingFor(game)[0].bot ? game.options.turnSeconds : 0;
    const advise = () => {
        const move = decide(game, uid, 'dificil');
        setAdvice(move);
        if (move.as) notify(`Consejo: Tigresa como ${move.as === 'pirate' ? 'pirata' : 'huida'}.`, 'good');
    };

    return html`
        <div class="game">
            <header class="bar">
                <span class="round">Ronda <b>${game.round}</b> de ${game.options.rounds}</span>
                ${online && html`<button class="room" title="Copiar código" onClick=${async () => notify(await copyText(game.roomId) ? 'Código copiado.' : `Código: ${game.roomId}`, 'good')}>Sala ${game.roomId}</button>`}
                <span class="grow"></span>
                <button class="icon-btn text" disabled=${!canAdvise} onClick=${advise}><${Icon} name="hint"/><span>Consejo</span></button>
                ${online && html`<div class="pop"><button class="icon-btn" aria-label="Mensajes" aria-expanded=${chat} onClick=${() => setChat(!chat)}><${Icon} name="chat"/></button>
                    ${chat && html`<div class="menu">${EMOTES.map((t, index) => html`<button key=${t} onClick=${() => { setChat(false); send({ type: 'EMOTE', uid, index }); }}>${t}</button>`)}</div>`}</div>`}
                <button class="icon-btn only-narrow" aria-label="Clasificación" onClick=${() => setDrawer(true)}><${Icon} name="scores"/></button>
                <button class="icon-btn" aria-label="Reglas" onClick=${onRules}><${Icon} name="help"/></button>
                <button class="icon-btn" aria-label=${muted ? 'Activar sonido' : 'Quitar sonido'} onClick=${toggleSound}><${Icon} name=${muted ? 'mute' : 'sound'}/></button>
                <button class="icon-btn" aria-label="Salir" onClick=${() => setLeaving(true)}><${Icon} name="exit"/></button>
            </header>

            <main class="board">
                <${Rivals} game=${game} uid=${uid}/>
                <section class="felt">
                    <p class=${`status ${myMove ? 'mine' : ''}`} role="status">${statusText(game, uid, me)}</p>
                    ${game.lowWins && html`<p class="low"><${Icon} name="down"/>En esta baza gana el número más bajo</p>`}
                    ${limit > 0 && html`<div class="clock" key=${game.tick} style=${`--s:${limit}s`}></div>`}
                    ${game.phase === 'BIDDING' ? html`<${BidPanel} ...${{ game, me, uid, send, busy, advice }}/>`
                    : game.phase === 'PIRATE_ACTION' && game.pending.winnerId === uid ? html`<${PowerPanel} ...${{ game, me, uid, send, busy }}/>`
                    : !ended && html`<${Trick} game=${game} uid=${uid}/>`}
                    <${EventBanner} event=${game.event}/>
                </section>
                <${Hand} ...${{ game, uid, me, send, notify, busy, advice }}/>
            </main>
            <aside class="side"><${Scores} game=${game} uid=${uid}/></aside>

            ${drawer && html`<${Dialog} title="Marcador" onClose=${() => setDrawer(false)}><div class="side-content"><${Scores} game=${game} uid=${uid}/></div><//>`}
            ${ended && !leaving && html`<${RoundEnd} key=${game.phase + game.round} api=${api} onLeave=${() => (game.phase === 'GAME_END' ? api.leave() : setLeaving(true))}/>`}
            ${leaving && html`<${Dialog} title="¿Salir de la partida?" onClose=${() => setLeaving(false)}>
                <p>${online ? `La máquina jugará por ti. Puedes volver a tu puesto con el código ${game.roomId}.` : 'La partida se guarda y puedes continuarla desde la portada.'}</p>
                <div class="row"><button class="btn" onClick=${() => setLeaving(false)}>Seguir jugando</button><button class="btn primary" onClick=${api.leave}>Salir</button></div>
            <//>`}
        </div>`;
};

// ── Aplicación ───────────────────────────────────────────────────────
const App = () => {
    const [toast, setToast] = useState(null);
    const [rules, setRules] = useState(false);
    const [muted, setMutedState] = useState(store.get('silencio', false));
    const timer = useRef(null);
    const notify = (text, kind = 'warn') => {
        clearTimeout(timer.current);
        setToast({ text, kind });
        timer.current = setTimeout(() => setToast(null), 3800);
    };
    const api = useGame(notify);
    const { game, uid } = api;
    useEffect(() => setMuted(muted), [muted]);

    // Marcas personales: solo partidas contra la máquina.
    useEffect(() => {
        if (!game || api.online || game.phase !== 'GAME_END') return;
        const old = store.get('marcas') || { played: 0, won: 0, best: 0 };
        const mine = game.players.find(p => p.uid === uid).score;
        store.set('marcas', { played: old.played + 1, won: old.won + (mine === ranking(game.players)[0].score ? 1 : 0), best: Math.max(old.best, mine) });
    }, [game && game.phase]);

    const seated = game && game.players.some(p => p.uid === uid);
    const onRules = () => setRules(true);
    const props = { api, notify, onRules };
    return html`
        ${!uid ? html`<${Home} ...${props}/>`
        : !game ? html`<main class="wait" role="status"><p>Entrando en la sala…</p></main>`
        : !seated ? html`<main class="wait"><p>El capitán te ha quitado de la sala.</p><button class="btn" onClick=${api.leave}>Volver a la portada</button></main>`
        : game.phase === 'LOBBY' ? html`<${Lobby} ...${props}/>`
        : html`<${Table} ...${props} muted=${muted} toggleSound=${() => { store.set('silencio', !muted); setMutedState(!muted); }}/>`}
        ${rules && html`<${Rules} onClose=${() => setRules(false)} mermaidRule=${game ? game.options.mermaidRule : 'casa'}/>`}
        ${toast && html`<${Toast} key=${toast.text} ...${toast}/>`}`;
};

// Se muestra como popover para quedar siempre por encima de los diálogos.
const Toast = ({ text, kind }) => {
    const ref = useRef(null);
    useEffect(() => { if (ref.current.showPopover) ref.current.showPopover(); }, []);
    return html`<div ref=${ref} popover="manual" class=${`toast ${kind}`} role="alert">${text}</div>`;
};

const root = document.getElementById('root');
root.textContent = '';
render(html`<${App}/>`, root);
