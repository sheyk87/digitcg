<?php
declare(strict_types=1);

namespace DigiTCG\Services;

use DigiTCG\Core\Database;
use PDO;
use RuntimeException;

final class ProgressionService
{
    public const DIVISION_REWARDS = [
        2 => ['code' => 'champion', 'name' => 'Champion', 'min_elo' => 1050, 'coins' => 300,  'shards' => 80,  'packs' => 1],
        3 => ['code' => 'ultimate', 'name' => 'Ultimate', 'min_elo' => 1150, 'coins' => 600,  'shards' => 180, 'packs' => 2],
        4 => ['code' => 'mega',     'name' => 'Mega',     'min_elo' => 1250, 'coins' => 1000, 'shards' => 350, 'packs' => 3],
        5 => ['code' => 'ultra',    'name' => 'Ultra / Soberano', 'min_elo' => 1400, 'coins' => 2000, 'shards' => 750, 'packs' => 5],
    ];

    public static function getTierIndexByElo(int $elo): int
    {
        if ($elo >= 1400) return 5;
        if ($elo >= 1250) return 4;
        if ($elo >= 1150) return 3;
        if ($elo >= 1050) return 2;
        if ($elo >= 950)  return 1;
        return 0;
    }

    public static function getTitlesDefinitions(): array
    {
        return [
            ['id' => 1,  'code' => 'novice_tamer',        'name' => 'Tamer Iniciado',        'desc' => 'Explorador recién llegado al Mundo Digital.',                         'color' => '#00d4ff', 'def' => 1, 'elo' => 0,    'wins' => 0],
            ['id' => 2,  'code' => 'chosen_child',        'name' => 'Niño Elegido',          'desc' => 'Obtén tu primera victoria oficial en Casual o Ranked.',                'color' => '#ff9f1c', 'def' => 0, 'elo' => 0,    'wins' => 1],
            ['id' => 3,  'code' => 'crest_courage',       'name' => 'Emblema del Valor',     'desc' => 'Alcanza 3 victorias acumuladas en duelos online.',                    'color' => '#ff4d4d', 'def' => 0, 'elo' => 0,    'wins' => 3],
            ['id' => 4,  'code' => 'crest_friendship',    'name' => 'Emblema de la Amistad', 'desc' => 'Alcanza 5 victorias acumuladas en duelos online.',                    'color' => '#3b82f6', 'def' => 0, 'elo' => 0,    'wins' => 5],
            ['id' => 5,  'code' => 'veteran_duelist',     'name' => 'Tamer Veterano',        'desc' => 'Alcanza al menos 10 victorias en Casual o Ranked.',                   'color' => '#f97316', 'def' => 0, 'elo' => 0,    'wins' => 10],
            ['id' => 6,  'code' => 'memory_architect',    'name' => 'Arquitecto de Memoria', 'desc' => 'Alcanza 20 victorias dominando el Memory Gauge.',                     'color' => '#10b981', 'def' => 0, 'elo' => 0,    'wins' => 20],
            ['id' => 7,  'code' => 'security_breaker',    'name' => 'Rompe-Seguridades',     'desc' => 'Alcanza 35 victorias rompiendo defensas rivales.',                    'color' => '#ef4444', 'def' => 0, 'elo' => 0,    'wins' => 35],
            ['id' => 8,  'code' => 'demon_lord',          'name' => 'Señor Demonio',         'desc' => 'Alcanza 50 victorias acumuladas en la red.',                          'color' => '#a855f7', 'def' => 0, 'elo' => 0,    'wins' => 50],
            ['id' => 9,  'code' => 'royal_knight',        'name' => 'Caballero Real',        'desc' => 'Alcanza 100 victorias consagrándote ante Yggdrasil.',                 'color' => '#facc15', 'def' => 0, 'elo' => 0,    'wins' => 100],
            ['id' => 10, 'code' => 'champion_riser',      'name' => 'Contendiente Champion', 'desc' => 'Asciende a la división Champion (1050+ MMR).',                        'color' => '#60a5fa', 'def' => 0, 'elo' => 1050, 'wins' => 0],
            ['id' => 11, 'code' => 'x_antibody_carrier',  'name' => 'Portador Anticuerpo-X', 'desc' => 'Asciende a la división Ultimate (1150+ MMR).',                        'color' => '#06b6d4', 'def' => 0, 'elo' => 1150, 'wins' => 0],
            ['id' => 12, 'code' => 'ultimate_strategist', 'name' => 'Estratega Mega',        'desc' => 'Asciende a la división Mega (1250+ MMR).',                            'color' => '#eab308', 'def' => 0, 'elo' => 1250, 'wins' => 0],
            ['id' => 13, 'code' => 'digimon_sovereign',   'name' => 'Soberano Digital',      'desc' => 'Alcanza la élite competitiva Ultra / Soberano (1400+ MMR).',          'color' => '#f43f5e', 'def' => 0, 'elo' => 1400, 'wins' => 0],
        ];
    }

