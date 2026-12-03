import { apiGet, apiPost, closeModal, esc, openModal, showToast } from './api.js';
import { createCardBackElement, createCardElement, openCardInspector } from './cards-ui.js';
import { getCatalogFilters } from './encyclopedia.js';

const DEFAULT_ECONOMY = {
    pack_price_coins: 250,
    cards_per_pack: 12,
    rarity_order: ['C', 'U', 'R', 'SR', 'SEC', 'SP'],
    pack_card_rates_pct: { C: 62.0, U: 23.0, R: 11.0, SR: 3.4, SEC: 0.6 },
    pack_foil_rates_pct: { C: 86.5, U: 9.0, R: 3.2, SR: 1.0, SEC: 0.25, SP: 0.05 },
    single_base_coins: { C: 90, U: 180, R: 360, SR: 850, SEC: 1800 },
    single_foil_surcharge_coins: { C: 0, U: 250, R: 700, SR: 1800, SEC: 4000, SP: 8500 },
    sell_excess_coins: { C: 5, U: 12, R: 25, SR: 65, SEC: 150 },
    dismantle_excess_shards: { C: 6, U: 15, R: 35, SR: 90, SEC: 220 },
    upgrade_step_shards: { U: 50, R: 140, SR: 350, SEC: 800, SP: 1600 },
};

function notifyNewAchievements(list) {
    if (!Array.isArray(list) || !list.length) return;
    list.forEach((a) => {
        showToast(`🏅 ¡Logro desbloqueado: ${a.icon || ''} ${a.name}! (+${a.reward_coins}🪙 +${a.reward_shards}💎${a.reward_packs ? ' +' + a.reward_packs + '📦' : ''})`, 'success', 5500);
    });
}

export function openBuySingleCardModal(card, economyCfg, userBalanceCoins, onPurchased) {
    const eco = economyCfg || DEFAULT_ECONOMY;
    const catTier = card.catalog_tier || 'C';
    const basePrice = eco.single_base_coins?.[catTier] ?? 90;
    const ownedNow = Number(card.owned_qty ?? 0);
    const curUnlocked = card.unlocked_rarity || (ownedNow > 0 ? card.rarity : 'C') || 'C';

    openModal(`🛒 Comprar Carta Individual — ${card.card_number}`, (body) => {
        body.innerHTML = `
            <div style="display:grid;grid-template-columns:185px 1fr;gap:18px;align-items:start;">
                <div id="buy-single-preview-stage"></div>
                <div>
                    <h3 style="margin:0 0 4px;">${esc(card.name)} <span style="color:var(--accent-cyan);font-size:14px;">(${esc(card.card_number)})</span></h3>
                    <div class="meta-pills" style="margin-bottom:10px;">
                        <span class="meta-pill">Rareza Catálogo: <strong>${esc(catTier)}</strong></span>
                        <span class="meta-pill">Posees: <strong>x${ownedNow}</strong></span>
                        <span class="meta-pill">Rareza Desbloqueada: <strong>${esc(curUnlocked)}</strong></span>
                        <span class="meta-pill" style="color:#fde047;">Saldo: <strong>🪙 ${Number(userBalanceCoins || 0).toLocaleString('es-ES')}</strong></span>
                    </div>

                    <div class="form-group">
                        <label class="field-label">1. Elige el Acabado Visual (Rareza) a Comprar</label>
                        <div class="rarity-tier-btns" id="buy-rar-btns">
                            ${eco.rarity_order.map((r) => {
                                const sur = eco.single_foil_surcharge_coins?.[r] ?? 0;
                                return `
                                    <button type="button" class="rarity-tier-btn ${r === 'C' ? 'active' : ''}" data-buy-rar="${r}">
                                        ${r} <span style="font-weight:600;font-size:10.5px;color:var(--text-muted);">(${basePrice + sur}🪙)</span>
                                    </button>
                                `;
                            }).join('')}
                        </div>
                        <div style="font-size:11.5px;color:var(--text-muted);">
                            💡 Si compras un acabado superior al actual, <strong>todas tus copias</strong> de esta carta quedarán mejoradas a esa rareza.
                        </div>
                    </div>

                    <div style="display:grid;grid-template-columns:120px 1fr;gap:12px;align-items:end;margin-top:12px;">
                        <div>
                            <label class="field-label">2. Copias</label>
                            <input type="number" id="buy-qty-input" min="1" max="10" value="1">
                        </div>
                        <div class="stat-card" style="padding:10px 12px;display:flex;justify-content:space-between;align-items:center;">
                            <span style="font-size:12.5px;color:var(--text-muted);">Costo Total:</span>
                            <strong id="buy-total-cost" style="font-size:18px;color:#fde047;">0 🪙</strong>
                        </div>
                    </div>

                    <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:16px;">
                        <button type="button" class="btn" id="buy-cancel-btn">Cancelar</button>
                        <button type="button" class="btn btn-primary" id="buy-confirm-btn">🛒 Confirmar Compra</button>
                    </div>
                </div>
            </div>
        `;

        const stage = body.querySelector('#buy-single-preview-stage');
        const qtyInput = body.querySelector('#buy-qty-input');
        const totalEl = body.querySelector('#buy-total-cost');
        const confirmBtn = body.querySelector('#buy-confirm-btn');

        let chosenRarity = 'C';
        const cardPreview = createCardElement({ ...card, rarity: 'C' }, { onClick: () => openCardInspector(card) });
        cardPreview.classList.add('rarity-demo-motion');
        stage.appendChild(cardPreview);

        function refreshPrice() {
            const qty = Math.max(1, Math.min(10, Number(qtyInput.value) || 1));
            const sur = eco.single_foil_surcharge_coins?.[chosenRarity] ?? 0;
            const total = (basePrice + sur) * qty;
            totalEl.textContent = `🪙 ${total.toLocaleString('es-ES')}`;
            const affordable = Number(userBalanceCoins || 0) >= total;
            totalEl.style.color = affordable ? '#fde047' : '#f87171';
            confirmBtn.disabled = !affordable;
        }

        body.querySelectorAll('[data-buy-rar]').forEach((b) => {
            b.addEventListener('click', () => {
                chosenRarity = b.dataset.buyRar;
                body.querySelectorAll('[data-buy-rar]').forEach((x) => x.classList.toggle('active', x === b));
                cardPreview.dataset.rarity = chosenRarity;
                const tag = cardPreview.querySelector('.rarity-tag');
                if (tag) tag.textContent = chosenRarity;
                refreshPrice();
            });
        });

        qtyInput.addEventListener('input', refreshPrice);
        body.querySelector('#buy-cancel-btn')?.addEventListener('click', closeModal);

        confirmBtn.addEventListener('click', async () => {
            const qty = Math.max(1, Math.min(10, Number(qtyInput.value) || 1));
            confirmBtn.disabled = true;
            try {
                const res = await apiPost('api/shop.php', 'buy_single', {
                    card_number: card.card_number,
                    rarity: chosenRarity,
                    quantity: qty,
                });
                closeModal();
                showToast(`¡Compraste ${qty}x ${card.name} (${chosenRarity}) por ${res.spent_coins} Monedas!`, 'success');
                notifyNewAchievements(res.new_achievements);
                if (typeof onPurchased === 'function') await onPurchased(res);
            } catch (err) {
                showToast(err.message, 'error');
                confirmBtn.disabled = false;
            }
        });

        refreshPrice();
    }, '680px');
}

