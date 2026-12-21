// =====================================================================
// RIVALES CONTROLADOS POR LA MÁQUINA
// No hacen trampas: solo usan su mano, la mesa y las cartas ya jugadas.
// Para lo que no ven, reparten cartas al azar muchas veces y cuentan
// cuántas veces ganarían la baza.
// =====================================================================
import { applyAction, buildDeck, canPlay, current, resolveCards, scoreRound, seatAway, shuffle, trickBonuses } from './engine.js';

// samples: repartos imaginados por carta. rollouts: rondas completas simuladas
// hasta el final (solo el nivel difícil, que piensa en puntos y no en bazas sueltas).
export const LEVELS = {
    facil:   { label: 'Grumete',  samples: 4,  noise: 1.6,  bidNoise: 1.5, rollouts: 0 },
    normal:  { label: 'Corsario', samples: 24, noise: 0.05, bidNoise: 0.4, rollouts: 0 },
    dificil: { label: 'Capitán',  samples: 0,  noise: 0,    bidNoise: 0,   rollouts: 60 },
};
// Probabilidad aproximada de que una carta gane una baza cualquiera.
// Cada número es la probabilidad de aguantar frente a UN rival, medida en
// miles de bazas simuladas; con más rivales se multiplica por sí misma.
const strength = (card, playerCount) => {
    let q;
    switch (card.type) {
        case 'skullking': q = 0.97; break;
        case 'pirate':    q = 0.94; break;
        case 'mermaid':   q = 0.86; break;
        case 'tigress':   q = 0.78; break;
        case 'suit':      q = card.suit === 'TRUMP' ? 0.62 + 0.27 * (card.value / 14) : 0.2 + 0.38 * (card.value / 14); break;
        default:          return 0;
    }
    return q ** (playerCount - 1);
};
const expectedWins = (cards, playerCount) => cards.reduce((sum, c) => sum + strength(c, playerCount), 0);

const unseenCards = (state, me) => {
    const seen = new Set([...state.played, ...me.hand.map(c => c.id), ...state.trickCards.map(p => p.card.id)]);
    return buildDeck().filter(c => !seen.has(c.id));
};

const rulesOf = state => ({ lowWins: state.lowWins, mermaidRule: state.options.mermaidRule });

// Cómo respondería un rival: si necesita bazas intenta ganar, si no, perder.
const guessReply = (state, player, hand, plays, rng) => {
    const legal = shuffle(hand.filter(c => canPlay(c, hand, plays)), rng);
    const wants = player.bid === null || player.bid > player.tricksWon;
    for (const card of legal) {
        const play = { playerId: player.uid, card: card.type === 'tigress' ? { ...card, playedAs: wants ? 'pirate' : 'escape' } : card };
        if ((resolveCards([...plays, play], rulesOf(state)).winnerId === player.uid) === wants) return play;
    }
    const card = legal[0];
    return { playerId: player.uid, card: card.type === 'tigress' ? { ...card, playedAs: 'escape' } : card };
};

// Simula el resto de la baza y devuelve la probabilidad de ganarla y los puntos extra medios.
const simulate = (state, me, card, samples, rng) => {
    const n = state.players.length;
    const after = [];
    for (let i = state.trickCards.length + 1; i < n; i++) after.push(state.players[(state.turnIndex + i - state.trickCards.length) % n]);
    const mine = [...state.trickCards, { playerId: me.uid, card }];
    const runs = after.length ? samples : 1;
    const unseen = after.length ? unseenCards(state, me) : [];
    let wins = 0, points = 0;
    for (let r = 0; r < runs; r++) {
        const deck = after.length ? shuffle(unseen, rng) : [];
        const plays = [...mine];
        for (const rival of after) plays.push(guessReply(state, rival, deck.splice(0, rival.hand.length), plays, rng));
        const { winnerId, mode } = resolveCards(plays, rulesOf(state));
        if (winnerId === me.uid) {
            wins++;
            points += trickBonuses(plays, winnerId, mode).reduce((s, b) => s + b.pts, 0);
        }
    }
    return { p: wins / runs, bonus: points / runs };
};

// ── Simulación de rondas completas (nivel difícil) ───────────────────
const quickCard = (player, plays, rules, playerCount) => {
    const wants = player.bid > player.won;
    const last = plays.length === playerCount - 1;
    let best = null;
    for (const raw of player.hand) {
        if (!canPlay(raw, player.hand, plays)) continue;
        const card = raw.type === 'tigress' ? { ...raw, playedAs: wants ? 'pirate' : 'escape' } : raw;
        const leads = resolveCards([...plays, { playerId: player.uid, card }], rules).winnerId === player.uid;
        const power = strength(raw, playerCount);
        // Con ganas de ganar: la más fuerte que gana (o la justa si cierra la baza); si no gana, suelta la peor.
        // Sin ganas: suelta la más fuerte que pierde; si gana por fuerza, la más floja.
        const value = wants ? (leads ? 2 + (last ? -power : power) : -power) : (leads ? -power : 2 + power);
        if (!best || value > best.value) best = { value, raw, card };
    }
    return best;
};

