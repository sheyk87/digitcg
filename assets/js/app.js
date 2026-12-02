import {
    apiGet,
    apiPost,
    applySettingsToDom,
    AppSettings,
    closeModal,
    esc,
    formatDuration,
    hideContextMenu,
    openModal,
    setCsrfToken,
    showToast,
    wasContextMenuJustOpened,
} from './api.js';
import { renderDeckBuilderView } from './deckbuilder.js';
import { renderEncyclopediaView } from './encyclopedia.js';
import { renderHelpView } from './help.js';
import { openActiveMatchPromptModal, renderLobbyView, stopLobbyPolling } from './lobby.js';
import { renderLeaderboardView, renderProfileView } from './profile.js';
import { openRulesPdfModal } from './rules.js';
import {
    destroySandboxSession,
    getActiveOngoingMatchSnapshot,
    hasActiveOngoingMatch,
    notifyLeavingActiveMatchRoom,
    renderSandboxMatchView,
} from './sandbox.js';

let currentUser = null;
let currentRoute = 'lobby';

const navbar = document.getElementById('top-navbar');
const appRoot = document.getElementById('app-root');
const reconnectBtn = document.getElementById('btn-reconnect-banner');

function updateNavbarUser(user) {
    currentUser = user;
    if (!user) {
        navbar.classList.add('hidden');
        return;
    }
    navbar.classList.remove('hidden');
    applySettingsToDom(user.settings || {});

    document.getElementById('nav-username').textContent = user.username;
    const titleEl = document.getElementById('nav-usertitle');
    titleEl.textContent = user.title_name || 'Tamer Iniciado';
    titleEl.style.color = user.title_color || '#00d4ff';
    const eloEl = document.getElementById('nav-userelo');
    eloEl.textContent = `${user.elo_rating} MMR`;
    if (user.rank_tier?.color) {
        eloEl.style.color = user.rank_tier.color;
        eloEl.style.borderColor = user.rank_tier.color;
        eloEl.style.background = 'rgba(255,255,255,0.05)';
        eloEl.title = `División: ${user.rank_tier.name}`;
    }

    if (user.active_match && user.active_match.status === 'active' && currentRoute !== 'match') {
        reconnectBtn.classList.remove('hidden');
        reconnectBtn.onclick = () => enterMatch(user.active_match.id);
    } else {
        reconnectBtn.classList.add('hidden');
    }
}

export function openSettingsModal() {
    openModal('⚙️ Configuración y Opciones', (body) => {
        body.innerHTML = `
            <p style="margin-top:0;color:var(--text-muted);font-size:13px;">
                Tus preferencias se guardan automáticamente en tu cuenta y se aplican al instante en toda la aplicación y en mitad de las partidas.
            </p>

            <div class="setting-row">
                <div>
                    <strong>✨ Efectos Visuales según Rareza (Foil / Hologramas / 3D)</strong>
                    <div style="font-size:12px;color:var(--text-muted);">Muestra brillos cromados, prismáticos SR, aura dorada SEC e inclinación 3D en las cartas. Desactívalo si prefieres cartas planas o mayor rendimiento.</div>
                </div>
                <label class="toggle-switch">
                    <input type="checkbox" id="opt-rarity" ${AppSettings.rarity_effects ? 'checked' : ''}>
                    <span class="toggle-slider"></span>
                </label>
            </div>

            <div class="setting-row">
                <div>
                    <strong>🎞️ Animaciones de Tablero</strong>
                    <div style="font-size:12px;color:var(--text-muted);">Transiciones suaves al girar cartas, resaltar jugadas del rival y elevar la mano.</div>
                </div>
                <label class="toggle-switch">
                    <input type="checkbox" id="opt-anim" ${AppSettings.board_animations ? 'checked' : ''}>
                    <span class="toggle-slider"></span>
                </label>
            </div>

            <div class="setting-row" style="border-bottom:none;">
                <div>
                    <strong>🔊 Alertas Sonoras de Combate y Turno</strong>
                    <div style="font-size:12px;color:var(--text-muted);">Avisos sutiles al iniciar tu turno, recibir ataques o quedar menos de 10 segundos en el reloj.</div>
                </div>
                <label class="toggle-switch">
                    <input type="checkbox" id="opt-sound" ${AppSettings.sound_effects ? 'checked' : ''}>
                    <span class="toggle-slider"></span>
                </label>
            </div>

            <div style="margin-top:16px;display:flex;justify-content:flex-end;">
                <button type="button" id="opt-save-btn" class="btn btn-primary">Guardar Opciones</button>
            </div>
        `;

        const rarityChk = body.querySelector('#opt-rarity');
        const animChk = body.querySelector('#opt-anim');
        const soundChk = body.querySelector('#opt-sound');

        // Vista previa instantánea al cambiar el interruptor
        rarityChk.addEventListener('change', () => applySettingsToDom({ rarity_effects: rarityChk.checked }));
        animChk.addEventListener('change', () => applySettingsToDom({ board_animations: animChk.checked }));
        soundChk.addEventListener('change', () => applySettingsToDom({ sound_effects: soundChk.checked }));

        body.querySelector('#opt-save-btn').addEventListener('click', async () => {
            const nextSettings = {
                rarity_effects: rarityChk.checked,
                board_animations: animChk.checked,
                sound_effects: soundChk.checked,
            };
            applySettingsToDom(nextSettings);
            try {
                const res = await apiPost('api/auth.php', 'update_settings', { settings: nextSettings });
                if (currentUser) currentUser.settings = res.settings;
                closeModal();
                showToast('Opciones guardadas.', 'success');
            } catch (err) {
                showToast(err.message, 'error');
            }
        });
    }, '580px');
}

