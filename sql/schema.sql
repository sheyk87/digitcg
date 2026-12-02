-- Esquema completo para Digimon TCG Online (MariaDB 10.4+ / MySQL 8+)
SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

CREATE DATABASE IF NOT EXISTS `digitcg`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `digitcg`;

-- 1. Títulos configurables por los jugadores
CREATE TABLE IF NOT EXISTS `titles` (
    `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    `code` VARCHAR(50) NOT NULL UNIQUE,
    `name` VARCHAR(80) NOT NULL,
    `description` VARCHAR(255) NOT NULL DEFAULT '',
    `badge_color` VARCHAR(24) NOT NULL DEFAULT '#00d4ff',
    `is_default` TINYINT(1) NOT NULL DEFAULT 1,
    `min_elo` INT UNSIGNED NOT NULL DEFAULT 0,
    `min_wins` INT UNSIGNED NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Usuarios y estadísticas competitivas (solo Casual y Ranked cuentan para % W/L/D)
CREATE TABLE IF NOT EXISTS `users` (
    `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    `username` VARCHAR(32) NOT NULL UNIQUE,
    `email` VARCHAR(120) DEFAULT NULL UNIQUE,
    `password_hash` VARCHAR(255) NOT NULL,
    `avatar_card` VARCHAR(24) NOT NULL DEFAULT 'BT1-010',
    `bio` VARCHAR(240) NOT NULL DEFAULT '',
    `selected_title_id` INT UNSIGNED DEFAULT 1,
    `elo_rating` INT NOT NULL DEFAULT 1000,
    `peak_elo` INT NOT NULL DEFAULT 1000,
    `casual_wins` INT UNSIGNED NOT NULL DEFAULT 0,
    `casual_losses` INT UNSIGNED NOT NULL DEFAULT 0,
    `casual_draws` INT UNSIGNED NOT NULL DEFAULT 0,
    `ranked_wins` INT UNSIGNED NOT NULL DEFAULT 0,
    `ranked_losses` INT UNSIGNED NOT NULL DEFAULT 0,
    `ranked_draws` INT UNSIGNED NOT NULL DEFAULT 0,
    `private_played` INT UNSIGNED NOT NULL DEFAULT 0,
    `abandon_count` INT UNSIGNED NOT NULL DEFAULT 0,
    `abandon_streak` INT UNSIGNED NOT NULL DEFAULT 0,
    `clean_games_streak` INT UNSIGNED NOT NULL DEFAULT 0,
    `ranked_banned_until` DATETIME DEFAULT NULL,
    `settings_json` LONGTEXT DEFAULT NULL,
    `last_seen_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX `idx_users_elo` (`elo_rating` DESC),
    INDEX `idx_users_last_seen` (`last_seen_at`),
    CONSTRAINT `fk_users_title` FOREIGN KEY (`selected_title_id`) REFERENCES `titles`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Protección anti-fuerza bruta y rate-limiting
CREATE TABLE IF NOT EXISTS `rate_limits` (
    `rate_key` VARCHAR(128) NOT NULL PRIMARY KEY,
    `attempts` INT UNSIGNED NOT NULL DEFAULT 1,
    `window_Started_at` INT UNSIGNED NOT NULL,
    `expires_at` INT UNSIGNED NOT NULL,
    INDEX `idx_rate_expires` (`expires_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Catálogo completo de cartas Digimon TCG
CREATE TABLE IF NOT EXISTS `cards` (
    `card_number` VARCHAR(24) NOT NULL PRIMARY KEY,
    `name` VARCHAR(160) NOT NULL,
    `type` VARCHAR(24) NOT NULL DEFAULT 'Digimon',
    `color` VARCHAR(24) DEFAULT NULL,
    `color2` VARCHAR(24) DEFAULT NULL,
    `level` TINYINT UNSIGNED DEFAULT NULL,
    `play_cost` TINYINT UNSIGNED DEFAULT NULL,
    `evolution_cost` TINYINT UNSIGNED DEFAULT NULL,
    `evolution_color` VARCHAR(24) DEFAULT NULL,
    `evolution_level` TINYINT UNSIGNED DEFAULT NULL,
    `dp` INT UNSIGNED DEFAULT NULL,
    `stage` VARCHAR(40) DEFAULT NULL,
    `form` VARCHAR(40) DEFAULT NULL,
    `attribute` VARCHAR(40) DEFAULT NULL,
    `rarity` VARCHAR(16) DEFAULT 'C',
    `digi_type` VARCHAR(60) DEFAULT NULL,
    `digi_type2` VARCHAR(60) DEFAULT NULL,
    `digi_type3` VARCHAR(60) DEFAULT NULL,
    `digi_type4` VARCHAR(60) DEFAULT NULL,
    `digi_type5` VARCHAR(60) DEFAULT NULL,
    `digi_types_search` VARCHAR(320) NOT NULL DEFAULT '',
    `main_effect` TEXT DEFAULT NULL,
    `source_effect` TEXT DEFAULT NULL,
    `alt_effect` TEXT DEFAULT NULL,
    `xros_req` TEXT DEFAULT NULL,
    `link_requirements` TEXT DEFAULT NULL,
    `link_dp` INT DEFAULT NULL,
    `artist` VARCHAR(100) DEFAULT NULL,
    `series` VARCHAR(60) NOT NULL DEFAULT 'Digimon Card Game',
    `set_prefix` VARCHAR(16) NOT NULL DEFAULT '',
    `max_copies` TINYINT UNSIGNED NOT NULL DEFAULT 4,
    `has_local_image` TINYINT(1) NOT NULL DEFAULT 0,
    `custom_image_path` VARCHAR(255) DEFAULT NULL,
    `is_synced` TINYINT(1) NOT NULL DEFAULT 0,
    `date_added` VARCHAR(32) DEFAULT NULL,
    INDEX `idx_cards_name` (`name`),
    INDEX `idx_cards_type_color` (`type`, `color`),
    INDEX `idx_cards_color2` (`color2`),
    INDEX `idx_cards_level` (`level`),
    INDEX `idx_cards_play_cost` (`play_cost`),
    INDEX `idx_cards_dp` (`dp`),
    INDEX `idx_cards_rarity` (`rarity`),
    INDEX `idx_cards_stage` (`stage`),
    INDEX `idx_cards_attribute` (`attribute`),
    INDEX `idx_cards_prefix` (`set_prefix`),
    INDEX `idx_cards_digitypes` (`digi_types_search`),
    FULLTEXT INDEX `ft_cards_text` (`name`, `main_effect`, `source_effect`, `alt_effect`, `digi_types_search`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Sets / Expansiones normalizados
CREATE TABLE IF NOT EXISTS `sets` (
    `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    `name` VARCHAR(160) NOT NULL UNIQUE,
    `code` VARCHAR(24) NOT NULL DEFAULT '',
    `card_count` INT UNSIGNED NOT NULL DEFAULT 0,
    INDEX `idx_sets_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `card_sets` (
    `card_number` VARCHAR(24) NOT NULL,
    `set_id` INT UNSIGNED NOT NULL,
    PRIMARY KEY (`card_number`, `set_id`),
    INDEX `idx_card_sets_set` (`set_id`),
    CONSTRAINT `fk_cs_card` FOREIGN KEY (`card_number`) REFERENCES `cards`(`card_number`) ON DELETE CASCADE,
    CONSTRAINT `fk_cs_set` FOREIGN KEY (`set_id`) REFERENCES `sets`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Mazos y cartas de mazo
CREATE TABLE IF NOT EXISTS `decks` (
    `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    `user_id` INT UNSIGNED NOT NULL,
    `name` VARCHAR(80) NOT NULL,
    `description` VARCHAR(255) NOT NULL DEFAULT '',
    `cover_card` VARCHAR(24) NOT NULL DEFAULT 'BT1-010',
    `primary_color` VARCHAR(24) NOT NULL DEFAULT 'Red',
    `main_count` SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    `egg_count` SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    `is_valid` TINYINT(1) NOT NULL DEFAULT 0,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX `idx_decks_user` (`user_id`, `updated_at` DESC),
    CONSTRAINT `fk_decks_user` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `deck_cards` (
    `deck_id` INT UNSIGNED NOT NULL,
    `card_number` VARCHAR(24) NOT NULL,
    `deck_zone` ENUM('main', 'egg') NOT NULL DEFAULT 'main',
    `quantity` TINYINT UNSIGNED NOT NULL DEFAULT 1,
    PRIMARY KEY (`deck_id`, `card_number`, `deck_zone`),
    CONSTRAINT `fk_dc_deck` FOREIGN KEY (`deck_id`) REFERENCES `decks`(`id`) ON DELETE CASCADE,
    CONSTRAINT `fk_dc_card` FOREIGN KEY (`card_number`) REFERENCES `cards`(`card_number`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. Cola de emparejamiento (Casual y Ranked) y Salas Privadas
CREATE TABLE IF NOT EXISTS `matchmaking_queue` (
    `user_id` INT UNSIGNED NOT NULL PRIMARY KEY,
    `deck_id` INT UNSIGNED NOT NULL,
    `queue_type` ENUM('casual', 'ranked') NOT NULL,
    `elo_rating` INT NOT NULL DEFAULT 1000,
    `joined_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `last_ping_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX `idx_mm_type_joined` (`queue_type`, `joined_at`),
    CONSTRAINT `fk_mm_user` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE,
    CONSTRAINT `fk_mm_deck` FOREIGN KEY (`deck_id`) REFERENCES `decks`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. Partidas (Autoritativas, Sandbox Completo)
CREATE TABLE IF NOT EXISTS `matches` (
    `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    `room_code` VARCHAR(12) DEFAULT NULL UNIQUE,
    `match_type` ENUM('casual', 'ranked', 'private') NOT NULL,
    `status` ENUM('waiting', 'active', 'finished', 'cancelled') NOT NULL DEFAULT 'waiting',
    `player1_id` INT UNSIGNED NOT NULL,
    `player2_id` INT UNSIGNED DEFAULT NULL,
    `deck1_id` INT UNSIGNED NOT NULL,
    `deck2_id` INT UNSIGNED DEFAULT NULL,
    `turn_player` TINYINT UNSIGNED NOT NULL DEFAULT 1,
    `turn_number` SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    `phase` VARCHAR(24) NOT NULL DEFAULT 'setup',
    `turn_started_at` INT UNSIGNED NOT NULL DEFAULT 0,
    `turn_deadline_at` INT UNSIGNED NOT NULL DEFAULT 0,
    `p1_last_ping` INT UNSIGNED NOT NULL DEFAULT 0,
    `p2_last_ping` INT UNSIGNED NOT NULL DEFAULT 0,
    `p1_disconnected_at` INT UNSIGNED NOT NULL DEFAULT 0,
    `p2_disconnected_at` INT UNSIGNED NOT NULL DEFAULT 0,
    `winner_id` INT UNSIGNED DEFAULT NULL,
    `is_draw` TINYINT(1) NOT NULL DEFAULT 0,
    `end_reason` VARCHAR(60) DEFAULT NULL,
    `elo_before_p1` INT DEFAULT NULL,
    `elo_before_p2` INT DEFAULT NULL,
    `elo_change_p1` SMALLINT DEFAULT 0,
    `elo_change_p2` SMALLINT DEFAULT 0,
    `started_at` DATETIME DEFAULT NULL,
    `ended_at` DATETIME DEFAULT NULL,
    `duration_seconds` INT UNSIGNED NOT NULL DEFAULT 0,
    `state_version` INT UNSIGNED NOT NULL DEFAULT 1,
    `state_json` LONGTEXT DEFAULT NULL,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX `idx_matches_p1_status` (`player1_id`, `status`, `ended_at` DESC),
    INDEX `idx_matches_p2_status` (`player2_id`, `status`, `ended_at` DESC),
    INDEX `idx_matches_status` (`status`),
    CONSTRAINT `fk_matches_p1` FOREIGN KEY (`player1_id`) REFERENCES `users`(`id`) ON DELETE CASCADE,
    CONSTRAINT `fk_matches_p2` FOREIGN KEY (`player2_id`) REFERENCES `users`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 9. Eventos de batalla (sincronización delta + historial completo)
CREATE TABLE IF NOT EXISTS `match_events` (
    `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    `match_id` INT UNSIGNED NOT NULL,
    `actor_slot` TINYINT UNSIGNED NOT NULL DEFAULT 0,
    `event_type` VARCHAR(40) NOT NULL,
    `message` VARCHAR(400) NOT NULL,
    `payload_json` TEXT DEFAULT NULL,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX `idx_me_match_id` (`match_id`, `id`),
    CONSTRAINT `fk_me_match` FOREIGN KEY (`match_id`) REFERENCES `matches`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 10. Chat en vivo de partida
CREATE TABLE IF NOT EXISTS `match_chat` (
    `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    `match_id` INT UNSIGNED NOT NULL,
    `user_id` INT UNSIGNED NOT NULL,
    `username` VARCHAR(32) NOT NULL,
    `message` VARCHAR(300) NOT NULL,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX `idx_mc_match_id` (`match_id`, `id`),
    CONSTRAINT `fk_mc_match` FOREIGN KEY (`match_id`) REFERENCES `matches`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;

-- Semilla de Títulos seleccionables y desbloqueables
INSERT INTO `titles` (`id`, `code`, `name`, `description`, `badge_color`, `is_default`, `min_elo`, `min_wins`) VALUES
(1, 'novice_tamer', 'Tamer Iniciado', 'Explorador recién llegado al Mundo Digital.', '#00d4ff', 1, 0, 0),
(2, 'chosen_child', 'Niño Elegido', 'Portador de un Digivice y un vínculo inquebrantable.', '#ff9f1c', 1, 0, 0),
(3, 'crest_courage', 'Emblema del Valor', 'Nunca retrocede ante un Digimon de nivel Mega.', '#ff4d4d', 1, 0, 0),
(4, 'crest_friendship', 'Emblema de la Amistad', 'Combate con precisión fría y lealtad absoluta.', '#3b82f6', 1, 0, 0),
(5, 'royal_knight', 'Caballero Real', 'Guardián de la red bajo las órdenes de Yggdrasil.', '#facc15', 1, 0, 0),
(6, 'demon_lord', 'Señor Demonio', 'Maestro del Trash y las estrategias oscuras.', '#a855f7', 1, 0, 0),
(7, 'memory_architect', 'Arquitecto de Memoria', 'Calcula cada punto del Memory Gauge al milímetro.', '#10b981', 1, 0, 0),
(8, 'security_breaker', 'Rompe-Seguridades', 'Especialista en múltiples Security Checks por turno.', '#ef4444', 1, 0, 0),
(9, 'x_antibody_carrier', 'Portador Anticuerpo-X', 'Evolución continua más allá de los límites.', '#06b6d4', 1, 0, 0),
(10, 'veteran_duelist', 'Tamer Veterano', 'Alcanza al menos 10 victorias en Casual o Ranked.', '#f97316', 0, 0, 10),
(11, 'ultimate_strategist', 'Estratega Supremo', 'Supera los 1200 puntos de Elo en Ranked.', '#eab308', 0, 1200, 0),
(12, 'digimon_sovereign', 'Soberano Digital', 'Alcanza la élite competitiva con 1400+ de Elo.', '#f43f5e', 0, 1400, 0)
ON DUPLICATE KEY UPDATE
    `name` = VALUES(`name`),
    `description` = VALUES(`description`),
    `badge_color` = VALUES(`badge_color`),
    `min_elo` = VALUES(`min_elo`),
    `min_wins` = VALUES(`min_wins`);