// Imagina las manos que no ve, juega la ronda entera y devuelve sus puntos.
const rollout = (state, me, first, bid, rng) => {
    const n = state.players.length;
    const deck = shuffle(unseenCards(state, me), rng);
    const seats = state.players.map(p => {
        const hand = p.uid === me.uid ? [...me.hand] : deck.splice(0, p.hand.length);
        const target = p.uid === me.uid ? bid : p.bid === null ? Math.round(expectedWins(hand, n)) : p.bid;
        return { uid: p.uid, hand, bid: target, tricksWon: p.tricksWon, won: p.tricksWon, bonusPoints: p.bonusPoints, eliasBet: p.eliasBet };
    });
    const rules = { ...rulesOf(state) };
    let plays = [...state.trickCards], turn = state.turnIndex, opening = first;
    while (seats[turn].hand.length) {
        const seat = seats[turn];
        const { raw, card } = opening || quickCard(seat, plays, rules, n);
        opening = null;
        seat.hand = seat.hand.filter(c => c.id !== raw.id);
        plays.push({ playerId: seat.uid, card });
        turn = (turn + 1) % n;
        if (plays.length < n) continue;
        const { winnerId, mode } = resolveCards(plays, rules);
        const leader = winnerId || plays.find(p => p.card.type === 'kraken').playerId;
        turn = seats.findIndex(s => s.uid === leader);
        if (winnerId) {
            seats[turn].won++;
            for (const b of trickBonuses(plays, winnerId, mode)) seats[turn].bonusPoints += b.pts;
        }
        plays = [];
        rules.lowWins = false;
    }
    for (const seat of seats) seat.tricksWon = seat.won;
    return scoreRound(seats, state.round, state.alliances).find(r => r.uid === me.uid).total;
};

const average = (runs, fn) => { let sum = 0; for (let i = 0; i < runs; i++) sum += fn(); return sum / runs; };

const chooseBid = (state, me, level, rng) => {
    const clamp = x => Math.max(0, Math.min(state.handSize, Math.round(x)));
    const guess = expectedWins(me.hand, state.players.length);
    if (!level.rollouts) return clamp(guess + (rng() - 0.5) * 2 * level.bidNoise);
    let best = null;
    for (const bid of new Set([clamp(guess - 1), clamp(guess), clamp(guess + 1), 0])) {
        const value = average(level.rollouts, () => rollout(state, me, null, bid, rng));
        if (!best || value > best.value) best = { value, bid };
    }
    return best.bid;
};

const chooseCard = (state, me, level, rng) => {
    const missing = me.bid - me.tricksWon;
    let best = null;
    for (const card of me.hand) {
        if (!canPlay(card, me.hand, state.trickCards)) continue;
        const future = Math.min(me.hand.length - 1, expectedWins(me.hand.filter(c => c !== card), state.players.length));
        const variants = card.type === 'tigress' ? [{ ...card, playedAs: 'pirate' }, { ...card, playedAs: 'escape' }] : [card];
        for (const variant of variants) {
            let cost;
            if (level.rollouts) {
                cost = -average(level.rollouts, () => rollout(state, me, { raw: card, card: variant }, me.bid, rng));
            } else {
                // Error esperado respecto a la apuesta según gane o pierda esta baza.
                const { p, bonus } = simulate(state, me, variant, level.samples, rng);
                const error = p * Math.abs(missing - 1 - future) + (1 - p) * Math.abs(missing - future);
                cost = error - (missing > 0 ? bonus / 60 : 0) + rng() * level.noise;
            }
            if (!best || cost < best.cost) best = { cost, cardId: card.id, as: variant.playedAs };
        }
    }
    return best;
};
const choosePower = (state, me, rng) => {
    const others = state.players.filter(p => p.uid !== me.uid);
    const any = others[Math.floor(rng() * others.length)];
    const missing = me.bid - me.tricksWon;
    const gap = missing - expectedWins(me.hand, state.players.length);
    switch (state.pending.pirateId) {
        case 'PEDRO':  return { mod: gap > 0.5 ? -1 : gap < -0.5 ? 1 : 0 };
        case 'ELIAS':  return { bet: Math.abs(gap) < 0.35 ? 20 : Math.abs(gap) < 0.7 ? 10 : 0 };
        case 'SERGIO': return { targetId: missing > 0 ? me.uid : any.uid };
        case 'TORRI':  return Math.abs(gap) > 1 ? { targetId: any.uid } : {};
        default:       return {};
    }
};

// Decide la jugada de un puesto. También sirve para las sugerencias al jugador.
export const decide = (state, uid, levelId, rng = Math.random) => {
    const me = state.players.find(p => p.uid === uid);
    const level = LEVELS[levelId] || LEVELS.normal;
    if (state.phase === 'BIDDING') return { type: 'BID', uid, amount: chooseBid(state, me, level, rng) };
    if (state.phase === 'PIRATE_ACTION') return { type: 'POWER', uid, ...choosePower(state, me, rng) };
    if (state.phase === 'PLAYING' && current(state).uid === uid) {
        const { cardId, as } = chooseCard(state, me, level, rng);
        return { type: 'PLAY', uid, cardId, as };
    }
    return null;
};

// Punto de entrada único: igual que applyAction, pero entiende AUTO,
// que es "que la máquina decida por este puesto".
export const step = (state, action, rng = Math.random) => {
    if (action.type !== 'AUTO') return applyAction(state, action, rng);
    if (action.tick !== state.tick) return applyAction(state, action, rng); // lanza el aviso de jugada tardía
    const player = state.players.find(p => p.uid === action.uid);
    const move = player && decide(state, action.uid, player.bot || 'normal', rng);
    if (!move) return state;
    const next = applyAction(state, move, rng);
    if (!player.bot && !player.away) seatAway(next, player.uid, 'ha agotado su tiempo');
    return next;
};