    public static function getAchievementsDefinitions(): array
    {
        return [
            ['code' => 'first_win',       'name' => 'Primer Paso Digital',      'desc' => 'Consigue tu primera victoria en partida Casual o Ranked.',              'cat' => 'combat',     'tier' => 'bronze',    'icon' => '🥉', 'metric' => 'total_wins',   'target' => 1,    'coins' => 100,  'shards' => 20,  'packs' => 0],
            ['code' => 'wins_10',         'name' => 'Duelista Constante',       'desc' => 'Acumula 10 victorias en partidas Casual o Ranked.',                     'cat' => 'combat',     'tier' => 'silver',    'icon' => '🥈', 'metric' => 'total_wins',   'target' => 10,   'coins' => 250,  'shards' => 60,  'packs' => 1],
            ['code' => 'wins_25',         'name' => 'Comandante Tamer',         'desc' => 'Acumula 25 victorias en partidas Casual o Ranked.',                     'cat' => 'combat',     'tier' => 'gold',      'icon' => '🥇', 'metric' => 'total_wins',   'target' => 25,   'coins' => 500,  'shards' => 150, 'packs' => 1],
            ['code' => 'wins_50',         'name' => 'Leyenda del Coliseo',      'desc' => 'Acumula 50 victorias en partidas Casual o Ranked.',                     'cat' => 'combat',     'tier' => 'platinum',  'icon' => '💠', 'metric' => 'total_wins',   'target' => 50,   'coins' => 1000, 'shards' => 300, 'packs' => 2],
            ['code' => 'reach_champion',  'name' => 'Insignia Champion',        'desc' => 'Alcanza la división competitiva Champion (1050+ MMR).',                 'cat' => 'ranked',     'tier' => 'silver',    'icon' => '🛡️', 'metric' => 'peak_elo',     'target' => 1050, 'coins' => 150,  'shards' => 40,  'packs' => 0],
            ['code' => 'reach_ultimate',  'name' => 'Insignia Ultimate',        'desc' => 'Alcanza la división competitiva Ultimate (1150+ MMR).',                 'cat' => 'ranked',     'tier' => 'gold',      'icon' => '⚡', 'metric' => 'peak_elo',     'target' => 1150, 'coins' => 300,  'shards' => 90,  'packs' => 0],
            ['code' => 'reach_mega',      'name' => 'Insignia Mega',            'desc' => 'Alcanza la división competitiva Mega (1250+ MMR).',                     'cat' => 'ranked',     'tier' => 'platinum',  'icon' => '🔥', 'metric' => 'peak_elo',     'target' => 1250, 'coins' => 500,  'shards' => 180, 'packs' => 0],
            ['code' => 'reach_sovereign', 'name' => 'Corona Soberana',          'desc' => 'Alcanza la máxima división Ultra / Soberano (1400+ MMR).',              'cat' => 'ranked',     'tier' => 'sovereign', 'icon' => '👑', 'metric' => 'peak_elo',     'target' => 1400, 'coins' => 1200, 'shards' => 400, 'packs' => 2],
            ['code' => 'collector_100',   'name' => 'Coleccionista Iniciado',   'desc' => 'Reúne al menos 100 cartas únicas distintas en tu colección.',           'cat' => 'collection', 'tier' => 'bronze',    'icon' => '📘', 'metric' => 'unique_cards', 'target' => 100,  'coins' => 150,  'shards' => 30,  'packs' => 0],
            ['code' => 'collector_300',   'name' => 'Archivista Digital',       'desc' => 'Reúne al menos 300 cartas únicas distintas en tu colección.',           'cat' => 'collection', 'tier' => 'silver',    'icon' => '📚', 'metric' => 'unique_cards', 'target' => 300,  'coins' => 400,  'shards' => 100, 'packs' => 1],
            ['code' => 'collector_750',   'name' => 'Sabio de Yggdrasil',       'desc' => 'Reúne al menos 750 cartas únicas distintas en tu colección.',           'cat' => 'collection', 'tier' => 'gold',      'icon' => '🏛️', 'metric' => 'unique_cards', 'target' => 750,  'coins' => 900,  'shards' => 250, 'packs' => 2],
            ['code' => 'packs_5',         'name' => 'Apertura de Datos',        'desc' => 'Abre un total de 5 sobres de expansión en la Tienda.',                  'cat' => 'shop',       'tier' => 'bronze',    'icon' => '📦', 'metric' => 'packs_opened', 'target' => 5,    'coins' => 120,  'shards' => 30,  'packs' => 0],
            ['code' => 'packs_25',        'name' => 'Buscador de Reliquias',    'desc' => 'Abre un total de 25 sobres de expansión en la Tienda.',                 'cat' => 'shop',       'tier' => 'gold',      'icon' => '🎁', 'metric' => 'packs_opened', 'target' => 25,   'coins' => 500,  'shards' => 150, 'packs' => 1],
            ['code' => 'foil_master',     'name' => 'Orfebre Holográfico',      'desc' => 'Consigue o mejora al menos 1 carta a rareza visual SEC o SP.',          'cat' => 'collection', 'tier' => 'platinum',  'icon' => '✨', 'metric' => 'high_foil',    'target' => 1,    'coins' => 300,  'shards' => 120, 'packs' => 0],
        ];
    }