function renderAuthScreen() {
    stopLobbyPolling();
    destroySandboxSession();
    navbar.classList.add('hidden');
    appRoot.classList.remove('match-fullscreen');

    appRoot.innerHTML = `
        <div class="auth-wrap">
            <div class="auth-card">
                <div class="auth-header">
                    <div class="brand-glyph" style="margin:0 auto;width:44px;height:44px;font-size:22px;">◆</div>
                    <h1>DIGITCG <span style="color:var(--accent-cyan);">ONLINE</span></h1>
                    <p style="margin:0;color:var(--text-muted);font-size:13px;">Simulador 100% Online · Full Sandbox Autoritativo</p>
                </div>

                <div class="auth-tabs">
                    <button type="button" class="auth-tab active" data-mode="login">Iniciar Sesión</button>
                    <button type="button" class="auth-tab" data-mode="register">Crear Cuenta</button>
                </div>

                <form id="auth-form">
                    <div class="form-group">
                        <label class="field-label">Nombre de Tamer (Usuario)</label>
                        <input type="text" id="auth-username" required minlength="3" maxlength="24" autocomplete="username" placeholder="Ej. TaiKamiya">
                    </div>
                    <div class="form-group">
                        <label class="field-label">Contraseña</label>
                        <input type="password" id="auth-password" required minlength="8" maxlength="128" autocomplete="current-password" placeholder="Mínimo 8 caracteres">
                    </div>
                    <div class="form-group hidden" id="auth-confirm-wrap">
                        <label class="field-label">Confirmar Contraseña</label>
                        <input type="password" id="auth-confirm" minlength="8" maxlength="128" autocomplete="new-password" placeholder="Repite tu contraseña">
                    </div>
                    <button type="submit" id="auth-submit-btn" class="btn btn-primary btn-lg" style="width:100%;margin-top:6px;">
                        Entrar al Mundo Digital
                    </button>
                </form>
                <div style="margin-top:14px;text-align:center;">
                    <button type="button" id="auth-open-rules-btn" class="btn btn-sm" style="width:100%;">
                        📜 Consultar Reglas Oficiales Digimon TCG (PDF)
                    </button>
                </div>
            </div>
        </div>
    `;

    appRoot.querySelector('#auth-open-rules-btn')?.addEventListener('click', () => openRulesPdfModal('manual'));

    let mode = 'login';
    const tabs = appRoot.querySelectorAll('.auth-tab');
    const confirmWrap = appRoot.querySelector('#auth-confirm-wrap');
    const submitBtn = appRoot.querySelector('#auth-submit-btn');

    tabs.forEach((t) => {
        t.addEventListener('click', () => {
            mode = t.dataset.mode;
            tabs.forEach((x) => x.classList.toggle('active', x === t));
            confirmWrap.classList.toggle('hidden', mode !== 'register');
            submitBtn.textContent = mode === 'register' ? 'Registrarse (+ Mazo Starter Gratis)' : 'Entrar al Mundo Digital';
        });
    });

    appRoot.querySelector('#auth-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const username = appRoot.querySelector('#auth-username').value.trim();
        const password = appRoot.querySelector('#auth-password').value;
        const passwordConfirm = appRoot.querySelector('#auth-confirm').value;

        submitBtn.disabled = true;
        try {
            const res = await apiPost('api/auth.php', mode, {
                username,
                password,
                password_confirm: passwordConfirm,
            });
            setCsrfToken(res.csrf_token);
            updateNavbarUser(res.user);
            showToast(mode === 'register' ? '¡Cuenta creada! Se añadió un Mazo Starter a tu colección.' : `¡Bienvenido de nuevo, ${res.user.username}!`, 'success');
            navigateTo('lobby');
        } catch (err) {
            showToast(err.message, 'error');
        } finally {
            submitBtn.disabled = false;
        }
    });
}

