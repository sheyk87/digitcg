import { apiGet, AppSettings, esc, openModal, showToast } from './api.js';

export const CARD_BACK_URL = 'assets/cards/Digimon-Card-Back.webp';
export const EGG_BACK_URL = 'assets/cards/Digi-Egg-Card-Back.webp';

// Listener global delegado único para inclinación 3D y reflejo holográfico (máximo rendimiento)
let tiltBound = false;
function ensureGlobalTiltBinding() {
    if (tiltBound) return;
    tiltBound = true;

    let activeCard = null;
    document.addEventListener('pointermove', (e) => {
        if (!AppSettings.rarity_effects) return;
        const card = e.target.closest?.('.tcg-card:not(.card-back)');
        if (activeCard && activeCard !== card) {
            activeCard.style.setProperty('--rx', '0deg');
            activeCard.style.setProperty('--ry', '0deg');
            activeCard = null;
        }
        if (!card) return;
        activeCard = card;
        const rect = card.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        const px = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        const py = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
        const ry = ((px - 0.5) * 16).toFixed(2);
        const rx = ((0.5 - py) * 16).toFixed(2);
        card.style.setProperty('--rx', `${rx}deg`);
        card.style.setProperty('--ry', `${ry}deg`);
        card.style.setProperty('--mx', `${(px * 100).toFixed(1)}%`);
        card.style.setProperty('--my', `${(py * 100).toFixed(1)}%`);
    }, { passive: true });
}

export function normalizeRarity(rarity) {
    const r = String(rarity || 'C').toUpperCase().trim();
    if (['C', 'U', 'R', 'SR', 'SEC', 'P', 'SP'].includes(r)) return r;
    if (r.includes('SP')) return 'SP';
    if (r.includes('SEC')) return 'SEC';
    if (r.includes('SR') || r === 'UR') return 'SR';
    if (r.includes('P')) return 'P';
    if (r.includes('R') && !r.includes('UN')) return 'R';
    if (r.includes('U')) return 'U';
    return 'C';
}

export function createCardElement(card, opts = {}) {
    ensureGlobalTiltBinding();
    const rarity = normalizeRarity(card?.rarity);
    const wrap = document.createElement('div');
    wrap.className = 'tcg-card' + (opts.unownedGray ? ' card-unowned-gray' : '');
    wrap.dataset.rarity = rarity;
    if (card?.card_number) wrap.dataset.cardNumber = card.card_number;

    const buildFallback = () => {
        const fb = document.createElement('div');
        fb.className = 'card-fallback-frame';
        const top = document.createElement('div');
        top.className = 'card-fallback-top';
        top.innerHTML = `<span>${esc(card?.level ? 'Lv.' + card.level : (card?.type || ''))}</span><span>${esc(card?.dp ? card.dp + ' DP' : (card?.play_cost != null ? 'Cost ' + card.play_cost : ''))}</span>`;
        const mid = document.createElement('div');
        mid.className = 'card-fallback-name';
        mid.textContent = card?.name || card?.card_number || 'Digimon';
        const bot = document.createElement('div');
        bot.className = 'card-fallback-code';
        bot.textContent = `${card?.card_number || ''} · ${card?.color || ''}`;
        fb.append(top, mid, bot);
        wrap.prepend(fb);
    };

    if (card?.image_url) {
        const img = document.createElement('img');
        img.className = 'card-art';
        img.loading = 'lazy';
        img.decoding = 'async';
        img.alt = card?.name || card?.card_number || 'Carta Digimon';
        img.src = card.image_url;
        img.addEventListener('error', () => {
            img.remove();
            buildFallback();
        }, { once: true });
        wrap.appendChild(img);
    } else {
        buildFallback();
    }

    const foil = document.createElement('div');
    foil.className = 'foil-layer';
    const glare = document.createElement('div');
    glare.className = 'glare-layer';
    wrap.append(foil, glare);

    const isTokenCard = Boolean(card?.is_token || card?.type === 'Token' || String(card?.card_number || '').startsWith('TOKEN'));
    if (opts.showRarityTag !== false) {
        const tag = document.createElement('span');
        tag.className = 'rarity-tag';
        tag.textContent = isTokenCard ? 'TOKEN' : rarity;
        wrap.appendChild(tag);
    }

    if (typeof opts.onClick === 'function') {
        wrap.addEventListener('click', (ev) => opts.onClick(ev, card));
    }
    if (typeof opts.onContextMenu === 'function') {
        wrap.addEventListener('contextmenu', (ev) => {
            ev.preventDefault();
            opts.onContextMenu(ev, card);
        });
    }

    return wrap;
}

export function createCardBackElement(isEgg = false, label = 'DIGIMON') {
    const wrap = document.createElement('div');
    wrap.className = `tcg-card card-back${isEgg ? ' egg-back' : ''}`;
    const img = document.createElement('img');
    img.className = 'card-art card-back-img';
    img.src = isEgg ? EGG_BACK_URL : CARD_BACK_URL;
    img.alt = isEgg ? 'Dorso Digi-Egg' : `Dorso ${label}`;
    img.decoding = 'async';
    img.addEventListener('error', () => {
        img.remove();
        const emb = document.createElement('div');
        emb.className = 'card-back-emblem';
        emb.textContent = isEgg ? 'EGG' : label;
        wrap.appendChild(emb);
    }, { once: true });
    wrap.appendChild(img);
    return wrap;
}

