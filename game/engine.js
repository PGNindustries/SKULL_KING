// =====================================================================
// MOTOR DE REGLAS
// Funciones puras: reciben un estado y una acción y devuelven otro estado.
// No toca ni la pantalla ni Firebase, así que se puede probar por separado
// (tests/index.html) y sirve igual para jugar en solitario que online.
// =====================================================================

export const STATE_VERSION = 2;
export const MAX_PLAYERS = 8;

export const SUITS = {
    PARROT: { label: 'Loro' },
    MAP:    { label: 'Mapa' },
    CHEST:  { label: 'Cofre' },
    TRUMP:  { label: 'Jolly Roger' },
};

export const PIRATES = {
    PEDRO:  { name: 'Capitán Pedro',       desc: 'Cambia tu apuesta: -1, igual o +1.' },
    ELIAS:  { name: 'Contramaestre Elías', desc: 'Apuesta extra de 0, 10 o 20 puntos. Se suma si aciertas tu apuesta y se resta si fallas.' },
    JAVI:   { name: 'Vigía Javi',          desc: 'La siguiente baza la gana el número más bajo.' },
    SERGIO: { name: 'Timonel Sergio',      desc: 'Elige quién empieza la siguiente baza.' },
    TORRI:  { name: 'Corsario Torri',      desc: 'Cambia tu mano por la de otro jugador, si quieres.' },
};

export const EMOTES = ['¡Arrr!', 'Buena jugada', '¡Al abordaje!', 'Te vi venir', 'Por los pelos', 'Date prisa'];

export const DEFAULT_OPTIONS = { rounds: 10, mermaidRule: 'casa', turnSeconds: 60 };

// Error de juego: su mensaje se puede enseñar al jugador tal cual.
// `silent` marca los avisos que llegan tarde (otro cliente ya hizo lo mismo).
export class GameError extends Error {
    constructor(message, silent = false) { super(message); this.silent = silent; }
}

const clone = value => JSON.parse(JSON.stringify(value));

// ── Baraja ───────────────────────────────────────────────────────────
export const buildDeck = () => {
    const deck = [];
    const add = card => deck.push({ id: `c${deck.length}`, ...card });
    for (const suit of Object.keys(SUITS))
        for (let value = 1; value <= 14; value++)
            add({ type: 'suit', suit, value, bonus: value === 14 ? (suit === 'TRUMP' ? 20 : 10) : 0 });
    for (let i = 0; i < 5; i++) add({ type: 'escape' });
    for (const pirateId of Object.keys(PIRATES)) add({ type: 'pirate', pirateId });
    add({ type: 'tigress' });
    add({ type: 'skullking' });
    add({ type: 'mermaid' });
    add({ type: 'mermaid' });
    add({ type: 'kraken' });
    add({ type: 'whale' });
    add({ type: 'coins' });
    return deck;
};

export const DECK_SIZE = buildDeck().length;

export const shuffle = (list, rng = Math.random) => {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
};

// Con 8 jugadores la ronda 10 pediría 80 cartas y solo hay 73:
// se reparten todas las que permita la baraja.
export const cardsForRound = (round, playerCount) => Math.min(round, Math.floor(DECK_SIZE / playerCount));

const SUIT_ORDER = { PARROT: 0, MAP: 1, CHEST: 2, TRUMP: 3 };
const TYPE_ORDER = { suit: 0, escape: 10, coins: 11, whale: 12, kraken: 13, mermaid: 14, tigress: 15, pirate: 16, skullking: 17 };
const sortKey = c => (c.type === 'suit' ? SUIT_ORDER[c.suit] * 100 + c.value : TYPE_ORDER[c.type] * 100);
export const sortHand = hand => [...hand].sort((a, b) => sortKey(a) - sortKey(b));

