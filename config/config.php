<?php
declare(strict_types=1);

return [
    'db' => [
        'host' => '127.0.0.1',
        'port' => 3306,
        'dbname' => 'digitcg',
        'user' => 'root',
        'pass' => '',
        'charset' => 'utf8mb4',
    ],
    'security' => [
        'session_name' => 'DIGITCG_SESSID',
        'session_lifetime' => 86400 * 7,
        'login_max_attempts' => 8,
        'login_lockout_seconds' => 300,
        'chat_min_interval_ms' => 600,
    ],
    'game' => [
        'turn_timeout_seconds' => 300, // Por defecto: 5 minutos (300s) por turno (configurable por modo en Admin)
        'setup_timeout_seconds' => 300,
        'turn_timeout_action' => 'pass_turn', // 'pass_turn' | 'concede' (configurable por modo en Admin)
        'reconnect_timeout_seconds' => 120, // Límite estricto de 2 minutos para reconectar si cierra pestaña/navegador
        'ping_stale_seconds' => 35, // Margen seguro contra throttling de pestañas sin foco / microcortes
        'inactivity_disconnect_seconds' => 120,
        'base_elo' => 1000,
        'elo_k_factor' => 32,
        'main_deck_size' => 50,
        'max_egg_deck_size' => 5,
        'default_max_copies' => 4,
    ],
    'paths' => [
        'root' => dirname(__DIR__),
        'all_cards_json' => dirname(__DIR__) . '/all_cards.json',
        'local_cards_dir' => dirname(__DIR__) . '/assets/cards',
        'tokens_dir' => dirname(__DIR__) . '/assets/cards/tokens',
        'rules_dir' => dirname(__DIR__) . '/assets/rules',
        'cdn_card_base' => 'https://images.digimoncard.io/images/cards/',
    ],
];