function openUpgradeRarityModal(card, economyCfg, userShards, onUpgraded) {
    const eco = economyCfg || DEFAULT_ECONOMY;
    const order = eco.rarity_order || ['C', 'U', 'R', 'SR', 'SEC', 'SP'];
    const curRar = card.unlocked_rarity || card.rarity || 'C';
    const curIdx = Math.max(0, order.indexOf(curRar));
    const availableTargets = order.slice(curIdx + 1);

    if (!availableTargets.length) {
        showToast('Esta carta ya alcanzó la máxima rareza cósmica (SP).', 'info');
        return;
    }

    const calcShards = (target) => {
        const tIdx = order.indexOf(target);
        let sum = 0;
        for (let i = curIdx + 1; i <= tIdx; i++) {
            sum += eco.upgrade_step_shards?.[order[i]] ?? 0;
        }
        return sum;
    };

    let targetRar = availableTargets[0];

    openModal(`✨ Mejorar Rareza Global — ${card.card_number}`, (body) => {
        body.innerHTML = `
            <div style="display:grid;grid-template-columns:185px 1fr;gap:18px;align-items:start;">
                <div id="upg-preview-stage"></div>
                <div>
                    <h3 style="margin:0 0 4px;">${esc(card.name)}</h3>
                    <p style="margin:0 0 10px;font-size:12.5px;color:var(--text-muted);">
                        Al mejorar la rareza de una carta, <strong>todas tus copias actuales y futuras (posees x${card.owned_qty})</strong> lucirán este efecto holográfico en tus mazos, perfil y partidas.
                    </p>
                    <div class="meta-pills" style="margin-bottom:12px;">
                        <span class="meta-pill">Rareza Actual: <strong>${esc(curRar)}</strong></span>
                        <span class="meta-pill" style="color:#67e8f9;">Tus Puntos de Desarme: <strong>💎 ${Number(userShards || 0).toLocaleString('es-ES')}</strong></span>
                    </div>

                    <label class="field-label">Selecciona la Rareza Destino</label>
                    <div class="rarity-tier-btns" id="upg-rar-btns">
                        ${availableTargets.map((r, idx) => `
                            <button type="button" class="rarity-tier-btn ${idx === 0 ? 'active' : ''}" data-upg-rar="${r}">
                                ${r} <span style="font-size:10.5px;color:#67e8f9;">(${calcShards(r)}💎)</span>
                            </button>
                        `).join('')}
                    </div>

                    <div class="stat-card" style="margin-top:12px;display:flex;justify-content:space-between;align-items:center;">
                        <span style="font-size:12.5px;color:var(--text-muted);">Costo de Mejora (${esc(curRar)} → <span id="upg-tgt-lbl">${esc(targetRar)}</span>):</span>
                        <strong id="upg-cost-val" style="font-size:18px;color:#67e8f9;">0 💎</strong>
                    </div>

                    <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:16px;">
                        <button type="button" class="btn" id="upg-cancel-btn">Cancelar</button>
                        <button type="button" class="btn btn-primary" id="upg-confirm-btn">✨ Mejorar Todas las Copias</button>
                    </div>
                </div>
            </div>
        `;

        const stage = body.querySelector('#upg-preview-stage');
        const costEl = body.querySelector('#upg-cost-val');
        const tgtLbl = body.querySelector('#upg-tgt-lbl');
        const confirmBtn = body.querySelector('#upg-confirm-btn');

        const previewEl = createCardElement({ ...card, rarity: targetRar });
        previewEl.classList.add('rarity-demo-motion');
        stage.appendChild(previewEl);

        function updateUi() {
            const cost = calcShards(targetRar);
            tgtLbl.textContent = targetRar;
            costEl.textContent = `💎 ${cost.toLocaleString('es-ES')}`;
            const ok = Number(userShards || 0) >= cost;
            costEl.style.color = ok ? '#67e8f9' : '#f87171';
            confirmBtn.disabled = !ok;
            previewEl.dataset.rarity = targetRar;
            const tag = previewEl.querySelector('.rarity-tag');
            if (tag) tag.textContent = targetRar;
        }

        body.querySelectorAll('[data-upg-rar]').forEach((b) => {
            b.addEventListener('click', () => {
                targetRar = b.dataset.upgRar;
                body.querySelectorAll('[data-upg-rar]').forEach((x) => x.classList.toggle('active', x === b));
                updateUi();
            });
        });

        body.querySelector('#upg-cancel-btn')?.addEventListener('click', closeModal);
        confirmBtn.addEventListener('click', async () => {
            confirmBtn.disabled = true;
            try {
                const res = await apiPost('api/shop.php', 'upgrade_rarity', {
                    card_number: card.card_number,
                    target_rarity: targetRar,
                });
                closeModal();
                showToast(`✨ ¡${card.name} mejorada globalmente a ${res.unlocked_rarity}! (-${res.spent_shards}💎)`, 'success');
                notifyNewAchievements(res.new_achievements);
                if (typeof onUpgraded === 'function') await onUpgraded(res);
            } catch (err) {
                showToast(err.message, 'error');
                confirmBtn.disabled = false;
            }
        });

        updateUi();
    }, '660px');
}