export const cardName = card => {
    switch (card.type) {
        case 'suit':      return `${card.value} de ${SUITS[card.suit].label}`;
        case 'pirate':    return PIRATES[card.pirateId].name;
        case 'escape':    return 'Huida';
        case 'tigress':   return card.playedAs ? `Tigresa (${card.playedAs === 'pirate' ? 'pirata' : 'huida'})` : 'Tigresa';
        case 'skullking': return 'Skull King';
        case 'mermaid':   return 'Sirena';
        case 'kraken':    return 'Kraken';
        case 'whale':     return 'Ballena';
        case 'coins':     return 'Alianza';
        default:          return 'Carta';
    }
};

// ── Quién gana la baza ───────────────────────────────────────────────
const isPirate = c => c.type === 'pirate' || (c.type === 'tigress' && c.playedAs === 'pirate');

// `plays` va en orden de juego: [{ playerId, card }]
// Devuelve { winnerId, mode }. winnerId es null si el Kraken destruye la baza.
export const resolveCards = (plays, { lowWins = false, mermaidRule = 'casa' } = {}) => {
    if (!plays.length) return { winnerId: null, mode: 'empty' };
    if (plays.some(p => p.card.type === 'kraken')) return { winnerId: null, mode: 'kraken' };

    const numbers = plays.filter(p => p.card.type === 'suit');
    const hasWhale = plays.some(p => p.card.type === 'whale');

    // En los empates gana quien jugó antes: por eso se compara con < y > estrictos.
    if (lowWins) {
        const best = numbers.reduce((a, b) => (!a || b.card.value < a.card.value ? b : a), null);
        return { winnerId: (best || plays[0]).playerId, mode: hasWhale ? 'whale' : 'low' };
    }
    if (hasWhale) {
        const best = numbers.reduce((a, b) => (!a || b.card.value > a.card.value ? b : a), null);
        return { winnerId: (best || plays.find(p => p.card.type !== 'whale') || plays[0]).playerId, mode: 'whale' };
    }

    const kingAt = plays.findIndex(p => p.card.type === 'skullking');
    if (kingAt !== -1) {
        // Regla de la casa: la Sirena solo vence al Skull King si se juega después.
        const mermaid = plays.find((p, i) => p.card.type === 'mermaid' && (mermaidRule === 'oficial' || i > kingAt));
        return { winnerId: (mermaid || plays[kingAt]).playerId, mode: 'normal' };
    }
    const special = plays.find(p => isPirate(p.card)) || plays.find(p => p.card.type === 'mermaid');
    if (special) return { winnerId: special.playerId, mode: 'normal' };
    if (!numbers.length) return { winnerId: plays[0].playerId, mode: 'normal' };

    const trumps = numbers.filter(p => p.card.suit === 'TRUMP');
    const pool = trumps.length ? trumps : numbers.filter(p => p.card.suit === numbers[0].card.suit);
    return { winnerId: pool.reduce((a, b) => (b.card.value > a.card.value ? b : a)).playerId, mode: 'normal' };
};

// Puntos extra que se lleva quien gana la baza (cobra solo si acierta su apuesta).
export const trickBonuses = (plays, winnerId, mode) => {
    const list = [];
    if (!winnerId) return list;
    for (const { card } of plays)
        if (card.bonus) list.push({ label: cardName(card), pts: card.bonus });
    // Las capturas solo cuentan cuando los especiales pelean de verdad.
    if (mode !== 'normal') return list;
    const winning = plays.find(p => p.playerId === winnerId).card;
    for (const { card } of plays) {
        if (isPirate(winning) && card.type === 'mermaid') list.push({ label: 'Pirata captura Sirena', pts: 20 });
        if (winning.type === 'skullking' && isPirate(card)) list.push({ label: 'Skull King captura Pirata', pts: 30 });
        if (winning.type === 'mermaid' && card.type === 'skullking') list.push({ label: 'Sirena captura Skull King', pts: 40 });
    }
    return list;
};

