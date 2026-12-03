import { apiGet, apiPost, closeModal, esc, formatDateTime, formatDuration, openModal, showToast } from './api.js';
import { createCardElement, openCardInspector } from './cards-ui.js';

const MEDAL_TIER_COLORS = {
    bronze: '#d97706',
    silver: '#cbd5e1',
    gold: '#facc15',
    platinum: '#38bdf8',
    sovereign: '#f43f5e',
};

function openFavoritePickerModal(currentCodes, onSaved) {
    const selected = [...currentCodes].slice(0, 3);
    let page = 1;

    openModal('⭐ Elegir hasta 3 Cartas Favoritas (solo cartas que posees)', (body) => {
        body.innerHTML = `
            <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px;">
                <input type="text" id="fav-q" placeholder="🔍 Buscar en tu colección..." style="max-width:320px;">
                <button type="button" id="fav-search-btn" class="btn btn-sm btn-primary">Buscar</button>
                <span id="fav-sel-lbl" style="font-size:12.5px;font-weight:800;color:var(--accent-gold);"></span>
            </div>
            <div id="fav-grid" class="cards-grid compact"></div>
            <div id="fav-pag" class="pagination-bar"></div>
            <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px;">
                <button type="button" id="fav-clear-btn" class="btn">Quitar todas</button>
                <button type="button" id="fav-save-btn" class="btn btn-primary">💾 Guardar Favoritas</button>
            </div>
        `;
        const grid = body.querySelector('#fav-grid');
        const pag = body.querySelector('#fav-pag');
        const lbl = body.querySelector('#fav-sel-lbl');
        const updateLbl = () => { lbl.textContent = `Seleccionadas: ${selected.length} / 3 ${selected.length ? '(' + selected.join(', ') + ')' : ''}`; };

        async function load(p = 1) {
            page = p;
            try {
                const res = await apiGet('api/shop.php', {
                    action: 'cards',
                    ownership: 'owned',
                    q: body.querySelector('#fav-q').value.trim(),
                    page,
                    per_page: 24,
                    sort: 'owned',
                    dir: 'DESC',
                });
                grid.innerHTML = '';
                if (!res.cards.length) {
                    grid.innerHTML = `<div style="grid-column:1/-1;color:var(--text-muted);padding:16px;">No se encontraron cartas en tu colección.</div>`;
                }
                res.cards.forEach((c) => {
                    const wrap = document.createElement('div');
                    wrap.style.position = 'relative';
                    const el = createCardElement(c, {
                        onClick: () => {
                            const idx = selected.indexOf(c.card_number);
                            if (idx >= 0) {
                                selected.splice(idx, 1);
                            } else if (selected.length >= 3) {
                                showToast('Solo puedes elegir hasta 3 cartas favoritas.', 'error');
                                return;
                            } else {
                                selected.push(c.card_number);
                            }
                            el.style.outline = selected.includes(c.card_number) ? '3px solid var(--accent-gold)' : '';
                            updateLbl();
                        },
                        onContextMenu: () => openCardInspector(c),
                    });
                    if (selected.includes(c.card_number)) el.style.outline = '3px solid var(--accent-gold)';
                    const cap = document.createElement('div');
                    cap.style.fontSize = '10.5px';
                    cap.style.textAlign = 'center';
                    cap.textContent = `${c.card_number} · x${c.owned_qty} · ${c.unlocked_rarity}`;
                    wrap.append(el, cap);
                    grid.appendChild(wrap);
                });
                pag.innerHTML = '';
                const { page: cp, total_pages: tp } = res.pagination;
                const prev = document.createElement('button');
                prev.type = 'button'; prev.className = 'btn btn-sm'; prev.textContent = '◀'; prev.disabled = cp <= 1;
                prev.addEventListener('click', () => load(cp - 1));
                const sp = document.createElement('span'); sp.style.fontSize = '12px'; sp.textContent = `${cp} / ${tp}`;
                const next = document.createElement('button');
                next.type = 'button'; next.className = 'btn btn-sm'; next.textContent = '▶'; next.disabled = cp >= tp;
                next.addEventListener('click', () => load(cp + 1));
                pag.append(prev, sp, next);
            } catch (err) {
                showToast(err.message, 'error');
            }
        }

        body.querySelector('#fav-search-btn').addEventListener('click', () => load(1));
        body.querySelector('#fav-q').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); load(1); } });
        body.querySelector('#fav-clear-btn').addEventListener('click', () => {
            selected.length = 0;
            updateLbl();
            load(page);
        });
        body.querySelector('#fav-save-btn').addEventListener('click', async () => {
            try {
                const res = await apiPost('api/auth.php', 'update_profile', { favorite_cards: selected });
                closeModal();
                showToast('Cartas favoritas actualizadas.', 'success');
                if (typeof onSaved === 'function') await onSaved(res.user);
            } catch (err) {
                showToast(err.message, 'error');
            }
        });
        updateLbl();
        load(1);
    }, '960px');
}

