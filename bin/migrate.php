<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit('Solo ejecutable desde CLI.');
}

require_once dirname(__DIR__) . '/src/bootstrap.php';

use DigiTCG\Core\Database;
use DigiTCG\Core\Security;
use DigiTCG\Services\AuthService;
use DigiTCG\Services\CardService;
use DigiTCG\Services\DeckService;
use DigiTCG\Services\ProgressionService;

$pdo = Database::getConnection();

// 1. Columnas adicionales en tablas existentes
$migrations = [
    ['users', 'role', "ALTER TABLE users ADD COLUMN role ENUM('user', 'admin') NOT NULL DEFAULT 'user' AFTER password_hash"],
    ['users', 'account_status', "ALTER TABLE users ADD COLUMN account_status ENUM('active', 'locked', 'banned') NOT NULL DEFAULT 'active' AFTER role"],
    ['users', 'ban_reason', "ALTER TABLE users ADD COLUMN ban_reason VARCHAR(255) DEFAULT NULL AFTER account_status"],
    ['users', 'banned_until', "ALTER TABLE users ADD COLUMN banned_until DATETIME DEFAULT NULL AFTER ban_reason"],
    ['users', 'coins', "ALTER TABLE users ADD COLUMN coins INT UNSIGNED NOT NULL DEFAULT 0 AFTER banned_until"],
    ['users', 'dismantle_points', "ALTER TABLE users ADD COLUMN dismantle_points INT UNSIGNED NOT NULL DEFAULT 0 AFTER coins"],
    ['users', 'free_packs', "ALTER TABLE users ADD COLUMN free_packs INT UNSIGNED NOT NULL DEFAULT 0 AFTER dismantle_points"],
    ['users', 'highest_tier_idx', "ALTER TABLE users ADD COLUMN highest_tier_idx TINYINT UNSIGNED NOT NULL DEFAULT 1 AFTER free_packs"],
    ['users', 'favorite_cards_json', "ALTER TABLE users ADD COLUMN favorite_cards_json VARCHAR(160) NOT NULL DEFAULT '[]' AFTER highest_tier_idx"],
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
    }
}

