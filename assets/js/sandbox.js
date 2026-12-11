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
let heartbeatWorker = null;
let visibilityWakeHandler = null;
let activeMatchId = null;
let currentSnapshotRef = null;
let pageHideHandler = null;
let cachedOfficialTokens = null;

// Catálogo completo de Badges Fijos de Efectos por Color Oficial en el Campo de Batalla
export const STACK_BADGE_CATALOG = [
    // Defensivos y Protección
    { code: 'BLOCKER',     cat: 'Defensa',     label: '🛡️ BLOCKER',     bg: '#1d4ed8', border: '#60a5fa' },
    { code: 'REBOOT',      cat: 'Defensa',     label: '🔄 REBOOT',      bg: '#0e7490', border: '#22d3ee' },
    { code: 'BARRIER',     cat: 'Defensa',     label: '🔰 BARRIER',     bg: '#0f766e', border: '#2dd4bf' },
    { code: 'DECOY',       cat: 'Defensa',     label: '🎭 DECOY',       bg: '#334155', border: '#94a3b8' },
    { code: 'ARMOR_PURGE', cat: 'Defensa',     label: '🛡️ ARMOR P.',    bg: '#b45309', border: '#fbbf24' },
    { code: 'EVADE',       cat: 'Defensa',     label: '💨 EVADE',       bg: '#0369a1', border: '#38bdf8' },
    { code: 'FORTITUDE',   cat: 'Defensa',     label: '🌿 FORTITUDE',   bg: '#047857', border: '#34d399' },
    { code: 'SCAPEGOAT',   cat: 'Defensa',     label: '🐐 SCAPEGOAT',   bg: '#4c1d95', border: '#a78bfa' },
    { code: 'ICECLAD',     cat: 'Defensa',     label: '❄️ ICECLAD',     bg: '#0c4a6e', border: '#7dd3fc' },
    { code: 'IMMUNE',      cat: 'Defensa',     label: '✨ INMUNE EF.',  bg: '#854d0e', border: '#fef08a' },
    // Ofensivos y Presión
    { code: 'PIERCING',    cat: 'Ofensiva',    label: '🗡️ PIERCING',    bg: '#c2410c', border: '#fb923c' },
    { code: 'JAMMING',     cat: 'Ofensiva',    label: '⚡ JAMMING',     bg: '#6d28d9', border: '#c4b5fd' },
    { code: 'RAID',        cat: 'Ofensiva',    label: '🎯 RAID',        bg: '#991b1b', border: '#f87171' },
    { code: 'RUSH',        cat: 'Ofensiva',    label: '🏃 RUSH',        bg: '#be123c', border: '#fda4af' },
    { code: 'BLITZ',       cat: 'Ofensiva',    label: '🔥 BLITZ',       bg: '#9a3412', border: '#fdba74' },
    { code: 'ALLIANCE',    cat: 'Ofensiva',    label: '🤝 ALLIANCE',    bg: '#15803d', border: '#86efac' },
    { code: 'COLLISION',   cat: 'Ofensiva',    label: '💢 COLLISION',   bg: '#a21caf', border: '#f0abfc' },
    { code: 'VORTEX',      cat: 'Ofensiva',    label: '🌪️ VORTEX',      bg: '#0d9488', border: '#5eead4' },
    { code: 'OVERCLOCK',   cat: 'Ofensiva',    label: '⚙️ OVERCLOCK',   bg: '#a16207', border: '#fde047' },
    { code: 'RETALIATION', cat: 'Ofensiva',    label: '☠️ RETALIATION', bg: '#581c87', border: '#d8b4fe' },
    { code: 'PROGRESS',    cat: 'Ofensiva',    label: '⏩ PROGRESS',    bg: '#312e81', border: '#818cf8' },
    // Restricciones / Estados Negativos
    { code: 'NO_ATTACK',   cat: 'Restricción', label: '🚫 NO ATACA',    bg: '#7f1d1d', border: '#ef4444' },
    { code: 'NO_BLOCK',    cat: 'Restricción', label: '🚫 NO BLOQUEA',  bg: '#7c2d12', border: '#f97316' },
    { code: 'STUN',        cat: 'Restricción', label: '🥶 NO ACTIVA',   bg: '#1e3a8a', border: '#93c5fd' },
    { code: 'NO_EVO',      cat: 'Restricción', label: '🔒 NO EVOL.',    bg: '#3f3f46', border: '#a1a1aa' },
    { code: 'DP_PROTECT',  cat: 'Restricción', label: '🛡️ DP FIJO',     bg: '#14532d', border: '#4ade80' },
    // Especiales
    { code: 'ACE',         cat: 'Especial',    label: '👑 ACE',         bg: '#831843', border: '#f472b6' },
    { code: 'DELAY',       cat: 'Especial',    label: '⏳ DELAY',       bg: '#4c1d95', border: '#c084fc' },
    { code: 'SAVE',        cat: 'Especial',    label: '💾 SAVE',        bg: '#713f12', border: '#facc15' },
    { code: 'LINK',        cat: 'Especial',    label: '🔗 LINK',        bg: '#164e63', border: '#22d3ee' },
];

const BADGE_BY_CODE = Object.fromEntries(STACK_BADGE_CATALOG.map((b) => [b.code, b]));

const CARD_COLOR_HEX = {
    Red: '#ef4444',
    Blue: '#3b82f6',
    Yellow: '#facc15',
    Green: '#10b981',
    Black: '#64748b',
    Purple: '#a855f7',
    White: '#f8fafc',
};

function formatShortDp(dpVal) {
    const n = Number(dpVal);
    if (!Number.isFinite(n)) return '';
    if (n === 0) return '0';
    if (Math.abs(n) >= 1000) {
        const k = n / 1000;
        return `${Number.isInteger(k) ? k : k.toFixed(1).replace(/\.0$/, '')}k`;
    }
    return String(n);
}

function isAceOrBlastCard(card) {
    if (!card) return false;
    if (/\bACE\b/.test(card.name || '')) return true;
    const combined = `${card.main_effect || ''} ${card.alt_effect || ''}`;
    return /blast\s+digivolve|overflow\s*[＜<]/i.test(combined);
}

function buildColorDotsHtml(card) {
    const colors = [];
    if (card?.color) colors.push(card.color);
    if (card?.color2 && card.color2 !== card.color) colors.push(card.color2);
    if (!colors.length) colors.push('White');

    return `<span class="hud-color-dots">${colors.map((cName) => {
        const hex = CARD_COLOR_HEX[cName] || '#cbd5e1';
        const isLight = cName === 'White' || cName === 'Yellow';
        return `<span class="hud-color-dot${isLight ? ' light-dot' : ''}" style="background:${hex};"></span>`;
    }).join('')}</span>`;
}

function resolveHudTypeOrLevel(card, stack = null) {
    if (!card) return 'DIG';
    if (card.level != null && Number(card.level) > 0) {
        return `Lv.${Number(card.level)}`;
    }
    if (stack?.zone_kind === 'delay') return 'DLY';
    if (card.type === 'Digi-Egg') return 'Lv.2';
    if (card.type === 'Tamer') return 'TAM';
    if (card.type === 'Option') return 'OPT';
    if (card.type === 'Token' || stack?.top?.is_token) return 'TOK';
    return 'DIG';
}