function renderStatCardHtml(label, s) {
    return `
        <div class="stat-card">
            <div style="display:flex;justify-content:space-between;align-items:center;">
                <strong>${esc(label)}</strong>
                <span style="font-size:12px;color:var(--text-muted);">${s.played} partidas</span>
            </div>
            <div class="wld-bar">
                <div class="wld-seg-win" style="width:${s.win_pct}%"></div>
                <div class="wld-seg-draw" style="width:${s.draw_pct}%"></div>
                <div class="wld-seg-loss" style="width:${s.loss_pct}%"></div>
            </div>
            <div style="display:flex;justify-content:space-between;font-size:12px;font-weight:700;">
                <span style="color:#34d399;">G: ${s.wins} (${s.win_pct}%)</span>
                <span style="color:#fbbf24;">E: ${s.draws} (${s.draw_pct}%)</span>
                <span style="color:#f87171;">P: ${s.losses} (${s.loss_pct}%)</span>
            </div>
        </div>
    `;
}

function buildProfileDom(container, profile, onSessionUserUpdated = null) {
    const avatarUrl = `https://images.digimoncard.io/images/cards/${encodeURIComponent(profile.avatar_card || 'BT1-010')}.webp`;
    const matchTypeLabels = {
        ranked: '🏆 Ranked',
        casual: '⚔️ Casual',
        private: '🔑 Privada',
    };
    const resLabels = {
        win: { txt: 'Victoria', cls: 'res-win' },
        loss: { txt: 'Derrota', cls: 'res-loss' },
        draw: { txt: 'Empate', cls: 'res-draw' },
        abandon: { txt: 'Abandono', cls: 'res-abandon' },
        no_contest: { txt: 'Sin Penalización', cls: 'res-nocontest' },
    };
    const rStatus = profile.ranked_status || { can_play_ranked: true, abandon_count: 0 };

    container.innerHTML = `
        <div class="profile-hero">
            <div class="profile-avatar-frame">
                <img src="${esc(avatarUrl)}" alt="Avatar">
            </div>
            <div style="flex:1;min-width:220px;">
                <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
                    <h2 style="margin:0;font-size:24px;">${esc(profile.username)}</h2>
                    <span class="title-badge" style="color:${esc(profile.title_color)};">${esc(profile.title_name)}</span>
                    <span style="font-size:11.5px;color:${profile.is_online ? '#34d399' : 'var(--text-muted)'};">
                        ● ${profile.is_online ? 'En línea' : 'Desconectado'}
                    </span>
                </div>
                <p style="margin:6px 0;color:var(--text-muted);font-size:13px;">
                    ${profile.bio ? esc(profile.bio) : 'Sin biografía configurada.'}
                </p>
                <div class="meta-pills" style="margin-bottom:0;">
                    <span class="meta-pill" style="color:${esc(profile.rank_tier.color)};border-color:${esc(profile.rank_tier.color)};">
                        Rango: ${esc(profile.rank_tier.name)} (${profile.elo_rating} MMR)
                    </span>
                    <span class="meta-pill">MMR Máximo: ${profile.peak_elo}</span>
                    <span class="meta-pill">Privadas jugadas: ${profile.stats.private_played} (no afectan %)</span>
                    <span class="meta-pill" style="color:${rStatus.can_play_ranked ? '#34d399' : '#f87171'};">
                        ${rStatus.can_play_ranked ? '✓ Ranked Habilitado' : '🔒 Ranked Suspendido'} · Abandonos: ${rStatus.abandon_count ?? 0}
                    </span>
                </div>
            </div>
        </div>

        ${profile.is_self ? `
        <div class="panel" style="background:var(--bg-panel-alt);margin-top:16px;">
            <h3 style="margin:0 0 10px;font-size:15px;">🎖️ Personalizar Título, Carta Avatar y Biografía</h3>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px;align-items:end;">
                <div>
                    <label class="field-label">Título Equipado</label>
                    <select id="prof-title-select">
                        ${profile.titles.map((t) => `
                            <option value="${t.id}" ${t.id === profile.selected_title_id ? 'selected' : ''} ${!t.unlocked ? 'disabled' : ''}>
                                ${t.unlocked ? '✓' : '🔒'} ${esc(t.name)} — ${esc(t.description)}
                            </option>
                        `).join('')}
                    </select>
                </div>
                <div>
                    <label class="field-label">Código de Carta Avatar (ej. BT5-086)</label>
                    <input type="text" id="prof-avatar-input" value="${esc(profile.avatar_card)}" maxlength="24">
                </div>
                <div>
                    <label class="field-label">Biografía corta</label>
                    <input type="text" id="prof-bio-input" value="${esc(profile.bio || '')}" maxlength="200" placeholder="Tu frase o clan...">
                </div>
                <button type="button" id="prof-save-btn" class="btn btn-primary">Guardar Perfil</button>
            </div>
        </div>
        ` : ''}

        <div class="panel" style="background:var(--bg-panel-alt);margin-top:16px;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                <h3 style="margin:0;font-size:15px;">⭐ Cartas Favoritas</h3>
                <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                    <span class="meta-pill">📚 Colección: ${profile.collection_summary?.unique_cards ?? 0} únicas · ${profile.collection_summary?.total_copies ?? 0} copias</span>
                    ${profile.is_self ? `<button type="button" id="prof-fav-edit-btn" class="btn btn-sm btn-primary">⭐ Elegir Favoritas</button>` : ''}
                </div>
            </div>
            <div class="fav-cards-showcase" id="prof-fav-showcase"></div>
        </div>

        <div class="panel" style="background:var(--bg-panel-alt);margin-top:16px;">
            <h3 style="margin:0 0 10px;font-size:15px;">🏅 Logros y Medallas (${profile.collection_summary?.earned_medals ?? 0} / ${profile.collection_summary?.total_medals ?? 0})</h3>
            <div class="medals-grid">
                ${(profile.achievements || []).map((a) => `
                    <div class="medal-card ${a.unlocked ? '' : 'locked'}" data-tier="${esc(a.medal_tier)}" title="${esc(a.description)}">
                        <div class="medal-emblem">${esc(a.icon || '🏅')}</div>
                        <div style="min-width:0;">
                            <strong style="font-size:13px;">${esc(a.name)}</strong>
                            <div style="font-size:11px;color:${MEDAL_TIER_COLORS[a.medal_tier] || '#cbd5e1'};font-weight:800;text-transform:uppercase;">${esc(a.medal_tier)}</div>
                            <div style="font-size:11px;color:var(--text-muted);">${a.unlocked ? '✅ ' + formatDateTime(a.unlocked_at) : '🔒 Bloqueado'}</div>
                        </div>
                    </div>
                `).join('') || '<div style="color:var(--text-muted);">Sin logros registrados.</div>'}
            </div>
        </div>

        <h3 style="margin:18px 0 6px;font-size:16px;">📊 Estadísticas Competitivas (Solo Casuales y Ranked)</h3>
        <div class="stats-cards-row">
            ${renderStatCardHtml('Global (Casual + Ranked)', profile.stats.global)}
            ${renderStatCardHtml('Competitivo Ranked', profile.stats.ranked)}
            ${renderStatCardHtml('Partidas Casuales', profile.stats.casual)}
        </div>

        <h3 style="margin:18px 0 8px;font-size:16px;">📜 Historial de Partidas</h3>
        <div style="overflow-x:auto;">
            <table class="data-table">
                <thead>
                    <tr>
                        <th>Fecha</th>
                        <th>Resultado</th>
                        <th>Rival</th>
                        <th>Tipo de Partida</th>
                        <th>Duración</th>
                        <th>Elo</th>
                    </tr>
                </thead>
                <tbody id="prof-history-tbody">
                    ${profile.history.length ? profile.history.map((h) => {
                        const rMeta = resLabels[h.result] || resLabels.loss;
                        const eloTxt = h.match_type === 'ranked'
                            ? `${h.elo_change >= 0 ? '+' : ''}${h.elo_change}`
                            : '—';
                        return `
                            <tr>
                                <td>${formatDateTime(h.ended_at)}</td>
                                <td><span class="res-chip ${rMeta.cls}">${rMeta.txt}</span></td>
                                <td>
                                    <button type="button" class="rival-link" data-rival-id="${h.rival_id}">
                                        ${esc(h.rival_username)}
                                    </button>
                                    <span style="font-size:11px;color:${esc(h.rival_title_color)};margin-left:4px;">[${esc(h.rival_title)}]</span>
                                </td>
                                <td>${matchTypeLabels[h.match_type] || esc(h.match_type)}</td>
                                <td>⏱️ ${formatDuration(h.duration_seconds)}</td>
                                <td style="font-weight:700;color:${h.elo_change > 0 ? '#34d399' : (h.elo_change < 0 ? '#f87171' : 'var(--text-muted)')};">${eloTxt}</td>
                            </tr>
                        `;
                    }).join('') : `<tr><td colspan="6" style="text-align:center;color:var(--text-muted);padding:24px;">Aún no hay partidas finalizadas registradas.</td></tr>`}
                </tbody>
            </table>
        </div>
    `;

    // Vitrina de 3 cartas favoritas con la rareza desbloqueada del dueño
    const favBox = container.querySelector('#prof-fav-showcase');
    if (favBox) {
        const favs = profile.favorite_cards || [];
        for (let i = 0; i < 3; i++) {
            const c = favs[i];
            if (c) {
                favBox.appendChild(createCardElement(c, { onClick: () => openCardInspector(c) }));
            } else {
                const empty = document.createElement('div');
                empty.className = 'fav-card-slot';
                empty.textContent = profile.is_self ? 'Espacio libre — elige una carta que poseas' : 'Sin carta favorita';
                favBox.appendChild(empty);
            }
        }
    }
    container.querySelector('#prof-fav-edit-btn')?.addEventListener('click', () => {
        const codes = (profile.favorite_cards || []).map((c) => c.card_number);
        openFavoritePickerModal(codes, async (u) => {
            if (u && typeof onSessionUserUpdated === 'function') onSessionUserUpdated(u);
            const fresh = await apiGet('api/profile.php', { action: 'view' });
            buildProfileDom(container, fresh.profile, onSessionUserUpdated);
        });
    });

    // Enlaces clicables al perfil de cualquier rival del historial
    container.querySelectorAll('[data-rival-id]').forEach((btn) => {
        btn.addEventListener('click', () => {
            const rid = Number(btn.dataset.rivalId);
            if (rid > 0) openRivalProfileModal(rid);
        });
    });

    if (profile.is_self) {
        container.querySelector('#prof-save-btn')?.addEventListener('click', async () => {
            try {
                const res = await apiPost('api/auth.php', 'update_profile', {
                    selected_title_id: Number(container.querySelector('#prof-title-select').value),
                    avatar_card: container.querySelector('#prof-avatar-input').value.trim().toUpperCase(),
                    bio: container.querySelector('#prof-bio-input').value.trim(),
                });
                showToast('Perfil y título actualizados.', 'success');
                if (typeof onSessionUserUpdated === 'function') {
                    onSessionUserUpdated(res.user);
                }
                const fresh = await apiGet('api/profile.php', { action: 'view' });
                buildProfileDom(container, fresh.profile, onSessionUserUpdated);
            } catch (err) {
                showToast(err.message, 'error');
            }
        });
    }
}