async function enterMatch(matchId) {
    stopLobbyPolling();
    currentRoute = 'match';
    document.querySelectorAll('.nav-btn').forEach((b) => b.classList.remove('active'));
    reconnectBtn.classList.add('hidden');
    appRoot.classList.add('match-fullscreen');

    await renderSandboxMatchView(appRoot, matchId, {
        onOpenSettings: openSettingsModal,
        onExitMatch: async () => {
            destroySandboxSession();
            try {
                const s = await apiGet('api/auth.php', { action: 'session' });
                if (s.user) updateNavbarUser(s.user);
            } catch (_) {}
            navigateTo('lobby');
        },
    });
}

function confirmLeaveMatchNavigation(onProceed) {
    const snap = getActiveOngoingMatchSnapshot();
    if (!snap || snap.status !== 'active') {
        onProceed();
        return;
    }
    const matchId = snap.match_id;
    const rivalName = snap.rival?.user?.username || 'tu rival';
    const rivalGone = Boolean(snap.connection?.rival_disconnected);

    openModal('⚠️ Partida en Curso Activa', (body) => {
        if (rivalGone) {
            body.innerHTML = `
                <p style="margin-top:0;">
                    Tu rival (<strong>${esc(rivalName)}</strong>) abandonó la sala. Puedes salir ahora mismo <strong>sin ninguna penalización</strong> en tus estadísticas ni MMR.
                </p>
                <div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;margin-top:14px;">
                    <button type="button" id="nav-stay-btn" class="btn">↩️ Seguir Esperando en Sala</button>
                    <button type="button" id="nav-lone-exit-btn" class="btn btn-primary">🚪 Salir Sin Penalización</button>
                </div>
            `;
            body.querySelector('#nav-stay-btn')?.addEventListener('click', closeModal);
            body.querySelector('#nav-lone-exit-btn')?.addEventListener('click', async () => {
                closeModal();
                try {
                    await apiPost('api/match.php', 'act', { match_id: matchId, move: 'leave_lone_match' });
                } catch (_) {}
                destroySandboxSession();
                onProceed();
            });
            return;
        }

        body.innerHTML = `
            <p style="margin-top:0;">
                Estás disputando una partida activa contra <strong>${esc(rivalName)}</strong>.
                Si sales de la sala sin finalizarla, se avisará a tu rival y tendrás un límite máximo de <strong>02:00 minutos</strong> para reconectarte.
            </p>
            <div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;margin-top:14px;">
                <button type="button" id="nav-stay-btn" class="btn btn-primary">↩️ Volver al Tablero</button>
                <button type="button" id="nav-temp-leave-btn" class="btn btn-warning">⏸️ Salir Temporalmente (02:00 máx.)</button>
                <button type="button" id="nav-surrender-btn" class="btn btn-danger">🏳️ Rendirse</button>
                <button type="button" id="nav-abandon-btn" class="btn" style="border-color:rgba(239,68,68,0.5);color:#fca5a5;">🚪 Abandonar</button>
            </div>
        `;
        body.querySelector('#nav-stay-btn')?.addEventListener('click', closeModal);
        body.querySelector('#nav-temp-leave-btn')?.addEventListener('click', () => {
            closeModal();
            notifyLeavingActiveMatchRoom();
            destroySandboxSession();
            onProceed();
        });
        body.querySelector('#nav-surrender-btn')?.addEventListener('click', async () => {
            closeModal();
            try {
                await apiPost('api/match.php', 'act', { match_id: matchId, move: 'surrender' });
                showToast('Te has rendido en la partida.', 'info');
            } catch (_) {}
            try { sessionStorage.removeItem('digitcg_in_match'); } catch (_) {}
            destroySandboxSession();
            onProceed();
        });
        body.querySelector('#nav-abandon-btn')?.addEventListener('click', async () => {
            closeModal();
            try {
                await apiPost('api/match.php', 'act', { match_id: matchId, move: 'abandon' });
                showToast('Has abandonado la partida (se registró penalización de abandono).', 'error');
            } catch (_) {}
            try { sessionStorage.removeItem('digitcg_in_match'); } catch (_) {}
            destroySandboxSession();
            onProceed();
        });
    }, '600px');
}

