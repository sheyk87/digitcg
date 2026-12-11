// Utilidades centrales de red (CSRF seguro), sanitización XSS, modales, toasts y audio ligero

let csrfToken = document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || '';

export const AppSettings = {
    rarity_effects: true,
    board_animations: true,
    sound_effects: true,
    auto_scroll_log: true,
    combat_card_hud: true,
};

export function setCsrfToken(token) {
    if (token) {
        csrfToken = token;
        const meta = document.querySelector('meta[name="csrf-token"]');
        if (meta) meta.setAttribute('content', token);
    }
}

export function getCsrfToken() {
    return csrfToken;
}

export function applySettingsToDom(settings = {}) {
    Object.assign(AppSettings, settings);
    document.body.classList.toggle('rarity-enabled', !!AppSettings.rarity_effects);
    document.body.classList.toggle('anim-enabled', !!AppSettings.board_animations);
    document.body.classList.toggle('combat-hud-enabled', AppSettings.combat_card_hud !== false);
}

export function esc(val) {
    if (val === null || val === undefined) return '';
    return String(val)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

export function formatDuration(totalSeconds) {
    const s = Math.max(0, Math.floor(Number(totalSeconds) || 0));
    const mins = Math.floor(s / 60);
    const secs = s % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatDateTime(dtStr) {
    if (!dtStr) return '-';
    const d = new Date(dtStr.replace(' ', 'T'));
    if (Number.isNaN(d.getTime())) return esc(dtStr);
    return d.toLocaleString('es-ES', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });
}

export async function apiGet(endpoint, params = {}) {
    const url = new URL(endpoint, window.location.href);
    Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== '') {
            url.searchParams.set(k, String(v));
        }
    });
    const resp = await fetch(url.toString(), {
        method: 'GET',
        credentials: 'same-origin',
        headers: { 'Accept': 'application/json' },
    });
    const data = await resp.json().catch(() => ({ ok: false, error: 'Respuesta inválida del servidor.' }));
    if (data.csrf_token) setCsrfToken(data.csrf_token);
    if (!resp.ok || data.ok === false) {
        const err = new Error(data.error || `Error HTTP ${resp.status}`);
        err.status = resp.status;
        err.code = data.code || null;
        err.data = data;
        throw err;
    }
    return data;
}

export async function apiPost(endpoint, action, body = {}) {
    const url = new URL(endpoint, window.location.href);
    if (action) url.searchParams.set('action', action);

    const payload = { ...body, csrf_token: csrfToken };
    const resp = await fetch(url.toString(), {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
            'Content-Type': 'application/json',
            'Accept': 'application/json',
            'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify(payload),
    });
    const data = await resp.json().catch(() => ({ ok: false, error: 'Respuesta inválida del servidor.' }));
    if (data.csrf_token) setCsrfToken(data.csrf_token);
    if (!resp.ok || data.ok === false) {
        const err = new Error(data.error || `Error HTTP ${resp.status}`);
        err.status = resp.status;
        err.code = data.code || null;
        err.data = data;
        throw err;
    }
    return data;
}

export function sendKeepalivePost(endpoint, action, body = {}) {
    try {
        const url = new URL(endpoint, window.location.href);
        if (action) url.searchParams.set('action', action);
        const payloadStr = JSON.stringify({ ...body, csrf_token: csrfToken });

        if (navigator.sendBeacon) {
            const blob = new Blob([payloadStr], { type: 'application/json' });
            if (navigator.sendBeacon(url.toString(), blob)) {
                return;
            }
        }
        fetch(url.toString(), {
            method: 'POST',
            keepalive: true,
            credentials: 'same-origin',
            headers: {
                'Content-Type': 'application/json',
                'X-CSRF-Token': csrfToken,
            },
            body: payloadStr,
        }).catch(() => {});
    } catch (_) {
        // Ignorar errores al cerrar pestaña
    }
}

export function showToast(message, type = 'info', durationMs = 3400) {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
        el.remove();
    }, durationMs);
}

export function openModal(title, renderFnOrHtml, maxWidth = '860px') {
    const overlay = document.getElementById('modal-overlay');
    const box = document.getElementById('modal-box');
    const titleEl = document.getElementById('modal-title');
    const bodyEl = document.getElementById('modal-body');
    if (!overlay || !box || !titleEl || !bodyEl) return;

    box.style.maxWidth = maxWidth;
    titleEl.textContent = title;
    bodyEl.innerHTML = '';

    if (typeof renderFnOrHtml === 'function') {
        renderFnOrHtml(bodyEl);
    } else if (renderFnOrHtml instanceof Node) {
        bodyEl.appendChild(renderFnOrHtml);
    } else {
        bodyEl.innerHTML = String(renderFnOrHtml || '');
    }

    overlay.classList.remove('hidden');
}