    public static function getMissionsDefinitions(): array
    {
        return [
            ['code' => 'daily_play_2',      'period' => 'daily',  'name' => 'Calentamiento Diario',    'desc' => 'Completa 2 partidas online hoy (Casual o Ranked, sin abandonar).', 'metric' => 'matches_played', 'target' => 2,  'coins' => 60,  'shards' => 15,  'packs' => 0],
            ['code' => 'daily_win_1',       'period' => 'daily',  'name' => 'Victoria del Día',        'desc' => 'Gana 1 partida Casual o Ranked en el día de hoy.',                  'metric' => 'matches_won',    'target' => 1,  'coins' => 80,  'shards' => 20,  'packs' => 0],
            ['code' => 'daily_digivolve_5', 'period' => 'daily',  'name' => 'Pulso de Digievolución',  'desc' => 'Realiza 5 Digievoluciones en tus duelos de hoy.',                  'metric' => 'digivolutions',  'target' => 5,  'coins' => 50,  'shards' => 25,  'packs' => 0],
            ['code' => 'daily_pack_1',      'period' => 'daily',  'name' => 'Exploración de Expansión','desc' => 'Abre 1 sobre de cualquier set en la Tienda hoy.',                   'metric' => 'packs_opened',   'target' => 1,  'coins' => 45,  'shards' => 20,  'packs' => 0],
            ['code' => 'weekly_win_5',      'period' => 'weekly', 'name' => 'Dominio Semanal',         'desc' => 'Gana 5 partidas Casual o Ranked durante esta semana.',              'metric' => 'matches_won',    'target' => 5,  'coins' => 300, 'shards' => 90,  'packs' => 1],
            ['code' => 'weekly_play_10',    'period' => 'weekly', 'name' => 'Veterano de la Red',      'desc' => 'Completa 10 partidas online limpias durante esta semana.',          'metric' => 'matches_played', 'target' => 10, 'coins' => 250, 'shards' => 75,  'packs' => 0],
            ['code' => 'weekly_ranked_3',   'period' => 'weekly', 'name' => 'Escalada Ranked',         'desc' => 'Consigue 3 victorias en modo Ranked esta semana.',                  'metric' => 'ranked_won',     'target' => 3,  'coins' => 350, 'shards' => 110, 'packs' => 0],
        ];
    }

