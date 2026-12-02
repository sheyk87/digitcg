import { esc, openModal } from './api.js';

export const OFFICIAL_RULES_DOCS = [
    {
        id: 'manual',
        title: '📘 Manual Oficial de Juego',
        shortLabel: '📘 Manual Oficial',
        url: 'assets/rules/manual.pdf',
        desc: 'Guía ilustrada oficial paso a paso para aprender a jugar Digimon Card Game, preparación, fases y combate.',
    },
    {
        id: 'general',
        title: '📕 Reglas Generales (Comprehensive Rules)',
        shortLabel: '📕 Reglas Generales',
        url: 'assets/rules/general_rule.pdf',
        desc: 'Reglamento exhaustivo oficial para resolver interacciones avanzadas, timings, efectos simultáneos y estados.',
    },
    {
        id: 'tournament',
        title: '🏆 Reglas Oficiales de Torneo',
        shortLabel: '🏆 Reglas de Torneo',
        url: 'assets/rules/tournament_rules.pdf',
        desc: 'Normativa competitiva oficial sobre legalidad de mazos, ética deportiva, tiempos de ronda y procedimientos.',
    },
];

export function openRulesPdfModal(initialDocId = 'general') {
    let activeId = OFFICIAL_RULES_DOCS.some((d) => d.id === initialDocId) ? initialDocId : 'general';

    openModal('📜 Documentación y Reglas Oficiales (PDF)', (body) => {
        body.innerHTML = `
            <div class="rules-modal-toolbar">
                <div class="rules-doc-tabs" id="rules-doc-tabs"></div>
                <div style="display:flex;gap:8px;flex-wrap:wrap;">
                    <a id="rules-open-tab-link" href="#" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm">
                        ↗ Abrir en Nueva Pestaña
                    </a>
                    <a id="rules-download-link" href="#" download class="btn btn-sm">
                        ⬇ Descargar PDF
                    </a>
                </div>
            </div>
            <p id="rules-doc-desc" style="margin:0 0 10px;font-size:12.5px;color:var(--text-muted);"></p>
            <div class="rules-pdf-frame-wrap">
                <iframe id="rules-pdf-iframe" class="rules-pdf-frame" title="Visor de Reglas Oficiales Digimon TCG"></iframe>
            </div>
        `;

        const tabsWrap = body.querySelector('#rules-doc-tabs');
        const descEl = body.querySelector('#rules-doc-desc');
        const openLink = body.querySelector('#rules-open-tab-link');
        const dlLink = body.querySelector('#rules-download-link');
        const iframe = body.querySelector('#rules-pdf-iframe');

        function selectDoc(docId) {
            const doc = OFFICIAL_RULES_DOCS.find((d) => d.id === docId) || OFFICIAL_RULES_DOCS[0];
            activeId = doc.id;
            descEl.textContent = doc.desc;
            openLink.href = doc.url;
            dlLink.href = doc.url;
            iframe.src = doc.url;

            tabsWrap.innerHTML = OFFICIAL_RULES_DOCS.map((d) => `
                <button type="button" class="btn btn-sm ${d.id === activeId ? 'btn-primary' : ''}" data-rdoc="${esc(d.id)}">
                    ${esc(d.shortLabel)}
                </button>
            `).join('');

            tabsWrap.querySelectorAll('[data-rdoc]').forEach((btn) => {
                btn.addEventListener('click', () => selectDoc(btn.dataset.rdoc));
            });
        }

        selectDoc(activeId);
    }, '1080px');
}