export function formatEffectHtml(rawText) {
    if (!rawText) return '<span style="color:var(--text-muted)">Sin efecto.</span>';
    let safe = esc(rawText);
    // Resaltar bloques [Security]
    safe = safe.replace(/\[(Security)\]/gi, '<span class="kw-security">[$1]</span>');
    // Resaltar disparadores [On Play], [When Digivolving], [Main], etc.
    safe = safe.replace(/\[([^\]]{2,32})\]/g, '<span class="kw-timing">[$1]</span>');
    // Resaltar habilidades ＜Blocker＞ o &lt;Blocker&gt;
    safe = safe.replace(/uff1c([^u]+)uff1e/gi, '<span class="kw-ability">＜$1＞</span>');
    safe = safe.replace(/＜([^＞]{1,40})＞/g, '<span class="kw-ability">＜$1＞</span>');
    safe = safe.replace(/&lt;([^&]{2,36})&gt;/g, '<span class="kw-ability">＜$1＞</span>');
    return safe;
}

export async function openCardInspector(cardOrNumber) {
    const code = typeof cardOrNumber === 'string' ? cardOrNumber : cardOrNumber?.card_number;
    if (!code || code === 'TOKEN') {
        if (typeof cardOrNumber === 'object' && cardOrNumber) {
            renderInspectorModal(cardOrNumber);
        }
        return;
    }

    try {
        const res = await apiGet('api/cards.php', { action: 'detail', card_number: code });
        renderInspectorModal(res.card);
    } catch (err) {
        if (typeof cardOrNumber === 'object' && cardOrNumber) {
            renderInspectorModal(cardOrNumber);
        } else {
            showToast(err.message || 'No se pudo cargar la carta.', 'error');
        }
    }
}

function renderInspectorModal(card) {
    openModal(`${card.card_number} — ${card.name}`, (container) => {
        const layout = document.createElement('div');
        layout.className = 'inspector-layout';

        const left = document.createElement('div');
        left.className = 'inspector-card-stage';
        left.appendChild(createCardElement(card));
        const isToken = Boolean(card.is_token || card.type === 'Token' || String(card.card_number || '').startsWith('TOKEN'));
        const rarityInfo = document.createElement('div');
        rarityInfo.style.fontSize = '12px';
        rarityInfo.style.color = 'var(--text-muted)';
        rarityInfo.textContent = isToken
            ? 'Ficha Oficial de Token · Invocable en partida (no va en el mazo)'
            : `Rareza: ${normalizeRarity(card.rarity)} · Máx. en mazo: ${card.max_copies || 4}`;
        left.appendChild(rarityInfo);

        const right = document.createElement('div');
        const traits = Array.isArray(card.digi_types) && card.digi_types.length
            ? card.digi_types.join(' / ')
            : '-';
        const setsHtml = Array.isArray(card.sets) && card.sets.length
            ? card.sets.map((s) => `<span class="meta-pill">${esc(s.name)}</span>`).join(' ')
            : `<span class="meta-pill">${esc(card.set_prefix || 'General')}</span>`;

        right.innerHTML = `
            <h2 style="margin:0 0 4px;font-size:22px;">${esc(card.name)} <span style="color:var(--accent-cyan);font-size:16px;">(${esc(card.card_number)})</span></h2>
            <div class="meta-pills">
                <span class="meta-pill">Tipo: ${esc(card.type || '-')}</span>
                <span class="meta-pill">Color: ${esc(card.color || '-')}${card.color2 ? ' / ' + esc(card.color2) : ''}</span>
                ${card.level != null ? `<span class="meta-pill">Nivel: Lv.${esc(card.level)}</span>` : ''}
                ${card.play_cost != null ? `<span class="meta-pill">Play Cost: ${esc(card.play_cost)}</span>` : ''}
                ${card.evolution_cost != null ? `<span class="meta-pill">Evo Cost: ${esc(card.evolution_cost)}${card.evolution_level ? ' (desde Lv.' + esc(card.evolution_level) + ')' : ''}</span>` : ''}
                ${card.dp != null ? `<span class="meta-pill">DP: ${esc(card.dp)}</span>` : ''}
                ${card.stage ? `<span class="meta-pill">Etapa: ${esc(card.stage)}</span>` : ''}
                ${card.attribute ? `<span class="meta-pill">Atributo: ${esc(card.attribute)}</span>` : ''}
            </div>
            <p style="margin:0 0 12px;font-size:12.5px;color:var(--text-muted);">
                <strong>Traits / Digi-Types:</strong> ${esc(traits)}
                ${card.artist ? ` · <strong>Ilustrador:</strong> ${esc(card.artist)}` : ''}
            </p>

            <div class="effect-box">
                <div class="effect-box-title">Efecto Principal (Main Effect)</div>
                <div>${formatEffectHtml(card.main_effect)}</div>
            </div>

            <div class="effect-box inherited">
                <div class="effect-box-title">Efecto Heredado / Seguridad (Inherited / Security Effect)</div>
                <div>${formatEffectHtml(card.source_effect)}</div>
            </div>

            ${card.alt_effect ? `
            <div class="effect-box">
                <div class="effect-box-title">Requisitos / Efecto Alternativo</div>
                <div>${formatEffectHtml(card.alt_effect)}</div>
            </div>` : ''}

            ${card.xros_req ? `
            <div class="effect-box">
                <div class="effect-box-title">DigiXros / Ensamblaje</div>
                <div>${formatEffectHtml(card.xros_req)}</div>
            </div>` : ''}

            ${card.link_requirements ? `
            <div class="effect-box">
                <div class="effect-box-title">Link (${card.link_dp ? '+' + esc(card.link_dp) + ' DP' : ''})</div>
                <div>${formatEffectHtml(card.link_requirements)}</div>
            </div>` : ''}

            <div style="margin-top:12px;">
                <div class="effect-box-title">Sets / Expansiones donde aparece</div>
                <div class="meta-pills" style="margin-top:6px;">${setsHtml}</div>
            </div>
        `;

        layout.append(left, right);
        container.appendChild(layout);
    }, '900px');
}
