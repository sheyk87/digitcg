<?php
declare(strict_types=1);

require_once __DIR__ . '/src/bootstrap.php';

use DigiTCG\Core\Response;
use DigiTCG\Core\Security;

Security::startSecureSession();
$csrfToken = Security::getCsrfToken();
Security::unlockSession();

Response::sendSecurityHeaders();
header("Content-Security-Policy: default-src 'self'; img-src 'self' data: https://images.digimoncard.io; style-src 'self' 'unsafe-inline'; script-src 'self'; worker-src 'self'; connect-src 'self'; font-src 'self' data:; frame-src 'self'; object-src 'self'; frame-ancestors 'none'; base-uri 'self';");
?>
<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="csrf-token" content="<?= htmlspecialchars($csrfToken, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8') ?>">
    <title>DigiTCG Online — Simulador Sandbox Autoritativo</title>
    <link rel="stylesheet" href="assets/css/main.css?v=4.4">
    <link rel="stylesheet" href="assets/css/rarity.css?v=4.4">
    <link rel="stylesheet" href="assets/css/board.css?v=4.4">
</head>
<body class="rarity-enabled anim-enabled combat-hud-enabled">
    <!-- Fondo ambiental Cyber-Grid -->
    <div class="cyber-bg" aria-hidden="true"></div>

    <!-- Barra Superior de Navegación (oculta en Login o compacta en Partida) -->
    <header id="top-navbar" class="navbar hidden">
        <div class="nav-brand" id="brand-logo" role="button" tabindex="0">
            <span class="brand-glyph">◆</span>
            <div class="brand-titles">
                <span class="brand-main">DIGITCG <span class="accent">ONLINE</span></span>
                <span class="brand-sub">FULL SANDBOX NETWORK</span>
            </div>
        </div>

        <nav class="nav-links" aria-label="Navegación Principal">
            <button type="button" class="nav-btn active" data-route="lobby">⚔️ Jugar</button>
            <button type="button" class="nav-btn" data-route="shop">🏪 Tienda</button>
            <button type="button" class="nav-btn" data-route="decks">🗂️ Decks</button>
            <button type="button" class="nav-btn" data-route="rewards">
                🎖️ Misiones <span id="nav-missions-badge" class="nav-notif-dot hidden">0</span>
            </button>
            <button type="button" class="nav-btn" data-route="encyclopedia">📖 Biblioteca</button>
            <button type="button" class="nav-btn" data-route="leaderboard">🏆 Ranking</button>
            <button type="button" class="nav-btn" data-route="profile">👤 Perfil</button>
            <button type="button" class="nav-btn" data-route="help">❓ Ayuda</button>
            <button type="button" id="btn-open-rules-nav" class="nav-btn">📜 Reglas</button>
            <button type="button" id="nav-admin-btn" class="nav-btn nav-admin-btn hidden" data-route="admin">🛡️ Admin</button>
        </nav>

        <div class="nav-user-area">
            <button type="button" id="btn-reconnect-banner" class="btn btn-warning btn-sm hidden">
                ⚡ Volver a Partida
            </button>
            <div class="nav-currencies" id="nav-currencies" role="button" tabindex="0" title="Tus recursos — Clic para abrir la Tienda">
                <span class="curr-pill coins" title="Monedas de juego">🪙 <strong id="nav-coins">0</strong></span>
                <span class="curr-pill shards" title="Puntos de Desarme (mejora de rareza)">💎 <strong id="nav-shards">0</strong></span>
                <span class="curr-pill packs" title="Sobres gratis disponibles">📦 <strong id="nav-packs">0</strong></span>
            </div>
            <div class="user-pill" id="nav-user-pill" role="button" tabindex="0" title="Ver mi perfil">
                <div class="user-pill-info">
                    <span id="nav-username" class="user-pill-name">Tamer</span>
                    <span id="nav-usertitle" class="user-pill-title">Tamer Iniciado</span>
                </div>
                <span id="nav-userelo" class="elo-chip">1000</span>
            </div>
            <button type="button" id="btn-open-settings" class="icon-btn" title="Configuración y Visor de Rarezas">⚙️</button>
            <button type="button" id="btn-logout" class="icon-btn danger" title="Cerrar Sesión">⏻</button>
        </div>
    </header>

    <!-- Contenedor Principal Dinámico -->
    <main id="app-root" class="app-root">
        <div class="boot-loader">
            <div class="spinner"></div>
            <p>Conectando con el Servidor Digital...</p>
        </div>
    </main>

    <!-- Contenedor Global de Modales -->
    <div id="modal-overlay" class="modal-overlay hidden" role="dialog" aria-modal="true">
        <div id="modal-box" class="modal-box">
            <div class="modal-header">
                <h3 id="modal-title" class="modal-title">Detalle</h3>
                <button type="button" id="modal-close" class="modal-close" aria-label="Cerrar">✕</button>
            </div>
            <div id="modal-body" class="modal-body"></div>
        </div>
    </div>

    <!-- Menú Contextual Flotante del Sandbox -->
    <div id="sandbox-context-menu" class="context-menu hidden"></div>

    <!-- Notificaciones Toast -->
    <div id="toast-container" class="toast-container" aria-live="polite"></div>

    <script type="module" src="assets/js/app.js?v=4.4"></script>
</body>
</html>