export async function renderProfileView(root, onSessionUserUpdated) {
    root.innerHTML = `<div class="panel" id="my-profile-panel">Cargando perfil...</div>`;
    const panel = root.querySelector('#my-profile-panel');
    try {
        const res = await apiGet('api/profile.php', { action: 'view' });
        buildProfileDom(panel, res.profile, onSessionUserUpdated);
    } catch (err) {
        panel.textContent = err.message;
    }
}

export async function openRivalProfileModal(userIdOrName) {
    try {
        const params = typeof userIdOrName === 'number'
            ? { action: 'view', user_id: userIdOrName }
            : { action: 'view', username: String(userIdOrName) };
        const res = await apiGet('api/profile.php', params);
        openModal(`👤 Perfil de Tamer — ${res.profile.username}`, (body) => {
            buildProfileDom(body, res.profile, null);
        }, '920px');
    } catch (err) {
        showToast(err.message || 'No se pudo abrir el perfil del jugador.', 'error');
    }
}

export async function renderLeaderboardView(root) {
    root.innerHTML = `
        <div class="panel">
            <div class="section-header">
                <h1 class="section-title">🏆 Clasificación Competitiva (Ranked Elo)</h1>
                <span class="mode-badge">Haz clic en cualquier jugador para ver su perfil e historial</span>
            </div>
            <div style="overflow-x:auto;">
                <table class="data-table">
                    <thead>
                        <tr>
                            <th>#</th>
                            <th>Jugador</th>
                            <th>Título</th>
                            <th>Rango</th>
                            <th>Elo</th>
                            <th>Ranked (G / P / E)</th>
                            <th>% Victoria Ranked</th>
                        </tr>
                    </thead>
                    <tbody id="lb-tbody">
                        <tr><td colspan="7">Cargando clasificación...</td></tr>
                    </tbody>
                </table>
            </div>
        </div>
    `;

    const tbody = root.querySelector('#lb-tbody');
    try {
        const res = await apiGet('api/profile.php', { action: 'leaderboard', limit: 50 });
        if (!res.leaderboard.length) {
            tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;">Sin jugadores registrados todavía.</td></tr>`;
            return;
        }
        tbody.innerHTML = res.leaderboard.map((u) => `
            <tr>
                <td style="font-weight:900;color:${u.rank <= 3 ? 'var(--accent-gold)' : 'var(--text-muted)'};">#${u.rank}</td>
                <td>
                    <button type="button" class="rival-link" data-uid="${u.id}">${esc(u.username)}</button>
                </td>
                <td><span class="title-badge" style="color:${esc(u.title_color)};">${esc(u.title_name)}</span></td>
                <td style="color:${esc(u.rank_tier.color)};font-weight:800;">${esc(u.rank_tier.name)}</td>
                <td style="font-weight:900;color:${esc(u.rank_tier.color)};">${u.elo_rating} MMR</td>
                <td>${u.ranked_stats.wins}G / ${u.ranked_stats.losses}P / ${u.ranked_stats.draws}E</td>
                <td style="font-weight:800;color:#34d399;">${u.ranked_stats.win_pct}%</td>
            </tr>
        `).join('');

        tbody.querySelectorAll('[data-uid]').forEach((b) => {
            b.addEventListener('click', () => openRivalProfileModal(Number(b.dataset.uid)));
        });
    } catch (err) {
        showToast(err.message, 'error');
    }
}