// 2. Nuevas tablas de Colección, Progresión y Economía
$ddlStatements = [
    "CREATE TABLE IF NOT EXISTS `user_cards` (
        `user_id` INT UNSIGNED NOT NULL,
        `card_number` VARCHAR(24) NOT NULL,
        `quantity` INT UNSIGNED NOT NULL DEFAULT 1,
        `unlocked_rarity` ENUM('C', 'U', 'R', 'SR', 'SEC', 'SP') NOT NULL DEFAULT 'C',
        `obtained_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (`user_id`, `card_number`),
        INDEX `idx_uc_user_qty` (`user_id`, `quantity`),
        CONSTRAINT `fk_uc_user` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE,
        CONSTRAINT `fk_uc_card` FOREIGN KEY (`card_number`) REFERENCES `cards`(`card_number`) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

    "CREATE TABLE IF NOT EXISTS `user_titles` (
        `user_id` INT UNSIGNED NOT NULL,
        `title_id` INT UNSIGNED NOT NULL,
        `unlocked_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (`user_id`, `title_id`),
        CONSTRAINT `fk_ut_user` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE,
        CONSTRAINT `fk_ut_title` FOREIGN KEY (`title_id`) REFERENCES `titles`(`id`) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

    "CREATE TABLE IF NOT EXISTS `achievements` (
        `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        `code` VARCHAR(50) NOT NULL UNIQUE,
        `name` VARCHAR(100) NOT NULL,
        `description` VARCHAR(255) NOT NULL,
        `category` VARCHAR(32) NOT NULL DEFAULT 'combat',
        `medal_tier` ENUM('bronze', 'silver', 'gold', 'platinum', 'sovereign') NOT NULL DEFAULT 'bronze',
        `icon` VARCHAR(16) NOT NULL DEFAULT '🏅',
        `metric_key` VARCHAR(40) NOT NULL,
        `target_value` INT UNSIGNED NOT NULL DEFAULT 1,
        `reward_coins` INT UNSIGNED NOT NULL DEFAULT 0,
        `reward_shards` INT UNSIGNED NOT NULL DEFAULT 0,
        `reward_packs` INT UNSIGNED NOT NULL DEFAULT 0
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

    "CREATE TABLE IF NOT EXISTS `user_achievements` (
        `user_id` INT UNSIGNED NOT NULL,
        `achievement_id` INT UNSIGNED NOT NULL,
        `unlocked_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (`user_id`, `achievement_id`),
        CONSTRAINT `fk_ua_user` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE,
        CONSTRAINT `fk_ua_ach` FOREIGN KEY (`achievement_id`) REFERENCES `achievements`(`id`) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

    "CREATE TABLE IF NOT EXISTS `missions` (
        `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        `code` VARCHAR(50) NOT NULL UNIQUE,
        `period_type` ENUM('daily', 'weekly') NOT NULL DEFAULT 'daily',
        `name` VARCHAR(100) NOT NULL,
        `description` VARCHAR(255) NOT NULL,
        `metric_key` VARCHAR(40) NOT NULL,
        `target_value` INT UNSIGNED NOT NULL DEFAULT 1,
        `reward_coins` INT UNSIGNED NOT NULL DEFAULT 0,
        `reward_shards` INT UNSIGNED NOT NULL DEFAULT 0,
        `reward_packs` INT UNSIGNED NOT NULL DEFAULT 0
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

    "CREATE TABLE IF NOT EXISTS `user_missions` (
        `user_id` INT UNSIGNED NOT NULL,
        `mission_id` INT UNSIGNED NOT NULL,
        `period_key` VARCHAR(16) NOT NULL,
        `progress` INT UNSIGNED NOT NULL DEFAULT 0,
        `completed_at` DATETIME DEFAULT NULL,
        `claimed_at` DATETIME DEFAULT NULL,
        PRIMARY KEY (`user_id`, `mission_id`, `period_key`),
        INDEX `idx_um_user_period` (`user_id`, `period_key`),
        CONSTRAINT `fk_um_user` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE,
        CONSTRAINT `fk_um_mission` FOREIGN KEY (`mission_id`) REFERENCES `missions`(`id`) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

    "CREATE TABLE IF NOT EXISTS `shop_transactions` (
        `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        `user_id` INT UNSIGNED NOT NULL,
        `tx_type` VARCHAR(32) NOT NULL,
        `summary` VARCHAR(255) NOT NULL,
        `coins_delta` INT NOT NULL DEFAULT 0,
        `shards_delta` INT NOT NULL DEFAULT 0,
        `packs_delta` INT NOT NULL DEFAULT 0,
        `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX `idx_st_user_date` (`user_id`, `created_at` DESC),
        CONSTRAINT `fk_st_user` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

    "CREATE TABLE IF NOT EXISTS `system_settings` (
        `setting_key` VARCHAR(64) NOT NULL PRIMARY KEY,
        `setting_value` VARCHAR(255) NOT NULL,
        `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
];

foreach ($ddlStatements as $ddl) {
    $pdo->exec($ddl);
}

$defaultSysSettings = [
    ['turn_seconds_private', '300'],
    ['turn_action_private', 'pass_turn'],
    ['turn_seconds_casual', '300'],
    ['turn_action_casual', 'pass_turn'],
    ['turn_seconds_ranked', '300'],
    ['turn_action_ranked', 'pass_turn'],
];
$insSys = $pdo->prepare("INSERT IGNORE INTO system_settings (setting_key, setting_value) VALUES (:k, :v)");
foreach ($defaultSysSettings as [$sk, $sv]) {
    $insSys->execute([':k' => $sk, ':v' => $sv]);
}
echo "[Migrate] Tablas de Colección, Progresión y Tienda verificadas.\n";