// ── Qué cartas se pueden jugar ───────────────────────────────────────
// Un Jolly Roger en la mesa libera a todos de seguir palo (regla de la casa).
export const suitToFollow = (hand, plays) => {
    const numbers = plays.filter(p => p.card.type === 'suit');
    if (!numbers.length || numbers.some(p => p.card.suit === 'TRUMP')) return null;
    const lead = numbers[0].card.suit;
    return hand.some(c => c.type === 'suit' && c.suit === lead) ? lead : null;
};

export const canPlay = (card, hand, plays) => {
    if (card.type !== 'suit') return true;
    const lead = suitToFollow(hand, plays);
    return !lead || card.suit === lead || card.suit === 'TRUMP';
};

// ── Puntuación de una ronda ──────────────────────────────────────────
export const scoreRound = (players, round, alliances) => players.map(p => {
    const hit = p.bid === p.tricksWon;
    const base = p.bid === 0
        ? (hit ? round * 10 : round * -10)
        : (hit ? p.bid * 20 : Math.abs(p.bid - p.tricksWon) * -10);
    const bonus = hit ? p.bonusPoints : 0;
    const elias = p.eliasBet ? (hit ? p.eliasBet : -p.eliasBet) : 0;
    let alliance = 0;
    for (const a of alliances) {
        const otherId = a.p1 === p.uid ? a.p2 : a.p2 === p.uid ? a.p1 : null;
        const other = otherId && players.find(x => x.uid === otherId);
        if (hit && other && other.bid === other.tricksWon) alliance += 20;
    }
    return { uid: p.uid, bid: p.bid, won: p.tricksWon, base, bonus, elias, alliance, total: base + bonus + elias + alliance };
});

// ── Estado ───────────────────────────────────────────────────────────
export const newPlayer = (uid, name, bot = null) => ({
    uid, name, bot, away: false, score: 0, hand: [], bid: null, tricksWon: 0, bonusPoints: 0, eliasBet: null,
});

export const createGame = ({ roomId, uid, name, options = {} }) => ({
    version: STATE_VERSION,
    roomId,
    hostId: uid,
    phase: 'LOBBY',      // LOBBY · BIDDING · PLAYING · TRICK_RESOLVING · PIRATE_ACTION · ROUND_END · GAME_END · CLOSED
    tick: 0,             // cambia con cada jugada; sirve para descartar acciones que llegan tarde
    round: 0,
    handSize: 0,
    turnIndex: 0,
    players: [newPlayer(uid, cleanName(name))],
    trickCards: [],
    lowWins: false,
    result: null,        // resultado de la baza mientras se enseña
    lastTrick: null,
    played: [],          // cartas ya jugadas en la ronda
    alliances: [],
    pending: null,       // poder de pirata por decidir
    starterId: null,     // quién abre la siguiente ronda
    history: [],
    event: null,
    emote: null,
    options: { ...DEFAULT_OPTIONS, ...options },
});

export const cleanName = name => {
    const clean = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 16);
    if (!clean) throw new GameError('Escribe tu nombre de pirata.');
    return clean;
};

const uniqueName = (name, players) => {
    let candidate = name;
    for (let n = 2; players.some(p => p.name.toLowerCase() === candidate.toLowerCase()); n++) candidate = `${name.slice(0, 13)} ${n}`;
    return candidate;
};

const BOT_NAMES = ['Barbanegra', 'Anne Bonny', 'Calicó Jack', 'Mary Read', 'El Olonés', 'Drake', 'Grace', 'Morgan', 'Barbarroja', 'Ching Shih'];

export const current = state => state.players[state.turnIndex];
export const inGame = state => !['LOBBY', 'CLOSED'].includes(state.phase);

// Jugadores de los que depende que la partida avance.
export const waitingFor = state => {
    if (state.phase === 'BIDDING') return state.players.filter(p => p.bid === null);
    if (state.phase === 'PLAYING') return [current(state)];
    if (state.phase === 'PIRATE_ACTION') return state.players.filter(p => p.uid === state.pending.winnerId);
    return [];
};