export function closeModal() {
    const overlay = document.getElementById('modal-overlay');
    if (overlay) overlay.classList.add('hidden');
}

let lastContextMenuOpenTs = 0;

export function wasContextMenuJustOpened() {
    return (Date.now() - lastContextMenuOpenTs) < 80;
}

export function hideContextMenu() {
    const cm = document.getElementById('sandbox-context-menu');
    if (cm) {
        cm.classList.add('hidden');
        cm.innerHTML = '';
    }
}

export function showContextMenu(x, y, headerText, items) {
    const cm = document.getElementById('sandbox-context-menu');
    if (!cm) return;
    lastContextMenuOpenTs = Date.now();
    cm.innerHTML = '';

    if (headerText) {
        const hd = document.createElement('div');
        hd.className = 'ctx-header';
        hd.textContent = headerText;
        cm.appendChild(hd);
    }

    items.forEach((item) => {
        if (item.divider) {
            const div = document.createElement('div');
            div.className = 'ctx-divider';
            cm.appendChild(div);
            return;
        }
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ctx-item';
        btn.textContent = item.label;
        btn.addEventListener('click', (ev) => {
            ev.stopPropagation();
            hideContextMenu();
            item.onClick();
        });
        cm.appendChild(btn);
    });

    // Posicionar primero en (0,0) para medir dimensiones reales sin recorte de bordes previos
    cm.style.left = '0px';
    cm.style.top = '0px';
    cm.classList.remove('hidden');

    const rect = cm.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let left = x;
    if (left + rect.width > vw - 10) {
        left = Math.max(8, vw - rect.width - 10);
    }

    // Si el clic ocurre en la parte inferior (ej. cartas de la Mano), desplegar el menú hacia arriba del cursor
    let top = y;
    if (y + rect.height > vh - 10) {
        const above = y - rect.height - 8;
        top = above >= 8 ? above : Math.max(8, vh - rect.height - 10);
    }

    cm.style.left = `${Math.max(8, left)}px`;
    cm.style.top = `${Math.max(8, top)}px`;
}

// Síntesis ligera de efectos de sonido con Web Audio API (sin archivos externos)
let audioCtx = null;
export function playCue(kind = 'click') {
    if (!AppSettings.sound_effects) return;
    try {
        if (!audioCtx) {
            const Ctx = window.AudioContext || window.webkitAudioContext;
            if (!Ctx) return;
            audioCtx = new Ctx();
        }
        if (audioCtx.state === 'suspended') audioCtx.resume();
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.connect(gain);
        gain.connect(audioCtx.destination);

        const now = audioCtx.currentTime;
        if (kind === 'turn') {
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(523.25, now);
            osc.frequency.setValueAtTime(659.25, now + 0.09);
            gain.gain.setValueAtTime(0.08, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
            osc.start(now);
            osc.stop(now + 0.28);
        } else if (kind === 'attack') {
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(220, now);
            osc.frequency.exponentialRampToValueAtTime(110, now + 0.22);
            gain.gain.setValueAtTime(0.07, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
            osc.start(now);
            osc.stop(now + 0.22);
        } else if (kind === 'victory') {
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(523.25, now);
            osc.frequency.setValueAtTime(659.25, now + 0.11);
            osc.frequency.setValueAtTime(783.99, now + 0.22);
            osc.frequency.setValueAtTime(1046.5, now + 0.34);
            gain.gain.setValueAtTime(0.09, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
            osc.start(now);
            osc.stop(now + 0.65);
        } else if (kind === 'defeat') {
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(329.63, now);
            osc.frequency.setValueAtTime(277.18, now + 0.16);
            osc.frequency.setValueAtTime(220.0, now + 0.32);
            gain.gain.setValueAtTime(0.07, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
            osc.start(now);
            osc.stop(now + 0.6);
        } else if (kind === 'warn') {
            osc.type = 'sine';
            osc.frequency.setValueAtTime(880, now);
            gain.gain.setValueAtTime(0.06, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
            osc.start(now);
            osc.stop(now + 0.14);
        } else {
            osc.type = 'sine';
            osc.frequency.setValueAtTime(440, now);
            gain.gain.setValueAtTime(0.03, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
            osc.start(now);
            osc.stop(now + 0.07);
        }
    } catch (_) {
        // Ignorar si el navegador bloquea autoplay antes de interacción
    }
}
