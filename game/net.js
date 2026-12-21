// =====================================================================
// PARTIDAS ONLINE (Firebase)
// Cada jugada es una transacción: lee la sala, aplica la regla y guarda.
// Así dos jugadores que pulsan a la vez no se borran la jugada.
// El SDK solo se descarga al entrar en el modo online.
// =====================================================================
import { GameError, STATE_VERSION, createGame } from './engine.js';
import { step } from './ai.js';

const SDK = 'https://www.gstatic.com/firebasejs/10.8.1';
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const newCode = () => Array.from({ length: 5 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
export const cleanCode = text => String(text || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);

export const explain = error => {
    if (error instanceof GameError) return error.message;
    console.error(error);
    const code = String(error && error.code);
    if (code.includes('permission-denied')) return 'Firebase no deja leer o guardar la sala. Revisa las reglas de Firestore en el README.';
    if (code.includes('auth/')) return 'No se pudo entrar en Firebase. Activa el acceso anónimo y revisa las claves (README).';
    if (code.includes('unavailable') || code.includes('network')) return 'Sin conexión con el servidor. Comprueba tu internet y vuelve a intentarlo.';
    return 'No se pudo completar la acción. Vuelve a intentarlo.';
};

let connection = null;

const open = async config => {
    const [{ initializeApp }, authSdk, fs] = await Promise.all([
        import(`${SDK}/firebase-app.js`), import(`${SDK}/firebase-auth.js`), import(`${SDK}/firebase-firestore.js`),
    ]);
    const app = initializeApp(config);
    const auth = authSdk.getAuth(app);
    // Esperar a la sesión guardada: sin esto, al recargar se crearía otro usuario y se perdería el puesto.
    await auth.authStateReady();
    const user = auth.currentUser || (await authSdk.signInAnonymously(auth)).user;
    const db = fs.getFirestore(app);
    const room = code => fs.doc(db, 'skull_king_rooms', `sk_room_${code}`);
    const pack = state => ({ ...state, updatedAt: fs.serverTimestamp() });

    return {
        uid: user.uid,

        async create(name) {
            for (let attempt = 0; attempt < 5; attempt++) {
                const code = newCode();
                const game = createGame({ roomId: code, uid: user.uid, name });
                const free = await fs.runTransaction(db, async t => {
                    if ((await t.get(room(code))).exists()) return false;
                    t.set(room(code), pack(game));
                    return true;
                });
                if (free) return code;
            }
            throw new GameError('No se encontró un código libre. Vuelve a intentarlo.');
        },

        send: (code, action) => fs.runTransaction(db, async t => {
            const snap = await t.get(room(code));
            if (!snap.exists()) throw new GameError(`No existe la sala ${code}.`);
            t.set(room(code), pack(step(snap.data(), action)));
        }),

        watch: (code, onState, onError) => fs.onSnapshot(room(code), snap => {
            const state = snap.data();
            if (!state) onError(new GameError(`No existe la sala ${code}.`));
            else if (state.version !== STATE_VERSION) onError(new GameError('Esa sala es de una versión anterior del juego. Crea una nueva.'));
            else onState(state);
        }, onError),
    };
};

export const connect = config => {
    if (!connection) connection = open(config).catch(error => { connection = null; throw error; });
    return connection;
};
