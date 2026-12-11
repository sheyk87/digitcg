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
import { renderAdminView } from './admin.js';
import { createCardElement } from './cards-ui.js';
import { renderDeckBuilderView } from './deckbuilder.js';
import { renderEncyclopediaView } from './encyclopedia.js';
import { renderHelpView } from './help.js';
import { openActiveMatchPromptModal, renderLobbyView, stopLobbyPolling } from './lobby.js';
import { renderLeaderboardView, renderProfileView } from './profile.js';
import { renderRewardsView } from './rewards.js';
import { openRulesPdfModal } from './rules.js';
import {
    destroySandboxSession,
    getActiveOngoingMatchSnapshot,
    hasActiveOngoingMatch,
    notifyLeavingActiveMatchRoom,
    renderSandboxMatchView,
} from './sandbox.js';
import { renderShopView } from './shop.js';

let currentUser = null;
let currentRoute = 'lobby';
let authPublicTimer = null;

const navbar = document.getElementById('top-navbar');
const appRoot = document.getElementById('app-root');
const reconnectBtn = document.getElementById('btn-reconnect-banner');

function stopAuthPublicPolling() {
    if (authPublicTimer) {
        clearInterval(authPublicTimer);
        authPublicTimer = null;
    }
}

export function getCurrentUser() {
    return currentUser;
}

export function updateNavbarUser(user) {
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

    const coinsEl = document.getElementById('nav-coins');
    const shardsEl = document.getElementById('nav-shards');
    const packsEl = document.getElementById('nav-packs');
    if (coinsEl) coinsEl.textContent = Number(user.coins ?? 0).toLocaleString('es-ES');
    if (shardsEl) shardsEl.textContent = Number(user.dismantle_points ?? 0).toLocaleString('es-ES');
    if (packsEl) packsEl.textContent = Number(user.free_packs ?? 0).toLocaleString('es-ES');

    const missBadge = document.getElementById('nav-missions-badge');
    if (missBadge) {
        const uncl = Number(user.unclaimed_missions ?? 0);
        missBadge.textContent = String(uncl);
        missBadge.classList.toggle('hidden', uncl <= 0);
    }

    const adminBtn = document.getElementById('nav-admin-btn');
    if (adminBtn) {
        const isAdmin = Boolean(user.is_admin || user.role === 'admin');
        adminBtn.classList.toggle('hidden', !isAdmin);
    }

    if (user.active_match && user.active_match.status === 'active' && currentRoute !== 'match') {
        reconnectBtn.classList.remove('hidden');
        reconnectBtn.onclick = () => enterMatch(user.active_match.id);
    } else {
        reconnectBtn.classList.add('hidden');
    }
}

export async function refreshCurrentUser() {
    try {
        const s = await apiGet('api/auth.php', { action: 'session' });
        if (s?.user) {
            updateNavbarUser(s.user);
            return s.user;
        }
    } catch (_) {}
    return currentUser;
}

const RARITY_VIEWER_SPECS = {
    C: {
        title: 'Common (C) — Acabado Mate Limpio',
        desc: 'Sin foil ni reflejos holográficos. Es el acabado inicial por defecto de las cartas de tu colección antes de mejorarlas.',
    },
    U: {
        title: 'Uncommon (U) — Barrido Láser Esmeralda',
        desc: 'Marco metálico esmeralda con haz de escaneo cibernético horizontal y reflejo verdoso suave al inclinar la carta.',
    },
    R: {
        title: 'Rare (R) — Foil Plateado Cromado Diagonal',
        desc: 'Lámina metálica cepillada en ángulo de 112° con destello especular de espejo plateado y acero azulado.',
    },
    SR: {
        title: 'Super Rare (SR) — Holograma Arcoíris Prismático',
        desc: 'Difracción holográfica de 7 colores con trama cruzada de diamante (+/-45°) que reacciona al ángulo 3D del cursor.',
    },
    SEC: {
        title: 'Secret Rare (SEC) — Oro Líquido Imperial Estelar',
        desc: 'Borde áureo radiante, baño de oro fundido en relieve y partículas estelares brillantes pulsantes.',
    },
    SP: {
        title: 'Special / Ghost Rare (SP) — Matriz Cyber-Neón Cósmica',
        desc: 'Máximo grado visual: red hexagonal cian/magenta con plasma cónico multicolor y halo neón cambiante.',
    },
};

