-- =============================================================================
-- DigiTCG Online — Script de Reinicio de Usuarios, Decks, Partidas y Economía
-- Compatible 100% con phpMyAdmin (evita Error #1701 de TRUNCATE con Foreign Keys)
-- =============================================================================
-- QUÉ HACE ESTE SCRIPT:
--   1. Vacía por completo todas las tablas dinámicas y reinicia sus AUTO_INCREMENT a 1:
--      - Historial de partidas, eventos de batalla, chats y cola matchmaking
--      - Transacciones de tienda/economía y contadores rate-limit
--      - Todos los mazos de usuarios (decks y deck_cards)
--      - Colecciones de usuarios (user_cards), logros ganados (user_achievements),
--        progreso de misiones (user_missions) y títulos desbloqueados (user_titles)
--   2. Elimina todas las cuentas de jugadores excepto 'admin', normaliza 'admin'
--      al ID = 1 (conservando su contraseña actual o creando 'AdminDigi2026!' si
--      no existía), reinicia sus estadísticas/MMR/consumibles de fábrica y le
--      regenera únicamente su Mazo de Inicio + cartas iniciales en rareza 'C'.
--
-- QUÉ CONSERVA INTACTO (NO SE TOCA):
--   - Catálogo completo de cartas y Tokens (`cards`)
--   - Sets / Expansiones y relación carta-set (`sets`, `card_sets`)
--   - Catálogo maestro de Títulos, Logros/Medallas y Misiones (`titles`, `achievements`, `missions`)
--   - Configuración global del servidor (`system_settings`)
-- =============================================================================

SET NAMES utf8mb4;

-- 1. Vaciar tablas hijas primero (orden estricto de claves foráneas para phpMyAdmin)
DELETE FROM `matchmaking_queue`;
DELETE FROM `match_chat`;
ALTER TABLE `match_chat` AUTO_INCREMENT = 1;

DELETE FROM `match_events`;
ALTER TABLE `match_events` AUTO_INCREMENT = 1;

DELETE FROM `shop_transactions`;
ALTER TABLE `shop_transactions` AUTO_INCREMENT = 1;

DELETE FROM `rate_limits`;

DELETE FROM `deck_cards`;
DELETE FROM `user_cards`;
DELETE FROM `user_missions`;
DELETE FROM `user_achievements`;
DELETE FROM `user_titles`;

-- 2. Vaciar tablas intermedias padre (`matches` y `decks`) y reiniciar sus IDs a 1
DELETE FROM `matches`;
ALTER TABLE `matches` AUTO_INCREMENT = 1;

DELETE FROM `decks`;
ALTER TABLE `decks` AUTO_INCREMENT = 1;

-- 3. Eliminar todos los usuarios excepto 'admin'
DELETE FROM `users` WHERE `username` <> 'admin';

SET @default_title_id := (SELECT `id` FROM `titles` WHERE `code` = 'novice_tamer' OR `is_default` = 1 ORDER BY `id` ASC LIMIT 1);

-- Si por algún motivo no existía la cuenta 'admin', crearla con clave inicial 'AdminDigi2026!'
INSERT IGNORE INTO `users` (
    `id`, `username`, `password_hash`, `role`, `account_status`,
    `coins`, `dismantle_points`, `free_packs`, `highest_tier_idx`,
    `favorite_cards_json`, `avatar_card`, `bio`, `selected_title_id`,
    `elo_rating`, `peak_elo`, `settings_json`
) VALUES (
    1,
    'admin',
    '$argon2id$v=19$m=65536,t=4,p=1$dEN0cHEzdHdxWUc1eUNyZg$spZwMePDihuI4lSpsj2LKU+yeOO7EPRBPZ80Fl8nPDo',
    'admin',
    'active',
    0, 0, 0, 1,
    '[]', 'BT1-010', '', @default_title_id,
    1000, 1000,
    '{"rarity_effects":true,"board_animations":true,"sound_effects":true,"auto_scroll_log":true}'
);

-- Reiniciar estadísticas, MMR, sanciones y consumibles de 'admin' a valores limpios (ID = 1)
UPDATE `users`
SET `id` = 1,
    `role` = 'admin',
    `account_status` = 'active',
    `ban_reason` = NULL,
    `banned_until` = NULL,
    `coins` = 0,
    `dismantle_points` = 0,
    `free_packs` = 0,
    `highest_tier_idx` = 1,
    `favorite_cards_json` = '[]',
    `avatar_card` = 'BT1-010',
    `bio` = '',
    `selected_title_id` = @default_title_id,
    `elo_rating` = 1000,
    `peak_elo` = 1000,
    `casual_wins` = 0,
    `casual_losses` = 0,
    `casual_draws` = 0,
    `ranked_wins` = 0,
    `ranked_losses` = 0,
    `ranked_draws` = 0,
    `private_played` = 0,
    `abandon_count` = 0,
    `abandon_streak` = 0,
    `clean_games_streak` = 0,
    `ranked_banned_until` = NULL,
    `last_seen_at` = NOW()
WHERE `username` = 'admin';

ALTER TABLE `users` AUTO_INCREMENT = 2;

-- 4. Asignar el título inicial por defecto ('Tamer Iniciado') a 'admin'
INSERT IGNORE INTO `user_titles` (`user_id`, `title_id`)
SELECT 1, @default_title_id WHERE @default_title_id IS NOT NULL;

-- 5. Recrear el Mazo de Inicio oficial ('Starter: Furia Carmesí', 50 Main + 5 Digi-Eggs) y su inventario base en rareza 'C' para 'admin'
INSERT INTO `decks` (
    `id`, `user_id`, `name`, `description`, `cover_card`, `primary_color`, `main_count`, `egg_count`, `is_valid`
) VALUES (
    1, 1,
    'Starter: Furia Carmesí',
    'Mazo ofensivo Rojo equilibrado de curva estándar (50 Main + 5 Digi-Eggs).',
    'BT1-010', 'Red', 50, 5, 1
);

INSERT INTO `deck_cards` (`deck_id`, `card_number`, `deck_zone`, `quantity`)
SELECT 1, starter.`card_number`, starter.`deck_zone`, starter.`qty`
FROM (
    (SELECT `card_number`, 'egg' AS `deck_zone`, 4 AS `qty` FROM `cards` WHERE `series` = 'Digimon Card Game' AND `type` = 'Digi-Egg' AND `color` = 'Red' ORDER BY `card_number` ASC LIMIT 1)
    UNION ALL
    (SELECT `card_number`, 'egg' AS `deck_zone`, 1 AS `qty` FROM `cards` WHERE `series` = 'Digimon Card Game' AND `type` = 'Digi-Egg' AND `color` = 'Red' ORDER BY `card_number` ASC LIMIT 1, 1)
    UNION ALL
    (SELECT `card_number`, 'main' AS `deck_zone`, 4 AS `qty` FROM `cards` WHERE `series` = 'Digimon Card Game' AND `type` = 'Digimon' AND `color` = 'Red' AND `level` = 3 ORDER BY `card_number` ASC LIMIT 3)
    UNION ALL
    (SELECT `card_number`, 'main' AS `deck_zone`, 2 AS `qty` FROM `cards` WHERE `series` = 'Digimon Card Game' AND `type` = 'Digimon' AND `color` = 'Red' AND `level` = 3 ORDER BY `card_number` ASC LIMIT 3, 1)
    UNION ALL
    (SELECT `card_number`, 'main' AS `deck_zone`, 4 AS `qty` FROM `cards` WHERE `series` = 'Digimon Card Game' AND `type` = 'Digimon' AND `color` = 'Red' AND `level` = 4 ORDER BY `card_number` ASC LIMIT 3)
    UNION ALL
    (SELECT `card_number`, 'main' AS `deck_zone`, 4 AS `qty` FROM `cards` WHERE `series` = 'Digimon Card Game' AND `type` = 'Digimon' AND `color` = 'Red' AND `level` = 5 ORDER BY `card_number` ASC LIMIT 2)
    UNION ALL
    (SELECT `card_number`, 'main' AS `deck_zone`, 3 AS `qty` FROM `cards` WHERE `series` = 'Digimon Card Game' AND `type` = 'Digimon' AND `color` = 'Red' AND `level` = 6 ORDER BY `card_number` ASC LIMIT 2)
    UNION ALL
    (SELECT `card_number`, 'main' AS `deck_zone`, 4 AS `qty` FROM `cards` WHERE `series` = 'Digimon Card Game' AND `type` = 'Tamer' AND `color` = 'Red' ORDER BY `card_number` ASC LIMIT 1)
    UNION ALL
    (SELECT `card_number`, 'main' AS `deck_zone`, 3 AS `qty` FROM `cards` WHERE `series` = 'Digimon Card Game' AND `type` = 'Option' AND `color` = 'Red' ORDER BY `card_number` ASC LIMIT 2)
) AS starter;

-- Actualizar contadores reales del mazo inicial de 'admin'
UPDATE `decks` d
SET d.`main_count` = COALESCE((SELECT SUM(`quantity`) FROM `deck_cards` WHERE `deck_id` = 1 AND `deck_zone` = 'main'), 0),
    d.`egg_count`  = COALESCE((SELECT SUM(`quantity`) FROM `deck_cards` WHERE `deck_id` = 1 AND `deck_zone` = 'egg'), 0),
    d.`is_valid`   = IF((SELECT COALESCE(SUM(`quantity`), 0) FROM `deck_cards` WHERE `deck_id` = 1 AND `deck_zone` = 'main') = 50, 1, 0)
WHERE d.`id` = 1;

-- Acreditar en la colección de 'admin' únicamente las cartas de su Mazo de Inicio en rareza común ('C')
INSERT INTO `user_cards` (`user_id`, `card_number`, `quantity`, `unlocked_rarity`)
SELECT 1, `card_number`, SUM(`quantity`), 'C'
FROM `deck_cards`
WHERE `deck_id` = 1
GROUP BY `card_number`;

ALTER TABLE `decks` AUTO_INCREMENT = 2;