    public static function seedCatalogDefinitions(PDO $pdo): void
    {
        // 1. Títulos con UTF-8 limpio garantizado desde PHP
        $tStmt = $pdo->prepare("
            INSERT INTO titles (code, name, description, badge_color, is_default, min_elo, min_wins)
            VALUES (:code, :name, :desc, :color, :def, :elo, :wins)
            ON DUPLICATE KEY UPDATE
                name = VALUES(name),
                description = VALUES(description),
                badge_color = VALUES(badge_color),
                is_default = VALUES(is_default),
                min_elo = VALUES(min_elo),
                min_wins = VALUES(min_wins)
        ");
        foreach (self::getTitlesDefinitions() as $t) {
            $tStmt->execute([
                ':code' => $t['code'],
                ':name' => $t['name'],
                ':desc' => $t['desc'],
                ':color' => $t['color'],
                ':def' => $t['def'],
                ':elo' => $t['elo'],
                ':wins' => $t['wins'],
            ]);
        }

        // 2. Logros y Medallas
        $aStmt = $pdo->prepare("
            INSERT INTO achievements (code, name, description, category, medal_tier, icon, metric_key, target_value, reward_coins, reward_shards, reward_packs)
            VALUES (:code, :name, :desc, :cat, :tier, :icon, :metric, :target, :coins, :shards, :packs)
            ON DUPLICATE KEY UPDATE
                name = VALUES(name),
                description = VALUES(description),
                category = VALUES(category),
                medal_tier = VALUES(medal_tier),
                icon = VALUES(icon),
                metric_key = VALUES(metric_key),
                target_value = VALUES(target_value),
                reward_coins = VALUES(reward_coins),
                reward_shards = VALUES(reward_shards),
                reward_packs = VALUES(reward_packs)
        ");
        foreach (self::getAchievementsDefinitions() as $a) {
            $aStmt->execute([
                ':code' => $a['code'],
                ':name' => $a['name'],
                ':desc' => $a['desc'],
                ':cat' => $a['cat'],
                ':tier' => $a['tier'],
                ':icon' => $a['icon'],
                ':metric' => $a['metric'],
                ':target' => $a['target'],
                ':coins' => $a['coins'],
                ':shards' => $a['shards'],
                ':packs' => $a['packs'],
            ]);
        }

        // 3. Misiones Diarias y Semanales
        $mStmt = $pdo->prepare("
            INSERT INTO missions (code, period_type, name, description, metric_key, target_value, reward_coins, reward_shards, reward_packs)
            VALUES (:code, :period, :name, :desc, :metric, :target, :coins, :shards, :packs)
            ON DUPLICATE KEY UPDATE
                period_type = VALUES(period_type),
                name = VALUES(name),
                description = VALUES(description),
                metric_key = VALUES(metric_key),
                target_value = VALUES(target_value),
                reward_coins = VALUES(reward_coins),
                reward_shards = VALUES(reward_shards),
                reward_packs = VALUES(reward_packs)
        ");
        foreach (self::getMissionsDefinitions() as $m) {
            $mStmt->execute([
                ':code' => $m['code'],
                ':period' => $m['period'],
                ':name' => $m['name'],
                ':desc' => $m['desc'],
                ':metric' => $m['metric'],
                ':target' => $m['target'],
                ':coins' => $m['coins'],
                ':shards' => $m['shards'],
                ':packs' => $m['packs'],
            ]);
        }
    }

    public static function currentPeriodKey(string $periodType): string
    {
        return $periodType === 'weekly' ? date('o-\WW') : date('Y-m-d');
    }

    public static function logEconomyTx(
        PDO $pdo,
        int $userId,
        string $type,
        string $summary,
        int $coinsDelta = 0,
        int $shardsDelta = 0,
        int $packsDelta = 0
    ): void {
        if ($userId <= 0) {
            return;
        }
        $pdo->prepare("
            INSERT INTO shop_transactions (user_id, tx_type, summary, coins_delta, shards_delta, packs_delta)
            VALUES (:uid, :t, :s, :c, :sh, :p)
        ")->execute([
            ':uid' => $userId,
            ':t' => $type,
            ':s' => mb_substr($summary, 0, 250),
            ':c' => $coinsDelta,
            ':sh' => $shardsDelta,
            ':p' => $packsDelta,
        ]);
    }

    /**
     * Evalúa ascenso inédito de división en Ranked y entrega monedas, puntos de desarme y sobres gratis (solo 1 vez por división).
     */
    public static function processDivisionPromotionInTransaction(PDO $pdo, int $userId, int $newElo): array
    {
        $newTierIdx = self::getTierIndexByElo($newElo);
        $stmt = $pdo->prepare("SELECT highest_tier_idx FROM users WHERE id = :id FOR UPDATE");
        $stmt->execute([':id' => $userId]);
        $prevHighest = (int)$stmt->fetchColumn();

        if ($newTierIdx <= $prevHighest) {
            return [];
        }

        $totalCoins = 0;
        $totalShards = 0;
        $totalPacks = 0;
        $promotedNames = [];

        for ($idx = $prevHighest + 1; $idx <= $newTierIdx; $idx++) {
            if (isset(self::DIVISION_REWARDS[$idx])) {
                $rw = self::DIVISION_REWARDS[$idx];
                $totalCoins += $rw['coins'];
                $totalShards += $rw['shards'];
                $totalPacks += $rw['packs'];
                $promotedNames[] = $rw['name'];
            }
        }

        $pdo->prepare("
            UPDATE users
            SET highest_tier_idx = :hi,
                coins = coins + :c,
                dismantle_points = dismantle_points + :sh,
                free_packs = free_packs + :pk
            WHERE id = :id
        ")->execute([
            ':hi' => $newTierIdx,
            ':c' => $totalCoins,
            ':sh' => $totalShards,
            ':pk' => $totalPacks,
            ':id' => $userId,
        ]);

        if ($totalCoins > 0 || $totalShards > 0 || $totalPacks > 0) {
            $joined = implode(', ', $promotedNames);
            self::logEconomyTx(
                $pdo,
                $userId,
                'division_up',
                "Recompensa de ascenso a {$joined}",
                $totalCoins,
                $totalShards,
                $totalPacks
            );
        }

        return [
            'promoted_to' => $promotedNames,
            'coins' => $totalCoins,
            'shards' => $totalShards,
            'packs' => $totalPacks,
        ];
    }

    public static function recordMissionProgressInTransaction(PDO $pdo, int $userId, string $metricKey, int $increment = 1): void
    {
        if ($userId <= 0 || $increment <= 0) {
            return;
        }
        $mStmt = $pdo->prepare("SELECT id, period_type, target_value FROM missions WHERE metric_key = :mk");
        $mStmt->execute([':mk' => $metricKey]);
        $missions = $mStmt->fetchAll(PDO::FETCH_ASSOC);
        if (empty($missions)) {
            return;
        }

        $upsert = $pdo->prepare("
            INSERT INTO user_missions (user_id, mission_id, period_key, progress, completed_at)
            VALUES (:uid, :mid, :pk, :inc, IF(:inc2 >= :tv, NOW(), NULL))
            ON DUPLICATE KEY UPDATE
                progress = LEAST(:tv2, progress + :inc3),
                completed_at = IF(completed_at IS NULL AND (progress + :inc4) >= :tv3, NOW(), completed_at)
        ");

        foreach ($missions as $m) {
            $tv = (int)$m['target_value'];
            $pKey = self::currentPeriodKey((string)$m['period_type']);
            $incCapped = min($tv, $increment);
            $upsert->execute([
                ':uid' => $userId,
                ':mid' => (int)$m['id'],
                ':pk' => $pKey,
                ':inc' => $incCapped,
                ':inc2' => $incCapped,
                ':tv' => $tv,
                ':tv2' => $tv,
                ':inc3' => $increment,
                ':inc4' => $increment,
                ':tv3' => $tv,
            ]);
        }
    }

    /**
     * Evalúa y otorga automáticamente nuevos Títulos y Logros/Medallas cumplidos por el jugador.
     */
    public static function evaluateAndUnlockAchievementsInTransaction(PDO $pdo, int $userId): array
    {
        if ($userId <= 0) {
            return [];
        }
        $uStmt = $pdo->prepare("
            SELECT peak_elo, casual_wins, ranked_wins, selected_title_id
            FROM users WHERE id = :id LIMIT 1
        ");
        $uStmt->execute([':id' => $userId]);
        $u = $uStmt->fetch(PDO::FETCH_ASSOC);
        if (!$u) {
            return [];
        }

        $totalWins = (int)$u['casual_wins'] + (int)$u['ranked_wins'];
        $peakElo = (int)$u['peak_elo'];

        // 1. Sincronizar títulos desbloqueados por mérito en user_titles (sin borrar los otorgados por Admin)
        $tRows = $pdo->query("SELECT id, is_default, min_elo, min_wins FROM titles")->fetchAll(PDO::FETCH_ASSOC);
        $insTitle = $pdo->prepare("INSERT IGNORE INTO user_titles (user_id, title_id) VALUES (:uid, :tid)");
        $unlockedTitleIds = [];
        foreach ($tRows as $t) {
            $tid = (int)$t['id'];
            $meets = ((int)$t['is_default'] === 1)
                || ($t['min_wins'] > 0 && $totalWins >= (int)$t['min_wins'])
                || ($t['min_elo'] > 0 && $peakElo >= (int)$t['min_elo']);
            if ($meets) {
                $insTitle->execute([':uid' => $userId, ':tid' => $tid]);
                $unlockedTitleIds[$tid] = true;
            }
        }

        // Si el jugador tenía equipado un título bloqueado del esquema anterior, restablecer al #1 por defecto
        $ownCheck = $pdo->prepare("SELECT title_id FROM user_titles WHERE user_id = :uid");
        $ownCheck->execute([':uid' => $userId]);
        $ownedMap = [];
        foreach ($ownCheck->fetchAll(PDO::FETCH_COLUMN) as $otid) {
            $ownedMap[(int)$otid] = true;
        }
        $curSelected = (int)($u['selected_title_id'] ?? 1);
        if (!isset($ownedMap[$curSelected])) {
            $defaultTitleId = !empty($ownedMap) ? (int)array_key_first($ownedMap) : 1;
            $pdo->prepare("UPDATE users SET selected_title_id = :tid WHERE id = :id")
                ->execute([':tid' => $defaultTitleId, ':id' => $userId]);
        }

        // 2. Calcular métricas actuales para Logros/Medallas
        $ucStmt = $pdo->prepare("
            SELECT COUNT(*) AS unique_cnt,
                   SUM(CASE WHEN unlocked_rarity IN ('SEC', 'SP') THEN 1 ELSE 0 END) AS high_foil_cnt
            FROM user_cards
            WHERE user_id = :uid AND quantity > 0
        ");
        $ucStmt->execute([':uid' => $userId]);
        $ucStats = $ucStmt->fetch(PDO::FETCH_ASSOC) ?: ['unique_cnt' => 0, 'high_foil_cnt' => 0];

        $pkStmt = $pdo->prepare("
            SELECT COUNT(*) FROM shop_transactions
            WHERE user_id = :uid AND tx_type IN ('buy_pack', 'redeem_free_pack')
        ");
        $pkStmt->execute([':uid' => $userId]);
        $packsOpened = (int)$pkStmt->fetchColumn();

        $metrics = [
            'total_wins' => $totalWins,
            'peak_elo' => $peakElo,
            'unique_cards' => (int)($ucStats['unique_cnt'] ?? 0),
            'high_foil' => (int)($ucStats['high_foil_cnt'] ?? 0),
            'packs_opened' => $packsOpened,
        ];

        $alreadyStmt = $pdo->prepare("SELECT achievement_id FROM user_achievements WHERE user_id = :uid");
        $alreadyStmt->execute([':uid' => $userId]);
        $already = [];
        foreach ($alreadyStmt->fetchAll(PDO::FETCH_COLUMN) as $aid) {
            $already[(int)$aid] = true;
        }

        $allAch = $pdo->query("SELECT * FROM achievements ORDER BY id ASC")->fetchAll(PDO::FETCH_ASSOC);
        $insAch = $pdo->prepare("INSERT IGNORE INTO user_achievements (user_id, achievement_id) VALUES (:uid, :aid)");

        $newlyUnlocked = [];
        $bonusCoins = 0;
        $bonusShards = 0;
        $bonusPacks = 0;

        foreach ($allAch as $ach) {
            $aid = (int)$ach['id'];
            if (isset($already[$aid])) {
                continue;
            }
            $mKey = (string)$ach['metric_key'];
            $curVal = $metrics[$mKey] ?? 0;
            if ($curVal >= (int)$ach['target_value']) {
                $insAch->execute([':uid' => $userId, ':aid' => $aid]);
                if ($insAch->rowCount() > 0) {
                    $c = (int)$ach['reward_coins'];
                    $s = (int)$ach['reward_shards'];
                    $p = (int)$ach['reward_packs'];
                    $bonusCoins += $c;
                    $bonusShards += $s;
                    $bonusPacks += $p;
                    $newlyUnlocked[] = [
                        'id' => $aid,
                        'name' => $ach['name'],
                        'icon' => $ach['icon'],
                        'medal_tier' => $ach['medal_tier'],
                        'reward_coins' => $c,
                        'reward_shards' => $s,
                        'reward_packs' => $p,
                    ];
                }
            }
        }

        if ($bonusCoins > 0 || $bonusShards > 0 || $bonusPacks > 0) {
            $pdo->prepare("
                UPDATE users
                SET coins = coins + :c,
                    dismantle_points = dismantle_points + :sh,
                    free_packs = free_packs + :pk
                WHERE id = :id
            ")->execute([
                ':c' => $bonusCoins,
                ':sh' => $bonusShards,
                ':pk' => $bonusPacks,
                ':id' => $userId,
            ]);
            $names = implode(', ', array_column($newlyUnlocked, 'name'));
            self::logEconomyTx($pdo, $userId, 'achievement', "Logro(s) obtenido(s): {$names}", $bonusCoins, $bonusShards, $bonusPacks);
        }

        return $newlyUnlocked;
    }

    public static function getUserProgressionOverview(int $userId): array
    {
        $pdo = Database::getConnection();
        $pdo->beginTransaction();
        try {
            self::evaluateAndUnlockAchievementsInTransaction($pdo, $userId);
            $pdo->commit();
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
        }

        $dailyKey = self::currentPeriodKey('daily');
        $weeklyKey = self::currentPeriodKey('weekly');

        $mStmt = $pdo->prepare("
            SELECT m.*, um.progress, um.completed_at, um.claimed_at
            FROM missions m
            LEFT JOIN user_missions um
              ON um.mission_id = m.id
             AND um.user_id = :uid
             AND um.period_key = IF(m.period_type = 'weekly', :wk, :dk)
            ORDER BY FIELD(m.period_type, 'daily', 'weekly'), m.id ASC
        ");
        $mStmt->execute([':uid' => $userId, ':wk' => $weeklyKey, ':dk' => $dailyKey]);

        $missionsOut = [];
        $unclaimedCount = 0;
        foreach ($mStmt->fetchAll(PDO::FETCH_ASSOC) as $r) {
            $prog = (int)($r['progress'] ?? 0);
            $target = (int)$r['target_value'];
            $completed = ($prog >= $target) || !empty($r['completed_at']);
            $claimed = !empty($r['claimed_at']);
            if ($completed && !$claimed) {
                $unclaimedCount++;
            }
            $missionsOut[] = [
                'id' => (int)$r['id'],
                'code' => $r['code'],
                'period_type' => $r['period_type'],
                'name' => $r['name'],
                'description' => $r['description'],
                'progress' => min($target, $prog),
                'target_value' => $target,
                'completed' => $completed,
                'claimed' => $claimed,
                'reward_coins' => (int)$r['reward_coins'],
                'reward_shards' => (int)$r['reward_shards'],
                'reward_packs' => (int)$r['reward_packs'],
            ];
        }

        // Métricas actuales para mostrar barras de progreso también en logros pendientes
        $uStmt = $pdo->prepare("SELECT peak_elo, casual_wins, ranked_wins, highest_tier_idx FROM users WHERE id = :id");
        $uStmt->execute([':id' => $userId]);
        $u = $uStmt->fetch(PDO::FETCH_ASSOC) ?: ['peak_elo' => 1000, 'casual_wins' => 0, 'ranked_wins' => 0, 'highest_tier_idx' => 1];

        $ucStmt = $pdo->prepare("
            SELECT COUNT(*) AS unique_cnt,
                   SUM(CASE WHEN unlocked_rarity IN ('SEC', 'SP') THEN 1 ELSE 0 END) AS high_foil_cnt
            FROM user_cards WHERE user_id = :uid AND quantity > 0
        ");
        $ucStmt->execute([':uid' => $userId]);
        $ucStats = $ucStmt->fetch(PDO::FETCH_ASSOC) ?: ['unique_cnt' => 0, 'high_foil_cnt' => 0];

        $pkStmt = $pdo->prepare("SELECT COUNT(*) FROM shop_transactions WHERE user_id = :uid AND tx_type IN ('buy_pack', 'redeem_free_pack')");
        $pkStmt->execute([':uid' => $userId]);
        $packsOpened = (int)$pkStmt->fetchColumn();

        $metrics = [
            'total_wins' => (int)$u['casual_wins'] + (int)$u['ranked_wins'],
            'peak_elo' => (int)$u['peak_elo'],
            'unique_cards' => (int)($ucStats['unique_cnt'] ?? 0),
            'high_foil' => (int)($ucStats['high_foil_cnt'] ?? 0),
            'packs_opened' => $packsOpened,
        ];

        $aStmt = $pdo->prepare("
            SELECT a.*, ua.unlocked_at
            FROM achievements a
            LEFT JOIN user_achievements ua ON ua.achievement_id = a.id AND ua.user_id = :uid
            ORDER BY a.id ASC
        ");
        $aStmt->execute([':uid' => $userId]);
        $achievementsOut = [];
        foreach ($aStmt->fetchAll(PDO::FETCH_ASSOC) as $a) {
            $target = (int)$a['target_value'];
            $cur = $metrics[(string)$a['metric_key']] ?? 0;
            $achievementsOut[] = [
                'id' => (int)$a['id'],
                'code' => $a['code'],
                'name' => $a['name'],
                'description' => $a['description'],
                'category' => $a['category'],
                'medal_tier' => $a['medal_tier'],
                'icon' => $a['icon'],
                'current_value' => min($target, $cur),
                'target_value' => $target,
                'unlocked' => !empty($a['unlocked_at']),
                'unlocked_at' => $a['unlocked_at'],
                'reward_coins' => (int)$a['reward_coins'],
                'reward_shards' => (int)$a['reward_shards'],
                'reward_packs' => (int)$a['reward_packs'],
            ];
        }

        $divMilestones = [];
        $highestIdx = (int)($u['highest_tier_idx'] ?? 1);
        foreach (self::DIVISION_REWARDS as $idx => $rw) {
            $divMilestones[] = [
                'tier_idx' => $idx,
                'name' => $rw['name'],
                'min_elo' => $rw['min_elo'],
                'coins' => $rw['coins'],
                'shards' => $rw['shards'],
                'packs' => $rw['packs'],
                'claimed' => ($highestIdx >= $idx),
            ];
        }

        return [
            'ok' => true,
            'unclaimed_missions' => $unclaimedCount,
            'missions' => $missionsOut,
            'achievements' => $achievementsOut,
            'division_milestones' => $divMilestones,
        ];
    }

    public static function claimMissionReward(int $userId, int $missionId): array
    {
        $pdo = Database::getConnection();
        $pdo->beginTransaction();
        try {
            $mStmt = $pdo->prepare("SELECT * FROM missions WHERE id = :id LIMIT 1");
            $mStmt->execute([':id' => $missionId]);
            $mission = $mStmt->fetch(PDO::FETCH_ASSOC);
            if (!$mission) {
                throw new RuntimeException('Misión no encontrada.');
            }

            $pKey = self::currentPeriodKey((string)$mission['period_type']);
            $umStmt = $pdo->prepare("
                SELECT * FROM user_missions
                WHERE user_id = :uid AND mission_id = :mid AND period_key = :pk
                LIMIT 1
                FOR UPDATE
            ");
            $umStmt->execute([':uid' => $userId, ':mid' => $missionId, ':pk' => $pKey]);
            $um = $umStmt->fetch(PDO::FETCH_ASSOC);

            if (!$um || ((int)$um['progress'] < (int)$mission['target_value'] && empty($um['completed_at']))) {
                throw new RuntimeException('Aún no has completado los requisitos de esta misión.');
            }
            if (!empty($um['claimed_at'])) {
                throw new RuntimeException('Ya reclamaste la recompensa de esta misión.');
            }

            $pdo->prepare("
                UPDATE user_missions
                SET claimed_at = NOW()
                WHERE user_id = :uid AND mission_id = :mid AND period_key = :pk
            ")->execute([':uid' => $userId, ':mid' => $missionId, ':pk' => $pKey]);

            $coins = (int)$mission['reward_coins'];
            $shards = (int)$mission['reward_shards'];
            $packs = (int)$mission['reward_packs'];

            $pdo->prepare("
                UPDATE users
                SET coins = coins + :c,
                    dismantle_points = dismantle_points + :sh,
                    free_packs = free_packs + :pk
                WHERE id = :id
            ")->execute([
                ':c' => $coins,
                ':sh' => $shards,
                ':pk' => $packs,
                ':id' => $userId,
            ]);

            self::logEconomyTx($pdo, $userId, 'mission_claim', "Misión completada: {$mission['name']}", $coins, $shards, $packs);
            $pdo->commit();

            return [
                'ok' => true,
                'reward' => ['coins' => $coins, 'shards' => $shards, 'packs' => $packs],
                'user' => AuthService::getSessionUser($userId),
                'overview' => self::getUserProgressionOverview($userId),
            ];
        } catch (RuntimeException $re) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            return ['ok' => false, 'error' => $re->getMessage()];
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            error_log('[ClaimMission Error] ' . $e->getMessage());
            return ['ok' => false, 'error' => 'Error al reclamar la misión.'];
        }
    }
}
