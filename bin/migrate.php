<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit('Solo ejecutable desde CLI.');
}

require_once dirname(__DIR__) . '/src/bootstrap.php';

use DigiTCG\Core\Database;
use DigiTCG\Services\CardService;

$pdo = Database::getConnection();

$migrations = [
    ['users', 'abandon_count', "ALTER TABLE users ADD COLUMN abandon_count INT UNSIGNED NOT NULL DEFAULT 0 AFTER private_played"],
    ['users', 'abandon_streak', "ALTER TABLE users ADD COLUMN abandon_streak INT UNSIGNED NOT NULL DEFAULT 0 AFTER abandon_count"],
    ['users', 'clean_games_streak', "ALTER TABLE users ADD COLUMN clean_games_streak INT UNSIGNED NOT NULL DEFAULT 0 AFTER abandon_streak"],
    ['users', 'ranked_banned_until', "ALTER TABLE users ADD COLUMN ranked_banned_until DATETIME DEFAULT NULL AFTER clean_games_streak"],
    ['cards', 'custom_image_path', "ALTER TABLE cards ADD COLUMN custom_image_path VARCHAR(255) DEFAULT NULL AFTER has_local_image"],
    ['matches', 'p1_disconnected_at', "ALTER TABLE matches ADD COLUMN p1_disconnected_at INT UNSIGNED NOT NULL DEFAULT 0 AFTER p2_last_ping"],
    ['matches', 'p2_disconnected_at', "ALTER TABLE matches ADD COLUMN p2_disconnected_at INT UNSIGNED NOT NULL DEFAULT 0 AFTER p1_disconnected_at"],
];

foreach ($migrations as [$table, $column, $sql]) {
    $chk = $pdo->prepare("
        SELECT COUNT(*) FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :t AND COLUMN_NAME = :c
    ");
    $chk->execute([':t' => $table, ':c' => $column]);
    if ((int)$chk->fetchColumn() === 0) {
        $pdo->exec($sql);
        echo "[Migrate] Columna agregada: {$table}.{$column}\n";
    } else {
        echo "[Migrate] Columna ya existe: {$table}.{$column}\n";
    }
}

CardService::syncOfficialTokens($pdo);
$tokCnt = (int)$pdo->query("SELECT COUNT(*) FROM cards WHERE set_prefix = 'TOKEN'")->fetchColumn();
echo "[Migrate] Tokens oficiales sincronizados en catalogo: {$tokCnt}\n";
