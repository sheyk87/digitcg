import {
    apiGet,
    apiPost,
    closeModal,
    esc,
    formatDuration,
    hideContextMenu,
    openModal,
    playCue,
    sendKeepalivePost,
    showContextMenu,
    showToast,
} from './api.js';
import {
    CARD_BACK_URL,
    createCardBackElement,
    createCardElement,
    EGG_BACK_URL,
    formatEffectHtml,
    openCardInspector,
} from './cards-ui.js';
import { openRivalProfileModal } from './profile.js';
import { openRulesPdfModal } from './rules.js';

let syncInterval = null;
let clockInterval = null;
let activeMatchId = null;
let currentSnapshotRef = null;
let pageHideHandler = null;
let cachedOfficialTokens = null;

export function hasActiveOngoingMatch() {
    return Boolean(activeMatchId && currentSnapshotRef && currentSnapshotRef.status === 'active');
}

export function getActiveOngoingMatchSnapshot() {
    return currentSnapshotRef;
}

export function notifyLeavingActiveMatchRoom() {
    if (activeMatchId && currentSnapshotRef && currentSnapshotRef.status === 'active') {
        sendKeepalivePost('api/match.php', 'disconnect', {
            match_id: activeMatchId,
            cause: 'tab_leave',
        });
    }
    try {
        sessionStorage.removeItem('digitcg_in_match');
    } catch (_) {}
}

export function destroySandboxSession() {
    if (pageHideHandler) {
        window.removeEventListener('pagehide', pageHideHandler);
        pageHideHandler = null;
    }
    activeMatchId = null;
    currentSnapshotRef = null;
    if (syncInterval) {
        clearInterval(syncInterval);
        syncInterval = null;
    }
    if (clockInterval) {
        clearInterval(clockInterval);
        clockInterval = null;
    }
    hideContextMenu();
}