function openExcessProcessModal(card, onProcessed) {
    const maxExcess = Math.max(0, Number(card.owned_qty || 0) - 4);
    if (maxExcess <= 0) {
        showToast('Debes tener al menos 5 copias iguales para vender o desarmar (tus primeras 4 copias están protegidas).', 'error');
        return;
    }

    openModal(`♻️ Desarmar o Vender Excedentes — ${card.card_number}`, (body) => {
        body.innerHTML = `
            <p style="margin-top:0;font-size:13px;color:var(--text-muted);">
                Posees <strong>x${card.owned_qty}</strong> copias de <strong>${esc(card.name)}</strong> (Rareza base: <strong>${esc(card.catalog_tier)}</strong>).
                Tus primeras 4 copias jugables nunca se pierden; puedes procesar hasta <strong>${maxExcess} copia(s) repetida(s)</strong>:
            </p>
            <div class="form-group">
                <label class="field-label">Cantidad de copias excedentes a procesar (máx. ${maxExcess})</label>
                <input type="number" id="exc-amt-input" min="1" max="${maxExcess}" value="${maxExcess}">
            </div>
            <div class="stats-cards-row" style="margin-top:12px;">
                <div class="stat-card" style="display:flex;flex-direction:column;justify-content:space-between;gap:10px;">
                    <div>
                        <strong style="color:#67e8f9;">💎 Desarmar para Mejorar Rarezas</strong>
                        <div style="font-size:12px;color:var(--text-muted);margin-top:4px;">Otorga <strong id="exc-shards-preview">0</strong> Puntos de Desarme (${card.dismantle_unit_shards}💎 c/u).</div>
                    </div>
                    <button type="button" id="exc-dismantle-btn" class="btn btn-primary">💎 Desarmar Copias</button>
                </div>
                <div class="stat-card" style="display:flex;flex-direction:column;justify-content:space-between;gap:10px;">
                    <div>
                        <strong style="color:#fde047;">🪙 Vender por Monedas</strong>
                        <div style="font-size:12px;color:var(--text-muted);margin-top:4px;">Otorga <strong id="exc-coins-preview">0</strong> Monedas (${card.sell_unit_coins}🪙 c/u).</div>
                    </div>
                    <button type="button" id="exc-sell-btn" class="btn btn-warning">🪙 Vender Copias</button>
                </div>
            </div>
        `;

        const amtInput = body.querySelector('#exc-amt-input');
        const shPrev = body.querySelector('#exc-shards-preview');
        const coPrev = body.querySelector('#exc-coins-preview');

        function syncPreview() {
            const amt = Math.max(1, Math.min(maxExcess, Number(amtInput.value) || 1));
            shPrev.textContent = `${amt * (card.dismantle_unit_shards || 6)} 💎`;
            coPrev.textContent = `${amt * (card.sell_unit_coins || 5)} 🪙`;
        }
        amtInput.addEventListener('input', syncPreview);
        syncPreview();

        async function runMode(mode) {
            const amt = Math.max(1, Math.min(maxExcess, Number(amtInput.value) || 1));
            try {
                const res = await apiPost('api/shop.php', 'process_excess', {
                    card_number: card.card_number,
                    amount: amt,
                    mode,
                });
                closeModal();
                showToast(
                    mode === 'sell'
                        ? `Vendiste ${res.processed_qty}x ${card.card_number} por +${res.gained_coins} Monedas.`
                        : `Desarmaste ${res.processed_qty}x ${card.card_number} y obtuviste +${res.gained_shards} Puntos de Desarme.`,
                    'success'
                );
                if (typeof onProcessed === 'function') await onProcessed(res);
            } catch (err) {
                showToast(err.message, 'error');
            }
        }

        body.querySelector('#exc-dismantle-btn')?.addEventListener('click', () => runMode('dismantle'));
        body.querySelector('#exc-sell-btn')?.addEventListener('click', () => runMode('sell'));
    }, '600px');
}