export function openSettingsModal() {
    openModal('⚙️ Configuración y Visor de Efectos de Rareza', (body) => {
        const avatarCode = currentUser?.avatar_card || 'BT1-084';
        body.innerHTML = `
            <p style="margin-top:0;color:var(--text-muted);font-size:13px;">
                Tus preferencias se guardan en tu cuenta y se aplican al instante en toda la aplicación y durante las partidas.
            </p>

            <div class="setting-row">
                <div>
                    <strong>✨ Efectos Visuales según Rareza (Foil / Hologramas / 3D)</strong>
                    <div style="font-size:12px;color:var(--text-muted);">Activa los 6 acabados distintos (C, U, R, SR, SEC y SP) e inclinación 3D. Desactívalo para ver todas las cartas planas o ahorrar GPU.</div>
                </div>
                <label class="toggle-switch">
                    <input type="checkbox" id="opt-rarity" ${AppSettings.rarity_effects ? 'checked' : ''}>
                    <span class="toggle-slider"></span>
                </label>
            </div>

            <!-- Visor Interactivo de Efectos por Rareza -->
            <div class="rarity-viewer-box">
                <div class="rarity-viewer-stage" id="settings-rarity-stage"></div>
                <div>
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
                        <strong style="font-size:13.5px;color:var(--accent-cyan);">🔬 Visor Interactivo de Acabados de Rareza</strong>
                        <label style="font-size:11.5px;color:var(--text-muted);display:inline-flex;align-items:center;gap:5px;cursor:pointer;">
                            <input type="checkbox" id="opt-demo-float" checked> Auto-inclinar muestra
                        </label>
                    </div>
                    <div class="rarity-tier-btns" id="settings-rarity-btns">
                        ${['C', 'U', 'R', 'SR', 'SEC', 'SP'].map((r) => `
                            <button type="button" class="rarity-tier-btn ${r === 'SR' ? 'active' : ''}" data-preview-rar="${r}">${r}</button>
                        `).join('')}
                    </div>
                    <div id="settings-rarity-title" style="font-weight:800;font-size:13.5px;margin-bottom:4px;"></div>
                    <div id="settings-rarity-desc" style="font-size:12.5px;color:var(--text-muted);line-height:1.45;"></div>
                    <div id="settings-rarity-off-note" class="ranked-warn-alert ${AppSettings.rarity_effects ? 'hidden' : ''}" style="margin-top:8px;font-size:11.5px;">
                        ⚠️ El interruptor de Efectos de Rareza está desactivado: actívalo arriba para apreciar cada acabado holográfico.
                    </div>
                    <div style="margin-top:8px;font-size:11.5px;color:var(--text-muted);">
                        💡 Pasa el mouse sobre la carta de muestra para controlar manualmente el ángulo 3D del reflejo.
                    </div>
                </div>
            </div>

            <div class="setting-row" style="margin-top:8px;">
                <div>
                    <strong>🎞️ Animaciones de Tablero</strong>
                    <div style="font-size:12px;color:var(--text-muted);">Transiciones suaves al girar cartas, resaltar jugadas del rival y elevar la mano.</div>
                </div>
                <label class="toggle-switch">
                    <input type="checkbox" id="opt-anim" ${AppSettings.board_animations ? 'checked' : ''}>
                    <span class="toggle-slider"></span>
                </label>
            </div>

            <div class="setting-row">
                <div>
                    <strong>📊 Info Rápida en Cartas durante Combate (Nivel / Costos / DP)</strong>
                    <div style="font-size:12px;color:var(--text-muted);">Muestra en la base de cada carta visible (mano, campo y rival) su Color, Nivel, Play Cost, Evo Cost, DP y etiqueta ACE.</div>
                </div>
                <label class="toggle-switch">
                    <input type="checkbox" id="opt-combat-hud" ${AppSettings.combat_card_hud !== false ? 'checked' : ''}>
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

        const stage = body.querySelector('#settings-rarity-stage');
        const rTitle = body.querySelector('#settings-rarity-title');
        const rDesc = body.querySelector('#settings-rarity-desc');
        const offNote = body.querySelector('#settings-rarity-off-note');
        const floatChk = body.querySelector('#opt-demo-float');

        const demoCardData = {
            card_number: avatarCode,
            name: 'Carta de Demostración',
            type: 'Digimon',
            color: 'White',
            level: 7,
            dp: 15000,
            rarity: 'SR',
            image_url: `https://images.digimoncard.io/images/cards/${encodeURIComponent(avatarCode)}.webp`,
        };

        const cardEl = createCardElement(demoCardData);
        cardEl.classList.add('rarity-demo-motion');
        stage.appendChild(cardEl);

        cardEl.addEventListener('pointerenter', () => cardEl.classList.remove('rarity-demo-motion'));
        cardEl.addEventListener('pointerleave', () => {
            if (floatChk.checked) cardEl.classList.add('rarity-demo-motion');
        });
        floatChk.addEventListener('change', () => {
            cardEl.classList.toggle('rarity-demo-motion', floatChk.checked);
        });

        function applyPreviewRarity(code) {
            const spec = RARITY_VIEWER_SPECS[code] || RARITY_VIEWER_SPECS.C;
            cardEl.dataset.rarity = code;
            const tag = cardEl.querySelector('.rarity-tag');
            if (tag) tag.textContent = code;
            rTitle.textContent = spec.title;
            rDesc.textContent = spec.desc;
            body.querySelectorAll('[data-preview-rar]').forEach((b) => {
                b.classList.toggle('active', b.dataset.previewRar === code);
            });
        }

        applyPreviewRarity('SR');
        body.querySelectorAll('[data-preview-rar]').forEach((btn) => {
            btn.addEventListener('click', () => applyPreviewRarity(btn.dataset.previewRar));
        });

        const rarityChk = body.querySelector('#opt-rarity');
        const animChk = body.querySelector('#opt-anim');
        const combatHudChk = body.querySelector('#opt-combat-hud');
        const soundChk = body.querySelector('#opt-sound');

        rarityChk.addEventListener('change', () => {
            applySettingsToDom({ rarity_effects: rarityChk.checked });
            offNote.classList.toggle('hidden', rarityChk.checked);
        });
        animChk.addEventListener('change', () => applySettingsToDom({ board_animations: animChk.checked }));
        combatHudChk.addEventListener('change', () => applySettingsToDom({ combat_card_hud: combatHudChk.checked }));
        soundChk.addEventListener('change', () => applySettingsToDom({ sound_effects: soundChk.checked }));

        body.querySelector('#opt-save-btn').addEventListener('click', async () => {
            const nextSettings = {
                rarity_effects: rarityChk.checked,
                board_animations: animChk.checked,
                combat_card_hud: combatHudChk.checked,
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
    }, '700px');
}

function formatPublicPlayerPlainHtml(p, isRanked, showDelta = false) {
    // Regla de privacidad en Login: nombres NO cliqueables hasta iniciar sesión
    const uSpan = `<span class="public-player-name">${esc(p.username)}</span>`;
    if (!isRanked) return uSpan;
    const tCol = p.rank_tier?.color || '#10b981';
    const tName = p.rank_tier?.name || 'Rookie';
    let deltaStr = '';
    if (showDelta && p.mmr_delta !== undefined) {
        const d = Number(p.mmr_delta) || 0;
        const dCol = d > 0 ? '#4ade80' : (d < 0 ? '#f87171' : 'var(--text-muted)');
        deltaStr = ` <span style="color:${dCol};font-weight:800;font-size:11px;">(${d >= 0 ? '+' : ''}${d})</span>`;
    }
    return `${uSpan} <span class="mmr-div-badge" style="color:${esc(tCol)};" title="División: ${esc(tName)}">${p.mmr} MMR</span>${deltaStr}`;
}

function formatPublicStatusChip(st) {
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

function renderAuthScreen() {
    stopLobbyPolling();
    stopAuthPublicPolling();
    destroySandboxSession();
    navbar.classList.add('hidden');
    appRoot.classList.remove('match-fullscreen');

    appRoot.innerHTML = `
        <div class="auth-split-layout">
            <div class="auth-card">
                <div class="auth-header">
                    <div class="brand-glyph" style="margin:0 auto;width:44px;height:44px;font-size:22px;">◆</div>
                    <h1>DIGITCG <span style="color:var(--accent-cyan);">ONLINE</span></h1>
                    <p style="margin:0;color:var(--text-muted);font-size:13px;">Simulador 100% Online · Colección, Sobres y Ranked</p>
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

            <!-- Monitor Público de Actividad del Servidor en Pantalla de Login -->
            <div class="panel">
                <div class="section-header" style="margin-bottom:10px;">
                    <div>
                        <h2 class="section-title" style="font-size:18px;">🌐 Actividad en Vivo del Servidor Digital</h2>
                        <div style="font-size:11.5px;color:var(--text-muted);margin-top:2px;">
                            🔒 Vista pública en tiempo real — Inicia sesión para inspeccionar perfiles de jugadores y combatir.
                        </div>
                    </div>
                    <button type="button" id="auth-refresh-public-btn" class="btn btn-sm">🔄 Actualizar</button>
                </div>

                <div class="lobby-live-kpis">
                    <div class="live-kpi-box">
                        <div>
                            <div style="font-size:11.5px;color:var(--text-muted);text-transform:uppercase;font-weight:800;">🟢 Jugadores Online</div>
                            <div style="font-size:12px;color:var(--text-muted);">Conectados ahora</div>
                        </div>
                        <span id="pub-kpi-online" class="live-kpi-num" style="color:var(--accent-green);">—</span>
                    </div>
                    <div class="live-kpi-box">
                        <div>
                            <div style="font-size:11.5px;color:var(--text-muted);text-transform:uppercase;font-weight:800;">⚔️ Partidas Casual</div>
                            <div id="pub-kpi-casual-fin" style="font-size:12px;color:var(--text-muted);">En curso · 0 finalizadas</div>
                        </div>
                        <span id="pub-kpi-casual-act" class="live-kpi-num" style="color:var(--accent-cyan);">0</span>
                    </div>
                    <div class="live-kpi-box">
                        <div>
                            <div style="font-size:11.5px;color:var(--text-muted);text-transform:uppercase;font-weight:800;">🏆 Partidas Ranked</div>
                            <div id="pub-kpi-ranked-fin" style="font-size:12px;color:var(--text-muted);">En curso · 0 finalizadas</div>
                        </div>
                        <span id="pub-kpi-ranked-act" class="live-kpi-num" style="color:var(--accent-gold);">0</span>
                    </div>
                </div>

                <div class="lobby-feed-grid">
                    <div>
                        <h3 style="margin:0 0 8px;font-size:14px;">📡 Partidas Casual y Ranked en Curso</h3>
                        <div id="pub-live-matches" style="display:flex;flex-direction:column;gap:8px;">
                            <div style="color:var(--text-muted);font-size:12.5px;">Cargando actividad en vivo...</div>
                        </div>
                    </div>

                    <div>
                        <h3 style="margin:0 0 8px;font-size:14px;">📜 Últimas 10 Partidas Finalizadas (Casual y Ranked)</h3>
                        <div style="overflow-x:auto;">
                            <table class="data-table" style="font-size:12px;">
                                <thead>
                                    <tr>
                                        <th>Modo</th>
                                        <th>Jugador 1</th>
                                        <th>Jugador 2</th>
                                        <th>Tiempo</th>
                                    </tr>
                                </thead>
                                <tbody id="pub-recent-matches">
                                    <tr><td colspan="4" style="color:var(--text-muted);">Cargando historial reciente...</td></tr>
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    `;

    appRoot.querySelector('#auth-open-rules-btn')?.addEventListener('click', () => openRulesPdfModal('manual'));

    async function loadPublicOverview() {
        try {
            const dash = await apiGet('api/lobby.php', { action: 'public_overview' });
            const elOnline = appRoot.querySelector('#pub-kpi-online');
            if (!elOnline) return;

            elOnline.textContent = String(dash.online_players ?? 0);
            appRoot.querySelector('#pub-kpi-casual-act').textContent = String(dash.active_counts?.casual ?? 0);
            appRoot.querySelector('#pub-kpi-ranked-act').textContent = String(dash.active_counts?.ranked ?? 0);
            appRoot.querySelector('#pub-kpi-casual-fin').textContent = `En curso · ${dash.finished_counts?.casual ?? 0} finalizadas`;
            appRoot.querySelector('#pub-kpi-ranked-fin').textContent = `En curso · ${dash.finished_counts?.ranked ?? 0} finalizadas`;

            const liveBox = appRoot.querySelector('#pub-live-matches');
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
                                <div>${formatPublicPlayerPlainHtml(m.p1, isRnk, false)}</div>
                                <span style="font-weight:900;color:var(--text-muted);font-size:11px;">VS</span>
                                <div>${formatPublicPlayerPlainHtml(m.p2, isRnk, false)}</div>
                            </div>
                        </div>
                    `;
                }).join('');
            }

            const recTbody = appRoot.querySelector('#pub-recent-matches');
            if (!dash.recent_matches?.length) {
                recTbody.innerHTML = `<tr><td colspan="4" style="text-align:center;color:var(--text-muted);padding:16px;">Aún no hay partidas Casual o Ranked finalizadas.</td></tr>`;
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
                                    ${formatPublicStatusChip(r.p1.status)}
                                    ${formatPublicPlayerPlainHtml(r.p1, isRnk, true)}
                                </div>
                            </td>
                            <td>
                                <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
                                    ${formatPublicStatusChip(r.p2.status)}
                                    ${formatPublicPlayerPlainHtml(r.p2, isRnk, true)}
                                </div>
                            </td>
                            <td style="white-space:nowrap;font-weight:700;">⏱️ ${formatDuration(r.duration_seconds)}</td>
                        </tr>
                    `;
                }).join('');
            }
        } catch (_) {}
    }

    appRoot.querySelector('#auth-refresh-public-btn')?.addEventListener('click', loadPublicOverview);
    loadPublicOverview();
    authPublicTimer = setInterval(loadPublicOverview, 10000);

    let mode = 'login';
    const tabs = appRoot.querySelectorAll('.auth-tab');
    const confirmWrap = appRoot.querySelector('#auth-confirm-wrap');
    const submitBtn = appRoot.querySelector('#auth-submit-btn');

    tabs.forEach((t) => {
        t.addEventListener('click', () => {
            mode = t.dataset.mode;
            tabs.forEach((x) => x.classList.toggle('active', x === t));
            confirmWrap.classList.toggle('hidden', mode !== 'register');
            submitBtn.textContent = mode === 'register' ? 'Registrarse (+ Mazo de Inicio)' : 'Entrar al Mundo Digital';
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
            stopAuthPublicPolling();
            setCsrfToken(res.csrf_token);
            updateNavbarUser(res.user);
            showToast(mode === 'register' ? '¡Cuenta creada! Se acreditaron las cartas de tu Mazo de Inicio.' : `¡Bienvenido de nuevo, ${res.user.username}!`, 'success');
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
    stopAuthPublicPolling();
    currentRoute = 'match';
    document.querySelectorAll('.nav-btn').forEach((b) => b.classList.remove('active'));
    reconnectBtn.classList.add('hidden');
    appRoot.classList.add('match-fullscreen');

    await renderSandboxMatchView(appRoot, matchId, {
        onOpenSettings: openSettingsModal,
        onExitMatch: async () => {
            destroySandboxSession();
            await refreshCurrentUser();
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

    if (route === 'admin' && !(currentUser.is_admin || currentUser.role === 'admin')) {
        showToast('Acceso exclusivo para Administradores.', 'error');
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
    stopAuthPublicPolling();

    currentRoute = route;
    appRoot.classList.remove('match-fullscreen');

    document.querySelectorAll('.nav-btn[data-route]').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.route === route);
    });

    if (route === 'lobby') {
        await refreshCurrentUser();
        await renderLobbyView(appRoot, currentUser, {
            onNavigate: navigateTo,
            onEnterMatch: enterMatch,
            onRefreshUser: refreshCurrentUser,
        });
    } else if (route === 'shop') {
        await renderShopView(appRoot, currentUser, {
            onUserUpdated: (u) => updateNavbarUser(u),
            onRefreshUser: refreshCurrentUser,
        });
    } else if (route === 'decks') {
        await renderDeckBuilderView(appRoot, {
            onUserUpdated: (u) => updateNavbarUser(u),
            onNavigate: navigateTo,
        });
    } else if (route === 'rewards') {
        await renderRewardsView(appRoot, currentUser, {
            onUserUpdated: (u) => updateNavbarUser(u),
        });
    } else if (route === 'encyclopedia') {
        await renderEncyclopediaView(appRoot);
    } else if (route === 'leaderboard') {
        await renderLeaderboardView(appRoot);
    } else if (route === 'profile') {
        await renderProfileView(appRoot, (u) => updateNavbarUser(u));
    } else if (route === 'help') {
        renderHelpView(appRoot);
    } else if (route === 'admin') {
        await renderAdminView(appRoot, currentUser, {
            onRefreshSelf: refreshCurrentUser,
        });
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
document.getElementById('nav-currencies')?.addEventListener('click', () => navigateTo('shop'));
document.getElementById('nav-user-pill')?.addEventListener('click', () => navigateTo('profile'));
document.getElementById('btn-open-settings')?.addEventListener('click', openSettingsModal);
document.getElementById('btn-logout')?.addEventListener('click', () => {
    const doLogout = async () => {
        try {
            stopLobbyPolling();
            stopAuthPublicPolling();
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
                await enterMatch(act.id);
            } else {
                await navigateTo('lobby', true);
                if (act && act.status === 'active' && act.is_disconnected) {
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
