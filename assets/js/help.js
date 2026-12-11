import { esc } from './api.js';
import { OFFICIAL_RULES_DOCS, openRulesPdfModal } from './rules.js';

const KEYWORDS = [
    { name: '＜Blocker＞', desc: 'Cuando un Digimon rival ataca, en el paso de Bloqueo puedes suspender (girar) este Digimon para redirigir el ataque hacia él.' },
    { name: '＜Security A. +X / -X＞', desc: 'Modifica la cantidad de cartas de Seguridad que este Digimon verifica (revela) al atacar al jugador rival.' },
    { name: '＜Piercing＞', desc: 'Si este Digimon ataca, batalla contra un Digimon rival (por ataque directo o Blocker) y lo elimina sobreviviendo, igual realiza sus Security Checks.' },
    { name: '＜Reboot＞', desc: 'Este Digimon se activa (endereza) también durante la Unsuspend Phase del turno de tu rival.' },
    { name: '＜Jamming＞', desc: 'Este Digimon no puede ser eliminado en batallas contra Digimon de Seguridad.' },
    { name: '＜Retaliation＞', desc: 'Si este Digimon es eliminado en batalla, el Digimon rival con el que batalló también es eliminado tras el combate.' },
    { name: '＜Rush＞', desc: 'Este Digimon puede atacar en el mismo turno en que entra en juego al Battle Area.' },
    { name: '＜Raid＞', desc: 'Cuando este Digimon ataca al jugador, puedes cambiar el objetivo del ataque al Digimon rival enderezado con mayor DP.' },
    { name: '＜De-Digivolve X＞', desc: 'Envía hasta X cartas desde el tope de la pila de un Digimon rival al Trash (se detiene si no quedan fuentes debajo o llega a Lv.3).' },
    { name: '＜Recovery +X (Deck)＞', desc: 'Coloca las X cartas superiores de tu Mazo Principal boca abajo en el tope de tu pila de Seguridad.' },
    { name: '＜Armor Purge＞', desc: 'Cuando este Digimon sería eliminado, puedes enviar su carta superior al Trash para evitar la eliminación conservando la carta debajo.' },
    { name: '＜Barrier＞', desc: 'Cuando este Digimon sería eliminado en batalla, puedes enviar la carta superior de tu Seguridad al Trash para prevenirlo.' },
    { name: '＜Alliance＞', desc: 'Al atacar, puedes suspender 1 de tus otros Digimon para sumar su DP a este atacante y ganar ＜Security A. +1＞ por el ataque.' },
    { name: '＜Fortitude＞', desc: 'Cuando este Digimon con fuentes de evolución es eliminado, puedes jugarlo desde el Trash sin pagar su coste.' },
    { name: '＜Blast Digivolve＞ & ACE (Overflow)', desc: 'Timing [Counter]: cuando un rival ataca, puedes digievolucionar gratis en mano a una carta ACE válida. Si la carta ACE sale del campo o debajo de una carta a otra zona, pierdes la Memoria indicada en Overflow.' },
    { name: '＜Delay＞', desc: 'Tras colocar una carta Option con Delay en el Battle Area, en un turno posterior puedes enviarla al Trash para activar su efecto.' },
    { name: '＜Collision＞', desc: 'Durante el ataque de este Digimon, todos los Digimon rivales ganan ＜Blocker＞ y el rival está obligado a bloquear si puede.' },
    { name: '＜Vortex＞', desc: 'Al final de tu turno, este Digimon puede atacar a un Digimon rival (incluso en el turno en que entró al campo).' },
    { name: '＜Overclock＞', desc: 'Al final de tu turno, eliminando 1 de tus Tokens u otros Digimon con el trait requerido, este Digimon ataca al jugador sin suspenderse.' },
    { name: 'DNA Digivolve (Jogress)', desc: 'Apila 2 Digimon específicos de tu Battle Area (primero el color superior indicado y debajo el segundo, enviando sus pilas juntas) y coloca el nuevo Digimon enderezado encima, robando 1 carta.' },
    { name: 'DigiXros', desc: 'Al jugar el Digimon, puedes colocar cartas con los nombres listados desde tu mano/campo debajo como fuentes para reducir el Play Cost.' },
    { name: 'Link (Appmon)', desc: 'Conecta una carta con capacidad Link de lado debajo de un Digimon pagando su coste de Link para otorgarle su +DP y efecto de enlace.' },
];

