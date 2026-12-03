import { apiGet, apiPost, closeModal, esc, formatDuration, openModal, showToast } from './api.js';
import { openRivalProfileModal } from './profile.js';
import { openRulesPdfModal } from './rules.js';

let lobbyPollTimer = null;
let lobbyDashboardTimer = null;
let promptCountdownTimer = null;

export function stopLobbyPolling() {
    if (lobbyPollTimer) {
        clearInterval(lobbyPollTimer);
        lobbyPollTimer = null;
    }
    if (lobbyDashboardTimer) {
        clearInterval(lobbyDashboardTimer);
        lobbyDashboardTimer = null;
    }
    if (promptCountdownTimer) {
        clearInterval(promptCountdownTimer);
        promptCountdownTimer = null;
    }
}

export function openActiveMatchPromptModal(activeMatch, opts = {}) {
    if (!activeMatch || !activeMatch.id) return;
    if (promptCountdownTimer) {
        clearInterval(promptCountdownTimer);
        promptCountdownTimer = null;
    }

    const modeMap = { ranked: '🏆 Ranked', casual: '⚔️ Casual', private: '🔑 Sala Privada' };
    const modeLabel = modeMap[activeMatch.match_type] || activeMatch.match_type;
    const rivalName = activeMatch.rival_username || 'tu oponente';
    const isReconnect = Boolean(opts.isReconnectPrompt || activeMatch.is_disconnected);
    const startClientMs = Date.now();
    const initialRemSec = Number(activeMatch.reconnect_remaining ?? 120);

    openModal(
        isReconnect ? '⚡ Reconectar a Partida en Curso (Límite 02:00)' : '⚠️ Ya Tienes una Partida en Curso',
        (body) => {
            body.innerHTML = `
                <p style="margin-top:0;font-size:13.5px;">
                    ${isReconnect
                        ? `Tu conexión con la partida <strong>${esc(modeLabel)}</strong> contra <strong>${esc(rivalName)}</strong> se interrumpió. Dispones de un límite de <strong>2 minutos</strong> para volver a conectarte antes de que cuente como abandono.`
                        : `Cada jugador solo puede participar en <strong>una partida activa a la vez</strong>. No puedes iniciar una nueva partida mientras siga en curso tu duelo <strong>${esc(modeLabel)}</strong> contra <strong>${esc(rivalName)}</strong>.`
                    }
                </p>

                ${activeMatch.is_disconnected ? `
                <div class="ranked-lock-alert" style="margin-bottom:14px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
                    <span>⏳ Tiempo restante para reconectar a la sala:</span>
                    <strong id="modal-rec-countdown" style="font-family:Consolas,monospace;font-size:17px;color:#fde047;">
                        ${formatDuration(initialRemSec)}
                    </strong>
                </div>
                ` : ''}

                <p style="font-size:12.5px;color:var(--text-muted);margin-bottom:14px;">
                    Elige volver a tu partida actual, o finalízala mediante <strong>Rendirse</strong> (sin sanción de conducta) o <strong>Abandonar</strong> (aplica sanción en el historial para Ranked):
                </p>

                <div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;">
                    <button type="button" id="am-reconnect-btn" class="btn btn-primary">⚡ Volver / Reconectar a la Partida</button>
                    <button type="button" id="am-surrender-btn" class="btn btn-danger">🏳️ Rendirse</button>
                    <button type="button" id="am-abandon-btn" class="btn" style="border-color:rgba(239,68,68,0.55);color:#fca5a5;">🚪 Abandonar Partida</button>
                </div>
            `;

            if (activeMatch.is_disconnected) {
                const cdEl = body.querySelector('#modal-rec-countdown');
                promptCountdownTimer = setInterval(() => {
                    if (!cdEl || !document.body.contains(cdEl)) {
                        clearInterval(promptCountdownTimer);
                        promptCountdownTimer = null;
                        return;
                    }
                    const elapsed = Math.floor((Date.now() - startClientMs) / 1000);
                    const rem = Math.max(0, initialRemSec - elapsed);
                    cdEl.textContent = formatDuration(rem);
                }, 500);
            }

            body.querySelector('#am-reconnect-btn')?.addEventListener('click', () => {
                if (promptCountdownTimer) clearInterval(promptCountdownTimer);
                closeModal();
                if (typeof opts.onReconnect === 'function') opts.onReconnect();
            });

            body.querySelector('#am-surrender-btn')?.addEventListener('click', async () => {
                if (!window.confirm(`¿Confirmas rendirte en la partida en curso contra ${rivalName}?`)) return;
                try {
                    await apiPost('api/match.php', 'act', { match_id: activeMatch.id, move: 'surrender' });
                    if (promptCountdownTimer) clearInterval(promptCountdownTimer);
                    closeModal();
                    showToast('Te has rendido. La partida en curso ha finalizado.', 'info');
                    if (typeof opts.onResolved === 'function') await opts.onResolved();
                } catch (err) {
                    showToast(err.message, 'error');
                    if (typeof opts.onResolved === 'function') await opts.onResolved();
                }
            });

            body.querySelector('#am-abandon-btn')?.addEventListener('click', async () => {
                if (!window.confirm('⚠️ Abandonar sumará 1 falta a tu historial de abandonos y puede bloquear tu acceso a Ranked. ¿Confirmas abandonar la partida?')) return;
                try {
                    await apiPost('api/match.php', 'act', { match_id: activeMatch.id, move: 'abandon' });
                    if (promptCountdownTimer) clearInterval(promptCountdownTimer);
                    closeModal();
                    showToast('Has abandonado la partida en curso.', 'error');
                    if (typeof opts.onResolved === 'function') await opts.onResolved();
                } catch (err) {
                    showToast(err.message, 'error');
                    if (typeof opts.onResolved === 'function') await opts.onResolved();
                }
            });
        },
        '620px'
    );
}

