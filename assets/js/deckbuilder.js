import { apiGet, apiPost, closeModal, esc, openModal, showToast } from './api.js';
import { createCardElement, openCardInspector } from './cards-ui.js';
import { getCatalogFilters } from './encyclopedia.js';
import { openBuySingleCardModal } from './shop.js';

export async function renderDeckBuilderView(root, callbacks = {}) {
    let decksList = [];
    let userCoins = 0;
    let catalogPage = 1;
    let currentDeck = {
        id: 0,
        name: 'Mi Nuevo Mazo',
        description: '',
        cover_card: 'BT1-010',
        egg_cards: [],
        main_cards: [],
    };
    let dirty = false;

    root.innerHTML = `
        <div class="panel" style="margin-bottom:16px;">
            <div class="section-header" style="margin-bottom:10px;">
                <h1 class="section-title">🗂️ Editor Completo de Decks</h1>
                <div style="display:flex;gap:6px;flex-wrap:wrap;">
                    <select id="db-deck-selector" style="width:230px;"></select>
                    <button type="button" id="db-new-btn" class="btn btn-sm">+ Nuevo</button>
                    <button type="button" id="db-shop-btn" class="btn btn-warning btn-sm">🏪 Tienda</button>
                    <button type="button" id="db-import-btn" class="btn btn-sm">📥 Importar</button>
                    <button type="button" id="db-export-btn" class="btn btn-sm">📤 Exportar</button>
                    <button type="button" id="db-test-hand-btn" class="btn btn-sm">🎲 Mano de Prueba</button>
                    <button type="button" id="db-clone-btn" class="btn btn-sm">📋 Clonar</button>
                    <button type="button" id="db-delete-btn" class="btn btn-danger btn-sm">🗑️</button>
                </div>
            </div>

            <div style="display:grid;grid-template-columns:1fr 1.4fr auto;gap:10px;align-items:end;">
                <div>
                    <label class="field-label">Nombre del Mazo</label>
                    <input type="text" id="db-name-input" maxlength="80" placeholder="Nombre de tu mazo...">
                </div>
                <div>
                    <label class="field-label">Notas / Estrategia</label>
                    <input type="text" id="db-desc-input" maxlength="240" placeholder="Descripción breve opcional...">
                </div>
                <div style="display:flex;align-items:center;gap:10px;">
                    <span id="db-legality-pill" class="mode-badge">0 / 50</span>
                    <button type="button" id="db-save-btn" class="btn btn-success">💾 Guardar Mazo</button>
                </div>
            </div>
        </div>

        <div class="deckbuilder-layout">
            <!-- Columna Izquierda: Contenido del Mazo y Estadísticas -->
            <div class="panel">
                <div class="deck-zone-box">
                    <div style="display:flex;justify-content:space-between;align-items:center;">
                        <strong>🥚 Digi-Egg Deck (<span id="db-egg-count">0</span> / 5)</strong>
                        <span style="font-size:11.5px;color:var(--text-muted);">Clic derecho en carta = Inspeccionar · 👑 = Portada</span>
                    </div>
                    <div id="db-egg-grid" class="deck-cards-visual"></div>
                </div>

                <div class="deck-zone-box">
                    <div style="display:flex;justify-content:space-between;align-items:center;">
                        <strong>🃏 Main Deck (<span id="db-main-count">0</span> / 50 exactas)</strong>
                        <button type="button" id="db-clear-cards-btn" class="btn btn-sm">Vaciar cartas</button>
                    </div>
                    <div id="db-main-grid" class="deck-cards-visual"></div>
                </div>

                <div class="deck-zone-box" style="margin-bottom:0;">
                    <strong>📊 Estadísticas y Curva de Niveles del Mazo</strong>
                    <div id="db-stats-summary" style="font-size:12px;color:var(--text-muted);margin-top:4px;"></div>
                    <div id="db-level-curve" class="curve-bars"></div>
                </div>
            </div>

            <!-- Columna Derecha: Buscador Integrado del Catálogo -->
            <div class="panel">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
                    <strong>🔍 Catálogo (Clic en carta = +1 · en gris = no la posees)</strong>
                    <span id="db-search-total" style="font-size:12px;color:var(--text-muted);"></span>
                </div>
                <form id="db-search-form" class="filters-grid" style="grid-template-columns:repeat(auto-fill,minmax(130px,1fr));">
                    <input type="text" name="q" placeholder="Nombre o efecto...">
                    <input type="text" name="code" placeholder="Código (BT5...)">
                    <select name="set_id" id="db-set-sel"><option value="">Set: Todos</option></select>
                    <select name="color" id="db-color-sel"><option value="">Color: Todos</option></select>
                    <select name="type" id="db-type-sel"><option value="">Tipo: Todos</option></select>
                    <select name="level" id="db-level-sel"><option value="">Nivel: Todos</option></select>
                    <select name="rarity" id="db-rarity-sel"><option value="">Rareza: Todas</option></select>
                    <input type="text" name="digi_type" placeholder="Trait / Especie...">
                    <select name="ownership">
                        <option value="">Posesión: Todas</option>
                        <option value="owned">Solo las que poseo</option>
                        <option value="missing">Solo faltantes (x0)</option>
                    </select>
                    <button type="submit" class="btn btn-primary btn-sm">Buscar</button>
                </form>

                <div id="db-catalog-grid" class="cards-grid compact"></div>
                <div id="db-catalog-pag" class="pagination-bar"></div>
            </div>
        </div>
    `;

    const deckSel = root.querySelector('#db-deck-selector');
    const nameInput = root.querySelector('#db-name-input');
    const descInput = root.querySelector('#db-desc-input');
    const eggCountEl = root.querySelector('#db-egg-count');
    const mainCountEl = root.querySelector('#db-main-count');
    const legalityPill = root.querySelector('#db-legality-pill');
    const eggGrid = root.querySelector('#db-egg-grid');
    const mainGrid = root.querySelector('#db-main-grid');
    const statsSummary = root.querySelector('#db-stats-summary');
    const curveBox = root.querySelector('#db-level-curve');

    function sumQty(arr) {
        return arr.reduce((acc, c) => acc + (c.quantity || 0), 0);
    }

    function addCardToCurrentDeck(card) {
        const isEgg = card.type === 'Digi-Egg';
        const targetArr = isEgg ? currentDeck.egg_cards : currentDeck.main_cards;
        const totalInZone = sumQty(targetArr);
        const zoneMax = isEgg ? 5 : 50;

        if (totalInZone >= zoneMax) {
            showToast(isEgg ? 'El Digi-Egg Deck ya tiene 5 cartas.' : 'El Main Deck ya alcanzó las 50 cartas.', 'error');
            return;
        }

        const existing = targetArr.find((x) => x.card_number === card.card_number);
        const maxCopies = Number(card.max_copies) || 4;
        const ownedQty = Number(card.owned_qty ?? existing?.owned_qty ?? 0);
        const nextQty = (existing?.quantity || 0) + 1;
        if (nextQty > ownedQty) {
            showToast(ownedQty === 0
                ? `No posees ${card.name} (${card.card_number}). Cómprala con el botón 🛒 o consigue sobres en la Tienda.`
                : `Solo posees x${ownedQty} copias de ${card.card_number}.`, 'error');
            return;
        }
        if (existing) {
            if (existing.quantity >= maxCopies) {
                showToast(`Máximo ${maxCopies} copias permitidas para ${card.card_number}.`, 'error');
                return;
            }
            existing.quantity += 1;
            existing.owned_qty = ownedQty;
        } else {
            targetArr.push({ ...card, owned_qty: ownedQty, quantity: 1, deck_zone: isEgg ? 'egg' : 'main' });
        }
        dirty = true;
        renderDeckState();
    }

    function changeCardQty(cardNumber, isEgg, delta) {
        const targetArr = isEgg ? currentDeck.egg_cards : currentDeck.main_cards;
        const idx = targetArr.findIndex((x) => x.card_number === cardNumber);
        if (idx === -1) return;
        const item = targetArr[idx];
        const nextQty = item.quantity + delta;
        if (nextQty <= 0) {
            targetArr.splice(idx, 1);
        } else {
            const maxCopies = Number(item.max_copies) || 4;
            const zoneMax = isEgg ? 5 : 50;
            if (delta > 0 && sumQty(targetArr) >= zoneMax) {
                showToast('Límite de zona alcanzado.', 'error');
                return;
            }
            if (nextQty > maxCopies) {
                showToast(`Máximo ${maxCopies} copias para ${cardNumber}.`, 'error');
                return;
            }
            if (delta > 0 && nextQty > Number(item.owned_qty ?? 0)) {
                showToast(`Solo posees x${Number(item.owned_qty ?? 0)} copias de ${cardNumber}.`, 'error');
                return;
            }
            item.quantity = nextQty;
        }
        dirty = true;
        renderDeckState();
    }

    function renderZoneCards(container, list, isEgg) {
        container.innerHTML = '';
        if (!list.length) {
            container.innerHTML = `<div style="grid-column:1/-1;color:var(--text-muted);font-size:12px;padding:10px 4px;">${isEgg ? 'Sin Digi-Eggs añadidos (0 a 5).' : 'Haz clic en las cartas del catálogo derecho para armar tus 50 cartas.'}</div>`;
            return;
        }

        list.sort((a, b) => (a.level ?? 99) - (b.level ?? 99) || (a.play_cost ?? 99) - (b.play_cost ?? 99) || a.card_number.localeCompare(b.card_number));

        list.forEach((item) => {
            const slot = document.createElement('div');
            slot.className = 'deck-slot-item';

            const cardEl = createCardElement(item, {
                showRarityTag: false,
                unownedGray: Number(item.owned_qty ?? 0) === 0,
                onClick: () => addCardToCurrentDeck(item),
                onContextMenu: () => openCardInspector(item),
            });
            if (item.quantity > Number(item.owned_qty ?? 0)) {
                cardEl.style.outline = '2px solid var(--accent-red)';
                cardEl.title = `Faltan copias: incluyes x${item.quantity} pero posees x${Number(item.owned_qty ?? 0)}`;
            }

            const isCover = currentDeck.cover_card === item.card_number;
            if (isCover) {
                cardEl.style.outline = '2px solid var(--accent-gold)';
            }

            const coverBtn = document.createElement('button');
            coverBtn.type = 'button';
            coverBtn.className = `qty-mini-btn deck-cover-btn${isCover ? ' is-cover' : ''}`;
            coverBtn.title = isCover ? 'Carta de portada actual del mazo' : 'Usar como carta de portada';
            coverBtn.innerHTML = '<span style="display:block;line-height:1;transform:translateY(-0.5px);">👑</span>';
            coverBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                currentDeck.cover_card = item.card_number;
                dirty = true;
                renderDeckState();
            });

            const ctrls = document.createElement('div');
            ctrls.className = 'deck-qty-controls';
            const minus = document.createElement('button');
            minus.type = 'button';
            minus.className = 'qty-mini-btn';
            minus.textContent = '−';
            minus.addEventListener('click', (e) => {
                e.stopPropagation();
                changeCardQty(item.card_number, isEgg, -1);
            });

            const badge = document.createElement('span');
            badge.className = 'qty-badge';
            badge.textContent = `x${item.quantity}/${Number(item.owned_qty ?? 0)}`;
            badge.title = `En mazo x${item.quantity} · Posees x${Number(item.owned_qty ?? 0)}`;
            if (item.quantity > Number(item.owned_qty ?? 0)) badge.style.color = '#f87171';

            const plus = document.createElement('button');
            plus.type = 'button';
            plus.className = 'qty-mini-btn';
            plus.textContent = '+';
            plus.addEventListener('click', (e) => {
                e.stopPropagation();
                changeCardQty(item.card_number, isEgg, 1);
            });

            ctrls.append(minus, badge, plus);
            slot.append(cardEl, coverBtn, ctrls);
            container.appendChild(slot);
        });
    }

    function renderDeckState() {
        nameInput.value = currentDeck.name || '';
        descInput.value = currentDeck.description || '';

        const eTotal = sumQty(currentDeck.egg_cards);
        const mTotal = sumQty(currentDeck.main_cards);
        eggCountEl.textContent = String(eTotal);
        mainCountEl.textContent = String(mTotal);

        const missingCount = [...currentDeck.egg_cards, ...currentDeck.main_cards]
            .filter((c) => c.quantity > Number(c.owned_qty ?? 0)).length;
        const isLegal = mTotal === 50 && eTotal >= 0 && eTotal <= 5 && missingCount === 0;
        legalityPill.textContent = isLegal
            ? `✅ LEGAL (${mTotal}/50 + ${eTotal} Eggs)`
            : (missingCount > 0
                ? `⛔ ${missingCount} carta(s) sin copias suficientes`
                : `⚠️ ${mTotal}/50 Main · ${eTotal}/5 Eggs`);
        legalityPill.style.background = isLegal ? 'rgba(16,185,129,0.2)' : 'rgba(245,158,11,0.2)';
        legalityPill.style.color = isLegal ? '#34d399' : '#fbbf24';

        renderZoneCards(eggGrid, currentDeck.egg_cards, true);
        renderZoneCards(mainGrid, currentDeck.main_cards, false);

        // Estadísticas y Curva de Niveles
        let digimonCnt = 0;
        let tamerCnt = 0;
        let optionCnt = 0;
        const lvCounts = { 3: 0, 4: 0, 5: 0, 6: 0, 7: 0 };

        currentDeck.main_cards.forEach((c) => {
            const q = c.quantity || 0;
            if (c.type === 'Digimon') digimonCnt += q;
            else if (c.type === 'Tamer') tamerCnt += q;
            else if (c.type === 'Option') optionCnt += q;
            if (c.level && lvCounts[c.level] !== undefined) {
                lvCounts[c.level] += q;
            }
        });

        statsSummary.textContent = `Digimon: ${digimonCnt} · Tamers: ${tamerCnt} · Options: ${optionCnt} ${dirty ? '· (Cambios sin guardar)' : ''}`;

        const maxLv = Math.max(1, ...Object.values(lvCounts));
        curveBox.innerHTML = Object.entries(lvCounts).map(([lv, cnt]) => {
            const hPct = Math.round((cnt / maxLv) * 48);
            return `
                <div class="curve-col">
                    <span style="font-size:11px;font-weight:800;">${cnt}</span>
                    <div class="curve-bar-fill" style="height:${Math.max(4, hPct)}px;"></div>
                    <span style="font-size:10.5px;color:var(--text-muted);">Lv.${lv}</span>
                </div>
            `;
        }).join('');
    }

    async function refreshDecksSelector(selectId = null) {
        const res = await apiGet('api/decks.php', { action: 'list' });
        decksList = res.decks || [];
        deckSel.innerHTML = '';

        if (!decksList.length) {
            const opt = document.createElement('option');
            opt.value = '0';
            opt.textContent = '-- Nuevo Mazo --';
            deckSel.appendChild(opt);
            renderDeckState();
            return;
        }

        decksList.forEach((d) => {
            const opt = document.createElement('option');
            opt.value = String(d.id);
            opt.textContent = `${d.is_valid ? '✅' : (d.missing_cards ? '⛔' : '⚠️')} ${d.name} (${d.main_count}/50)`;
            deckSel.appendChild(opt);
        });

        const targetId = selectId ?? (currentDeck.id || decksList[0].id);
        deckSel.value = String(targetId);
        await loadDeckById(Number(targetId));
    }

    async function loadDeckById(id) {
        if (!id) return;
        try {
            const res = await apiGet('api/decks.php', { action: 'get', id });
            currentDeck = res.deck;
            dirty = false;
            renderDeckState();
        } catch (err) {
            showToast(err.message, 'error');
        }
    }

    deckSel.addEventListener('change', () => loadDeckById(Number(deckSel.value)));
    nameInput.addEventListener('input', () => { currentDeck.name = nameInput.value; dirty = true; });
    descInput.addEventListener('input', () => { currentDeck.description = descInput.value; dirty = true; });

    root.querySelector('#db-new-btn')?.addEventListener('click', () => {
        currentDeck = { id: 0, name: 'Nuevo Mazo', description: '', cover_card: 'BT1-010', egg_cards: [], main_cards: [] };
        dirty = true;
        renderDeckState();
    });

    root.querySelector('#db-clear-cards-btn')?.addEventListener('click', () => {
        currentDeck.egg_cards = [];
        currentDeck.main_cards = [];
        dirty = true;
        renderDeckState();
    });

    root.querySelector('#db-save-btn')?.addEventListener('click', async () => {
        const cards = [
            ...currentDeck.egg_cards.map((c) => ({ card_number: c.card_number, quantity: c.quantity })),
            ...currentDeck.main_cards.map((c) => ({ card_number: c.card_number, quantity: c.quantity })),
        ];
        try {
            const res = await apiPost('api/decks.php', 'save', {
                id: currentDeck.id,
                name: nameInput.value.trim() || 'Mi Mazo',
                description: descInput.value.trim(),
                cover_card: currentDeck.cover_card,
                cards,
            });
            currentDeck = res.deck;
            dirty = false;
            showToast('Mazo guardado correctamente.', 'success');
            await refreshDecksSelector(currentDeck.id);
        } catch (err) {
            showToast(err.message, 'error');
        }
    });

    root.querySelector('#db-clone-btn')?.addEventListener('click', async () => {
        if (!currentDeck.id) {
            showToast('Guarda primero el mazo antes de clonarlo.', 'error');
            return;
        }
        try {
            const res = await apiPost('api/decks.php', 'clone', { id: currentDeck.id });
            showToast('Mazo clonado.', 'success');
            await refreshDecksSelector(res.deck.id);
        } catch (err) {
            showToast(err.message, 'error');
        }
    });

    root.querySelector('#db-delete-btn')?.addEventListener('click', async () => {
        if (!currentDeck.id) return;
        if (!window.confirm(`¿Eliminar el mazo "${currentDeck.name}"?`)) return;
        try {
            await apiPost('api/decks.php', 'delete', { id: currentDeck.id });
            currentDeck.id = 0;
            showToast('Mazo eliminado.', 'info');
            await refreshDecksSelector();
        } catch (err) {
            showToast(err.message, 'error');
        }
    });

    root.querySelector('#db-shop-btn')?.addEventListener('click', () => {
        if (typeof callbacks.onNavigate === 'function') callbacks.onNavigate('shop');
    });

    root.querySelector('#db-import-btn')?.addEventListener('click', () => {
        openModal('📥 Importar Lista de Mazo', (body) => {
            body.innerHTML = `
                <div class="form-group">
                    <label class="field-label">Nombre del Mazo</label>
                    <input type="text" id="imp-deck-name" value="Mazo Importado">
                </div>
                <div class="form-group">
                    <label class="field-label">Pega tu lista (formato estándar: "4 BT1-010 Agumon" o JSON)</label>
                    <textarea id="imp-deck-text" rows="10" placeholder="4 BT1-001 Yokomon&#10;4 BT1-010 Agumon&#10;4 BT5-103 A Blazing Storm of Metal!"></textarea>
                </div>
                <button type="button" id="imp-confirm-btn" class="btn btn-primary">Importar y Guardar</button>
            `;
            body.querySelector('#imp-confirm-btn').addEventListener('click', async () => {
                try {
                    const res = await apiPost('api/decks.php', 'import', {
                        name: body.querySelector('#imp-deck-name').value,
                        text: body.querySelector('#imp-deck-text').value,
                    });
                    closeModal();
                    showToast('Mazo importado con éxito.', 'success');
                    await refreshDecksSelector(res.deck.id);
                } catch (err) {
                    showToast(err.message, 'error');
                }
            });
        }, '600px');
    });

    root.querySelector('#db-export-btn')?.addEventListener('click', () => {
        const lines = [
            `// ${currentDeck.name}`,
            '// Digi-Egg Deck',
            ...currentDeck.egg_cards.map((c) => `${c.quantity} ${c.card_number} ${c.name}`),
            '// Main Deck',
            ...currentDeck.main_cards.map((c) => `${c.quantity} ${c.card_number} ${c.name}`),
        ];
        openModal('📤 Exportar Lista de Mazo', (body) => {
            body.innerHTML = `
                <textarea id="exp-text-box" rows="12" readonly>${esc(lines.join('\n'))}</textarea>
                <div style="margin-top:10px;display:flex;justify-content:flex-end;">
                    <button type="button" id="exp-copy-btn" class="btn btn-primary">Copiar al Portapapeles</button>
                </div>
            `;
            body.querySelector('#exp-copy-btn').addEventListener('click', () => {
                navigator.clipboard?.writeText(lines.join('\n'));
                showToast('Lista copiada al portapapeles.', 'success');
            });
        }, '580px');
    });

    root.querySelector('#db-test-hand-btn')?.addEventListener('click', () => {
        const pool = [];
        currentDeck.main_cards.forEach((c) => {
            for (let i = 0; i < c.quantity; i++) pool.push(c);
        });
        if (pool.length < 10) {
            showToast('Añade al menos 10 cartas al Main Deck para simular robos.', 'error');
            return;
        }
        openModal('🎲 Simulador de Mano Inicial + 5 Seguridades', (body) => {
            const drawSample = () => {
                const copy = [...pool];
                for (let i = copy.length - 1; i > 0; i--) {
                    const j = Math.floor(Math.random() * (i + 1));
                    [copy[i], copy[j]] = [copy[j], copy[i]];
                }
                const hand = copy.slice(0, 5);
                const sec = copy.slice(5, 10);
                body.innerHTML = `
                    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
                        <strong>Mano Inicial (5 cartas)</strong>
                        <button type="button" id="sim-redraw-btn" class="btn btn-primary btn-sm">🔄 Nuevo Mulligan / Barajar</button>
                    </div>
                    <div id="sim-hand-row" style="display:grid;grid-template-columns:repeat(5,1fr);gap:10px;margin-bottom:16px;"></div>
                    <strong>Pila de Seguridad Simulada (5 cartas)</strong>
                    <div id="sim-sec-row" style="display:grid;grid-template-columns:repeat(5,1fr);gap:10px;margin-top:8px;"></div>
                `;
                const hRow = body.querySelector('#sim-hand-row');
                const sRow = body.querySelector('#sim-sec-row');
                hand.forEach((c) => hRow.appendChild(createCardElement(c, { onClick: () => openCardInspector(c) })));
                sec.forEach((c) => sRow.appendChild(createCardElement(c, { onClick: () => openCardInspector(c) })));
                body.querySelector('#sim-redraw-btn').addEventListener('click', drawSample);
            };
            drawSample();
        }, '780px');
    });

    // Buscador derecho integrado
    const searchForm = root.querySelector('#db-search-form');
    const catGrid = root.querySelector('#db-catalog-grid');
    const catPag = root.querySelector('#db-catalog-pag');
    const catTotal = root.querySelector('#db-search-total');

    try {
        const meta = await getCatalogFilters();
        const addOpts = (selId, arr, mapFn) => {
            const sel = root.querySelector(selId);
            arr.forEach((x) => {
                const o = document.createElement('option');
                const { v, l } = mapFn(x);
                o.value = v;
                o.textContent = l;
                sel.appendChild(o);
            });
        };
        addOpts('#db-set-sel', meta.sets, (s) => ({ v: s.id, l: s.name }));
        addOpts('#db-color-sel', meta.colors, (c) => ({ v: c, l: c }));
        addOpts('#db-type-sel', meta.types, (t) => ({ v: t, l: t }));
        addOpts('#db-level-sel', meta.levels, (l) => ({ v: l, l: `Lv.${l}` }));
        addOpts('#db-rarity-sel', meta.rarities, (r) => ({ v: r, l: r }));
    } catch (_) {}

    async function refreshUserCoins() {
        try {
            const s = await apiGet('api/auth.php', { action: 'session' });
            if (s?.user) {
                userCoins = Number(s.user.coins ?? 0);
                if (typeof callbacks.onUserUpdated === 'function') callbacks.onUserUpdated(s.user);
            }
        } catch (_) {}
    }

    function syncDeckOwnership(cardNumber, ownedQty) {
        [...currentDeck.egg_cards, ...currentDeck.main_cards].forEach((c) => {
            if (c.card_number === cardNumber) c.owned_qty = ownedQty;
        });
        renderDeckState();
    }

    async function searchCatalog(page = 1) {
        catalogPage = page;
        const fd = new FormData(searchForm);
        const params = { action: 'search', page, per_page: 24, exclude_tokens: 1, include_ownership: 1 };
        fd.forEach((v, k) => {
            if (String(v).trim() !== '') params[k] = String(v).trim();
        });
        try {
            const res = await apiGet('api/cards.php', params);
            catTotal.textContent = `${res.pagination.total} cartas`;
            catGrid.innerHTML = '';
            res.cards.forEach((c) => {
                const owned = Number(c.owned_qty ?? 0);
                const wrap = document.createElement('div');
                wrap.style.display = 'flex';
                wrap.style.flexDirection = 'column';
                wrap.style.gap = '3px';
                wrap.style.position = 'relative';

                const ownBadge = document.createElement('span');
                ownBadge.className = `owned-qty-badge ${owned === 0 ? 'zero' : (owned >= 5 ? 'excess' : '')}`;
                ownBadge.style.top = '6px';
                ownBadge.style.left = '6px';
                ownBadge.textContent = `Posees: x${owned}`;

                const el = createCardElement(c, {
                    unownedGray: owned === 0,
                    onClick: () => addCardToCurrentDeck(c),
                    onContextMenu: () => openCardInspector(c),
                });
                const sub = document.createElement('div');
                sub.style.fontSize = '10.5px';
                sub.style.display = 'flex';
                sub.style.justifyContent = 'space-between';
                sub.style.alignItems = 'center';
                sub.style.gap = '4px';
                sub.innerHTML = `<span>${esc(c.card_number)}</span>`;

                const buyBtn = document.createElement('button');
                buyBtn.type = 'button';
                buyBtn.className = owned === 0 ? 'btn btn-warning btn-sm' : 'btn btn-sm';
                buyBtn.style.padding = '1px 6px';
                buyBtn.style.fontSize = '10.5px';
                buyBtn.textContent = owned === 0 ? `🛒 ${c.buy_base_price ?? ''}🪙` : '🛒 +';
                buyBtn.title = 'Comprar esta carta en la Tienda';
                buyBtn.addEventListener('click', (ev) => {
                    ev.stopPropagation();
                    openBuySingleCardModal({ ...c, unlocked_rarity: owned > 0 ? c.rarity : 'C' }, null, userCoins, async (r) => {
                        if (r.user) {
                            userCoins = Number(r.user.coins ?? 0);
                            if (typeof callbacks.onUserUpdated === 'function') callbacks.onUserUpdated(r.user);
                        }
                        syncDeckOwnership(c.card_number, Number(r.owned_qty ?? 0));
                        await searchCatalog(catalogPage);
                    });
                });
                sub.appendChild(buyBtn);
                wrap.append(ownBadge, el, sub);
                catGrid.appendChild(wrap);
            });

            catPag.innerHTML = '';
            const { page: p, total_pages: tp } = res.pagination;
            const prev = document.createElement('button');
            prev.type = 'button';
            prev.className = 'btn btn-sm';
            prev.textContent = '◀';
            prev.disabled = p <= 1;
            prev.addEventListener('click', () => searchCatalog(p - 1));
            const lbl = document.createElement('span');
            lbl.style.fontSize = '12px';
            lbl.textContent = `${p} / ${tp}`;
            const next = document.createElement('button');
            next.type = 'button';
            next.className = 'btn btn-sm';
            next.textContent = '▶';
            next.disabled = p >= tp;
            next.addEventListener('click', () => searchCatalog(p + 1));
            catPag.append(prev, lbl, next);
        } catch (err) {
            showToast(err.message, 'error');
        }
    }

    searchForm.addEventListener('submit', (e) => {
        e.preventDefault();
        searchCatalog(1);
    });

    await Promise.all([refreshDecksSelector(), searchCatalog(1), refreshUserCoins()]);
}