// 3. Sincronizar los 19 Tokens oficiales + Títulos UTF-8 corregidos + Logros + Misiones
CardService::syncOfficialTokens($pdo);
ProgressionService::seedCatalogDefinitions($pdo);
echo "[Migrate] Títulos (UTF-8 reparado), Logros, Misiones y 19 Tokens sincronizados.\n";

// 4. Poblar user_cards para usuarios existentes que aún tengan 0 cartas registradas (a partir de sus mazos existentes)
$existingUsers = $pdo->query("SELECT id, username FROM users")->fetchAll(PDO::FETCH_ASSOC);
foreach ($existingUsers as $eu) {
    $uid = (int)$eu['id'];
    $cntStmt = $pdo->prepare("SELECT COUNT(*) FROM user_cards WHERE user_id = :uid");
    $cntStmt->execute([':uid' => $uid]);
    if ((int)$cntStmt->fetchColumn() === 0) {
        $maxCardsStmt = $pdo->prepare("
            SELECT dc.card_number, MAX(dc.quantity) AS max_qty
            FROM deck_cards dc
            INNER JOIN decks d ON d.id = dc.deck_id
            WHERE d.user_id = :uid
            GROUP BY dc.card_number
        ");
        $maxCardsStmt->execute([':uid' => $uid]);
        $rows = $maxCardsStmt->fetchAll(PDO::FETCH_ASSOC);
        $insUc = $pdo->prepare("INSERT IGNORE INTO user_cards (user_id, card_number, quantity, unlocked_rarity) VALUES (:uid, :cn, :q, 'C')");
        foreach ($rows as $r) {
            $insUc->execute([':uid' => $uid, ':cn' => $r['card_number'], ':q' => (int)$r['max_qty']]);
        }
        echo "[Migrate] Inventario inicial migrado desde mazos existentes para '{$eu['username']}' (" . count($rows) . " cartas únicas).\n";
    }
    ProgressionService::evaluateAndUnlockAchievementsInTransaction($pdo, $uid);
}

// 5. Crear o promover cuenta Administrador por defecto ('admin')
$admStmt = $pdo->prepare("SELECT id, role FROM users WHERE username = 'admin' LIMIT 1");
$admStmt->execute();
$admRow = $admStmt->fetch(PDO::FETCH_ASSOC);

if (!$admRow) {
    $adminPass = 'AdminDigi2026!';
    $hash = Security::hashPassword($adminPass);
    $settings = json_encode(AuthService::defaultSettings(), JSON_UNESCAPED_UNICODE);
    $pdo->prepare("
        INSERT INTO users (username, password_hash, role, account_status, coins, dismantle_points, free_packs, selected_title_id, elo_rating, peak_elo, settings_json)
        VALUES ('admin', :h, 'admin', 'active', 5000, 1000, 5, 1, 1000, 1000, :s)
    ")->execute([':h' => $hash, ':s' => $settings]);
    $adminId = (int)$pdo->lastInsertId();

    try {
        $starter = DeckService::createStarterDeckForUser($adminId, 'red_greymon');
        if (!empty($starter['deck'])) {
            $insUc = $pdo->prepare("INSERT IGNORE INTO user_cards (user_id, card_number, quantity, unlocked_rarity) VALUES (:uid, :cn, :q, 'C')");
            foreach (array_merge($starter['deck']['egg_cards'] ?? [], $starter['deck']['main_cards'] ?? []) as $c) {
                $insUc->execute([':uid' => $adminId, ':cn' => $c['card_number'], ':q' => (int)$c['quantity']]);
            }
        }
    } catch (\Throwable $e) {
        error_log('[Admin Starter] ' . $e->getMessage());
    }
    ProgressionService::evaluateAndUnlockAchievementsInTransaction($pdo, $adminId);
    echo "[Migrate] Cuenta Administrador creada -> Usuario: admin | Contraseña inicial: {$adminPass}\n";
} else {
    $pdo->prepare("UPDATE users SET role = 'admin', account_status = 'active' WHERE id = :id")
        ->execute([':id' => (int)$admRow['id']]);
    echo "[Migrate] Cuenta 'admin' existente verificada con rol Administrador.\n";
}