export async function renderLobbyView(root, currentUser, callbacks) {
    stopLobbyPolling();
    let activelySearching = false;
    let userState = currentUser;

    const rStatus = userState.ranked_status || { can_play_ranked: true, abandon_streak: 0, reason: '' };

    root.innerHTML = `
        <div id="lobby-active-match-banner" class="active-match-banner hidden"></div>
        <div id="lobby-queue-banner" class="queue-banner hidden"></div>

        <div class="panel" style="margin-bottom:18px;">
            <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;">
                <div>
                    <h2 style="margin:0 0 4px;font-size:18px;">🎴 Selecciona tu Mazo Activo para Combatir</h2>
                    <span style="font-size:12.5px;color:var(--text-muted);">Requisito reglamentario: exactamente 50 cartas Main y de 0 a 5 Digi-Eggs.</span>
                </div>
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                    <select id="lobby-deck-select" style="min-width:250px;"></select>
                    <button type="button" id="lobby-go-decks-btn" class="btn btn-sm">🗂️ Editar Mazos</button>
                    <button type="button" id="lobby-go-shop-btn" class="btn btn-warning btn-sm">🏪 Tienda / Sobres</button>
                </div>
            </div>
        </div>

        <div class="lobby-grid">
            <!-- 1. Partida Casual -->
            <div class="mode-card">
                <div>
                    <span class="mode-badge">Emparejamiento Abierto</span>
                    <h2 style="margin:10px 0 6px;">⚔️ Partida Casual</h2>
                    <p style="color:var(--text-muted);margin:0;">
                        Juega en línea sin arriesgar tus puntos de MMR. Cuenta para tus estadísticas generales y permite rehabilitar tu historial de conducta si tuviste abandonos.
                    </p>
                </div>
                <button type="button" id="btn-play-casual" class="btn btn-primary btn-lg">Buscar Partida Casual</button>
            </div>

            <!-- 2. Partida Ranked -->
            <div class="mode-card ranked-mode">
                <div>
                    <span class="mode-badge" style="background:rgba(250,204,21,0.18);color:var(--accent-gold);">Competitivo Oficial</span>
                    <h2 style="margin:10px 0 6px;">🏆 Partida Ranked</h2>
                    <p style="color:var(--text-muted);margin:0 0 8px;">
                        Emparejamiento por Elo/MMR. Escala desde <em>In-Training</em> hasta <em>Soberano Digital</em> y desbloquea títulos exclusivos.
                    </p>
                    <div style="font-size:12.5px;font-weight:700;color:${esc(userState.rank_tier.color)};">
                        Tu Rango Actual: ${esc(userState.rank_tier.name)} (${userState.elo_rating} MMR)
                    </div>
                    ${!rStatus.can_play_ranked ? `
                        <div class="ranked-lock-alert">
                            🔒 <strong>Modo Ranked Bloqueado:</strong> ${esc(rStatus.reason)}
                        </div>
                    ` : (rStatus.abandon_streak > 0 ? `
                        <div class="ranked-warn-alert">
                            ⚠️ ${esc(rStatus.reason)}
                        </div>
                    ` : '')}
                </div>
                <button type="button" id="btn-play-ranked" class="btn ${rStatus.can_play_ranked ? 'btn-warning' : ''} btn-lg" ${!rStatus.can_play_ranked ? 'disabled title="Bloqueado por historial de abandonos"' : ''}>
                    ${rStatus.can_play_ranked ? 'Buscar Partida Ranked' : '🔒 Ranked Bloqueado'}
                </button>
            </div>

            <!-- 3. Partida Privada por Código -->
            <div class="mode-card private-mode">
                <div>
                    <span class="mode-badge" style="background:rgba(168,85,247,0.2);color:#d8b4fe;">Duelo Directo con Amigos</span>
                    <h2 style="margin:10px 0 6px;">🔑 Sala Privada por Código</h2>
                    <p style="color:var(--text-muted);margin:0 0 12px;">
                        Crea una sala privada con código de 6 caracteres o únete a la de un amigo. Se guarda en el historial sin afectar tu MMR ni % competitivo.
                    </p>
                    <div style="display:flex;gap:6px;">
                        <input type="text" id="private-code-input" maxlength="10" placeholder="CÓDIGO (ej. K7M9P4)" style="text-transform:uppercase;font-weight:800;letter-spacing:1.5px;">
                        <button type="button" id="btn-join-private" class="btn btn-primary">Unirse</button>
                    </div>
                </div>
                <button type="button" id="btn-create-private" class="btn btn-lg" style="border-color:var(--accent-purple);">Crear Sala y Obtener Código</button>
            </div>
        </div>

        <!-- Acceso Directo a los PDFs de Reglas Oficiales desde Pantalla Principal -->
        <div class="panel" style="margin-top:18px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;">
            <div>
                <strong style="font-size:15px;">📜 Reglas Oficiales de Digimon Card Game (PDF)</strong>
                <div style="font-size:12.5px;color:var(--text-muted);">
                    Consulta el Manual Oficial, el Reglamento General Avanzado o las Reglas de Torneo en cualquier momento (también disponibles dentro de la partida).
                </div>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <button type="button" class="btn btn-sm" data-open-rule="manual">📘 Manual Oficial</button>
                <button type="button" class="btn btn-sm" data-open-rule="general">📕 Reglas Generales</button>
                <button type="button" class="btn btn-sm" data-open-rule="tournament">🏆 Reglas de Torneo</button>
                <button type="button" id="lobby-open-ranked-help" class="btn btn-sm" style="border-color:var(--accent-gold);color:var(--accent-gold);">❓ Cómo funciona Ranked y MMR</button>
            </div>
        </div>

        <!-- Centro de Actividad Online, Partidas en Curso y Últimas 10 Partidas -->
        <div class="panel" style="margin-top:18px;">
            <div class="section-header" style="margin-bottom:12px;">
                <h2 class="section-title" style="font-size:18px;">🌐 Actividad en Vivo del Servidor Digital</h2>
                <button type="button" id="lobby-refresh-dash-btn" class="btn btn-sm">🔄 Actualizar</button>
            </div>

            <div class="lobby-live-kpis">
                <div class="live-kpi-box">
                    <div>
                        <div style="font-size:11.5px;color:var(--text-muted);text-transform:uppercase;font-weight:800;">🟢 Jugadores Online</div>
                        <div style="font-size:12px;color:var(--text-muted);">Conectados ahora</div>
                    </div>
                    <span id="kpi-online-players" class="live-kpi-num" style="color:var(--accent-green);">—</span>
                </div>
                <div class="live-kpi-box">
                    <div>
                        <div style="font-size:11.5px;color:var(--text-muted);text-transform:uppercase;font-weight:800;">⚔️ Partidas Casual</div>
                        <div id="kpi-casual-finished-sub" style="font-size:12px;color:var(--text-muted);">En curso · 0 finalizadas</div>
                    </div>
                    <span id="kpi-casual-active" class="live-kpi-num" style="color:var(--accent-cyan);">0</span>
                </div>
                <div class="live-kpi-box">
                    <div>
                        <div style="font-size:11.5px;color:var(--text-muted);text-transform:uppercase;font-weight:800;">🏆 Partidas Ranked</div>
                        <div id="kpi-ranked-finished-sub" style="font-size:12px;color:var(--text-muted);">En curso · 0 finalizadas</div>
                    </div>
                    <span id="kpi-ranked-active" class="live-kpi-num" style="color:var(--accent-gold);">0</span>
                </div>
            </div>

            <div class="lobby-feed-grid">
                <div>
                    <h3 style="margin:0 0 8px;font-size:14.5px;">📡 Partidas Casual y Ranked en Curso</h3>
                    <div id="lobby-live-matches-list" style="display:flex;flex-direction:column;gap:8px;">
                        <div style="color:var(--text-muted);font-size:12.5px;">Cargando partidas en curso...</div>
                    </div>
                </div>

                <div>
                    <h3 style="margin:0 0 8px;font-size:14.5px;">📜 Últimas 10 Partidas Finalizadas (Casual y Ranked)</h3>
                    <div style="overflow-x:auto;">
                        <table class="data-table" style="font-size:12.5px;">
                            <thead>
                                <tr>
                                    <th>Modo</th>
                                    <th>Jugador 1</th>
                                    <th>Jugador 2</th>
                                    <th>Tiempo</th>
                                </tr>
                            </thead>
                            <tbody id="lobby-recent-matches-tbody">
                                <tr><td colspan="4" style="color:var(--text-muted);">Cargando historial reciente...</td></tr>
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>
        </div>
    `;

    const deckSel = root.querySelector('#lobby-deck-select');
    const banner = root.querySelector('#lobby-queue-banner');
    const activeBanner = root.querySelector('#lobby-active-match-banner');

    root.querySelectorAll('[data-open-rule]').forEach((btn) => {
        btn.addEventListener('click', () => openRulesPdfModal(btn.dataset.openRule));
    });
    root.querySelector('#lobby-open-ranked-help')?.addEventListener('click', () => {
        try { sessionStorage.setItem('digitcg_help_tab', 'ranked'); } catch (_) {}
        callbacks.onNavigate('help');
    });

    async function refreshUserAndLobby() {
        if (typeof callbacks.onRefreshUser === 'function') {
            userState = await callbacks.onRefreshUser();
        }
        await renderLobbyView(root, userState, callbacks);
    }

    function renderActiveMatchBanner(act) {
        if (!act || act.status !== 'active') {
            activeBanner.classList.add('hidden');
            activeBanner.innerHTML = '';
            return;
        }
        const modeMap = { ranked: '🏆 Ranked', casual: '⚔️ Casual', private: '🔑 Privada' };
        activeBanner.classList.remove('hidden');
        activeBanner.innerHTML = `
            <div>
                <strong style="color:#fde68a;font-size:14.5px;">
                    ⚡ Tienes una partida en curso (${esc(modeMap[act.match_type] || act.match_type)} vs ${esc(act.rival_username || 'Rival')})
                </strong>
                <div style="font-size:12px;color:var(--text-main);">
                    ${act.is_disconnected
                        ? `⚠️ Desconectado de la sala — Tiempo límite para reconectar: ${formatDuration(act.reconnect_remaining ?? 120)}.`
                        : 'Solo puedes estar jugando en una partida a la vez. Finalízala o vuelve a la sala para continuar.'}
                </div>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <button type="button" id="ab-reconnect-btn" class="btn btn-primary btn-sm">⚡ Reconectar a la Partida</button>
                <button type="button" id="ab-surrender-btn" class="btn btn-danger btn-sm">🏳️ Rendirse</button>
                <button type="button" id="ab-abandon-btn" class="btn btn-sm" style="border-color:rgba(239,68,68,0.5);color:#fca5a5;">🚪 Abandonar</button>
            </div>
        `;
        activeBanner.querySelector('#ab-reconnect-btn')?.addEventListener('click', () => callbacks.onEnterMatch(act.id));
        activeBanner.querySelector('#ab-surrender-btn')?.addEventListener('click', async () => {
            if (!window.confirm('¿Seguro que deseas rendirte en la partida en curso?')) return;
            try {
                await apiPost('api/match.php', 'act', { match_id: act.id, move: 'surrender' });
                showToast('Partida finalizada por rendición.', 'info');
                await refreshUserAndLobby();
            } catch (err) {
                showToast(err.message, 'error');
                await refreshUserAndLobby();
            }
        });
        activeBanner.querySelector('#ab-abandon-btn')?.addEventListener('click', async () => {
            if (!window.confirm('⚠️ Abandonar suma 1 falta a tu historial de abandonos y puede bloquearte de jugar Ranked. ¿Confirmas abandonar?')) return;
            try {
                await apiPost('api/match.php', 'act', { match_id: act.id, move: 'abandon' });
                showToast('Has abandonado la partida en curso.', 'error');
                await refreshUserAndLobby();
            } catch (err) {
                showToast(err.message, 'error');
                await refreshUserAndLobby();
            }
        });
    }

    renderActiveMatchBanner(userState.active_match);

    async function loadValidDecks() {
        const res = await apiGet('api/decks.php', { action: 'list' });
        const validDecks = (res.decks || []).filter((d) => d.is_valid);
        deckSel.innerHTML = '';
        if (!validDecks.length) {
            const opt = document.createElement('option');
            opt.value = '0';
            opt.textContent = '⚠️ No tienes mazos completos de 50 cartas aún';
            deckSel.appendChild(opt);
            return;
        }
        validDecks.forEach((d) => {
            const opt = document.createElement('option');
            opt.value = String(d.id);
            opt.textContent = `✅ ${d.name} (${d.primary_color} · 50+${d.egg_count})`;
            deckSel.appendChild(opt);
        });
    }

    function getSelectedDeckId() {
        const id = Number(deckSel.value);
        if (!id) {
            showToast('Crea o selecciona primero un mazo legal de 50 cartas.', 'error');
            return 0;
        }
        return id;
    }

    function handleStartMatchError(err) {
        if (err?.code === 'ACTIVE_MATCH_EXISTS' && err?.data?.active_match) {
            renderActiveMatchBanner(err.data.active_match);
            openActiveMatchPromptModal(err.data.active_match, {
                onReconnect: () => callbacks.onEnterMatch(err.data.active_match.id),
                onResolved: refreshUserAndLobby,
            });
            return;
        }
        if (err?.code === 'RANKED_LOCKED') {
            showToast(err.message, 'error', 5200);
            refreshUserAndLobby();
            return;
        }
        showToast(err.message || 'No se pudo iniciar la partida.', 'error');
    }

    function renderWaitingBanner(state) {
        if (state.matched && state.match_id) {
            if (activelySearching) {
                stopLobbyPolling();
                callbacks.onEnterMatch(state.match_id);
                return;
            }
            if (state.active_match) {
                renderActiveMatchBanner(state.active_match);
            }
            banner.classList.add('hidden');
            return;
        }

        if (state.waiting_private && state.room_code) {
            activelySearching = true;
            banner.classList.remove('hidden');
            banner.innerHTML = `
                <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;">
                    <div class="spinner" style="width:26px;height:26px;"></div>
                    <div>
                        <strong>Sala Privada Creada — Esperando Rival...</strong>
                        <div style="font-size:12px;color:var(--text-muted);">Comparte este código con tu oponente para iniciar de inmediato:</div>
                    </div>
                    <span class="room-code-display">${esc(state.room_code)}</span>
                    <button type="button" id="copy-room-btn" class="btn btn-sm">📋 Copiar Código</button>
                </div>
                <button type="button" id="cancel-wait-btn" class="btn btn-danger btn-sm">Cancelar Sala</button>
            `;
            banner.querySelector('#copy-room-btn')?.addEventListener('click', () => {
                navigator.clipboard?.writeText(state.room_code);
                showToast(`Código ${state.room_code} copiado.`, 'success');
            });
            banner.querySelector('#cancel-wait-btn')?.addEventListener('click', async () => {
                activelySearching = false;
                await apiPost('api/lobby.php', 'leave_queue');
                banner.classList.add('hidden');
                stopLobbyPolling();
            });
            ensurePolling();
            return;
        }

        if (state.in_queue) {
            activelySearching = true;
            banner.classList.remove('hidden');
            const modeTxt = state.queue_type === 'ranked' ? '🏆 Ranked' : '⚔️ Casual';
            banner.innerHTML = `
                <div style="display:flex;align-items:center;gap:14px;">
                    <div class="spinner" style="width:26px;height:26px;"></div>
                    <div>
                        <strong>Buscando Oponente en cola ${modeTxt}...</strong>
                        <div style="font-size:12px;color:var(--text-muted);">
                            Tiempo en espera: ${formatDuration(state.waited_seconds || 0)} · Jugadores buscando: ${state.players_in_queue || 1}
                        </div>
                    </div>
                </div>
                <button type="button" id="cancel-queue-btn" class="btn btn-danger btn-sm">Salir de la Cola</button>
            `;
            banner.querySelector('#cancel-queue-btn')?.addEventListener('click', async () => {
                activelySearching = false;
                await apiPost('api/lobby.php', 'leave_queue');
                banner.classList.add('hidden');
                stopLobbyPolling();
            });
            ensurePolling();
            return;
        }

        activelySearching = false;
        banner.classList.add('hidden');
    }

    function ensurePolling() {
        if (lobbyPollTimer) return;
        lobbyPollTimer = setInterval(async () => {
            try {
                const st = await apiGet('api/lobby.php', { action: 'status' });
                renderWaitingBanner(st);
            } catch (_) {}
        }, 1500);
    }

    root.querySelector('#lobby-go-decks-btn')?.addEventListener('click', () => callbacks.onNavigate('decks'));
    root.querySelector('#lobby-go-shop-btn')?.addEventListener('click', () => callbacks.onNavigate('shop'));

    root.querySelector('#btn-play-casual')?.addEventListener('click', async () => {
        const deckId = getSelectedDeckId();
        if (!deckId) return;
        try {
            activelySearching = true;
            const res = await apiPost('api/lobby.php', 'join_queue', { deck_id: deckId, queue_type: 'casual' });
            renderWaitingBanner(res);
        } catch (err) {
            activelySearching = false;
            handleStartMatchError(err);
        }
    });

    root.querySelector('#btn-play-ranked')?.addEventListener('click', async () => {
        const deckId = getSelectedDeckId();
        if (!deckId) return;
        try {
            activelySearching = true;
            const res = await apiPost('api/lobby.php', 'join_queue', { deck_id: deckId, queue_type: 'ranked' });
            renderWaitingBanner(res);
        } catch (err) {
            activelySearching = false;
            handleStartMatchError(err);
        }
    });

    root.querySelector('#btn-create-private')?.addEventListener('click', async () => {
        const deckId = getSelectedDeckId();
        if (!deckId) return;
        try {
            activelySearching = true;
            const res = await apiPost('api/lobby.php', 'create_private', { deck_id: deckId });
            renderWaitingBanner(res);
        } catch (err) {
            activelySearching = false;
            handleStartMatchError(err);
        }
    });

    root.querySelector('#btn-join-private')?.addEventListener('click', async () => {
        const deckId = getSelectedDeckId();
        if (!deckId) return;
        const code = root.querySelector('#private-code-input').value.trim().toUpperCase();
        if (!code) {
            showToast('Introduce el código de 6 caracteres de la sala.', 'error');
            return;
        }
        try {
            activelySearching = true;
            const res = await apiPost('api/lobby.php', 'join_private', { deck_id: deckId, room_code: code });
            renderWaitingBanner(res);
        } catch (err) {
            activelySearching = false;
            handleStartMatchError(err);
        }
    });

    await loadValidDecks();

    function formatPlayerWithMmrHtml(p, isRanked, showDelta = false) {
        const uBtn = `<button type="button" class="rival-link" data-prof-uid="${p.id}">${esc(p.username)}</button>`;
        if (!isRanked) return uBtn;
        const tCol = p.rank_tier?.color || '#10b981';
        const tName = p.rank_tier?.name || 'Rookie';
        let deltaStr = '';
        if (showDelta && p.mmr_delta !== undefined) {
            const d = Number(p.mmr_delta) || 0;
            const dCol = d > 0 ? '#4ade80' : (d < 0 ? '#f87171' : 'var(--text-muted)');
            deltaStr = ` <span style="color:${dCol};font-weight:800;font-size:11px;">(${d >= 0 ? '+' : ''}${d})</span>`;
        }
        return `${uBtn} <span class="mmr-div-badge" style="color:${esc(tCol)};" title="División: ${esc(tName)}">${p.mmr} MMR</span>${deltaStr}`;
    }

    function formatStatusBadgeHtml(st) {
        const map = {
            win: { txt: 'Victoria', cls: 'res-win' },
            loss: { txt: 'Derrota', cls: 'res-loss' },
            draw: { txt: 'Empate', cls: 'res-draw' },
            abandon: { txt: 'Abandono', cls: 'res-abandon' },
            no_penalty: { txt: 'Sin Penal.', cls: 'res-nocontest' },
        };
        const m = map[st] || map.loss;
        return `<span class="res-chip ${m.cls}" style="font-size:10px;padding:1px 6px;">${m.txt}</span>`;
    }

    async function loadLobbyDashboard() {
        try {
            const dash = await apiGet('api/lobby.php', { action: 'dashboard' });
            const elOnline = root.querySelector('#kpi-online-players');
            const elCas = root.querySelector('#kpi-casual-active');
            const elRnk = root.querySelector('#kpi-ranked-active');
            const liveBox = root.querySelector('#lobby-live-matches-list');
            const recTbody = root.querySelector('#lobby-recent-matches-tbody');
            if (!elOnline || !liveBox || !recTbody) return;

            elOnline.textContent = String(dash.online_players ?? 1);
            elCas.textContent = String(dash.active_counts?.casual ?? 0);
            elRnk.textContent = String(dash.active_counts?.ranked ?? 0);
            const subCas = root.querySelector('#kpi-casual-finished-sub');
            const subRnk = root.querySelector('#kpi-ranked-finished-sub');
            if (subCas) subCas.textContent = `En curso · ${dash.finished_counts?.casual ?? 0} finalizadas`;
            if (subRnk) subRnk.textContent = `En curso · ${dash.finished_counts?.ranked ?? 0} finalizadas`;

            if (!dash.active_matches?.length) {
                liveBox.innerHTML = `<div class="stat-card" style="text-align:center;color:var(--text-muted);font-size:12.5px;">No hay partidas Casual ni Ranked en curso en este instante.</div>`;
            } else {
                liveBox.innerHTML = dash.active_matches.map((m) => {
                    const isRnk = m.match_type === 'ranked';
                    const modeTag = isRnk
                        ? `<span class="mode-badge" style="background:rgba(250,204,21,0.18);color:var(--accent-gold);">🏆 Ranked</span>`
                        : `<span class="mode-badge">⚔️ Casual</span>`;
                    return `
                        <div class="live-match-item">
                            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                                ${modeTag}
                                <span style="font-size:11.5px;color:var(--text-muted);">Turno ${m.turn_number} · ⏱️ ${formatDuration(m.elapsed_seconds)}</span>
                            </div>
                            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:13px;">
                                <div>${formatPlayerWithMmrHtml(m.p1, isRnk, false)}</div>
                                <span style="font-weight:900;color:var(--text-muted);font-size:11px;">VS</span>
                                <div>${formatPlayerWithMmrHtml(m.p2, isRnk, false)}</div>
                            </div>
                        </div>
                    `;
                }).join('');
            }

            if (!dash.recent_matches?.length) {
                recTbody.innerHTML = `<tr><td colspan="4" style="text-align:center;color:var(--text-muted);padding:18px;">Aún no hay partidas Casual o Ranked finalizadas.</td></tr>`;
            } else {
                recTbody.innerHTML = dash.recent_matches.map((r) => {
                    const isRnk = r.match_type === 'ranked';
                    const modeTxt = isRnk
                        ? `<span style="color:var(--accent-gold);font-weight:800;">🏆 Ranked</span>`
                        : `<span style="color:var(--accent-cyan);font-weight:700;">⚔️ Casual</span>`;
                    return `
                        <tr>
                            <td>${modeTxt}</td>
                            <td>
                                <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
                                    ${formatStatusBadgeHtml(r.p1.status)}
                                    ${formatPlayerWithMmrHtml(r.p1, isRnk, true)}
                                </div>
                            </td>
                            <td>
                                <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
                                    ${formatStatusBadgeHtml(r.p2.status)}
                                    ${formatPlayerWithMmrHtml(r.p2, isRnk, true)}
                                </div>
                            </td>
                            <td style="white-space:nowrap;font-weight:700;">⏱️ ${formatDuration(r.duration_seconds)}</td>
                        </tr>
                    `;
                }).join('');
            }

            root.querySelectorAll('[data-prof-uid]').forEach((b) => {
                b.addEventListener('click', () => {
                    const uid = Number(b.dataset.profUid);
                    if (uid > 0) openRivalProfileModal(uid);
                });
            });
        } catch (_) {}
    }

    root.querySelector('#lobby-refresh-dash-btn')?.addEventListener('click', loadLobbyDashboard);

    try {
        const [initialStatus] = await Promise.all([
            apiGet('api/lobby.php', { action: 'status' }),
            loadLobbyDashboard(),
        ]);
        renderWaitingBanner(initialStatus);
    } catch (_) {}

    lobbyDashboardTimer = setInterval(loadLobbyDashboard, 8000);
}
