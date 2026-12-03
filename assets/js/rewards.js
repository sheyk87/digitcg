import { apiGet, apiPost, esc, formatDateTime, showToast } from './api.js';

const MEDAL_TIER_LABELS = {
    bronze: { label: 'Medalla Bronce', color: '#d97706' },
    silver: { label: 'Medalla Plata', color: '#cbd5e1' },
    gold: { label: 'Medalla Oro', color: '#facc15' },
    platinum: { label: 'Medalla Platino', color: '#38bdf8' },
    sovereign: { label: 'Medalla Soberano', color: '#f43f5e' },
};

function formatRewardPills(c, sh, pk) {
    const out = [];
    if (c > 0) out.push(`<span class="meta-pill" style="color:#fde047;">+${c} 🪙</span>`);
    if (sh > 0) out.push(`<span class="meta-pill" style="color:#67e8f9;">+${sh} 💎</span>`);
    if (pk > 0) out.push(`<span class="meta-pill" style="color:#d8b4fe;">+${pk} 📦</span>`);
    return out.join(' ');
}

export async function renderRewardsView(root, currentUser, callbacks = {}) {
    root.innerHTML = `
        <div class="panel">
            <div class="boot-loader" style="min-height:240px;">
                <div class="spinner"></div>
                <p>Sincronizando misiones, recompensas de división y medallas...</p>
            </div>
        </div>
    `;

    async function loadAndDraw() {
        try {
            const ov = await apiGet('api/rewards.php', { action: 'overview' });
            drawOverview(ov);
        } catch (err) {
            root.innerHTML = `<div class="panel">${esc(err.message)}</div>`;
        }
    }

    function drawOverview(ov) {
        const daily = (ov.missions || []).filter((m) => m.period_type === 'daily');
        const weekly = (ov.missions || []).filter((m) => m.period_type === 'weekly');
        const milestones = ov.division_milestones || [];
        const achievements = ov.achievements || [];
        const unlockedCount = achievements.filter((a) => a.unlocked).length;

        const renderMissionCard = (m) => {
            const pct = m.target_value > 0 ? Math.min(100, Math.round((m.progress / m.target_value) * 100)) : 0;
            const canClaim = m.completed && !m.claimed;
            return `
                <div class="mission-card ${canClaim ? 'claimable' : ''}">
                    <div>
                        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                            <strong style="font-size:14.5px;">${esc(m.name)}</strong>
                            <span class="mode-badge" style="${m.period_type === 'weekly' ? 'background:rgba(168,85,247,0.2);color:#d8b4fe;' : ''}">
                                ${m.period_type === 'weekly' ? '🗓️ Semanal' : '☀️ Diaria'}
                            </span>
                        </div>
                        <p style="margin:6px 0 10px;font-size:12.5px;color:var(--text-muted);">${esc(m.description)}</p>
                        <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:4px;">
                            <span>Progreso: <strong>${m.progress} / ${m.target_value}</strong></span>
                            <span>${pct}%</span>
                        </div>
                        <div class="progress-track">
                            <div class="progress-fill ${m.completed ? 'green' : ''}" style="width:${pct}%;"></div>
                        </div>
                    </div>
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-top:4px;">
                        <div style="display:flex;gap:4px;flex-wrap:wrap;">
                            ${formatRewardPills(m.reward_coins, m.reward_shards, m.reward_packs)}
                        </div>
                        ${m.claimed
                            ? `<span class="res-chip res-win">✓ Reclamada</span>`
                            : (canClaim
                                ? `<button type="button" class="btn btn-warning btn-sm" data-claim-mid="${m.id}">🎁 Reclamar</button>`
                                : `<span style="font-size:11.5px;color:var(--text-muted);">En curso</span>`)
                        }
                    </div>
                </div>
            `;
        };

        root.innerHTML = `
            <div class="panel" style="margin-bottom:16px;">
                <div class="section-header" style="margin-bottom:6px;">
                    <div>
                        <h1 class="section-title">🎖️ Centro de Misiones, Recompensas y Medallas</h1>
                        <p style="margin:4px 0 0;font-size:12.5px;color:var(--text-muted);">
                            Completa objetivos jugando partidas Casual y Ranked, asciende de división y colecciona medallas permanentes.
                        </p>
                    </div>
                    <span class="mode-badge" style="font-size:12.5px;">🏅 Medallas ganadas: ${unlockedCount} / ${achievements.length}</span>
                </div>
            </div>

            <div class="panel" style="margin-bottom:16px;">
                <h2 style="margin:0 0 12px;font-size:17px;">☀️ Misiones Diarias</h2>
                <div class="missions-grid">${daily.map(renderMissionCard).join('')}</div>

                <h2 style="margin:20px 0 12px;font-size:17px;">🗓️ Misiones Semanales</h2>
                <div class="missions-grid">${weekly.map(renderMissionCard).join('')}</div>
            </div>

            <div class="panel" style="margin-bottom:16px;">
                <div class="section-header" style="margin-bottom:8px;">
                    <h2 style="margin:0;font-size:17px;">🏆 Hitos de Ascenso en Divisiones Ranked (Entrega Única por Cuenta)</h2>
                    <span style="font-size:12px;color:var(--text-muted);">Tu división sube y baja según tu MMR, pero cada cofre de ascenso se cobra 1 sola vez.</span>
                </div>
                <div class="stats-cards-row">
                    ${milestones.map((ms) => `
                        <div class="stat-card" style="border-color:${ms.claimed ? 'rgba(16,185,129,0.5)' : 'var(--border-subtle)'};">
                            <div style="display:flex;justify-content:space-between;align-items:center;">
                                <strong style="font-size:15px;">${esc(ms.name)}</strong>
                                <span class="res-chip ${ms.claimed ? 'res-win' : 'res-nocontest'}">${ms.claimed ? '✓ Entregado' : `${ms.min_elo}+ MMR`}</span>
                            </div>
                            <div style="margin-top:10px;display:flex;gap:5px;flex-wrap:wrap;">
                                ${formatRewardPills(ms.coins, ms.shards, ms.packs)}
                            </div>
                        </div>
                    `).join('')}
                </div>
            </div>

            <div class="panel">
                <h2 style="margin:0 0 12px;font-size:17px;">🏅 Vitrina de Logros y Medallas Coleccionables</h2>
                <div class="medals-grid">
                    ${achievements.map((a) => {
                        const tMeta = MEDAL_TIER_LABELS[a.medal_tier] || MEDAL_TIER_LABELS.bronze;
                        const pct = a.target_value > 0 ? Math.min(100, Math.round((a.current_value / a.target_value) * 100)) : 0;
                        return `
                            <div class="medal-card ${a.unlocked ? '' : 'locked'}" data-tier="${esc(a.medal_tier)}">
                                <div class="medal-emblem">${esc(a.icon || '🏅')}</div>
                                <div style="flex:1;min-width:0;">
                                    <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                                        <strong style="font-size:13.5px;">${esc(a.name)}</strong>
                                        <span style="font-size:10.5px;font-weight:800;color:${tMeta.color};">${tMeta.label}</span>
                                    </div>
                                    <div style="font-size:12px;color:var(--text-muted);margin:3px 0 8px;">${esc(a.description)}</div>
                                    <div class="progress-track" style="height:6px;margin-bottom:6px;">
                                        <div class="progress-fill gold" style="width:${pct}%;"></div>
                                    </div>
                                    <div style="display:flex;justify-content:space-between;align-items:center;font-size:11px;flex-wrap:wrap;gap:4px;">
                                        <span>${a.unlocked ? `✅ Desbloqueado (${formatDateTime(a.unlocked_at)})` : `Progreso: ${a.current_value} / ${a.target_value}`}</span>
                                        <span>+${a.reward_coins}🪙 +${a.reward_shards}💎${a.reward_packs ? ` +${a.reward_packs}📦` : ''}</span>
                                    </div>
                                </div>
                            </div>
                        `;
                    }).join('')}
                </div>
            </div>
        `;

        root.querySelectorAll('[data-claim-mid]').forEach((btn) => {
            btn.addEventListener('click', async () => {
                btn.disabled = true;
                try {
                    const res = await apiPost('api/rewards.php', 'claim_mission', {
                        mission_id: Number(btn.dataset.claimMid),
                    });
                    const rw = res.reward || {};
                    showToast(`🎁 ¡Recompensa reclamada! +${rw.coins || 0}🪙 +${rw.shards || 0}💎${rw.packs ? ' +' + rw.packs + '📦' : ''}`, 'success');
                    if (res.user && typeof callbacks.onUserUpdated === 'function') {
                        callbacks.onUserUpdated(res.user);
                    }
                    if (res.overview) {
                        drawOverview(res.overview);
                    } else {
                        await loadAndDraw();
                    }
                } catch (err) {
                    showToast(err.message, 'error');
                    btn.disabled = false;
                }
            });
        });
    }

    await loadAndDraw();
}
