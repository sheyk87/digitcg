import { apiGet, esc, showToast } from './api.js';
import { createCardElement, openCardInspector } from './cards-ui.js';

let cachedFilters = null;

export async function getCatalogFilters() {
    if (cachedFilters) return cachedFilters;
    const res = await apiGet('api/cards.php', { action: 'filters' });
    cachedFilters = res.filters;
    return cachedFilters;
}

export async function renderEncyclopediaView(root) {
    root.innerHTML = `
        <div class="panel">
            <div class="section-header">
                <h1 class="section-title">📖 Enciclopedia Completa de Cartas y Tokens</h1>
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                    <button type="button" id="enc-quick-tokens-btn" class="btn btn-sm" style="border-color:var(--accent-gold);color:var(--accent-gold);">✨ Ver los 19 Tokens Oficiales</button>
                    <span id="enc-total-badge" class="mode-badge">Cargando catálogo...</span>
                </div>
            </div>

            <form id="enc-filter-form" class="filters-grid">
                <div>
                    <label class="field-label">Nombre / Efecto / Trait</label>
                    <input type="text" name="q" placeholder="Ej. Greymon, Blocker, Security...">
                </div>
                <div>
                    <label class="field-label">Código (ID)</label>
                    <input type="text" name="code" placeholder="Ej. BT5-103, EX9...">
                </div>
                <div>
                    <label class="field-label">Set / Expansión</label>
                    <select name="set_id" id="enc-set-select"><option value="">Todos los Sets</option></select>
                </div>
                <div>
                    <label class="field-label">Prefijo de Colección</label>
                    <select name="set_prefix" id="enc-prefix-select"><option value="">Todos (BT, EX, ST, P...)</option></select>
                </div>
                <div>
                    <label class="field-label">Color</label>
                    <select name="color" id="enc-color-select"><option value="">Todos los Colores</option></select>
                </div>
                <div>
                    <label class="field-label">Tipo de Carta</label>
                    <select name="type" id="enc-type-select"><option value="">Todos los Tipos</option></select>
                </div>
                <div>
                    <label class="field-label">Nivel</label>
                    <select name="level" id="enc-level-select"><option value="">Cualquier Nivel</option></select>
                </div>
                <div>
                    <label class="field-label">Rareza</label>
                    <select name="rarity" id="enc-rarity-select"><option value="">Todas las Rarezas</option></select>
                </div>
                <div>
                    <label class="field-label">Etapa (Stage)</label>
                    <select name="stage" id="enc-stage-select"><option value="">Todas las Etapas</option></select>
                </div>
                <div>
                    <label class="field-label">Atributo</label>
                    <select name="attribute" id="enc-attr-select"><option value="">Todos los Atributos</option></select>
                </div>
                <div>
                    <label class="field-label">Digi-Type (Especie)</label>
                    <input type="text" name="digi_type" placeholder="Ej. Royal Knight, Dragon...">
                </div>
                <div>
                    <label class="field-label">Play Cost (Mín - Máx)</label>
                    <div style="display:flex;gap:4px;">
                        <input type="number" name="cost_min" min="0" max="25" placeholder="Mín">
                        <input type="number" name="cost_max" min="0" max="25" placeholder="Máx">
                    </div>
                </div>
                <div>
                    <label class="field-label">Evo Cost (Mín - Máx)</label>
                    <div style="display:flex;gap:4px;">
                        <input type="number" name="evocost_min" min="0" max="15" placeholder="Mín">
                        <input type="number" name="evocost_max" min="0" max="15" placeholder="Máx">
                    </div>
                </div>
                <div>
                    <label class="field-label">DP (Mín - Máx)</label>
                    <div style="display:flex;gap:4px;">
                        <input type="number" name="dp_min" step="1000" min="0" placeholder="1000">
                        <input type="number" name="dp_max" step="1000" min="0" placeholder="17000">
                    </div>
                </div>
                <div>
                    <label class="field-label">Ordenar por</label>
                    <div style="display:flex;gap:4px;">
                        <select name="sort">
                            <option value="card_number">Código</option>
                            <option value="name">Nombre</option>
                            <option value="level">Nivel</option>
                            <option value="play_cost">Play Cost</option>
                            <option value="dp">DP</option>
                            <option value="rarity">Rareza</option>
                        </select>
                        <select name="dir" style="width:84px;">
                            <option value="ASC">ASC</option>
                            <option value="DESC">DESC</option>
                        </select>
                    </div>
                </div>
                <div style="display:flex;align-items:flex-end;gap:6px;">
                    <button type="submit" class="btn btn-primary" style="flex:1;">🔍 Filtrar</button>
                    <button type="button" id="enc-reset-btn" class="btn">Limpiar</button>
                </div>
            </form>

            <div id="enc-results-grid" class="cards-grid"></div>
            <div id="enc-pagination" class="pagination-bar"></div>
        </div>
    `;

    const form = root.querySelector('#enc-filter-form');
    const grid = root.querySelector('#enc-results-grid');
    const pagBar = root.querySelector('#enc-pagination');
    const totalBadge = root.querySelector('#enc-total-badge');

    let currentPage = 1;

    try {
        const meta = await getCatalogFilters();
        const fillSelect = (selId, list, mapFn) => {
            const sel = root.querySelector(selId);
            if (!sel) return;
            list.forEach((item) => {
                const opt = document.createElement('option');
                const { value, label } = mapFn(item);
                opt.value = value;
                opt.textContent = label;
                sel.appendChild(opt);
            });
        };

        fillSelect('#enc-set-select', meta.sets, (s) => ({ value: s.id, label: `${s.name} (${s.card_count})` }));
        fillSelect('#enc-prefix-select', meta.prefixes, (p) => ({ value: p.set_prefix, label: `${p.set_prefix} (${p.cnt})` }));
        fillSelect('#enc-color-select', meta.colors, (c) => ({ value: c, label: c }));
        fillSelect('#enc-type-select', meta.types, (t) => ({ value: t, label: t }));
        fillSelect('#enc-level-select', meta.levels, (l) => ({ value: l, label: `Lv.${l}` }));
        fillSelect('#enc-rarity-select', meta.rarities, (r) => ({ value: r, label: r }));
        fillSelect('#enc-stage-select', meta.stages, (s) => ({ value: s, label: s }));
        fillSelect('#enc-attr-select', meta.attributes, (a) => ({ value: a, label: a }));
    } catch (err) {
        showToast('Error cargando filtros: ' + err.message, 'error');
    }

    async function runSearch(page = 1) {
        currentPage = page;
        const fd = new FormData(form);
        const params = { action: 'search', page: currentPage, per_page: 36 };
        fd.forEach((val, key) => {
            if (String(val).trim() !== '') params[key] = String(val).trim();
        });

        grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:30px;color:var(--text-muted);">Buscando cartas...</div>';

        try {
            const res = await apiGet('api/cards.php', params);
            totalBadge.textContent = `${res.pagination.total} cartas encontradas`;
            grid.innerHTML = '';

            if (!res.cards.length) {
                grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:36px;color:var(--text-muted);">No hay cartas que coincidan con esos filtros.</div>';
                pagBar.innerHTML = '';
                return;
            }

            res.cards.forEach((card) => {
                const cell = document.createElement('div');
                cell.style.display = 'flex';
                cell.style.flexDirection = 'column';
                cell.style.gap = '4px';

                const cardEl = createCardElement(card, {
                    onClick: () => openCardInspector(card),
                });
                const caption = document.createElement('div');
                caption.style.fontSize = '11.5px';
                caption.style.fontWeight = '700';
                caption.style.whiteSpace = 'nowrap';
                caption.style.overflow = 'hidden';
                caption.style.textOverflow = 'ellipsis';
                caption.innerHTML = `<span style="color:var(--accent-cyan)">${esc(card.card_number)}</span> · ${esc(card.name)}`;

                cell.append(cardEl, caption);
                grid.appendChild(cell);
            });

            const { page: p, total_pages: tp } = res.pagination;
            pagBar.innerHTML = '';
            const prevBtn = document.createElement('button');
            prevBtn.type = 'button';
            prevBtn.className = 'btn btn-sm';
            prevBtn.textContent = '◀ Anterior';
            prevBtn.disabled = p <= 1;
            prevBtn.addEventListener('click', () => runSearch(p - 1));

            const info = document.createElement('span');
            info.style.fontWeight = '700';
            info.textContent = `Página ${p} de ${tp}`;

            const nextBtn = document.createElement('button');
            nextBtn.type = 'button';
            nextBtn.className = 'btn btn-sm';
            nextBtn.textContent = 'Siguiente ▶';
            nextBtn.disabled = p >= tp;
            nextBtn.addEventListener('click', () => runSearch(p + 1));

            pagBar.append(prevBtn, info, nextBtn);
        } catch (err) {
            showToast(err.message, 'error');
        }
    }

    form.addEventListener('submit', (e) => {
        e.preventDefault();
        runSearch(1);
    });

    root.querySelector('#enc-reset-btn')?.addEventListener('click', () => {
        form.reset();
        runSearch(1);
    });

    root.querySelector('#enc-quick-tokens-btn')?.addEventListener('click', () => {
        form.reset();
        const typeSel = root.querySelector('#enc-type-select');
        if (typeSel) typeSel.value = 'Token';
        runSearch(1);
    });

    await runSearch(1);
}