export async function navigateTo(route, skipMatchGuard = false) {
    if (!currentUser) {
        renderAuthScreen();
        return;
    }

    if (!skipMatchGuard && currentRoute === 'match' && route !== 'match' && hasActiveOngoingMatch()) {
        confirmLeaveMatchNavigation(() => navigateTo(route, true));
        return;
    }

    if (currentRoute === 'match' && route !== 'match') {
        destroySandboxSession();
    }
    if (currentRoute === 'lobby' && route !== 'lobby') {
        stopLobbyPolling();
    }

    currentRoute = route;
    appRoot.classList.remove('match-fullscreen');

    document.querySelectorAll('.nav-btn[data-route]').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.route === route);
    });

    if (route === 'lobby') {
        const s = await apiGet('api/auth.php', { action: 'session' }).catch(() => null);
        if (s?.user) updateNavbarUser(s.user);
        await renderLobbyView(appRoot, currentUser, {
            onNavigate: navigateTo,
            onEnterMatch: enterMatch,
            onRefreshUser: async () => {
                const fresh = await apiGet('api/auth.php', { action: 'session' }).catch(() => null);
                if (fresh?.user) updateNavbarUser(fresh.user);
                return fresh?.user || currentUser;
            },
        });
    } else if (route === 'decks') {
        await renderDeckBuilderView(appRoot);
    } else if (route === 'encyclopedia') {
        await renderEncyclopediaView(appRoot);
    } else if (route === 'leaderboard') {
        await renderLeaderboardView(appRoot);
    } else if (route === 'profile') {
        await renderProfileView(appRoot, (u) => updateNavbarUser(u));
    } else if (route === 'help') {
        renderHelpView(appRoot);
    }
}

// Eventos Globales de UI
document.getElementById('modal-close')?.addEventListener('click', closeModal);
document.getElementById('modal-overlay')?.addEventListener('click', (e) => {
    if (e.target.id === 'modal-overlay') closeModal();
});
document.addEventListener('click', (e) => {
    if (wasContextMenuJustOpened()) return;
    if (!e.target.closest?.('#sandbox-context-menu')) {
        hideContextMenu();
    }
});
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        hideContextMenu();
        closeModal();
    }
});

document.querySelectorAll('.nav-btn[data-route]').forEach((btn) => {
    btn.addEventListener('click', () => navigateTo(btn.dataset.route));
});
document.getElementById('btn-open-rules-nav')?.addEventListener('click', () => openRulesPdfModal('general'));
document.getElementById('brand-logo')?.addEventListener('click', () => navigateTo('lobby'));
document.getElementById('nav-user-pill')?.addEventListener('click', () => navigateTo('profile'));
document.getElementById('btn-open-settings')?.addEventListener('click', openSettingsModal);
document.getElementById('btn-logout')?.addEventListener('click', () => {
    const doLogout = async () => {
        try {
            stopLobbyPolling();
            notifyLeavingActiveMatchRoom();
            destroySandboxSession();
            const res = await apiPost('api/auth.php', 'logout');
            setCsrfToken(res.csrf_token);
            currentUser = null;
            renderAuthScreen();
        } catch (err) {
            showToast(err.message, 'error');
        }
    };
    if (currentRoute === 'match' && hasActiveOngoingMatch()) {
        confirmLeaveMatchNavigation(doLogout);
    } else {
        doLogout();
    }
});

// Arranque Inicial
(async function boot() {
    try {
        const res = await apiGet('api/auth.php', { action: 'session' });
        setCsrfToken(res.csrf_token);
        if (res.authenticated && res.user) {
            updateNavbarUser(res.user);
            const act = res.user.active_match;
            let sameTabMatchId = null;
            try {
                sameTabMatchId = sessionStorage.getItem('digitcg_in_match');
            } catch (_) {}

            if (act && act.status === 'active' && sameTabMatchId === String(act.id)) {
                // Recarga F5 en la misma pestaña de la partida -> reconectar directo al tablero
                await enterMatch(act.id);
            } else {
                await navigateTo('lobby', true);
                if (act && act.status === 'active' && act.is_disconnected) {
                    // Se cerró el navegador/pestaña y tiene una partida esperando reconexión (límite 2 min)
                    openActiveMatchPromptModal(act, {
                        isReconnectPrompt: true,
                        onReconnect: () => enterMatch(act.id),
                        onResolved: () => navigateTo('lobby', true),
                    });
                }
            }
        } else {
            renderAuthScreen();
        }
    } catch (err) {
        renderAuthScreen();
        showToast('Error al inicializar sesión: ' + err.message, 'error');
    }
})();
