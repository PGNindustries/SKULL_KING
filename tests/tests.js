import * as E from '../game/engine.js';
import { decide, step, LEVELS } from '../game/ai.js';

const results = [];
const test = (name, fn) => {
    try { const note = fn(); results.push({ name, ok: true, note }); }
    catch (e) { results.push({ name, ok: false, note: e.stack || String(e) }); }
};
const eq = (a, b, msg = '') => {
    if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg} esperado ${JSON.stringify(b)}, obtenido ${JSON.stringify(a)}`);
};
const throws = (fn, text) => {
    try { fn(); } catch (e) { if (!e.message.includes(text)) throw new Error(`mensaje inesperado: ${e.message}`); return; }
    throw new Error(`debía fallar con "${text}"`);
};
// Generador con semilla: los fallos se pueden repetir.
const seeded = seed => () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

let nextId = 0;
const card = (type, extra = {}) => ({ id: `t${nextId++}`, type, ...extra });
const num = (suit, value) => card('suit', { suit, value, bonus: value === 14 ? (suit === 'TRUMP' ? 20 : 10) : 0 });
const pirate = (pirateId = 'JAVI') => card('pirate', { pirateId });
const tigress = playedAs => card('tigress', { playedAs });
const table = (...cards) => cards.map((c, i) => ({ playerId: 'abcdefgh'[i], card: c }));
const winner = (cards, rules) => E.resolveCards(table(...cards), rules).winnerId;

// ── Quién gana ───────────────────────────────────────────────────────
test('gana el número más alto del palo de salida', () => {
    eq(winner([num('MAP', 5), num('CHEST', 14), num('MAP', 9)]), 'c');
});
test('el Jolly Roger gana a cualquier palo', () => eq(winner([num('MAP', 14), num('TRUMP', 1)]), 'b'));
test('una huida no marca palo', () => eq(winner([card('escape'), num('MAP', 2), num('CHEST', 13)]), 'b'));
test('si todos huyen gana el primero', () => eq(winner([card('escape'), tigress('escape'), card('coins')]), 'a'));
test('pirata gana a sirena y a números', () => eq(winner([card('mermaid'), pirate(), num('TRUMP', 14)]), 'b'));
test('entre piratas gana el primero', () => eq(winner([num('MAP', 1), tigress('pirate'), pirate()]), 'b'));
test('Skull King gana a pirata', () => eq(winner([pirate(), card('skullking')]), 'b'));
test('regla de la casa: la sirena solo gana si va después', () => {
    eq(winner([card('skullking'), card('mermaid')]), 'b');
    eq(winner([card('mermaid'), card('skullking')]), 'b');
});
test('con dos sirenas cuenta la que va después del Skull King', () => {
    eq(winner([card('mermaid'), card('skullking'), card('mermaid')]), 'c');
});
test('regla oficial: la sirena gana siempre', () => eq(winner([card('mermaid'), card('skullking')], { mermaidRule: 'oficial' }), 'a'));
test('Kraken: nadie gana', () => eq(winner([num('MAP', 5), card('kraken')]), null));
test('Ballena: gana el número más alto y en empate el primero', () => {
    eq(winner([card('skullking'), num('MAP', 9), card('whale'), num('CHEST', 9), num('TRUMP', 3)]), 'b');
});
test('Javi: gana el número más bajo', () => eq(winner([num('MAP', 9), num('CHEST', 2), pirate()], { lowWins: true }), 'b'));

// ── Bonus ────────────────────────────────────────────────────────────
const bonus = (...cards) => {
    const plays = table(...cards), r = E.resolveCards(plays);
    return E.trickBonuses(plays, r.winnerId, r.mode).reduce((s, b) => s + b.pts, 0);
};
test('bonus por capturas y por catorces', () => {
    eq(bonus(pirate(), card('mermaid')), 20);
    eq(bonus(card('skullking'), pirate(), tigress('pirate')), 60);
    eq(bonus(card('skullking'), card('mermaid')), 40);
    eq(bonus(num('MAP', 14), num('TRUMP', 14)), 30);
    eq(bonus(card('skullking'), pirate(), card('whale')), 0, 'con Ballena no hay capturas');
});

// ── Seguir palo ──────────────────────────────────────────────────────
test('hay que seguir palo salvo especiales, Jolly Roger o no tenerlo', () => {
    const hand = [num('MAP', 3), num('CHEST', 4), num('TRUMP', 2), card('escape')];
    const lead = table(num('MAP', 9));
    eq(hand.map(c => E.canPlay(c, hand, lead)), [true, false, true, true]);
    eq(hand.map(c => E.canPlay(c, hand, table(num('MAP', 9), num('TRUMP', 1)))), [true, true, true, true]);
    eq(E.canPlay(hand[1], hand, table(num('PARROT', 1))), true);
});

// ── Puntuación ───────────────────────────────────────────────────────
test('puntuación', () => {
    const p = (uid, bid, tricksWon, bonusPoints = 0, eliasBet = null) => ({ uid, bid, tricksWon, bonusPoints, eliasBet });
    const rows = E.scoreRound([p('a', 3, 3, 30, 10), p('b', 0, 0), p('c', 0, 2, 50), p('d', 4, 1, 20, 20)], 7,
        [{ p1: 'a', p2: 'b' }, { p1: 'a', p2: 'c' }]);
    eq(rows.map(r => r.total), [60 + 30 + 10 + 20, 70 + 20, -70, -30 - 20]);
});

// ── Partida ──────────────────────────────────────────────────────────
const setup = (n, options, rng = seeded(1), level = 'normal') => {
    let s = E.createGame({ roomId: 'TEST', uid: 'h', name: 'Pedro', options });
    for (let i = 1; i < n; i++) s = step(s, { type: 'ADD_BOT', uid: 'h', level }, rng);
    return step(s, { type: 'START', uid: 'h' }, rng);
};
const position = (hands, options = {}) => {
    const s = setup(hands.length, options);
    s.players.forEach((p, i) => { p.uid = 'abcdefgh'[i]; p.hand = hands[i]; p.bid = 1; });
    return Object.assign(s, { phase: 'PLAYING', turnIndex: 0, handSize: Math.max(...hands.map(h => h.length)), hostId: 'a' });
};
const playAll = (s, ...ids) => ids.reduce((st, id, i) => step(st, { type: 'PLAY', uid: 'abcdefgh'[i], cardId: id }), s);

test('dos apuestas seguidas no se pisan', () => {
    let s = setup(3);
    for (const p of s.players) s = step(s, { type: 'BID', uid: p.uid, amount: 1 });
    eq(s.players.map(p => p.bid), [1, 1, 1]); eq(s.phase, 'PLAYING');
});
test('un pirata con poder también cobra la captura de la sirena', () => {
    const P = pirate('PEDRO'), M = card('mermaid');
    let s = playAll(position([[P, num('MAP', 1)], [M, num('MAP', 2)]]), P.id, M.id);
    s = step(s, { type: 'RESOLVE' });
    eq(s.phase, 'PIRATE_ACTION'); eq(s.players[0].bonusPoints, 20); eq(s.players[0].tricksWon, 1);
    s = step(s, { type: 'POWER', uid: 'a', mod: 1 });
    eq(s.players[0].bid, 2); eq(s.players[0].tricksWon, 1, 'no se cuenta dos veces'); eq(s.phase, 'PLAYING');
});
test('Pedro no permite pasarse del número de cartas', () => {
    const P = pirate('PEDRO'), x = num('MAP', 1);
    let s = playAll(position([[P], [x]]), P.id, x.id);
    s = step(step(s, { type: 'RESOLVE' }), { type: 'POWER', uid: 'a', mod: 1 });
    eq(s.history[0].rows[0].bid, 1);
});
test('Torri intercambia manos y Sergio elige quién empieza', () => {
    const T = pirate('TORRI'), S = pirate('SERGIO'), a1 = num('MAP', 1), b1 = num('MAP', 2), b0 = num('MAP', 3);
    let s = step(playAll(position([[T, a1], [b0, b1]]), T.id, b0.id), { type: 'RESOLVE' });
    s = step(s, { type: 'POWER', uid: 'a', targetId: 'b' });
    eq([s.players[0].hand[0].id, s.players[1].hand[0].id], [b1.id, a1.id]);
    s = step(playAll(position([[S, a1], [b0, b1]]), S.id, b0.id), { type: 'RESOLVE' });
    s = step(s, { type: 'POWER', uid: 'a', targetId: 'b' });
    eq(s.turnIndex, 1);
});
test('Javi afecta solo a la baza siguiente', () => {
    const J = pirate('JAVI'), c = [num('MAP', 9), num('MAP', 8), num('MAP', 3), num('MAP', 5), num('MAP', 6)];
    let s = step(playAll(position([[J, c[0], c[1]], [c[2], c[3], c[4]]]), J.id, c[2].id), { type: 'RESOLVE' });
    s = step(s, { type: 'POWER', uid: 'a' }); eq(s.lowWins, true);
    s = playAll(s, c[0].id, c[3].id); eq(s.result.winnerId, 'b');
    s = step(s, { type: 'RESOLVE' }); eq(s.lowWins, false); eq(s.turnIndex, 1);
});
test('tras el Kraken empieza quien lo jugó', () => {
    const K = card('kraken'), x = num('MAP', 1);
    const s = step(playAll(position([[x, num('MAP', 4)], [K, num('MAP', 5)]]), x.id, K.id), { type: 'RESOLVE' });
    eq(s.turnIndex, 1); eq(s.players.map(p => p.tricksWon), [0, 0]);
});
test('jugadas ilegales y tardías se rechazan', () => {
    const x = num('MAP', 1), y = num('MAP', 5), z = num('CHEST', 5);
    const s = position([[x], [y, z]]);
    throws(() => step(s, { type: 'PLAY', uid: 'b', cardId: y.id }), 'No es tu turno');
    const t = step(s, { type: 'PLAY', uid: 'a', cardId: x.id });
    throws(() => step(t, { type: 'PLAY', uid: 'b', cardId: z.id }), 'seguir el palo');
    throws(() => step(t, { type: 'AUTO', uid: 'b', tick: t.tick - 1 }), 'ya había avanzado');
});
test('si el capitán se va, la capitanía pasa y su puesto sigue jugando', () => {
    let s = E.createGame({ roomId: 'X', uid: 'h', name: 'Pedro' });
    s = step(s, { type: 'JOIN', uid: 'g', name: 'pedro' });
    eq(s.players[1].name, 'pedro 2', 'nombres repetidos');
    s = step(step(s, { type: 'START', uid: 'h' }), { type: 'LEAVE', uid: 'h' });
    eq(s.hostId, 'g'); eq(s.players[0].away, true);
    s = step(s, { type: 'AUTO', uid: 'h', tick: s.tick }); eq(s.players[0].bid !== null, true);
    s = step(s, { type: 'JOIN', uid: 'h', name: 'Pedro' }); eq(s.players[0].away, false);
});
test('quien agota su tiempo cede el puesto a la máquina y puede volver', () => {
    let s = E.createGame({ roomId: 'X', uid: 'h', name: 'Pedro' });
    s = step(step(s, { type: 'JOIN', uid: 'g', name: 'Ana' }), { type: 'START', uid: 'h' });
    s = step(s, { type: 'AUTO', uid: 'h', tick: s.tick });
    eq([s.players[0].away, s.hostId], [true, 'g']);
    s = step(s, { type: 'JOIN', uid: 'h', name: 'Pedro' }); eq(s.players[0].away, false);
});
test('la revancha empieza limpia', () => {
    const s = step({ ...setup(3), phase: 'GAME_END', starterId: 'bot-1' }, { type: 'REMATCH', uid: 'h' });
    eq([s.phase, s.starterId, s.history.length, s.players.length], ['LOBBY', null, 0, 3]);
});

// ── Partidas completas ───────────────────────────────────────────────
const hasUndefined = v => v === undefined || (v !== null && typeof v === 'object' && Object.values(v).some(hasUndefined));
const playGame = (n, seed, options, levels) => {
    const rng = seeded(seed);
    let s = setup(n, options, rng);
    s.players.forEach((p, i) => { p.bot = levels ? levels[i % levels.length] : 'facil'; });
    const powers = new Set();
    for (let guard = 0; s.phase !== 'GAME_END'; guard++) {
        if (guard > 5000) throw new Error(`partida atascada en ${s.phase}`);
        if (hasUndefined(s)) throw new Error('hay un undefined: Firestore lo rechaza');
        if (s.phase === 'ROUND_END') s = step(s, { type: 'NEXT_ROUND', uid: 'h' }, rng);
        else if (s.phase === 'TRICK_RESOLVING') s = step(s, { type: 'RESOLVE' }, rng);
        else {
            if (s.phase === 'PIRATE_ACTION') powers.add(s.pending.pirateId);
            if (s.phase === 'BIDDING') {
                eq(s.players.map(p => p.hand.length), s.players.map(() => s.handSize), 'manos iguales');
                eq(new Set(s.players.flatMap(p => p.hand.map(c => c.id))).size, n * s.handSize, 'cartas repetidas');
            }
            s = step(s, { type: 'AUTO', uid: E.waitingFor(s)[0].uid, tick: s.tick }, rng);
        }
    }
    eq(s.history.length, s.options.rounds);
    s.players.forEach((p, i) => eq(p.score, s.history.reduce((t, h) => t + h.rows[i].total, 0), 'suma de rondas'));
    for (const h of s.history) if (h.rows.reduce((t, r) => t + r.won, 0) > h.round) throw new Error('más bazas que cartas');
    return { s, powers };
};
for (let n = 2; n <= 8; n++) test(`partidas completas de ${n} jugadores`, () => {
    const powers = new Set();
    for (let k = 0; k < 6; k++) playGame(n, n * 100 + k, { mermaidRule: k % 2 ? 'casa' : 'oficial' }).powers.forEach(p => powers.add(p));
    return `poderes vistos: ${[...powers].join(', ')}`;
});
test('8 jugadores: la última ronda reparte 9 cartas', () => eq(E.cardsForRound(10, 8), 9));
test('el nivel difícil juega mejor que el fácil', () => {
    const total = { facil: 0, normal: 0, dificil: 0 }, hits = { facil: 0, normal: 0, dificil: 0 };
    const levels = ['facil', 'normal', 'dificil'], games = 15;
    for (let k = 0; k < games; k++) playGame(3, 900 + k, {}, [0, 1, 2].map(i => levels[(i + k) % 3])).s.players.forEach((p, i) => {
        total[p.bot] += p.score;
    });
    if (!(total.dificil > total.normal && total.normal > total.facil)) throw new Error(JSON.stringify(total));
    return `media por partida: ${levels.map(l => `${LEVELS[l].label} ${Math.round(total[l] / games)}`).join(' · ')}`;
});
test('una decisión difícil con 8 jugadores tarda poco', () => {
    let s = setup(8, {}, seeded(5));
    s.round = 9; s = { ...s, phase: 'ROUND_END' }; s = step(s, { type: 'NEXT_ROUND', uid: 'h' }, seeded(6));
    s.players.forEach(p => { p.bid = 2; }); s.phase = 'PLAYING';
    const t = performance.now();
    decide(s, E.current(s).uid, 'dificil');
    const ms = performance.now() - t;
    if (ms > 600) throw new Error(`${ms} ms`);
    return `${Math.round(ms)} ms`;
});

test('una apuesta difícil con 8 jugadores tarda poco', () => {
    let s = setup(8, {}, seeded(7));
    s = step({ ...s, round: 9, phase: 'ROUND_END' }, { type: 'NEXT_ROUND', uid: 'h' }, seeded(8));
    const t = performance.now();
    decide(s, 'h', 'dificil');
    const ms = performance.now() - t;
    if (ms > 600) throw new Error(`${ms} ms`);
    return `${Math.round(ms)} ms`;
});
const failed = results.filter(r => !r.ok);
window.testResults = results;
document.getElementById('summary').textContent = failed.length
    ? `${failed.length} de ${results.length} pruebas fallan` : `Las ${results.length} pruebas pasan`;
document.getElementById('summary').className = failed.length ? 'ko' : 'ok';
document.getElementById('out').innerHTML = results.map(r => `<div class="${r.ok ? 'ok' : 'ko'}">${r.ok ? 'Bien' : 'FALLA'}: ${r.name}${r.note ? `<pre>${r.note.replace(/</g, '&lt;')}</pre>` : ''}</div>`).join('');