function openDropRatesInfoModal(economyCfg) {
    const eco = economyCfg || DEFAULT_ECONOMY;
    openModal('🎲 Probabilidades de Sobres, Precios y Desarme', (body) => {
        body.innerHTML = `
            <p style="margin-top:0;font-size:13px;color:var(--text-muted);">
                Cada Sobre contiene <strong>${eco.cards_per_pack} cartas</strong> del Set elegido (${eco.pack_price_coins} 🪙 o 1 📦 Sobre Gratis).
                En cada hueco se sortea tanto la <strong>rareza de carta del catálogo</strong> como la posibilidad de que salga directamente con <strong>acabado Foil mejorado</strong>:
            </p>
            <div class="stats-cards-row">
                <div class="stat-card">
                    <h4 style="margin:0 0 8px;color:var(--accent-cyan);">🃏 % Aparición de Carta por Rareza</h4>
                    <table class="data-table" style="font-size:12px;">
                        <thead><tr><th>Rareza Carta</th><th>Probabilidad</th><th>Compra Base</th></tr></thead>
                        <tbody>
                            ${Object.entries(eco.pack_card_rates_pct).map(([k, pct]) => `
                                <tr>
                                    <td><strong>${esc(k)}</strong></td>
                                    <td>${pct}%</td>
                                    <td style="color:#fde047;">${eco.single_base_coins[k]} 🪙</td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </div>
                <div class="stat-card">
                    <h4 style="margin:0 0 8px;color:var(--accent-gold);">✨ % Acabado Visual Foil en Sobre</h4>
                    <table class="data-table" style="font-size:12px;">
                        <thead><tr><th>Acabado Visual</th><th>% en Sobre</th><th>Recargo Compra</th><th>Mejora (💎)</th></tr></thead>
                        <tbody>
                            ${Object.entries(eco.pack_foil_rates_pct).map(([k, pct]) => `
                                <tr>
                                    <td><strong>${esc(k)}</strong></td>
                                    <td>${pct.toFixed(2)}%</td>
                                    <td>+${eco.single_foil_surcharge_coins[k]} 🪙</td>
                                    <td style="color:#67e8f9;">${eco.upgrade_step_shards[k] ? eco.upgrade_step_shards[k] + ' 💎' : 'Inicial'}</td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </div>
            </div>
            <div class="panel" style="background:var(--bg-panel-alt);margin-top:12px;font-size:12.5px;">
                <strong>♻️ Regla de Protección de Playsets (4 copias):</strong> Solo puedes vender o desarmar cartas cuando posees <strong>5 o más copias iguales</strong>.
                Desarmar otorga entre <strong>${eco.dismantle_excess_shards.C}💎 (C)</strong> y <strong>${eco.dismantle_excess_shards.SEC}💎 (SEC)</strong>; vender otorga entre <strong>${eco.sell_excess_coins.C}🪙</strong> y <strong>${eco.sell_excess_coins.SEC}🪙</strong>.
            </div>
        `;
    }, '780px');
}

function openPackRevealModal(packResult, onOpenAnother) {
    const cards = packResult.pulled_cards || [];
    const setName = packResult.set?.name || 'Expansión';

    openModal(`📦 Apertura de ${packResult.pack_count} Sobre(s) — ${setName} (${cards.length} cartas)`, (body) => {
        body.innerHTML = `
            <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
                <span style="font-size:13px;color:var(--text-muted);">Haz clic en cada carta para voltearla o revela todas a la vez (clic derecho = inspeccionar efecto).</span>
                <div style="display:flex;gap:8px;flex-wrap:wrap;">
                    <button type="button" id="pk-reveal-all-btn" class="btn btn-warning btn-sm">✨ Revelar Todas</button>
                    <button type="button" id="pk-open-more-btn" class="btn btn-primary btn-sm">📦 Abrir 1 Sobre Más (${DEFAULT_ECONOMY.pack_price_coins}🪙)</button>
                </div>
            </div>
            <div id="pk-cards-grid" class="pack-reveal-grid"></div>
        `;

        const grid = body.querySelector('#pk-cards-grid');
        const revealFns = [];

        cards.forEach((c) => {
            const slot = document.createElement('div');
            slot.className = 'pack-slot';

            const stageWrap = document.createElement('div');
            stageWrap.style.width = '100%';

            const badgesRow = document.createElement('div');
            badgesRow.className = 'pack-pull-badges';

            let revealed = false;
            const backEl = createCardBackElement(c.type === 'Digi-Egg', 'PACK');
            backEl.title = 'Clic para revelar carta';
            stageWrap.appendChild(backEl);

            const doReveal = () => {
                if (revealed) return;
                revealed = true;
                stageWrap.innerHTML = '';
                const frontEl = createCardElement(c, {
                    onClick: () => openCardInspector(c),
                    onContextMenu: () => openCardInspector(c),
                });
                stageWrap.appendChild(frontEl);

                const chips = [];
                if (c.is_new) chips.push(`<span class="pull-chip new">¡NUEVA!</span>`);
                if (c.rolled_foil && c.rolled_foil !== 'C') chips.push(`<span class="pull-chip foil">✨ FOIL ${esc(c.rolled_foil)}</span>`);
                else chips.push(`<span class="pull-chip" style="background:rgba(255,255,255,0.08);color:var(--text-muted);">${esc(c.catalog_tier)}</span>`);
                if (c.owned_after >= 5) chips.push(`<span class="pull-chip excess">x${c.owned_after}</span>`);
                badgesRow.innerHTML = chips.join('');
            };

            backEl.addEventListener('click', doReveal);
            revealFns.push(doReveal);

            slot.append(stageWrap, badgesRow);
            grid.appendChild(slot);
        });

        body.querySelector('#pk-reveal-all-btn')?.addEventListener('click', () => {
            revealFns.forEach((fn, idx) => setTimeout(fn, idx * 35));
        });

        body.querySelector('#pk-open-more-btn')?.addEventListener('click', async () => {
            if (typeof onOpenAnother === 'function') {
                closeModal();
                await onOpenAnother();
            }
        });
    }, '980px');
}

export async function renderShopView(root, initialUser, callbacks = {}) {
    let userState = initialUser;
    let activeTab = 'packs';
    let setsData = [];
    let economyCfg = DEFAULT_ECONOMY;
    let collectionSummary = { owned_unique: 0, total_unique: 0, excess_copies: 0 };
    let catalogMeta = null;
    let currentCardsPage = 1;

    root.innerHTML = `
        <div class="panel" style="margin-bottom:16px;">
            <div class="section-header" style="margin-bottom:10px;">
                <div>
                    <h1 class="section-title">🏪 Tienda Digital, Apertura de Sobres y Orfebrería</h1>
                    <div id="shop-global-col-sub" style="font-size:12.5px;color:var(--text-muted);margin-top:2px;">
                        Cargando colección y expansiones...
                    </div>
                </div>
                <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
                    <button type="button" id="shop-rates-btn" class="btn btn-sm">🎲 % de Aparición y Precios</button>
                    <button type="button" id="shop-bulk-btn" class="btn btn-sm" style="border-color:var(--accent-gold);color:#fde047;">♻️ Procesar Repetidas (x5+)</button>
                </div>
            </div>

            <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
                <div style="display:flex;gap:8px;flex-wrap:wrap;">
                    <button type="button" class="btn btn-primary" data-shoptab="packs">📦 Sobres por Expansión (Sets)</button>
                    <button type="button" class="btn" data-shoptab="singles">🃏 Cartas Individuales / Desarmar / Mejorar</button>
                </div>
                <div style="display:flex;gap:10px;flex-wrap:wrap;font-size:13px;">
                    <span class="meta-pill" style="color:#fde047;">🪙 Monedas: <strong id="shop-bal-coins">0</strong></span>
                    <span class="meta-pill" style="color:#67e8f9;">💎 Puntos Desarme: <strong id="shop-bal-shards">0</strong></span>
                    <span class="meta-pill" style="color:#d8b4fe;">📦 Sobres Gratis: <strong id="shop-bal-packs">0</strong></span>
                </div>
            </div>
        </div>

        <!-- TAB 1: SOBRES POR SET -->
        <div id="shop-tab-packs">
            <div class="panel" style="margin-bottom:14px;display:flex;gap:10px;flex-wrap:wrap;align-items:center;">
                <input type="text" id="shop-set-q" placeholder="🔍 Filtrar por nombre/código de Set (ej. BT-01, EX-05...)" style="max-width:290px;">
                <input type="text" id="shop-set-card-q" placeholder="🃏 Buscar Sets que contengan carta (ej. Omnimon, Agumon...)" style="max-width:300px;">
                <select id="shop-set-color" style="max-width:160px;">
                    <option value="">Color: Todos</option>
                    <option value="Red">Red</option>
                    <option value="Blue">Blue</option>
                    <option value="Yellow">Yellow</option>
                    <option value="Green">Green</option>
                    <option value="Black">Black</option>
                    <option value="Purple">Purple</option>
                    <option value="White">White</option>
                </select>
                <select id="shop-set-filter" style="max-width:220px;">
                    <option value="all">Mostrar: Todos los Sets</option>
                    <option value="incomplete">Con cartas faltantes</option>
                    <option value="completed">Sets 100% completados</option>
                </select>
                <button type="button" id="shop-set-search-btn" class="btn btn-primary btn-sm">Filtrar Sobres</button>
            </div>
            <div id="shop-sets-grid" class="shop-sets-grid"></div>
        </div>

        <!-- TAB 2: CARTAS INDIVIDUALES, DESARME Y MEJORA -->
        <div id="shop-tab-singles" class="hidden">
            <div class="panel" style="margin-bottom:14px;">
                <form id="shop-cards-form" class="filters-grid">
                    <div>
                        <label class="field-label">Nombre / Texto / Trait</label>
                        <input type="text" name="q" placeholder="Ej. Omnimon, Greymon, Blocker...">
                    </div>
                    <div>
                        <label class="field-label">Código</label>
                        <input type="text" name="code" placeholder="Ej. BT1-084">
                    </div>
                    <div>
                        <label class="field-label">Set / Expansión</label>
                        <select name="set_id" id="shop-f-set"><option value="">Todos los Sets</option></select>
                    </div>
                    <div>
                        <label class="field-label">Prefijo</label>
                        <select name="set_prefix" id="shop-f-prefix"><option value="">Todos</option></select>
                    </div>
                    <div>
                        <label class="field-label">Posesión</label>
                        <select name="ownership" id="shop-f-own">
                            <option value="all">Todas las Cartas</option>
                            <option value="missing">Faltantes (Posees x0)</option>
                            <option value="owned">Poseídas (x1 o más)</option>
                            <option value="excess">Repetidas Desarmables (x5+)</option>
                        </select>
                    </div>
                    <div>
                        <label class="field-label">Color</label>
                        <select name="color" id="shop-f-color"><option value="">Todos</option></select>
                    </div>
                    <div>
                        <label class="field-label">Tipo</label>
                        <select name="type" id="shop-f-type"><option value="">Todos</option></select>
                    </div>
                    <div>
                        <label class="field-label">Nivel</label>
                        <select name="level" id="shop-f-level"><option value="">Todos</option></select>
                    </div>
                    <div>
                        <label class="field-label">Etapa (Stage)</label>
                        <select name="stage" id="shop-f-stage"><option value="">Todas</option></select>
                    </div>
                    <div>
                        <label class="field-label">Atributo</label>
                        <select name="attribute" id="shop-f-attr"><option value="">Todos</option></select>
                    </div>
                    <div>
                        <label class="field-label">Rareza Catálogo</label>
                        <select name="rarity">
                            <option value="">Todas</option>
                            <option value="C">C (90🪙)</option>
                            <option value="U">U (180🪙)</option>
                            <option value="R">R (360🪙)</option>
                            <option value="P">P (360🪙)</option>
                            <option value="SR">SR (850🪙)</option>
                            <option value="SEC">SEC (1800🪙)</option>
                        </select>
                    </div>
                    <div>
                        <label class="field-label">Mi Rareza Visual</label>
                        <select name="unlocked_rarity">
                            <option value="">Cualquiera</option>
                            <option value="C">C (Sin Foil)</option>
                            <option value="U">U</option>
                            <option value="R">R</option>
                            <option value="SR">SR</option>
                            <option value="SEC">SEC</option>
                            <option value="SP">SP</option>
                        </select>
                    </div>
                    <div>
                        <label class="field-label">Coste (Mín - Máx)</label>
                        <div style="display:flex;gap:4px;">
                            <input type="number" name="cost_min" min="0" max="20" placeholder="Mín">
                            <input type="number" name="cost_max" min="0" max="20" placeholder="Máx">
                        </div>
                    </div>
                    <div>
                        <label class="field-label">DP (Mín - Máx)</label>
                        <div style="display:flex;gap:4px;">
                            <input type="number" name="dp_min" step="1000" min="0" placeholder="Mín">
                            <input type="number" name="dp_max" step="1000" min="0" placeholder="Máx">
                        </div>
                    </div>
                    <div>
                        <label class="field-label">Ordenar por</label>
                        <select name="sort">
                            <option value="card_number">Código</option>
                            <option value="owned">Cantidad Poseída</option>
                            <option value="name">Nombre</option>
                            <option value="level">Nivel</option>
                            <option value="play_cost">Play Cost</option>
                            <option value="dp">DP</option>
                        </select>
                    </div>
                    <div style="display:flex;align-items:end;gap:6px;">
                        <button type="submit" class="btn btn-primary" style="flex:1;">Buscar</button>
                        <button type="button" id="shop-reset-f-btn" class="btn">Limpiar</button>
                    </div>
                </form>
            </div>

            <div id="shop-set-progress-banner" class="panel hidden" style="margin-bottom:14px;background:var(--bg-panel-alt);"></div>

            <div class="panel">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;flex-wrap:wrap;gap:8px;">
                    <strong id="shop-cards-count-lbl">Cargando cartas...</strong>
                    <span style="font-size:12px;color:var(--text-muted);">Clic en imagen = Inspeccionar · Usa los botones inferiores para Comprar, Mejorar o Desarmar (x5+)</span>
                </div>
                <div id="shop-cards-grid" class="cards-grid"></div>
                <div id="shop-cards-pag" class="pagination-bar"></div>
            </div>
        </div>
    `;

    function syncHeaderBalances(u) {
        if (u) {
            userState = u;
            if (typeof callbacks.onUserUpdated === 'function') callbacks.onUserUpdated(u);
        }
        root.querySelector('#shop-bal-coins').textContent = Number(userState?.coins ?? 0).toLocaleString('es-ES');
        root.querySelector('#shop-bal-shards').textContent = Number(userState?.dismantle_points ?? 0).toLocaleString('es-ES');
        root.querySelector('#shop-bal-packs').textContent = Number(userState?.free_packs ?? 0).toLocaleString('es-ES');
        root.querySelector('#shop-global-col-sub').innerHTML = `
            Colección Única Total: <strong style="color:var(--accent-cyan);">${collectionSummary.owned_unique} / ${collectionSummary.total_unique}</strong> cartas distintas
            · Copias repetidas desarmables (x5+): <strong style="color:#fde047;">${collectionSummary.excess_copies}</strong>
        `;
    }

    function switchTab(tab) {
        activeTab = tab;
        root.querySelectorAll('[data-shoptab]').forEach((b) => {
            b.classList.toggle('btn-primary', b.dataset.shoptab === tab);
        });
        root.querySelector('#shop-tab-packs').classList.toggle('hidden', tab !== 'packs');
        root.querySelector('#shop-tab-singles').classList.toggle('hidden', tab !== 'singles');
        if (tab === 'singles' && !root.querySelector('#shop-cards-grid').children.length) {
            loadShopCards(1);
        }
    }

    root.querySelectorAll('[data-shoptab]').forEach((b) => {
        b.addEventListener('click', () => switchTab(b.dataset.shoptab));
    });

    root.querySelector('#shop-rates-btn')?.addEventListener('click', () => openDropRatesInfoModal(economyCfg));

    root.querySelector('#shop-bulk-btn')?.addEventListener('click', () => {
        openModal('♻️ Procesar Todas las Copias Repetidas (x5+)', (body) => {
            body.innerHTML = `
                <p style="margin-top:0;font-size:13.5px;">
                    El sistema conservará intactas <strong>hasta 4 copias</strong> de cada carta de tu colección y procesará únicamente desde la <strong>5.ª copia en adelante</strong>
                    (actualmente tienes <strong>${collectionSummary.excess_copies}</strong> copia(s) excedente(s)):
                </p>
                <div class="stats-cards-row">
                    <div class="stat-card" style="display:flex;flex-direction:column;justify-content:space-between;gap:10px;">
                        <div>
                            <strong style="color:#67e8f9;">💎 Desarme Masivo</strong>
                            <p style="font-size:12px;color:var(--text-muted);margin:4px 0 0;">Convierte todas las copias x5+ en Puntos de Desarme para mejorar la rareza visual de tus cartas favoritas.</p>
                        </div>
                        <button type="button" id="bulk-dis-btn" class="btn btn-primary" ${collectionSummary.excess_copies <= 0 ? 'disabled' : ''}>💎 Desarmar Todo el Excedente</button>
                    </div>
                    <div class="stat-card" style="display:flex;flex-direction:column;justify-content:space-between;gap:10px;">
                        <div>
                            <strong style="color:#fde047;">🪙 Venta Masiva</strong>
                            <p style="font-size:12px;color:var(--text-muted);margin:4px 0 0;">Vende todas las copias x5+ a cambio de Monedas para comprar nuevos sobres o cartas específicas.</p>
                        </div>
                        <button type="button" id="bulk-sell-btn" class="btn btn-warning" ${collectionSummary.excess_copies <= 0 ? 'disabled' : ''}>🪙 Vender Todo el Excedente</button>
                    </div>
                </div>
            `;
            const execBulk = async (mode) => {
                try {
                    const res = await apiPost('api/shop.php', 'bulk_excess', { mode });
                    closeModal();
                    showToast(
                        mode === 'sell'
                            ? `Vendiste ${res.processed_copies} copias repetidas por +${res.gained_coins} Monedas.`
                            : `Desarmaste ${res.processed_copies} copias repetidas por +${res.gained_shards} Puntos de Desarme.`,
                        'success'
                    );
                    await loadShopSets();
                    if (activeTab === 'singles') await loadShopCards(currentCardsPage);
                    syncHeaderBalances(res.user);
                } catch (err) {
                    showToast(err.message, 'error');
                }
            };
            body.querySelector('#bulk-dis-btn')?.addEventListener('click', () => execBulk('dismantle'));
            body.querySelector('#bulk-sell-btn')?.addEventListener('click', () => execBulk('sell'));
        }, '620px');
    });

    async function handleOpenPack(setId, packCount, useFree) {
        try {
            const res = await apiPost('api/shop.php', 'open_pack', {
                set_id: setId,
                pack_count: packCount,
                use_free: useFree,
            });
            syncHeaderBalances(res.user);
            notifyNewAchievements(res.new_achievements);
            await loadShopSets();
            openPackRevealModal(res, () => handleOpenPack(setId, 1, false));
        } catch (err) {
            showToast(err.message, 'error');
        }
    }

    function renderSetsGrid() {
        const grid = root.querySelector('#shop-sets-grid');
        const term = root.querySelector('#shop-set-q').value.trim().toLowerCase();
        const mode = root.querySelector('#shop-set-filter').value;
        const freePacks = Number(userState?.free_packs ?? 0);

        const filtered = setsData.filter((s) => {
            if (term && !s.name.toLowerCase().includes(term) && !String(s.code || '').toLowerCase().includes(term)) {
                return false;
            }
            if (mode === 'incomplete' && s.owned_unique >= s.total_unique) return false;
            if (mode === 'completed' && s.owned_unique < s.total_unique) return false;
            return true;
        });

        if (!filtered.length) {
            grid.innerHTML = `<div class="panel" style="grid-column:1/-1;text-align:center;color:var(--text-muted);">No hay expansiones que coincidan con ese filtro.</div>`;
            return;
        }

        grid.innerHTML = filtered.map((s) => {
            const done = s.owned_unique >= s.total_unique;
            return `
                <div class="shop-set-card">
                    <div>
                        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
                            <strong style="font-size:14.5px;">${esc(s.name)}</strong>
                            <span class="mode-badge" style="white-space:nowrap;">${esc(s.code || 'SET')}</span>
                        </div>
                        <div style="display:flex;justify-content:space-between;font-size:12px;margin:8px 0 4px;">
                            <span style="color:var(--text-muted);">Colección única del Set:</span>
                            <strong style="color:${done ? '#34d399' : 'var(--accent-cyan)'};">${s.owned_unique} / ${s.total_unique} (${s.completion_pct}%)</strong>
                        </div>
                        <div class="progress-track">
                            <div class="progress-fill ${done ? 'green' : ''}" style="width:${Math.min(100, s.completion_pct)}%;"></div>
                        </div>
                    </div>

                    <div style="display:flex;flex-wrap:wrap;gap:6px;">
                        <button type="button" class="btn btn-primary btn-sm" style="flex:1;" data-open-set="${s.id}" data-cnt="1">
                            🪙 1 Sobre (${s.pack_price})
                        </button>
                        <button type="button" class="btn btn-sm" data-open-set="${s.id}" data-cnt="5" title="Abrir 5 sobres seguidos">
                            🪙 x5 (${s.pack_price * 5})
                        </button>
                        ${freePacks > 0 ? `
                        <button type="button" class="btn btn-success btn-sm" style="width:100%;" data-free-set="${s.id}">
                            📦 Canjear 1 Sobre Gratis (${freePacks} disp.)
                        </button>
                        ` : ''}
                        <button type="button" class="btn btn-sm" style="width:100%;" data-view-set-cards="${s.id}">
                            🔍 Ver Cartas del Set (${s.owned_unique}/${s.total_unique})
                        </button>
                    </div>
                </div>
            `;
        }).join('');

        grid.querySelectorAll('[data-open-set]').forEach((b) => {
            b.addEventListener('click', () => handleOpenPack(Number(b.dataset.openSet), Number(b.dataset.cnt), false));
        });
        grid.querySelectorAll('[data-free-set]').forEach((b) => {
            b.addEventListener('click', () => handleOpenPack(Number(b.dataset.freeSet), 1, true));
        });
        grid.querySelectorAll('[data-view-set-cards]').forEach((b) => {
            b.addEventListener('click', () => {
                const sid = b.dataset.viewSetCards;
                const sel = root.querySelector('#shop-f-set');
                if (sel) sel.value = sid;
                switchTab('singles');
                loadShopCards(1);
            });
        });
    }

    async function loadShopSets() {
        const cardQ = root.querySelector('#shop-set-card-q')?.value.trim() || '';
        const col = root.querySelector('#shop-set-color')?.value || '';
        const params = { action: 'sets' };
        if (cardQ) params.card_q = cardQ;
        if (col) params.color = col;
        const res = await apiGet('api/shop.php', params);
        setsData = res.sets || [];
        economyCfg = res.economy || DEFAULT_ECONOMY;
        collectionSummary = res.collection_summary || collectionSummary;
        syncHeaderBalances();
        renderSetsGrid();
    }

    root.querySelector('#shop-set-q')?.addEventListener('input', renderSetsGrid);
    root.querySelector('#shop-set-filter')?.addEventListener('change', renderSetsGrid);
    root.querySelector('#shop-set-color')?.addEventListener('change', loadShopSets);
    root.querySelector('#shop-set-search-btn')?.addEventListener('click', loadShopSets);
    root.querySelector('#shop-set-card-q')?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            loadShopSets();
        }
    });

    async function populateFilterDropdowns() {
        try {
            catalogMeta = await getCatalogFilters();
            const addOpts = (selId, arr, mapFn) => {
                const sel = root.querySelector(selId);
                if (!sel) return;
                arr.forEach((x) => {
                    const { v, l } = mapFn(x);
                    if (v === 'TOKEN' || v === 'Token') return;
                    const o = document.createElement('option');
                    o.value = v;
                    o.textContent = l;
                    sel.appendChild(o);
                });
            };
            addOpts('#shop-f-set', catalogMeta.sets.filter((s) => s.code !== 'TOKEN'), (s) => ({ v: s.id, l: s.name }));
            addOpts('#shop-f-prefix', catalogMeta.prefixes, (p) => ({ v: p.set_prefix, l: `${p.set_prefix} (${p.cnt})` }));
            addOpts('#shop-f-color', catalogMeta.colors, (c) => ({ v: c, l: c }));
            addOpts('#shop-f-type', catalogMeta.types, (t) => ({ v: t, l: t }));
            addOpts('#shop-f-level', catalogMeta.levels, (l) => ({ v: l, l: `Lv.${l}` }));
            addOpts('#shop-f-stage', catalogMeta.stages, (s) => ({ v: s, l: s }));
            addOpts('#shop-f-attr', catalogMeta.attributes, (a) => ({ v: a, l: a }));
        } catch (_) {}
    }

    async function loadShopCards(page = 1) {
        currentCardsPage = page;
        const form = root.querySelector('#shop-cards-form');
        const fd = new FormData(form);
        const params = { action: 'cards', page, per_page: 24 };
        fd.forEach((v, k) => {
            if (String(v).trim() !== '') params[k] = String(v).trim();
        });

        try {
            const res = await apiGet('api/shop.php', params);
            economyCfg = res.economy || economyCfg;

            const spBanner = root.querySelector('#shop-set-progress-banner');
            if (res.set_progress) {
                const sp = res.set_progress;
                spBanner.classList.remove('hidden');
                spBanner.innerHTML = `
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:6px;">
                        <strong>📦 Progreso de Colección en Set: ${esc(sp.name)}</strong>
                        <span style="font-weight:900;color:var(--accent-cyan);font-size:15px;">
                            Tienes ${sp.owned_unique} / ${sp.total_unique} cartas únicas (${sp.completion_pct}%)
                        </span>
                    </div>
                    <div class="progress-track">
                        <div class="progress-fill ${sp.owned_unique >= sp.total_unique ? 'green' : ''}" style="width:${Math.min(100, sp.completion_pct)}%;"></div>
                    </div>
                `;
            } else {
                spBanner.classList.add('hidden');
                spBanner.innerHTML = '';
            }

            root.querySelector('#shop-cards-count-lbl').textContent = `${res.pagination.total} cartas encontradas (Página ${res.pagination.page} de ${res.pagination.total_pages})`;

            const grid = root.querySelector('#shop-cards-grid');
            grid.innerHTML = '';

            if (!res.cards.length) {
                grid.innerHTML = `<div style="grid-column:1/-1;text-align:center;color:var(--text-muted);padding:24px;">No se encontraron cartas con esos criterios.</div>`;
            } else {
                res.cards.forEach((c) => {
                    const tile = document.createElement('div');
                    tile.className = 'shop-card-tile';

                    const ownBadge = document.createElement('span');
                    ownBadge.className = `owned-qty-badge ${c.owned_qty === 0 ? 'zero' : (c.owned_qty >= 5 ? 'excess' : '')}`;
                    ownBadge.textContent = `Posees: x${c.owned_qty}`;
                    tile.appendChild(ownBadge);

                    const cardEl = createCardElement(c, {
                        unownedGray: c.owned_qty === 0,
                        onClick: () => openCardInspector(c),
                        onContextMenu: () => openCardInspector(c),
                    });
                    tile.appendChild(cardEl);

                    const infoRow = document.createElement('div');
                    infoRow.style.display = 'flex';
                    infoRow.style.justifyContent = 'space-between';
                    infoRow.style.fontSize = '11.5px';
                    infoRow.innerHTML = `
                        <span style="font-weight:800;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${esc(c.name)}">${esc(c.card_number)} · ${esc(c.catalog_tier)}</span>
                        <span style="color:#fde047;font-weight:800;">🪙 ${c.base_buy_price}+</span>
                    `;
                    tile.appendChild(infoRow);

                    const actions = document.createElement('div');
                    actions.style.display = 'grid';
                    actions.style.gridTemplateColumns = '1fr 1fr';
                    actions.style.gap = '5px';

                    const buyBtn = document.createElement('button');
                    buyBtn.type = 'button';
                    buyBtn.className = 'btn btn-primary btn-sm';
                    buyBtn.style.padding = '4px 6px';
                    buyBtn.style.fontSize = '11px';
                    buyBtn.textContent = '🛒 Comprar';
                    buyBtn.addEventListener('click', () => {
                        openBuySingleCardModal(c, economyCfg, userState?.coins ?? 0, async (r) => {
                            syncHeaderBalances(r.user);
                            await Promise.all([loadShopSets(), loadShopCards(currentCardsPage)]);
                        });
                    });

                    const upgBtn = document.createElement('button');
                    upgBtn.type = 'button';
                    upgBtn.className = 'btn btn-sm';
                    upgBtn.style.padding = '4px 6px';
                    upgBtn.style.fontSize = '11px';
                    upgBtn.textContent = c.unlocked_rarity === 'SP' && c.owned_qty > 0 ? '✨ Máx SP' : '✨ Mejorar';
                    upgBtn.disabled = c.owned_qty <= 0 || c.unlocked_rarity === 'SP';
                    upgBtn.title = c.owned_qty <= 0 ? 'Debes poseer al menos 1 copia para mejorar su rareza' : 'Mejorar rareza de todas tus copias con Puntos de Desarme';
                    upgBtn.addEventListener('click', () => {
                        openUpgradeRarityModal(c, economyCfg, userState?.dismantle_points ?? 0, async (r) => {
                            syncHeaderBalances(r.user);
                            await loadShopCards(currentCardsPage);
                        });
                    });

                    actions.append(buyBtn, upgBtn);
                    tile.appendChild(actions);

                    const disBtn = document.createElement('button');
                    disBtn.type = 'button';
                    disBtn.className = 'btn btn-sm';
                    disBtn.style.padding = '4px 6px';
                    disBtn.style.fontSize = '11px';
                    disBtn.style.width = '100%';
                    if (c.owned_qty >= 5) {
                        disBtn.style.borderColor = 'rgba(250,204,21,0.55)';
                        disBtn.style.color = '#fde047';
                        disBtn.textContent = `♻️ Desarmar / Vender (+${c.owned_qty - 4})`;
                        disBtn.addEventListener('click', () => {
                            openExcessProcessModal(c, async (r) => {
                                syncHeaderBalances(r.user);
                                await Promise.all([loadShopSets(), loadShopCards(currentCardsPage)]);
                            });
                        });
                    } else {
                        disBtn.disabled = true;
                        disBtn.textContent = `🔒 Desarmar (req. 5+, tienes ${c.owned_qty})`;
                    }
                    tile.appendChild(disBtn);

                    grid.appendChild(tile);
                });
            }

            const pag = root.querySelector('#shop-cards-pag');
            pag.innerHTML = '';
            const { page: p, total_pages: tp } = res.pagination;
            const prev = document.createElement('button');
            prev.type = 'button';
            prev.className = 'btn btn-sm';
            prev.textContent = '◀ Anterior';
            prev.disabled = p <= 1;
            prev.addEventListener('click', () => loadShopCards(p - 1));

            const lbl = document.createElement('span');
            lbl.style.fontSize = '12.5px';
            lbl.textContent = `Página ${p} / ${tp}`;

            const next = document.createElement('button');
            next.type = 'button';
            next.className = 'btn btn-sm';
            next.textContent = 'Siguiente ▶';
            next.disabled = p >= tp;
            next.addEventListener('click', () => loadShopCards(p + 1));

            pag.append(prev, lbl, next);
        } catch (err) {
            showToast(err.message, 'error');
        }
    }

    root.querySelector('#shop-cards-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        loadShopCards(1);
    });
    root.querySelector('#shop-reset-f-btn')?.addEventListener('click', () => {
        root.querySelector('#shop-cards-form').reset();
        loadShopCards(1);
    });

    await Promise.all([loadShopSets(), populateFilterDropdowns()]);
}