function attachCombatCardHud(targetEl, card, mode = 'hand', stack = null, aceContainerEl = null) {
    if (!targetEl || !card) return;

    if (isAceOrBlastCard(card)) {
        const aceHost = aceContainerEl || targetEl;
        const acePill = document.createElement('span');
        acePill.className = 'combat-ace-pill';
        acePill.textContent = '⚡ACE';
        aceHost.appendChild(acePill);
    }

    const hud = document.createElement('div');
    hud.className = `combat-card-hud${mode === 'field' ? ' field-mode' : ''}`;

    const dotsHtml = buildColorDotsHtml(card);
    const lvOrType = resolveHudTypeOrLevel(card, stack);
    const hasPlayCost = card.play_cost != null && card.play_cost !== '';
    const hasEvoCost = card.evolution_cost != null && card.evolution_cost !== '';
    const hasAltEvo = Boolean(card.alt_effect && /digivolve/i.test(card.alt_effect));

    if (mode === 'field') {
        const baseDp = card.dp;
        const linkDpSum = (stack?.links || []).reduce((acc, lk) => acc + (Number(lk.card?.link_dp) || 0), 0);
        const dpMod = Number(stack?.dp_mod || 0);
        const netDelta = dpMod + linkDpSum;
        const showDp = baseDp != null || dpMod !== 0 || linkDpSum !== 0;
        const totalDp = showDp ? Math.max(0, (Number(baseDp) || 0) + netDelta) : null;
        const dpCls = netDelta > 0 ? 'buff' : (netDelta < 0 ? 'debuff' : '');

        hud.innerHTML = `
            <span class="hud-id-group">${dotsHtml}<span class="hud-lv-txt">${esc(lvOrType)}</span></span>
            ${hasPlayCost ? `<span class="hud-cost-p">P:${Number(card.play_cost)}</span>` : ''}
            ${showDp ? `<span class="hud-dp-txt ${dpCls}">${esc(formatShortDp(totalDp))}</span>` : ''}
        `;
        targetEl.appendChild(hud);
        return;
    }

    // Modo 'hand' (Mano, Reveladas, Búsquedas de Mazo/Seguridad, Trash y Fuentes)
    const hasBaseDp = card.dp != null && card.dp !== '';
    let evoLabel = '';
    if (hasEvoCost) {
        evoLabel = `E:${Number(card.evolution_cost)}${hasAltEvo ? '*' : ''}`;
    } else if (hasAltEvo) {
        evoLabel = 'E:*';
    }

    let evoDotHtml = '';
    if (evoLabel && card.evolution_color && card.evolution_color !== card.color) {
        const eHex = CARD_COLOR_HEX[card.evolution_color] || '#cbd5e1';
        const eLight = card.evolution_color === 'White' || card.evolution_color === 'Yellow';
        evoDotHtml = `<span class="hud-color-dot${eLight ? ' light-dot' : ''}" style="background:${eHex};width:5px;height:5px;"></span>`;
    }

    if (hasBaseDp) {
        const row2Html = (hasPlayCost || evoLabel)
            ? `<div class="combat-hud-row">
                <span>${hasPlayCost ? `<span class="hud-cost-p">P:${Number(card.play_cost)}</span>` : ''}</span>
                <span>${evoLabel ? `<span class="hud-cost-e">${evoDotHtml}${esc(evoLabel)}</span>` : ''}</span>
               </div>`
            : '';
        hud.innerHTML = `
            <div class="combat-hud-row">
                <span class="hud-id-group">${dotsHtml}<span class="hud-lv-txt">${esc(lvOrType)}</span></span>
                <span class="hud-dp-txt">${esc(formatShortDp(card.dp))}</span>
            </div>
            ${row2Html}
        `;
    } else {
        hud.innerHTML = `
            <div class="combat-hud-row">
                <span class="hud-id-group">${dotsHtml}<span class="hud-lv-txt">${esc(lvOrType)}</span></span>
                ${hasPlayCost ? `<span class="hud-cost-p">P:${Number(card.play_cost)}</span>` : ''}
            </div>
        `;
    }

    targetEl.appendChild(hud);
}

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
    if (visibilityWakeHandler) {
        document.removeEventListener('visibilitychange', visibilityWakeHandler);
        window.removeEventListener('focus', visibilityWakeHandler);
        visibilityWakeHandler = null;
    }
    if (heartbeatWorker) {
        try {
            heartbeatWorker.postMessage('stop');
            heartbeatWorker.terminate();
        } catch (_) {}
        heartbeatWorker = null;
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

                <!-- Franja de Efectos Globales Activos en Mesa -->
                <div id="global-effects-bar" class="global-effects-strip hidden"></div>

                <!-- Franja Dinámica de Preparación / Revelaciones / Combate / Propuestas -->
                <div id="shared-banner" class="shared-event-banner hidden"></div>

                <!-- Control Central: Memory Gauge + Fases + Contador Regresivo de Turno -->
                <div class="center-control-strip">
                    <div id="memory-gauge" class="memory-gauge-row" title="Haz clic en cualquier casilla para fijar la Memoria"></div>
                    <div class="phase-and-timer-row">
                        <div id="phase-controls" class="phase-pills"></div>
                        <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
                            <button type="button" id="btn-unsuspend-all" class="btn btn-sm" title="Enderezar todas mis cartas">🔄 Activar Todo</button>
                            <button type="button" id="btn-global-eff" class="btn btn-sm" title="Añadir recordatorio de efecto global en mesa (ej. Ice Wall!, Ruin Mode)">🌐 Efecto Global</button>
                            <button type="button" id="btn-spawn-token" class="btn btn-sm" title="Buscar e invocar Tokens oficiales en el campo">✨ Tokens</button>
                            <button type="button" id="btn-open-rules-match" class="btn btn-sm" title="Consultar PDFs de Reglas Oficiales">📜 Reglas</button>
                            <button type="button" id="btn-roll-die" class="btn btn-sm" title="Lanzar dado 1d6">🎲</button>
                            <button type="button" id="btn-flip-coin" class="btn btn-sm" title="Lanzar moneda">🪙</button>
                            <div id="turn-timer-box" class="turn-timer-box" title="Tiempo restante del turno actual (máx. 05:00 · al agotar pasa turno)">
                                <span>⏱️</span>
                                <span id="turn-timer-text">05:00</span>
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

    function setPreviewCard(card, stackContext = null) {
        if (!card) return;
        previewPane.innerHTML = '';

        const header = document.createElement('div');
        header.className = 'preview-top-header';

        const mini = createCardElement(card, {
            showRarityTag: false,
            onClick: () => openCardInspector(card),
        });

        const linkDpSum = (stackContext?.links || []).reduce((acc, lk) => acc + (Number(lk.card?.link_dp) || 0), 0);
        const dpMod = Number(stackContext?.dp_mod || 0);
        const chips = [];
        if (card.type) chips.push(card.type);
        if (card.color) chips.push(card.color2 ? `${card.color}/${card.color2}` : card.color);
        if (card.level != null) chips.push(`Lv.${card.level}`);
        if (card.dp != null || dpMod !== 0 || linkDpSum !== 0) {
            const totDp = Math.max(0, (Number(card.dp) || 0) + dpMod + linkDpSum);
            chips.push(dpMod !== 0 || linkDpSum !== 0 ? `${totDp} DP (Base ${card.dp || 0})` : `${totDp} DP`);
        }
        if (card.play_cost != null) chips.push(`Play ${card.play_cost}`);
        if (card.evolution_cost != null) {
            chips.push(`Evo ${card.evolution_cost}${card.evolution_level ? ' (Lv.' + card.evolution_level + ')' : ''}`);
        }
        if (card.stage) chips.push(card.stage);

        const traits = Array.isArray(card.digi_types) && card.digi_types.length
            ? card.digi_types.join(' / ')
            : '';

        const activeBadgesHtml = (stackContext?.badges || []).map((bCode) => {
            const def = BADGE_BY_CODE[bCode];
            if (!def) return '';
            return `<span class="stack-chip" style="background:${def.bg};border-color:${def.border};font-size:10px;">${esc(def.label)}</span>`;
        }).join(' ');

        const metaCol = document.createElement('div');
        metaCol.className = 'preview-meta-col';
        metaCol.innerHTML = `
            <div class="preview-card-code">${esc(card.card_number)}</div>
            <div class="preview-card-title">${esc(card.name)}</div>
            <div class="preview-stat-chips">
                ${chips.map((ch) => `<span class="preview-stat-chip">${esc(ch)}</span>`).join('')}
            </div>
            ${activeBadgesHtml ? `<div style="display:flex;flex-wrap:wrap;gap:3px;margin-top:2px;">${activeBadgesHtml}</div>` : ''}
            ${traits ? `<div style="font-size:11.5px;color:var(--text-muted);">${esc(traits)}</div>` : ''}
            <div>
                <button type="button" class="btn btn-sm" id="prev-open-full-btn" style="padding:3px 8px;font-size:11px;margin-top:2px;">🔍 Ampliar Carta</button>
            </div>
        `;
        metaCol.querySelector('#prev-open-full-btn')?.addEventListener('click', () => openCardInspector(card));
        header.append(mini, metaCol);

        // Construir lista acumulada de Efectos Heredados (ESS) y Links si es una unidad en campo
        let inheritedStackHtml = '';
        if (stackContext && Array.isArray(stackContext.sources) && stackContext.sources.length > 0) {
            const essBlocks = [...stackContext.sources].reverse().map((src, idx) => {
                const sc = src.card;
                if (!sc) return '';
                return `
                    <div style="padding:5px 0;border-top:${idx > 0 ? '1px dashed rgba(255,255,255,0.1)' : 'none'};">
                        <div style="font-size:11px;font-weight:800;color:var(--accent-gold);">${esc(sc.card_number)} · ${esc(sc.name)}</div>
                        <div style="font-size:12px;">${sc.source_effect ? formatEffectHtml(sc.source_effect) : '<span style="color:var(--text-muted);">Sin efecto heredado.</span>'}</div>
                    </div>
                `;
            }).join('');
            inheritedStackHtml = `
                <div class="preview-effect-block ess">
                    <div class="preview-effect-label">🧬 Efectos Heredados Activos en esta Pila (${stackContext.sources.length} fuentes)</div>
                    ${essBlocks}
                </div>
            `;
        }

        let linksStackHtml = '';
        if (stackContext && Array.isArray(stackContext.links) && stackContext.links.length > 0) {
            const lkBlocks = stackContext.links.map((lk) => {
                const lc = lk.card;
                if (!lc) return '';
                return `
                    <div style="padding:4px 0;">
                        <div style="font-size:11px;font-weight:800;color:var(--accent-cyan);">🔗 ${esc(lc.card_number)} · ${esc(lc.name)} ${lc.link_dp ? `(+$${lc.link_dp} DP)`.replace('$', '') : ''}</div>
                        <div style="font-size:12px;">${formatEffectHtml(lc.link_requirements || lc.source_effect || lc.main_effect)}</div>
                    </div>
                `;
            }).join('');
            linksStackHtml = `
                <div class="preview-effect-block">
                    <div class="preview-effect-label">🔗 Cartas Enlazadas (＜Link＞)</div>
                    ${lkBlocks}
                </div>
            `;
        }

        const effectsBody = document.createElement('div');
        effectsBody.className = 'preview-effects-body';
        effectsBody.innerHTML = `
            <div class="preview-effect-block">
                <div class="preview-effect-label">Efecto Principal</div>
                <div>${formatEffectHtml(card.main_effect)}</div>
            </div>
            ${inheritedStackHtml}
            ${linksStackHtml}
            ${card.source_effect ? `
            <div class="preview-effect-block ess">
                <div class="preview-effect-label">Heredado / Seguridad Propio de esta Carta</div>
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
                zoneKind: 'digimon',
                label: `[Breeding] ${snapshot.me.breeding.top.card?.name || 'Digimon'}`,
            });
        }
        snapshot.me.battle.forEach((st) => {
            if (st.top?.is_token || st.top?.card?.is_token) return;
            const prefix = st.zone_kind === 'tamer' ? '[Tamer · Save]' : (st.zone_kind === 'delay' ? '[Delay]' : '[Campo]');
            targets.push({
                uid: st.uid,
                zoneKind: st.zone_kind || 'digimon',
                label: `${prefix} ${st.top.card?.name || 'Carta'} (${st.top.card?.card_number || ''})`,
            });
        });
        return targets;
    }

    function openDnaDigivolveModal(instId, cardObj) {
        const digiStacks = (snapshot?.me?.battle || []).filter((s) => !s.top?.is_token && s.zone_kind !== 'tamer' && s.zone_kind !== 'delay');
        if (digiStacks.length < 2) {
            showToast('Necesitas al menos 2 Digimon en tu Battle Area para realizar DNA Digivolve.', 'error');
            return;
        }
        openModal(`🧬✨ DNA Digivolve (Jogress) — ${cardObj.name}`, (body) => {
            const optsHtml = digiStacks.map((s) => `<option value="${esc(s.uid)}">${esc(s.top.card?.name || 'Digimon')} (${esc(s.top.card?.card_number || '')} · ${esc(s.top.card?.color || '')} · Lv.${s.top.card?.level ?? '?'})</option>`).join('');
            body.innerHTML = `
                <p style="margin-top:0;font-size:13px;color:var(--text-muted);">
                    Selecciona los 2 Digimon de tu Battle Area que se fusionarán. La Pila 1 quedará arriba de las fuentes, la Pila 2 abajo, y <strong>${esc(cardObj.name)}</strong> entrará <strong>enderezado (activo)</strong> encima.
                </p>
                <div class="form-group">
                    <label class="field-label">1.ª Pila Material (Queda arriba en las fuentes)</label>
                    <select id="dna-st-1">${optsHtml}</select>
                </div>
                <div class="form-group">
                    <label class="field-label">2.ª Pila Material (Queda al fondo de las fuentes)</label>
                    <select id="dna-st-2">${optsHtml}</select>
                </div>
                <label style="display:inline-flex;align-items:center;gap:6px;font-size:13px;cursor:pointer;margin-bottom:14px;">
                    <input type="checkbox" id="dna-draw-chk" checked style="width:auto;"> Robar +1 carta por evolución (Regla Oficial)
                </label>
                <div style="display:flex;justify-content:flex-end;gap:8px;">
                    <button type="button" class="btn" id="dna-cancel">Cancelar</button>
                    <button type="button" class="btn btn-primary" id="dna-confirm">🧬✨ Ejecutar DNA Digivolve</button>
                </div>
            `;
            const s1 = body.querySelector('#dna-st-1');
            const s2 = body.querySelector('#dna-st-2');
            if (digiStacks[1]) s2.value = digiStacks[1].uid;
            body.querySelector('#dna-cancel')?.addEventListener('click', closeModal);
            body.querySelector('#dna-confirm')?.addEventListener('click', async () => {
                if (s1.value === s2.value) {
                    showToast('Elige 2 Digimon distintos.', 'error');
                    return;
                }
                const res = await sendAction('dna_digivolve', {
                    instance_id: instId,
                    first_stack_uid: s1.value,
                    second_stack_uid: s2.value,
                    draw_bonus: body.querySelector('#dna-draw-chk').checked,
                });
                if (res) closeModal();
            });
        }, '560px');
    }

    function openDigiXrosModal(instId, cardObj) {
        const candidates = [];
        (snapshot?.me?.hand || []).forEach((h) => {
            if (h.id !== instId && h.card) candidates.push({ id: h.id, zone: 'Mano', card: h.card });
        });
        (snapshot?.me?.battle || []).forEach((st) => {
            if (!st.top?.is_token && st.top?.card) {
                candidates.push({ id: st.top.id, zone: 'Campo', card: st.top.card });
            }
            (st.sources || []).forEach((src) => {
                if (src.card) candidates.push({ id: src.id, zone: `Debajo de ${st.top?.card?.name || 'Tamer'}`, card: src.card });
            });
        });
        (snapshot?.me?.trash || []).forEach((t) => {
            if (t.id !== instId && t.card) candidates.push({ id: t.id, zone: 'Trash', card: t.card });
        });

        const selectedIds = [];
        openModal(`⚡ Jugar con DigiXros / Assembly — ${cardObj.name}`, (body) => {
            body.innerHTML = `
                <p style="margin-top:0;font-size:12.5px;color:var(--text-muted);">
                    ${cardObj.xros_req ? `<strong>Requisitos:</strong> ${esc(cardObj.xros_req)}<br>` : ''}
                    Haz clic en las cartas de tu Mano, Campo, debajo de Tamers o Trash en el orden en que irán apiladas debajo de <strong>${esc(cardObj.name)}</strong>:
                </p>
                <div id="xros-sel-lbl" style="font-size:12.5px;font-weight:800;color:var(--accent-gold);margin-bottom:8px;">Materiales seleccionados: 0</div>
                <div id="xros-grid" class="cards-grid compact" style="max-height:46vh;overflow-y:auto;"></div>
                <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px;">
                    <button type="button" class="btn" id="xros-cancel">Cancelar</button>
                    <button type="button" class="btn btn-primary" id="xros-confirm">⚡ Desplegar con Materiales</button>
                </div>
            `;
            const grid = body.querySelector('#xros-grid');
            const lbl = body.querySelector('#xros-sel-lbl');
            candidates.forEach((cand) => {
                const cell = document.createElement('div');
                cell.style.display = 'flex';
                cell.style.flexDirection = 'column';
                cell.style.gap = '3px';
                const badge = document.createElement('div');
                badge.style.fontSize = '10px';
                badge.style.textAlign = 'center';
                badge.textContent = `[${cand.zone}] ${cand.card.name}`;
                const el = createCardElement(cand.card, {
                    showRarityTag: false,
                    onClick: () => {
                        const i = selectedIds.indexOf(cand.id);
                        if (i >= 0) selectedIds.splice(i, 1);
                        else selectedIds.push(cand.id);
                        el.style.outline = selectedIds.includes(cand.id) ? '3px solid var(--accent-gold)' : '';
                        lbl.textContent = `Materiales seleccionados: ${selectedIds.length}`;
                    },
                    onContextMenu: () => openCardInspector(cand.card),
                });
                cell.append(el, badge);
                grid.appendChild(cell);
            });
            body.querySelector('#xros-cancel')?.addEventListener('click', closeModal);
            body.querySelector('#xros-confirm')?.addEventListener('click', async () => {
                const res = await sendAction('digixros_play', {
                    instance_id: instId,
                    material_ids: selectedIds,
                    suspended: false,
                });
                if (res) closeModal();
            });
        }, '860px');
    }

    function openOrderCardsModal(cardsList, defaultDest = 'deck_bottom', titleTxt = 'Ordenar Cartas al Devolver') {
        const ordered = [...cardsList];
        openModal(`🔢 ${titleTxt}`, (body) => {
            const draw = () => {
                body.innerHTML = `
                    <p style="margin-top:0;font-size:12.5px;color:var(--text-muted);">
                        Usa <strong>◀ / ▶</strong> para fijar el orden exacto (<code>#1</code> irá primero arriba o primero hacia el fondo según el destino):
                    </p>
                    <div id="ord-grid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:10px;margin-bottom:14px;"></div>
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                        <select id="ord-dest" style="max-width:280px;">
                            <option value="deck_bottom" ${defaultDest === 'deck_bottom' ? 'selected' : ''}>📚 Enviar al FONDO del Mazo Principal</option>
                            <option value="deck_top" ${defaultDest === 'deck_top' ? 'selected' : ''}>📚 Enviar al TOPE del Mazo Principal</option>
                            <option value="security_bottom" ${defaultDest === 'security_bottom' ? 'selected' : ''}>🛡️ Enviar al FONDO de Seguridad</option>
                            <option value="security_top" ${defaultDest === 'security_top' ? 'selected' : ''}>🛡️ Enviar al TOPE de Seguridad</option>
                        </select>
                        <button type="button" id="ord-confirm" class="btn btn-primary">✓ Confirmar Orden y Enviar</button>
                    </div>
                `;
                const g = body.querySelector('#ord-grid');
                ordered.forEach((it, idx) => {
                    const box = document.createElement('div');
                    box.className = 'stat-card';
                    box.style.padding = '6px';
                    box.style.display = 'flex';
                    box.style.flexDirection = 'column';
                    box.style.gap = '5px';
                    const topLbl = document.createElement('div');
                    topLbl.style.fontWeight = '900';
                    topLbl.style.fontSize = '12px';
                    topLbl.style.textAlign = 'center';
                    topLbl.style.color = 'var(--accent-gold)';
                    topLbl.textContent = `Orden #${idx + 1}`;
                    const cEl = createCardElement(it.card, { showRarityTag: false, onClick: () => openCardInspector(it.card) });
                    const btns = document.createElement('div');
                    btns.style.display = 'flex';
                    btns.style.justifyContent = 'space-between';
                    const bL = document.createElement('button');
                    bL.type = 'button'; bL.className = 'btn btn-sm'; bL.textContent = '◀'; bL.disabled = idx === 0;
                    bL.addEventListener('click', () => { [ordered[idx - 1], ordered[idx]] = [ordered[idx], ordered[idx - 1]]; draw(); });
                    const bR = document.createElement('button');
                    bR.type = 'button'; bR.className = 'btn btn-sm'; bR.textContent = '▶'; bR.disabled = idx === ordered.length - 1;
                    bR.addEventListener('click', () => { [ordered[idx + 1], ordered[idx]] = [ordered[idx], ordered[idx + 1]]; draw(); });
                    btns.append(bL, bR);
                    box.append(topLbl, cEl, btns);
                    g.appendChild(box);
                });
                body.querySelector('#ord-confirm').addEventListener('click', async () => {
                    const dest = body.querySelector('#ord-dest').value;
                    const res = await sendAction('return_ordered', {
                        instance_ids: ordered.map((x) => x.id),
                        destination: dest,
                    });
                    if (res) closeModal();
                });
            };
            draw();
        }, '760px');
    }

    function buildMoveMenuItemsForOwnedCard(instId, cardObj, originZone) {
        const items = [];
        const myTargets = getMyTargetsList();
        const digiBattleTargets = (snapshot?.me?.battle || []).filter((s) => !s.top?.is_token && s.zone_kind !== 'tamer' && s.zone_kind !== 'delay');

        if (originZone === 'deck') {
            items.push({
                label: '📢✋ Mostrar al Rival, Llevar a Mano y Barajar',
                onClick: () => sendAction('reveal_and_take', { instance_ids: [instId], shuffle_after: true }),
            });
            items.push({
                label: '📢✋ Mostrar al Rival y Llevar a Mano (Sin barajar)',
                onClick: () => sendAction('reveal_and_take', { instance_ids: [instId], shuffle_after: false }),
            });
            items.push({ divider: true });
        }

        if (cardObj?.type !== 'Digi-Egg') {
            items.push({
                label: '▶ Jugar al Battle Area',
                onClick: () => sendAction('move_card', { instance_id: instId, to: 'battle' }),
            });
            items.push({
                label: '▶ Jugar Suspendido (Girado) al Battle Area',
                onClick: () => sendAction('move_card', { instance_id: instId, to: 'battle', suspended: true }),
            });
            if (originZone === 'hand' || originZone === 'trash') {
                items.push({
                    label: '⚡ Jugar con DigiXros / Assembly (Elegir materiales)...',
                    onClick: () => openDigiXrosModal(instId, cardObj),
                });
                if (digiBattleTargets.length >= 2 && cardObj?.type === 'Digimon') {
                    items.push({
                        label: '🧬✨ DNA Digivolve (Fusionar 2 Digimon en Campo)...',
                        onClick: () => openDnaDigivolveModal(instId, cardObj),
                    });
                }
            }
        }

        if (!snapshot.me.breeding) {
            items.push({
                label: '🥚 Colocar en Breeding Area',
                onClick: () => sendAction('move_card', { instance_id: instId, to: 'breeding' }),
            });
        }

        if (myTargets.length > 0) {
            items.push({ divider: true });
            myTargets.forEach((t) => {
                if (cardObj?.type !== 'Digi-Egg' && t.zoneKind !== 'tamer' && t.zoneKind !== 'delay') {
                    items.push({
                        label: `🧬 Digievolucionar (+Robar 1) → ${t.label}`,
                        onClick: () => sendAction('move_card', { instance_id: instId, to: 'digivolve', target_uid: t.uid, draw_bonus: true }),
                    });
                    items.push({
                        label: `🧬 Digievolucionar (sin robar) → ${t.label}`,
                        onClick: () => sendAction('move_card', { instance_id: instId, to: 'digivolve', target_uid: t.uid, draw_bonus: false }),
                    });
                }
                items.push({
                    label: `📥 Poner Debajo (Fuente / Save) → ${t.label}`,
                    onClick: () => sendAction('move_card', { instance_id: instId, to: 'source_bottom', target_uid: t.uid }),
                });
                if (cardObj?.type !== 'Digi-Egg' && t.zoneKind === 'digimon' && t.uid !== snapshot?.me?.breeding?.uid) {
                    items.push({
                        label: `🔗 Conectar como ＜Link＞ → ${t.label}`,
                        onClick: () => sendAction('attach_link', { instance_id: instId, target_uid: t.uid }),
                    });
                }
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
        const zoneLabels = {
            security: '🛡️ Inspección Privada de tu Seguridad',
            egg_deck: `🥚 Inspección de tu Digi-Egg Deck (${pv.cards.length} cartas)`,
            deck: `🔍 Inspección de tu Mazo Principal (${pv.cards.length} cartas)`,
        };
        const title = zoneLabels[pv.zone] || zoneLabels.deck;
        const shuffleAction = pv.zone === 'security'
            ? 'shuffle_security'
            : (pv.zone === 'egg_deck' ? 'shuffle_egg_deck' : 'shuffle_deck');
        const shuffleLabel = pv.zone === 'security'
            ? 'Seguridad'
            : (pv.zone === 'egg_deck' ? 'Digi-Egg Deck' : 'Mazo');

        openModal(title, (body) => {
            let remainingEntries = [...pv.cards];
            body.innerHTML = `
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;flex-wrap:wrap;gap:8px;">
                    <input type="text" id="pv-search-input" placeholder="🔍 Filtrar por nombre, código, color o rasgo..." style="max-width:310px;">
                    <div style="display:flex;gap:6px;flex-wrap:wrap;">
                        ${pv.mode !== 'all' && remainingEntries.length > 1 ? `
                            <button type="button" id="pv-order-return-btn" class="btn btn-warning btn-sm">🔢 Ordenar y Devolver Restantes</button>
                        ` : ''}
                        <button type="button" id="pv-shuffle-close-btn" class="btn btn-primary btn-sm">
                            🔀 Barajar ${shuffleLabel} y Cerrar
                        </button>
                    </div>
                </div>
                <div style="font-size:11.5px;color:var(--text-muted);margin-bottom:8px;">
                    Haz clic en cualquier carta: si la carta buscada requiere validación, usa <strong>📢✋ Mostrar al Rival, Llevar a Mano y Barajar</strong>.
                </div>
                <div id="pv-grid" class="cards-grid compact" style="max-height:58vh;overflow-y:auto;"></div>
            `;
            const grid = body.querySelector('#pv-grid');
            const filterInp = body.querySelector('#pv-search-input');

            const drawEntries = (term = '') => {
                const q = term.trim().toLowerCase();
                grid.innerHTML = '';
                remainingEntries
                    .filter((entry) => {
                        if (!q) return true;
                        const c = entry.card || {};
                        const traits = Array.isArray(c.digi_types) ? c.digi_types.join(' ') : '';
                        return (
                            (c.name || '').toLowerCase().includes(q) ||
                            (c.card_number || '').toLowerCase().includes(q) ||
                            (c.color || '').toLowerCase().includes(q) ||
                            (c.type || '').toLowerCase().includes(q) ||
                            traits.toLowerCase().includes(q)
                        );
                    })
                    .forEach((entry) => {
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
                                                    const shouldAutoClose = String(it.label || '').includes('Barajar');
                                                    await it.onClick();
                                                    remainingEntries = remainingEntries.filter((x) => x.id !== entry.id);
                                                    if (shouldAutoClose || remainingEntries.length === 0) {
                                                        closeModal();
                                                    } else {
                                                        drawEntries(filterInp.value);
                                                    }
                                                },
                                            }
                                            : it
                                    ))
                                );
                            },
                            onContextMenu: () => openCardInspector(entry.card),
                        });
                        attachCombatCardHud(cEl, entry.card, 'hand');
                        const lbl = document.createElement('div');
                        lbl.style.fontSize = '11px';
                        lbl.style.textAlign = 'center';
                        lbl.textContent = `Pos #${entry.position}${entry.face_up ? ' (Boca Arriba)' : ''}`;
                        cell.append(cEl, lbl);
                        grid.appendChild(cell);
                    });
            };

            filterInp.addEventListener('input', () => drawEntries(filterInp.value));
            drawEntries();

            body.querySelector('#pv-order-return-btn')?.addEventListener('click', () => {
                closeModal();
                const defDest = pv.zone === 'security' ? 'security_bottom' : 'deck_bottom';
                openOrderCardsModal(remainingEntries, defDest, 'Ordenar Cartas Inspeccionadas');
            });

            body.querySelector('#pv-shuffle-close-btn').addEventListener('click', async () => {
                await sendAction(shuffleAction);
                closeModal();
            });
        }, '920px');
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
                attachCombatCardHud(el, item.card, 'hand');
                grid.appendChild(el);
            });
            body.appendChild(grid);
        }, '880px');
    }

    function openStackSourcesModal(initialStack, isMine) {
        const findLatestStack = () => {
            if (!snapshot) return initialStack;
            const pool = isMine ? snapshot.me : snapshot.rival;
            if (pool.breeding?.uid === initialStack.uid) return pool.breeding;
            return (pool.battle || []).find((s) => s.uid === initialStack.uid) || null;
        };

        openModal(`🧬 Pila Completa — ${initialStack.top.card?.name || 'Unidad'}`, (body) => {
            const renderLayers = () => {
                const stack = findLatestStack();
                if (!stack) {
                    closeModal();
                    return;
                }
                const allLayers = [
                    { role: '👑 Carta Superior (Activa)', item: stack.top, isTop: true },
                    ...(stack.links || []).map((lk, idx) => ({
                        role: `🔗 Link #${idx + 1}`,
                        item: lk,
                        isTop: false,
                    })),
                    ...[...stack.sources].reverse().map((s, idx) => ({
                        role: idx === 0 ? `🧬 Fuente Superior (#${stack.sources.length})` : (idx === stack.sources.length - 1 ? '🥚 Fuente Inferior (#1)' : `🧬 Fuente #${stack.sources.length - idx}`),
                        item: s,
                        isTop: false,
                    })),
                ];

                body.innerHTML = `
                    ${isMine && stack.sources.length > 0 ? `
                    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px;">
                        <button type="button" class="btn btn-sm" id="src-strip-bot-1">🗑️ Quitar 1 Fuente Inferior</button>
                        <button type="button" class="btn btn-sm" id="src-strip-bot-2">🗑️ Quitar 2 Fuentes Inferiores</button>
                        <button type="button" class="btn btn-sm" id="src-strip-top-1">🗑️ Quitar 1 Fuente Superior</button>
                        <button type="button" class="btn btn-warning btn-sm" id="src-dedigi-1">⬇️ ＜De-Digivolve 1＞</button>
                    </div>
                    ` : (!isMine ? `
                    <div style="font-size:12px;color:var(--text-muted);margin-bottom:10px;">
                        💡 Haz clic en cualquier fuente del rival para <strong>🎯 Señalarla como Objetivo</strong> (ej. quitar esa fuente) o inspeccionarla.
                    </div>
                    ` : '')}
                    <div id="src-layers-grid" class="cards-grid compact"></div>
                `;

                body.querySelector('#src-strip-bot-1')?.addEventListener('click', async () => {
                    await sendAction('strip_sources', { stack_uid: stack.uid, from: 'bottom', count: 1, to: 'trash' });
                    renderLayers();
                });
                body.querySelector('#src-strip-bot-2')?.addEventListener('click', async () => {
                    await sendAction('strip_sources', { stack_uid: stack.uid, from: 'bottom', count: 2, to: 'trash' });
                    renderLayers();
                });
                body.querySelector('#src-strip-top-1')?.addEventListener('click', async () => {
                    await sendAction('strip_sources', { stack_uid: stack.uid, from: 'top', count: 1, to: 'trash' });
                    renderLayers();
                });
                body.querySelector('#src-dedigi-1')?.addEventListener('click', async () => {
                    await sendAction('de_digivolve', { stack_uid: stack.uid, count: 1 });
                    renderLayers();
                });

                const grid = body.querySelector('#src-layers-grid');
                allLayers.forEach((layer) => {
                    const wrap = document.createElement('div');
                    wrap.style.display = 'flex';
                    wrap.style.flexDirection = 'column';
                    wrap.style.gap = '4px';
                    const el = createCardElement(layer.item.card, {
                        onClick: (ev) => {
                            ev.stopPropagation();
                            if (!isMine) {
                                showContextMenu(ev.clientX, ev.clientY, `${layer.role}: ${layer.item.card?.name || ''}`, [
                                    {
                                        label: `🎯 Señalar esta carta al Rival (Quitar fuente / Efecto)`,
                                        onClick: async () => {
                                            await sendAction('ping_target', {
                                                target_slot: snapshot.rival_slot,
                                                stack_uid: stack.uid,
                                                target_label: `${layer.role} [${layer.item.card?.name || ''}] de ${stack.top.card?.name || 'Digimon'}`,
                                                reason: 'Quitar esta fuente / Efecto',
                                            });
                                            closeModal();
                                        },
                                    },
                                    { label: '🔍 Inspeccionar Carta Completa', onClick: () => openCardInspector(layer.item.card) },
                                ]);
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
                                                renderLayers();
                                            },
                                        }
                                        : it
                                ))
                            );
                        },
                        onContextMenu: () => openCardInspector(layer.item.card),
                    });
                    attachCombatCardHud(el, layer.item.card, 'hand');
                    const cap = document.createElement('div');
                    cap.style.fontSize = '11px';
                    cap.style.fontWeight = '700';
                    cap.style.textAlign = 'center';
                    cap.textContent = layer.role;
                    wrap.append(el, cap);
                    grid.appendChild(wrap);
                });
            };
            renderLayers();
        }, '880px');
    }

    function openStackCountersModal(stack) {
        const selectedBadges = new Set(Array.isArray(stack.badges) ? stack.badges : []);
        const baseDp = Number(stack.top?.card?.dp || 0);
        const linkDpSum = (stack.links || []).reduce((acc, lk) => acc + (Number(lk.card?.link_dp) || 0), 0);
        const categories = ['Defensa', 'Ofensiva', 'Restricción', 'Especial'];

        openModal(`🏷️ Efectos (Badges Fijos) y Modificadores — ${stack.top.card?.name || 'Unidad'}`, (body) => {
            body.innerHTML = `
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:12px;">
                    <div class="stat-card">
                        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
                            <label class="field-label" style="margin:0;">⚡ Modificador de DP (±X DP)</label>
                            <span id="stk-dp-live-preview" style="font-size:12px;font-weight:900;color:var(--accent-green);"></span>
                        </div>
                        <div style="display:flex;gap:4px;flex-wrap:wrap;margin-bottom:6px;">
                            <button type="button" class="btn btn-sm" data-dpadd="-5000">-5k</button>
                            <button type="button" class="btn btn-sm" data-dpadd="-3000">-3k</button>
                            <button type="button" class="btn btn-sm" data-dpadd="-2000">-2k</button>
                            <button type="button" class="btn btn-sm" data-dpadd="-1000">-1k</button>
                            <button type="button" class="btn btn-sm" data-dpset="0">0</button>
                            <button type="button" class="btn btn-sm" data-dpadd="1000">+1k</button>
                            <button type="button" class="btn btn-sm" data-dpadd="2000">+2k</button>
                            <button type="button" class="btn btn-sm" data-dpadd="3000">+3k</button>
                            <button type="button" class="btn btn-sm" data-dpadd="5000">+5k</button>
                        </div>
                        <input type="number" id="stk-dp-input" step="1000" value="${stack.dp_mod || 0}">
                    </div>

                    <div class="stat-card">
                        <label class="field-label">💥 Modificador Security Attack (±Sec.A)</label>
                        <div style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:6px;">
                            <button type="button" class="btn btn-sm" data-secset="-2">Sec -2</button>
                            <button type="button" class="btn btn-sm" data-secset="-1">Sec -1</button>
                            <button type="button" class="btn btn-sm" data-secset="0">Normal (0)</button>
                            <button type="button" class="btn btn-sm" data-secset="1">Sec +1</button>
                            <button type="button" class="btn btn-sm" data-secset="2">Sec +2</button>
                        </div>
                        <input type="number" id="stk-sec-input" min="-10" max="10" value="${stack.sec_mod || 0}">
                    </div>
                </div>

                <div style="margin-bottom:10px;">
                    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
                        <label class="field-label" style="margin:0;">🏷️ Activar / Desactivar Badges Visuales por Efecto (Fijos hasta apagarlos)</label>
                        <button type="button" id="stk-clear-all-btn" class="btn btn-sm">🧹 Limpiar Todo</button>
                    </div>
                    ${categories.map((cat) => `
                        <div style="margin-bottom:8px;">
                            <div style="font-size:10.5px;font-weight:800;color:var(--text-muted);text-transform:uppercase;margin-bottom:4px;">${esc(cat)}</div>
                            <div class="badge-palette-grid">
                                ${STACK_BADGE_CATALOG.filter((b) => b.cat === cat).map((b) => {
                                    const isAct = selectedBadges.has(b.code);
                                    return `
                                        <button type="button" class="badge-toggle-btn ${isAct ? 'active' : ''}" data-bcode="${b.code}"
                                            style="${isAct ? `background:${b.bg};border-color:${b.border};` : ''}">
                                            <span>${esc(b.label)}</span>
                                            <span>${isAct ? '✓' : ''}</span>
                                        </button>
                                    `;
                                }).join('')}
                            </div>
                        </div>
                    `).join('')}
                </div>

                <div style="display:flex;gap:10px;align-items:end;justify-content:space-between;flex-wrap:wrap;">
                    <div style="flex:1;min-width:200px;">
                        <label class="field-label">Nota Libre Adicional (opcional)</label>
                        <input type="text" id="stk-note-input" maxlength="50" value="${esc(stack.note || '')}" placeholder="Ej. No puede ser devuelto a mano...">
                    </div>
                    <button type="button" id="stk-save-meta" class="btn btn-primary">💾 Aplicar Badges y Contadores</button>
                </div>
            `;

            const dpIn = body.querySelector('#stk-dp-input');
            const secIn = body.querySelector('#stk-sec-input');
            const noteIn = body.querySelector('#stk-note-input');
            const dpPreview = body.querySelector('#stk-dp-live-preview');

            const syncDpPreview = () => {
                const mod = Number(dpIn.value) || 0;
                const tot = Math.max(0, baseDp + linkDpSum + mod);
                const sign = mod > 0 ? `+${mod}` : String(mod);
                dpPreview.textContent = mod === 0
                    ? `Total: ${tot} DP`
                    : `${tot} DP [Badge: ${sign} DP]`;
                dpPreview.style.color = mod > 0 ? '#4ade80' : (mod < 0 ? '#f87171' : 'var(--text-muted)');
            };

            body.querySelectorAll('[data-dpadd]').forEach((b) => {
                b.addEventListener('click', () => {
                    dpIn.value = String((Number(dpIn.value) || 0) + Number(b.dataset.dpadd));
                    syncDpPreview();
                });
            });
            body.querySelector('[data-dpset]')?.addEventListener('click', () => { dpIn.value = '0'; syncDpPreview(); });
            dpIn.addEventListener('input', syncDpPreview);
            syncDpPreview();

            body.querySelectorAll('[data-secset]').forEach((b) => {
                b.addEventListener('click', () => { secIn.value = b.dataset.secset; });
            });

            body.querySelectorAll('[data-bcode]').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const code = btn.dataset.bcode;
                    const def = BADGE_BY_CODE[code];
                    if (selectedBadges.has(code)) {
                        selectedBadges.delete(code);
                        btn.classList.remove('active');
                        btn.style.background = '';
                        btn.style.borderColor = '';
                        btn.lastElementChild.textContent = '';
                    } else {
                        if (selectedBadges.size >= 12) {
                            showToast('Máximo 12 badges simultáneos en una misma unidad.', 'error');
                            return;
                        }
                        selectedBadges.add(code);
                        btn.classList.add('active');
                        btn.style.background = def.bg;
                        btn.style.borderColor = def.border;
                        btn.lastElementChild.textContent = '✓';
                    }
                });
            });

            body.querySelector('#stk-clear-all-btn')?.addEventListener('click', () => {
                selectedBadges.clear();
                dpIn.value = '0';
                secIn.value = '0';
                noteIn.value = '';
                syncDpPreview();
                body.querySelectorAll('[data-bcode]').forEach((btn) => {
                    btn.classList.remove('active');
                    btn.style.background = '';
                    btn.style.borderColor = '';
                    btn.lastElementChild.textContent = '';
                });
            });

            body.querySelector('#stk-save-meta').addEventListener('click', async () => {
                await sendAction('update_stack', {
                    stack_uid: stack.uid,
                    dp_mod: Number(dpIn.value) || 0,
                    sec_mod: Number(secIn.value) || 0,
                    note: noteIn.value.trim(),
                    badges: Array.from(selectedBadges),
                });
                closeModal();
            });
        }, '780px');
    }

    function openGlobalEffectModal() {
        const presets = [
            '❄️ Ice Wall!: Rival pierde 2 de Memoria al atacar',
            '🔥 Ruin Mode: -5000 DP a todo el campo rival',
            '🛡️ Mis Digimon ganan +2000 DP y ＜Blocker＞',
            '🚫 Rival no puede jugar Digimon por efectos',
            '⚡ Mis Digimon ganan ＜Security A. +1＞',
            '🔒 Rival no puede reducir costes de evolución',
        ];
        openModal('🌐 Añadir Recordatorio de Efecto Global en Mesa', (body) => {
            body.innerHTML = `
                <p style="margin-top:0;font-size:12.5px;color:var(--text-muted);">
                    Publica un recordatorio visible para ambos jugadores en la franja superior del tablero (puedes cerrarlo con <code>✕</code> cuando termine su duración):
                </p>
                <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px;">
                    ${presets.map((p) => `<button type="button" class="btn btn-sm" data-ge-preset="${esc(p)}">${esc(p)}</button>`).join('')}
                </div>
                <div class="form-group">
                    <label class="field-label">Texto del Efecto Global</label>
                    <input type="text" id="ge-text-inp" maxlength="95" placeholder="Ej. Crimson Blaze: Rival no puede jugar Digimon por efectos este turno">
                </div>
                <div style="display:flex;justify-content:flex-end;gap:8px;">
                    <button type="button" class="btn" id="ge-cancel">Cancelar</button>
                    <button type="button" class="btn btn-primary" id="ge-confirm">🌐 Publicar en Mesa</button>
                </div>
            `;
            const inp = body.querySelector('#ge-text-inp');
            body.querySelectorAll('[data-ge-preset]').forEach((b) => {
                b.addEventListener('click', () => { inp.value = b.dataset.gePreset; });
            });
            body.querySelector('#ge-cancel')?.addEventListener('click', closeModal);
            body.querySelector('#ge-confirm')?.addEventListener('click', async () => {
                if (!inp.value.trim()) return;
                const res = await sendAction('add_global_effect', { text: inp.value.trim() });
                if (res) closeModal();
            });
        }, '620px');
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

        // Mira visual si esta unidad fue señalada como objetivo recientemente
        const approxNowSec = Math.floor((Date.now() + serverOffsetMs) / 1000);
        const ping = snapshot?.target_ping;
        if (ping && ping.stack_uid === stack.uid && (approxNowSec - Number(ping.ts || 0)) <= 22) {
            el.classList.add('pinged-target');
            const ret = document.createElement('span');
            ret.className = 'target-ping-reticle';
            ret.textContent = `🎯 ${ping.reason || 'Objetivo'}`;
            el.appendChild(ret);
        }

        // Indicador escalonado de fuentes debajo con el color real de cada carta fuente
        if (stack.sources.length > 0) {
            const peek = document.createElement('div');
            peek.className = 'stack-sources-peek';
            stack.sources.slice(-5).reverse().forEach((src) => {
                const pip = document.createElement('span');
                pip.className = 'source-bar-pip';
                const cHex = CARD_COLOR_HEX[src.card?.color] || '#38bdf8';
                pip.style.background = cHex;
                pip.title = `${src.card?.card_number || ''} ${src.card?.name || ''}`;
                peek.appendChild(pip);
            });
            el.appendChild(peek);
        }

        // Solapa lateral si tiene cartas conectadas con <Link>
        if (Array.isArray(stack.links) && stack.links.length > 0) {
            const lkSide = document.createElement('div');
            lkSide.className = 'stack-link-side';
            lkSide.textContent = `LINK${stack.links.length > 1 ? 'x' + stack.links.length : ''}`;
            el.appendChild(lkSide);
        }

        const topWrap = document.createElement('div');
        topWrap.className = 'stack-top-wrap';

        // Indicador sutil de Mareo de Invocación si fue jugado este turno y no tiene badge RUSH ni VORTEX
        const activeBadgesList = Array.isArray(stack.badges) ? stack.badges : [];
        if (
            !isBreeding &&
            stack.zone_kind === 'digimon' &&
            Number(stack.entered_turn) > 0 &&
            Number(stack.entered_turn) === Number(snapshot?.turn_number) &&
            !activeBadgesList.includes('RUSH') &&
            !activeBadgesList.includes('VORTEX')
        ) {
            const sick = document.createElement('span');
            sick.className = 'summon-sick-icon';
            sick.title = 'Jugado este turno (mareo de invocación salvo Rush / Vortex)';
            sick.textContent = '💤';
            topWrap.appendChild(sick);
        }

        const cardNode = createCardElement(stack.top.card, {
            showRarityTag: false,
            onClick: (ev) => {
                ev.stopPropagation();
                setPreviewCard(stack.top.card, stack);
                if (!isMine) {
                    const uName = stack.top.card?.name || 'Unidad Rival';
                    const rivalMenu = [
                        {
                            label: '🎯 Señalar Objetivo: Eliminar / Destruir',
                            onClick: () => sendAction('ping_target', { target_slot: snapshot.rival_slot, stack_uid: stack.uid, target_label: uName, reason: 'Eliminar' }),
                        },
                        {
                            label: '🎯 Señalar Objetivo: Reducir -DP / Debuff',
                            onClick: () => sendAction('ping_target', { target_slot: snapshot.rival_slot, stack_uid: stack.uid, target_label: uName, reason: '-DP / Efecto' }),
                        },
                        {
                            label: '🎯 Señalar Objetivo: Quitar Fuente / De-Digivolve',
                            onClick: () => sendAction('ping_target', { target_slot: snapshot.rival_slot, stack_uid: stack.uid, target_label: uName, reason: 'Quitar Fuente / De-Digivolve' }),
                        },
                        {
                            label: '🎯 Señalar Objetivo: Suspender / Stun (No Activa)',
                            onClick: () => sendAction('ping_target', { target_slot: snapshot.rival_slot, stack_uid: stack.uid, target_label: uName, reason: 'Suspender / Stun' }),
                        },
                        { divider: true },
                        { label: `🧬 Ver Fuentes (${stack.sources.length}) / Señalar Fuente Específica...`, onClick: () => openStackSourcesModal(stack, false) },
                        { label: '🔍 Inspeccionar Carta en Grande', onClick: () => openCardInspector(stack.top.card) },
                    ];
                    showContextMenu(ev.clientX, ev.clientY, uName, rivalMenu);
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
                    if (stack.zone_kind !== 'tamer' && stack.zone_kind !== 'delay') {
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
                    }
                    if (snapshot.combat && snapshot.combat.attacker_slot !== snapshot.viewer_slot) {
                        items.push({
                            label: '🛡️ Interceptar Ataque con ＜Blocker＞',
                            onClick: () => sendAction('declare_block', { blocker_uid: stack.uid }),
                        });
                    }
                }

                items.push({ divider: true });
                items.push({
                    label: '🏷️ Badges de Efectos y ±DP / ±Sec.A...',
                    onClick: () => openStackCountersModal(stack),
                });
                items.push({
                    label: activeBadgesList.includes('BLOCKER') ? '🛡️ Quitar Badge BLOCKER' : '🛡️ Activar Badge BLOCKER',
                    onClick: () => sendAction('update_stack', { stack_uid: stack.uid, toggle_badge: 'BLOCKER' }),
                });
                items.push({
                    label: `🧬 Ver / Quitar Fuentes (${stack.sources.length})${stack.links?.length ? ` · Links (${stack.links.length})` : ''}...`,
                    onClick: () => openStackSourcesModal(stack, true),
                });
                if (stack.sources.length > 0) {
                    items.push({ label: '⬇️ Aplicar ＜De-Digivolve 1＞', onClick: () => sendAction('de_digivolve', { stack_uid: stack.uid, count: 1 }) });
                    if (stack.sources.length >= 2) {
                        items.push({ label: '⬇️ Aplicar ＜De-Digivolve 2＞', onClick: () => sendAction('de_digivolve', { stack_uid: stack.uid, count: 2 }) });
                    }
                    items.push({ label: '🗑️ Quitar 1 Fuente Inferior', onClick: () => sendAction('strip_sources', { stack_uid: stack.uid, from: 'bottom', count: 1, to: 'trash' }) });
                    items.push({ label: '🗑️ Quitar 1 Fuente Superior', onClick: () => sendAction('strip_sources', { stack_uid: stack.uid, from: 'top', count: 1, to: 'trash' }) });
                }
                items.push({ divider: true });
                items.push({ label: '💥 Eliminar Pila al Trash', onClick: () => sendAction('trash_stack', { stack_uid: stack.uid }) });
                items.push({
                    label: '👑💥 Eliminar + Aplicar ＜Overflow -3＞',
                    onClick: async () => {
                        await sendAction('trash_stack', { stack_uid: stack.uid });
                        await sendAction('adjust_memory', { delta: -3, reason: 'Overflow -3' });
                    },
                });
                items.push({
                    label: '👑💥 Eliminar + Aplicar ＜Overflow -4＞',
                    onClick: async () => {
                        await sendAction('trash_stack', { stack_uid: stack.uid });
                        await sendAction('adjust_memory', { delta: -4, reason: 'Overflow -4' });
                    },
                });
                items.push({ label: '↩️ Devolver a Mano (fuentes al Trash)', onClick: () => sendAction('bounce_stack', { stack_uid: stack.uid, to: 'hand' }) });
                items.push({ label: '↩️ Devolver al Fondo del Mazo', onClick: () => sendAction('bounce_stack', { stack_uid: stack.uid, to: 'deck_bottom' }) });
                items.push({ label: '🛡️ Enviar al Tope de Seguridad (Boca Abajo)', onClick: () => sendAction('bounce_stack', { stack_uid: stack.uid, to: 'security_top', face_up: false }) });
                items.push({ label: '🛡️ Enviar al Tope de Seguridad (Boca Arriba)', onClick: () => sendAction('bounce_stack', { stack_uid: stack.uid, to: 'security_top', face_up: true }) });
                if (!isBreeding && !snapshot.me.breeding) {
                    items.push({ label: '🥚 Mover al Breeding Area', onClick: () => sendAction('move_stack_to_breeding', { stack_uid: stack.uid }) });
                }
                items.push({ label: '🔍 Inspeccionar Carta', onClick: () => openCardInspector(stack.top.card) });

                showContextMenu(ev.clientX, ev.clientY, stack.top.card?.name || 'Unidad', items);
            },
            onContextMenu: () => openCardInspector(stack.top.card),
        });
        cardNode.addEventListener('pointerenter', () => setPreviewCard(stack.top.card, stack));
        topWrap.appendChild(cardNode);
        el.appendChild(topWrap);

        // Franja fija horizontal de Info Rápida en Campo y Breeding (Color, Nivel/Tipo, Play Cost, DP efectivo y chip ACE)
        attachCombatCardHud(el, stack.top.card, 'field', stack, topWrap);

        // Chips de DP Total + Badge numérico firmado (+3000 DP / -2000 DP) + Sec.A + Fuentes + Badges por color
        const badges = document.createElement('div');
        badges.className = 'stack-badges';
        const baseDp = stack.top.card?.dp;
        const linkDpSum = (stack.links || []).reduce((acc, lk) => acc + (Number(lk.card?.link_dp) || 0), 0);
        const dpMod = Number(stack.dp_mod || 0);

        if (baseDp != null || dpMod !== 0 || linkDpSum !== 0) {
            const totalDp = Math.max(0, (Number(baseDp) || 0) + dpMod + linkDpSum);
            const dpChip = document.createElement('span');
            dpChip.className = 'stack-chip dp-total';
            dpChip.textContent = `${totalDp} DP`;
            badges.appendChild(dpChip);
        }
        if (dpMod !== 0) {
            const modChip = document.createElement('span');
            modChip.className = `stack-chip ${dpMod > 0 ? 'dp-pos' : 'dp-neg'}`;
            modChip.textContent = `${dpMod > 0 ? '+' : ''}${dpMod} DP`;
            badges.appendChild(modChip);
        }
        if (linkDpSum > 0) {
            const lkChip = document.createElement('span');
            lkChip.className = 'stack-chip dp-pos';
            lkChip.textContent = `+${linkDpSum} LINK`;
            badges.appendChild(lkChip);
        }
        if (stack.sec_mod !== 0) {
            const sChip = document.createElement('span');
            sChip.className = `stack-chip ${stack.sec_mod > 0 ? 'sec-pos' : 'sec-neg'}`;
            sChip.textContent = `💥 SEC ${stack.sec_mod > 0 ? '+' : ''}${stack.sec_mod}`;
            badges.appendChild(sChip);
        }
        if (stack.sources.length > 0) {
            const srcChip = document.createElement('span');
            srcChip.className = 'stack-chip src-cnt';
            srcChip.textContent = `🧬${stack.sources.length}`;
            badges.appendChild(srcChip);
        }
        activeBadgesList.forEach((bCode) => {
            const def = BADGE_BY_CODE[bCode];
            if (!def) return;
            const bEl = document.createElement('span');
            bEl.className = 'stack-chip';
            bEl.style.background = def.bg;
            bEl.style.borderColor = def.border;
            bEl.textContent = def.label;
            badges.appendChild(bEl);
        });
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
                ${sideData.security.slice(0, 6).map((s, idx) => {
                    if (s.face_up && s.card) {
                        const sLv = resolveHudTypeOrLevel(s.card);
                        const sDp = s.card.dp != null ? ` · ${formatShortDp(s.card.dp)}` : (s.card.play_cost != null ? ` · P:${s.card.play_cost}` : '');
                        return `
                            <div class="sec-bar-card face-up" title="${esc(s.card.name)} (${esc(sLv)}${esc(sDp)})">
                                ${buildColorDotsHtml(s.card)} <span>${esc(sLv)} ${esc(s.card.name)}${esc(sDp)}</span>
                            </div>
                        `;
                    }
                    return `<div class="sec-bar-card" title="Seguridad #${idx + 1}">#${idx + 1}</div>`;
                }).join('')}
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
                    { label: '📢 Revelar Top 5 (Búsqueda Tamer / 5 primeras)', onClick: () => sendAction('reveal_top', { count: 5 }) },
                    {
                        label: '📢 Revelar Top X (1 a 10)...',
                        onClick: () => {
                            const n = Number(window.prompt('¿Cuántas cartas superiores deseas revelar públicamente? (1 a 10)', '5'));
                            if (n >= 1 && n <= 10) sendAction('reveal_top', { count: n });
                        },
                    },
                    { divider: true },
                    { label: '🔍 Mirar Top 3 en privado', onClick: () => sendAction('peek_deck', { mode: 'top', count: 3 }) },
                    { label: '🔍 Mirar Top 5 en privado (ver 5 primeras)', onClick: () => sendAction('peek_deck', { mode: 'top', count: 5 }) },
                    { label: '🔍 Buscar en TODO mi Mazo Principal...', onClick: () => sendAction('peek_deck', { mode: 'all' }) },
                    { divider: true },
                    { label: '🛡️ ＜Recovery +1＞ al Tope de Seguridad', onClick: () => sendAction('recovery', { position: 'top' }) },
                    { label: '🛡️ ＜Recovery +1＞ al Fondo de Seguridad', onClick: () => sendAction('recovery', { position: 'bottom' }) },
                    { label: '🗑️ Mill (Enviar Top 1 al Trash)', onClick: () => sendAction('mill_top', { count: 1 }) },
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
        const topTrashImg = sideData.trash?.[0]?.card?.image_url || '';
        trashSlot.innerHTML = `
            <div class="zone-label">🗑️ Trash</div>
            ${sideData.trash.length > 0 && topTrashImg ? `
                <div class="trash-top-preview" title="Última en Trash: ${esc(sideData.trash[0].card?.name || '')}">
                    <img src="${esc(topTrashImg)}" alt="Trash">
                    <span class="trash-count-pill">${sideData.trash.length}</span>
                </div>
            ` : `<div class="zone-count-big" style="color:var(--accent-purple);">${sideData.trash.length}</div>`}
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
                    { label: '🥚 Eclosionar (Hatch) Tope en Breeding', onClick: () => sendAction('hatch_egg') },
                    { label: '🔍 Mirar / Elegir Digi-Egg Específico...', onClick: () => sendAction('peek_egg_deck') },
                    { label: '🔀 Barajar Digi-Egg Deck', onClick: () => sendAction('shuffle_egg_deck') },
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
            case 'timeout_turn': {
                const maxFmt = formatDuration(snapshot?.timer?.max_seconds || 300);
                return res.outcome === 'win'
                    ? `${rivalUsername} agotó el tiempo máximo de su turno (${maxFmt}).`
                    : `Se agotó el tiempo máximo de tu turno (${maxFmt}).`;
            }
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
                c.addEventListener('pointerenter', () => setPreviewCard(h.card));
                attachCombatCardHud(c, h.card, 'hand');
                rHand.appendChild(c);
            } else {
                rHand.appendChild(createCardBackElement(false, 'TCG'));
            }
        });

        // 3. Mitades del Tapete
        renderHalfMat(root.querySelector('#rival-mat'), snapshot.rival, false);
        renderHalfMat(root.querySelector('#my-mat'), snapshot.me, true);

        // 3.5 Franja de Efectos Globales Activos en Mesa
        const geBar = root.querySelector('#global-effects-bar');
        if (geBar) {
            const gList = snapshot.global_effects || [];
            if (!gList.length) {
                geBar.classList.add('hidden');
                geBar.innerHTML = '';
            } else {
                geBar.classList.remove('hidden');
                geBar.innerHTML = `<strong style="color:var(--accent-cyan);">🌐 Efectos Globales Activos:</strong>` + gList.map((ge) => {
                    const mine = Number(ge.owner_slot) === Number(snapshot.viewer_slot);
                    return `
                        <span class="global-eff-pill ${mine ? '' : 'rival'}">
                            <span>[${esc(ge.owner_name || '')}] ${esc(ge.text)}</span>
                            <button type="button" data-rm-ge="${esc(ge.id)}" style="background:none;border:none;color:inherit;cursor:pointer;font-weight:900;padding:0 2px;" title="Retirar efecto global">✕</button>
                        </span>
                    `;
                }).join('');
                geBar.querySelectorAll('[data-rm-ge]').forEach((b) => {
                    b.addEventListener('click', () => sendAction('remove_global_effect', { effect_id: b.dataset.rmGe }));
                });
            }
        }

        // 4. Barra Oficial de Memoria (10 tuyo .. 1 .. 0 .. 1 .. 10 rival) + Botones Rápidos de Coste/Ganancia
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
        const qMem = document.createElement('div');
        qMem.className = 'mem-quick-btns';
        [
            { d: -1, l: '-1', cls: 'pay', t: 'Pagar 1 de Memoria' },
            { d: -2, l: '-2', cls: 'pay', t: 'Pagar 2 de Memoria' },
            { d: -3, l: '-3', cls: 'pay', t: 'Pagar 3 de Memoria' },
            { d: -4, l: '-4', cls: 'pay', t: 'Pagar 4 de Memoria' },
            { d: 1,  l: '+1', cls: 'gain', t: 'Ganar +1 de Memoria' },
            { d: 2,  l: '+2', cls: 'gain', t: 'Ganar +2 de Memoria' },
        ].forEach((m) => {
            const mb = document.createElement('button');
            mb.type = 'button';
            mb.className = `mem-quick-btn ${m.cls}`;
            mb.textContent = m.l;
            mb.title = m.t;
            mb.addEventListener('click', () => sendAction('adjust_memory', { delta: m.d }));
            qMem.appendChild(mb);
        });
        memRow.appendChild(qMem);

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
                c.addEventListener('pointerenter', () => setPreviewCard(item.card));
                attachCombatCardHud(c, item.card, 'hand');
                listEl.appendChild(c);
            });

            snapshot.rival.revealed.forEach((item) => {
                const c = createCardElement(item.card, {
                    showRarityTag: false,
                    onClick: () => openCardInspector(item.card),
                });
                c.addEventListener('pointerenter', () => setPreviewCard(item.card));
                c.style.outline = '2px solid var(--accent-red)';
                attachCombatCardHud(c, item.card, 'hand');
                listEl.appendChild(c);
            });

            if (snapshot.me.revealed.length > 0) {
                if (snapshot.me.revealed.length > 1) {
                    const ordBtn = document.createElement('button');
                    ordBtn.type = 'button';
                    ordBtn.className = 'btn btn-warning btn-sm';
                    ordBtn.textContent = '🔢 Ordenar y Devolver (Fondo / Tope)';
                    ordBtn.addEventListener('click', () => openOrderCardsModal(snapshot.me.revealed, 'deck_bottom', 'Ordenar Cartas Reveladas Restantes'));
                    qActs.appendChild(ordBtn);
                }
                const botAll = document.createElement('button');
                botAll.type = 'button';
                botAll.className = 'btn btn-sm';
                botAll.textContent = '📚 Enviar restantes al Fondo del Mazo';
                botAll.addEventListener('click', async () => {
                    await sendAction('return_ordered', {
                        instance_ids: snapshot.me.revealed.map((it) => it.id),
                        destination: 'deck_bottom',
                    });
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
                { label: '🎲🗑️ Descartar 1 Carta al Azar de mi Mano', onClick: () => sendAction('discard_random_hand', { count: 1 }) },
                { divider: true },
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
            attachCombatCardHud(cEl, h.card, 'hand');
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
        if (Array.isArray(events) && events.some((ev) => ev.event_type === 'timeout_pass_turn')) {
            warnedTenSec = false;
            playCue('warn');
            showToast('⏱️ Se agotó el tiempo del turno: se pasó el turno automáticamente.', 'info', 4500);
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
    root.querySelector('#btn-global-eff')?.addEventListener('click', openGlobalEffectModal);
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

    let lastZeroSyncMs = 0;

    async function runDeltaSync() {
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
    }

    // Reloj Regresivo Exacto en Pantalla sincronizado con servidor (dinámico según modo + Reloj Reconexión Rival)
    clockInterval = setInterval(() => {
        if (!snapshot || snapshot.status !== 'active') {
            timerText.textContent = '00:00';
            timerBox.classList.remove('warn', 'critical');
            return;
        }
        const approxServerSec = Math.floor((Date.now() + serverOffsetMs) / 1000);
        const maxTurnSec = Number(snapshot.timer?.max_seconds || 300);
        const actNote = snapshot.timer?.timeout_action === 'concede'
            ? 'al agotar: concede victoria al rival'
            : 'al agotar: pasa el turno automáticamente';
        timerBox.title = `Tiempo restante del turno (máx. ${formatDuration(maxTurnSec)} · ${actNote})`;

        if (snapshot.connection?.rival_disconnected) {
            const maxRec = Number(snapshot.connection?.max_reconnect_seconds || 120);
            const recRem = Math.max(0, Math.min(maxRec, (snapshot.connection.rival_reconnect_deadline || 0) - approxServerSec));
            const recClockEl = root.querySelector('#rival-reconnect-clock');
            if (recClockEl) recClockEl.textContent = formatDuration(recRem);
            timerText.textContent = formatDuration(snapshot.timer.remaining_seconds || maxTurnSec);
            timerBox.classList.remove('warn', 'critical');
            return;
        }

        const rem = Math.max(0, Math.min(maxTurnSec, snapshot.timer.deadline - approxServerSec));
        timerText.textContent = formatDuration(rem);
        timerBox.classList.toggle('warn', rem <= 30 && rem > 10);
        timerBox.classList.toggle('critical', rem <= 10);

        if (rem === 10 && !warnedTenSec && snapshot.is_my_turn) {
            warnedTenSec = true;
            playCue('warn');
        }
        if (rem === 0 && Date.now() - lastZeroSyncMs > 1200) {
            lastZeroSyncMs = Date.now();
            runDeltaSync();
        }
    }, 250);

    // Sincronización Delta rápida (450 ms con foco) + Web Worker inmune a throttling cuando la ventana no tiene foco
    syncInterval = setInterval(runDeltaSync, 450);

    try {
        heartbeatWorker = new Worker('assets/js/heartbeat-worker.js?v=4.2');
        heartbeatWorker.addEventListener('message', () => {
            runDeltaSync();
        });
        heartbeatWorker.postMessage('start');
    } catch (_) {
        heartbeatWorker = null;
    }

    visibilityWakeHandler = () => {
        if (!document.hidden) {
            runDeltaSync();
        }
    };
    document.addEventListener('visibilitychange', visibilityWakeHandler);
    window.addEventListener('focus', visibilityWakeHandler);
}