const deal = (s, round, rng) => {
    s.round = round;
    s.handSize = cardsForRound(round, s.players.length);
    const deck = shuffle(buildDeck(), rng);
    for (const p of s.players)
        Object.assign(p, { hand: deck.splice(0, s.handSize), bid: null, tricksWon: 0, bonusPoints: 0, eliasBet: null });
    const starter = s.players.findIndex(p => p.uid === s.starterId);
    Object.assign(s, {
        phase: 'BIDDING', trickCards: [], lowWins: false, result: null, lastTrick: null, played: [],
        alliances: [], pending: null,
        turnIndex: starter !== -1 ? starter : Math.floor(rng() * s.players.length),
    });
};

const announce = (s, kind, text) => { s.event = { id: s.tick + 1, kind, text }; };

const finishTrick = (s, { lowWins = false, starterId = null } = {}) => {
    const { winnerId, leaderId } = s.result;
    s.lastTrick = { cards: s.trickCards, winnerId, bonuses: s.result.bonuses };
    for (const play of s.trickCards) {
        s.played.push(play.card.id);
        if (play.card.type === 'coins' && winnerId && play.playerId !== winnerId) s.alliances.push({ p1: play.playerId, p2: winnerId });
    }
    const next = starterId || leaderId;
    Object.assign(s, { trickCards: [], result: null, pending: null, lowWins });

    if (s.players.some(p => p.hand.length)) {
        s.phase = 'PLAYING';
        s.turnIndex = Math.max(0, s.players.findIndex(p => p.uid === next));
        return;
    }
    const rows = scoreRound(s.players, s.round, s.alliances);
    s.players.forEach((p, i) => { p.score += rows[i].total; });
    s.history.push({ round: s.round, rows: rows.map((r, i) => ({ ...r, score: s.players[i].score })) });
    s.starterId = next;
    s.lowWins = false;
    s.phase = s.round >= s.options.rounds ? 'GAME_END' : 'ROUND_END';
};

// La máquina ocupa el puesto de quien se va o deja pasar su tiempo.
// Si era el capitán, la capitanía pasa al siguiente jugador presente.
export const seatAway = (s, uid, reason) => {
    const p = s.players.find(x => x.uid === uid);
    p.away = true;
    const present = s.players.filter(x => !x.bot && !x.away);
    if (s.hostId === uid && present.length) s.hostId = present[0].uid;
    announce(s, 'info', `${p.name} ${reason}. La máquina juega por ese puesto.`);
};

const need = (ok, message, silent) => { if (!ok) throw new GameError(message, silent); };

