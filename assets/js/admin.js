import { apiGet, apiPost, closeModal, esc, formatDateTime, formatDuration, openModal, showToast } from './api.js';
import { createCardElement, openCardInspector } from './cards-ui.js';
import { openRivalProfileModal } from './profile.js';

const RARITY_OPTIONS = ['C', 'U', 'R', 'SR', 'SEC', 'SP'];

function statusBadgeHtml(status) {
    if (status === 'banned') return `<span class="status-pill banned">🚫 Baneada</span>`;
    if (status === 'locked') return `<span class="status-pill locked">🔒 Bloqueada</span>`;
    return `<span class="status-pill active">✓ Activa</span>`;
}

function roleBadgeHtml(role) {
    return role === 'admin'
        ? `<span class="status-pill admin">🛡️ Admin</span>`
        : `<span class="meta-pill" style="font-size:11px;">👤 Usuario</span>`;
}

export async function renderAdminView(root, currentAdmin, callbacks = {}) {
    let activeKpiKey = null;
    let usersPage = 1;

    root.innerHTML = `
        <div class="panel" style="margin-bottom:16px;">
            <div class="section-header" style="margin-bottom:10px;">
                <div>
                    <h1 class="section-title">🛡️ Panel de Administración Integral</h1>
                    <div style="font-size:12.5px;color:var(--text-muted);margin-top:2px;">
                        Haz clic en cualquier KPI para desplegar la lista detallada en tiempo real, o gestiona usuarios, colecciones, rarezas, títulos, medallas y sanciones abajo.
                    </div>
                </div>
                <div style="display:flex;gap:8px;flex-wrap:wrap;">
                    <button type="button" id="adm-refresh-all-btn" class="btn btn-sm">🔄 Actualizar Métricas</button>
                    <button type="button" id="adm-create-user-btn" class="btn btn-primary btn-sm">➕ Nueva Cuenta / Admin</button>
                </div>
            </div>

            <div id="adm-kpi-grid" class="admin-kpi-grid">
                <div style="color:var(--text-muted);">Cargando métricas KPI...</div>
            </div>

            <div id="adm-drilldown-box" class="panel hidden" style="margin-top:14px;background:var(--bg-panel-alt);"></div>
        </div>

        <div class="panel" style="margin-bottom:16px;">
            <form id="adm-game-settings-form">
                <div class="section-header" style="margin-bottom:10px;">
                    <div>
                        <h2 class="section-title" style="font-size:18px;">⏱️ Configuración de Tiempo de Turno y Vencimiento por Modo</h2>
                        <div style="font-size:12.5px;color:var(--text-muted);margin-top:2px;">
                            Define de forma independiente para <strong>Sala Privada</strong>, <strong>Casual</strong> y <strong>Ranked</strong> el límite de tiempo por turno y qué ocurre si se agota el reloj.
                        </div>
                    </div>
                    <button type="submit" class="btn btn-primary btn-sm">💾 Guardar Configuración de Turnos</button>
                </div>

                <div class="stats-cards-row" id="adm-turn-modes-grid">
                    ${[
                        { key: 'private', icon: '🔑', title: 'Sala Privada', color: 'var(--accent-purple)' },
                        { key: 'casual',  icon: '⚔️', title: 'Partida Casual', color: 'var(--accent-cyan)' },
                        { key: 'ranked',  icon: '🏆', title: 'Partida Ranked', color: 'var(--accent-gold)' },
                    ].map((m) => `
                        <div class="stat-card" style="display:flex;flex-direction:column;gap:10px;">
                            <div style="display:flex;justify-content:space-between;align-items:center;">
                                <strong style="font-size:14px;color:${m.color};">${m.icon} ${m.title}</strong>
                                <span class="mode-badge" id="adm-fmt-${m.key}">05:00</span>
                            </div>
                            <div>
                                <label class="field-label">Tiempo límite de turno (segundos · 30 a 3600)</label>
                                <input type="number" id="adm-sec-${m.key}" min="30" max="3600" step="10" value="300" required>
                                <div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:6px;">
                                    <button type="button" class="btn btn-sm" data-preset-mode="${m.key}" data-preset-sec="120" style="padding:2px 7px;font-size:11px;">2 min</button>
                                    <button type="button" class="btn btn-sm" data-preset-mode="${m.key}" data-preset-sec="180" style="padding:2px 7px;font-size:11px;">3 min</button>
                                    <button type="button" class="btn btn-sm" data-preset-mode="${m.key}" data-preset-sec="300" style="padding:2px 7px;font-size:11px;">5 min</button>
                                    <button type="button" class="btn btn-sm" data-preset-mode="${m.key}" data-preset-sec="600" style="padding:2px 7px;font-size:11px;">10 min</button>
                                </div>
                            </div>
                            <div>
                                <label class="field-label">Al agotarse el tiempo de turno</label>
                                <select id="adm-act-${m.key}">
                                    <option value="pass_turn">⏭️ Pasar el turno automáticamente</option>
                                    <option value="concede">🏳️ Conceder la victoria al rival</option>
                                </select>
                            </div>
                        </div>
                    `).join('')}
                </div>
            </form>
        </div>

        <div class="panel">
            <div class="section-header" style="margin-bottom:12px;">
                <h2 class="section-title" style="font-size:18px;">👥 Gestión y ABM Completo de Usuarios</h2>
                <span id="adm-users-total-lbl" class="mode-badge">Cargando...</span>
            </div>

            <form id="adm-users-filter-form" class="filters-grid" style="margin-bottom:14px;">
                <div>
                    <label class="field-label">Buscar (Usuario, ID o Bio)</label>
                    <input type="text" name="q" placeholder="Ej. tai, ikki, 1...">
                </div>
                <div>
                    <label class="field-label">Tipo de Perfil</label>
                    <select name="role">
                        <option value="">Todos</option>
                        <option value="user">👤 Usuario</option>
                        <option value="admin">🛡️ Administrador</option>
                    </select>
                </div>
                <div>
                    <label class="field-label">Estado de Cuenta</label>
                    <select name="status">
                        <option value="">Todos</option>
                        <option value="active">✓ Activa</option>
                        <option value="locked">🔒 Bloqueada</option>
                        <option value="banned">🚫 Baneada</option>
                    </select>
                </div>
                <div>
                    <label class="field-label">División Ranked</label>
                    <select name="division">
                        <option value="">Todas</option>
                        <option value="ultra">Ultra / Soberano (1400+)</option>
                        <option value="mega">Mega (1250-1399)</option>
                        <option value="ultimate">Ultimate (1150-1249)</option>
                        <option value="champion">Champion (1050-1149)</option>
                        <option value="rookie">Rookie (950-1049)</option>
                        <option value="intraining">In-Training (&lt;950)</option>
                    </select>
                </div>
                <div>
                    <label class="field-label">Conducta Ranked</label>
                    <select name="ranked_sanction">
                        <option value="">Todas</option>
                        <option value="sanctioned">⚠️ Con Sanción Ranked</option>
                    </select>
                </div>
                <div>
                    <label class="field-label">Ordenar por</label>
                    <div style="display:flex;gap:4px;">
                        <select name="sort">
                            <option value="id">ID</option>
                            <option value="username">Usuario</option>
                            <option value="elo_rating">MMR</option>
                            <option value="coins">Monedas</option>
                            <option value="dismantle_points">Pts Desarme</option>
                            <option value="last_seen_at">Última conexión</option>
                        </select>
                        <select name="dir" style="width:82px;">
                            <option value="DESC">DESC</option>
                            <option value="ASC">ASC</option>
                        </select>
                    </div>
                </div>
                <div style="display:flex;align-items:end;gap:6px;">
                    <button type="submit" class="btn btn-primary" style="flex:1;">🔍 Filtrar</button>
                    <button type="button" id="adm-reset-filters-btn" class="btn">Limpiar</button>
                </div>
            </form>

            <div style="overflow-x:auto;">
                <table class="data-table" style="font-size:12.5px;">
                    <thead>
                        <tr>
                            <th>ID</th>
                            <th>Usuario / Título</th>
                            <th>Rol / Estado</th>
                            <th>División / MMR</th>
                            <th>Consumibles (🪙 / 💎 / 📦)</th>
                            <th>Colección / Decks</th>
                            <th>G / P · Aband.</th>
                            <th>Acciones</th>
                        </tr>
                    </thead>
                    <tbody id="adm-users-tbody">
                        <tr><td colspan="8">Cargando lista de usuarios...</td></tr>
                    </tbody>
                </table>
            </div>
            <div id="adm-users-pag" class="pagination-bar"></div>
        </div>
    `;

    const accentColorMap = {
        green: 'var(--accent-green)',
        cyan: 'var(--accent-cyan)',
        gold: 'var(--accent-gold)',
        purple: 'var(--accent-purple)',
        blue: 'var(--accent-blue)',
        red: 'var(--accent-red)',
    };

    async function loadKpis() {
        try {
            const res = await apiGet('api/admin.php', { action: 'kpis' });
            const grid = root.querySelector('#adm-kpi-grid');
            grid.innerHTML = (res.kpis || []).map((k) => {
                const col = accentColorMap[k.accent] || 'var(--accent-cyan)';
                return `
                    <button type="button" class="admin-kpi-card ${activeKpiKey === k.key ? 'active' : ''}" data-kpi-key="${esc(k.key)}">
                        <div style="display:flex;justify-content:space-between;align-items:center;width:100%;">
                            <span style="font-size:11.5px;font-weight:800;color:var(--text-muted);text-transform:uppercase;">${esc(k.label)}</span>
                            <span style="font-size:16px;">${esc(k.icon)}</span>
                        </div>
                        <div class="admin-kpi-value" style="color:${col};">${Number(k.value).toLocaleString('es-ES')}</div>
                        <div style="font-size:11.5px;color:var(--text-muted);">${esc(k.sub)}</div>
                    </button>
                `;
            }).join('');

            grid.querySelectorAll('[data-kpi-key]').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const key = btn.dataset.kpiKey;
                    if (activeKpiKey === key) {
                        activeKpiKey = null;
                        root.querySelector('#adm-drilldown-box').classList.add('hidden');
                        grid.querySelectorAll('[data-kpi-key]').forEach((x) => x.classList.remove('active'));
                    } else {
                        activeKpiKey = key;
                        grid.querySelectorAll('[data-kpi-key]').forEach((x) => x.classList.toggle('active', x === btn));
                        loadKpiDrilldown(key);
                    }
                });
            });
        } catch (err) {
            showToast(err.message, 'error');
        }
    }

    async function loadKpiDrilldown(key) {
        const box = root.querySelector('#adm-drilldown-box');
        box.classList.remove('hidden');
        box.innerHTML = `<div style="color:var(--text-muted);">Cargando detalle de métrica...</div>`;

        try {
            const res = await apiGet('api/admin.php', { action: 'kpi_drilldown', kpi: key });
            const items = res.items || [];

            let tableHtml = '';
            if (!items.length) {
                tableHtml = `<div style="color:var(--text-muted);padding:12px 0;">No hay registros activos en este momento para esta métrica.</div>`;
            } else if (res.kind === 'live_matches') {
                tableHtml = `
                    <table class="data-table" style="font-size:12px;">
                        <thead>
                            <tr><th>ID / Sala</th><th>Modo / Estado</th><th>Jugador 1 (Mazo)</th><th>Jugador 2 (Mazo)</th><th>Turno / Fase</th><th>Tiempo</th><th>Moderación</th></tr>
                        </thead>
                        <tbody>
                            ${items.map((m) => `
                                <tr>
                                    <td>#${m.id}${m.room_code ? ` · <code>${esc(m.room_code)}</code>` : ''}</td>
                                    <td><strong>${esc(m.match_type.toUpperCase())}</strong> · ${esc(m.status)}</td>
                                    <td>
                                        <button type="button" class="rival-link" data-adm-uid="${m.player1_id}">${esc(m.p1_username || 'J1')}</button>
                                        <div style="font-size:11px;color:var(--text-muted);">${esc(m.p1_deck || '-')} ${Number(m.p1_disconnected_at) > 0 ? '⚠️ Desc.' : ''}</div>
                                    </td>
                                    <td>
                                        ${m.player2_id ? `<button type="button" class="rival-link" data-adm-uid="${m.player2_id}">${esc(m.p2_username || 'J2')}</button>` : '<em>Esperando...</em>'}
                                        <div style="font-size:11px;color:var(--text-muted);">${esc(m.p2_deck || '-')} ${Number(m.p2_disconnected_at) > 0 ? '⚠️ Desc.' : ''}</div>
                                    </td>
                                    <td>T${m.turn_number} · ${esc(m.phase)}</td>
                                    <td>⏱️ ${formatDuration(m.elapsed_seconds)}</td>
                                    <td><button type="button" class="btn btn-danger btn-sm" data-close-match="${m.id}">🛑 Cerrar Sala</button></td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                `;
            } else if (res.kind === 'queue') {
                tableHtml = `
                    <table class="data-table" style="font-size:12px;">
                        <thead><tr><th>Jugador</th><th>Cola</th><th>Mazo</th><th>MMR</th><th>Espera</th></tr></thead>
                        <tbody>
                            ${items.map((q) => `
                                <tr>
                                    <td><button type="button" class="rival-link" data-adm-uid="${q.user_id}">${esc(q.username)}</button></td>
                                    <td>${esc(q.queue_type.toUpperCase())}</td>
                                    <td>${esc(q.deck_name || '-')}</td>
                                    <td>${q.elo_rating} MMR</td>
                                    <td>⏱️ ${formatDuration(q.waited_seconds)}</td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                `;
            } else if (res.kind === 'finished_matches') {
                tableHtml = `
                    <table class="data-table" style="font-size:12px;">
                        <thead><tr><th>ID</th><th>Modo</th><th>Jugador 1</th><th>Jugador 2</th><th>Resultado / Motivo</th><th>Duración</th><th>Fecha</th></tr></thead>
                        <tbody>
                            ${items.map((m) => `
                                <tr>
                                    <td>#${m.id}</td>
                                    <td>${esc(m.match_type.toUpperCase())}</td>
                                    <td><button type="button" class="rival-link" data-adm-uid="${m.player1_id}">${esc(m.p1_username || 'J1')}</button> (${m.elo_change_p1 >= 0 ? '+' : ''}${m.elo_change_p1})</td>
                                    <td>${m.player2_id ? `<button type="button" class="rival-link" data-adm-uid="${m.player2_id}">${esc(m.p2_username || 'J2')}</button> (${m.elo_change_p2 >= 0 ? '+' : ''}${m.elo_change_p2})` : '-'}</td>
                                    <td>${Number(m.is_draw) === 1 ? 'Empate' : (m.winner_id == m.player1_id ? `Ganó ${esc(m.p1_username)}` : `Ganó ${esc(m.p2_username || '')}`)} · <span style="color:var(--text-muted);">${esc(m.end_reason || '-')}</span></td>
                                    <td>⏱️ ${formatDuration(m.duration_seconds)}</td>
                                    <td>${formatDateTime(m.ended_at)}</td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                `;
            } else if (res.kind === 'transactions') {
                tableHtml = `
                    <table class="data-table" style="font-size:12px;">
                        <thead><tr><th>ID</th><th>Usuario</th><th>Tipo</th><th>Detalle</th><th>🪙</th><th>💎</th><th>📦</th><th>Fecha</th></tr></thead>
                        <tbody>
                            ${items.map((tx) => `
                                <tr>
                                    <td>#${tx.id}</td>
                                    <td><button type="button" class="rival-link" data-adm-uid="${tx.user_id}">${esc(tx.username || '#' + tx.user_id)}</button></td>
                                    <td><code>${esc(tx.tx_type)}</code></td>
                                    <td>${esc(tx.summary)}</td>
                                    <td style="color:${tx.coins_delta >= 0 ? '#4ade80' : '#f87171'};">${tx.coins_delta >= 0 ? '+' : ''}${tx.coins_delta}</td>
                                    <td style="color:${tx.shards_delta >= 0 ? '#67e8f9' : '#f87171'};">${tx.shards_delta >= 0 ? '+' : ''}${tx.shards_delta}</td>
                                    <td style="color:${tx.packs_delta >= 0 ? '#d8b4fe' : '#f87171'};">${tx.packs_delta >= 0 ? '+' : ''}${tx.packs_delta}</td>
                                    <td>${formatDateTime(tx.created_at)}</td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                `;
            } else {
                tableHtml = `
                    <table class="data-table" style="font-size:12px;">
                        <thead><tr><th>ID</th><th>Usuario</th><th>Rol / Estado</th><th>Detalles</th><th>Acción</th></tr></thead>
                        <tbody>
                            ${items.map((u) => `
                                <tr>
                                    <td>#${u.id}</td>
                                    <td><strong>${esc(u.username)}</strong></td>
                                    <td>${roleBadgeHtml(u.role)} ${statusBadgeHtml(u.account_status || 'active')}</td>
                                    <td style="font-size:11.5px;color:var(--text-muted);">
                                        ${u.coins !== undefined ? `🪙 ${u.coins} · 💎 ${u.dismantle_points} · 📦 ${u.free_packs}` : ''}
                                        ${u.unique_cards !== undefined ? ` · 📚 ${u.unique_cards} únicas` : ''}
                                        ${u.ban_reason ? ` · Motivo: ${esc(u.ban_reason)}` : ''}
                                        ${u.abandon_streak ? ` · Racha aband.: ${u.abandon_streak}` : ''}
                                    </td>
                                    <td><button type="button" class="btn btn-primary btn-sm" data-adm-uid="${u.id}">🛠️ Gestionar</button></td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                `;
            }

            box.innerHTML = `
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;gap:8px;">
                    <strong style="font-size:15px;color:var(--accent-cyan);">🔎 ${esc(res.title)} (${items.length})</strong>
                    <button type="button" id="adm-close-drill-btn" class="btn btn-sm">✕ Cerrar Detalle</button>
                </div>
                <div style="overflow-x:auto;">${tableHtml}</div>
            `;

            box.querySelector('#adm-close-drill-btn')?.addEventListener('click', () => {
                activeKpiKey = null;
                box.classList.add('hidden');
                root.querySelectorAll('[data-kpi-key]').forEach((x) => x.classList.remove('active'));
            });
            box.querySelectorAll('[data-adm-uid]').forEach((b) => {
                b.addEventListener('click', () => openAdminUserModal(Number(b.dataset.admUid)));
            });
            box.querySelectorAll('[data-close-match]').forEach((b) => {
                b.addEventListener('click', async () => {
                    const mid = Number(b.dataset.closeMatch);
                    if (!window.confirm(`¿Forzar el cierre administrativo de la sala #${mid}?`)) return;
                    try {
                        await apiPost('api/admin.php', 'force_close_match', { match_id: mid });
                        showToast(`Sala #${mid} cerrada.`, 'info');
                        await Promise.all([loadKpis(), loadKpiDrilldown(key)]);
                    } catch (err) {
                        showToast(err.message, 'error');
                    }
                });
            });
        } catch (err) {
            box.innerHTML = `<div style="color:#f87171;">${esc(err.message)}</div>`;
        }
    }

    async function loadUsersTable(page = 1) {
        usersPage = page;
        const fd = new FormData(root.querySelector('#adm-users-filter-form'));
        const params = { action: 'users', page, per_page: 20 };
        fd.forEach((v, k) => {
            if (String(v).trim() !== '') params[k] = String(v).trim();
        });

        try {
            const res = await apiGet('api/admin.php', params);
            root.querySelector('#adm-users-total-lbl').textContent = `${res.pagination.total} cuenta(s)`;
            const tbody = root.querySelector('#adm-users-tbody');

            if (!res.users.length) {
                tbody.innerHTML = `<tr><td colspan="8" style="text-align:center;color:var(--text-muted);padding:20px;">No se encontraron usuarios con esos filtros.</td></tr>`;
            } else {
                tbody.innerHTML = res.users.map((u) => `
                    <tr>
                        <td>#${u.id}</td>
                        <td>
                            <div style="display:flex;align-items:center;gap:6px;">
                                <span style="color:${u.is_online ? '#34d399' : 'var(--text-muted)'};">●</span>
                                <strong>${esc(u.username)}</strong>
                            </div>
                            <div style="font-size:11px;color:${esc(u.title_color)};">${esc(u.title_name)}</div>
                        </td>
                        <td>
                            <div style="display:flex;gap:4px;flex-wrap:wrap;">
                                ${roleBadgeHtml(u.role)}
                                ${statusBadgeHtml(u.account_status)}
                            </div>
                            ${u.ban_reason ? `<div style="font-size:10.5px;color:#fca5a5;margin-top:2px;">${esc(u.ban_reason)}</div>` : ''}
                        </td>
                        <td>
                            <strong style="color:${esc(u.rank_tier.color)};">${u.elo_rating} MMR</strong>
                            <div style="font-size:11px;color:${esc(u.rank_tier.color)};">${esc(u.rank_tier.name)}</div>
                        </td>
                        <td>
                            <span style="color:#fde047;">🪙 ${u.coins}</span> ·
                            <span style="color:#67e8f9;">💎 ${u.dismantle_points}</span> ·
                            <span style="color:#d8b4fe;">📦 ${u.free_packs}</span>
                        </td>
                        <td>📚 ${u.unique_cards} únicas · 🗂️ ${u.decks_count} decks</td>
                        <td>
                            <span style="color:#34d399;">${u.total_wins}G</span> / <span style="color:#f87171;">${u.total_losses}P</span>
                            ${!u.ranked_status.can_play_ranked ? `<div style="font-size:10.5px;color:#fbbf24;">⚠️ Sanción Ranked</div>` : ''}
                        </td>
                        <td>
                            <div style="display:flex;gap:5px;flex-wrap:wrap;">
                                <button type="button" class="btn btn-primary btn-sm" data-manage-uid="${u.id}">🛠️ Editar / Ver</button>
                                <button type="button" class="btn btn-sm" data-pubprof-uid="${u.id}" title="Ver perfil público">👤</button>
                            </div>
                        </td>
                    </tr>
                `).join('');

                tbody.querySelectorAll('[data-manage-uid]').forEach((b) => {
                    b.addEventListener('click', () => openAdminUserModal(Number(b.dataset.manageUid)));
                });
                tbody.querySelectorAll('[data-pubprof-uid]').forEach((b) => {
                    b.addEventListener('click', () => openRivalProfileModal(Number(b.dataset.pubprofUid)));
                });
            }

            const pag = root.querySelector('#adm-users-pag');
            pag.innerHTML = '';
            const { page: p, total_pages: tp } = res.pagination;
            const prev = document.createElement('button');
            prev.type = 'button'; prev.className = 'btn btn-sm'; prev.textContent = '◀ Anterior'; prev.disabled = p <= 1;
            prev.addEventListener('click', () => loadUsersTable(p - 1));
            const lbl = document.createElement('span'); lbl.style.fontSize = '12.5px'; lbl.textContent = `Página ${p} / ${tp}`;
            const next = document.createElement('button');
            next.type = 'button'; next.className = 'btn btn-sm'; next.textContent = 'Siguiente ▶'; next.disabled = p >= tp;
            next.addEventListener('click', () => loadUsersTable(p + 1));
            pag.append(prev, lbl, next);
        } catch (err) {
            showToast(err.message, 'error');
        }
    }

    function openCreateUserModal() {
        openModal('➕ Crear Nueva Cuenta (Usuario o Administrador)', (body) => {
            body.innerHTML = `
                <form id="adm-create-form" class="filters-grid" style="grid-template-columns:1fr 1fr;">
                    <div>
                        <label class="field-label">Nombre de Usuario</label>
                        <input type="text" name="username" required minlength="3" maxlength="24" placeholder="Ej. HikariYagami">
                    </div>
                    <div>
                        <label class="field-label">Contraseña Inicial</label>
                        <input type="password" name="password" required minlength="8" maxlength="128" placeholder="Mínimo 8 caracteres">
                    </div>
                    <div>
                        <label class="field-label">Tipo de Perfil</label>
                        <select name="role">
                            <option value="user">👤 Usuario Estándar</option>
                            <option value="admin">🛡️ Administrador</option>
                        </select>
                    </div>
                    <div>
                        <label class="field-label">MMR Inicial</label>
                        <input type="number" name="elo_rating" value="1000" min="100" max="5000">
                    </div>
                    <div>
                        <label class="field-label">🪙 Monedas Iniciales</label>
                        <input type="number" name="coins" value="0" min="0">
                    </div>
                    <div>
                        <label class="field-label">💎 Puntos de Desarme</label>
                        <input type="number" name="dismantle_points" value="0" min="0">
                    </div>
                    <div>
                        <label class="field-label">📦 Sobres Gratis</label>
                        <input type="number" name="free_packs" value="0" min="0">
                    </div>
                    <div style="display:flex;align-items:center;gap:8px;padding-top:18px;">
                        <input type="checkbox" id="adm-cr-starter" checked style="width:auto;">
                        <label for="adm-cr-starter" style="font-size:12.5px;cursor:pointer;">Entregar Mazo Starter y sus cartas</label>
                    </div>
                    <div style="grid-column:1/-1;display:flex;justify-content:flex-end;gap:8px;margin-top:8px;">
                        <button type="button" class="btn" id="adm-cr-cancel">Cancelar</button>
                        <button type="submit" class="btn btn-primary">➕ Crear Cuenta</button>
                    </div>
                </form>
            `;
            body.querySelector('#adm-cr-cancel')?.addEventListener('click', closeModal);
            body.querySelector('#adm-create-form')?.addEventListener('submit', async (e) => {
                e.preventDefault();
                const fd = new FormData(e.target);
                const payload = Object.fromEntries(fd.entries());
                payload.grant_starter = body.querySelector('#adm-cr-starter').checked;
                try {
                    const res = await apiPost('api/admin.php', 'create_user', payload);
                    closeModal();
                    showToast(`Cuenta #${res.user_id} creada con éxito.`, 'success');
                    await Promise.all([loadKpis(), loadUsersTable(1)]);
                } catch (err) {
                    showToast(err.message, 'error');
                }
            });
        }, '640px');
    }

    async function openAdminUserModal(targetId) {
        let detail = null;
        let currentTab = 'account';
        let cardPage = 1;

        try {
            const res = await apiGet('api/admin.php', { action: 'user_detail', user_id: targetId });
            detail = res.detail;
        } catch (err) {
            showToast(err.message, 'error');
            return;
        }

        openModal(`🛡️ Administración 360° — #${detail.id} ${detail.username}`, (body) => {
            function renderModalContent() {
                body.innerHTML = `
                    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:12px;padding-bottom:10px;border-bottom:1px solid var(--border-subtle);">
                        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                            <strong style="font-size:18px;">${esc(detail.username)}</strong>
                            ${roleBadgeHtml(detail.role)}
                            ${statusBadgeHtml(detail.account_status)}
                            <span class="elo-chip" style="color:${esc(detail.rank_tier.color)};border-color:${esc(detail.rank_tier.color)};">${detail.elo_rating} MMR (${esc(detail.rank_tier.name)})</span>
                        </div>
                        <div style="display:flex;gap:8px;flex-wrap:wrap;font-size:12.5px;">
                            <span class="meta-pill" style="color:#fde047;">🪙 ${detail.coins}</span>
                            <span class="meta-pill" style="color:#67e8f9;">💎 ${detail.dismantle_points}</span>
                            <span class="meta-pill" style="color:#d8b4fe;">📦 ${detail.free_packs}</span>
                            <span class="meta-pill">📚 ${detail.collection_stats.unique_cards} únicas (${detail.collection_stats.total_copies} copias)</span>
                        </div>
                    </div>

                    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:14px;">
                        <button type="button" class="btn btn-sm ${currentTab === 'account' ? 'btn-primary' : ''}" data-utab="account">⚙️ Cuenta y Moderación</button>
                        <button type="button" class="btn btn-sm ${currentTab === 'cards' ? 'btn-primary' : ''}" data-utab="cards">🃏 Cartas y Rarezas (${detail.collection_stats.unique_cards})</button>
                        <button type="button" class="btn btn-sm ${currentTab === 'decks' ? 'btn-primary' : ''}" data-utab="decks">🗂️ Decks (${detail.decks.length})</button>
                        <button type="button" class="btn btn-sm ${currentTab === 'titles' ? 'btn-primary' : ''}" data-utab="titles">🎖️ Títulos, Logros y Medallas</button>
                        <button type="button" class="btn btn-sm ${currentTab === 'history' ? 'btn-primary' : ''}" data-utab="history">📜 Historial y Economía</button>
                    </div>

                    <div id="adm-u-tab-body"></div>
                `;

                body.querySelectorAll('[data-utab]').forEach((b) => {
                    b.addEventListener('click', () => {
                        currentTab = b.dataset.utab;
                        renderModalContent();
                    });
                });

                const pane = body.querySelector('#adm-u-tab-body');
                if (currentTab === 'account') renderAccountTab(pane);
                else if (currentTab === 'cards') renderCardsTab(pane);
                else if (currentTab === 'decks') renderDecksTab(pane);
                else if (currentTab === 'titles') renderTitlesMedalsTab(pane);
                else if (currentTab === 'history') renderHistoryTab(pane);
            }

            async function syncUpdatedDetail(nextDetail) {
                detail = nextDetail;
                if (detail.id === currentAdmin?.id && typeof callbacks.onRefreshSelf === 'function') {
                    await callbacks.onRefreshSelf();
                }
                await Promise.all([loadKpis(), loadUsersTable(usersPage)]);
                renderModalContent();
            }

            function renderAccountTab(pane) {
                pane.innerHTML = `
                    <form id="adm-edit-u-form" class="filters-grid" style="grid-template-columns:repeat(auto-fill,minmax(185px,1fr));">
                        <div>
                            <label class="field-label">Nombre de Usuario</label>
                            <input type="text" name="username" value="${esc(detail.username)}" required minlength="3" maxlength="24">
                        </div>
                        <div>
                            <label class="field-label">Nueva Contraseña (opcional)</label>
                            <input type="password" name="new_password" placeholder="Dejar vacío para no cambiar">
                        </div>
                        <div>
                            <label class="field-label">Rol de Perfil</label>
                            <select name="role">
                                <option value="user" ${detail.role === 'user' ? 'selected' : ''}>👤 Usuario</option>
                                <option value="admin" ${detail.role === 'admin' ? 'selected' : ''}>🛡️ Administrador</option>
                            </select>
                        </div>
                        <div>
                            <label class="field-label">Título Equipado</label>
                            <select name="selected_title_id">
                                ${detail.titles.map((t) => `<option value="${t.id}" ${t.id === detail.selected_title_id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}
                            </select>
                        </div>
                        <div>
                            <label class="field-label">🪙 Monedas</label>
                            <input type="number" name="coins" min="0" value="${detail.coins}">
                        </div>
                        <div>
                            <label class="field-label">💎 Puntos de Desarme</label>
                            <input type="number" name="dismantle_points" min="0" value="${detail.dismantle_points}">
                        </div>
                        <div>
                            <label class="field-label">📦 Sobres Gratis</label>
                            <input type="number" name="free_packs" min="0" value="${detail.free_packs}">
                        </div>
                        <div>
                            <label class="field-label">MMR Actual</label>
                            <input type="number" name="elo_rating" min="100" max="5000" value="${detail.elo_rating}">
                        </div>
                        <div>
                            <label class="field-label">MMR Máximo (Peak)</label>
                            <input type="number" name="peak_elo" min="100" max="5000" value="${detail.peak_elo}">
                        </div>
                        <div>
                            <label class="field-label">Carta Avatar</label>
                            <input type="text" name="avatar_card" value="${esc(detail.avatar_card || 'BT1-010')}" maxlength="24">
                        </div>
                        <div>
                            <label class="field-label">Ranked (G / P / E)</label>
                            <div style="display:flex;gap:4px;">
                                <input type="number" name="ranked_wins" min="0" value="${detail.ranked_wins}" title="Ranked Ganadas">
                                <input type="number" name="ranked_losses" min="0" value="${detail.ranked_losses}" title="Ranked Perdidas">
                                <input type="number" name="ranked_draws" min="0" value="${detail.ranked_draws}" title="Ranked Empates">
                            </div>
                        </div>
                        <div>
                            <label class="field-label">Casual (G / P / E)</label>
                            <div style="display:flex;gap:4px;">
                                <input type="number" name="casual_wins" min="0" value="${detail.casual_wins}" title="Casual Ganadas">
                                <input type="number" name="casual_losses" min="0" value="${detail.casual_losses}" title="Casual Perdidas">
                                <input type="number" name="casual_draws" min="0" value="${detail.casual_draws}" title="Casual Empates">
                            </div>
                        </div>
                        <div style="grid-column:1/-1;">
                            <label class="field-label">Biografía</label>
                            <input type="text" name="bio" value="${esc(detail.bio || '')}" maxlength="200">
                        </div>
                        <div style="grid-column:1/-1;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
                            <label style="display:inline-flex;align-items:center;gap:6px;font-size:12.5px;cursor:pointer;">
                                <input type="checkbox" id="adm-clear-pen" style="width:auto;">
                                Limpiar racha y sanción de abandonos Ranked (actual: ${detail.abandon_streak})
                            </label>
                            <button type="submit" class="btn btn-success">💾 Guardar Cambios de Cuenta</button>
                        </div>
                    </form>

                    <div class="panel" style="margin-top:16px;background:#091120;border-color:rgba(239,68,68,0.35);">
                        <h4 style="margin:0 0 8px;color:#fda4af;">🛡️ Moderación de Acceso: Bloquear, Banear o Eliminar Cuenta</h4>
                        ${detail.account_status !== 'active' ? `
                            <div class="ranked-lock-alert" style="margin-bottom:10px;">
                                Estado actual: <strong>${esc(detail.account_status.toUpperCase())}</strong>
                                ${detail.ban_reason ? ` · Motivo: ${esc(detail.ban_reason)}` : ''}
                                ${detail.banned_until ? ` · Hasta: ${formatDateTime(detail.banned_until)}` : ''}
                            </div>
                        ` : ''}
                        <div style="display:grid;grid-template-columns:1.5fr 130px auto;gap:8px;align-items:end;">
                            <div>
                                <label class="field-label">Motivo de Bloqueo / Baneo</label>
                                <input type="text" id="adm-mod-reason" value="${esc(detail.ban_reason || '')}" placeholder="Ej. Conducta antideportiva, abuso...">
                            </div>
                            <div>
                                <label class="field-label">Horas Ban (vacío=perm)</label>
                                <input type="number" id="adm-mod-hours" min="1" max="8760" placeholder="Permanente">
                            </div>
                            <div style="display:flex;gap:6px;flex-wrap:wrap;">
                                ${detail.account_status !== 'active' ? `<button type="button" id="adm-btn-activate" class="btn btn-success btn-sm">✓ Desbanear / Desbloquear</button>` : ''}
                                ${detail.account_status !== 'locked' ? `<button type="button" id="adm-btn-lock" class="btn btn-warning btn-sm">🔒 Bloquear</button>` : ''}
                                <button type="button" id="adm-btn-ban" class="btn btn-danger btn-sm">🚫 Banear</button>
                                <button type="button" id="adm-btn-delete" class="btn btn-sm" style="border-color:#ef4444;color:#fca5a5;">🗑️ Eliminar Cuenta</button>
                            </div>
                        </div>
                    </div>
                `;

                pane.querySelector('#adm-edit-u-form')?.addEventListener('submit', async (e) => {
                    e.preventDefault();
                    const fd = new FormData(e.target);
                    const payload = Object.fromEntries(fd.entries());
                    payload.user_id = detail.id;
                    payload.clear_ranked_penalty = pane.querySelector('#adm-clear-pen').checked;
                    try {
                        const res = await apiPost('api/admin.php', 'update_user', payload);
                        showToast('Datos del usuario actualizados.', 'success');
                        await syncUpdatedDetail(res.detail);
                    } catch (err) {
                        showToast(err.message, 'error');
                    }
                });

                const changeStatus = async (status) => {
                    try {
                        const res = await apiPost('api/admin.php', 'set_status', {
                            user_id: detail.id,
                            status,
                            reason: pane.querySelector('#adm-mod-reason').value.trim(),
                            ban_hours: pane.querySelector('#adm-mod-hours').value.trim(),
                        });
                        showToast(`Estado de cuenta actualizado a: ${status.toUpperCase()}.`, 'success');
                        await syncUpdatedDetail(res.detail);
                    } catch (err) {
                        showToast(err.message, 'error');
                    }
                };

                pane.querySelector('#adm-btn-activate')?.addEventListener('click', () => changeStatus('active'));
                pane.querySelector('#adm-btn-lock')?.addEventListener('click', () => changeStatus('locked'));
                pane.querySelector('#adm-btn-ban')?.addEventListener('click', () => changeStatus('banned'));
                pane.querySelector('#adm-btn-delete')?.addEventListener('click', async () => {
                    if (!window.confirm(`⚠️ ¿Eliminar PERMANENTEMENTE la cuenta "${detail.username}" (#${detail.id}) y todos sus mazos y cartas? Esta acción no se puede deshacer.`)) return;
                    try {
                        await apiPost('api/admin.php', 'delete_user', { user_id: detail.id });
                        closeModal();
                        showToast(`Cuenta ${detail.username} eliminada.`, 'info');
                        await Promise.all([loadKpis(), loadUsersTable(1)]);
                    } catch (err) {
                        showToast(err.message, 'error');
                    }
                });
            }

            function renderCardsTab(pane) {
                const byRar = detail.collection_stats.by_visual_rarity || {};
                pane.innerHTML = `
                    <div class="meta-pills" style="margin-bottom:10px;">
                        ${RARITY_OPTIONS.map((r) => `<span class="meta-pill">Rareza ${r}: <strong>${byRar[r] || 0}</strong></span>`).join('')}
                    </div>
                    <form id="adm-ucards-form" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
                        <select name="mode" style="width:220px;">
                            <option value="owned">Cartas que posee (${detail.collection_stats.unique_cards})</option>
                            <option value="all">Todo el Catálogo (Agregar nuevas)</option>
                            <option value="missing">Solo Faltantes (x0)</option>
                        </select>
                        <input type="text" name="q" placeholder="🔍 Código o nombre (ej. BT1-084, Omnimon)..." style="max-width:260px;">
                        <select name="visual_rarity" style="width:140px;">
                            <option value="">Rareza Visual</option>
                            ${RARITY_OPTIONS.map((r) => `<option value="${r}">${r}</option>`).join('')}
                        </select>
                        <button type="submit" class="btn btn-primary btn-sm">Buscar</button>
                    </form>
                    <div id="adm-ucards-list" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(275px,1fr));gap:8px;"></div>
                    <div id="adm-ucards-pag" class="pagination-bar"></div>
                `;

                const loadCards = async (p = 1) => {
                    cardPage = p;
                    const fd = new FormData(pane.querySelector('#adm-ucards-form'));
                    const params = { action: 'user_cards', user_id: detail.id, page: p, per_page: 18 };
                    fd.forEach((v, k) => { if (String(v).trim() !== '') params[k] = String(v).trim(); });

                    try {
                        const res = await apiGet('api/admin.php', params);
                        const listEl = pane.querySelector('#adm-ucards-list');
                        listEl.innerHTML = '';
                        if (!res.cards.length) {
                            listEl.innerHTML = `<div style="grid-column:1/-1;color:var(--text-muted);padding:16px;">Sin resultados. Cambia a "Todo el Catálogo" para agregarle cartas nuevas.</div>`;
                        }
                        res.cards.forEach((c) => {
                            const row = document.createElement('div');
                            row.className = 'stat-card';
                            row.style.display = 'grid';
                            row.style.gridTemplateColumns = '62px 1fr';
                            row.style.gap = '10px';
                            row.style.alignItems = 'center';

                            const thumb = document.createElement('div');
                            thumb.appendChild(createCardElement(c, { showRarityTag: false, unownedGray: c.owned_qty === 0, onClick: () => openCardInspector(c) }));

                            const right = document.createElement('div');
                            right.innerHTML = `
                                <div style="font-size:12px;font-weight:800;">${esc(c.card_number)} · ${esc(c.name)}</div>
                                <div style="display:flex;gap:4px;align-items:center;margin-top:6px;">
                                    <input type="number" class="adm-c-qty" min="0" max="999" value="${c.owned_qty}" style="width:68px;padding:4px 6px;" title="Cantidad (0 = quitar)">
                                    <select class="adm-c-rar" style="width:76px;padding:4px 6px;">
                                        ${RARITY_OPTIONS.map((r) => `<option value="${r}" ${c.unlocked_rarity === r ? 'selected' : ''}>${r}</option>`).join('')}
                                    </select>
                                    <button type="button" class="btn btn-primary btn-sm adm-c-save" style="padding:4px 8px;">💾</button>
                                </div>
                            `;
                            right.querySelector('.adm-c-save').addEventListener('click', async () => {
                                const qty = Number(right.querySelector('.adm-c-qty').value) || 0;
                                const rar = right.querySelector('.adm-c-rar').value;
                                try {
                                    const r = await apiPost('api/admin.php', 'set_user_card', {
                                        user_id: detail.id,
                                        card_number: c.card_number,
                                        quantity: qty,
                                        unlocked_rarity: rar,
                                    });
                                    detail = r.detail;
                                    showToast(`${c.card_number} actualizado → x${qty} (${rar}).`, 'success');
                                    await loadCards(cardPage);
                                } catch (err) {
                                    showToast(err.message, 'error');
                                }
                            });
                            row.append(thumb, right);
                            listEl.appendChild(row);
                        });

                        const pag = pane.querySelector('#adm-ucards-pag');
                        pag.innerHTML = '';
                        const { page: cp, total_pages: tp } = res.pagination;
                        const prev = document.createElement('button');
                        prev.type = 'button'; prev.className = 'btn btn-sm'; prev.textContent = '◀'; prev.disabled = cp <= 1;
                        prev.addEventListener('click', () => loadCards(cp - 1));
                        const sp = document.createElement('span'); sp.style.fontSize = '12px'; sp.textContent = `${cp} / ${tp}`;
                        const next = document.createElement('button');
                        next.type = 'button'; next.className = 'btn btn-sm'; next.textContent = '▶'; next.disabled = cp >= tp;
                        next.addEventListener('click', () => loadCards(cp + 1));
                        pag.append(prev, sp, next);
                    } catch (err) {
                        showToast(err.message, 'error');
                    }
                };

                pane.querySelector('#adm-ucards-form')?.addEventListener('submit', (e) => {
                    e.preventDefault();
                    loadCards(1);
                });
                loadCards(cardPage);
            }

            function renderDecksTab(pane) {
                if (!detail.decks.length) {
                    pane.innerHTML = `<div style="color:var(--text-muted);padding:16px;">Este usuario no tiene mazos creados.</div>`;
                    return;
                }
                pane.innerHTML = detail.decks.map((d) => `
                    <div class="stat-card" style="margin-bottom:10px;">
                        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
                            <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;flex:1;">
                                <span>${d.is_valid ? '✅' : '⚠️'}</span>
                                <input type="text" class="adm-dk-name" value="${esc(d.name)}" maxlength="80" style="max-width:220px;padding:4px 8px;">
                                <input type="text" class="adm-dk-desc" value="${esc(d.description || '')}" maxlength="240" placeholder="Descripción..." style="max-width:260px;padding:4px 8px;">
                                <span style="font-size:12px;color:var(--text-muted);">(${esc(d.primary_color)} · ${d.main_count}/50 Main + ${d.egg_count} Eggs)</span>
                            </div>
                            <div style="display:flex;gap:6px;">
                                <button type="button" class="btn btn-primary btn-sm" data-save-deck="${d.id}">💾 Guardar</button>
                                <button type="button" class="btn btn-danger btn-sm" data-del-deck="${d.id}">🗑️ Eliminar</button>
                            </div>
                        </div>
                        <div style="font-size:11.5px;color:var(--text-muted);line-height:1.5;">
                            <strong>Eggs:</strong> ${(d.egg_cards || []).map((c) => `${c.quantity}x ${esc(c.card_number)} (${esc(c.name)})`).join(', ') || 'Ninguno'}<br>
                            <strong>Main:</strong> ${(d.main_cards || []).map((c) => `${c.quantity}x ${esc(c.card_number)}`).join(', ') || 'Vacío'}
                        </div>
                    </div>
                `).join('');

                pane.querySelectorAll('[data-save-deck]').forEach((b) => {
                    b.addEventListener('click', async () => {
                        const cardBox = b.closest('.stat-card');
                        const did = Number(b.dataset.saveDeck);
                        try {
                            const res = await apiPost('api/admin.php', 'update_deck_meta', {
                                user_id: detail.id,
                                deck_id: did,
                                name: cardBox.querySelector('.adm-dk-name').value.trim(),
                                description: cardBox.querySelector('.adm-dk-desc').value.trim(),
                            });
                            showToast('Mazo actualizado.', 'success');
                            await syncUpdatedDetail(res.detail);
                        } catch (err) {
                            showToast(err.message, 'error');
                        }
                    });
                });

                pane.querySelectorAll('[data-del-deck]').forEach((b) => {
                    b.addEventListener('click', async () => {
                        const did = Number(b.dataset.delDeck);
                        if (!window.confirm('¿Eliminar este mazo del usuario?')) return;
                        try {
                            const res = await apiPost('api/admin.php', 'delete_deck', { user_id: detail.id, deck_id: did });
                            showToast('Mazo eliminado.', 'info');
                            await syncUpdatedDetail(res.detail);
                        } catch (err) {
                            showToast(err.message, 'error');
                        }
                    });
                });
            }

            function renderTitlesMedalsTab(pane) {
                pane.innerHTML = `
                    <h4 style="margin:0 0 8px;">🎖️ Títulos de Jugador (Otorgar / Revocar)</h4>
                    <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:8px;margin-bottom:16px;">
                        ${detail.titles.map((t) => `
                            <div class="stat-card" style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 10px;">
                                <div>
                                    <div style="font-weight:800;font-size:12.5px;color:${esc(t.badge_color)};">${esc(t.name)}</div>
                                    <div style="font-size:11px;color:var(--text-muted);">${esc(t.description)}</div>
                                </div>
                                ${t.is_default ? `<span class="res-chip res-win">Base</span>` : `
                                    <button type="button" class="btn btn-sm ${t.unlocked ? 'btn-danger' : 'btn-success'}" data-tgl-title="${t.id}" data-grant="${t.unlocked ? '0' : '1'}">
                                        ${t.unlocked ? 'Revocar' : 'Otorgar'}
                                    </button>
                                `}
                            </div>
                        `).join('')}
                    </div>

                    <h4 style="margin:0 0 8px;">🏅 Logros y Medallas (Otorgar / Revocar)</h4>
                    <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:8px;">
                        ${detail.achievements.map((a) => `
                            <div class="stat-card" style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 10px;">
                                <div>
                                    <div style="font-weight:800;font-size:12.5px;">${esc(a.icon)} ${esc(a.name)} <span style="font-size:10.5px;color:var(--accent-gold);">[${esc(a.medal_tier)}]</span></div>
                                    <div style="font-size:11px;color:var(--text-muted);">${esc(a.description)}</div>
                                </div>
                                <button type="button" class="btn btn-sm ${a.unlocked ? 'btn-danger' : 'btn-success'}" data-tgl-ach="${a.id}" data-grant="${a.unlocked ? '0' : '1'}">
                                    ${a.unlocked ? 'Revocar' : 'Otorgar'}
                                </button>
                            </div>
                        `).join('')}
                    </div>
                `;

                pane.querySelectorAll('[data-tgl-title]').forEach((b) => {
                    b.addEventListener('click', async () => {
                        try {
                            const res = await apiPost('api/admin.php', 'toggle_title', {
                                user_id: detail.id,
                                title_id: Number(b.dataset.tglTitle),
                                grant: b.dataset.grant === '1',
                            });
                            await syncUpdatedDetail(res.detail);
                        } catch (err) {
                            showToast(err.message, 'error');
                        }
                    });
                });
                pane.querySelectorAll('[data-tgl-ach]').forEach((b) => {
                    b.addEventListener('click', async () => {
                        try {
                            const res = await apiPost('api/admin.php', 'toggle_achievement', {
                                user_id: detail.id,
                                achievement_id: Number(b.dataset.tglAch),
                                grant: b.dataset.grant === '1',
                            });
                            await syncUpdatedDetail(res.detail);
                        } catch (err) {
                            showToast(err.message, 'error');
                        }
                    });
                });
            }

            function renderHistoryTab(pane) {
                pane.innerHTML = `
                    <h4 style="margin:0 0 6px;">⚔️ Últimas Partidas (${detail.history.length})</h4>
                    <div style="overflow-x:auto;margin-bottom:14px;">
                        <table class="data-table" style="font-size:12px;">
                            <thead><tr><th>Fecha</th><th>Modo</th><th>Resultado</th><th>Rival</th><th>MMR</th><th>Duración</th></tr></thead>
                            <tbody>
                                ${detail.history.length ? detail.history.map((h) => `
                                    <tr>
                                        <td>${formatDateTime(h.ended_at)}</td>
                                        <td>${esc(h.match_type)}</td>
                                        <td><strong>${esc(h.result.toUpperCase())}</strong> (${esc(h.end_reason || '-')})</td>
                                        <td>${esc(h.rival_username)}</td>
                                        <td>${h.match_type === 'ranked' ? (h.elo_change >= 0 ? '+' : '') + h.elo_change : '-'}</td>
                                        <td>⏱️ ${formatDuration(h.duration_seconds)}</td>
                                    </tr>
                                `).join('') : `<tr><td colspan="6" style="color:var(--text-muted);">Sin partidas registradas.</td></tr>`}
                            </tbody>
                        </table>
                    </div>

                    <h4 style="margin:0 0 6px;">🏪 Historial de Transacciones y Recompensas (${detail.transactions.length})</h4>
                    <div style="overflow-x:auto;">
                        <table class="data-table" style="font-size:12px;">
                            <thead><tr><th>Fecha</th><th>Tipo</th><th>Resumen</th><th>🪙</th><th>💎</th><th>📦</th></tr></thead>
                            <tbody>
                                ${detail.transactions.length ? detail.transactions.map((t) => `
                                    <tr>
                                        <td>${formatDateTime(t.created_at)}</td>
                                        <td><code>${esc(t.tx_type)}</code></td>
                                        <td>${esc(t.summary)}</td>
                                        <td>${t.coins_delta >= 0 ? '+' : ''}${t.coins_delta}</td>
                                        <td>${t.shards_delta >= 0 ? '+' : ''}${t.shards_delta}</td>
                                        <td>${t.packs_delta >= 0 ? '+' : ''}${t.packs_delta}</td>
                                    </tr>
                                `).join('') : `<tr><td colspan="6" style="color:var(--text-muted);">Sin movimientos económicos.</td></tr>`}
                            </tbody>
                        </table>
                    </div>
                `;
            }

            renderModalContent();
        }, '1020px');
    }

    async function loadGameSettings() {
        try {
            const res = await apiGet('api/admin.php', { action: 'game_settings' });
            const modes = res.modes || {};
            ['private', 'casual', 'ranked'].forEach((m) => {
                const cfg = modes[m] || { turn_seconds: 300, timeout_action: 'pass_turn' };
                const secInput = root.querySelector(`#adm-sec-${m}`);
                const actSelect = root.querySelector(`#adm-act-${m}`);
                const fmtBadge = root.querySelector(`#adm-fmt-${m}`);
                if (secInput) secInput.value = Number(cfg.turn_seconds || 300);
                if (actSelect) actSelect.value = cfg.timeout_action === 'concede' ? 'concede' : 'pass_turn';
                if (fmtBadge) fmtBadge.textContent = formatDuration(Number(cfg.turn_seconds || 300));
            });
        } catch (err) {
            showToast(err.message, 'error');
        }
    }

    ['private', 'casual', 'ranked'].forEach((m) => {
        const secInput = root.querySelector(`#adm-sec-${m}`);
        const fmtBadge = root.querySelector(`#adm-fmt-${m}`);
        secInput?.addEventListener('input', () => {
            const v = Math.max(0, Number(secInput.value || 0));
            if (fmtBadge) fmtBadge.textContent = formatDuration(v);
        });
    });

    root.querySelectorAll('[data-preset-mode]').forEach((btn) => {
        btn.addEventListener('click', () => {
            const m = btn.dataset.presetMode;
            const s = Number(btn.dataset.presetSec || 300);
            const secInput = root.querySelector(`#adm-sec-${m}`);
            const fmtBadge = root.querySelector(`#adm-fmt-${m}`);
            if (secInput) secInput.value = s;
            if (fmtBadge) fmtBadge.textContent = formatDuration(s);
        });
    });

    root.querySelector('#adm-game-settings-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const payload = { modes: {} };
        ['private', 'casual', 'ranked'].forEach((m) => {
            payload.modes[m] = {
                turn_seconds: Number(root.querySelector(`#adm-sec-${m}`)?.value || 300),
                timeout_action: root.querySelector(`#adm-act-${m}`)?.value || 'pass_turn',
            };
        });
        try {
            await apiPost('api/admin.php', 'save_game_settings', payload);
            showToast('✅ Configuración de tiempo y reglas de turno guardada correctamente.', 'success');
            await loadGameSettings();
        } catch (err) {
            showToast(err.message, 'error');
        }
    });

    root.querySelector('#adm-refresh-all-btn')?.addEventListener('click', () => {
        loadKpis();
        loadGameSettings();
        if (activeKpiKey) loadKpiDrilldown(activeKpiKey);
        loadUsersTable(usersPage);
    });
    root.querySelector('#adm-create-user-btn')?.addEventListener('click', openCreateUserModal);
    root.querySelector('#adm-users-filter-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        loadUsersTable(1);
    });
    root.querySelector('#adm-reset-filters-btn')?.addEventListener('click', () => {
        root.querySelector('#adm-users-filter-form').reset();
        loadUsersTable(1);
    });

    await Promise.all([loadKpis(), loadGameSettings(), loadUsersTable(1)]);
}