export function renderHelpView(root) {
    root.innerHTML = `
        <div class="panel">
            <div class="section-header">
                <h1 class="section-title">❓ Academia y Guía Completa — Digimon Card Game</h1>
                <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                    <button type="button" id="help-open-pdfs-top" class="btn btn-sm btn-primary">📜 Abrir Reglas Oficiales (PDF)</button>
                    <span class="mode-badge">Reglas + Economía + Ranked MMR + Sandbox</span>
                </div>
            </div>

            <div class="help-tabs" id="help-tabs-bar">
                <button type="button" class="btn btn-primary" data-htab="basics">1. Reglas Básicas y Victoria</button>
                <button type="button" class="btn" data-htab="cards">2. Tipos de Cartas, Mazos y Tokens</button>
                <button type="button" class="btn" data-htab="phases">3. Memoria, Zonas y Fases</button>
                <button type="button" class="btn" data-htab="combat">4. Combate y Seguridad</button>
                <button type="button" class="btn" data-htab="keywords">5. Glosario de Keywords</button>
                <button type="button" class="btn" data-htab="sandbox">6. Uso del Tablero Sandbox</button>
                <button type="button" class="btn" data-htab="economy">7. Colección, Tienda y Rarezas</button>
                <button type="button" class="btn" data-htab="ranked">8. Ranked, MMR y Abandonos</button>
                <button type="button" class="btn" data-htab="pdfs">9. Documentos PDF Oficiales</button>
            </div>

            <div id="help-tab-body"></div>
        </div>
    `;

    const tabBody = root.querySelector('#help-tab-body');
    const btns = root.querySelectorAll('[data-htab]');

    function showSection(key) {
        btns.forEach((b) => {
            b.classList.toggle('btn-primary', b.dataset.htab === key);
        });

        if (key === 'basics') {
            tabBody.innerHTML = `
                <div class="stats-cards-row">
                    <div class="stat-card">
                        <h3 style="margin-top:0;color:var(--accent-cyan);">🏆 ¿Cómo se gana una partida?</h3>
                        <p>Existen <strong>dos condiciones oficiales de victoria</strong> en Digimon TCG:</p>
                        <ol>
                            <li><strong>Ataque Directo Decisivo:</strong> Reducir la pila de Seguridad del rival a <strong>0 cartas</strong> y lograr que uno de tus Digimon conecte un ataque más contra el jugador rival sin ser bloqueado ni detenido.</li>
                            <li><strong>Deck-Out (Sin cartas para robar):</strong> Si en la <em>Draw Phase</em> obligatoria al inicio del turno de un jugador su Mazo Principal tiene 0 cartas y no puede robar, pierde inmediatamente.</li>
                        </ol>
                    </div>
                    <div class="stat-card">
                        <h3 style="margin-top:0;color:var(--accent-gold);">🃏 Preparación y Mulligan Oficial</h3>
                        <ol>
                            <li>Cada jugador baraja su <strong>Main Deck (50 cartas)</strong> y su <strong>Digi-Egg Deck (0 a 5 cartas)</strong>.</li>
                            <li>Se sortea quién juega el <strong>Turno 1</strong>.</li>
                            <li>Ambos roban <strong>5 cartas iniciales</strong>. Antes de colocar la Seguridad, cada jugador puede elegir <strong>Conservar Mano</strong> o hacer <strong>1 Mulligan</strong> (devolver las 5 cartas al mazo, barajar y robar 5 nuevas).</li>
                            <li>Tras confirmar la mano, se colocan las <strong>5 cartas superiores del mazo boca abajo en la Seguridad</strong>.</li>
                        </ol>
                    </div>
                </div>
            `;
        } else if (key === 'cards') {
            tabBody.innerHTML = `
                <div class="stats-cards-row">
                    <div class="stat-card">
                        <h3 style="margin-top:0;color:var(--accent-amber);">🥚 Digi-Egg (Digitama — Lv.2)</h3>
                        <p>Van exclusivamente en el <strong>Digi-Egg Deck (de 0 a 5 cartas)</strong>. Se eclosionan en el Breeding Area durante la <em>Breeding Phase</em> para servir como base de evolución y aportar <strong>Efectos Heredados</strong>.</p>
                    </div>
                    <div class="stat-card">
                        <h3 style="margin-top:0;color:var(--accent-cyan);">🦖 Digimon (Lv.3 a Lv.7)</h3>
                        <p>Son las unidades principales de batalla. Pueden <strong>jugarse directamente</strong> pagando su <em>Play Cost</em> (sufren mareo de invocación ese turno salvo que tengan ＜Rush＞) o <strong>Digievolucionarse</strong> sobre otro Digimon compatible pagando su <em>Evo Cost</em> y <strong>robando 1 carta</strong>.</p>
                    </div>
                    <div class="stat-card">
                        <h3 style="margin-top:0;color:var(--accent-green);">👦 Tamer</h3>
                        <p>Permanecen en el campo dando soporte pasivo, fijando tu memoria mínima al inicio del turno o suspendiéndose para activar efectos. No pueden ser atacados por Digimon.</p>
                    </div>
                    <div class="stat-card">
                        <h3 style="margin-top:0;color:var(--accent-purple);">⚡ Option</h3>
                        <p>Cartas de acción instantánea. Para usar una Option de tu mano, debes tener en tu Campo o Breeding Area al menos <strong>1 Digimon o Tamer del mismo color</strong> requerido por la Option (salvo que la carta indique ignorar requisito de color). Tras resolverse, van al Trash (o quedan en mesa si tienen ＜Delay＞).</p>
                    </div>
                </div>
                <div class="panel" style="background:var(--bg-panel-alt);margin-top:12px;">
                    <strong>Reglas de Construcción de Mazo y Tokens:</strong> Exactamente <strong>50 cartas</strong> en el Main Deck + entre <strong>0 y 5 cartas</strong> en el Digi-Egg Deck. Máximo <strong>4 copias por código de carta</strong> (salvo cartas cuyo texto autoriza hasta 50 copias). Las <strong>19 cartas Oficiales de Token</strong> pueden consultarse en la <em>Enciclopedia</em> e invocarse libremente en mitad de la partida desde el botón <code>✨ Tokens</code>, pero no forman parte de las 50 cartas del mazo y se eliminan del juego al salir del campo.
                </div>
            `;
        } else if (key === 'phases') {
            tabBody.innerHTML = `
                <div class="stat-card" style="margin-bottom:14px;">
                    <h3 style="margin-top:0;color:var(--accent-gold);">⚖️ El Medidor de Memoria (Memory Gauge: 10 ← 0 → 10)</h3>
                    <p>En lugar de maná individual, ambos jugadores comparten una única barra central del <strong>10 tuyo</strong> al <strong>10 del rival</strong> pasando por el <strong>0</strong>:</p>
                    <ul>
                        <li>Cada vez que pagas memoria (por jugar o evolucionar), el marcador se mueve esa cantidad de casillas hacia la derecha (lado del rival).</li>
                        <li>Mientras el marcador se mantenga en <strong>0 o en tu lado (1..10)</strong>, <strong>sigue siendo tu turno</strong>.</li>
                        <li>En cuanto el marcador pasa a <strong>1 o más en el lado del rival</strong> y terminan de resolverse todos los efectos o el ataque en curso, <strong>finaliza tu turno</strong> y comienza el turno del rival con esa misma cantidad de memoria disponible.</li>
                        <li>También puedes elegir <strong>Pasar Turno voluntariamente</strong> dándole al rival <strong>3 de Memoria</strong> si no deseas jugar más cartas.</li>
                    </ul>
                </div>
                <div class="stats-cards-row">
                    <div class="stat-card"><strong>1. Unsuspend Phase (Activar):</strong> Enderezas todas tus cartas suspendidas en el campo (en el Turno 1 no hay nada girado).</div>
                    <div class="stat-card"><strong>2. Draw Phase (Robo):</strong> Robas 1 carta de tu Mazo Principal. <em>Importante: El jugador que va primero NO roba carta en la Draw Phase del Turno 1.</em></div>
                    <div class="stat-card"><strong>3. Breeding Phase (Crianza):</strong> Puedes hacer <strong>1 sola</strong> de estas acciones: Eclosionar 1 Digi-Egg (si está vacío), Promover tu Digimon Lv.3+ al Battle Area, o No hacer nada. Los efectos del campo no afectan ni se activan desde el Breeding Area.</div>
                    <div class="stat-card"><strong>4. Main Phase (Principal):</strong> Juega cartas, Digievoluciona (robando 1 carta cada vez), usa Options/Tamers y declara ataques en cualquier orden mientras conserves el turno.</div>
                </div>
            `;
        } else if (key === 'combat') {
            tabBody.innerHTML = `
                <div class="stat-card">
                    <h3 style="margin-top:0;color:var(--accent-red);">⚔️ Secuencia Paso a Paso de un Ataque</h3>
                    <ol>
                        <li><strong>Declaración de Ataque:</strong> Suspendes (giras 90°) un Digimon enderezado en tu Battle Area que no haya sido jugado este mismo turno (nota: un Digimon <em>promovido</em> desde Breeding este turno o <em>digievolucionado</em> sobre uno que ya estaba sí puede atacar). Eliges atacar a:
                            <ul>
                                <li><strong>El Jugador Rival</strong> (para romper su Seguridad o dar el golpe final), o</li>
                                <li><strong>Un Digimon Rival suspendido</strong> en su Battle Area.</li>
                            </ul>
                        </li>
                        <li><strong>Efectos [When Attacking]:</strong> Se disparan tus efectos al atacar.</li>
                        <li><strong>Timing [Counter] (Blast Digivolve):</strong> El defensor puede realizar 1 Blast Digivolve a una carta ACE en su mano sin pagar coste.</li>
                        <li><strong>Timing ＜Blocker＞:</strong> El defensor puede suspender 1 Digimon con ＜Blocker＞ para convertirse en el nuevo objetivo del ataque.</li>
                        <li><strong>Resolución:</strong>
                            <ul>
                                <li><strong>Contra un Digimon:</strong> Se comparan los DP actuales. El de menor DP es eliminado (enviado al Trash junto con todas sus fuentes). Si empatan en DP, <strong>ambos son eliminados</strong>.</li>
                                <li><strong>Contra el Jugador (Security Check):</strong> Revelas la carta superior de la Seguridad rival. Si es Option o Tamer, se activa su efecto <code>[Security]</code> gratis y luego va al Trash. Si es un Digimon, tras su posible efecto <code>[Security]</code> batalla solo por DP contra tu atacante (el Digimon de Seguridad va al Trash gane o pierda; si su DP es igual o mayor al de tu atacante y no tienes ＜Jamming＞, tu atacante es eliminado y detiene chequeos adicionales).</li>
                            </ul>
                        </li>
                    </ol>
                </div>
            `;
        } else if (key === 'keywords') {
            tabBody.innerHTML = `
                <div style="margin-bottom:12px;">
                    <input type="text" id="kw-search-input" placeholder="Filtrar keyword (ej. Blocker, Piercing, ACE, De-Digivolve...)">
                </div>
                <div id="kw-grid" class="keyword-grid"></div>
            `;
            const kwGrid = tabBody.querySelector('#kw-grid');
            const kwInput = tabBody.querySelector('#kw-search-input');
            const drawKw = (q = '') => {
                const term = q.trim().toLowerCase();
                kwGrid.innerHTML = KEYWORDS
                    .filter((k) => !term || k.name.toLowerCase().includes(term) || k.desc.toLowerCase().includes(term))
                    .map((k) => `
                        <div class="keyword-card">
                            <div style="font-weight:800;color:var(--accent-amber);margin-bottom:4px;">${esc(k.name)}</div>
                            <div style="font-size:12.5px;color:var(--text-main);">${esc(k.desc)}</div>
                        </div>
                    `).join('');
            };
            kwInput.addEventListener('input', () => drawKw(kwInput.value));
            drawKw();
        } else if (key === 'economy') {
            tabBody.innerHTML = `
                <div class="stats-cards-row">
                    <div class="stat-card">
                        <h3 style="margin-top:0;color:#fde047;">🪙 Los 3 Consumibles del Juego</h3>
                        <ul>
                            <li><strong>🪙 Monedas de Juego:</strong> Se obtienen al ganar partidas <em>Casual</em> (<strong>+50🪙</strong>) y <em>Ranked</em> (<strong>+100🪙</strong>), por participación limpia (<strong>+15🪙</strong>), misiones, logros y ascensos de división. Sirven para comprar sobres y cartas específicas.</li>
                            <li><strong>💎 Puntos de Desarme:</strong> Se consiguen al desarmar copias repetidas (5.ª copia en adelante), completar misiones y subir de división. Sirven para mejorar el acabado visual (rareza) de todas las copias de una carta.</li>
                            <li><strong>📦 Sobres Gratis:</strong> Se ganan al ascender a nuevas divisiones Ranked y mediante logros especiales. Permiten abrir gratis sobres de 12 cartas del Set que elijas en la Tienda.</li>
                        </ul>
                    </div>
                    <div class="stat-card">
                        <h3 style="margin-top:0;color:var(--accent-cyan);">🏪 Sobres, Cartas Individuales y Regla x5+</h3>
                        <ul>
                            <li><strong>Mazo de Inicio:</strong> Al registrar tu cuenta recibes tu Mazo Inicial listo para jugar. El resto de cartas se desbloquean en la <strong>Tienda</strong>.</li>
                            <li><strong>Sobres (250🪙 · 12 cartas):</strong> Cada carta tiene % de aparición según rareza de catálogo (<code>C 62%</code> a <code>SEC 0.6%</code>) y % independiente de salir ya con acabado Foil (<code>U</code> hasta <code>SP 0.05%</code>).</li>
                            <li><strong>Protección de 4 Copias:</strong> Solo puedes vender o desarmar cartas cuando posees <strong>al menos 5 copias iguales</strong> (tus primeras 4 copias jugables nunca se pierden).</li>
                            <li><strong>Mejora Global de Rareza:</strong> Todas las cartas inician en <code>C</code> (mate sin foil). Al mejorar una carta (<code>C → U → R → SR → SEC → SP</code>), se mejoran todas tus copias de esa carta. Puedes previsualizar los 6 efectos distintos en <strong>⚙️ Configuración</strong>.</li>
                        </ul>
                    </div>
                </div>
            `;
        } else if (key === 'ranked') {
            tabBody.innerHTML = `
                <div class="stats-cards-row">
                    <div class="stat-card">
                        <h3 style="margin-top:0;color:var(--accent-gold);">📈 ¿Cómo se gana y pierde MMR (Elo) en Ranked?</h3>
                        <p>Toda cuenta comienza con <strong>1000 MMR</strong> base. Las partidas <strong>Ranked</strong> utilizan el sistema matemático competitivo <strong>Elo con factor K = 32</strong>:</p>
                        <ul>
                            <li><strong>Rival del mismo MMR (diferencia ~0):</strong> Ganas <strong>+16 MMR</strong> por victoria y pierdes <strong>-16 MMR</strong> por derrota (<code>0 MMR</code> en empate).</li>
                            <li><strong>Rival de mayor MMR (ej. +200 puntos arriba):</strong> Vencer a un rival superior otorga más puntos (<strong>+24 a +28 MMR</strong>) y perder resta pocos (<strong>-4 a -8 MMR</strong>).</li>
                            <li><strong>Rival de menor MMR (ej. -200 puntos abajo):</strong> Ganar otorga menos puntos (<strong>+4 a +8 MMR</strong>) y caer resta más (<strong>-24 a -28 MMR</strong>).</li>
                            <li><strong>Protección de Piso y Modos:</strong> El MMR nunca desciende por debajo de <code>100</code>. Las partidas <em>Casuales</em> cuentan para tus estadísticas generales sin tocar tu MMR, y las <em>Salas Privadas</em> no afectan MMR ni porcentajes.</li>
                        </ul>
                    </div>

                    <div class="stat-card">
                        <h3 style="margin-top:0;color:var(--accent-cyan);">🏆 Divisiones Competitivas y Títulos</h3>
                        <table class="data-table" style="font-size:12.5px;">
                            <thead>
                                <tr><th>División</th><th>MMR Requerido</th><th>Recompensa</th></tr>
                            </thead>
                            <tbody>
                                <tr><td style="color:#94a3b8;font-weight:800;">In-Training</td><td>100 – 949</td><td>División de descenso (&lt;950 MMR)</td></tr>
                                <tr><td style="color:#10b981;font-weight:800;">Rookie</td><td>950 – 1049</td><td>Base Estándar (1000 MMR)</td></tr>
                                <tr><td style="color:#3b82f6;font-weight:800;">Champion</td><td>1050 – 1149</td><td>+300🪙 +80💎 +1📦 y Título</td></tr>
                                <tr><td style="color:#a855f7;font-weight:800;">Ultimate</td><td>1150 – 1249</td><td>+600🪙 +180💎 +2📦 y Título</td></tr>
                                <tr><td style="color:#facc15;font-weight:800;">Mega</td><td>1250 – 1399</td><td>+1000🪙 +350💎 +3📦 y Título</td></tr>
                                <tr><td style="color:#f43f5e;font-weight:800;">Ultra / Soberano</td><td>1400+</td><td>+2000🪙 +750💎 +5📦 y Título</td></tr>
                            </tbody>
                        </table>
                        <p style="font-size:12px;color:var(--text-muted);margin:8px 0 0;">
                            Así como subes de división ganando MMR, también <strong>bajas de división</strong> si pierdes MMR por debajo del umbral. Las recompensas de ascenso se entregan <strong>1 sola vez</strong> por cada división máxima alcanzada.
                        </p>
                    </div>
                </div>

                <div class="stats-cards-row" style="margin-top:14px;">
                    <div class="stat-card">
                        <h3 style="margin-top:0;color:var(--accent-green);">⚡ Reconexión (2 Minutos), Rival Ausente y Partida Única</h3>
                        <ul>
                            <li><strong>1 Sola Partida por Jugador:</strong> No se permite iniciar otra partida en otra pestaña ni en otro navegador mientras tengas un duelo en curso (debes reconectarte, rendirte o abandonarlo).</li>
                            <li><strong>Reconexión en 02:00 minutos:</strong> Si se cierra tu navegador o pestaña por accidente, dispones de <strong>2 minutos exactos</strong> para volver a entrar y continuar la partida.</li>
                            <li><strong>Aviso al Rival y Salida Sin Penalización:</strong> Cuando un jugador abandona la sala o pierde conexión, el rival es notificado al instante. El jugador que quedó solo en la sala puede esperar los 2 minutos para recibir la victoria automática o pulsar <strong>Salir Sin Penalización</strong> (sus estadísticas y MMR quedan intactos).</li>
                        </ul>
                    </div>

                    <div class="stat-card">
                        <h3 style="margin-top:0;color:var(--accent-red);">🚫 Límites de Abandonos y Bloqueo de Ranked</h3>
                        <p style="margin-top:0;font-size:12.5px;">Usar el botón oficial <strong>🏳️ Rendirse</strong> concede la partida limpiamente <em>sin</em> penalización de conducta. En cambio, <strong>abandonar la sala</strong> o <strong>desconectarse sin volver en 2 minutos</strong> acumula puntos de abandono:</p>
                        <ul>
                            <li><strong>1 Abandono activo:</strong> Advertencia de Juego Limpio.</li>
                            <li><strong>2 Abandonos activos:</strong> Bloqueo de cola Ranked durante <strong>30 minutos</strong>.</li>
                            <li><strong>3 Abandonos activos:</strong> Bloqueo de cola Ranked durante <strong>2 horas</strong>.</li>
                            <li><strong>4 Abandonos activos:</strong> Bloqueo de cola Ranked durante <strong>24 horas</strong>.</li>
                            <li><strong>5+ Abandonos activos:</strong> <strong>Bloqueo permanente de Ranked</strong> hasta rehabilitar la conducta.</li>
                            <li><strong>Rehabilitación:</strong> Cada <strong>3 partidas Casuales</strong> jugadas y finalizadas limpiamente (sin desconexión ni abandono) reducen en <code>-1</code> tu nivel de abandono activo.</li>
                        </ul>
                    </div>
                </div>
            `;
        } else if (key === 'pdfs') {
            tabBody.innerHTML = `
                <p style="margin-top:0;color:var(--text-muted);">
                    Accede en cualquier momento a los documentos oficiales en PDF de Digimon Card Game (puedes abrirlos en el visor integrado sin salir de tu pantalla o descargarlos):
                </p>
                <div class="stats-cards-row">
                    ${OFFICIAL_RULES_DOCS.map((doc) => `
                        <div class="stat-card" style="display:flex;flex-direction:column;justify-content:space-between;gap:12px;">
                            <div>
                                <h3 style="margin:0 0 6px;color:var(--accent-cyan);">${esc(doc.title)}</h3>
                                <p style="margin:0;font-size:12.5px;color:var(--text-muted);">${esc(doc.desc)}</p>
                            </div>
                            <div style="display:flex;gap:8px;flex-wrap:wrap;">
                                <button type="button" class="btn btn-primary btn-sm" data-view-pdf="${esc(doc.id)}">📖 Ver en Pantalla</button>
                                <a href="${esc(doc.url)}" target="_blank" rel="noopener noreferrer" class="btn btn-sm">↗ Nueva Pestaña</a>
                            </div>
                        </div>
                    `).join('')}
                </div>
            `;
            tabBody.querySelectorAll('[data-view-pdf]').forEach((b) => {
                b.addEventListener('click', () => openRulesPdfModal(b.dataset.viewPdf));
            });
        } else {
            tabBody.innerHTML = `
                <div class="stats-cards-row">
                    <div class="stat-card">
                        <h3 style="margin-top:0;color:var(--accent-cyan);">🖱️ Controles del Modo Full Sandbox</h3>
                        <ul>
                            <li><strong>Clic izquierdo en cualquier carta o zona (Mazo, Huevos, Seguridad, Mano, Campo, Trash):</strong> Abre el <strong>Menú Contextual de Acciones Reales</strong> para esa carta o zona.</li>
                            <li><strong>Paleta Fija de Badges por Color y Modificador ±DP:</strong> Haz clic en una unidad en campo → <code>🏷️ Efectos / Badges y ±DP</code> para activar hasta <strong>12 badges simultáneos codificados por color</strong> (<code>BLOCKER</code>, <code>PIERCING</code>, <code>JAMMING</code>, <code>RUSH</code>, <code>RAID</code>, <code>IMMUNE</code>, <code>STUN</code>, etc.), que permanecen fijos hasta desactivarlos. Al sumar o restar DP se muestra tanto el <strong>DP total calculado</strong> (ej. <code>10000 DP</code>) como el <strong>badge numérico firmado</strong> (ej. <code>+3000 DP</code> en verde o <code>-2000 DP</code> en rojo) y <code>💥 SEC ±X</code>.</li>
                            <li><strong>Mazo Principal, Top 5 / Top X y Búsqueda Verificada:</strong> Clic en tu Mazo permite <strong>Revelar o Mirar el Top 5 / Top X</strong>, <strong>Barajar</strong>, buscar con filtro en vivo en todo el mazo con 1 clic en <code>👁️ Mostrar al Rival + Mano + Barajar</code>, y <strong>ordenar exactamente</strong> las cartas restantes al devolverlas al fondo o tope.</li>
                            <li><strong>Digi-Egg Deck y Mano:</strong> Clic en tus <code>EGGS</code> permite eclosionar al tope, inspeccionar/elegir un huevo específico o barajar el mazo de huevos. En <code>✋ Mano</code> dispones también de <strong>Descarte Aleatorio (CSPRNG)</strong>.</li>
                            <li><strong>Mecánicas Avanzadas (DNA, DigiXros, Save, Link, Fuentes):</strong> Desde una carta en mano puedes ejecutar <strong>🧬 DNA Digivolve (Jogress)</strong> fusionando 2 pilas en orden oficial, <strong>⚡ Jugar con DigiXros / Assembly</strong>, guardar debajo de Tamers (<strong>Save / Mind Link</strong>) o conectar de lado con <strong>🔗 ＜Link＞</strong>. En cualquier pila puedes hacer <strong>＜De-Digivolve 1..4＞</strong> o quitar fuentes del tope/fondo en 1 clic.</li>
                        </ul>
                    </div>
                    <div class="stat-card">
                        <h3 style="margin-top:0;color:var(--accent-green);">🎯 Señalización Rival, Visor ESS y Juego Limpio</h3>
                        <ul>
                            <li><strong>🎯 Señalar Objetivo sobre Cartas y Fuentes Rivales:</strong> Cada jugador controla exclusivamente sus propias pilas para evitar abusos. Haz clic en cualquier Digimon/Tamer rival (o abre sus fuentes) para marcarlo con una <strong>mira animada en ambos tableros</strong> indicando el efecto solicitado (<em>Eliminar, -DP, Quitar fuente, De-Digivolve, Suspender/Stun</em>).</li>
                            <li><strong>Visor Lateral con Efectos Heredados (ESS) y Links:</strong> Al pasar el cursor sobre cualquier pila del campo, el panel superior derecho muestra automáticamente todos los <strong>Efectos Heredados acumulados</strong> de sus fuentes inferiores y sus cartas <code>＜Link＞</code>.</li>
                            <li><strong>HUD Rápido en Cartas (Nivel, Costos, DP y ACE):</strong> Cada carta visible (mano, campo tuyo/rival, reveladas y búsquedas) muestra en su base sus puntos de <strong>Color</strong>, <strong>Nivel / Tipo</strong> (<code>Lv.X</code>, <code>TAM</code>, <code>OPT</code>, <code>DLY</code>), <strong>Play Cost</strong> (<code>P:X</code>), <strong>Evo Cost</strong> (<code>E:X</code> / <code>E:X*</code>), <strong>DP efectivo</strong> (resaltado en verde/rojo si tiene modificadores) y etiqueta <code>⚡ACE</code>. Puedes mostrarlo u ocultarlo en <code>⚙️ Configuración</code>.</li>
                            <li><strong>Barra de Memoria Rápida y Efectos Globales:</strong> Además de hacer clic directo en cualquier casilla del <code>10</code> al <code>10</code>, usa los botones rápidos <code>-1, -2, -3, -4, +1, +2</code> para pagar o ganar memoria relativa y <code>🌐 +Efecto</code> para fijar recordatorios globales de turno.</li>
                            <li><strong>Reloj de Turno (05:00 por defecto) y Reglas PDF:</strong> Cada turno dispone por defecto de <strong>5 minutos</strong> (configurable por modo desde Administración); si el contador llega a <code>00:00</code>, se pasa el turno automáticamente al rival (o concede victoria según la regla activa del modo). Puedes abrir <code>📜 Reglas</code> sin salir de la partida.</li>
                        </ul>
                    </div>
                </div>
            `;
        }
    }

    root.querySelector('#help-open-pdfs-top')?.addEventListener('click', () => openRulesPdfModal('general'));
    btns.forEach((b) => b.addEventListener('click', () => showSection(b.dataset.htab)));

    let initialTab = 'basics';
    try {
        const pendingTab = sessionStorage.getItem('digitcg_help_tab');
        if (pendingTab) {
            initialTab = pendingTab;
            sessionStorage.removeItem('digitcg_help_tab');
        }
    } catch (_) {}
    showSection(initialTab);
}