const HANDLERS = {
    JOIN(s, a) {
        const existing = s.players.find(p => p.uid === a.uid);
        if (existing) { existing.away = false; return; }
        need(s.phase !== 'CLOSED', 'Esa sala ya está cerrada.');
        need(s.phase === 'LOBBY', 'La partida ya ha empezado.');
        need(s.players.length < MAX_PLAYERS, `La sala está llena (máximo ${MAX_PLAYERS}).`);
        s.players.push(newPlayer(a.uid, uniqueName(cleanName(a.name), s.players)));
    },

    // Si alguien se va con la partida en marcha, la máquina juega por él
    // y puede recuperar su sitio volviendo a entrar con el código.
    LEAVE(s, a) {
        const p = s.players.find(x => x.uid === a.uid);
        need(p, 'No estás en esta sala.', true);
        if (s.phase !== 'LOBBY') { seatAway(s, a.uid, 'deja la mesa'); return; }
        s.players = s.players.filter(x => x !== p);
        const humans = s.players.filter(x => !x.bot);
        if (!humans.length) s.phase = 'CLOSED';
        else if (s.hostId === a.uid) s.hostId = humans[0].uid;
    },

    ADD_BOT(s, a, rng) {
        need(s.phase === 'LOBBY' && a.uid === s.hostId, 'Solo el capitán puede añadir rivales.');
        need(s.players.length < MAX_PLAYERS, 'La sala está llena.');
        const free = BOT_NAMES.filter(n => !s.players.some(p => p.name === n));
        let n = 1;
        while (s.players.some(p => p.uid === `bot-${n}`)) n++;
        s.players.push(newPlayer(`bot-${n}`, free[Math.floor(rng() * free.length)], a.level || 'normal'));
    },

    REMOVE(s, a) {
        need(s.phase === 'LOBBY' && a.uid === s.hostId && a.targetId !== a.uid, 'Solo el capitán puede quitar jugadores.');
        s.players = s.players.filter(p => p.uid !== a.targetId);
    },

    OPTIONS(s, a) {
        need(s.phase === 'LOBBY' && a.uid === s.hostId, 'Solo el capitán puede cambiar las opciones.');
        Object.assign(s.options, a.options);
    },

    START(s, a, rng) {
        need(s.phase === 'LOBBY', 'La partida ya ha empezado.', true);
        need(a.uid === s.hostId, 'Solo el capitán puede empezar.');
        need(s.players.length >= 2, 'Hacen falta al menos 2 jugadores.');
        s.history = [];
        s.starterId = null;
        deal(s, 1, rng);
    },

    BID(s, a) {
        need(s.phase === 'BIDDING', 'Ya no se puede apostar.', true);
        const p = s.players.find(x => x.uid === a.uid);
        need(p && p.bid === null, 'Ya has apostado.', true);
        need(Number.isInteger(a.amount) && a.amount >= 0 && a.amount <= s.handSize, 'Apuesta no válida.');
        p.bid = a.amount;
        if (s.players.every(x => x.bid !== null)) s.phase = 'PLAYING';
    },

    PLAY(s, a) {
        need(s.phase === 'PLAYING', 'Espera a que termine la baza.', true);
        const p = current(s);
        need(p.uid === a.uid, 'No es tu turno.');
        const card = p.hand.find(c => c.id === a.cardId);
        need(card, 'Esa carta ya no está en tu mano.', true);
        need(canPlay(card, p.hand, s.trickCards), 'Tienes que seguir el palo.');
        if (card.type === 'tigress') {
            need(['pirate', 'escape'].includes(a.as), 'Elige si la Tigresa es pirata o huida.');
            card.playedAs = a.as;
        }
        p.hand = p.hand.filter(c => c.id !== card.id);
        s.trickCards.push({ playerId: p.uid, card });
        s.turnIndex = (s.turnIndex + 1) % s.players.length;
        if (card.type === 'kraken') announce(s, 'kraken', 'El Kraken destruye la baza: no la gana nadie');
        if (card.type === 'whale' && !s.trickCards.some(x => x.card.type === 'kraken'))
            announce(s, 'whale', `La Ballena anula los especiales: gana el número más ${s.lowWins ? 'bajo' : 'alto'}`);
        if (s.trickCards.length < s.players.length) return;

        const { winnerId, mode } = resolveCards(s.trickCards, { lowWins: s.lowWins, mermaidRule: s.options.mermaidRule });
        const kraken = s.trickCards.find(x => x.card.type === 'kraken');
        s.result = { winnerId, mode, leaderId: winnerId || kraken.playerId, bonuses: trickBonuses(s.trickCards, winnerId, mode) };
        s.phase = 'TRICK_RESOLVING';
    },

    RESOLVE(s) {
        need(s.phase === 'TRICK_RESOLVING', 'La baza ya está recogida.', true);
        const { winnerId, bonuses, mode } = s.result;
        if (winnerId) {
            const winner = s.players.find(p => p.uid === winnerId);
            winner.tricksWon += 1;
            winner.bonusPoints += bonuses.reduce((sum, b) => sum + b.pts, 0);
            const card = s.trickCards.find(p => p.playerId === winnerId).card;
            const roundOver = s.players.every(p => !p.hand.length);
            // En la última baza solo tienen sentido los poderes que afectan a la puntuación.
            if (card.type === 'pirate' && mode !== 'whale' && (!roundOver || ['PEDRO', 'ELIAS'].includes(card.pirateId))) {
                s.phase = 'PIRATE_ACTION';
                s.pending = { pirateId: card.pirateId, winnerId };
                return;
            }
        }
        finishTrick(s);
    },

    POWER(s, a) {
        need(s.phase === 'PIRATE_ACTION', 'Ese poder ya se ha usado.', true);
        need(s.pending.winnerId === a.uid, 'No te toca decidir.');
        const me = s.players.find(p => p.uid === a.uid);
        const target = s.players.find(p => p.uid === a.targetId);
        const next = {};
        switch (s.pending.pirateId) {
            case 'PEDRO': {
                need([-1, 0, 1].includes(a.mod), 'Elige -1, igual o +1.');
                const before = me.bid;
                me.bid = Math.min(s.handSize, Math.max(0, me.bid + a.mod));
                announce(s, 'power', me.bid === before ? `${me.name} mantiene su apuesta` : `${me.name} cambia su apuesta de ${before} a ${me.bid}`);
                break;
            }
            case 'ELIAS':
                need([0, 10, 20].includes(a.bet), 'Elige 0, 10 o 20.');
                me.eliasBet = a.bet;
                announce(s, 'power', `${me.name} cierra una apuesta extra con Elías`);
                break;
            case 'JAVI':
                next.lowWins = true;
                announce(s, 'power', 'Javi manda: la siguiente baza la gana el número más bajo');
                break;
            case 'SERGIO':
                need(target, 'Elige quién empieza.');
                next.starterId = target.uid;
                announce(s, 'power', `Sergio decide: empieza ${target.name}`);
                break;
            case 'TORRI':
                need(!a.targetId || (target && target !== me), 'Elige a otro jugador.');
                if (target) {
                    [me.hand, target.hand] = [target.hand, me.hand];
                    announce(s, 'power', `${me.name} y ${target.name} se cambian las manos`);
                } else announce(s, 'power', `${me.name} se queda con su mano`);
                break;
        }
        finishTrick(s, next);
    },

    // Cualquier jugador puede continuar: así nadie se queda atascado si falta el capitán.
    NEXT_ROUND(s, a, rng) {
        need(s.phase === 'ROUND_END', 'La ronda ya ha empezado.', true);
        need(s.players.some(p => p.uid === a.uid), 'No estás en esta partida.');
        deal(s, s.round + 1, rng);
    },

    REMATCH(s, a) {
        need(s.phase === 'GAME_END', 'La partida no ha terminado.', true);
        need(s.players.some(p => p.uid === a.uid), 'No estás en esta partida.');
        s.players = s.players.filter(p => !p.away).map(p => newPlayer(p.uid, p.name, p.bot));
        Object.assign(s, {
            phase: 'LOBBY', round: 0, handSize: 0, turnIndex: 0, trickCards: [], lowWins: false, result: null,
            lastTrick: null, played: [], alliances: [], pending: null, starterId: null, history: [], event: null,
        });
        if (!s.players.some(p => p.uid === s.hostId)) s.hostId = a.uid;
    },

    EMOTE(s, a) {
        need(EMOTES[a.index] && s.players.some(p => p.uid === a.uid), 'Mensaje no válido.');
        s.emote = { id: (s.emote ? s.emote.id : 0) + 1, uid: a.uid, index: a.index };
    },
};

export const applyAction = (state, action, rng = Math.random) => {
    need(state.version === STATE_VERSION, 'Esa sala es de una versión anterior del juego. Crea una nueva.');
    need(action.tick === undefined || action.tick === state.tick, 'La jugada ya había avanzado.', true);
    need(HANDLERS[action.type], 'Acción desconocida.');
    const next = clone(state);
    HANDLERS[action.type](next, action, rng);
    // Los mensajes no hacen avanzar la partida: no deben reiniciar los relojes.
    if (action.type !== 'EMOTE') next.tick += 1;
    return next;
};