export async function renderSandboxMatchView(root, matchId, callbacks) {
    destroySandboxSession();
    activeMatchId = Number(matchId);

    let snapshot = null;
    let lastEventId = 0;
    let lastChatId = 0;
    let serverOffsetMs = 0;
    let activeSidebarTab = 'log'; // 'log' | 'chat' | 'menu'
    let syncInFlight = false;
    let warnedTenSec = false;
    let resultOverlayDismissed = false;
    let resultSoundPlayed = false;

    try {
        sessionStorage.setItem('digitcg_in_match', String(activeMatchId));
    } catch (_) {}

    pageHideHandler = () => {
        if (activeMatchId && snapshot && snapshot.status === 'active') {
            sendKeepalivePost('api/match.php', 'disconnect', {
                match_id: activeMatchId,
                cause: 'tab_leave',
            });
        }
    };
    window.addEventListener('pagehide', pageHideHandler);

    root.innerHTML = `
        <div class="sandbox-wrapper" id="sandbox-wrapper">
            <svg class="combat-svg-overlay" id="combat-svg">
                <defs>
                    <marker id="arrowhead-red" markerWidth="10" markerHeight="8" refX="8" refY="4" orient="auto">
                        <polygon points="0 0, 10 4, 0 8" fill="#ef4444"></polygon>
                    </marker>
                    <marker id="arrowhead-gold" markerWidth="10" markerHeight="8" refX="8" refY="4" orient="auto">
                        <polygon points="0 0, 10 4, 0 8" fill="#facc15"></polygon>
                    </marker>
                </defs>
            </svg>

            <!-- Cartel Central de Victoria / Derrota / Empate / Sin Penalización -->
            <div id="match-result-overlay" class="match-result-overlay hidden"></div>

            <!-- Columna Principal del Tapete -->
            <div class="playmat-column" id="playmat-col">
                <div id="rival-disconnect-banner" class="rival-disconnect-banner hidden"></div>
                <div id="rival-hud" class="player-hud-bar"></div>
                <div id="rival-hand" class="rival-hand-strip"></div>
                <div id="rival-mat" class="half-mat"></div>

                <!-- Franja Dinámica de Preparación / Revelaciones / Combate / Propuestas -->
                <div id="shared-banner" class="shared-event-banner hidden"></div>

                <!-- Control Central: Memory Gauge + Fases + Contador Regresivo de 02:00 -->
                <div class="center-control-strip">
                    <div id="memory-gauge" class="memory-gauge-row" title="Haz clic en cualquier casilla para fijar la Memoria"></div>
                    <div class="phase-and-timer-row">
                        <div id="phase-controls" class="phase-pills"></div>
                        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                            <button type="button" id="btn-unsuspend-all" class="btn btn-sm" title="Enderezar todas mis cartas">🔄 Activar Todo</button>
                            <button type="button" id="btn-spawn-token" class="btn btn-sm" title="Buscar e invocar Tokens oficiales en el campo">✨ Tokens</button>
                            <button type="button" id="btn-open-rules-match" class="btn btn-sm" title="Consultar PDFs de Reglas Oficiales">📜 Reglas</button>
                            <button type="button" id="btn-roll-die" class="btn btn-sm" title="Lanzar dado 1d6">🎲</button>
                            <button type="button" id="btn-flip-coin" class="btn btn-sm" title="Lanzar moneda">🪙</button>
                            <div id="turn-timer-box" class="turn-timer-box" title="Tiempo restante del turno actual (máx. 02:00)">
                                <span>⏱️</span>
                                <span id="turn-timer-text">02:00</span>
                            </div>
                        </div>
                    </div>
                </div>

                <div id="my-mat" class="half-mat"></div>
                <div id="my-hud" class="player-hud-bar"></div>
                <div id="my-hand" class="my-hand-dock"></div>
            </div>

            <!-- Barra Lateral Derecha: Vista Previa + Historial de Batalla + Chat + Menú -->
            <aside class="sandbox-sidebar">
                <div id="sidebar-card-preview" class="sidebar-preview-pane">
                    <div style="color:var(--text-muted);font-size:12px;">Pasa el cursor o haz clic derecho sobre cualquier carta visible para leer sus efectos aquí.</div>
                </div>

                <div class="sidebar-tabs">
                    <button type="button" class="sidebar-tab-btn active" data-stab="log">📜 Historial</button>
                    <button type="button" class="sidebar-tab-btn" data-stab="chat">💬 Chat <span id="chat-unread-dot" class="hidden" style="color:var(--accent-gold);">●</span></button>
                    <button type="button" class="sidebar-tab-btn" data-stab="menu">⚙️ Partida</button>
                </div>

                <div id="sidebar-log-pane" class="sidebar-pane-content"></div>

                <div id="sidebar-chat-pane" class="sidebar-pane-content hidden" style="padding-bottom:4px;"></div>
                <div id="sidebar-chat-controls" class="hidden">
                    <div class="chat-quick-bar">
                        <button type="button" class="btn btn-sm" data-qchat="¡Buena suerte!">¡GL!</button>
                        <button type="button" class="btn btn-sm" data-qchat="¿Algún Counter o Blocker?">¿Respuesta?</button>
                        <button type="button" class="btn btn-sm" data-qchat="Sin respuesta, continúa.">Continúa 👍</button>
                        <button type="button" class="btn btn-sm" data-qchat="Pensando jugada...">Pensando...</button>
                        <button type="button" class="btn btn-sm" data-qchat="¡Buena partida! GG">¡GG!</button>
                    </div>
                    <form id="chat-form" class="chat-input-row">
                        <input type="text" id="chat-input" maxlength="240" placeholder="Escribe al rival...">
                        <button type="submit" class="btn btn-primary btn-sm">Enviar</button>
                    </form>
                </div>

                <div id="sidebar-menu-pane" class="sidebar-pane-content hidden">
                    <div class="stat-card" style="display:flex;flex-direction:column;gap:8px;">
                        <strong>Control de Mesa y Resultado</strong>
                        <p style="margin:0;font-size:12px;color:var(--text-muted);">
                            Puedes rendirte sin penalización de conducta, reclamar victoria/empate para que el rival confirme, o salir sin penalización si tu rival abandonó la sala.
                        </p>
                        <button type="button" id="btn-claim-win" class="btn btn-success btn-sm">🏆 Reclamar Victoria de Mesa</button>
                        <button type="button" id="btn-offer-draw" class="btn btn-warning btn-sm">🤝 Proponer Empate</button>
                        <button type="button" id="btn-surrender" class="btn btn-danger btn-sm">🏳️ Rendirse</button>
                        <button type="button" id="btn-leave-no-penalty-menu" class="btn btn-primary btn-sm hidden">🚪 Salir Sin Penalización (Rival Ausente)</button>
                        <button type="button" id="btn-abandon-match" class="btn btn-sm" style="border-color:rgba(239,68,68,0.5);color:#fca5a5;">🚪 Abandonar Sala (Penaliza Ranked)</button>
                    </div>
                    <div class="stat-card" style="display:flex;flex-direction:column;gap:8px;margin-top:8px;">
                        <strong>Reglas y Preferencias</strong>
                        <button type="button" id="btn-sandbox-rules" class="btn btn-sm">📜 Consultar Reglas Oficiales (PDF)</button>
                        <button type="button" id="btn-sandbox-settings" class="btn btn-sm">⚙️ Abrir Opciones (Rareza / Sonido)</button>
                        <button type="button" id="btn-back-lobby-finished" class="btn btn-primary btn-sm hidden">🏠 Volver al Lobby</button>
                    </div>
                </div>
            </aside>
        </div>
    `;

    const previewPane = root.querySelector('#sidebar-card-preview');
    const logPane = root.querySelector('#sidebar-log-pane');
    const chatPane = root.querySelector('#sidebar-chat-pane');
    const chatControls = root.querySelector('#sidebar-chat-controls');
    const menuPane = root.querySelector('#sidebar-menu-pane');
    const unreadDot = root.querySelector('#chat-unread-dot');
    const timerBox = root.querySelector('#turn-timer-box');
    const timerText = root.querySelector('#turn-timer-text');

    function setPreviewCard(card) {
        if (!card) return;
        previewPane.innerHTML = '';

        const header = document.createElement('div');
        header.className = 'preview-top-header';

        const mini = createCardElement(card, {
            showRarityTag: false,
            onClick: () => openCardInspector(card),
        });

        const chips = [];
        if (card.type) chips.push(card.type);
        if (card.color) chips.push(card.color2 ? `${card.color}/${card.color2}` : card.color);
        if (card.level != null) chips.push(`Lv.${card.level}`);
        if (card.dp != null) chips.push(`${card.dp} DP`);
        if (card.play_cost != null) chips.push(`Play ${card.play_cost}`);
        if (card.evolution_cost != null) {
            chips.push(`Evo ${card.evolution_cost}${card.evolution_level ? ' (Lv.' + card.evolution_level + ')' : ''}`);
        }
        if (card.stage) chips.push(card.stage);

        const traits = Array.isArray(card.digi_types) && card.digi_types.length
            ? card.digi_types.join(' / ')
            : '';

        const metaCol = document.createElement('div');
        metaCol.className = 'preview-meta-col';
        metaCol.innerHTML = `
            <div class="preview-card-code">${esc(card.card_number)}</div>
            <div class="preview-card-title">${esc(card.name)}</div>
            <div class="preview-stat-chips">
                ${chips.map((ch) => `<span class="preview-stat-chip">${esc(ch)}</span>`).join('')}
            </div>
            ${traits ? `<div style="font-size:11.5px;color:var(--text-muted);">${esc(traits)}</div>` : ''}
            <div>
                <button type="button" class="btn btn-sm" id="prev-open-full-btn" style="padding:3px 8px;font-size:11px;margin-top:2px;">🔍 Ampliar Carta</button>
            </div>
        `;
        metaCol.querySelector('#prev-open-full-btn')?.addEventListener('click', () => openCardInspector(card));
        header.append(mini, metaCol);

        const effectsBody = document.createElement('div');
        effectsBody.className = 'preview-effects-body';
        effectsBody.innerHTML = `
            <div class="preview-effect-block">
                <div class="preview-effect-label">Efecto Principal</div>
                <div>${formatEffectHtml(card.main_effect)}</div>
            </div>
            ${card.source_effect ? `
            <div class="preview-effect-block ess">
                <div class="preview-effect-label">Heredado / Seguridad (ESS / Sec)</div>
                <div>${formatEffectHtml(card.source_effect)}</div>
            </div>` : ''}
            ${card.alt_effect ? `
            <div class="preview-effect-block">
                <div class="preview-effect-label">Requisitos / Efecto Alternativo</div>
                <div>${formatEffectHtml(card.alt_effect)}</div>
            </div>` : ''}
            ${card.xros_req ? `
            <div class="preview-effect-block">
                <div class="preview-effect-label">DigiXros / Ensamblaje</div>
                <div>${formatEffectHtml(card.xros_req)}</div>
            </div>` : ''}
            ${card.link_requirements ? `
            <div class="preview-effect-block">
                <div class="preview-effect-label">Link ${card.link_dp ? '(+' + esc(card.link_dp) + ' DP)' : ''}</div>
                <div>${formatEffectHtml(card.link_requirements)}</div>
            </div>` : ''}
        `;

        previewPane.append(header, effectsBody);
    }

    // Pestañas laterales
    root.querySelectorAll('[data-stab]').forEach((btn) => {
        btn.addEventListener('click', () => {
            activeSidebarTab = btn.dataset.stab;
            root.querySelectorAll('[data-stab]').forEach((b) => b.classList.toggle('active', b === btn));
            logPane.classList.toggle('hidden', activeSidebarTab !== 'log');
            chatPane.classList.toggle('hidden', activeSidebarTab !== 'chat');
            chatControls.classList.toggle('hidden', activeSidebarTab !== 'chat');
            menuPane.classList.toggle('hidden', activeSidebarTab !== 'menu');
            if (activeSidebarTab === 'chat') {
                unreadDot.classList.add('hidden');
                chatPane.scrollTop = chatPane.scrollHeight;
            }
        });
    });

    async function sendAction(move, params = {}) {
        if (!activeMatchId) return null;
        try {
            const res = await apiPost('api/match.php', 'act', {
                match_id: activeMatchId,
                move,
                params,
                since_event: lastEventId,
            });
            playCue(move === 'declare_attack' ? 'attack' : 'click');
            applyIncomingData(res.snapshot, res.events || [], []);
            if (res.private_view) {
                openPrivateZoneModal(res.private_view);
            }
            return res;
        } catch (err) {
            showToast(err.message, 'error');
            return null;
        }
    }

    function appendEvents(events) {
        if (!events || !events.length) return;
        events.forEach((ev) => {
            const id = Number(ev.id);
            if (id <= lastEventId) return;
            lastEventId = id;

            const actor = Number(ev.actor_slot);
            let cls = 'system';
            if (snapshot && actor > 0) {
                cls = actor === snapshot.viewer_slot ? 'mine' : 'rival';
            }

            if (snapshot && actor === snapshot.rival_slot && ev.event_type === 'declare_attack') {
                playCue('attack');
            }

            const item = document.createElement('div');
            item.className = `battle-log-entry ${cls}`;
            item.textContent = ev.message;
            logPane.appendChild(item);
        });
        logPane.scrollTop = logPane.scrollHeight;
    }

    function appendChat(messages) {
        if (!messages || !messages.length) return;
        let added = false;
        messages.forEach((m) => {
            const id = Number(m.id);
            if (id <= lastChatId) return;
            lastChatId = id;
            added = true;

            const row = document.createElement('div');
            row.className = 'chat-msg-item';
            const author = document.createElement('button');
            author.type = 'button';
            author.className = 'rival-link';
            author.style.color = (snapshot && Number(m.user_id) === snapshot.me.user.id)
                ? 'var(--accent-cyan)'
                : 'var(--accent-amber)';
            author.textContent = m.username;
            author.addEventListener('click', () => openRivalProfileModal(Number(m.user_id)));
            const sep = document.createElement('span');
            sep.textContent = ': ';
            const txt = document.createElement('span');
            txt.textContent = m.message;
            row.append(author, sep, txt);
            chatPane.appendChild(row);
        });
        if (added) {
            if (activeSidebarTab !== 'chat') {
                unreadDot.classList.remove('hidden');
            }
            chatPane.scrollTop = chatPane.scrollHeight;
        }
    }

    // =========================================================================
    // MODALES AUXILIARES DEL SANDBOX (BÚSQUEDA PRIVADA, TRASH, FUENTES, CONTADORES)
    // =========================================================================
    function getMyTargetsList() {
        if (!snapshot) return [];
        const targets = [];
        if (snapshot.me.breeding && !snapshot.me.breeding.top?.is_token) {
            targets.push({
                uid: snapshot.me.breeding.uid,
                label: `[Breeding] ${snapshot.me.breeding.top.card?.name || 'Digimon'}`,
            });
        }
        snapshot.me.battle.forEach((st) => {
            if (st.top?.is_token || st.top?.card?.is_token) return;
            targets.push({
                uid: st.uid,
                label: `[Campo] ${st.top.card?.name || 'Carta'} (${st.top.card?.card_number || ''})`,
            });
        });
        return targets;
    }

    function buildMoveMenuItemsForOwnedCard(instId, cardObj, originZone) {
        const items = [];
        const myTargets = getMyTargetsList();

        if (cardObj?.type !== 'Digi-Egg') {
            items.push({
                label: '▶ Jugar al Battle Area',
                onClick: () => sendAction('move_card', { instance_id: instId, to: 'battle' }),
            });
            items.push({
                label: '▶ Jugar Suspendido (Girado) al Battle Area',
                onClick: () => sendAction('move_card', { instance_id: instId, to: 'battle', suspended: true }),
            });
        }

        if (!snapshot.me.breeding) {
            items.push({
                label: '🥚 Colocar en Breeding Area',
                onClick: () => sendAction('move_card', { instance_id: instId, to: 'breeding' }),
            });
        }

        if (myTargets.length > 0 && cardObj?.type !== 'Digi-Egg') {
            items.push({ divider: true });
            myTargets.forEach((t) => {
                items.push({
                    label: `🧬 Digievolucionar (+Robar 1) → ${t.label}`,
                    onClick: () => sendAction('move_card', { instance_id: instId, to: 'digivolve', target_uid: t.uid, draw_bonus: true }),
                });
                items.push({
                    label: `🧬 Digievolucionar (sin robar) → ${t.label}`,
                    onClick: () => sendAction('move_card', { instance_id: instId, to: 'digivolve', target_uid: t.uid, draw_bonus: false }),
                });
                items.push({
                    label: `📥 Poner como Fuente Debajo → ${t.label}`,
                    onClick: () => sendAction('move_card', { instance_id: instId, to: 'source_bottom', target_uid: t.uid }),
                });
            });
        }

        items.push({ divider: true });
        if (originZone !== 'hand' && cardObj?.type !== 'Digi-Egg') {
            items.push({
                label: '✋ Añadir a mi Mano',
                onClick: () => sendAction('move_card', { instance_id: instId, to: 'hand' }),
            });
        }
        if (originZone === 'hand') {
            items.push({
                label: '👁️ Mostrar / Ocultar en Mano al Rival',
                onClick: () => sendAction('toggle_hand_reveal', { instance_id: instId }),
            });
        }
        if (originZone !== 'revealed') {
            items.push({
                label: '📢 Mostrar en Zona de Revelación',
                onClick: () => sendAction('move_card', { instance_id: instId, to: 'revealed' }),
            });
        }
        if (cardObj?.type !== 'Digi-Egg') {
            items.push({
                label: '🛡️ Poner al Tope de Seguridad (Boca Abajo)',
                onClick: () => sendAction('move_card', { instance_id: instId, to: 'security_top', face_up: false }),
            });
            items.push({
                label: '🛡️ Poner al Fondo de Seguridad (Boca Abajo)',
                onClick: () => sendAction('move_card', { instance_id: instId, to: 'security_bottom', face_up: false }),
            });
            items.push({
                label: '🛡️ Poner en Seguridad (Boca Arriba)',
                onClick: () => sendAction('move_card', { instance_id: instId, to: 'security_top', face_up: true }),
            });
            items.push({
                label: '📚 Poner al Tope del Mazo',
                onClick: () => sendAction('move_card', { instance_id: instId, to: 'deck_top' }),
            });
            items.push({
                label: '📚 Poner al Fondo del Mazo',
                onClick: () => sendAction('move_card', { instance_id: instId, to: 'deck_bottom' }),
            });
        } else {
            items.push({
                label: '🥚 Devolver al Fondo del Digi-Egg Deck',
                onClick: () => sendAction('move_card', { instance_id: instId, to: 'egg_bottom' }),
            });
        }
        if (originZone !== 'trash') {
            items.push({
                label: '🗑️ Enviar al Trash',
                onClick: () => sendAction('move_card', { instance_id: instId, to: 'trash' }),
            });
        }
        items.push({
            label: '🔍 Inspeccionar Carta Completa',
            onClick: () => openCardInspector(cardObj),
        });

        return items;
    }

    function openPrivateZoneModal(pv) {
        const title = pv.zone === 'security'
            ? '🛡️ Inspección Privada de tu Seguridad'
            : `🔍 Inspección de tu Mazo Principal (${pv.cards.length} cartas)`;

        openModal(title, (body) => {
            body.innerHTML = `
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;flex-wrap:wrap;gap:8px;">
                    <span style="font-size:12.5px;color:var(--text-muted);">Haz clic en cualquier carta para moverla a Mano, Campo, Trash, Revelación o reordenar.</span>
                    <button type="button" id="pv-shuffle-close-btn" class="btn btn-primary btn-sm">
                        🔀 Barajar ${pv.zone === 'security' ? 'Seguridad' : 'Mazo'} y Cerrar
                    </button>
                </div>
                <div id="pv-grid" class="cards-grid compact"></div>
            `;
            const grid = body.querySelector('#pv-grid');
            pv.cards.forEach((entry) => {
                const cell = document.createElement('div');
                cell.style.display = 'flex';
                cell.style.flexDirection = 'column';
                cell.style.gap = '3px';
                const cEl = createCardElement(entry.card, {
                    onClick: (ev) => {
                        ev.stopPropagation();
                        showContextMenu(
                            ev.clientX,
                            ev.clientY,
                            `#${entry.position} · ${entry.card.name}`,
                            buildMoveMenuItemsForOwnedCard(entry.id, entry.card, pv.zone).map((it) => (
                                it.onClick
                                    ? {
                                        ...it,
                                        onClick: async () => {
                                            await it.onClick();
                                            cell.remove();
                                        },
                                    }
                                    : it
                            ))
                        );
                    },
                    onContextMenu: () => openCardInspector(entry.card),
                });
                const lbl = document.createElement('div');
                lbl.style.fontSize = '11px';
                lbl.style.textAlign = 'center';
                lbl.textContent = `Pos #${entry.position}${entry.face_up ? ' (Boca Arriba)' : ''}`;
                cell.append(cEl, lbl);
                grid.appendChild(cell);
            });

            body.querySelector('#pv-shuffle-close-btn').addEventListener('click', async () => {
                await sendAction(pv.zone === 'security' ? 'shuffle_security' : 'shuffle_deck');
                closeModal();
            });
        }, '900px');
    }

    function openTrashModal(isMine) {
        const list = isMine ? snapshot.me.trash : snapshot.rival.trash;
        const ownerName = isMine ? 'Tu Trash' : `Trash de ${snapshot.rival.user.username}`;
        openModal(`🗑️ ${ownerName} (${list.length} cartas)`, (body) => {
            if (!list.length) {
                body.innerHTML = `<p style="color:var(--text-muted);text-align:center;">El Trash está vacío.</p>`;
                return;
            }
            const grid = document.createElement('div');
            grid.className = 'cards-grid compact';
            list.forEach((item) => {
                const el = createCardElement(item.card, {
                    onClick: (ev) => {
                        ev.stopPropagation();
                        if (!isMine) {
                            openCardInspector(item.card);
                            return;
                        }
                        showContextMenu(
                            ev.clientX,
                            ev.clientY,
                            item.card.name,
                            buildMoveMenuItemsForOwnedCard(item.id, item.card, 'trash').map((it) => (
                                it.onClick
                                    ? {
                                        ...it,
                                        onClick: async () => {
                                            await it.onClick();
                                            closeModal();
                                        },
                                    }
                                    : it
                            ))
                        );
                    },
                    onContextMenu: () => openCardInspector(item.card),
                });
                grid.appendChild(el);
            });
            body.appendChild(grid);
        }, '880px');
    }

    function openStackSourcesModal(stack, isMine) {
        openModal(`🧬 Pila Completa — ${stack.top.card?.name || 'Digimon'} (${stack.sources.length} fuentes debajo)`, (body) => {
            const allLayers = [
                { role: 'Carta Superior (Activa)', item: stack.top, isTop: true },
                ...[...stack.sources].reverse().map((s, idx) => ({
                    role: `Fuente #${stack.sources.length - idx}`,
                    item: s,
                    isTop: false,
                })),
            ];
            const grid = document.createElement('div');
            grid.className = 'cards-grid compact';
            allLayers.forEach((layer) => {
                const wrap = document.createElement('div');
                wrap.style.display = 'flex';
                wrap.style.flexDirection = 'column';
                wrap.style.gap = '4px';
                const el = createCardElement(layer.item.card, {
                    onClick: (ev) => {
                        ev.stopPropagation();
                        if (!isMine) {
                            openCardInspector(layer.item.card);
                            return;
                        }
                        showContextMenu(
                            ev.clientX,
                            ev.clientY,
                            `${layer.role}: ${layer.item.card?.name}`,
                            buildMoveMenuItemsForOwnedCard(layer.item.id, layer.item.card, 'battle_source').map((it) => (
                                it.onClick
                                    ? {
                                        ...it,
                                        onClick: async () => {
                                            await it.onClick();
                                            closeModal();
                                        },
                                    }
                                    : it
                            ))
                        );
                    },
                    onContextMenu: () => openCardInspector(layer.item.card),
                });
                const cap = document.createElement('div');
                cap.style.fontSize = '11px';
                cap.style.fontWeight = '700';
                cap.style.textAlign = 'center';
                cap.textContent = layer.role;
                wrap.append(el, cap);
                grid.appendChild(wrap);
            });
            body.appendChild(grid);
        }, '840px');
    }

    function openStackCountersModal(stack) {
        openModal(`📊 Modificadores Manuales — ${stack.top.card?.name || 'Digimon'}`, (body) => {
            body.innerHTML = `
                <div class="form-group">
                    <label class="field-label">Modificador de DP (ej. +2000, -3000, 0)</label>
                    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px;">
                        <button type="button" class="btn btn-sm" data-dpadd="-3000">-3000</button>
                        <button type="button" class="btn btn-sm" data-dpadd="-1000">-1000</button>
                        <button type="button" class="btn btn-sm" data-dpset="0">Reset 0</button>
                        <button type="button" class="btn btn-sm" data-dpadd="1000">+1000</button>
                        <button type="button" class="btn btn-sm" data-dpadd="2000">+2000</button>
                        <button type="button" class="btn btn-sm" data-dpadd="3000">+3000</button>
                    </div>
                    <input type="number" id="stk-dp-input" step="1000" value="${stack.dp_mod || 0}">
                </div>
                <div class="form-group">
                    <label class="field-label">Modificador de Security Attack (ej. +1, -1, 0)</label>
                    <input type="number" id="stk-sec-input" min="-5" max="5" value="${stack.sec_mod || 0}">
                </div>
                <div class="form-group">
                    <label class="field-label">Nota / Estado visible en mesa</label>
                    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px;">
                        <button type="button" class="btn btn-sm" data-note="Blocker">＜Blocker＞</button>
                        <button type="button" class="btn btn-sm" data-note="Reboot">＜Reboot＞</button>
                        <button type="button" class="btn btn-sm" data-note="No puede atacar">No ataca</button>
                        <button type="button" class="btn btn-sm" data-note="No se activa">Stun</button>
                        <button type="button" class="btn btn-sm" data-note="">Limpiar</button>
                    </div>
                    <input type="text" id="stk-note-input" maxlength="50" value="${esc(stack.note || '')}" placeholder="Ej. Blocker, +Jamming, Stun...">
                </div>
                <button type="button" id="stk-save-meta" class="btn btn-primary">Aplicar en Mesa</button>
            `;
            const dpIn = body.querySelector('#stk-dp-input');
            const secIn = body.querySelector('#stk-sec-input');
            const noteIn = body.querySelector('#stk-note-input');

            body.querySelectorAll('[data-dpadd]').forEach((b) => {
                b.addEventListener('click', () => {
                    dpIn.value = String((Number(dpIn.value) || 0) + Number(b.dataset.dpadd));
                });
            });
            body.querySelector('[data-dpset]')?.addEventListener('click', () => { dpIn.value = '0'; });
            body.querySelectorAll('[data-note]').forEach((b) => {
                b.addEventListener('click', () => { noteIn.value = b.dataset.note; });
            });

            body.querySelector('#stk-save-meta').addEventListener('click', async () => {
                await sendAction('update_stack', {
                    stack_uid: stack.uid,
                    dp_mod: Number(dpIn.value) || 0,
                    sec_mod: Number(secIn.value) || 0,
                    note: noteIn.value.trim(),
                });
                closeModal();
            });
        }, '520px');
    }

    async function openTokenCreatorModal() {
        if (!cachedOfficialTokens) {
            try {
                const res = await apiGet('api/cards.php', { action: 'tokens' });
                cachedOfficialTokens = res.tokens || [];
            } catch (err) {
                showToast('Error cargando catálogo de Tokens: ' + err.message, 'error');
                return;
            }
        }

        let selectedCode = cachedOfficialTokens[1]?.card_number || cachedOfficialTokens[0]?.card_number || 'TOKEN-02';

        openModal('✨ Invocar Tokens Oficiales en el Campo (1 al 19)', (body) => {
            body.innerHTML = `
                <div style="display:grid;grid-template-columns:1.4fr 1fr 1fr 0.7fr;gap:8px;align-items:end;margin-bottom:10px;">
                    <div>
                        <label class="field-label">🔍 Buscar Token por Nombre, Número o Efecto</label>
                        <input type="text" id="tok-filter-q" placeholder="Ej. Diaboromon, Fujitsumon, Blocker, 17...">
                    </div>
                    <div>
                        <label class="field-label">📍 Campo Destino</label>
                        <select id="tok-target-side">
                            <option value="mine">Mi Battle Area</option>
                            <option value="rival">Battle Area del Rival</option>
                        </select>
                    </div>
                    <div>
                        <label class="field-label">🔄 Estado al Entrar</label>
                        <select id="tok-enter-state">
                            <option value="active">Enderezado (Activo)</option>
                            <option value="suspended">Suspendido (Girado)</option>
                        </select>
                    </div>
                    <div>
                        <label class="field-label">Cantidad</label>
                        <input type="number" id="tok-qty" min="1" max="5" value="1">
                    </div>
                </div>

                <div style="font-size:11.5px;color:var(--text-muted);margin-bottom:4px;">
                    Haz clic izquierdo para seleccionar el Token a invocar · Clic derecho para inspeccionar la carta en grande.
                </div>
                <div id="tok-picker-grid" class="token-picker-grid"></div>

                <div id="tok-custom-box" class="panel hidden" style="background:var(--bg-panel-alt);padding:10px;margin-top:8px;">
                    <div style="font-size:12px;font-weight:800;margin-bottom:6px;color:var(--accent-cyan);">
                        ⚙️ Personalizar Ficha Genérica (01 - Token Card)
                    </div>
                    <div class="filters-grid" style="margin-bottom:0;">
                        <div>
                            <label class="field-label">Nombre</label>
                            <input type="text" id="tok-name" value="Token Digimon" maxlength="40">
                        </div>
                        <div>
                            <label class="field-label">Color</label>
                            <select id="tok-color">
                                <option>White</option><option>Red</option><option>Blue</option><option>Yellow</option><option>Green</option><option>Black</option><option>Purple</option>
                            </select>
                        </div>
                        <div>
                            <label class="field-label">Nivel (opcional)</label>
                            <input type="number" id="tok-lv" min="2" max="7" placeholder="Sin nivel">
                        </div>
                        <div>
                            <label class="field-label">DP</label>
                            <input type="number" id="tok-dp" step="1000" min="0" value="3000">
                        </div>
                    </div>
                </div>

                <div style="display:flex;justify-content:space-between;align-items:center;margin-top:12px;gap:10px;flex-wrap:wrap;">
                    <div id="tok-selected-summary" style="font-size:12.5px;font-weight:700;color:var(--accent-gold);"></div>
                    <button type="button" id="tok-create-confirm" class="btn btn-primary">✨ Invocar en el Campo</button>
                </div>
            `;

            const gridEl = body.querySelector('#tok-picker-grid');
            const filterInp = body.querySelector('#tok-filter-q');
            const customBox = body.querySelector('#tok-custom-box');
            const summaryEl = body.querySelector('#tok-selected-summary');

            function updateSelectedSummary() {
                const tok = cachedOfficialTokens.find((t) => t.card_number === selectedCode) || cachedOfficialTokens[0];
                if (!tok) return;
                customBox.classList.toggle('hidden', tok.card_number !== 'TOKEN-01');
                const dpTxt = tok.dp != null ? ` · ${tok.dp} DP` : '';
                const lvTxt = tok.level != null ? ` · Lv.${tok.level}` : '';
                summaryEl.textContent = `Seleccionado: #${String(tok.token_number).padStart(2, '0')} ${tok.name} (${tok.color}${lvTxt}${dpTxt})`;
            }

            function renderTokensGrid(term = '') {
                const q = term.trim().toLowerCase();
                const list = cachedOfficialTokens.filter((t) => {
                    if (!q) return true;
                    const numStr = String(t.token_number).padStart(2, '0');
                    return (
                        numStr.includes(q) ||
                        String(t.token_number) === q ||
                        t.card_number.toLowerCase().includes(q) ||
                        t.name.toLowerCase().includes(q) ||
                        (t.aliases || '').toLowerCase().includes(q) ||
                        (t.color || '').toLowerCase().includes(q) ||
                        (t.main_effect || '').toLowerCase().includes(q)
                    );
                });

                gridEl.innerHTML = '';
                if (!list.length) {
                    gridEl.innerHTML = `<div style="grid-column:1/-1;text-align:center;color:var(--text-muted);padding:20px;">No se encontraron Tokens con "${esc(term)}".</div>`;
                    return;
                }

                list.forEach((tok) => {
                    const cell = document.createElement('div');
                    cell.className = `token-pick-cell${tok.card_number === selectedCode ? ' selected' : ''}`;
                    const cardEl = createCardElement(tok, {
                        showRarityTag: false,
                        onClick: () => {
                            selectedCode = tok.card_number;
                            renderTokensGrid(filterInp.value);
                            updateSelectedSummary();
                        },
                        onContextMenu: () => openCardInspector(tok),
                    });
                    const title = document.createElement('div');
                    title.style.fontSize = '11px';
                    title.style.fontWeight = '800';
                    title.style.whiteSpace = 'nowrap';
                    title.style.overflow = 'hidden';
                    title.style.textOverflow = 'ellipsis';
                    title.innerHTML = `<span style="color:var(--accent-cyan);">#${String(tok.token_number).padStart(2, '0')}</span> ${esc(tok.name)}`;

                    const sub = document.createElement('div');
                    sub.style.fontSize = '10px';
                    sub.style.color = 'var(--text-muted)';
                    sub.textContent = `${tok.color || 'White'}${tok.dp != null ? ' · ' + tok.dp + ' DP' : ''}`;

                    cell.addEventListener('click', () => {
                        selectedCode = tok.card_number;
                        renderTokensGrid(filterInp.value);
                        updateSelectedSummary();
                    });
                    cell.append(cardEl, title, sub);
                    gridEl.appendChild(cell);
                });
            }

            filterInp.addEventListener('input', () => renderTokensGrid(filterInp.value));
            renderTokensGrid('');
            updateSelectedSummary();

            body.querySelector('#tok-create-confirm').addEventListener('click', async () => {
                const payload = {
                    token_code: selectedCode,
                    target_side: body.querySelector('#tok-target-side').value,
                    suspended: body.querySelector('#tok-enter-state').value === 'suspended',
                    quantity: Number(body.querySelector('#tok-qty').value) || 1,
                };
                if (selectedCode === 'TOKEN-01') {
                    payload.name = body.querySelector('#tok-name').value;
                    payload.color = body.querySelector('#tok-color').value;
                    const lvRaw = body.querySelector('#tok-lv').value.trim();
                    payload.level = lvRaw !== '' ? Number(lvRaw) : null;
                    payload.dp = Number(body.querySelector('#tok-dp').value) || 3000;
                }
                await sendAction('create_token', payload);
                closeModal();
            });
        }, '880px');
    }

    // =========================================================================
    // RENDERIZADO COMPLETO DEL TABLERO Y FLECHAS DE COMBATE
    // =========================================================================
    function renderStackElement(stack, isMine, isBreeding = false) {
        const el = document.createElement('div');
        el.className = `field-stack${stack.suspended ? ' suspended' : ''}`;
        el.dataset.stackUid = stack.uid;
        if (snapshot?.last_action_highlight?.stack_uid === stack.uid) {
            el.classList.add('highlighted');
        }

        // Indicador de fuentes debajo
        if (stack.sources.length > 0) {
            const peek = document.createElement('div');
            peek.className = 'stack-sources-peek';
            stack.sources.slice(-6).forEach(() => {
                const pip = document.createElement('span');
                pip.className = 'source-pip';
                peek.appendChild(pip);
            });
            el.appendChild(peek);
        }

        const topWrap = document.createElement('div');
        topWrap.className = 'stack-top-wrap';
        const cardNode = createCardElement(stack.top.card, {
            showRarityTag: false,
            onClick: (ev) => {
                ev.stopPropagation();
                setPreviewCard(stack.top.card);
                if (!isMine) {
                    const rivalMenu = [
                        { label: '🔍 Inspeccionar Carta', onClick: () => openCardInspector(stack.top.card) },
                        { label: `🧬 Ver Pila de Fuentes (${stack.sources.length})`, onClick: () => openStackSourcesModal(stack, false) },
                    ];
                    showContextMenu(ev.clientX, ev.clientY, stack.top.card?.name || 'Digimon Rival', rivalMenu);
                    return;
                }

                const items = [];
                if (isBreeding) {
                    items.push({ label: '🚀 Promover al Battle Area', onClick: () => sendAction('promote_breeding') });
                } else {
                    items.push({
                        label: stack.suspended ? '🔄 Activar (Enderezar)' : '🔄 Suspender (Girar 90°)',
                        onClick: () => sendAction('toggle_suspend', { stack_uid: stack.uid }),
                    });
                    items.push({
                        label: '⚔️ Atacar → Seguridad / Jugador Rival',
                        onClick: () => sendAction('declare_attack', { attacker_uid: stack.uid, target_type: 'player' }),
                    });
                    snapshot.rival.battle.forEach((rSt) => {
                        if (rSt.zone_kind !== 'tamer' && rSt.zone_kind !== 'delay') {
                            items.push({
                                label: `⚔️ Atacar → ${rSt.top.card?.name || 'Digimon'}`,
                                onClick: () => sendAction('declare_attack', { attacker_uid: stack.uid, target_type: 'digimon', target_uid: rSt.uid }),
                            });
                        }
                    });
                    items.push({
                        label: '⚔️ Atacar Jugador SIN suspender (Overclock/Vortex)',
                        onClick: () => sendAction('declare_attack', { attacker_uid: stack.uid, target_type: 'player', no_suspend: true }),
                    });
                    if (snapshot.combat && snapshot.combat.attacker_slot !== snapshot.viewer_slot) {
                        items.push({
                            label: '🛡️ Declarar ＜Blocker＞ con esta unidad',
                            onClick: () => sendAction('declare_block', { blocker_uid: stack.uid }),
                        });
                    }
                }

                items.push({ divider: true });
                items.push({ label: '📊 Contadores DP / Sec.A / Estado...', onClick: () => openStackCountersModal(stack) });
                items.push({ label: `🧬 Ver / Extraer Fuentes (${stack.sources.length})...`, onClick: () => openStackSourcesModal(stack, true) });
                if (stack.sources.length > 0) {
                    items.push({ label: '⬇️ Aplicar ＜De-Digivolve 1＞', onClick: () => sendAction('de_digivolve', { stack_uid: stack.uid }) });
                }
                items.push({ divider: true });
                items.push({ label: '💥 Eliminar Pila completa al Trash', onClick: () => sendAction('trash_stack', { stack_uid: stack.uid }) });
                items.push({ label: '↩️ Devolver a Mano (fuentes al Trash)', onClick: () => sendAction('bounce_stack', { stack_uid: stack.uid, to: 'hand' }) });
                items.push({ label: '↩️ Devolver al Fondo del Mazo', onClick: () => sendAction('bounce_stack', { stack_uid: stack.uid, to: 'deck_bottom' }) });
                items.push({ label: '🛡️ Enviar a Seguridad (fuentes al Trash)', onClick: () => sendAction('bounce_stack', { stack_uid: stack.uid, to: 'security_top' }) });
                if (!isBreeding && !snapshot.me.breeding) {
                    items.push({ label: '🥚 Mover al Breeding Area', onClick: () => sendAction('move_stack_to_breeding', { stack_uid: stack.uid }) });
                }
                items.push({ label: '🔍 Inspeccionar Carta', onClick: () => openCardInspector(stack.top.card) });

                showContextMenu(ev.clientX, ev.clientY, stack.top.card?.name || 'Unidad', items);
            },
            onContextMenu: () => openCardInspector(stack.top.card),
        });
        cardNode.addEventListener('pointerenter', () => setPreviewCard(stack.top.card));
        topWrap.appendChild(cardNode);
        el.appendChild(topWrap);

        // Chips de DP actual, modificador de Security y cantidad de fuentes
        const badges = document.createElement('div');
        badges.className = 'stack-badges';
        const baseDp = stack.top.card?.dp;
        if (baseDp != null || stack.dp_mod !== 0) {
            const totalDp = Math.max(0, (Number(baseDp) || 0) + (stack.dp_mod || 0));
            const dpChip = document.createElement('span');
            dpChip.className = `stack-chip ${stack.dp_mod > 0 ? 'dp-pos' : (stack.dp_mod < 0 ? 'dp-neg' : '')}`;
            dpChip.textContent = `${totalDp} DP`;
            badges.appendChild(dpChip);
        }
        if (stack.sec_mod !== 0) {
            const sChip = document.createElement('span');
            sChip.className = 'stack-chip sec-mod';
            sChip.textContent = `Sec ${stack.sec_mod > 0 ? '+' : ''}${stack.sec_mod}`;
            badges.appendChild(sChip);
        }
        if (stack.sources.length > 0) {
            const srcChip = document.createElement('span');
            srcChip.className = 'stack-chip src-cnt';
            srcChip.textContent = `🧬${stack.sources.length}`;
            badges.appendChild(srcChip);
        }
        if (stack.note) {
            const nChip = document.createElement('span');
            nChip.className = 'stack-chip';
            nChip.textContent = stack.note;
            badges.appendChild(nChip);
        }
        el.appendChild(badges);

        return el;
    }

    function renderHalfMat(container, sideData, isMine) {
        container.innerHTML = '';

        // Ala Izquierda (2 columnas paralelas sin superposición vertical): Seguridad | Breeding Area
        const leftWing = document.createElement('div');
        leftWing.className = 'mat-wing-pair';

        const secSlot = document.createElement('div');
        secSlot.className = 'mat-zone-slot';
        secSlot.id = isMine ? 'my-security-zone' : 'rival-security-zone';
        secSlot.innerHTML = `
            <div class="zone-label">🛡️ Seg. (${sideData.security_count})</div>
            <div class="security-stack-fan">
                ${sideData.security.slice(0, 6).map((s, idx) => `
                    <div class="sec-bar-card ${s.face_up ? 'face-up' : ''}" title="${s.face_up && s.card ? esc(s.card.name) : `Seguridad #${idx + 1}`}">
                        ${s.face_up && s.card ? esc(s.card.name) : `#${idx + 1}`}
                    </div>
                `).join('')}
                ${sideData.security_count > 6 ? `<div style="font-size:9.5px;color:var(--accent-cyan);font-weight:800;">+${sideData.security_count - 6} más</div>` : ''}
            </div>
        `;
        secSlot.addEventListener('click', (ev) => {
            ev.stopPropagation();
            if (!isMine) {
                const faceUpCards = sideData.security.filter((s) => s.face_up && s.card);
                if (faceUpCards.length) {
                    openCardInspector(faceUpCards[0].card);
                }
                return;
            }
            showContextMenu(ev.clientX, ev.clientY, `Mi Seguridad (${sideData.security_count})`, [
                { label: '🛡️ Realizar Security Check (Revelar Tope)', onClick: () => sendAction('security_check', { from_bottom: false }) },
                { label: '🛡️ Security Check desde el Fondo', onClick: () => sendAction('security_check', { from_bottom: true }) },
                { divider: true },
                { label: '🔍 Mirar mi Seguridad en privado (avisa en log)', onClick: () => sendAction('inspect_security') },
                { label: '🔀 Poner Boca Abajo y Barajar Seguridad', onClick: () => sendAction('shuffle_security') },
            ]);
        });

        const breedSlot = document.createElement('div');
        breedSlot.className = 'mat-zone-slot';
        breedSlot.innerHTML = `<div class="zone-label">🥚 Breeding</div>`;
        if (sideData.breeding) {
            breedSlot.appendChild(renderStackElement(sideData.breeding, isMine, true));
        } else {
            const hint = document.createElement('span');
            hint.style.fontSize = '11px';
            hint.style.color = 'var(--text-muted)';
            hint.textContent = isMine ? (sideData.egg_deck_count > 0 ? '+ Hatch Egg' : 'Vacío') : 'Vacío';
            breedSlot.appendChild(hint);
            if (isMine) {
                breedSlot.addEventListener('click', (ev) => {
                    ev.stopPropagation();
                    if (sideData.egg_deck_count > 0) sendAction('hatch_egg');
                });
            }
        }

        leftWing.append(secSlot, breedSlot);

        // Centro: Battle Area (Fila Digimon + Fila Tamers/Delay)
        const battleCenter = document.createElement('div');
        battleCenter.className = `battle-field-area${isMine ? '' : ' rival-side'}`;
        const digiRow = document.createElement('div');
        digiRow.className = 'battle-row';
        const supRow = document.createElement('div');
        supRow.className = 'battle-row support-row';

        sideData.battle.forEach((st) => {
            const node = renderStackElement(st, isMine, false);
            if (st.zone_kind === 'tamer' || st.zone_kind === 'delay') {
                supRow.appendChild(node);
            } else {
                digiRow.appendChild(node);
            }
        });

        if (isMine) {
            battleCenter.append(digiRow, supRow);
        } else {
            battleCenter.append(supRow, digiRow);
        }

        // Ala Derecha (2 columnas paralelas): Main Deck | (Trash + Digi-Egg Deck apilados limpiamente)
        const rightWing = document.createElement('div');
        rightWing.className = 'mat-wing-pair';

        const deckSlot = document.createElement('div');
        deckSlot.className = 'mat-zone-slot';
        deckSlot.innerHTML = `
            <div class="zone-label">📚 Main Deck</div>
            ${sideData.deck_count > 0 ? `
                <div class="zone-deck-stack">
                    <img src="${esc(CARD_BACK_URL)}" alt="Main Deck">
                    <span class="zone-deck-count-overlay">${sideData.deck_count}</span>
                </div>
            ` : `<div class="zone-count-big">0</div>`}
        `;
        if (isMine) {
            deckSlot.addEventListener('click', (ev) => {
                ev.stopPropagation();
                showContextMenu(ev.clientX, ev.clientY, `Mi Mazo Principal (${sideData.deck_count})`, [
                    { label: '🃏 Robar 1 Carta', onClick: () => sendAction('draw', { count: 1 }) },
                    { label: '🃏 Robar 2 Cartas', onClick: () => sendAction('draw', { count: 2 }) },
                    { divider: true },
                    { label: '📢 Revelar Top 1 (Ambos ven)', onClick: () => sendAction('reveal_top', { count: 1 }) },
                    { label: '📢 Revelar Top 3 (Búsqueda / Training)', onClick: () => sendAction('reveal_top', { count: 3 }) },
                    { label: '📢 Revelar Top 4 (Memory Boost)', onClick: () => sendAction('reveal_top', { count: 4 }) },
                    { divider: true },
                    { label: '🔍 Mirar Top 3 en privado', onClick: () => sendAction('peek_deck', { mode: 'top', count: 3 }) },
                    { label: '🔍 Buscar en TODO mi Mazo Principal', onClick: () => sendAction('peek_deck', { mode: 'all' }) },
                    { divider: true },
                    { label: '🛡️ ＜Recovery +1＞ al Tope de Seguridad', onClick: () => sendAction('recovery', { position: 'top' }) },
                    { label: '🗑️ Mill (Enviar Top 2 al Trash)', onClick: () => sendAction('mill_top', { count: 2 }) },
                    { label: '🗑️ Mill (Enviar Top 3 al Trash)', onClick: () => sendAction('mill_top', { count: 3 }) },
                    { label: '🔀 Barajar Mazo Principal', onClick: () => sendAction('shuffle_deck') },
                ]);
            });
        }

        const subStack = document.createElement('div');
        subStack.className = 'mat-sub-stack';

        const trashSlot = document.createElement('div');
        trashSlot.className = 'mat-zone-slot';
        trashSlot.innerHTML = `
            <div class="zone-label">🗑️ Trash</div>
            <div class="zone-count-big" style="color:var(--accent-purple);">${sideData.trash.length}</div>
        `;
        trashSlot.addEventListener('click', (ev) => {
            ev.stopPropagation();
            openTrashModal(isMine);
        });

        const eggSlot = document.createElement('div');
        eggSlot.className = 'mat-zone-slot';
        eggSlot.innerHTML = `
            <div class="zone-label">🥚 Eggs</div>
            ${sideData.egg_deck_count > 0 ? `
                <div class="zone-deck-stack mini egg-stack">
                    <img src="${esc(EGG_BACK_URL)}" alt="Digi-Egg Deck">
                    <span class="zone-deck-count-overlay">${sideData.egg_deck_count}</span>
                </div>
            ` : `<div class="zone-count-big" style="color:var(--accent-gold);">0</div>`}
        `;
        if (isMine) {
            eggSlot.addEventListener('click', (ev) => {
                ev.stopPropagation();
                showContextMenu(ev.clientX, ev.clientY, `Digi-Egg Deck (${sideData.egg_deck_count})`, [
                    { label: '🥚 Eclosionar (Hatch) en Breeding', onClick: () => sendAction('hatch_egg') },
                ]);
            });
        }

        if (isMine) {
            subStack.append(trashSlot, eggSlot);
            rightWing.append(deckSlot, subStack);
        } else {
            subStack.append(eggSlot, trashSlot);
            rightWing.append(deckSlot, subStack);
        }

        container.append(leftWing, battleCenter, rightWing);
    }

    function drawCombatArrow() {
        const svg = root.querySelector('#combat-svg');
        if (!svg) return;
        svg.querySelectorAll('line').forEach((l) => l.remove());
        if (!snapshot?.combat) return;

        const c = snapshot.combat;
        const attEl = root.querySelector(`[data-stack-uid="${CSS.escape(c.attacker_uid)}"]`);
        if (!attEl) return;

        let targetEl = null;
        if (c.blocker_uid) {
            targetEl = root.querySelector(`[data-stack-uid="${CSS.escape(c.blocker_uid)}"]`);
        } else if (c.target_type === 'digimon' && c.target_uid) {
            targetEl = root.querySelector(`[data-stack-uid="${CSS.escape(c.target_uid)}"]`);
        } else {
            const defIsMe = c.attacker_slot !== snapshot.viewer_slot;
            targetEl = root.querySelector(defIsMe ? '#my-security-zone' : '#rival-security-zone');
        }
        if (!targetEl) return;

        const r1 = attEl.getBoundingClientRect();
        const r2 = targetEl.getBoundingClientRect();
        const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        line.setAttribute('x1', String(r1.left + r1.width / 2));
        line.setAttribute('y1', String(r1.top + r1.height / 2));
        line.setAttribute('x2', String(r2.left + r2.width / 2));
        line.setAttribute('y2', String(r2.top + r2.height / 2));
        line.setAttribute('stroke', c.blocker_uid ? '#facc15' : '#ef4444');
        line.setAttribute('stroke-width', '4');
        line.setAttribute('stroke-dasharray', '9 5');
        line.setAttribute('marker-end', c.blocker_uid ? 'url(#arrowhead-gold)' : 'url(#arrowhead-red)');
        svg.appendChild(line);
    }

    function getResultReasonText(res, rivalUsername) {
        if (!res) return '';
        const r = res.end_reason || '';
        if (res.outcome === 'no_penalty') {
            return `${rivalUsername} abandonó la sala o perdió la conexión. Saliste sin ninguna penalización en tus estadísticas ni MMR.`;
        }
        if (res.outcome === 'abandoned') {
            return r === 'abandon_disconnect'
                ? 'Se agotó el tiempo límite de 2 minutos para reconectarte a la partida (se registró penalización de abandono).'
                : 'Abandonaste la partida antes de finalizarla (se registró penalización de abandono para Ranked).';
        }
        switch (r) {
            case 'surrender':
                return res.outcome === 'win'
                    ? `${rivalUsername} se ha rendido y te concedió la victoria.`
                    : `Has concedido la partida mediante rendición.`;
            case 'abandon':
                return `${rivalUsername} abandonó la sala de juego.`;
            case 'abandon_disconnect':
                return `${rivalUsername} se desconectó y no volvió antes del límite de 02:00 minutos.`;
            case 'double_disconnect':
                return 'Ambos jugadores perdieron conexión con la sala durante más de 2 minutos.';
            case 'timeout_turn':
                return res.outcome === 'win'
                    ? `${rivalUsername} agotó el tiempo máximo de su turno (02:00).`
                    : 'Se agotó el tiempo máximo de tu turno (02:00).';
            case 'timeout_setup':
                return 'Se agotó el tiempo límite en la fase de preparación inicial.';
            case 'mutual_agreement':
                return 'Resultado confirmado oficialmente en mesa.';
            default:
                return 'Duelo finalizado.';
        }
    }

    function renderResultOverlay() {
        const overlay = root.querySelector('#match-result-overlay');
        if (!overlay) return;
        if (!snapshot || snapshot.status !== 'finished' || !snapshot.result || resultOverlayDismissed) {
            overlay.classList.add('hidden');
            return;
        }

        const res = snapshot.result;
        const outcome = res.outcome || 'loss';
        const myName = snapshot.me?.user?.username || 'Tú';
        const rivalName = snapshot.rival?.user?.username || 'Rival';

        const metaByOutcome = {
            win: { emblem: '🏆', title: '¡VICTORIA!' },
            loss: { emblem: '💀', title: 'DERROTA' },
            abandoned: { emblem: '🚪', title: 'DERROTA POR ABANDONO' },
            draw: { emblem: '🤝', title: '¡EMPATE!' },
            no_penalty: { emblem: '🛡️', title: 'PARTIDA CERRADA SIN PENALIZACIÓN' },
        };
        const meta = metaByOutcome[outcome] || metaByOutcome.loss;
        const modeLabels = { ranked: '🏆 Ranked Competitivo', casual: '⚔️ Partida Casual', private: '🔑 Sala Privada' };

        let mmrHtml = '';
        if (snapshot.match_type === 'ranked') {
            const myTierAfter = res.me_tier_after || snapshot.me.user.rank_tier || { name: 'Rookie', color: '#10b981' };
            const myTierBefore = res.me_tier_before || myTierAfter;
            const rivTierAfter = res.rival_tier_after || snapshot.rival.user.rank_tier || { name: 'Rookie', color: '#10b981' };

            if (outcome === 'no_penalty') {
                mmrHtml = `
                    <div class="result-mmr-banner">
                        <div style="font-size:15px;font-weight:800;color:var(--accent-cyan);">
                            🛡️ MMR Protegido: <span style="color:${esc(myTierAfter.color)};">${res.elo_after} MMR (${esc(myTierAfter.name)})</span> · 0 cambio
                        </div>
                    </div>
                `;
            } else {
                const delta = Number(res.elo_change) || 0;
                const sign = delta >= 0 ? '+' : '';
                const deltaCol = delta > 0 ? '#4ade80' : (delta < 0 ? '#f87171' : '#fbbf24');

                const rDelta = Number(res.rival_elo_change) || 0;
                const rSign = rDelta >= 0 ? '+' : '';
                const rDeltaCol = rDelta > 0 ? '#4ade80' : (rDelta < 0 ? '#f87171' : '#fbbf24');

                const tierChanged = myTierBefore.code && myTierAfter.code && myTierBefore.code !== myTierAfter.code;

                mmrHtml = `
                    <div class="result-mmr-banner">
                        <div style="font-size:16px;font-weight:900;">
                            Tu MMR:
                            <span style="color:${esc(myTierBefore.color)};">${res.elo_before}</span>
                            →
                            <span style="color:${esc(myTierAfter.color)};font-size:18px;">${res.elo_after} MMR</span>
                            <span style="color:${esc(myTierAfter.color)};font-size:12.5px;">[${esc(myTierAfter.name)}]</span>
                            <span style="margin-left:6px;padding:2px 8px;border-radius:999px;background:rgba(255,255,255,0.07);color:${deltaCol};">
                                ${sign}${delta} MMR
                            </span>
                        </div>
                        ${tierChanged ? `<div style="font-size:12px;font-weight:800;color:var(--accent-gold);">✨ Cambio de División: ${esc(myTierBefore.name)} → ${esc(myTierAfter.name)}</div>` : ''}
                        <div style="font-size:12px;color:var(--text-muted);">
                            Rival (${esc(rivalName)}):
                            <span style="color:${esc(rivTierAfter.color)};font-weight:800;">${res.rival_elo_after ?? snapshot.rival.user.elo_rating} MMR (${esc(rivTierAfter.name)})</span>
                            <span style="color:${rDeltaCol};font-weight:700;">(${rSign}${rDelta})</span>
                        </div>
                    </div>
                `;
            }
        } else if (outcome === 'no_penalty') {
            mmrHtml = `<div class="result-mmr-banner"><span style="color:var(--accent-cyan);font-weight:800;">🛡️ Tus estadísticas de victorias y derrotas no sufrieron cambios.</span></div>`;
        }

        // Recompensas de economía obtenidas en esta partida
        const rw = res.rewards || {};
        const rwParts = [];
        if (Number(rw.coins_earned) > 0) {
            rwParts.push(`<span class="meta-pill" style="color:#fde047;">+${Number(rw.coins_earned)} 🪙 Monedas</span>`);
        }
        if (rw.division_up && Array.isArray(rw.division_up.promoted_to) && rw.division_up.promoted_to.length) {
            const du = rw.division_up;
            rwParts.push(`<span class="meta-pill" style="color:var(--accent-gold);">⬆️ Ascenso a ${esc(du.promoted_to.join(', '))}: +${du.coins}🪙 +${du.shards}💎 +${du.packs}📦</span>`);
        }
        if (rw.tier_demoted || res.tier_demoted) {
            rwParts.push(`<span class="meta-pill" style="color:#f87171;">⬇️ Descendiste de División (${esc(res.me_tier_before?.name || '')} → ${esc(res.me_tier_after?.name || '')})</span>`);
        }
        (rw.new_achievements || []).forEach((a) => {
            rwParts.push(`<span class="meta-pill" style="color:#f9a8d4;">🏅 ${esc(a.icon || '')} ${esc(a.name)} (+${a.reward_coins}🪙 +${a.reward_shards}💎)</span>`);
        });
        const rewardsHtml = rwParts.length
            ? `<div class="result-mmr-banner" style="display:flex;flex-wrap:wrap;gap:6px;justify-content:center;"><strong style="width:100%;font-size:12.5px;color:var(--text-muted);">🎁 Recompensas obtenidas</strong>${rwParts.join('')}</div>`
            : (snapshot.match_type === 'private'
                ? `<div class="result-mmr-banner" style="font-size:12px;color:var(--text-muted);">Las Salas Privadas no otorgan Monedas ni recompensas.</div>`
                : '');

        const sum = res.summary || null;
        const meS = sum?.me || {};
        const rvS = sum?.rival || {};

        const summaryTableHtml = sum ? `
            <table class="summary-compare-table">
                <thead>
                    <tr>
                        <th style="text-align:right;">${esc(myName)} (Tú)</th>
                        <th style="text-align:center;">Estadística de Batalla</th>
                        <th style="text-align:left;">${esc(rivalName)}</th>
                    </tr>
                </thead>
                <tbody>
                    <tr>
                        <td class="val-me">${meS.actions ?? 0}</td>
                        <td class="metric-name">⚡ Jugadas / Acciones Totales</td>
                        <td class="val-rival">${rvS.actions ?? 0}</td>
                    </tr>
                    <tr>
                        <td class="val-me">${meS.cards_played ?? 0}</td>
                        <td class="metric-name">🃏 Cartas / Tokens Jugados al Campo</td>
                        <td class="val-rival">${rvS.cards_played ?? 0}</td>
                    </tr>
                    <tr>
                        <td class="val-me">${meS.digivolutions ?? 0}</td>
                        <td class="metric-name">🧬 Digievoluciones Realizadas</td>
                        <td class="val-rival">${rvS.digivolutions ?? 0}</td>
                    </tr>
                    <tr>
                        <td class="val-me">${meS.attacks ?? 0} (${meS.blocks ?? 0} Bloq.)</td>
                        <td class="metric-name">⚔️ Ataques Declarados (Bloqueos)</td>
                        <td class="val-rival">${rvS.attacks ?? 0} (${rvS.blocks ?? 0} Bloq.)</td>
                    </tr>
                    <tr>
                        <td class="val-me">${meS.securities_broken ?? 0}</td>
                        <td class="metric-name">💥 Seguridades Rivales Reveladas</td>
                        <td class="val-rival">${rvS.securities_broken ?? 0}</td>
                    </tr>
                    <tr>
                        <td class="val-me">${meS.cards_drawn ?? 0}</td>
                        <td class="metric-name">📥 Cartas Robadas en Partida</td>
                        <td class="val-rival">${rvS.cards_drawn ?? 0}</td>
                    </tr>
                    <tr>
                        <td class="val-me">${meS.security_left ?? 0} Seg · ${meS.field_units ?? 0} Campo</td>
                        <td class="metric-name">🛡️ Seguridad y Campo al Finalizar</td>
                        <td class="val-rival">${rvS.security_left ?? 0} Seg · ${rvS.field_units ?? 0} Campo</td>
                    </tr>
                    <tr>
                        <td class="val-me">${meS.hand_left ?? 0} Mano · ${meS.deck_left ?? 0} Mazo · ${meS.trash_count ?? 0} Trash</td>
                        <td class="metric-name">📚 Cartas Restantes (Mano / Mazo / Trash)</td>
                        <td class="val-rival">${rvS.hand_left ?? 0} Mano · ${rvS.deck_left ?? 0} Mazo · ${rvS.trash_count ?? 0} Trash</td>
                    </tr>
                </tbody>
            </table>
        ` : '';

        overlay.classList.remove('hidden');
        overlay.innerHTML = `
            <div class="result-banner-card outcome-${esc(outcome)}">
                <div class="result-emblem" style="font-size:44px;margin-bottom:4px;">${meta.emblem}</div>
                <h2 class="result-headline" style="font-size:28px;">${esc(meta.title)}</h2>
                <p class="result-subtitle" style="margin:6px 0 14px;">${esc(getResultReasonText(res, rivalName))}</p>

                ${mmrHtml}
                ${rewardsHtml}

                <div class="result-stats-grid" style="margin-bottom:10px;">
                    <div class="result-stat-box">
                        <div class="result-stat-label">Modo de Duelo</div>
                        <div class="result-stat-val" style="font-size:13.5px;">${modeLabels[snapshot.match_type] || esc(snapshot.match_type)}</div>
                    </div>
                    <div class="result-stat-box">
                        <div class="result-stat-label">Tiempo de Partida</div>
                        <div class="result-stat-val">⏱️ ${formatDuration(res.duration_seconds)}</div>
                    </div>
                    <div class="result-stat-box">
                        <div class="result-stat-label">Turnos · Jugadas</div>
                        <div class="result-stat-val">T${snapshot.turn_number} · ${sum?.total_actions ?? 0} jugadas</div>
                    </div>
                </div>

                ${summaryTableHtml}

                <div style="display:flex;justify-content:center;gap:10px;flex-wrap:wrap;">
                    <button type="button" id="res-overlay-lobby-btn" class="btn btn-primary btn-lg">🏠 Volver al Lobby</button>
                    <button type="button" id="res-overlay-board-btn" class="btn btn-lg">🔍 Ver Tablero Final</button>
                </div>
            </div>
        `;

        overlay.querySelector('#res-overlay-lobby-btn')?.addEventListener('click', () => {
            try { sessionStorage.removeItem('digitcg_in_match'); } catch (_) {}
            callbacks.onExitMatch();
        });
        overlay.querySelector('#res-overlay-board-btn')?.addEventListener('click', () => {
            resultOverlayDismissed = true;
            overlay.classList.add('hidden');
        });
    }

    function renderAllBoard() {
        if (!snapshot) return;

        // 0. Banner de Alerta si el Rival Abandonó la Sala / Se Desconectó
        const discBanner = root.querySelector('#rival-disconnect-banner');
        const leaveNoPenaltyMenuBtn = root.querySelector('#btn-leave-no-penalty-menu');
        const rivalDisc = Boolean(snapshot.status === 'active' && snapshot.connection?.rival_disconnected);
        if (discBanner) {
            if (rivalDisc) {
                const approxNow = Math.floor((Date.now() + serverOffsetMs) / 1000);
                const remRec = Math.max(0, Math.min(120, (snapshot.connection.rival_reconnect_deadline || 0) - approxNow));
                discBanner.classList.remove('hidden');
                discBanner.innerHTML = `
                    <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
                        <span style="font-size:20px;">⚠️</span>
                        <div>
                            <strong style="color:#fde68a;">Tu rival (${esc(snapshot.rival.user.username)}) abandonó la sala o perdió la conexión — Quedaste solo en la sala.</strong>
                            <div style="font-size:12px;color:var(--text-main);">
                                Si no vuelve a conectarse antes de que expire el contador ganarás automáticamente, o puedes salir ahora sin penalización en tus estadísticas.
                            </div>
                        </div>
                    </div>
                    <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
                        <span class="reconnect-countdown-pill" title="Tiempo límite de reconexión del rival">
                            ⏳ Reconexión: <span id="rival-reconnect-clock">${formatDuration(remRec)}</span>
                        </span>
                        <button type="button" id="btn-leave-lone-banner" class="btn btn-primary btn-sm">
                            🚪 Abandonar Partida (Sin Penalización)
                        </button>
                    </div>
                `;
                discBanner.querySelector('#btn-leave-lone-banner')?.addEventListener('click', () => {
                    if (window.confirm('¿Deseas cerrar y salir de la sala ahora? Tus estadísticas y MMR no recibirán ninguna penalización.')) {
                        sendAction('leave_lone_match');
                    }
                });
                leaveNoPenaltyMenuBtn?.classList.remove('hidden');
            } else {
                discBanner.classList.add('hidden');
                discBanner.innerHTML = '';
                leaveNoPenaltyMenuBtn?.classList.add('hidden');
            }
        }

        // 1. HUD Rival (con nombre clicable para ver su Perfil en cualquier momento y MMR con color de división)
        const rHud = root.querySelector('#rival-hud');
        const rTierCol = snapshot.rival.user.rank_tier?.color || '#10b981';
        const rTierName = snapshot.rival.user.rank_tier?.name || 'Rookie';
        rHud.classList.toggle('active-turn', !snapshot.is_my_turn && snapshot.status === 'active');
        rHud.innerHTML = `
            <div class="hud-identity">
                <span class="turn-dot"></span>
                <button type="button" class="rival-link" id="hud-rival-profile-btn">${esc(snapshot.rival.user.username)}</button>
                <span class="title-badge" style="color:${esc(snapshot.rival.user.title_color)};">${esc(snapshot.rival.user.title_name)}</span>
                <span class="elo-chip" style="color:${esc(rTierCol)};border-color:${esc(rTierCol)};background:rgba(255,255,255,0.05);" title="División: ${esc(rTierName)}">${snapshot.rival.user.elo_rating} MMR</span>
            </div>
            <div class="hud-counters">
                <span class="zone-counter-pill">✋ Mano: ${snapshot.rival.hand_count}</span>
                <span class="zone-counter-pill">🛡️ Seg: ${snapshot.rival.security_count}</span>
                <span class="zone-counter-pill">📚 Mazo: ${snapshot.rival.deck_count}</span>
                <span class="zone-counter-pill" id="hud-rival-trash-btn">🗑️ Trash: ${snapshot.rival.trash.length}</span>
            </div>
        `;
        rHud.querySelector('#hud-rival-profile-btn')?.addEventListener('click', () => openRivalProfileModal(snapshot.rival.user.id));
        rHud.querySelector('#hud-rival-trash-btn')?.addEventListener('click', () => openTrashModal(false));

        // 2. Mano Rival (Dorsos bajo niebla de guerra, salvo cartas explícitamente reveladas)
        const rHand = root.querySelector('#rival-hand');
        rHand.innerHTML = '';
        snapshot.rival.hand.forEach((h) => {
            if (!h.hidden && h.card) {
                const c = createCardElement(h.card, {
                    showRarityTag: false,
                    onClick: () => openCardInspector(h.card),
                });
                rHand.appendChild(c);
            } else {
                rHand.appendChild(createCardBackElement(false, 'TCG'));
            }
        });

        // 3. Mitades del Tapete
        renderHalfMat(root.querySelector('#rival-mat'), snapshot.rival, false);
        renderHalfMat(root.querySelector('#my-mat'), snapshot.me, true);

        // 4. Barra Oficial de Memoria (10 tuyo .. 1 .. 0 .. 1 .. 10 rival)
        const memRow = root.querySelector('#memory-gauge');
        memRow.innerHTML = '';
        for (let v = 10; v >= -10; v--) {
            const btn = document.createElement('button');
            btn.type = 'button';
            let sideCls = 'zero-node';
            if (v > 0) sideCls = 'mine-side';
            else if (v < 0) sideCls = 'rival-side';
            btn.className = `mem-node ${sideCls}${snapshot.memory_relative === v ? ' active' : ''}`;
            btn.textContent = String(Math.abs(v));
            btn.title = v > 0 ? `Fijar ${v} de Memoria para ti` : (v < 0 ? `Fijar ${Math.abs(v)} de Memoria para el rival` : 'Fijar Memoria en 0');
            btn.addEventListener('click', () => sendAction('set_memory', { relative_value: v }));
            memRow.appendChild(btn);
        }

        // 5. Botones de Fases y Pasar Turno
        const phBar = root.querySelector('#phase-controls');
        phBar.innerHTML = '';
        const phases = [
            { id: 'unsuspend', label: '1. Activar' },
            { id: 'draw', label: '2. Robar' },
            { id: 'breeding', label: '3. Crianza' },
            { id: 'main', label: '4. Principal' },
        ];
        const turnTag = document.createElement('span');
        turnTag.style.fontWeight = '900';
        turnTag.style.fontSize = '12px';
        turnTag.style.marginRight = '6px';
        turnTag.style.color = snapshot.is_my_turn ? 'var(--accent-green)' : 'var(--accent-amber)';
        turnTag.textContent = `T${snapshot.turn_number} · ${snapshot.is_my_turn ? 'TU TURNO' : 'TURNO RIVAL'}`;
        phBar.appendChild(turnTag);

        phases.forEach((ph) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = `phase-btn${snapshot.phase === ph.id ? ' active' : ''}`;
            b.textContent = ph.label;
            b.addEventListener('click', () => sendAction('set_phase', { phase: ph.id }));
            phBar.appendChild(b);
        });

        const passBtn = document.createElement('button');
        passBtn.type = 'button';
        passBtn.className = 'btn btn-primary btn-sm';
        passBtn.textContent = '⏭️ Pasar Turno';
        passBtn.addEventListener('click', (ev) => {
            ev.stopPropagation();
            showContextMenu(ev.clientX, ev.clientY, 'Finalizar Turno', [
                { label: '⏭️ Pasar Turno (Mantener Memoria actual)', onClick: () => sendAction('pass_turn', { give_three: false }) },
                { label: '⏭️ Pasar Turno dando 3 de Memoria al Rival', onClick: () => sendAction('pass_turn', { give_three: true }) },
            ]);
        });
        phBar.appendChild(passBtn);

        // 6. Franja Compartida (Setup Mulligan / Cartas Reveladas / Combate / Propuesta Fin / Fin de Partida)
        const banner = root.querySelector('#shared-banner');
        banner.innerHTML = '';
        banner.classList.add('hidden');

        if (snapshot.status === 'finished' && snapshot.result) {
            try { sessionStorage.removeItem('digitcg_in_match'); } catch (_) {}
            banner.classList.remove('hidden');
            const out = snapshot.result.outcome || 'loss';
            const titleMap = {
                win: '🏆 ¡VICTORIA!',
                loss: '💀 DERROTA',
                abandoned: '🚪 DERROTA POR ABANDONO',
                draw: '🤝 ¡EMPATE!',
                no_penalty: '🛡️ CERRADA SIN PENALIZACIÓN',
            };
            const titleTxt = titleMap[out] || 'FIN DE PARTIDA';
            const eloTxt = snapshot.match_type === 'ranked'
                ? ` · MMR: ${snapshot.result.elo_change >= 0 ? '+' : ''}${snapshot.result.elo_change}`
                : '';
            banner.innerHTML = `
                <div>
                    <strong style="font-size:16px;">${titleTxt}</strong>
                    <span style="margin-left:10px;color:var(--text-muted);">Duración: ${formatDuration(snapshot.result.duration_seconds)}${eloTxt}</span>
                </div>
                <div style="display:flex;gap:8px;flex-wrap:wrap;">
                    <button type="button" id="banner-reopen-cartel" class="btn btn-sm">🏅 Ver Cartel Resumen</button>
                    <button type="button" id="banner-exit-lobby" class="btn btn-primary btn-sm">🏠 Volver al Lobby</button>
                </div>
            `;
            banner.querySelector('#banner-reopen-cartel')?.addEventListener('click', () => {
                resultOverlayDismissed = false;
                renderResultOverlay();
            });
            banner.querySelector('#banner-exit-lobby')?.addEventListener('click', () => callbacks.onExitMatch());
            root.querySelector('#btn-back-lobby-finished')?.classList.remove('hidden');
            root.querySelector('#btn-claim-win')?.setAttribute('disabled', 'disabled');
            root.querySelector('#btn-offer-draw')?.setAttribute('disabled', 'disabled');
            root.querySelector('#btn-surrender')?.setAttribute('disabled', 'disabled');
            root.querySelector('#btn-abandon-match')?.setAttribute('disabled', 'disabled');
            renderResultOverlay();
        } else if (snapshot.result_proposal) {
            banner.classList.remove('hidden');
            const mineProp = snapshot.result_proposal.by_slot === snapshot.viewer_slot;
            const pTxt = snapshot.result_proposal.type === 'draw' ? 'EMPATE' : 'VICTORIA DE MESA';
            if (mineProp) {
                banner.innerHTML = `<span>⏳ Esperando confirmación del rival para cerrar por <strong>${pTxt}</strong>...</span>`;
            } else {
                banner.innerHTML = `
                    <span>📢 <strong>${esc(snapshot.rival.user.username)}</strong> solicita finalizar la partida con: <strong>${pTxt}</strong></span>
                    <div style="display:flex;gap:8px;">
                        <button type="button" id="prop-accept-btn" class="btn btn-success btn-sm">✓ Confirmar y Cerrar</button>
                        <button type="button" id="prop-reject-btn" class="btn btn-danger btn-sm">✕ Seguir Jugando</button>
                    </div>
                `;
                banner.querySelector('#prop-accept-btn')?.addEventListener('click', () => sendAction('respond_result', { accept: true }));
                banner.querySelector('#prop-reject-btn')?.addEventListener('click', () => sendAction('respond_result', { accept: false }));
            }
        } else if (snapshot.phase === 'setup') {
            banner.classList.remove('hidden');
            if (!snapshot.me.ready) {
                banner.innerHTML = `
                    <div>
                        <strong>🃏 Preparación Inicial:</strong> Revisa tus 5 cartas abajo. Puedes conservarlas o hacer 1 Mulligan antes de colocar tus 5 Seguridades.
                    </div>
                    <div style="display:flex;gap:8px;">
                        <button type="button" id="btn-keep-hand" class="btn btn-success btn-sm">✅ Conservar Mano</button>
                        <button type="button" id="btn-mulligan" class="btn btn-warning btn-sm" ${snapshot.me.mulligan_used ? 'disabled' : ''}>🔄 Hacer Mulligan</button>
                    </div>
                `;
                banner.querySelector('#btn-keep-hand')?.addEventListener('click', () => sendAction('keep_hand'));
                banner.querySelector('#btn-mulligan')?.addEventListener('click', () => sendAction('mulligan'));
            } else {
                banner.innerHTML = `<span>✅ Mano confirmada y 5 Seguridades listas. Esperando a que <strong>${esc(snapshot.rival.user.username)}</strong> confirme su mano...</span>`;
            }
        } else if (snapshot.me.revealed.length > 0 || snapshot.rival.revealed.length > 0) {
            banner.classList.remove('hidden');
            const revWrap = document.createElement('div');
            revWrap.style.width = '100%';
            revWrap.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;"><strong>📢 Zona de Revelación / Resolución Activa (Visible para ambos)</strong><div id="rev-quick-actions" style="display:flex;gap:6px;"></div></div><div class="revealed-cards-row" id="rev-cards-list"></div>`;
            const listEl = revWrap.querySelector('#rev-cards-list');
            const qActs = revWrap.querySelector('#rev-quick-actions');

            snapshot.me.revealed.forEach((item) => {
                const c = createCardElement(item.card, {
                    showRarityTag: false,
                    onClick: (ev) => {
                        ev.stopPropagation();
                        showContextMenu(ev.clientX, ev.clientY, `Revelada: ${item.card.name}`, buildMoveMenuItemsForOwnedCard(item.id, item.card, 'revealed'));
                    },
                    onContextMenu: () => openCardInspector(item.card),
                });
                listEl.appendChild(c);
            });

            snapshot.rival.revealed.forEach((item) => {
                const c = createCardElement(item.card, {
                    showRarityTag: false,
                    onClick: () => openCardInspector(item.card),
                });
                c.style.outline = '2px solid var(--accent-red)';
                listEl.appendChild(c);
            });

            if (snapshot.me.revealed.length > 0) {
                const botAll = document.createElement('button');
                botAll.type = 'button';
                botAll.className = 'btn btn-sm';
                botAll.textContent = '📚 Enviar mis reveladas restantes al Fondo del Mazo';
                botAll.addEventListener('click', async () => {
                    for (const it of [...snapshot.me.revealed]) {
                        await sendAction('move_card', { instance_id: it.id, to: 'deck_bottom' });
                    }
                });
                qActs.appendChild(botAll);
            }
            banner.appendChild(revWrap);
        } else if (snapshot.combat) {
            banner.classList.remove('hidden');
            banner.innerHTML = `
                <span>⚔️ <strong>Combate declarado en curso</strong> — Usa tus cartas para Blocker / Counter / Security Check y cierra al resolver.</span>
                <div style="display:flex;gap:6px;">
                    ${snapshot.combat.attacker_slot !== snapshot.viewer_slot ? `<button type="button" id="cmb-sec-check" class="btn btn-warning btn-sm">🛡️ Revelar mi Seguridad (Check)</button>` : ''}
                    <button type="button" id="cmb-clear-btn" class="btn btn-sm">✓ Combate Resuelto</button>
                </div>
            `;
            banner.querySelector('#cmb-sec-check')?.addEventListener('click', () => sendAction('security_check', { from_bottom: false }));
            banner.querySelector('#cmb-clear-btn')?.addEventListener('click', () => sendAction('clear_combat'));
        }

        // 7. Mi HUD y Mi Mano Abajo
        const mHud = root.querySelector('#my-hud');
        const mTierCol = snapshot.me.user.rank_tier?.color || '#10b981';
        const mTierName = snapshot.me.user.rank_tier?.name || 'Rookie';
        mHud.classList.toggle('active-turn', snapshot.is_my_turn && snapshot.status === 'active');
        mHud.innerHTML = `
            <div class="hud-identity">
                <span class="turn-dot"></span>
                <strong>${esc(snapshot.me.user.username)}</strong>
                <span class="title-badge" style="color:${esc(snapshot.me.user.title_color)};">${esc(snapshot.me.user.title_name)}</span>
                <span class="elo-chip" style="color:${esc(mTierCol)};border-color:${esc(mTierCol)};background:rgba(255,255,255,0.05);" title="División: ${esc(mTierName)}">${snapshot.me.user.elo_rating} MMR</span>
            </div>
            <div class="hud-counters">
                <button type="button" class="btn btn-sm" id="hud-quick-draw">🃏 Robar 1</button>
                <button type="button" class="btn btn-sm" id="hud-hand-opts">✋ Opciones Mano (${snapshot.me.hand_count})</button>
            </div>
        `;
        mHud.querySelector('#hud-quick-draw')?.addEventListener('click', () => sendAction('draw', { count: 1 }));
        mHud.querySelector('#hud-hand-opts')?.addEventListener('click', (ev) => {
            ev.stopPropagation();
            showContextMenu(ev.clientX, ev.clientY, 'Acciones de Mano', [
                { label: '👁️ Revelar toda mi Mano al Rival', onClick: () => sendAction('reveal_all_hand', { reveal: true }) },
                { label: '🙈 Ocultar toda mi Mano', onClick: () => sendAction('reveal_all_hand', { reveal: false }) },
                { label: '🔀 Mezclar orden de mi Mano', onClick: () => sendAction('shuffle_hand') },
            ]);
        });

        const mHand = root.querySelector('#my-hand');
        mHand.innerHTML = '';
        snapshot.me.hand.forEach((h) => {
            const w = document.createElement('div');
            w.className = 'hand-card-wrap';
            const cEl = createCardElement(h.card, {
                onClick: (ev) => {
                    ev.stopPropagation();
                    setPreviewCard(h.card);
                    showContextMenu(ev.clientX, ev.clientY, h.card.name, buildMoveMenuItemsForOwnedCard(h.id, h.card, 'hand'));
                },
                onContextMenu: () => openCardInspector(h.card),
            });
            cEl.addEventListener('pointerenter', () => setPreviewCard(h.card));
            w.appendChild(cEl);
            if (h.revealed) {
                const badge = document.createElement('span');
                badge.className = 'revealed-eye-badge';
                badge.textContent = 'VISIBLE';
                w.appendChild(badge);
            }
            mHand.appendChild(w);
        });

        requestAnimationFrame(drawCombatArrow);
    }

    function applyIncomingData(newSnap, events, chat) {
        const prevTurn = snapshot?.turn_player;
        const prevRivalDisc = Boolean(snapshot?.connection?.rival_disconnected);
        snapshot = newSnap;
        currentSnapshotRef = newSnap;

        if (snapshot?.timer?.server_now) {
            serverOffsetMs = snapshot.timer.server_now * 1000 - Date.now();
        }
        if (prevTurn && prevTurn !== snapshot.turn_player && snapshot.status === 'active') {
            warnedTenSec = false;
            if (snapshot.is_my_turn) playCue('turn');
        }

        const nowRivalDisc = Boolean(snapshot?.status === 'active' && snapshot?.connection?.rival_disconnected);
        if (!prevRivalDisc && nowRivalDisc) {
            playCue('warn');
            showToast(`⚠️ ${snapshot.rival.user.username} salió de la sala o se desconectó (02:00 para reconectar).`, 'error', 5000);
        } else if (prevRivalDisc && !nowRivalDisc && snapshot?.status === 'active') {
            playCue('turn');
            showToast(`✅ ${snapshot.rival.user.username} volvió a conectarse a la partida.`, 'success', 4000);
        }

        if (snapshot?.status === 'finished' && snapshot.result && !resultSoundPlayed) {
            resultSoundPlayed = true;
            if (snapshot.result.outcome === 'win') playCue('victory');
            else if (snapshot.result.outcome === 'loss' || snapshot.result.outcome === 'abandoned') playCue('defeat');
            else playCue('turn');
        }

        renderAllBoard();
        appendEvents(events);
        appendChat(chat);
    }

    // Controles fijos de barra central, chat y menú
    root.querySelector('#btn-unsuspend-all')?.addEventListener('click', () => sendAction('unsuspend_all'));
    root.querySelector('#btn-spawn-token')?.addEventListener('click', openTokenCreatorModal);
    root.querySelector('#btn-open-rules-match')?.addEventListener('click', () => openRulesPdfModal('general'));
    root.querySelector('#btn-sandbox-rules')?.addEventListener('click', () => openRulesPdfModal('general'));
    root.querySelector('#btn-roll-die')?.addEventListener('click', () => sendAction('roll_die'));
    root.querySelector('#btn-flip-coin')?.addEventListener('click', () => sendAction('flip_coin'));

    root.querySelector('#chat-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const inp = root.querySelector('#chat-input');
        const msg = inp.value.trim();
        if (!msg) return;
        inp.value = '';
        try {
            const res = await apiPost('api/match.php', 'chat', { match_id: activeMatchId, message: msg });
            if (res.chat_item) appendChat([res.chat_item]);
        } catch (err) {
            showToast(err.message, 'error');
        }
    });

    root.querySelectorAll('[data-qchat]').forEach((b) => {
        b.addEventListener('click', async () => {
            try {
                const res = await apiPost('api/match.php', 'chat', { match_id: activeMatchId, message: b.dataset.qchat });
                if (res.chat_item) appendChat([res.chat_item]);
            } catch (err) {
                showToast(err.message, 'error');
            }
        });
    });

    root.querySelector('#btn-surrender')?.addEventListener('click', () => {
        if (window.confirm('¿Seguro que deseas rendirte y conceder la victoria al rival? (No suma penalización de abandono).')) {
            sendAction('surrender');
        }
    });
    root.querySelector('#btn-leave-no-penalty-menu')?.addEventListener('click', () => {
        if (window.confirm('Tu rival abandonó la sala. ¿Deseas salir ahora sin ninguna penalización en tus estadísticas ni MMR?')) {
            sendAction('leave_lone_match');
        }
    });
    root.querySelector('#btn-abandon-match')?.addEventListener('click', () => {
        if (snapshot?.connection?.rival_disconnected) {
            sendAction('leave_lone_match');
            return;
        }
        if (window.confirm('⚠️ ATENCIÓN: Abandonar la sala contará como derrota y sumará 1 punto a tu historial de abandonos (lo cual bloquea jugar Ranked). ¿Prefieres usar "Rendirse" o confirmar el Abandono?')) {
            sendAction('abandon');
        }
    });
    root.querySelector('#btn-offer-draw')?.addEventListener('click', () => sendAction('propose_result', { proposal_type: 'draw' }));
    root.querySelector('#btn-claim-win')?.addEventListener('click', () => sendAction('propose_result', { proposal_type: 'claim_win' }));
    root.querySelector('#btn-sandbox-settings')?.addEventListener('click', () => callbacks.onOpenSettings());
    root.querySelector('#btn-back-lobby-finished')?.addEventListener('click', () => callbacks.onExitMatch());

    window.addEventListener('resize', () => requestAnimationFrame(drawCombatArrow));

    // Carga inicial de la partida
    try {
        const initRes = await apiGet('api/match.php', { action: 'snapshot', match_id: activeMatchId });
        if (initRes.waiting) {
            callbacks.onExitMatch();
            return;
        }
        applyIncomingData(initRes.snapshot, initRes.events || [], initRes.chat || []);
    } catch (err) {
        showToast(err.message, 'error');
        callbacks.onExitMatch();
        return;
    }

    // Reloj Regresivo Exacto en Pantalla (Máximo 02:00 minutos sincronizado con servidor + Reloj Reconexión Rival)
    clockInterval = setInterval(() => {
        if (!snapshot || snapshot.status !== 'active') {
            timerText.textContent = '00:00';
            timerBox.classList.remove('warn', 'critical');
            return;
        }
        const approxServerSec = Math.floor((Date.now() + serverOffsetMs) / 1000);

        if (snapshot.connection?.rival_disconnected) {
            const recRem = Math.max(0, Math.min(120, (snapshot.connection.rival_reconnect_deadline || 0) - approxServerSec));
            const recClockEl = root.querySelector('#rival-reconnect-clock');
            if (recClockEl) recClockEl.textContent = formatDuration(recRem);
            timerText.textContent = formatDuration(snapshot.timer.remaining_seconds || 120);
            timerBox.classList.remove('warn', 'critical');
            return;
        }

        const rem = Math.max(0, Math.min(120, snapshot.timer.deadline - approxServerSec));
        timerText.textContent = formatDuration(rem);
        timerBox.classList.toggle('warn', rem <= 30 && rem > 10);
        timerBox.classList.toggle('critical', rem <= 10);

        if (rem === 10 && !warnedTenSec && snapshot.is_my_turn) {
            warnedTenSec = true;
            playCue('warn');
        }
    }, 250);

    // Sincronización Delta continua cada 450 ms para ver al instante todo movimiento del rival
    syncInterval = setInterval(async () => {
        if (!activeMatchId || syncInFlight || !snapshot) return;
        syncInFlight = true;
        try {
            const res = await apiGet('api/match.php', {
                action: 'sync',
                match_id: activeMatchId,
                version: snapshot.state_version,
                since_event: lastEventId,
                since_chat: lastChatId,
            });
            if (!res.changed) {
                if (res.chat?.length) appendChat(res.chat);
            } else if (res.snapshot) {
                applyIncomingData(res.snapshot, res.events || [], res.chat || []);
            }
        } catch (_) {
            // Reintentar silenciosamente en el siguiente pulso
        } finally {
            syncInFlight = false;
        }
    }, 450);
}
