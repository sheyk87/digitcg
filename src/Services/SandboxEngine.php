<?php
declare(strict_types=1);

namespace DigiTCG\Services;

use DigiTCG\Core\Database;
use DigiTCG\Core\Security;
use PDO;
use RuntimeException;

final class SandboxEngine
{
    public const ALLOWED_STACK_BADGES = [
        'BLOCKER', 'REBOOT', 'BARRIER', 'DECOY', 'ARMOR_PURGE', 'EVADE',
        'FORTITUDE', 'SCAPEGOAT', 'ICECLAD', 'IMMUNE',
        'PIERCING', 'JAMMING', 'RAID', 'RUSH', 'BLITZ', 'ALLIANCE',
        'COLLISION', 'VORTEX', 'OVERCLOCK', 'RETALIATION', 'PROGRESS',
        'NO_ATTACK', 'NO_BLOCK', 'STUN', 'NO_EVO', 'DP_PROTECT',
        'ACE', 'DELAY', 'SAVE', 'LINK',
    ];

    private static ?array $turnRulesCache = null;

    public static function invalidateRulesCache(): void
    {
        self::$turnRulesCache = null;
    }

    private static function formatMmSs(int $sec): string
    {
        $s = max(0, $sec);
        return sprintf('%02d:%02d', intdiv($s, 60), $s % 60);
    }

    public static function getAllTurnRules(PDO $pdo): array
    {
        if (self::$turnRulesCache !== null) {
            return self::$turnRulesCache;
        }
        $defSec = max(30, min(3600, (int)($GLOBALS['DIGITCG_CONFIG']['game']['turn_timeout_seconds'] ?? 300)));
        $defAct = (($GLOBALS['DIGITCG_CONFIG']['game']['turn_timeout_action'] ?? 'pass_turn') === 'concede') ? 'concede' : 'pass_turn';

        $rules = [
            'private' => ['turn_seconds' => $defSec, 'timeout_action' => $defAct],
            'casual'  => ['turn_seconds' => $defSec, 'timeout_action' => $defAct],
            'ranked'  => ['turn_seconds' => $defSec, 'timeout_action' => $defAct],
        ];

        try {
            $stmt = $pdo->query("
                SELECT setting_key, setting_value
                FROM system_settings
                WHERE setting_key IN (
                    'turn_seconds_private', 'turn_action_private',
                    'turn_seconds_casual', 'turn_action_casual',
                    'turn_seconds_ranked', 'turn_action_ranked'
                )
            ");
            foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $r) {
                $k = (string)$r['setting_key'];
                $v = (string)$r['setting_value'];
                foreach (['private', 'casual', 'ranked'] as $m) {
                    if ($k === "turn_seconds_{$m}") {
                        $rules[$m]['turn_seconds'] = max(30, min(3600, (int)$v));
                    } elseif ($k === "turn_action_{$m}") {
                        $rules[$m]['timeout_action'] = ($v === 'concede') ? 'concede' : 'pass_turn';
                    }
                }
            }
        } catch (\Throwable $_) {
            // Fallback seguro si system_settings aún no se migró
        }

        self::$turnRulesCache = $rules;
        return $rules;
    }

    public static function getTurnRulesForMode(PDO $pdo, string $matchType): array
    {
        $all = self::getAllTurnRules($pdo);
        return $all[$matchType] ?? $all['casual'];
    }

    public static function cryptoShuffle(array &$items): void
    {
        if (count($items) > 1) {
            $items = Security::randomizer()->shuffleArray($items);
        }
    }

    private static function buildDeckInstances(PDO $pdo, int $deckId, int $ownerSlot, int &$seq): array
    {
        $stmt = $pdo->prepare("
            SELECT dc.card_number, dc.deck_zone, dc.quantity, c.type, c.name
            FROM deck_cards dc
            INNER JOIN cards c ON c.card_number = dc.card_number
            WHERE dc.deck_id = :did
        ");
        $stmt->execute([':did' => $deckId]);

        $cardsMap = [];
        $mainIds = [];
        $eggIds = [];

        foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $qty = max(1, (int)$row['quantity']);
            $isEgg = ($row['deck_zone'] === 'egg' || $row['type'] === 'Digi-Egg');
            for ($k = 0; $k < $qty; $k++) {
                $seq++;
                $instId = 'i_' . $seq;
                $cardsMap[$instId] = [
                    'id' => $instId,
                    'owner' => $ownerSlot,
                    'card_number' => (string)$row['card_number'],
                    'name' => (string)$row['name'],
                    'is_egg' => $isEgg,
                    'is_token' => false,
                    'token_data' => null,
                ];
                if ($isEgg) {
                    $eggIds[] = $instId;
                } else {
                    $mainIds[] = $instId;
                }
            }
        }

        self::cryptoShuffle($mainIds);
        self::cryptoShuffle($eggIds);

        return [$cardsMap, $mainIds, $eggIds];
    }

    private static function buildInitialState(PDO $pdo, int $p1Id, int $deck1Id, int $p2Id, int $deck2Id): array
    {
        $seq = 0;
        [$cards1, $main1, $egg1] = self::buildDeckInstances($pdo, $deck1Id, 1, $seq);
        [$cards2, $main2, $egg2] = self::buildDeckInstances($pdo, $deck2Id, 2, $seq);

        if (count($main1) < 50 || count($main2) < 50) {
            throw new RuntimeException('Uno de los mazos no contiene las 50 cartas reglamentarias.');
        }

        $cards = array_merge($cards1, $cards2);

        $hand1 = [];
        foreach (array_splice($main1, 0, 5) as $id) {
            $hand1[] = ['id' => $id, 'revealed' => false];
        }
        $hand2 = [];
        foreach (array_splice($main2, 0, 5) as $id) {
            $hand2[] = ['id' => $id, 'revealed' => false];
        }

        $firstPlayer = Security::randomizer()->getInt(1, 2);

        return [
            'match_started_ts' => time(),
            'memory' => 0, // +N = lado P1, -N = lado P2
            'turn_player' => $firstPlayer,
            'turn_number' => 1,
            'phase' => 'setup',
            'combat' => null,
            'result_proposal' => null,
            'global_effects' => [],
            'target_ping' => null,
            'next_stack_seq' => 1,
            'next_token_seq' => 1,
            'last_action_highlight' => null,
            'cards' => $cards,
            'players' => [
                1 => [
                    'user_id' => $p1Id,
                    'ready' => false,
                    'mulligan_used' => false,
                    'deck' => $main1,
                    'egg_deck' => $egg1,
                    'hand' => $hand1,
                    'security' => [],
                    'trash' => [],
                    'revealed' => [],
                    'breeding' => null,
                    'battle' => [],
                ],
                2 => [
                    'user_id' => $p2Id,
                    'ready' => false,
                    'mulligan_used' => false,
                    'deck' => $main2,
                    'egg_deck' => $egg2,
                    'hand' => $hand2,
                    'security' => [],
                    'trash' => [],
                    'revealed' => [],
                    'breeding' => null,
                    'battle' => [],
                ],
            ],
        ];
    }

    public static function createActiveMatchInTransaction(
        PDO $pdo,
        string $matchType,
        int $p1Id,
        int $deck1Id,
        int $p2Id,
        int $deck2Id
    ): int {
        $state = self::buildInitialState($pdo, $p1Id, $deck1Id, $p2Id, $deck2Id);
        $now = time();
        $timeout = self::getTurnRulesForMode($pdo, $matchType)['turn_seconds'];
        $deadline = $now + $timeout;

        $eloStmt = $pdo->prepare("SELECT id, username, elo_rating FROM users WHERE id IN (:u1, :u2)");
        $eloStmt->execute([':u1' => $p1Id, ':u2' => $p2Id]);
        $uMap = [];
        foreach ($eloStmt->fetchAll(PDO::FETCH_ASSOC) as $u) {
            $uMap[(int)$u['id']] = $u;
        }

        $ins = $pdo->prepare("
            INSERT INTO matches (
                match_type, status, player1_id, player2_id, deck1_id, deck2_id,
                turn_player, turn_number, phase, turn_started_at, turn_deadline_at,
                p1_last_ping, p2_last_ping, elo_before_p1, elo_before_p2,
                started_at, state_version, state_json
            ) VALUES (
                :mt, 'active', :p1, :p2, :d1, :d2,
                :tp, 1, 'setup', :ts, :td,
                :now1, :now2, :elo1, :elo2,
                NOW(), 1, :sjson
            )
        ");
        $ins->execute([
            ':mt' => $matchType,
            ':p1' => $p1Id,
            ':p2' => $p2Id,
            ':d1' => $deck1Id,
            ':d2' => $deck2Id,
            ':tp' => $state['turn_player'],
            ':ts' => $now,
            ':td' => $deadline,
            ':now1' => $now,
            ':now2' => $now,
            ':elo1' => (int)($uMap[$p1Id]['elo_rating'] ?? 1000),
            ':elo2' => (int)($uMap[$p2Id]['elo_rating'] ?? 1000),
            ':sjson' => json_encode($state, JSON_UNESCAPED_UNICODE),
        ]);

        $matchId = (int)$pdo->lastInsertId();
        $firstUsername = $uMap[$state['turn_player'] === 1 ? $p1Id : $p2Id]['username'] ?? ('Jugador ' . $state['turn_player']);
        self::insertEvent($pdo, $matchId, 0, 'match_start', "¡Duelo iniciado! El sorteo asigna el Turno 1 a {$firstUsername}. Revisen su mano inicial (Conservar o Mulligan).");

        return $matchId;
    }

    public static function activateWaitingRoomInTransaction(
        PDO $pdo,
        int $matchId,
        int $p1Id,
        int $deck1Id,
        int $p2Id,
        int $deck2Id
    ): void {
        $state = self::buildInitialState($pdo, $p1Id, $deck1Id, $p2Id, $deck2Id);
        $now = time();
        $timeout = self::getTurnRulesForMode($pdo, 'private')['turn_seconds'];
        $deadline = $now + $timeout;

        $eloStmt = $pdo->prepare("SELECT id, username, elo_rating FROM users WHERE id IN (:u1, :u2)");
        $eloStmt->execute([':u1' => $p1Id, ':u2' => $p2Id]);
        $uMap = [];
        foreach ($eloStmt->fetchAll(PDO::FETCH_ASSOC) as $u) {
            $uMap[(int)$u['id']] = $u;
        }

        $upd = $pdo->prepare("
            UPDATE matches
            SET status = 'active',
                player2_id = :p2,
                deck2_id = :d2,
                turn_player = :tp,
                turn_number = 1,
                phase = 'setup',
                turn_started_at = :ts,
                turn_deadline_at = :td,
                p1_last_ping = :now1,
                p2_last_ping = :now2,
                elo_before_p1 = :elo1,
                elo_before_p2 = :elo2,
                started_at = NOW(),
                state_version = 1,
                state_json = :sjson
            WHERE id = :id
        ");
        $upd->execute([
            ':p2' => $p2Id,
            ':d2' => $deck2Id,
            ':tp' => $state['turn_player'],
            ':ts' => $now,
            ':td' => $deadline,
            ':now1' => $now,
            ':now2' => $now,
            ':elo1' => (int)($uMap[$p1Id]['elo_rating'] ?? 1000),
            ':elo2' => (int)($uMap[$p2Id]['elo_rating'] ?? 1000),
            ':sjson' => json_encode($state, JSON_UNESCAPED_UNICODE),
            ':id' => $matchId,
        ]);

        $firstUsername = $uMap[$state['turn_player'] === 1 ? $p1Id : $p2Id]['username'] ?? ('Jugador ' . $state['turn_player']);
        self::insertEvent($pdo, $matchId, 0, 'match_start', "¡Sala privada completa! El sorteo asigna el Turno 1 a {$firstUsername}. Revisen su mano inicial.");
    }

    private static function insertEvent(PDO $pdo, int $matchId, int $actorSlot, string $type, string $message, ?array $payload = null): int
    {
        $stmt = $pdo->prepare("
            INSERT INTO match_events (match_id, actor_slot, event_type, message, payload_json)
            VALUES (:mid, :slot, :type, :msg, :pjson)
        ");
        $stmt->execute([
            ':mid' => $matchId,
            ':slot' => $actorSlot,
            ':type' => $type,
            ':msg' => mb_substr($message, 0, 390),
            ':pjson' => $payload ? json_encode($payload, JSON_UNESCAPED_UNICODE) : null,
        ]);
        return (int)$pdo->lastInsertId();
    }

    private static function getReconnectLimitSeconds(): int
    {
        return max(30, (int)($GLOBALS['DIGITCG_CONFIG']['game']['reconnect_timeout_seconds'] ?? 120));
    }

    private static function getStalePingSeconds(): int
    {
        return max(12, (int)($GLOBALS['DIGITCG_CONFIG']['game']['ping_stale_seconds'] ?? 35));
    }

    private static function resetTurnTimer(PDO $pdo, array &$matchRow): int
    {
        $now = time();
        $timeout = self::getTurnRulesForMode($pdo, (string)($matchRow['match_type'] ?? 'casual'))['turn_seconds'];
        $matchRow['turn_started_at'] = $now;
        $matchRow['turn_deadline_at'] = $now + $timeout;
        return $timeout;
    }

    private static function markPlayerDisconnectedInTransaction(
        PDO $pdo,
        array &$matchRow,
        array &$state,
        int $slot,
        array $playersMeta,
        string $cause = 'disconnect',
        ?int $customSinceTs = null
    ): bool {
        if ($matchRow['status'] !== 'active' || !in_array($slot, [1, 2], true)) {
            return false;
        }
        $discCol = ($slot === 1) ? 'p1_disconnected_at' : 'p2_disconnected_at';
        if ((int)($matchRow[$discCol] ?? 0) > 0) {
            return false;
        }

        $now = time();
        $since = $customSinceTs !== null ? min($now, max(1, $customSinceTs)) : $now;
        $recLimit = self::getReconnectLimitSeconds();

        $maxTurnSec = self::getTurnRulesForMode($pdo, (string)($matchRow['match_type'] ?? 'casual'))['turn_seconds'];
        if (!isset($state['paused_turn_remaining'])) {
            $remTurn = max(20, min($maxTurnSec, (int)$matchRow['turn_deadline_at'] - $now));
            $state['paused_turn_remaining'] = $remTurn;
        }

        $matchRow[$discCol] = $since;
        $matchRow['turn_deadline_at'] = max((int)$matchRow['turn_deadline_at'], $since + $recLimit + 5);
        $matchRow['state_version'] = (int)$matchRow['state_version'] + 1;

        $upd = $pdo->prepare("
            UPDATE matches
            SET $discCol = :since,
                turn_deadline_at = :td,
                state_version = :sv,
                state_json = :sjson
            WHERE id = :id
        ");
        $upd->execute([
            ':since' => $since,
            ':td' => $matchRow['turn_deadline_at'],
            ':sv' => $matchRow['state_version'],
            ':sjson' => json_encode($state, JSON_UNESCAPED_UNICODE),
            ':id' => (int)$matchRow['id'],
        ]);

        $pName = $playersMeta[$slot]['username'] ?? ('Jugador ' . $slot);
        $msg = $cause === 'tab_leave'
            ? "⚠️ {$pName} abandonó la sala o cerró el navegador. Dispone de 02:00 minutos para reconectarse (su rival puede salir sin penalización)."
            : "⚠️ Se perdió la conexión con {$pName}. Dispone de 02:00 minutos para reconectarse (su rival puede salir sin penalización).";
        self::insertEvent($pdo, (int)$matchRow['id'], $slot, 'player_disconnected', $msg);
        return true;
    }

    private static function clearPlayerDisconnectedInTransaction(
        PDO $pdo,
        array &$matchRow,
        array &$state,
        int $slot,
        array $playersMeta
    ): bool {
        if ($matchRow['status'] !== 'active' || !in_array($slot, [1, 2], true)) {
            return false;
        }
        $discCol = ($slot === 1) ? 'p1_disconnected_at' : 'p2_disconnected_at';
        $pingCol = ($slot === 1) ? 'p1_last_ping' : 'p2_last_ping';
        $otherDiscCol = ($slot === 1) ? 'p2_disconnected_at' : 'p1_disconnected_at';

        if ((int)($matchRow[$discCol] ?? 0) === 0) {
            return false;
        }

        $now = time();
        $matchRow[$discCol] = 0;
        $matchRow[$pingCol] = $now;

        if ((int)($matchRow[$otherDiscCol] ?? 0) === 0) {
            $maxTurnSec = self::getTurnRulesForMode($pdo, (string)($matchRow['match_type'] ?? 'casual'))['turn_seconds'];
            $restoredRem = isset($state['paused_turn_remaining'])
                ? max(20, min($maxTurnSec, (int)$state['paused_turn_remaining']))
                : $maxTurnSec;
            unset($state['paused_turn_remaining']);
            $matchRow['turn_deadline_at'] = $now + $restoredRem;
        }

        $matchRow['state_version'] = (int)$matchRow['state_version'] + 1;

        $upd = $pdo->prepare("
            UPDATE matches
            SET $discCol = 0,
                $pingCol = :now,
                turn_deadline_at = :td,
                state_version = :sv,
                state_json = :sjson
            WHERE id = :id
        ");
        $upd->execute([
            ':now' => $now,
            ':td' => (int)$matchRow['turn_deadline_at'],
            ':sv' => $matchRow['state_version'],
            ':sjson' => json_encode($state, JSON_UNESCAPED_UNICODE),
            ':id' => (int)$matchRow['id'],
        ]);

        $pName = $playersMeta[$slot]['username'] ?? ('Jugador ' . $slot);
        self::insertEvent($pdo, (int)$matchRow['id'], $slot, 'player_reconnected', "✅ {$pName} volvió a conectarse a la sala. ¡La partida continúa!");
        return true;
    }

    private static function applyAbandonPenaltyInTransaction(PDO $pdo, int $leaverUserId, string $matchType): void
    {
        if (!in_array($matchType, ['casual', 'ranked'], true) || $leaverUserId <= 0) {
            return;
        }

        $sStmt = $pdo->prepare("SELECT abandon_streak, ranked_banned_until FROM users WHERE id = :id FOR UPDATE");
        $sStmt->execute([':id' => $leaverUserId]);
        $uRow = $sStmt->fetch(PDO::FETCH_ASSOC);
        $nextStreak = ((int)($uRow['abandon_streak'] ?? 0)) + 1;

        $banMinutes = 0;
        if ($nextStreak === 2) {
            $banMinutes = 30; // 2 abandonos: 30 min sin Ranked
        } elseif ($nextStreak === 3) {
            $banMinutes = 120; // 3 abandonos: 2 horas sin Ranked
        } elseif ($nextStreak >= 4) {
            $banMinutes = 1440; // 4+ abandonos: 24 horas (y con 5+ bloqueo hasta rehabilitarse en Casual)
        }

        if ($banMinutes > 0) {
            $now = time();
            $prevBanTs = !empty($uRow['ranked_banned_until']) ? (int)strtotime((string)$uRow['ranked_banned_until']) : 0;
            $baseTs = max($now, $prevBanTs);
            $bannedUntilStr = date('Y-m-d H:i:s', $baseTs + ($banMinutes * 60));

            $pdo->prepare("
                UPDATE users
                SET abandon_count = abandon_count + 1,
                    abandon_streak = :st,
                    clean_games_streak = 0,
                    ranked_banned_until = :bu
                WHERE id = :id
            ")->execute([':st' => $nextStreak, ':bu' => $bannedUntilStr, ':id' => $leaverUserId]);
        } else {
            $pdo->prepare("
                UPDATE users
                SET abandon_count = abandon_count + 1,
                    abandon_streak = :st,
                    clean_games_streak = 0
                WHERE id = :id
            ")->execute([':st' => $nextStreak, ':id' => $leaverUserId]);
        }
    }

    private static function recordCleanCompletionInTransaction(
        PDO $pdo,
        int $userId,
        string $matchType,
        int $durationSec,
        int $turnNumber
    ): void {
        if (!in_array($matchType, ['casual', 'ranked'], true) || $userId <= 0) {
            return;
        }
        if ($durationSec < 45 && $turnNumber < 2) {
            return;
        }

        $uStmt = $pdo->prepare("SELECT abandon_streak, clean_games_streak FROM users WHERE id = :id FOR UPDATE");
        $uStmt->execute([':id' => $userId]);
        $uRow = $uStmt->fetch(PDO::FETCH_ASSOC);
        if (!$uRow || (int)$uRow['abandon_streak'] <= 0) {
            return;
        }

        $nextClean = ((int)$uRow['clean_games_streak']) + 1;
        $nextStreak = (int)$uRow['abandon_streak'];
        if ($nextClean >= 3) {
            $nextStreak = max(0, $nextStreak - 1);
            $nextClean = 0;
        }
        $pdo->prepare("UPDATE users SET abandon_streak = :st, clean_games_streak = :cg WHERE id = :id")
            ->execute([':st' => $nextStreak, ':cg' => $nextClean, ':id' => $userId]);
    }

    public static function reconcileUserActiveMatches(int $userId): void
    {
        $pdo = Database::getConnection();
        $stmt = $pdo->prepare("
            SELECT id, status, turn_deadline_at, p1_last_ping, p2_last_ping, p1_disconnected_at, p2_disconnected_at
            FROM matches
            WHERE (player1_id = :u1 OR player2_id = :u2)
              AND status = 'active'
        ");
        $stmt->execute([':u1' => $userId, ':u2' => $userId]);
        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
        if (empty($rows)) {
            return;
        }

        $now = time();
        $staleSec = self::getStalePingSeconds();
        $recLimit = self::getReconnectLimitSeconds();

        foreach ($rows as $r) {
            $p1Disc = (int)$r['p1_disconnected_at'];
            $p2Disc = (int)$r['p2_disconnected_at'];
            $p1Stale = ($p1Disc === 0 && (int)$r['p1_last_ping'] > 0 && ($now - (int)$r['p1_last_ping']) >= $staleSec);
            $p2Stale = ($p2Disc === 0 && (int)$r['p2_last_ping'] > 0 && ($now - (int)$r['p2_last_ping']) >= $staleSec);
            $p1Exp = ($p1Disc > 0 && $now > ($p1Disc + $recLimit));
            $p2Exp = ($p2Disc > 0 && $now > ($p2Disc + $recLimit));
            $turnExp = ((int)$r['turn_deadline_at'] > 0 && $now >= (int)$r['turn_deadline_at']);

            if (!$p1Stale && !$p2Stale && !$p1Exp && !$p2Exp && !$turnExp) {
                continue;
            }

            $pdo->beginTransaction();
            try {
                $mStmt = $pdo->prepare("SELECT * FROM matches WHERE id = :id LIMIT 1 FOR UPDATE");
                $mStmt->execute([':id' => (int)$r['id']]);
                $matchRow = $mStmt->fetch(PDO::FETCH_ASSOC);
                if ($matchRow && $matchRow['status'] === 'active') {
                    $playersMeta = self::loadPlayersMeta($pdo, (int)$matchRow['player1_id'], $matchRow['player2_id'] ? (int)$matchRow['player2_id'] : null);
                    $state = json_decode((string)$matchRow['state_json'], true) ?: [];
                    self::checkAndApplyTimeoutInTransaction($pdo, $matchRow, $state, $playersMeta);
                }
                $pdo->commit();
            } catch (\Throwable $e) {
                if ($pdo->inTransaction()) {
                    $pdo->rollBack();
                }
                error_log('[ReconcileMatch Error] ' . $e->getMessage());
            }
        }
    }

    public static function notifyDisconnect(int $matchId, int $userId, string $cause = 'tab_leave'): array
    {
        $pdo = Database::getConnection();
        $pdo->beginTransaction();
        try {
            $stmt = $pdo->prepare("SELECT * FROM matches WHERE id = :id LIMIT 1 FOR UPDATE");
            $stmt->execute([':id' => $matchId]);
            $matchRow = $stmt->fetch(PDO::FETCH_ASSOC);
            if (!$matchRow) {
                $pdo->rollBack();
                return ['ok' => false, 'error' => 'Partida no encontrada.', 'status' => 404];
            }

            $slot = self::resolveViewerSlot($matchRow, $userId);
            if ($slot === 0) {
                $pdo->rollBack();
                return ['ok' => false, 'error' => 'No perteneces a esta partida.', 'status' => 403];
            }

            if ($matchRow['status'] === 'waiting' && $slot === 1) {
                $pdo->prepare("UPDATE matches SET status = 'cancelled', ended_at = NOW() WHERE id = :id")->execute([':id' => $matchId]);
                $pdo->commit();
                return ['ok' => true, 'cancelled_waiting' => true];
            }

            if ($matchRow['status'] === 'active') {
                $playersMeta = self::loadPlayersMeta($pdo, (int)$matchRow['player1_id'], $matchRow['player2_id'] ? (int)$matchRow['player2_id'] : null);
                $state = json_decode((string)$matchRow['state_json'], true) ?: [];
                self::markPlayerDisconnectedInTransaction($pdo, $matchRow, $state, $slot, $playersMeta, $cause === 'tab_leave' ? 'tab_leave' : 'disconnect');
            }

            $pdo->commit();
            return ['ok' => true];
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            error_log('[NotifyDisconnect Error] ' . $e->getMessage());
            return ['ok' => false, 'error' => 'Error registrando desconexión.'];
        }
    }

    private static function checkAndApplyTimeoutInTransaction(PDO $pdo, array &$matchRow, array &$state, array $playersMeta): bool
    {
        if ($matchRow['status'] !== 'active') {
            return false;
        }
        $now = time();
        $staleSec = self::getStalePingSeconds();
        $recLimit = self::getReconnectLimitSeconds();

        // 1. Detectar desconexiones silenciosas por falta de pulso (cierre abrupto / caída de red)
        foreach ([1, 2] as $slot) {
            $discCol = ($slot === 1) ? 'p1_disconnected_at' : 'p2_disconnected_at';
            $pingCol = ($slot === 1) ? 'p1_last_ping' : 'p2_last_ping';
            $discAt = (int)($matchRow[$discCol] ?? 0);
            $lastPing = (int)($matchRow[$pingCol] ?? 0);
            if ($discAt === 0 && $lastPing > 0 && ($now - $lastPing) >= $staleSec) {
                self::markPlayerDisconnectedInTransaction($pdo, $matchRow, $state, $slot, $playersMeta, 'disconnect', $lastPing);
            }
        }

        // 2. Evaluar vencimiento del límite de 2 minutos (120s) de reconexión
        $p1Disc = (int)($matchRow['p1_disconnected_at'] ?? 0);
        $p2Disc = (int)($matchRow['p2_disconnected_at'] ?? 0);
        $p1Exp = ($p1Disc > 0 && $now > ($p1Disc + $recLimit));
        $p2Exp = ($p2Disc > 0 && $now > ($p2Disc + $recLimit));

        if ($p1Exp && $p2Exp) {
            if (abs($p1Disc - $p2Disc) > 10) {
                $winnerSlot = ($p1Disc < $p2Disc) ? 2 : 1;
                self::finalizeMatchInTransaction($pdo, $matchRow, $state, $winnerSlot, false, 'abandon_disconnect', $playersMeta);
            } else {
                self::finalizeMatchInTransaction($pdo, $matchRow, $state, null, true, 'double_disconnect', $playersMeta);
            }
            return true;
        }
        if ($p1Exp) {
            self::finalizeMatchInTransaction($pdo, $matchRow, $state, 2, false, 'abandon_disconnect', $playersMeta);
            return true;
        }
        if ($p2Exp) {
            self::finalizeMatchInTransaction($pdo, $matchRow, $state, 1, false, 'abandon_disconnect', $playersMeta);
            return true;
        }

        // Mientras un jugador esté dentro de su ventana activa de reconexión (<= 2:00), el reloj de turno permanece en pausa
        if ($p1Disc > 0 || $p2Disc > 0) {
            return false;
        }

        // 3. Evaluar reloj de turno / preparación según la configuración del modo (Privada / Casual / Ranked)
        $deadline = (int)$matchRow['turn_deadline_at'];
        if ($deadline <= 0 || $now < $deadline) {
            return false;
        }

        $modeRules = self::getTurnRulesForMode($pdo, (string)($matchRow['match_type'] ?? 'casual'));
        $turnLimitSec = $modeRules['turn_seconds'];
        $timeoutAction = $modeRules['timeout_action'];
        $fmtLimit = self::formatMmSs($turnLimitSec);

        if ($timeoutAction === 'concede') {
            if ($state['phase'] === 'setup') {
                $r1 = (bool)$state['players'][1]['ready'];
                $r2 = (bool)$state['players'][2]['ready'];
                if ($r1 && !$r2) {
                    self::finalizeMatchInTransaction($pdo, $matchRow, $state, 1, false, 'timeout_setup', $playersMeta);
                } elseif ($r2 && !$r1) {
                    self::finalizeMatchInTransaction($pdo, $matchRow, $state, 2, false, 'timeout_setup', $playersMeta);
                } else {
                    self::finalizeMatchInTransaction($pdo, $matchRow, $state, null, true, 'timeout_setup', $playersMeta);
                }
                return true;
            }

            $activeSlot = (int)$state['turn_player'];
            $winnerSlot = ($activeSlot === 1) ? 2 : 1;
            self::finalizeMatchInTransaction($pdo, $matchRow, $state, $winnerSlot, false, 'timeout_turn', $playersMeta);
            return true;
        }

        // Acción 'pass_turn': si se acaba el tiempo, NO concede la victoria; avanza preparación o pasa el turno al rival
        if ($state['phase'] === 'setup') {
            foreach ([1, 2] as $s) {
                if (empty($state['players'][$s]['ready'])) {
                    foreach (array_splice($state['players'][$s]['deck'], 0, 5) as $sid) {
                        $state['players'][$s]['security'][] = ['id' => $sid, 'face_up' => false];
                    }
                    $state['players'][$s]['ready'] = true;
                }
            }
            $state['phase'] = 'breeding';
            $matchRow['phase'] = 'breeding';
            self::resetTurnTimer($pdo, $matchRow);
            $matchRow['state_version'] = (int)$matchRow['state_version'] + 1;

            $upd = $pdo->prepare("
                UPDATE matches
                SET phase = :ph,
                    turn_started_at = :ts,
                    turn_deadline_at = :td,
                    state_version = :sv,
                    state_json = :sjson
                WHERE id = :id
            ");
            $upd->execute([
                ':ph' => $matchRow['phase'],
                ':ts' => (int)$matchRow['turn_started_at'],
                ':td' => (int)$matchRow['turn_deadline_at'],
                ':sv' => (int)$matchRow['state_version'],
                ':sjson' => json_encode($state, JSON_UNESCAPED_UNICODE),
                ':id' => (int)$matchRow['id'],
            ]);

            $tpName = $playersMeta[(int)$state['turn_player']]['username'] ?? ('Jugador ' . $state['turn_player']);
            self::insertEvent(
                $pdo,
                (int)$matchRow['id'],
                0,
                'timeout_pass_turn',
                "⏱️ Tiempo de preparación agotado ({$fmtLimit}): se conservó la mano inicial automáticamente. ¡Inicia el Turno 1 de {$tpName}!"
            );
            return true;
        }

        $activeSlot = (int)$state['turn_player'];
        $rivalSlot = ($activeSlot === 1) ? 2 : 1;
        $activeName = $playersMeta[$activeSlot]['username'] ?? ('Jugador ' . $activeSlot);
        $rivalName = $playersMeta[$rivalSlot]['username'] ?? ('Jugador ' . $rivalSlot);

        $curRelActive = ($activeSlot === 1) ? (int)$state['memory'] : -(int)$state['memory'];
        if ($curRelActive >= 0) {
            $state['memory'] = ($activeSlot === 1) ? -3 : 3;
        }

        $state['turn_player'] = $rivalSlot;
        $state['turn_number'] = (int)$state['turn_number'] + 1;
        $state['phase'] = 'unsuspend';
        $state['combat'] = null;

        $matchRow['turn_player'] = $rivalSlot;
        $matchRow['turn_number'] = $state['turn_number'];
        $matchRow['phase'] = 'unsuspend';
        self::resetTurnTimer($pdo, $matchRow);
        $matchRow['state_version'] = (int)$matchRow['state_version'] + 1;

        $upd = $pdo->prepare("
            UPDATE matches
            SET turn_player = :tp,
                turn_number = :tn,
                phase = :ph,
                turn_started_at = :ts,
                turn_deadline_at = :td,
                state_version = :sv,
                state_json = :sjson
            WHERE id = :id
        ");
        $upd->execute([
            ':tp' => $rivalSlot,
            ':tn' => (int)$state['turn_number'],
            ':ph' => 'unsuspend',
            ':ts' => (int)$matchRow['turn_started_at'],
            ':td' => (int)$matchRow['turn_deadline_at'],
            ':sv' => (int)$matchRow['state_version'],
            ':sjson' => json_encode($state, JSON_UNESCAPED_UNICODE),
            ':id' => (int)$matchRow['id'],
        ]);

        self::insertEvent(
            $pdo,
            (int)$matchRow['id'],
            $activeSlot,
            'timeout_pass_turn',
            "⏱️ Se agotó el tiempo de turno ({$fmtLimit}) de {$activeName}. ¡Se pasa el turno automáticamente al Turno {$state['turn_number']} de {$rivalName}!"
        );
        return true;
    }

    private static function finalizeMatchInTransaction(
        PDO $pdo,
        array &$matchRow,
        array &$state,
        ?int $winnerSlot,
        bool $isDraw,
        string $reason,
        array $playersMeta
    ): void {
        if ($matchRow['status'] === 'finished') {
            return;
        }

        $matchId = (int)$matchRow['id'];
        $p1Id = (int)$matchRow['player1_id'];
        $p2Id = (int)$matchRow['player2_id'];
        $matchType = (string)$matchRow['match_type'];

        $startedTs = !empty($state['match_started_ts'])
            ? (int)$state['match_started_ts']
            : ($matchRow['started_at'] ? strtotime((string)$matchRow['started_at']) : time());
        $duration = max(1, time() - $startedTs);
        $turnNumber = (int)($state['turn_number'] ?? 1);

        $isLoneExitP1Left = ($reason === 'abandoned_by_p1'); // P1 se fue, P2 eligió salir sin penalización
        $isLoneExitP2Left = ($reason === 'abandoned_by_p2'); // P2 se fue, P1 eligió salir sin penalización
        $isLoneNoPenalty = ($isLoneExitP1Left || $isLoneExitP2Left);

        $winnerUserId = null;
        if (!$isDraw && !$isLoneNoPenalty && $winnerSlot !== null) {
            $winnerUserId = ($winnerSlot === 1) ? $p1Id : $p2Id;
        }

        $eloDelta1 = 0;
        $eloDelta2 = 0;

        if ($isLoneNoPenalty) {
            // El jugador que quedó solo en la sala sale con CERO penalización en sus estadísticas y Elo;
            // el jugador que desconectó/abandonó recibe la derrota y penalización de abandono correspondiente.
            $leaverSlot = $isLoneExitP1Left ? 1 : 2;
            $leaverId = ($leaverSlot === 1) ? $p1Id : $p2Id;

            if ($matchType === 'ranked') {
                $elo1 = (int)($matchRow['elo_before_p1'] ?? 1000);
                $elo2 = (int)($matchRow['elo_before_p2'] ?? 1000);
                $k = (int)($GLOBALS['DIGITCG_CONFIG']['game']['elo_k_factor'] ?? 32);
                $exp1 = 1.0 / (1.0 + pow(10.0, ($elo2 - $elo1) / 400.0));
                $exp2 = 1.0 - $exp1;

                if ($leaverSlot === 1) {
                    $eloDelta1 = (int)round($k * (0.0 - $exp1));
                    $newElo1 = max(100, $elo1 + $eloDelta1);
                    $pdo->prepare("UPDATE users SET elo_rating = :e, ranked_losses = ranked_losses + 1 WHERE id = :id")
                        ->execute([':e' => $newElo1, ':id' => $p1Id]);
                } else {
                    $eloDelta2 = (int)round($k * (0.0 - $exp2));
                    $newElo2 = max(100, $elo2 + $eloDelta2);
                    $pdo->prepare("UPDATE users SET elo_rating = :e, ranked_losses = ranked_losses + 1 WHERE id = :id")
                        ->execute([':e' => $newElo2, ':id' => $p2Id]);
                }
            } elseif ($matchType === 'casual') {
                $pdo->prepare("UPDATE users SET casual_losses = casual_losses + 1 WHERE id = :id")
                    ->execute([':id' => $leaverId]);
            } else {
                $pdo->prepare("UPDATE users SET private_played = private_played + 1 WHERE id IN (:u1, :u2)")
                    ->execute([':u1' => $p1Id, ':u2' => $p2Id]);
            }

            self::applyAbandonPenaltyInTransaction($pdo, $leaverId, $matchType);
        } elseif ($matchType === 'ranked') {
            $elo1 = (int)($matchRow['elo_before_p1'] ?? 1000);
            $elo2 = (int)($matchRow['elo_before_p2'] ?? 1000);
            $k = (int)($GLOBALS['DIGITCG_CONFIG']['game']['elo_k_factor'] ?? 32);

            $exp1 = 1.0 / (1.0 + pow(10.0, ($elo2 - $elo1) / 400.0));
            $exp2 = 1.0 - $exp1;

            $score1 = $isDraw ? 0.5 : ($winnerSlot === 1 ? 1.0 : 0.0);
            $score2 = 1.0 - $score1;

            $eloDelta1 = (int)round($k * ($score1 - $exp1));
            $eloDelta2 = (int)round($k * ($score2 - $exp2));

            $newElo1 = max(100, $elo1 + $eloDelta1);
            $newElo2 = max(100, $elo2 + $eloDelta2);

            if ($isDraw) {
                $pdo->prepare("UPDATE users SET elo_rating = :e, peak_elo = GREATEST(peak_elo, :pe), ranked_draws = ranked_draws + 1 WHERE id = :id")
                    ->execute([':e' => $newElo1, ':pe' => $newElo1, ':id' => $p1Id]);
                $pdo->prepare("UPDATE users SET elo_rating = :e, peak_elo = GREATEST(peak_elo, :pe), ranked_draws = ranked_draws + 1 WHERE id = :id")
                    ->execute([':e' => $newElo2, ':pe' => $newElo2, ':id' => $p2Id]);
            } elseif ($winnerSlot === 1) {
                $pdo->prepare("UPDATE users SET elo_rating = :e, peak_elo = GREATEST(peak_elo, :pe), ranked_wins = ranked_wins + 1 WHERE id = :id")
                    ->execute([':e' => $newElo1, ':pe' => $newElo1, ':id' => $p1Id]);
                $pdo->prepare("UPDATE users SET elo_rating = :e, ranked_losses = ranked_losses + 1 WHERE id = :id")
                    ->execute([':e' => $newElo2, ':id' => $p2Id]);
            } else {
                $pdo->prepare("UPDATE users SET elo_rating = :e, ranked_losses = ranked_losses + 1 WHERE id = :id")
                    ->execute([':e' => $newElo1, ':id' => $p1Id]);
                $pdo->prepare("UPDATE users SET elo_rating = :e, peak_elo = GREATEST(peak_elo, :pe), ranked_wins = ranked_wins + 1 WHERE id = :id")
                    ->execute([':e' => $newElo2, ':pe' => $newElo2, ':id' => $p2Id]);
            }
        } elseif ($matchType === 'casual') {
            if ($isDraw) {
                $pdo->prepare("UPDATE users SET casual_draws = casual_draws + 1 WHERE id IN (:u1, :u2)")
                    ->execute([':u1' => $p1Id, ':u2' => $p2Id]);
            } elseif ($winnerSlot === 1) {
                $pdo->prepare("UPDATE users SET casual_wins = casual_wins + 1 WHERE id = :id")->execute([':id' => $p1Id]);
                $pdo->prepare("UPDATE users SET casual_losses = casual_losses + 1 WHERE id = :id")->execute([':id' => $p2Id]);
            } else {
                $pdo->prepare("UPDATE users SET casual_losses = casual_losses + 1 WHERE id = :id")->execute([':id' => $p1Id]);
                $pdo->prepare("UPDATE users SET casual_wins = casual_wins + 1 WHERE id = :id")->execute([':id' => $p2Id]);
            }
        } else {
            // Partida privada: cuenta en private_played pero NO altera porcentajes de ganadas/perdidas/empatadas
            $pdo->prepare("UPDATE users SET private_played = private_played + 1 WHERE id IN (:u1, :u2)")
                ->execute([':u1' => $p1Id, ':u2' => $p2Id]);
        }

        // Sanciones de abandono vs Rehabilitación por partidas completadas limpiamente
        if (in_array($reason, ['abandon', 'abandon_disconnect'], true) && $winnerSlot !== null) {
            $leaverUserId = ($winnerSlot === 1) ? $p2Id : $p1Id;
            $stayerUserId = ($winnerSlot === 1) ? $p1Id : $p2Id;
            self::applyAbandonPenaltyInTransaction($pdo, $leaverUserId, $matchType);
            self::recordCleanCompletionInTransaction($pdo, $stayerUserId, $matchType, $duration, $turnNumber);
        } elseif ($reason === 'double_disconnect') {
            self::applyAbandonPenaltyInTransaction($pdo, $p1Id, $matchType);
            self::applyAbandonPenaltyInTransaction($pdo, $p2Id, $matchType);
        } elseif (!$isLoneNoPenalty) {
            self::recordCleanCompletionInTransaction($pdo, $p1Id, $matchType, $duration, $turnNumber);
            self::recordCleanCompletionInTransaction($pdo, $p2Id, $matchType, $duration, $turnNumber);
        }

        // Recompensas de economía (Monedas por partida, Ascenso de División, Misiones y Logros/Medallas)
        $endRewards = [
            1 => ['coins_earned' => 0, 'division_up' => null, 'tier_demoted' => false, 'new_achievements' => []],
            2 => ['coins_earned' => 0, 'division_up' => null, 'tier_demoted' => false, 'new_achievements' => []],
        ];

        $p1Abandoned = $isLoneExitP1Left
            || $reason === 'double_disconnect'
            || (in_array($reason, ['abandon', 'abandon_disconnect'], true) && $winnerSlot === 2);
        $p2Abandoned = $isLoneExitP2Left
            || $reason === 'double_disconnect'
            || (in_array($reason, ['abandon', 'abandon_disconnect'], true) && $winnerSlot === 1);

        $grantMatchCoins = static function (int $slot, int $uid, int $amount, string $summary) use ($pdo, &$endRewards): void {
            if ($uid <= 0 || $amount <= 0) {
                return;
            }
            $pdo->prepare("UPDATE users SET coins = coins + :c WHERE id = :id")
                ->execute([':c' => $amount, ':id' => $uid]);
            ProgressionService::logEconomyTx($pdo, $uid, 'match_reward', $summary, $amount, 0, 0);
            $endRewards[$slot]['coins_earned'] += $amount;
        };

        if (in_array($matchType, ['casual', 'ranked'], true) && !$isLoneNoPenalty) {
            $winCoins = ($matchType === 'ranked') ? 100 : 50;
            $cleanParticipation = ($duration >= 45 || $turnNumber >= 3);
            $modeLabel = ($matchType === 'ranked') ? 'Ranked' : 'Casual';

            if ($isDraw) {
                if (!$p1Abandoned && $cleanParticipation) {
                    $grantMatchCoins(1, $p1Id, 15, "Empate limpio en partida {$modeLabel}");
                    ProgressionService::recordMissionProgressInTransaction($pdo, $p1Id, 'matches_played', 1);
                }
                if (!$p2Abandoned && $cleanParticipation) {
                    $grantMatchCoins(2, $p2Id, 15, "Empate limpio en partida {$modeLabel}");
                    ProgressionService::recordMissionProgressInTransaction($pdo, $p2Id, 'matches_played', 1);
                }
            } elseif ($winnerSlot === 1) {
                $grantMatchCoins(1, $p1Id, $winCoins, "Victoria en partida {$modeLabel}");
                ProgressionService::recordMissionProgressInTransaction($pdo, $p1Id, 'matches_played', 1);
                ProgressionService::recordMissionProgressInTransaction($pdo, $p1Id, 'matches_won', 1);
                if ($matchType === 'ranked') {
                    ProgressionService::recordMissionProgressInTransaction($pdo, $p1Id, 'ranked_won', 1);
                }
                if (!$p2Abandoned && $cleanParticipation) {
                    $grantMatchCoins(2, $p2Id, 15, "Participación completa en partida {$modeLabel}");
                    ProgressionService::recordMissionProgressInTransaction($pdo, $p2Id, 'matches_played', 1);
                }
            } elseif ($winnerSlot === 2) {
                $grantMatchCoins(2, $p2Id, $winCoins, "Victoria en partida {$modeLabel}");
                ProgressionService::recordMissionProgressInTransaction($pdo, $p2Id, 'matches_played', 1);
                ProgressionService::recordMissionProgressInTransaction($pdo, $p2Id, 'matches_won', 1);
                if ($matchType === 'ranked') {
                    ProgressionService::recordMissionProgressInTransaction($pdo, $p2Id, 'ranked_won', 1);
                }
                if (!$p1Abandoned && $cleanParticipation) {
                    $grantMatchCoins(1, $p1Id, 15, "Participación completa en partida {$modeLabel}");
                    ProgressionService::recordMissionProgressInTransaction($pdo, $p1Id, 'matches_played', 1);
                }
            }
        }

        if ($matchType === 'ranked') {
            $eBefore1 = (int)($matchRow['elo_before_p1'] ?? 1000);
            $eAfter1 = max(100, $eBefore1 + $eloDelta1);
            $oldTier1 = ProgressionService::getTierIndexByElo($eBefore1);
            $newTier1 = ProgressionService::getTierIndexByElo($eAfter1);
            if ($newTier1 > $oldTier1) {
                $promo1 = ProgressionService::processDivisionPromotionInTransaction($pdo, $p1Id, $eAfter1);
                if (!empty($promo1)) {
                    $endRewards[1]['division_up'] = $promo1;
                }
            } elseif ($newTier1 < $oldTier1) {
                $endRewards[1]['tier_demoted'] = true;
            }

            $eBefore2 = (int)($matchRow['elo_before_p2'] ?? 1000);
            $eAfter2 = max(100, $eBefore2 + $eloDelta2);
            $oldTier2 = ProgressionService::getTierIndexByElo($eBefore2);
            $newTier2 = ProgressionService::getTierIndexByElo($eAfter2);
            if ($newTier2 > $oldTier2) {
                $promo2 = ProgressionService::processDivisionPromotionInTransaction($pdo, $p2Id, $eAfter2);
                if (!empty($promo2)) {
                    $endRewards[2]['division_up'] = $promo2;
                }
            } elseif ($newTier2 < $oldTier2) {
                $endRewards[2]['tier_demoted'] = true;
            }
        }

        $endRewards[1]['new_achievements'] = ProgressionService::evaluateAndUnlockAchievementsInTransaction($pdo, $p1Id);
        $endRewards[2]['new_achievements'] = ProgressionService::evaluateAndUnlockAchievementsInTransaction($pdo, $p2Id);
        $state['end_rewards'] = $endRewards;

        $state['phase'] = 'finished';
        $state['combat'] = null;
        $state['result_proposal'] = null;
        unset($state['paused_turn_remaining']);

        $matchRow['status'] = 'finished';
        $matchRow['winner_id'] = $winnerUserId;
        $matchRow['is_draw'] = $isDraw ? 1 : 0;
        $matchRow['end_reason'] = $reason;
        $matchRow['p1_disconnected_at'] = 0;
        $matchRow['p2_disconnected_at'] = 0;
        $matchRow['elo_change_p1'] = $eloDelta1;
        $matchRow['elo_change_p2'] = $eloDelta2;
        $matchRow['duration_seconds'] = $duration;
        $matchRow['state_version'] = (int)$matchRow['state_version'] + 1;

        $upd = $pdo->prepare("
            UPDATE matches
            SET status = 'finished',
                phase = 'finished',
                winner_id = :wid,
                is_draw = :draw,
                end_reason = :reason,
                p1_disconnected_at = 0,
                p2_disconnected_at = 0,
                elo_change_p1 = :ec1,
                elo_change_p2 = :ec2,
                ended_at = NOW(),
                duration_seconds = :dur,
                state_version = :sv,
                state_json = :sjson
            WHERE id = :id
        ");
        $upd->execute([
            ':wid' => $winnerUserId,
            ':draw' => $matchRow['is_draw'],
            ':reason' => $reason,
            ':ec1' => $eloDelta1,
            ':ec2' => $eloDelta2,
            ':dur' => $duration,
            ':sv' => $matchRow['state_version'],
            ':sjson' => json_encode($state, JSON_UNESCAPED_UNICODE),
            ':id' => $matchId,
        ]);

        $reasonLabels = [
            'surrender' => 'por rendición del rival',
            'abandon' => 'por abandono de la sala del rival',
            'abandon_disconnect' => 'por no reconectarse en el límite de 02:00 minutos',
            'double_disconnect' => 'por desconexión simultánea de ambos jugadores',
            'timeout_turn' => 'por agotarse el tiempo límite de turno (' . self::formatMmSs(self::getTurnRulesForMode($pdo, $matchType)['turn_seconds']) . ')',
            'timeout_setup' => 'por tiempo agotado en la preparación',
            'mutual_agreement' => 'por confirmación de resultado en mesa',
        ];
        $rText = $reasonLabels[$reason] ?? '';
        if ($isLoneNoPenalty) {
            $stayerSlot = $isLoneExitP1Left ? 2 : 1;
            $leaverSlot = $isLoneExitP1Left ? 1 : 2;
            $sName = $playersMeta[$stayerSlot]['username'] ?? ('Jugador ' . $stayerSlot);
            $lName = $playersMeta[$leaverSlot]['username'] ?? ('Jugador ' . $leaverSlot);
            $msg = "🚪 {$sName} salió de la sala sin penalización debido a la desconexión de {$lName}.";
            self::insertEvent($pdo, $matchId, $stayerSlot, 'match_end', $msg);
        } elseif ($isDraw || $winnerSlot === null) {
            $msg = "Partida finalizada en EMPATE {$rText}.";
            self::insertEvent($pdo, $matchId, 0, 'match_end', trim($msg));
        } else {
            $wName = $playersMeta[$winnerSlot]['username'] ?? ('Jugador ' . $winnerSlot);
            $msg = "¡Partida finalizada! Victoria para {$wName} {$rText}.";
            self::insertEvent($pdo, $matchId, $winnerSlot, 'match_end', trim($msg));
        }
    }

    private static function loadPlayersMeta(PDO $pdo, int $p1Id, ?int $p2Id): array
    {
        $ids = array_values(array_filter([$p1Id, $p2Id]));
        $placeholders = implode(',', array_fill(0, count($ids), '?'));
        $stmt = $pdo->prepare("
            SELECT u.id, u.username, u.avatar_card, u.elo_rating,
                   t.name AS title_name, t.badge_color AS title_color
            FROM users u
            LEFT JOIN titles t ON t.id = u.selected_title_id
            WHERE u.id IN ($placeholders)
        ");
        $stmt->execute($ids);
        $byId = [];
        foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $r) {
            $byId[(int)$r['id']] = [
                'id' => (int)$r['id'],
                'username' => $r['username'],
                'avatar_card' => $r['avatar_card'],
                'elo_rating' => (int)$r['elo_rating'],
                'rank_tier' => AuthService::computeRankTier((int)$r['elo_rating']),
                'title_name' => $r['title_name'] ?? 'Tamer Iniciado',
                'title_color' => $r['title_color'] ?? '#00d4ff',
            ];
        }
        return [
            1 => $byId[$p1Id] ?? ['id' => $p1Id, 'username' => 'Jugador 1', 'avatar_card' => 'BT1-010', 'elo_rating' => 1000, 'title_name' => 'Tamer', 'title_color' => '#00d4ff'],
            2 => $p2Id ? ($byId[$p2Id] ?? ['id' => $p2Id, 'username' => 'Jugador 2', 'avatar_card' => 'BT1-010', 'elo_rating' => 1000, 'title_name' => 'Tamer', 'title_color' => '#00d4ff']) : null,
        ];
    }

    /**
     * Proyecta el estado de la partida aplicando estricta Niebla de Guerra (Fog-of-War) para el jugador lector.
     */
    private static function projectStateForViewer(
        PDO $pdo,
        array $matchRow,
        array $state,
        int $viewerSlot,
        array $playersMeta
    ): array {
        // Recolectar únicamente los card_numbers que son VISIBLES para $viewerSlot
        $visibleCardNumbers = [];
        $collectInst = static function (string $instId) use (&$state, &$visibleCardNumbers): void {
            $inst = $state['cards'][$instId] ?? null;
            if ($inst && empty($inst['is_token']) && !empty($inst['card_number'])) {
                $visibleCardNumbers[$inst['card_number']] = true;
            }
        };

        foreach ([1, 2] as $slot) {
            $p = $state['players'][$slot];
            foreach ($p['hand'] as $h) {
                if ($slot === $viewerSlot || !empty($h['revealed']) || $matchRow['status'] === 'finished') {
                    $collectInst($h['id']);
                }
            }
            foreach ($p['security'] as $s) {
                if (!empty($s['face_up']) || $matchRow['status'] === 'finished') {
                    $collectInst($s['id']);
                }
            }
            foreach ($p['trash'] as $id) {
                $collectInst($id);
            }
            foreach ($p['revealed'] as $id) {
                $collectInst($id);
            }
            if ($p['breeding']) {
                $collectInst($p['breeding']['top']);
                foreach ($p['breeding']['sources'] as $sid) {
                    $collectInst($sid);
                }
                foreach (($p['breeding']['links'] ?? []) as $lid) {
                    $collectInst($lid);
                }
            }
            foreach ($p['battle'] as $st) {
                $collectInst($st['top']);
                foreach ($st['sources'] as $sid) {
                    $collectInst($sid);
                }
                foreach (($st['links'] ?? []) as $lid) {
                    $collectInst($lid);
                }
            }
        }

        $catalog = CardService::getCardsMap(array_keys($visibleCardNumbers));

        $p1UserId = (int)$matchRow['player1_id'];
        $p2UserId = (int)($matchRow['player2_id'] ?? 0);
        $ownerRarities = [1 => [], 2 => []];
        if (!empty($visibleCardNumbers)) {
            $visCodes = array_keys($visibleCardNumbers);
            $ph = implode(',', array_fill(0, count($visCodes), '?'));
            $urStmt = $pdo->prepare("
                SELECT user_id, card_number, unlocked_rarity
                FROM user_cards
                WHERE user_id IN (?, ?) AND card_number IN ($ph)
            ");
            $urStmt->execute(array_merge([$p1UserId, $p2UserId], $visCodes));
            foreach ($urStmt->fetchAll(PDO::FETCH_ASSOC) as $urr) {
                $rUid = (int)$urr['user_id'];
                if ($rUid === $p1UserId) {
                    $ownerRarities[1][$urr['card_number']] = (string)$urr['unlocked_rarity'];
                }
                if ($p2UserId > 0 && $rUid === $p2UserId) {
                    $ownerRarities[2][$urr['card_number']] = (string)$urr['unlocked_rarity'];
                }
            }
        }

        $hydrateVisible = static function (string $instId) use (&$state, &$catalog, &$ownerRarities): array {
            $inst = $state['cards'][$instId] ?? null;
            if (!$inst) {
                return ['id' => $instId, 'hidden' => true];
            }
            if (!empty($inst['is_token'])) {
                $td = $inst['token_data'] ?? [];
                return [
                    'id' => $instId,
                    'owner' => $inst['owner'],
                    'hidden' => false,
                    'is_token' => true,
                    'card' => [
                        'card_number' => $td['card_number'] ?? 'TOKEN-01',
                        'name' => $td['name'] ?? 'Token Digimon',
                        'type' => 'Token',
                        'color' => $td['color'] ?? 'White',
                        'color2' => null,
                        'level' => $td['level'] ?? null,
                        'play_cost' => $td['play_cost'] ?? null,
                        'evolution_cost' => null,
                        'dp' => $td['dp'] ?? 3000,
                        'stage' => $td['stage'] ?? 'Token',
                        'attribute' => $td['attribute'] ?? 'Unknown',
                        'rarity' => 'C',
                        'digi_types' => $td['digi_types'] ?? ['Token'],
                        'main_effect' => $td['effect'] ?? 'Ficha de Token generada en partida (se elimina del juego al salir del campo).',
                        'source_effect' => null,
                        'is_token' => true,
                        'image_url' => $td['image_url'] ?? 'assets/cards/tokens/01-Token.png',
                    ],
                ];
            }
            $cn = (string)$inst['card_number'];
            $ownerSlot = (int)($inst['owner'] ?? 1);
            $baseCard = $catalog[$cn] ?? [
                'card_number' => $cn,
                'name' => $inst['name'] ?? $cn,
                'type' => $inst['is_egg'] ? 'Digi-Egg' : 'Digimon',
                'color' => 'White',
                'rarity' => 'C',
                'image_url' => 'https://images.digimoncard.io/images/cards/' . rawurlencode($cn) . '.webp',
            ];
            $baseCard['catalog_rarity'] = $baseCard['rarity'] ?? 'C';
            $baseCard['rarity'] = $ownerRarities[$ownerSlot][$cn] ?? 'C';

            return [
                'id' => $instId,
                'owner' => $inst['owner'],
                'hidden' => false,
                'is_egg' => (bool)$inst['is_egg'],
                'is_token' => false,
                'card' => $baseCard,
            ];
        };

        $hydrateStack = static function (?array $st) use ($hydrateVisible): ?array {
            if (!$st) {
                return null;
            }
            $sources = [];
            foreach ($st['sources'] as $sid) {
                $sources[] = $hydrateVisible($sid);
            }
            $links = [];
            foreach (($st['links'] ?? []) as $lid) {
                $links[] = $hydrateVisible($lid);
            }
            return [
                'uid' => $st['uid'],
                'top' => $hydrateVisible($st['top']),
                'sources' => $sources,
                'links' => $links,
                'badges' => array_values($st['badges'] ?? []),
                'suspended' => (bool)$st['suspended'],
                'zone_kind' => $st['zone_kind'] ?? 'digimon',
                'dp_mod' => (int)($st['dp_mod'] ?? 0),
                'sec_mod' => (int)($st['sec_mod'] ?? 0),
                'note' => (string)($st['note'] ?? ''),
                'entered_turn' => (int)($st['entered_turn'] ?? 0),
            ];
        };

        $projectedPlayers = [];
        foreach ([1, 2] as $slot) {
            $p = $state['players'][$slot];
            $handOut = [];
            foreach ($p['hand'] as $h) {
                if ($slot === $viewerSlot || !empty($h['revealed']) || $matchRow['status'] === 'finished') {
                    $item = $hydrateVisible($h['id']);
                    $item['revealed'] = (bool)$h['revealed'];
                    $handOut[] = $item;
                } else {
                    $handOut[] = [
                        'id' => $h['id'],
                        'owner' => $slot,
                        'hidden' => true,
                        'revealed' => false,
                    ];
                }
            }

            $secOut = [];
            foreach ($p['security'] as $idx => $s) {
                if (!empty($s['face_up']) || $matchRow['status'] === 'finished') {
                    $item = $hydrateVisible($s['id']);
                    $item['face_up'] = true;
                    $item['sec_index'] = $idx;
                    $secOut[] = $item;
                } else {
                    $secOut[] = [
                        'id' => $s['id'],
                        'owner' => $slot,
                        'hidden' => true,
                        'face_up' => false,
                        'sec_index' => $idx,
                    ];
                }
            }

            $trashOut = array_map($hydrateVisible, $p['trash']);
            $revOut = array_map($hydrateVisible, $p['revealed']);
            $battleOut = array_map($hydrateStack, $p['battle']);

            $projectedPlayers[$slot] = [
                'slot' => $slot,
                'user' => $playersMeta[$slot],
                'ready' => (bool)$p['ready'],
                'mulligan_used' => (bool)$p['mulligan_used'],
                'deck_count' => count($p['deck']),
                'egg_deck_count' => count($p['egg_deck']),
                'hand_count' => count($p['hand']),
                'security_count' => count($p['security']),
                'hand' => $handOut,
                'security' => $secOut,
                'trash' => $trashOut,
                'revealed' => $revOut,
                'breeding' => $hydrateStack($p['breeding']),
                'battle' => $battleOut,
            ];
        }

        // Memoria relativa al visor: positivo = a favor del visor, negativo = a favor del rival
        $rawMem = (int)$state['memory'];
        $relativeMemory = ($viewerSlot === 1) ? $rawMem : -$rawMem;

        $now = time();
        $deadline = (int)$matchRow['turn_deadline_at'];
        $turnRules = self::getTurnRulesForMode($pdo, (string)($matchRow['match_type'] ?? 'casual'));
        $maxTurnSec = $turnRules['turn_seconds'];
        $remainingSec = ($matchRow['status'] === 'active') ? max(0, min($maxTurnSec, $deadline - $now)) : 0;

        $rivalSlot = ($viewerSlot === 1) ? 2 : 1;
        $recLimit = self::getReconnectLimitSeconds();
        $rivalDiscCol = ($rivalSlot === 1) ? 'p1_disconnected_at' : 'p2_disconnected_at';
        $rivalDiscAt = ($matchRow['status'] === 'active') ? (int)($matchRow[$rivalDiscCol] ?? 0) : 0;
        $rivalRecDeadline = $rivalDiscAt > 0 ? ($rivalDiscAt + $recLimit) : 0;
        $rivalRecRem = $rivalDiscAt > 0 ? max(0, $rivalRecDeadline - $now) : $recLimit;

        $resultPayload = null;
        if ($matchRow['status'] === 'finished') {
            $reason = (string)($matchRow['end_reason'] ?? '');
            $viewerUserId = (int)($playersMeta[$viewerSlot]['id'] ?? 0);

            $eloBeforeMe = ($viewerSlot === 1) ? (int)($matchRow['elo_before_p1'] ?? 1000) : (int)($matchRow['elo_before_p2'] ?? 1000);
            $eloDeltaMe = ($viewerSlot === 1) ? (int)$matchRow['elo_change_p1'] : (int)$matchRow['elo_change_p2'];
            $eloAfterMe = max(100, $eloBeforeMe + $eloDeltaMe);

            $eloBeforeRival = ($rivalSlot === 1) ? (int)($matchRow['elo_before_p1'] ?? 1000) : (int)($matchRow['elo_before_p2'] ?? 1000);
            $eloDeltaRival = ($rivalSlot === 1) ? (int)$matchRow['elo_change_p1'] : (int)$matchRow['elo_change_p2'];
            $eloAfterRival = max(100, $eloBeforeRival + $eloDeltaRival);

            $outcome = 'loss';
            if (($reason === 'abandoned_by_p1' && $viewerSlot === 2) || ($reason === 'abandoned_by_p2' && $viewerSlot === 1)) {
                $outcome = 'no_penalty';
            } elseif (($reason === 'abandoned_by_p1' && $viewerSlot === 1) || ($reason === 'abandoned_by_p2' && $viewerSlot === 2)) {
                $outcome = 'abandoned';
            } elseif ((int)$matchRow['is_draw'] === 1) {
                $outcome = 'draw';
            } elseif ($matchRow['winner_id'] !== null && (int)$matchRow['winner_id'] === $viewerUserId) {
                $outcome = 'win';
            } elseif (in_array($reason, ['abandon', 'abandon_disconnect'], true)) {
                $outcome = 'abandoned';
            }

            // Calcular estadísticas detalladas de jugadas y cartas a partir del historial y estado final
            $statsBySlot = [
                1 => [
                    'actions' => 0,
                    'cards_played' => 0,
                    'digivolutions' => 0,
                    'attacks' => 0,
                    'blocks' => 0,
                    'sec_received' => 0,
                    'cards_drawn' => 0,
                    'eggs_hatched' => 0,
                ],
                2 => [
                    'actions' => 0,
                    'cards_played' => 0,
                    'digivolutions' => 0,
                    'attacks' => 0,
                    'blocks' => 0,
                    'sec_received' => 0,
                    'cards_drawn' => 0,
                    'eggs_hatched' => 0,
                ],
            ];

            $evAggStmt = $pdo->prepare("SELECT actor_slot, event_type, message FROM match_events WHERE match_id = :mid");
            $evAggStmt->execute([':mid' => (int)$matchRow['id']]);
            foreach ($evAggStmt->fetchAll(PDO::FETCH_ASSOC) as $evRow) {
                $s = (int)$evRow['actor_slot'];
                if ($s !== 1 && $s !== 2) {
                    continue;
                }
                $et = (string)$evRow['event_type'];
                $msg = (string)$evRow['message'];

                if (!in_array($et, ['match_start', 'match_end', 'player_disconnected', 'player_reconnected'], true)) {
                    $statsBySlot[$s]['actions']++;
                }

                if ($et === 'create_token') {
                    $statsBySlot[$s]['cards_played']++;
                } elseif ($et === 'move_card') {
                    if (str_contains($msg, 'digievolucionó')) {
                        $statsBySlot[$s]['digivolutions']++;
                        if (str_contains($msg, 'robó 1 carta por evolución')) {
                            $statsBySlot[$s]['cards_drawn']++;
                        }
                    } elseif (str_contains($msg, 'al Battle Area') || str_contains($msg, 'en su Breeding Area')) {
                        $statsBySlot[$s]['cards_played']++;
                    }
                } elseif ($et === 'dna_digivolve') {
                    $statsBySlot[$s]['digivolutions']++;
                    if (str_contains($msg, 'robó 1 carta')) {
                        $statsBySlot[$s]['cards_drawn']++;
                    }
                } elseif ($et === 'digixros_play') {
                    $statsBySlot[$s]['cards_played']++;
                } elseif ($et === 'declare_attack') {
                    $statsBySlot[$s]['attacks']++;
                } elseif ($et === 'declare_block') {
                    $statsBySlot[$s]['blocks']++;
                } elseif ($et === 'security_check') {
                    $statsBySlot[$s]['sec_received']++;
                } elseif ($et === 'hatch_egg') {
                    $statsBySlot[$s]['eggs_hatched']++;
                } elseif ($et === 'draw') {
                    if (preg_match('/robó\s+(\d+)\s+carta/u', $msg, $dm)) {
                        $statsBySlot[$s]['cards_drawn'] += (int)$dm[1];
                    }
                }
            }

            $buildPlayerEndSummary = static function (int $slot, int $oppSlot) use (&$statsBySlot, &$state): array {
                $ps = $state['players'][$slot];
                return [
                    'actions' => $statsBySlot[$slot]['actions'],
                    'cards_played' => $statsBySlot[$slot]['cards_played'],
                    'digivolutions' => $statsBySlot[$slot]['digivolutions'],
                    'attacks' => $statsBySlot[$slot]['attacks'],
                    'blocks' => $statsBySlot[$slot]['blocks'],
                    'securities_broken' => $statsBySlot[$oppSlot]['sec_received'],
                    'cards_drawn' => $statsBySlot[$slot]['cards_drawn'],
                    'eggs_hatched' => $statsBySlot[$slot]['eggs_hatched'],
                    'security_left' => count($ps['security']),
                    'field_units' => count($ps['battle']) + ($ps['breeding'] ? 1 : 0),
                    'hand_left' => count($ps['hand']),
                    'trash_count' => count($ps['trash']),
                    'deck_left' => count($ps['deck']),
                ];
            };

            $meTierBefore = AuthService::computeRankTier($eloBeforeMe);
            $meTierAfter = AuthService::computeRankTier($eloAfterMe);
            $rivalTierBefore = AuthService::computeRankTier($eloBeforeRival);
            $rivalTierAfter = AuthService::computeRankTier($eloAfterRival);

            $resultPayload = [
                'outcome' => $outcome,
                'winner_id' => $matchRow['winner_id'] !== null ? (int)$matchRow['winner_id'] : null,
                'is_draw' => ((int)$matchRow['is_draw'] === 1),
                'end_reason' => $reason,
                'duration_seconds' => (int)$matchRow['duration_seconds'],
                'elo_before' => $eloBeforeMe,
                'elo_change' => $eloDeltaMe,
                'elo_after' => $eloAfterMe,
                'me_tier_before' => $meTierBefore,
                'me_tier_after' => $meTierAfter,
                'rival_elo_before' => $eloBeforeRival,
                'rival_elo_change' => $eloDeltaRival,
                'rival_elo_after' => $eloAfterRival,
                'rival_tier_before' => $rivalTierBefore,
                'rival_tier_after' => $rivalTierAfter,
                'tier_changed' => ($meTierBefore['code'] !== $meTierAfter['code']),
                'tier_promoted' => (ProgressionService::getTierIndexByElo($eloAfterMe) > ProgressionService::getTierIndexByElo($eloBeforeMe)),
                'tier_demoted' => (ProgressionService::getTierIndexByElo($eloAfterMe) < ProgressionService::getTierIndexByElo($eloBeforeMe)),
                'rewards' => $state['end_rewards'][$viewerSlot] ?? [
                    'coins_earned' => 0,
                    'division_up' => null,
                    'tier_demoted' => false,
                    'new_achievements' => [],
                ],
                'summary' => [
                    'total_actions' => $statsBySlot[1]['actions'] + $statsBySlot[2]['actions'],
                    'me' => $buildPlayerEndSummary($viewerSlot, $rivalSlot),
                    'rival' => $buildPlayerEndSummary($rivalSlot, $viewerSlot),
                ],
            ];
        }

        return [
            'match_id' => (int)$matchRow['id'],
            'room_code' => $matchRow['room_code'],
            'match_type' => $matchRow['match_type'],
            'status' => $matchRow['status'],
            'state_version' => (int)$matchRow['state_version'],
            'viewer_slot' => $viewerSlot,
            'rival_slot' => $rivalSlot,
            'turn_player' => (int)$state['turn_player'],
            'is_my_turn' => ((int)$state['turn_player'] === $viewerSlot),
            'turn_number' => (int)$state['turn_number'],
            'phase' => $state['phase'],
            'memory_relative' => $relativeMemory,
            'memory_raw' => $rawMem,
            'combat' => $state['combat'],
            'result_proposal' => $state['result_proposal'],
            'global_effects' => array_values($state['global_effects'] ?? []),
            'target_ping' => $state['target_ping'] ?? null,
            'last_action_highlight' => $state['last_action_highlight'] ?? null,
            'connection' => [
                'rival_disconnected' => ($rivalDiscAt > 0),
                'rival_disconnected_at' => $rivalDiscAt,
                'rival_reconnect_deadline' => $rivalRecDeadline,
                'rival_reconnect_remaining' => $rivalRecRem,
                'max_reconnect_seconds' => $recLimit,
            ],
            'timer' => [
                'server_now' => $now,
                'deadline' => $deadline,
                'paused_for_reconnect' => ($rivalDiscAt > 0),
                'remaining_seconds' => ($rivalDiscAt > 0 && isset($state['paused_turn_remaining']))
                    ? (int)$state['paused_turn_remaining']
                    : $remainingSec,
                'max_seconds' => $maxTurnSec,
                'timeout_action' => $turnRules['timeout_action'],
            ],
            'result' => $resultPayload,
            'me' => $projectedPlayers[$viewerSlot],
            'rival' => $projectedPlayers[$rivalSlot],
        ];
    }

    public static function getFullSnapshot(int $matchId, int $userId): array
    {
        $pdo = Database::getConnection();
        $pdo->beginTransaction();
        try {
            $stmt = $pdo->prepare("SELECT * FROM matches WHERE id = :id LIMIT 1 FOR UPDATE");
            $stmt->execute([':id' => $matchId]);
            $matchRow = $stmt->fetch(PDO::FETCH_ASSOC);
            if (!$matchRow) {
                $pdo->rollBack();
                return ['ok' => false, 'error' => 'Partida no encontrada.', 'status' => 404];
            }

            $viewerSlot = self::resolveViewerSlot($matchRow, $userId);
            if ($viewerSlot === 0) {
                $pdo->rollBack();
                return ['ok' => false, 'error' => 'No perteneces a esta partida.', 'status' => 403];
            }

            if ($matchRow['status'] === 'waiting') {
                $pdo->commit();
                return [
                    'ok' => true,
                    'waiting' => true,
                    'room_code' => $matchRow['room_code'],
                    'match_id' => $matchId,
                ];
            }

            $playersMeta = self::loadPlayersMeta($pdo, (int)$matchRow['player1_id'], $matchRow['player2_id'] ? (int)$matchRow['player2_id'] : null);
            $state = json_decode((string)$matchRow['state_json'], true);
            if (!is_array($state)) {
                $pdo->rollBack();
                return ['ok' => false, 'error' => 'Estado de partida corrupto.'];
            }

            // Actualizar ping, evaluar vencimiento de reconexión/turno (02:00) y limpiar desconexión si reconectó a tiempo
            $now = time();
            $pingCol = ($viewerSlot === 1) ? 'p1_last_ping' : 'p2_last_ping';
            $matchRow[$pingCol] = $now;
            $pdo->prepare("UPDATE matches SET $pingCol = :now WHERE id = :id")->execute([':now' => $now, ':id' => $matchId]);

            self::checkAndApplyTimeoutInTransaction($pdo, $matchRow, $state, $playersMeta);
            if ($matchRow['status'] === 'active') {
                self::clearPlayerDisconnectedInTransaction($pdo, $matchRow, $state, $viewerSlot, $playersMeta);
            }

            $evStmt = $pdo->prepare("SELECT id, actor_slot, event_type, message, payload_json, created_at FROM match_events WHERE match_id = :mid ORDER BY id ASC LIMIT 250");
            $evStmt->execute([':mid' => $matchId]);
            $events = $evStmt->fetchAll(PDO::FETCH_ASSOC);

            $chStmt = $pdo->prepare("SELECT id, user_id, username, message, created_at FROM match_chat WHERE match_id = :mid ORDER BY id ASC LIMIT 150");
            $chStmt->execute([':mid' => $matchId]);
            $chat = $chStmt->fetchAll(PDO::FETCH_ASSOC);

            $pdo->commit();

            return [
                'ok' => true,
                'snapshot' => self::projectStateForViewer($pdo, $matchRow, $state, $viewerSlot, $playersMeta),
                'events' => $events,
                'chat' => $chat,
            ];
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            error_log('[GetFullSnapshot Error] ' . $e->getMessage());
            return ['ok' => false, 'error' => 'Error cargando la partida.'];
        }
    }

    /**
     * Sincronización Delta Ultrarrápida (<1ms cuando no hubo cambios).
     */
    public static function syncDelta(int $matchId, int $userId, int $clientVersion, int $sinceEventId, int $sinceChatId): array
    {
        $pdo = Database::getConnection();
        $stmt = $pdo->prepare("
            SELECT id, status, player1_id, player2_id, state_version, turn_deadline_at,
                   p1_last_ping, p2_last_ping, p1_disconnected_at, p2_disconnected_at
            FROM matches
            WHERE id = :id
            LIMIT 1
        ");
        $stmt->execute([':id' => $matchId]);
        $light = $stmt->fetch(PDO::FETCH_ASSOC);
        if (!$light) {
            return ['ok' => false, 'error' => 'Partida no encontrada.', 'status' => 404];
        }

        $viewerSlot = self::resolveViewerSlot($light, $userId);
        if ($viewerSlot === 0) {
            return ['ok' => false, 'error' => 'Acceso denegado.', 'status' => 403];
        }

        $now = time();
        $staleSec = self::getStalePingSeconds();
        $recLimit = self::getReconnectLimitSeconds();

        $myPingCol = ($viewerSlot === 1) ? 'p1_last_ping' : 'p2_last_ping';
        $rivalPingCol = ($viewerSlot === 1) ? 'p2_last_ping' : 'p1_last_ping';
        $myDiscCol = ($viewerSlot === 1) ? 'p1_disconnected_at' : 'p2_disconnected_at';
        $rivalDiscCol = ($viewerSlot === 1) ? 'p2_disconnected_at' : 'p1_disconnected_at';

        $myLastPing = (int)($light[$myPingCol] ?? 0);
        $rivalLastPing = (int)($light[$rivalPingCol] ?? 0);
        $myDiscAt = (int)($light[$myDiscCol] ?? 0);
        $rivalDiscAt = (int)($light[$rivalDiscCol] ?? 0);

        // Actualizar latido propio como máximo cada 3s para minimizar escrituras en BD
        if ($light['status'] === 'active' && $myDiscAt === 0 && ($now - $myLastPing) >= 3) {
            $pdo->prepare("UPDATE matches SET $myPingCol = :now WHERE id = :id")->execute([':now' => $now, ':id' => $matchId]);
        }

        $needsReconnectClear = ($light['status'] === 'active' && $myDiscAt > 0);
        $rivalWentStale = ($light['status'] === 'active' && $rivalDiscAt === 0 && $rivalLastPing > 0 && ($now - $rivalLastPing) >= $staleSec);
        $reconnectExpired = ($light['status'] === 'active' && (
            ($myDiscAt > 0 && $now > ($myDiscAt + $recLimit)) ||
            ($rivalDiscAt > 0 && $now > ($rivalDiscAt + $recLimit))
        ));
        $deadlineExpired = ($light['status'] === 'active' && $myDiscAt === 0 && $rivalDiscAt === 0 && (int)$light['turn_deadline_at'] > 0 && $now >= (int)$light['turn_deadline_at']);

        // Verificar si hay nuevos mensajes de chat
        $chStmt = $pdo->prepare("SELECT id, user_id, username, message, created_at FROM match_chat WHERE match_id = :mid AND id > :cid ORDER BY id ASC LIMIT 50");
        $chStmt->execute([':mid' => $matchId, ':cid' => $sinceChatId]);
        $newChat = $chStmt->fetchAll(PDO::FETCH_ASSOC);

        if (!$needsReconnectClear && !$rivalWentStale && !$reconnectExpired && !$deadlineExpired && (int)$light['state_version'] === $clientVersion) {
            // Cero mutaciones de tablero: respuesta mínima ultrarrápida
            return [
                'ok' => true,
                'changed' => false,
                'server_now' => $now,
                'remaining_seconds' => ($light['status'] === 'active') ? max(0, (int)$light['turn_deadline_at'] - $now) : 0,
                'rival_reconnect_remaining' => ($light['status'] === 'active' && $rivalDiscAt > 0) ? max(0, ($rivalDiscAt + $recLimit) - $now) : null,
                'chat' => $newChat,
            ];
        }

        // Hubo cambios, reconexión, caída de rival o venció el reloj de turno -> transacción completa
        $pdo->beginTransaction();
        try {
            $fStmt = $pdo->prepare("SELECT * FROM matches WHERE id = :id LIMIT 1 FOR UPDATE");
            $fStmt->execute([':id' => $matchId]);
            $matchRow = $fStmt->fetch(PDO::FETCH_ASSOC);
            $playersMeta = self::loadPlayersMeta($pdo, (int)$matchRow['player1_id'], $matchRow['player2_id'] ? (int)$matchRow['player2_id'] : null);
            $state = json_decode((string)$matchRow['state_json'], true) ?: [];

            $matchRow[$myPingCol] = $now;
            self::checkAndApplyTimeoutInTransaction($pdo, $matchRow, $state, $playersMeta);
            if ($matchRow['status'] === 'active') {
                self::clearPlayerDisconnectedInTransaction($pdo, $matchRow, $state, $viewerSlot, $playersMeta);
            }

            $evStmt = $pdo->prepare("SELECT id, actor_slot, event_type, message, payload_json, created_at FROM match_events WHERE match_id = :mid AND id > :eid ORDER BY id ASC LIMIT 100");
            $evStmt->execute([':mid' => $matchId, ':eid' => $sinceEventId]);
            $newEvents = $evStmt->fetchAll(PDO::FETCH_ASSOC);

            $pdo->commit();

            return [
                'ok' => true,
                'changed' => true,
                'snapshot' => self::projectStateForViewer($pdo, $matchRow, $state, $viewerSlot, $playersMeta),
                'events' => $newEvents,
                'chat' => $newChat,
            ];
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            error_log('[SyncDelta Error] ' . $e->getMessage());
            return ['ok' => false, 'error' => 'Error de sincronización.'];
        }
    }

    public static function postChat(int $matchId, int $userId, string $rawMessage): array
    {
        $msg = Security::cleanString($rawMessage, 250);
        if ($msg === '') {
            return ['ok' => false, 'error' => 'Mensaje vacío.'];
        }

        if (!Security::checkRateLimit("chat:$userId", 12, 10)) {
            return ['ok' => false, 'error' => 'Estás enviando mensajes demasiado rápido.', 'status' => 429];
        }

        $pdo = Database::getConnection();
        $mStmt = $pdo->prepare("SELECT player1_id, player2_id, status FROM matches WHERE id = :id LIMIT 1");
        $mStmt->execute([':id' => $matchId]);
        $matchRow = $mStmt->fetch(PDO::FETCH_ASSOC);
        if (!$matchRow || self::resolveViewerSlot($matchRow, $userId) === 0) {
            return ['ok' => false, 'error' => 'Partida no accesible.', 'status' => 403];
        }

        $uStmt = $pdo->prepare("SELECT username FROM users WHERE id = :id");
        $uStmt->execute([':id' => $userId]);
        $username = (string)($uStmt->fetchColumn() ?: 'Tamer');

        $ins = $pdo->prepare("INSERT INTO match_chat (match_id, user_id, username, message) VALUES (:mid, :uid, :un, :msg)");
        $ins->execute([
            ':mid' => $matchId,
            ':uid' => $userId,
            ':un' => $username,
            ':msg' => $msg,
        ]);

        return [
            'ok' => true,
            'chat_item' => [
                'id' => (int)$pdo->lastInsertId(),
                'user_id' => $userId,
                'username' => $username,
                'message' => $msg,
                'created_at' => date('Y-m-d H:i:s'),
            ],
        ];
    }

    private static function resolveViewerSlot(array $matchRow, int $userId): int
    {
        if ((int)$matchRow['player1_id'] === $userId) {
            return 1;
        }
        if (!empty($matchRow['player2_id']) && (int)$matchRow['player2_id'] === $userId) {
            return 2;
        }
        return 0;
    }

    /**
     * Extrae una carta propia de cualquier zona del jugador para moverla a otro destino.
     */
    private static function detachOwnedCard(array &$playerState, string $instId, ?string &$fromZoneOut = null): bool
    {
        foreach ($playerState['hand'] as $idx => $h) {
            if ($h['id'] === $instId) {
                array_splice($playerState['hand'], $idx, 1);
                $fromZoneOut = 'hand';
                return true;
            }
        }
        foreach ($playerState['revealed'] as $idx => $id) {
            if ($id === $instId) {
                array_splice($playerState['revealed'], $idx, 1);
                $fromZoneOut = 'revealed';
                return true;
            }
        }
        foreach ($playerState['trash'] as $idx => $id) {
            if ($id === $instId) {
                array_splice($playerState['trash'], $idx, 1);
                $fromZoneOut = 'trash';
                return true;
            }
        }
        foreach ($playerState['security'] as $idx => $s) {
            if ($s['id'] === $instId) {
                array_splice($playerState['security'], $idx, 1);
                $fromZoneOut = 'security';
                return true;
            }
        }
        foreach ($playerState['deck'] as $idx => $id) {
            if ($id === $instId) {
                array_splice($playerState['deck'], $idx, 1);
                $fromZoneOut = 'deck';
                return true;
            }
        }
        foreach ($playerState['egg_deck'] as $idx => $id) {
            if ($id === $instId) {
                array_splice($playerState['egg_deck'], $idx, 1);
                $fromZoneOut = 'egg_deck';
                return true;
            }
        }
        if ($playerState['breeding']) {
            foreach ($playerState['breeding']['sources'] as $idx => $sid) {
                if ($sid === $instId) {
                    array_splice($playerState['breeding']['sources'], $idx, 1);
                    $fromZoneOut = 'breeding_source';
                    return true;
                }
            }
            foreach (($playerState['breeding']['links'] ?? []) as $lIdx => $lid) {
                if ($lid === $instId) {
                    array_splice($playerState['breeding']['links'], $lIdx, 1);
                    $fromZoneOut = 'breeding_source';
                    return true;
                }
            }
            if ($playerState['breeding']['top'] === $instId) {
                if (!empty($playerState['breeding']['sources'])) {
                    $playerState['breeding']['top'] = array_pop($playerState['breeding']['sources']);
                } else {
                    $playerState['breeding'] = null;
                }
                $fromZoneOut = 'breeding';
                return true;
            }
        }
        foreach ($playerState['battle'] as $bIdx => &$st) {
            foreach ($st['sources'] as $sIdx => $sid) {
                if ($sid === $instId) {
                    array_splice($st['sources'], $sIdx, 1);
                    $fromZoneOut = 'battle_source';
                    return true;
                }
            }
            if (!empty($st['links'])) {
                foreach ($st['links'] as $lIdx => $lid) {
                    if ($lid === $instId) {
                        array_splice($st['links'], $lIdx, 1);
                        $fromZoneOut = 'battle_source';
                        return true;
                    }
                }
            }
            if ($st['top'] === $instId) {
                if (!empty($st['sources'])) {
                    $st['top'] = array_pop($st['sources']);
                } else {
                    array_splice($playerState['battle'], $bIdx, 1);
                }
                $fromZoneOut = 'battle';
                return true;
            }
        }
        unset($st);
        return false;
    }

    private static function placeCardIntoSimpleZone(array &$state, int $slot, string $instId, string $dest, bool $faceUp = false): void
    {
        $inst = $state['cards'][$instId] ?? null;
        if (!$inst) {
            return;
        }
        // Los tokens desaparecen al salir del campo
        if (!empty($inst['is_token']) && !in_array($dest, ['battle', 'breeding'], true)) {
            unset($state['cards'][$instId]);
            return;
        }
        $p = &$state['players'][$slot];
        $isEgg = !empty($inst['is_egg']);

        if ($isEgg && in_array($dest, ['hand', 'deck_top', 'deck_bottom', 'security_top', 'security_bottom'], true)) {
            // Regla oficial Digimon TCG: un Digi-Egg nunca va a Mano/Mazo Principal/Seguridad; vuelve al fondo del mazo Digi-Egg
            $p['egg_deck'][] = $instId;
            return;
        }

        switch ($dest) {
            case 'hand':
                $p['hand'][] = ['id' => $instId, 'revealed' => false];
                break;
            case 'trash':
                array_unshift($p['trash'], $instId);
                break;
            case 'revealed':
                $p['revealed'][] = $instId;
                break;
            case 'deck_top':
                array_unshift($p['deck'], $instId);
                break;
            case 'deck_bottom':
                $p['deck'][] = $instId;
                break;
            case 'egg_top':
                array_unshift($p['egg_deck'], $instId);
                break;
            case 'egg_bottom':
                $p['egg_deck'][] = $instId;
                break;
            case 'security_top':
                array_unshift($p['security'], ['id' => $instId, 'face_up' => $faceUp]);
                break;
            case 'security_bottom':
                $p['security'][] = ['id' => $instId, 'face_up' => $faceUp];
                break;
        }
    }

    private static function findStackRef(array &$playerState, string $stackUid): ?array
    {
        if ($stackUid === 'breeding' || ($playerState['breeding'] && $playerState['breeding']['uid'] === $stackUid)) {
            if (!$playerState['breeding']) {
                return null;
            }
            return ['zone' => 'breeding', 'index' => -1];
        }
        foreach ($playerState['battle'] as $idx => $st) {
            if ($st['uid'] === $stackUid) {
                return ['zone' => 'battle', 'index' => $idx];
            }
        }
        return null;
    }

    private static function detectZoneKind(PDO $pdo, array $inst): string
    {
        if (!empty($inst['is_token'])) {
            return 'digimon';
        }
        $stmt = $pdo->prepare("SELECT type FROM cards WHERE card_number = :cn LIMIT 1");
        $stmt->execute([':cn' => $inst['card_number']]);
        $t = (string)$stmt->fetchColumn();
        if ($t === 'Tamer') {
            return 'tamer';
        }
        if ($t === 'Option') {
            return 'delay';
        }
        return 'digimon';
    }

    /**
     * Ejecuta cualquier acción manual del Sandbox de manera 100% autoritativa y transaccional.
     */
    public static function performAction(int $matchId, int $userId, string $action, array $params, int $sinceEventId = 0): array
    {
        $pdo = Database::getConnection();
        $pdo->beginTransaction();

        try {
            $stmt = $pdo->prepare("SELECT * FROM matches WHERE id = :id LIMIT 1 FOR UPDATE");
            $stmt->execute([':id' => $matchId]);
            $matchRow = $stmt->fetch(PDO::FETCH_ASSOC);
            if (!$matchRow) {
                $pdo->rollBack();
                return ['ok' => false, 'error' => 'Partida no encontrada.', 'status' => 404];
            }

            $actorSlot = self::resolveViewerSlot($matchRow, $userId);
            if ($actorSlot === 0) {
                $pdo->rollBack();
                return ['ok' => false, 'error' => 'No perteneces a esta partida.', 'status' => 403];
            }

            $rivalSlot = ($actorSlot === 1) ? 2 : 1;
            $playersMeta = self::loadPlayersMeta($pdo, (int)$matchRow['player1_id'], $matchRow['player2_id'] ? (int)$matchRow['player2_id'] : null);
            $actorName = $playersMeta[$actorSlot]['username'];
            $rivalName = $playersMeta[$rivalSlot]['username'] ?? 'Rival';

            $state = json_decode((string)$matchRow['state_json'], true);
            if (!is_array($state)) {
                $pdo->rollBack();
                return ['ok' => false, 'error' => 'Estado inválido.'];
            }

            // Verificar primero si ya venció el límite de 2:00 minutos
            if (self::checkAndApplyTimeoutInTransaction($pdo, $matchRow, $state, $playersMeta)) {
                $evStmt = $pdo->prepare("SELECT id, actor_slot, event_type, message, payload_json, created_at FROM match_events WHERE match_id = :mid AND id > :eid ORDER BY id ASC");
                $evStmt->execute([':mid' => $matchId, ':eid' => $sinceEventId]);
                $pdo->commit();
                return [
                    'ok' => true,
                    'timed_out' => true,
                    'snapshot' => self::projectStateForViewer($pdo, $matchRow, $state, $actorSlot, $playersMeta),
                    'events' => $evStmt->fetchAll(PDO::FETCH_ASSOC),
                ];
            }

            if ($matchRow['status'] !== 'active') {
                $pdo->rollBack();
                return ['ok' => false, 'error' => 'La partida ya ha finalizado.'];
            }

            if (!in_array($action, ['surrender', 'abandon', 'leave_lone_match'], true)) {
                self::clearPlayerDisconnectedInTransaction($pdo, $matchRow, $state, $actorSlot, $playersMeta);
            }

            $p = &$state['players'][$actorSlot];
            $privateView = null;
            $logMsg = '';
            $eventType = $action;
            $highlight = ['actor' => $actorSlot, 'action' => $action, 'ts' => time()];

            switch ($action) {
                // =========================================================
                // 1. PREPARACIÓN Y MULLIGAN OFICIAL
                // =========================================================
                case 'keep_hand':
                    if ($state['phase'] !== 'setup' || $p['ready']) {
                        throw new RuntimeException('Ya confirmaste tu mano inicial.');
                    }
                    foreach (array_splice($p['deck'], 0, 5) as $sid) {
                        $p['security'][] = ['id' => $sid, 'face_up' => false];
                    }
                    $p['ready'] = true;
                    $logMsg = "{$actorName} conservó su mano inicial y colocó sus 5 cartas de Seguridad.";
                    if ($state['players'][1]['ready'] && $state['players'][2]['ready']) {
                        $state['phase'] = 'breeding';
                        $matchRow['phase'] = 'breeding';
                        self::resetTurnTimer($pdo, $matchRow);
                        $tpName = $playersMeta[(int)$state['turn_player']]['username'];
                        $logMsg .= " ¡Ambos listos! Inicia el Turno 1 de {$tpName}.";
                    }
                    break;

                case 'mulligan':
                    if ($state['phase'] !== 'setup' || $p['ready'] || $p['mulligan_used']) {
                        throw new RuntimeException('No puedes realizar Mulligan en este momento.');
                    }
                    foreach ($p['hand'] as $h) {
                        $p['deck'][] = $h['id'];
                    }
                    $p['hand'] = [];
                    self::cryptoShuffle($p['deck']);
                    foreach (array_splice($p['deck'], 0, 5) as $hid) {
                        $p['hand'][] = ['id' => $hid, 'revealed' => false];
                    }
                    foreach (array_splice($p['deck'], 0, 5) as $sid) {
                        $p['security'][] = ['id' => $sid, 'face_up' => false];
                    }
                    $p['mulligan_used'] = true;
                    $p['ready'] = true;
                    $logMsg = "{$actorName} realizó Mulligan, robó 5 nuevas cartas y colocó sus 5 cartas de Seguridad.";
                    if ($state['players'][1]['ready'] && $state['players'][2]['ready']) {
                        $state['phase'] = 'breeding';
                        $matchRow['phase'] = 'breeding';
                        self::resetTurnTimer($pdo, $matchRow);
                        $tpName = $playersMeta[(int)$state['turn_player']]['username'];
                        $logMsg .= " ¡Ambos listos! Inicia el Turno 1 de {$tpName}.";
                    }
                    break;

                // =========================================================
                // 2. MEMORIA, FASES, TURNO Y DADOS
                // =========================================================
                case 'set_memory':
                    $rel = max(-10, min(10, (int)($params['relative_value'] ?? 0)));
                    $newRaw = ($actorSlot === 1) ? $rel : -$rel;
                    $state['memory'] = $newRaw;
                    if ($rel > 0) {
                        $desc = "{$rel} a favor de {$actorName}";
                    } elseif ($rel < 0) {
                        $desc = abs($rel) . " a favor de {$rivalName}";
                    } else {
                        $desc = "0 (Centro)";
                    }
                    $logMsg = "{$actorName} fijó la Memoria en {$desc}.";
                    $highlight['memory_raw'] = $newRaw;
                    break;

                case 'adjust_memory':
                    $deltaRel = max(-10, min(10, (int)($params['delta'] ?? 0)));
                    if ($deltaRel === 0) {
                        throw new RuntimeException('Variación de memoria inválida.');
                    }
                    $curRel = ($actorSlot === 1) ? (int)$state['memory'] : -(int)$state['memory'];
                    $nextRel = max(-10, min(10, $curRel + $deltaRel));
                    $newRaw = ($actorSlot === 1) ? $nextRel : -$nextRel;
                    $state['memory'] = $newRaw;
                    if ($nextRel > 0) {
                        $desc = "{$nextRel} a favor de {$actorName}";
                    } elseif ($nextRel < 0) {
                        $desc = abs($nextRel) . " a favor de {$rivalName}";
                    } else {
                        $desc = "0 (Centro)";
                    }
                    $reasonTag = Security::cleanString($params['reason'] ?? '', 36);
                    $rTxt = $reasonTag !== '' ? " ({$reasonTag})" : '';
                    $signTxt = $deltaRel > 0 ? "+{$deltaRel}" : (string)$deltaRel;
                    $logMsg = "⚖️ {$actorName} ajustó Memoria {$signTxt}{$rTxt} → {$desc}.";
                    $highlight['memory_raw'] = $newRaw;
                    break;

                case 'set_phase':
                    if ($state['phase'] === 'setup') {
                        throw new RuntimeException('Ambos jugadores deben confirmar su mano primero.');
                    }
                    $allowedPhases = ['unsuspend', 'draw', 'breeding', 'main', 'end'];
                    $ph = (string)($params['phase'] ?? 'main');
                    if (!in_array($ph, $allowedPhases, true)) {
                        throw new RuntimeException('Fase inválida.');
                    }
                    $state['phase'] = $ph;
                    $matchRow['phase'] = $ph;
                    $labels = [
                        'unsuspend' => 'Unsuspend Phase (Activar)',
                        'draw' => 'Draw Phase (Robo)',
                        'breeding' => 'Breeding Phase (Crianza)',
                        'main' => 'Main Phase (Principal)',
                        'end' => 'End of Turn (Fin de Turno)',
                    ];
                    $logMsg = "{$actorName} cambió a {$labels[$ph]}.";
                    break;

                case 'pass_turn':
                    if ($state['phase'] === 'setup') {
                        throw new RuntimeException('Completa la preparación inicial antes de pasar turno.');
                    }
                    $giveThree = !empty($params['give_three']);
                    if ($giveThree) {
                        // Fijar 3 de memoria en el lado del rival
                        $state['memory'] = ($actorSlot === 1) ? -3 : 3;
                    }
                    $state['turn_player'] = $rivalSlot;
                    $state['turn_number'] = (int)$state['turn_number'] + 1;
                    $state['phase'] = 'unsuspend';
                    $state['combat'] = null;
                    $matchRow['turn_player'] = $rivalSlot;
                    $matchRow['turn_number'] = $state['turn_number'];
                    $matchRow['phase'] = 'unsuspend';
                    $newTurnSec = self::resetTurnTimer($pdo, $matchRow);
                    $memNote = $giveThree ? " (dejando a {$rivalName} en 3 de Memoria)" : '';
                    $logMsg = "{$actorName} pasó el turno{$memNote}. ¡Inicia el Turno {$state['turn_number']} de {$rivalName}! (Reloj reiniciado a " . self::formatMmSs($newTurnSec) . ").";
                    break;

                case 'unsuspend_all':
                    $cnt = 0;
                    foreach ($p['battle'] as &$st) {
                        if (!empty($st['suspended'])) {
                            $st['suspended'] = false;
                            $cnt++;
                        }
                    }
                    unset($st);
                    if ($p['breeding'] && !empty($p['breeding']['suspended'])) {
                        $p['breeding']['suspended'] = false;
                        $cnt++;
                    }
                    $logMsg = "{$actorName} activó (enderezó) {$cnt} carta(s) en su campo.";
                    break;

                case 'roll_die':
                    $val = Security::randomizer()->getInt(1, 6);
                    $logMsg = "🎲 {$actorName} lanzó un dado de 6 caras y obtuvo: {$val}.";
                    break;

                case 'flip_coin':
                    $coin = Security::randomizer()->getInt(0, 1) === 1 ? 'CARA' : 'CRUZ';
                    $logMsg = "🪙 {$actorName} lanzó una moneda y salió: {$coin}.";
                    break;

                // =========================================================
                // 3. MAZO PRINCIPAL Y DIGI-EGGS
                // =========================================================
                case 'draw':
                    $count = max(1, min(10, (int)($params['count'] ?? 1)));
                    $avail = count($p['deck']);
                    if ($avail === 0) {
                        $logMsg = "⚠️ {$actorName} intentó robar carta, pero su Mazo Principal está vacío (0 cartas).";
                        break;
                    }
                    $actual = min($count, $avail);
                    foreach (array_splice($p['deck'], 0, $actual) as $did) {
                        $p['hand'][] = ['id' => $did, 'revealed' => false];
                    }
                    $logMsg = "{$actorName} robó {$actual} carta(s) de su Mazo.";
                    break;

                case 'mill_top':
                    $count = max(1, min(10, (int)($params['count'] ?? 1)));
                    $actual = min($count, count($p['deck']));
                    if ($actual === 0) {
                        throw new RuntimeException('Tu Mazo Principal está vacío.');
                    }
                    $names = [];
                    foreach (array_splice($p['deck'], 0, $actual) as $mid) {
                        array_unshift($p['trash'], $mid);
                        $cInfo = $state['cards'][$mid];
                        $names[] = "{$cInfo['name']} ({$cInfo['card_number']})";
                    }
                    $logMsg = "{$actorName} envió el tope ({$actual}) de su Mazo al Trash: " . implode(', ', $names) . ".";
                    break;

                case 'reveal_top':
                    $count = max(1, min(10, (int)($params['count'] ?? 1)));
                    $actual = min($count, count($p['deck']));
                    if ($actual === 0) {
                        throw new RuntimeException('Tu Mazo Principal está vacío.');
                    }
                    $names = [];
                    foreach (array_splice($p['deck'], 0, $actual) as $rid) {
                        $p['revealed'][] = $rid;
                        $cInfo = $state['cards'][$rid];
                        $names[] = "{$cInfo['name']} ({$cInfo['card_number']})";
                    }
                    $logMsg = "{$actorName} reveló {$actual} carta(s) del tope de su Mazo: " . implode(', ', $names) . ".";
                    break;

                case 'peek_deck':
                    $mode = (string)($params['mode'] ?? 'top');
                    if (empty($p['deck'])) {
                        throw new RuntimeException('Tu Mazo Principal está vacío.');
                    }
                    if ($mode === 'all') {
                        $slice = $p['deck'];
                        $logMsg = "🔍 {$actorName} está buscando cartas dentro de su Mazo Principal completo (" . count($slice) . " cartas).";
                    } else {
                        $cnt = max(1, min(15, (int)($params['count'] ?? 3)));
                        $slice = array_slice($p['deck'], 0, $cnt);
                        $logMsg = "🔍 {$actorName} miró en privado las " . count($slice) . " carta(s) superiores de su Mazo.";
                    }
                    $cns = [];
                    foreach ($slice as $sid) {
                        $cns[] = $state['cards'][$sid]['card_number'];
                    }
                    $cat = CardService::getCardsMap($cns);
                    $myRarMap = [];
                    if (!empty($cns)) {
                        $uCns = array_values(array_unique($cns));
                        $ph = implode(',', array_fill(0, count($uCns), '?'));
                        $rStmt = $pdo->prepare("SELECT card_number, unlocked_rarity FROM user_cards WHERE user_id = ? AND card_number IN ($ph)");
                        $rStmt->execute(array_merge([$userId], $uCns));
                        foreach ($rStmt->fetchAll(PDO::FETCH_ASSOC) as $rr) {
                            $myRarMap[$rr['card_number']] = (string)$rr['unlocked_rarity'];
                        }
                    }
                    $items = [];
                    foreach ($slice as $idx => $sid) {
                        $cn = $state['cards'][$sid]['card_number'];
                        $cardObj = $cat[$cn] ?? ['card_number' => $cn, 'name' => $cn, 'rarity' => 'C'];
                        $cardObj['catalog_rarity'] = $cardObj['rarity'] ?? 'C';
                        $cardObj['rarity'] = $myRarMap[$cn] ?? 'C';
                        $items[] = [
                            'id' => $sid,
                            'position' => $idx + 1,
                            'card' => $cardObj,
                        ];
                    }
                    $privateView = ['zone' => 'deck', 'mode' => $mode, 'cards' => $items];
                    break;

                case 'shuffle_deck':
                    self::cryptoShuffle($p['deck']);
                    $logMsg = "🔀 {$actorName} barajó su Mazo Principal (" . count($p['deck']) . " cartas).";
                    break;

                case 'peek_egg_deck':
                    if (empty($p['egg_deck'])) {
                        throw new RuntimeException('Tu Digi-Egg Deck está vacío.');
                    }
                    $cns = [];
                    foreach ($p['egg_deck'] as $eid) {
                        $cns[] = $state['cards'][$eid]['card_number'];
                    }
                    $cat = CardService::getCardsMap($cns);
                    $myRarMap = [];
                    if (!empty($cns)) {
                        $uCns = array_values(array_unique($cns));
                        $ph = implode(',', array_fill(0, count($uCns), '?'));
                        $rStmt = $pdo->prepare("SELECT card_number, unlocked_rarity FROM user_cards WHERE user_id = ? AND card_number IN ($ph)");
                        $rStmt->execute(array_merge([$userId], $uCns));
                        foreach ($rStmt->fetchAll(PDO::FETCH_ASSOC) as $rr) {
                            $myRarMap[$rr['card_number']] = (string)$rr['unlocked_rarity'];
                        }
                    }
                    $items = [];
                    foreach ($p['egg_deck'] as $idx => $eid) {
                        $cn = $state['cards'][$eid]['card_number'];
                        $cardObj = $cat[$cn] ?? ['card_number' => $cn, 'name' => $cn, 'rarity' => 'C'];
                        $cardObj['catalog_rarity'] = $cardObj['rarity'] ?? 'C';
                        $cardObj['rarity'] = $myRarMap[$cn] ?? 'C';
                        $items[] = [
                            'id' => $eid,
                            'position' => $idx + 1,
                            'card' => $cardObj,
                        ];
                    }
                    $privateView = ['zone' => 'egg_deck', 'mode' => 'all', 'cards' => $items];
                    $logMsg = "🥚🔍 {$actorName} inspeccionó su Digi-Egg Deck (" . count($items) . " cartas).";
                    break;

                case 'shuffle_egg_deck':
                    self::cryptoShuffle($p['egg_deck']);
                    $logMsg = "🔀🥚 {$actorName} barajó su Digi-Egg Deck (" . count($p['egg_deck']) . " cartas).";
                    break;

                case 'reveal_and_take':
                    $rawIds = is_array($params['instance_ids'] ?? null) ? $params['instance_ids'] : [];
                    if (empty($rawIds) && !empty($params['instance_id'])) {
                        $rawIds = [$params['instance_id']];
                    }
                    $pickedNames = [];
                    foreach (array_slice($rawIds, 0, 5) as $rawId) {
                        $cid = Security::cleanString((string)$rawId, 24);
                        $dIdx = array_search($cid, $p['deck'], true);
                        if ($dIdx === false) {
                            $dIdx = array_search($cid, $p['revealed'], true);
                            if ($dIdx !== false) {
                                array_splice($p['revealed'], $dIdx, 1);
                            } else {
                                continue;
                            }
                        } else {
                            array_splice($p['deck'], $dIdx, 1);
                        }
                        $p['hand'][] = ['id' => $cid, 'revealed' => true];
                        $cInfo = $state['cards'][$cid];
                        $pickedNames[] = "{$cInfo['name']} ({$cInfo['card_number']})";
                    }
                    if (empty($pickedNames)) {
                        throw new RuntimeException('La carta seleccionada ya no se encuentra en el Mazo.');
                    }
                    $doShuffle = !isset($params['shuffle_after']) || !empty($params['shuffle_after']);
                    if ($doShuffle) {
                        self::cryptoShuffle($p['deck']);
                    }
                    $shufTxt = $doShuffle ? ' y barajó su Mazo Principal' : '';
                    $logMsg = "📢✋ {$actorName} mostró al rival y añadió a su Mano: " . implode(', ', $pickedNames) . "{$shufTxt}.";
                    break;

                case 'return_ordered':
                    $rawIds = is_array($params['instance_ids'] ?? null) ? $params['instance_ids'] : [];
                    $dest = Security::cleanString($params['destination'] ?? 'deck_bottom', 24);
                    if (!in_array($dest, ['deck_bottom', 'deck_top', 'security_bottom', 'security_top', 'egg_bottom', 'egg_top'], true)) {
                        throw new RuntimeException('Destino de ordenamiento inválido.');
                    }
                    $detached = [];
                    foreach ($rawIds as $rawId) {
                        $cid = Security::cleanString((string)$rawId, 24);
                        $inst = $state['cards'][$cid] ?? null;
                        if (!$inst || (int)$inst['owner'] !== $actorSlot) {
                            continue;
                        }
                        $fz = '';
                        if (self::detachOwnedCard($p, $cid, $fz)) {
                            $detached[] = $cid;
                        }
                    }
                    if (empty($detached)) {
                        throw new RuntimeException('No hay cartas válidas para ordenar.');
                    }
                    if (in_array($dest, ['deck_top', 'security_top', 'egg_top'], true)) {
                        // Para que el 1.º elegido quede arriba del todo, insertar en orden inverso al tope
                        foreach (array_reverse($detached) as $cid) {
                            self::placeCardIntoSimpleZone($state, $actorSlot, $cid, $dest, false);
                        }
                    } else {
                        foreach ($detached as $cid) {
                            self::placeCardIntoSimpleZone($state, $actorSlot, $cid, $dest, false);
                        }
                    }
                    $dNames = [
                        'deck_bottom' => 'el fondo de su Mazo',
                        'deck_top' => 'el tope de su Mazo',
                        'security_bottom' => 'el fondo de su Seguridad',
                        'security_top' => 'el tope de su Seguridad',
                        'egg_bottom' => 'el fondo de su Digi-Egg Deck',
                        'egg_top' => 'el tope de su Digi-Egg Deck',
                    ];
                    $logMsg = "📚 {$actorName} colocó " . count($detached) . " carta(s) en el orden elegido en {$dNames[$dest]}.";
                    break;

                case 'hatch_egg':
                    if ($p['breeding'] !== null) {
                        throw new RuntimeException('Ya tienes un Digimon en el Breeding Area (Guardería).');
                    }
                    if (empty($p['egg_deck'])) {
                        throw new RuntimeException('No quedan cartas en tu Digi-Egg Deck.');
                    }
                    $eggId = array_shift($p['egg_deck']);
                    $uid = 'st_' . $state['next_stack_seq']++;
                    $p['breeding'] = [
                        'uid' => $uid,
                        'top' => $eggId,
                        'sources' => [],
                        'links' => [],
                        'badges' => [],
                        'suspended' => false,
                        'zone_kind' => 'digimon',
                        'dp_mod' => 0,
                        'sec_mod' => 0,
                        'note' => '',
                        'entered_turn' => (int)$state['turn_number'],
                    ];
                    $cInfo = $state['cards'][$eggId];
                    $logMsg = "🥚 {$actorName} eclosionó {$cInfo['name']} ({$cInfo['card_number']}) en su Breeding Area.";
                    $highlight['stack_uid'] = $uid;
                    break;

                case 'recovery':
                    if (empty($p['deck'])) {
                        throw new RuntimeException('Tu Mazo Principal está vacío.');
                    }
                    $pos = ($params['position'] ?? 'top') === 'bottom' ? 'security_bottom' : 'security_top';
                    $cid = array_shift($p['deck']);
                    self::placeCardIntoSimpleZone($state, $actorSlot, $cid, $pos, false);
                    $posLabel = $pos === 'security_bottom' ? 'al fondo' : 'al tope';
                    $logMsg = "🛡️ {$actorName} realizó <Recovery +1 (Deck)> colocando 1 carta {$posLabel} de su Seguridad.";
                    break;

                // =========================================================
                // 4. SEGURIDAD Y MANO
                // =========================================================
                case 'security_check':
                    if (empty($p['security'])) {
                        $logMsg = "⚡ {$actorName} recibió un impacto directo sin cartas en Seguridad (0 restantes).";
                        break;
                    }
                    $fromBottom = !empty($params['from_bottom']);
                    $secItem = $fromBottom ? array_pop($p['security']) : array_shift($p['security']);
                    $sid = $secItem['id'];
                    $p['revealed'][] = $sid;
                    $cInfo = $state['cards'][$sid];
                    $posTxt = $fromBottom ? 'inferior' : 'superior';
                    $logMsg = "🛡️ ¡Security Check en Seguridad {$posTxt} de {$actorName}! Reveló: {$cInfo['name']} ({$cInfo['card_number']}).";
                    $highlight['card_id'] = $sid;
                    break;

                case 'inspect_security':
                    if (empty($p['security'])) {
                        throw new RuntimeException('No tienes cartas en Seguridad.');
                    }
                    $cns = [];
                    foreach ($p['security'] as $s) {
                        $cns[] = $state['cards'][$s['id']]['card_number'];
                    }
                    $cat = CardService::getCardsMap($cns);
                    $myRarMap = [];
                    if (!empty($cns)) {
                        $uCns = array_values(array_unique($cns));
                        $ph = implode(',', array_fill(0, count($uCns), '?'));
                        $rStmt = $pdo->prepare("SELECT card_number, unlocked_rarity FROM user_cards WHERE user_id = ? AND card_number IN ($ph)");
                        $rStmt->execute(array_merge([$userId], $uCns));
                        foreach ($rStmt->fetchAll(PDO::FETCH_ASSOC) as $rr) {
                            $myRarMap[$rr['card_number']] = (string)$rr['unlocked_rarity'];
                        }
                    }
                    $items = [];
                    foreach ($p['security'] as $idx => $s) {
                        $cn = $state['cards'][$s['id']]['card_number'];
                        $cardObj = $cat[$cn] ?? ['card_number' => $cn, 'name' => $cn, 'rarity' => 'C'];
                        $cardObj['catalog_rarity'] = $cardObj['rarity'] ?? 'C';
                        $cardObj['rarity'] = $myRarMap[$cn] ?? 'C';
                        $items[] = [
                            'id' => $s['id'],
                            'position' => $idx + 1,
                            'face_up' => (bool)$s['face_up'],
                            'card' => $cardObj,
                        ];
                    }
                    $privateView = ['zone' => 'security', 'cards' => $items];
                    $logMsg = "🔍 {$actorName} miró el contenido de su pila de Seguridad (" . count($items) . " cartas).";
                    break;

                case 'flip_security':
                    $instId = Security::cleanString($params['instance_id'] ?? '', 24);
                    $found = false;
                    foreach ($p['security'] as &$s) {
                        if ($s['id'] === $instId) {
                            $s['face_up'] = !$s['face_up'];
                            $found = true;
                            $cInfo = $state['cards'][$instId];
                            $logMsg = $s['face_up']
                                ? "{$actorName} puso boca arriba en su Seguridad a {$cInfo['name']} ({$cInfo['card_number']})."
                                : "{$actorName} puso boca abajo una carta de su Seguridad.";
                            break;
                        }
                    }
                    unset($s);
                    if (!$found) {
                        throw new RuntimeException('Carta de Seguridad no encontrada.');
                    }
                    break;

                case 'shuffle_security':
                    foreach ($p['security'] as &$s) {
                        $s['face_up'] = false;
                    }
                    unset($s);
                    self::cryptoShuffle($p['security']);
                    $logMsg = "🔀 {$actorName} puso boca abajo y barajó su pila de Seguridad (" . count($p['security']) . " cartas).";
                    break;

                case 'toggle_hand_reveal':
                    $instId = Security::cleanString($params['instance_id'] ?? '', 24);
                    $found = false;
                    foreach ($p['hand'] as &$h) {
                        if ($h['id'] === $instId) {
                            $h['revealed'] = !$h['revealed'];
                            $found = true;
                            $cInfo = $state['cards'][$instId];
                            $logMsg = $h['revealed']
                                ? "👁️ {$actorName} mostró de su Mano: {$cInfo['name']} ({$cInfo['card_number']})."
                                : "{$actorName} dejó de mostrar una carta de su Mano.";
                            break;
                        }
                    }
                    unset($h);
                    if (!$found) {
                        throw new RuntimeException('Carta no encontrada en tu mano.');
                    }
                    break;

                case 'reveal_all_hand':
                    $show = !empty($params['reveal']);
                    foreach ($p['hand'] as &$h) {
                        $h['revealed'] = $show;
                    }
                    unset($h);
                    $handTotal = count($p['hand']);
                    $logMsg = $show
                        ? "👁️ {$actorName} reveló toda su Mano ({$handTotal} cartas)."
                        : "{$actorName} ocultó su Mano.";
                    break;

                case 'shuffle_hand':
                    foreach ($p['hand'] as &$h) {
                        $h['revealed'] = false;
                    }
                    unset($h);
                    self::cryptoShuffle($p['hand']);
                    $logMsg = "🔀 {$actorName} mezcló el orden de las cartas de su Mano.";
                    break;

                case 'discard_random_hand':
                    if (empty($p['hand'])) {
                        throw new RuntimeException('Tu Mano está vacía.');
                    }
                    $cnt = max(1, min(5, (int)($params['count'] ?? 1)));
                    $actual = min($cnt, count($p['hand']));
                    $discardedNames = [];
                    for ($i = 0; $i < $actual; $i++) {
                        $rIdx = Security::randomizer()->getInt(0, count($p['hand']) - 1);
                        $item = array_splice($p['hand'], $rIdx, 1)[0];
                        array_unshift($p['trash'], $item['id']);
                        $cInfo = $state['cards'][$item['id']];
                        $discardedNames[] = "{$cInfo['name']} ({$cInfo['card_number']})";
                    }
                    $logMsg = "🎲🗑️ {$actorName} descartó al azar de su Mano: " . implode(', ', $discardedNames) . ".";
                    break;

                // =========================================================
                // 5. MOVIMIENTO UNIVERSAL SANDBOX ENTRE TODAS LAS ZONAS
                // =========================================================
                case 'move_card':
                    $instId = Security::cleanString($params['instance_id'] ?? '', 24);
                    $to = Security::cleanString($params['to'] ?? '', 32);
                    $inst = $state['cards'][$instId] ?? null;
                    if (!$inst || (int)$inst['owner'] !== $actorSlot) {
                        throw new RuntimeException('No puedes mover esa carta.');
                    }

                    $fromZone = '';
                    if (!self::detachOwnedCard($p, $instId, $fromZone)) {
                        throw new RuntimeException('La carta ya no está en la zona origen.');
                    }

                    $cardLabel = "{$inst['name']} ({$inst['card_number']})";
                    $fromLabels = [
                        'hand' => 'su Mano',
                        'revealed' => 'Zona de Revelación',
                        'trash' => 'el Trash',
                        'security' => 'su Seguridad',
                        'deck' => 'su Mazo',
                        'egg_deck' => 'su Digi-Egg Deck',
                        'breeding' => 'su Breeding Area',
                        'breeding_source' => 'las fuentes de evolución en Breeding',
                        'battle' => 'el Campo de Batalla',
                        'battle_source' => 'las fuentes de evolución',
                    ];
                    $fromTxt = $fromLabels[$fromZone] ?? $fromZone;
                    $wasPublicOrigin = in_array($fromZone, ['revealed', 'trash', 'breeding', 'breeding_source', 'battle', 'battle_source'], true);

                    if ($to === 'battle') {
                        if (count($p['battle']) >= 18) {
                            throw new RuntimeException('Demasiadas cartas desplegadas en el Battle Area.');
                        }
                        $uid = 'st_' . $state['next_stack_seq']++;
                        $zk = !empty($params['zone_kind']) && in_array($params['zone_kind'], ['digimon', 'tamer', 'delay'], true)
                            ? $params['zone_kind']
                            : self::detectZoneKind($pdo, $inst);
                        $p['battle'][] = [
                            'uid' => $uid,
                            'top' => $instId,
                            'sources' => [],
                            'links' => [],
                            'badges' => [],
                            'suspended' => !empty($params['suspended']),
                            'zone_kind' => $zk,
                            'dp_mod' => 0,
                            'sec_mod' => 0,
                            'note' => '',
                            'entered_turn' => (int)$state['turn_number'],
                        ];
                        $logMsg = "{$actorName} jugó {$cardLabel} desde {$fromTxt} al Battle Area.";
                        $highlight['stack_uid'] = $uid;
                    } elseif ($to === 'breeding') {
                        if ($p['breeding'] !== null) {
                            throw new RuntimeException('El Breeding Area ya está ocupado (usa Digievolucionar o Promover).');
                        }
                        $uid = 'st_' . $state['next_stack_seq']++;
                        $p['breeding'] = [
                            'uid' => $uid,
                            'top' => $instId,
                            'sources' => [],
                            'links' => [],
                            'badges' => [],
                            'suspended' => false,
                            'zone_kind' => 'digimon',
                            'dp_mod' => 0,
                            'sec_mod' => 0,
                            'note' => '',
                            'entered_turn' => (int)$state['turn_number'],
                        ];
                        $logMsg = "{$actorName} colocó {$cardLabel} desde {$fromTxt} en su Breeding Area.";
                        $highlight['stack_uid'] = $uid;
                    } elseif ($to === 'digivolve' || $to === 'source_bottom' || $to === 'source_top') {
                        $targetUid = Security::cleanString($params['target_uid'] ?? '', 32);
                        $ref = self::findStackRef($p, $targetUid);
                        if (!$ref) {
                            throw new RuntimeException('Pila objetivo no encontrada para evolucionar / añadir fuente.');
                        }
                        if ($ref['zone'] === 'breeding') {
                            $targetStack = &$p['breeding'];
                        } else {
                            $targetStack = &$p['battle'][$ref['index']];
                        }
                        $prevTopInfo = $state['cards'][$targetStack['top']];
                        if (!empty($prevTopInfo['is_token']) || !empty($inst['is_token'])) {
                            throw new RuntimeException('Según las reglas oficiales, las cartas Token no pueden digievolucionar ni tener cartas apiladas debajo.');
                        }
                        $prevLabel = "{$prevTopInfo['name']} ({$prevTopInfo['card_number']})";

                        if ($to === 'digivolve') {
                            $targetStack['sources'][] = $targetStack['top'];
                            $targetStack['top'] = $instId;
                            $targetStack['zone_kind'] = 'digimon';
                            $drawBonus = !empty($params['draw_bonus']);
                            $bonusTxt = '';
                            if ($drawBonus && !empty($p['deck'])) {
                                $drawnId = array_shift($p['deck']);
                                $p['hand'][] = ['id' => $drawnId, 'revealed' => false];
                                $bonusTxt = ' y robó 1 carta por evolución';
                            }
                            $logMsg = "🧬 {$actorName} digievolucionó a {$prevLabel} en {$cardLabel}{$bonusTxt}.";
                            if (in_array((string)$matchRow['match_type'], ['casual', 'ranked'], true)) {
                                ProgressionService::recordMissionProgressInTransaction($pdo, $userId, 'digivolutions', 1);
                            }
                        } elseif ($to === 'source_bottom') {
                            array_unshift($targetStack['sources'], $instId);
                            $logMsg = "{$actorName} colocó {$cardLabel} como fuente de evolución inferior debajo de {$prevLabel}.";
                        } else {
                            $targetStack['sources'][] = $instId;
                            $logMsg = "{$actorName} insertó {$cardLabel} como fuente de evolución debajo de {$prevLabel}.";
                        }
                        $highlight['stack_uid'] = $targetStack['uid'];
                        unset($targetStack);
                    } else {
                        $allowedSimple = ['hand', 'trash', 'revealed', 'deck_top', 'deck_bottom', 'egg_top', 'egg_bottom', 'security_top', 'security_bottom'];
                        if (!in_array($to, $allowedSimple, true)) {
                            throw new RuntimeException('Destino de movimiento inválido.');
                        }
                        $faceUp = !empty($params['face_up']);
                        self::placeCardIntoSimpleZone($state, $actorSlot, $instId, $to, $faceUp);

                        $destLabels = [
                            'hand' => 'su Mano',
                            'trash' => 'el Trash',
                            'revealed' => 'la Zona de Revelación',
                            'deck_top' => 'el tope de su Mazo',
                            'deck_bottom' => 'el fondo de su Mazo',
                            'egg_top' => 'el tope de su Digi-Egg Deck',
                            'egg_bottom' => 'el fondo de su Digi-Egg Deck',
                            'security_top' => 'el tope de su Seguridad',
                            'security_bottom' => 'el fondo de su Seguridad',
                        ];
                        $isPublicDest = in_array($to, ['trash', 'revealed'], true) || ($faceUp && str_starts_with($to, 'security_'));
                        $shownName = ($wasPublicOrigin || $isPublicDest) ? $cardLabel : '1 carta';
                        $logMsg = "{$actorName} movió {$shownName} desde {$fromTxt} hacia {$destLabels[$to]}.";
                    }
                    break;

                // =========================================================
                // 6. OPERACIONES DE PILAS EN CAMPO (BREEDING & BATTLE)
                // =========================================================
                case 'promote_breeding':
                    if (!$p['breeding']) {
                        throw new RuntimeException('No hay ningún Digimon en tu Breeding Area.');
                    }
                    $st = $p['breeding'];
                    $p['breeding'] = null;
                    $st['entered_turn'] = 0; // Promover desde Breeding permite atacar ese turno
                    $p['battle'][] = $st;
                    $cInfo = $state['cards'][$st['top']];
                    $logMsg = "🚀 {$actorName} promovió a {$cInfo['name']} ({$cInfo['card_number']}) del Breeding Area al Battle Area.";
                    $highlight['stack_uid'] = $st['uid'];
                    break;

                case 'move_stack_to_breeding':
                    if ($p['breeding'] !== null) {
                        throw new RuntimeException('Tu Breeding Area ya está ocupado.');
                    }
                    $uid = Security::cleanString($params['stack_uid'] ?? '', 32);
                    $ref = self::findStackRef($p, $uid);
                    if (!$ref || $ref['zone'] !== 'battle') {
                        throw new RuntimeException('Pila no encontrada en el Battle Area.');
                    }
                    $st = $p['battle'][$ref['index']];
                    array_splice($p['battle'], $ref['index'], 1);
                    $p['breeding'] = $st;
                    $cInfo = $state['cards'][$st['top']];
                    $logMsg = "{$actorName} movió a {$cInfo['name']} ({$cInfo['card_number']}) al Breeding Area.";
                    break;

                case 'toggle_suspend':
                    $uid = Security::cleanString($params['stack_uid'] ?? '', 32);
                    $ref = self::findStackRef($p, $uid);
                    if (!$ref) {
                        throw new RuntimeException('Carta en campo no encontrada.');
                    }
                    $st = ($ref['zone'] === 'breeding') ? $p['breeding'] : $p['battle'][$ref['index']];
                    $st['suspended'] = !$st['suspended'];
                    if ($ref['zone'] === 'breeding') {
                        $p['breeding'] = $st;
                    } else {
                        $p['battle'][$ref['index']] = $st;
                    }
                    $cInfo = $state['cards'][$st['top']];
                    $verb = $st['suspended'] ? 'suspendió (giró)' : 'activó (enderezó)';
                    $logMsg = "{$actorName} {$verb} a {$cInfo['name']} ({$cInfo['card_number']}).";
                    $highlight['stack_uid'] = $st['uid'];
                    break;

                case 'de_digivolve':
                    $uid = Security::cleanString($params['stack_uid'] ?? '', 32);
                    $steps = max(1, min(4, (int)($params['count'] ?? 1)));
                    $ref = self::findStackRef($p, $uid);
                    if (!$ref) {
                        throw new RuntimeException('Digimon no encontrado.');
                    }
                    $st = ($ref['zone'] === 'breeding') ? $p['breeding'] : $p['battle'][$ref['index']];
                    if (empty($st['sources'])) {
                        throw new RuntimeException('Este Digimon no tiene fuentes de evolución debajo para hacer <De-Digivolve>.');
                    }
                    $initialTopInfo = $state['cards'][$st['top']] ?? ['name' => 'Digimon', 'card_number' => ''];
                    $removedCount = 0;
                    $lvStmt = $pdo->prepare("SELECT level FROM cards WHERE card_number = :cn LIMIT 1");

                    for ($k = 0; $k < $steps; $k++) {
                        if (empty($st['sources'])) {
                            break;
                        }
                        // Regla oficial Digimon TCG: <De-Digivolve> se detiene si el Digimon ya es Lv.3
                        $curCn = (string)($state['cards'][$st['top']]['card_number'] ?? '');
                        if ($removedCount > 0 && $curCn !== '') {
                            $lvStmt->execute([':cn' => $curCn]);
                            $curLv = $lvStmt->fetchColumn();
                            if ($curLv !== false && $curLv !== null && (int)$curLv <= 3) {
                                break;
                            }
                        }
                        $oldTop = $st['top'];
                        $newTop = array_pop($st['sources']);
                        $st['top'] = $newTop;
                        self::placeCardIntoSimpleZone($state, $actorSlot, $oldTop, 'trash');
                        $removedCount++;
                    }
                    if ($removedCount === 0) {
                        throw new RuntimeException('No se pudo aplicar <De-Digivolve>.');
                    }
                    if ($ref['zone'] === 'breeding') {
                        $p['breeding'] = $st;
                    } else {
                        $p['battle'][$ref['index']] = $st;
                    }
                    $newInfo = $state['cards'][$st['top']];
                    $logMsg = "⬇️ {$actorName} aplicó <De-Digivolve {$removedCount}> sobre {$initialTopInfo['name']}, quedando {$newInfo['name']} ({$newInfo['card_number']}).";
                    $highlight['stack_uid'] = $st['uid'];
                    break;

                case 'strip_sources':
                    $uid = Security::cleanString($params['stack_uid'] ?? '', 32);
                    $fromEnd = ($params['from'] ?? 'bottom') === 'top' ? 'top' : 'bottom';
                    $cnt = max(1, min(10, (int)($params['count'] ?? 1)));
                    $dest = Security::cleanString($params['to'] ?? 'trash', 24);
                    if (!in_array($dest, ['trash', 'hand', 'deck_bottom', 'deck_top'], true)) {
                        $dest = 'trash';
                    }
                    $ref = self::findStackRef($p, $uid);
                    if (!$ref) {
                        throw new RuntimeException('Pila no encontrada.');
                    }
                    $st = ($ref['zone'] === 'breeding') ? $p['breeding'] : $p['battle'][$ref['index']];
                    if (empty($st['sources'])) {
                        throw new RuntimeException('Esta unidad no tiene fuentes debajo para quitar.');
                    }
                    $actual = min($cnt, count($st['sources']));
                    $strippedNames = [];
                    for ($i = 0; $i < $actual; $i++) {
                        $sid = ($fromEnd === 'top') ? array_pop($st['sources']) : array_shift($st['sources']);
                        self::placeCardIntoSimpleZone($state, $actorSlot, $sid, $dest, false);
                        $sInfo = $state['cards'][$sid] ?? ['name' => 'Carta', 'card_number' => ''];
                        $strippedNames[] = "{$sInfo['name']} ({$sInfo['card_number']})";
                    }
                    if ($ref['zone'] === 'breeding') {
                        $p['breeding'] = $st;
                    } else {
                        $p['battle'][$ref['index']] = $st;
                    }
                    $topInfo = $state['cards'][$st['top']];
                    $posLabel = $fromEnd === 'top' ? 'superior(es)' : 'inferior(es)';
                    $logMsg = "🧬🗑️ {$actorName} quitó {$actual} fuente(s) {$posLabel} de {$topInfo['name']}: " . implode(', ', $strippedNames) . ".";
                    $highlight['stack_uid'] = $st['uid'];
                    break;

                case 'dna_digivolve':
                    $instId = Security::cleanString($params['instance_id'] ?? '', 24);
                    $firstUid = Security::cleanString($params['first_stack_uid'] ?? '', 32);
                    $secondUid = Security::cleanString($params['second_stack_uid'] ?? '', 32);
                    if ($firstUid === '' || $secondUid === '' || $firstUid === $secondUid) {
                        throw new RuntimeException('Debes seleccionar 2 Digimon distintos en tu Battle Area para DNA Digivolve.');
                    }
                    $inst = $state['cards'][$instId] ?? null;
                    if (!$inst || (int)$inst['owner'] !== $actorSlot || !empty($inst['is_token'])) {
                        throw new RuntimeException('Carta de DNA Digivolve inválida.');
                    }
                    $ref1 = self::findStackRef($p, $firstUid);
                    $ref2 = self::findStackRef($p, $secondUid);
                    if (!$ref1 || $ref1['zone'] !== 'battle' || !$ref2 || $ref2['zone'] !== 'battle') {
                        throw new RuntimeException('Ambos materiales de DNA Digivolve deben estar en tu Battle Area.');
                    }
                    $st1 = $p['battle'][$ref1['index']];
                    $st2 = $p['battle'][$ref2['index']];
                    if (!empty($state['cards'][$st1['top']]['is_token']) || !empty($state['cards'][$st2['top']]['is_token'])) {
                        throw new RuntimeException('Los Tokens no pueden usarse para DNA Digivolve.');
                    }
                    $fz = '';
                    if (!self::detachOwnedCard($p, $instId, $fz)) {
                        throw new RuntimeException('La carta de DNA Digivolve ya no está disponible.');
                    }
                    // Recalcular índices tras detachOwnedCard
                    $ref1 = self::findStackRef($p, $firstUid);
                    $ref2 = self::findStackRef($p, $secondUid);
                    if (!$ref1 || !$ref2) {
                        throw new RuntimeException('Materiales de DNA inválidos.');
                    }
                    $st1 = $p['battle'][$ref1['index']];
                    $st2 = $p['battle'][$ref2['index']];

                    // Enviar posibles Links previos al Trash según reglamento
                    foreach (array_merge($st1['links'] ?? [], $st2['links'] ?? []) as $lid) {
                        self::placeCardIntoSimpleZone($state, $actorSlot, $lid, 'trash');
                    }

                    // Orden oficial Jogress: pila 2 abajo + pila 1 arriba + nuevo Digimon activo y enderezado
                    $combinedSources = array_merge($st2['sources'], [$st2['top']], $st1['sources'], [$st1['top']]);
                    $idxs = [$ref1['index'], $ref2['index']];
                    rsort($idxs);
                    foreach ($idxs as $remIdx) {
                        array_splice($p['battle'], $remIdx, 1);
                    }

                    $newUid = 'st_' . $state['next_stack_seq']++;
                    $p['battle'][] = [
                        'uid' => $newUid,
                        'top' => $instId,
                        'sources' => $combinedSources,
                        'links' => [],
                        'badges' => [],
                        'suspended' => false,
                        'zone_kind' => 'digimon',
                        'dp_mod' => 0,
                        'sec_mod' => 0,
                        'note' => '',
                        'entered_turn' => 0, // En DNA Digivolve entra como nuevo Digimon evolucionado (sin mareo de invocación)
                    ];

                    $drawBonus = !isset($params['draw_bonus']) || !empty($params['draw_bonus']);
                    $bonusTxt = '';
                    if ($drawBonus && !empty($p['deck'])) {
                        $drawnId = array_shift($p['deck']);
                        $p['hand'][] = ['id' => $drawnId, 'revealed' => false];
                        $bonusTxt = ' y robó 1 carta';
                    }
                    if (in_array((string)$matchRow['match_type'], ['casual', 'ranked'], true)) {
                        ProgressionService::recordMissionProgressInTransaction($pdo, $userId, 'digivolutions', 1);
                    }

                    $n1 = $state['cards'][$st1['top']]['name'] ?? 'Digimon 1';
                    $n2 = $state['cards'][$st2['top']]['name'] ?? 'Digimon 2';
                    $logMsg = "🧬✨ ¡{$actorName} realizó DNA DIGIVOLVE uniendo a {$n1} + {$n2} en {$inst['name']} ({$inst['card_number']}){$bonusTxt}!";
                    $highlight['stack_uid'] = $newUid;
                    break;

                case 'digixros_play':
                    if (count($p['battle']) >= 18) {
                        throw new RuntimeException('Battle Area lleno.');
                    }
                    $instId = Security::cleanString($params['instance_id'] ?? '', 24);
                    $inst = $state['cards'][$instId] ?? null;
                    if (!$inst || (int)$inst['owner'] !== $actorSlot || !empty($inst['is_token'])) {
                        throw new RuntimeException('Carta principal inválida para DigiXros / Assembly.');
                    }
                    $rawMats = is_array($params['material_ids'] ?? null) ? $params['material_ids'] : [];
                    $fz = '';
                    if (!self::detachOwnedCard($p, $instId, $fz)) {
                        throw new RuntimeException('La carta principal ya no está disponible.');
                    }
                    $sources = [];
                    $matNames = [];
                    foreach (array_slice($rawMats, 0, 10) as $rm) {
                        $mid = Security::cleanString((string)$rm, 24);
                        if ($mid === '' || $mid === $instId) continue;
                        $mInst = $state['cards'][$mid] ?? null;
                        if (!$mInst || (int)$mInst['owner'] !== $actorSlot || !empty($mInst['is_token']) || !empty($mInst['is_egg'])) {
                            continue;
                        }
                        // Si el material era el tope de una pila en campo con fuentes, sus fuentes previas van al Trash
                        foreach ($p['battle'] as $bIdx => $bSt) {
                            if ($bSt['top'] === $mid) {
                                foreach ($bSt['sources'] as $oldSid) {
                                    self::placeCardIntoSimpleZone($state, $actorSlot, $oldSid, 'trash');
                                }
                                foreach (($bSt['links'] ?? []) as $oldLid) {
                                    self::placeCardIntoSimpleZone($state, $actorSlot, $oldLid, 'trash');
                                }
                                $p['battle'][$bIdx]['sources'] = [];
                                $p['battle'][$bIdx]['links'] = [];
                                break;
                            }
                        }
                        $mfz = '';
                        if (self::detachOwnedCard($p, $mid, $mfz)) {
                            $sources[] = $mid;
                            $matNames[] = $mInst['name'];
                        }
                    }
                    $newUid = 'st_' . $state['next_stack_seq']++;
                    $zk = self::detectZoneKind($pdo, $inst);
                    $p['battle'][] = [
                        'uid' => $newUid,
                        'top' => $instId,
                        'sources' => $sources,
                        'links' => [],
                        'badges' => [],
                        'suspended' => !empty($params['suspended']),
                        'zone_kind' => $zk,
                        'dp_mod' => 0,
                        'sec_mod' => 0,
                        'note' => '',
                        'entered_turn' => (int)$state['turn_number'],
                    ];
                    $mTxt = !empty($matNames) ? (' colocando debajo: ' . implode(', ', $matNames)) : '';
                    $logMsg = "⚡ {$actorName} desplegó a {$inst['name']} ({$inst['card_number']}) con DigiXros/Assembly{$mTxt}.";
                    $highlight['stack_uid'] = $newUid;
                    break;

                case 'attach_link':
                    $instId = Security::cleanString($params['instance_id'] ?? '', 24);
                    $targetUid = Security::cleanString($params['target_uid'] ?? '', 32);
                    $inst = $state['cards'][$instId] ?? null;
                    if (!$inst || (int)$inst['owner'] !== $actorSlot || !empty($inst['is_token'])) {
                        throw new RuntimeException('Carta inválida para enlazar (<Link>).');
                    }
                    $ref = self::findStackRef($p, $targetUid);
                    if (!$ref || $ref['zone'] !== 'battle') {
                        throw new RuntimeException('Selecciona un Digimon en tu Battle Area para aplicar <Link>.');
                    }
                    if (!empty($state['cards'][$p['battle'][$ref['index']]['top']]['is_token'])) {
                        throw new RuntimeException('Las cartas Token no pueden recibir <Link>.');
                    }
                    $fz = '';
                    if (!self::detachOwnedCard($p, $instId, $fz)) {
                        throw new RuntimeException('La carta de Link ya no está disponible.');
                    }
                    $ref = self::findStackRef($p, $targetUid);
                    if (!$ref) {
                        throw new RuntimeException('Digimon objetivo ya no se encuentra en el campo.');
                    }
                    $st = &$p['battle'][$ref['index']];
                    if (!isset($st['links'])) {
                        $st['links'] = [];
                    }
                    if (isset($params['replace_index']) && $params['replace_index'] !== '' && isset($st['links'][(int)$params['replace_index']])) {
                        $rIdx = (int)$params['replace_index'];
                        $oldLink = $st['links'][$rIdx];
                        array_splice($st['links'], $rIdx, 1);
                        self::placeCardIntoSimpleZone($state, $actorSlot, $oldLink, 'trash');
                    }
                    $st['links'][] = $instId;
                    if (!in_array('LINK', $st['badges'] ?? [], true)) {
                        $st['badges'][] = 'LINK';
                    }
                    $tInfo = $state['cards'][$st['top']];
                    unset($st);
                    $logMsg = "🔗 {$actorName} conectó (<Link>) {$inst['name']} ({$inst['card_number']}) a {$tInfo['name']}.";
                    $highlight['stack_uid'] = $targetUid;
                    break;

                case 'trash_stack':
                    $uid = Security::cleanString($params['stack_uid'] ?? '', 32);
                    $ref = self::findStackRef($p, $uid);
                    if (!$ref) {
                        throw new RuntimeException('Pila no encontrada.');
                    }
                    if ($ref['zone'] === 'breeding') {
                        $st = $p['breeding'];
                        $p['breeding'] = null;
                    } else {
                        $st = $p['battle'][$ref['index']];
                        array_splice($p['battle'], $ref['index'], 1);
                    }
                    $topInfo = $state['cards'][$st['top']] ?? ['name' => 'Digimon', 'card_number' => ''];
                    // Enviar fuentes, links y tope al Trash (o eliminar si es token)
                    foreach ($st['sources'] as $sid) {
                        self::placeCardIntoSimpleZone($state, $actorSlot, $sid, 'trash');
                    }
                    foreach (($st['links'] ?? []) as $lid) {
                        self::placeCardIntoSimpleZone($state, $actorSlot, $lid, 'trash');
                    }
                    self::placeCardIntoSimpleZone($state, $actorSlot, $st['top'], 'trash');
                    if ($state['combat'] && ($state['combat']['attacker_uid'] === $uid || $state['combat']['target_uid'] === $uid || $state['combat']['blocker_uid'] === $uid)) {
                        $state['combat'] = null;
                    }
                    $logMsg = "💥 {$actorName} envió a {$topInfo['name']} ({$topInfo['card_number']}) y sus fuentes al Trash.";
                    break;

                case 'bounce_stack':
                    $uid = Security::cleanString($params['stack_uid'] ?? '', 32);
                    $dest = Security::cleanString($params['to'] ?? 'hand', 24);
                    if (!in_array($dest, ['hand', 'deck_top', 'deck_bottom', 'security_top', 'security_bottom'], true)) {
                        throw new RuntimeException('Destino inválido.');
                    }
                    $ref = self::findStackRef($p, $uid);
                    if (!$ref) {
                        throw new RuntimeException('Pila no encontrada.');
                    }
                    if ($ref['zone'] === 'breeding') {
                        $st = $p['breeding'];
                        $p['breeding'] = null;
                    } else {
                        $st = $p['battle'][$ref['index']];
                        array_splice($p['battle'], $ref['index'], 1);
                    }
                    $topInfo = $state['cards'][$st['top']] ?? ['name' => 'Digimon', 'card_number' => ''];
                    // Regla oficial Digimon TCG: las fuentes y links debajo van al Trash cuando el Digimon vuelve a Mano/Mazo/Seguridad
                    foreach ($st['sources'] as $sid) {
                        self::placeCardIntoSimpleZone($state, $actorSlot, $sid, 'trash');
                    }
                    foreach (($st['links'] ?? []) as $lid) {
                        self::placeCardIntoSimpleZone($state, $actorSlot, $lid, 'trash');
                    }
                    $faceUpSec = !empty($params['face_up']) && str_starts_with($dest, 'security_');
                    self::placeCardIntoSimpleZone($state, $actorSlot, $st['top'], $dest, $faceUpSec);
                    $destLabels = [
                        'hand' => 'su Mano',
                        'deck_top' => 'el tope de su Mazo',
                        'deck_bottom' => 'el fondo de su Mazo',
                        'security_top' => 'el tope de su Seguridad',
                        'security_bottom' => 'el fondo de su Seguridad',
                    ];
                    $logMsg = "↩️ {$actorName} devolvió a {$topInfo['name']} ({$topInfo['card_number']}) a {$destLabels[$dest]} (sus fuentes fueron al Trash).";
                    break;

                case 'update_stack':
                    $uid = Security::cleanString($params['stack_uid'] ?? '', 32);
                    $ref = self::findStackRef($p, $uid);
                    if (!$ref) {
                        throw new RuntimeException('Carta no encontrada en campo.');
                    }
                    $st = ($ref['zone'] === 'breeding') ? $p['breeding'] : $p['battle'][$ref['index']];
                    if (!isset($st['badges']) || !is_array($st['badges'])) {
                        $st['badges'] = [];
                    }
                    if (isset($params['dp_mod'])) {
                        $st['dp_mod'] = max(-99000, min(99000, (int)$params['dp_mod']));
                    }
                    if (isset($params['sec_mod'])) {
                        $st['sec_mod'] = max(-10, min(10, (int)$params['sec_mod']));
                    }
                    if (isset($params['note'])) {
                        $st['note'] = Security::cleanString($params['note'], 50);
                    }
                    if (isset($params['badges']) && is_array($params['badges'])) {
                        $cleanBadges = [];
                        foreach ($params['badges'] as $rawB) {
                            $bCode = strtoupper(trim((string)$rawB));
                            if (in_array($bCode, self::ALLOWED_STACK_BADGES, true) && !in_array($bCode, $cleanBadges, true)) {
                                $cleanBadges[] = $bCode;
                            }
                            if (count($cleanBadges) >= 12) {
                                break;
                            }
                        }
                        $st['badges'] = $cleanBadges;
                    }
                    if (!empty($params['toggle_badge'])) {
                        $tb = strtoupper(trim((string)$params['toggle_badge']));
                        if (in_array($tb, self::ALLOWED_STACK_BADGES, true)) {
                            $bIdx = array_search($tb, $st['badges'], true);
                            if ($bIdx !== false) {
                                array_splice($st['badges'], $bIdx, 1);
                            } elseif (count($st['badges']) < 12) {
                                $st['badges'][] = $tb;
                            }
                        }
                    }
                    if ($ref['zone'] === 'breeding') {
                        $p['breeding'] = $st;
                    } else {
                        $p['battle'][$ref['index']] = $st;
                    }
                    $cInfo = $state['cards'][$st['top']];
                    $parts = [];
                    if ($st['dp_mod'] !== 0) {
                        $parts[] = ($st['dp_mod'] > 0 ? '+' : '') . $st['dp_mod'] . ' DP';
                    }
                    if ($st['sec_mod'] !== 0) {
                        $parts[] = 'Sec ' . ($st['sec_mod'] > 0 ? '+' : '') . $st['sec_mod'];
                    }
                    if (!empty($st['badges'])) {
                        $parts[] = '[' . implode(', ', $st['badges']) . ']';
                    }
                    if ($st['note'] !== '') {
                        $parts[] = "Nota: {$st['note']}";
                    }
                    $summaryMods = !empty($parts) ? implode(' · ', $parts) : 'sin modificadores activos';
                    $logMsg = "🏷️ {$actorName} actualizó estados de {$cInfo['name']}: {$summaryMods}.";
                    $highlight['stack_uid'] = $st['uid'];
                    break;

                case 'ping_target':
                    $tSlot = (int)($params['target_slot'] ?? $rivalSlot);
                    if (!in_array($tSlot, [1, 2], true)) {
                        $tSlot = $rivalSlot;
                    }
                    $sUid = Security::cleanString($params['stack_uid'] ?? '', 32);
                    $tLabel = Security::cleanString($params['target_label'] ?? 'Objetivo', 90) ?: 'Objetivo';
                    $reason = Security::cleanString($params['reason'] ?? 'Efecto', 60) ?: 'Efecto';
                    $state['target_ping'] = [
                        'by_slot' => $actorSlot,
                        'target_slot' => $tSlot,
                        'stack_uid' => $sUid,
                        'label' => $tLabel,
                        'reason' => $reason,
                        'ts' => time(),
                    ];
                    $ownerTxt = ($tSlot === $actorSlot) ? 'propio' : "de {$rivalName}";
                    $logMsg = "🎯 {$actorName} señala objetivo ({$reason}) sobre {$tLabel} {$ownerTxt}.";
                    if ($sUid !== '') {
                        $highlight['stack_uid'] = $sUid;
                    }
                    break;

                case 'add_global_effect':
                    $txt = Security::cleanString($params['text'] ?? '', 100);
                    if ($txt === '') {
                        throw new RuntimeException('Escribe el recordatorio del efecto global.');
                    }
                    if (!isset($state['global_effects']) || !is_array($state['global_effects'])) {
                        $state['global_effects'] = [];
                    }
                    if (count($state['global_effects']) >= 8) {
                        array_shift($state['global_effects']);
                    }
                    $geId = 'ge_' . time() . '_' . Security::randomizer()->getInt(10, 99);
                    $state['global_effects'][] = [
                        'id' => $geId,
                        'owner_slot' => $actorSlot,
                        'owner_name' => $actorName,
                        'text' => $txt,
                    ];
                    $logMsg = "🌐 {$actorName} activó recordatorio de efecto en mesa: «{$txt}».";
                    break;

                case 'remove_global_effect':
                    $geId = Security::cleanString($params['effect_id'] ?? '', 32);
                    $removedTxt = '';
                    foreach (($state['global_effects'] ?? []) as $gIdx => $ge) {
                        if (($ge['id'] ?? '') === $geId) {
                            $removedTxt = (string)($ge['text'] ?? '');
                            array_splice($state['global_effects'], $gIdx, 1);
                            break;
                        }
                    }
                    $logMsg = $removedTxt !== ''
                        ? "🌐 {$actorName} retiró el efecto global «{$removedTxt}»."
                        : "🌐 {$actorName} limpió un efecto global.";
                    break;

                case 'create_token':
                    $targetSide = ($params['target_side'] ?? 'mine') === 'rival' ? 'rival' : 'mine';
                    $destSlot = ($targetSide === 'rival') ? $rivalSlot : $actorSlot;
                    $destPlayer = &$state['players'][$destSlot];
                    if (count($destPlayer['battle']) >= 18) {
                        throw new RuntimeException('Límite de unidades en ese Battle Area alcanzado.');
                    }

                    $tokCode = strtoupper(Security::cleanString($params['token_code'] ?? '', 24));
                    $catalog = CardService::getOfficialTokensCatalog();
                    $preset = isset($catalog[$tokCode]) ? $catalog[$tokCode] : null;

                    if ($preset && $tokCode !== 'TOKEN-01') {
                        $tCode = $preset['card_number'];
                        $tName = $preset['name'];
                        $tColor = $preset['color'] ?? 'White';
                        $tLevel = $preset['level'];
                        $tPlayCost = $preset['play_cost'];
                        $tDp = $preset['dp'] ?? 3000;
                        $tStage = $preset['stage'] ?? 'Token';
                        $tAttr = $preset['attribute'] ?? 'Unknown';
                        $tTypes = $preset['digi_types'] ?? ['Token'];
                        $tEffect = $preset['main_effect'];
                        $tImg = $preset['image_url'];
                    } else {
                        $base = $catalog['TOKEN-01'] ?? null;
                        $tCode = 'TOKEN-01';
                        $tName = Security::cleanString($params['name'] ?? ($base['name'] ?? 'Token Digimon'), 50) ?: 'Token Digimon';
                        $tColor = Security::cleanString($params['color'] ?? 'White', 16) ?: 'White';
                        $tLevel = isset($params['level']) && $params['level'] !== '' && $params['level'] !== null
                            ? max(2, min(7, (int)$params['level']))
                            : null;
                        $tPlayCost = 0;
                        $tDp = max(0, min(50000, (int)($params['dp'] ?? 3000)));
                        $tStage = 'Token';
                        $tAttr = 'Unknown';
                        $tTypes = ['Token'];
                        $tEffect = $base['main_effect'] ?? 'Ficha de Token generada en partida (se elimina del juego al salir del campo).';
                        $tImg = $base['image_url'] ?? 'assets/cards/tokens/01-Token.png';
                    }

                    $qty = max(1, min(5, (int)($params['quantity'] ?? 1)));
                    $availSlots = max(0, 18 - count($destPlayer['battle']));
                    $qty = min($qty, $availSlots);
                    $enterSuspended = !empty($params['suspended']);
                    $lastUid = null;

                    for ($k = 0; $k < $qty; $k++) {
                        $tokId = 'tok_' . $state['next_token_seq']++;
                        $state['cards'][$tokId] = [
                            'id' => $tokId,
                            'owner' => $destSlot,
                            'card_number' => $tCode,
                            'name' => $tName,
                            'is_egg' => false,
                            'is_token' => true,
                            'token_data' => [
                                'card_number' => $tCode,
                                'name' => $tName,
                                'color' => $tColor,
                                'level' => $tLevel,
                                'play_cost' => $tPlayCost,
                                'dp' => $tDp,
                                'stage' => $tStage,
                                'attribute' => $tAttr,
                                'digi_types' => $tTypes,
                                'effect' => $tEffect,
                                'image_url' => $tImg,
                            ],
                        ];
                        $uid = 'st_' . $state['next_stack_seq']++;
                        $destPlayer['battle'][] = [
                            'uid' => $uid,
                            'top' => $tokId,
                            'sources' => [],
                            'suspended' => $enterSuspended,
                            'zone_kind' => 'digimon',
                            'dp_mod' => 0,
                            'sec_mod' => 0,
                            'note' => 'TOKEN',
                            'entered_turn' => (int)$state['turn_number'],
                        ];
                        $lastUid = $uid;
                    }
                    unset($destPlayer);

                    $sideTxt = ($targetSide === 'rival') ? "el Battle Area de {$rivalName}" : 'su Battle Area';
                    $suspTxt = $enterSuspended ? ' (Suspendido)' : '';
                    $lvTxt = $tLevel !== null ? "Lv.{$tLevel}, " : '';
                    $qtyTxt = $qty > 1 ? "{$qty}x " : '';
                    $logMsg = "✨ {$actorName} invocó {$qtyTxt}{$tName} ({$lvTxt}{$tDp} DP){$suspTxt} en {$sideTxt}.";
                    if ($lastUid) {
                        $highlight['stack_uid'] = $lastUid;
                    }
                    break;

                // =========================================================
                // 7. DECLARACIÓN VISUAL DE COMBATE Y BLOQUEO
                // =========================================================
                case 'declare_attack':
                    $attUid = Security::cleanString($params['attacker_uid'] ?? '', 32);
                    $ref = self::findStackRef($p, $attUid);
                    if (!$ref || $ref['zone'] !== 'battle') {
                        throw new RuntimeException('Selecciona un Digimon propio en el Battle Area para atacar.');
                    }
                    $noSuspend = !empty($params['no_suspend']);
                    if (!$noSuspend) {
                        $p['battle'][$ref['index']]['suspended'] = true;
                    }
                    $attInfo = $state['cards'][$p['battle'][$ref['index']]['top']];

                    $targetType = ($params['target_type'] ?? 'player') === 'digimon' ? 'digimon' : 'player';
                    $targetUid = null;
                    $targetLabel = "el Jugador / Seguridad de {$rivalName}";

                    if ($targetType === 'digimon') {
                        $tUid = Security::cleanString($params['target_uid'] ?? '', 32);
                        $rRef = self::findStackRef($state['players'][$rivalSlot], $tUid);
                        if (!$rRef || $rRef['zone'] !== 'battle') {
                            throw new RuntimeException('Digimon objetivo rival no encontrado.');
                        }
                        $targetUid = $tUid;
                        $tInfo = $state['cards'][$state['players'][$rivalSlot]['battle'][$rRef['index']]['top']];
                        $targetLabel = "{$tInfo['name']} ({$tInfo['card_number']}) de {$rivalName}";
                    }

                    $state['combat'] = [
                        'attacker_slot' => $actorSlot,
                        'attacker_uid' => $attUid,
                        'target_type' => $targetType,
                        'target_uid' => $targetUid,
                        'blocker_uid' => null,
                    ];
                    $logMsg = "⚔️ ¡{$actorName} declara ATAQUE con {$attInfo['name']} ({$attInfo['card_number']}) contra {$targetLabel}!";
                    break;

                case 'declare_block':
                    if (!$state['combat'] || (int)$state['combat']['attacker_slot'] === $actorSlot) {
                        throw new RuntimeException('No hay un ataque rival activo que bloquear.');
                    }
                    $blkUid = Security::cleanString($params['blocker_uid'] ?? '', 32);
                    $ref = self::findStackRef($p, $blkUid);
                    if (!$ref || $ref['zone'] !== 'battle') {
                        throw new RuntimeException('Selecciona un Digimon propio en Battle Area como Blocker.');
                    }
                    $p['battle'][$ref['index']]['suspended'] = true;
                    $state['combat']['blocker_uid'] = $blkUid;
                    $blkInfo = $state['cards'][$p['battle'][$ref['index']]['top']];
                    $logMsg = "🛡️ ¡{$actorName} activa <Blocker> con {$blkInfo['name']} ({$blkInfo['card_number']}) interceptando el ataque!";
                    break;

                case 'clear_combat':
                    $state['combat'] = null;
                    $logMsg = "{$actorName} cerró la declaración de combate actual.";
                    break;

                // =========================================================
                // 8. RESOLUCIÓN AUTORITATIVA DE PARTIDA (RENDICIÓN / ACUERDO)
                // =========================================================
                case 'surrender':
                    self::finalizeMatchInTransaction($pdo, $matchRow, $state, $rivalSlot, false, 'surrender', $playersMeta);
                    $evStmt = $pdo->prepare("SELECT id, actor_slot, event_type, message, payload_json, created_at FROM match_events WHERE match_id = :mid AND id > :eid ORDER BY id ASC");
                    $evStmt->execute([':mid' => $matchId, ':eid' => $sinceEventId]);
                    $pdo->commit();
                    return [
                        'ok' => true,
                        'snapshot' => self::projectStateForViewer($pdo, $matchRow, $state, $actorSlot, $playersMeta),
                        'events' => $evStmt->fetchAll(PDO::FETCH_ASSOC),
                    ];

                case 'abandon':
                    self::finalizeMatchInTransaction($pdo, $matchRow, $state, $rivalSlot, false, 'abandon', $playersMeta);
                    $evStmt = $pdo->prepare("SELECT id, actor_slot, event_type, message, payload_json, created_at FROM match_events WHERE match_id = :mid AND id > :eid ORDER BY id ASC");
                    $evStmt->execute([':mid' => $matchId, ':eid' => $sinceEventId]);
                    $pdo->commit();
                    return [
                        'ok' => true,
                        'snapshot' => self::projectStateForViewer($pdo, $matchRow, $state, $actorSlot, $playersMeta),
                        'events' => $evStmt->fetchAll(PDO::FETCH_ASSOC),
                    ];

                case 'leave_lone_match':
                    $rivalDiscCol = ($rivalSlot === 1) ? 'p1_disconnected_at' : 'p2_disconnected_at';
                    $rivalPingCol = ($rivalSlot === 1) ? 'p1_last_ping' : 'p2_last_ping';
                    $rDisc = (int)($matchRow[$rivalDiscCol] ?? 0);
                    $rPing = (int)($matchRow[$rivalPingCol] ?? 0);
                    if ($rDisc === 0 && ($rPing === 0 || (time() - $rPing) < self::getStalePingSeconds())) {
                        throw new RuntimeException('Tu rival sigue conectado en la sala. Solo puedes salir sin penalización cuando el rival haya abandonado la sala.');
                    }
                    $loneReason = ($rivalSlot === 1) ? 'abandoned_by_p1' : 'abandoned_by_p2';
                    self::finalizeMatchInTransaction($pdo, $matchRow, $state, null, false, $loneReason, $playersMeta);
                    $evStmt = $pdo->prepare("SELECT id, actor_slot, event_type, message, payload_json, created_at FROM match_events WHERE match_id = :mid AND id > :eid ORDER BY id ASC");
                    $evStmt->execute([':mid' => $matchId, ':eid' => $sinceEventId]);
                    $pdo->commit();
                    return [
                        'ok' => true,
                        'snapshot' => self::projectStateForViewer($pdo, $matchRow, $state, $actorSlot, $playersMeta),
                        'events' => $evStmt->fetchAll(PDO::FETCH_ASSOC),
                    ];

                case 'propose_result':
                    $pType = ($params['proposal_type'] ?? '') === 'draw' ? 'draw' : 'claim_win';
                    $state['result_proposal'] = [
                        'type' => $pType,
                        'by_slot' => $actorSlot,
                    ];
                    $logMsg = $pType === 'draw'
                        ? "🤝 {$actorName} propuso finalizar la partida en EMPATE."
                        : "🏆 {$actorName} reclama VICTORIA en mesa (esperando confirmación de {$rivalName}).";
                    break;

                case 'respond_result':
                    $prop = $state['result_proposal'];
                    if (!$prop || (int)$prop['by_slot'] === $actorSlot) {
                        throw new RuntimeException('No hay ninguna propuesta pendiente para responder.');
                    }
                    $accept = !empty($params['accept']);
                    if (!$accept) {
                        $state['result_proposal'] = null;
                        $logMsg = "{$actorName} rechazó la propuesta de cierre; la partida continúa.";
                    } else {
                        if ($prop['type'] === 'draw') {
                            self::finalizeMatchInTransaction($pdo, $matchRow, $state, null, true, 'mutual_agreement', $playersMeta);
                        } else {
                            $winnerSlot = (int)$prop['by_slot'];
                            self::finalizeMatchInTransaction($pdo, $matchRow, $state, $winnerSlot, false, 'mutual_agreement', $playersMeta);
                        }
                        $evStmt = $pdo->prepare("SELECT id, actor_slot, event_type, message, payload_json, created_at FROM match_events WHERE match_id = :mid AND id > :eid ORDER BY id ASC");
                        $evStmt->execute([':mid' => $matchId, ':eid' => $sinceEventId]);
                        $pdo->commit();
                        return [
                            'ok' => true,
                            'snapshot' => self::projectStateForViewer($pdo, $matchRow, $state, $actorSlot, $playersMeta),
                            'events' => $evStmt->fetchAll(PDO::FETCH_ASSOC),
                        ];
                    }
                    break;

                default:
                    throw new RuntimeException("Acción desconocida: $action");
            }

            unset($p);

            // Actualizar estado y versión
            $state['last_action_highlight'] = $highlight;
            $newVersion = (int)$matchRow['state_version'] + 1;
            $matchRow['state_version'] = $newVersion;

            $pingCol = ($actorSlot === 1) ? 'p1_last_ping' : 'p2_last_ping';
            $upd = $pdo->prepare("
                UPDATE matches
                SET turn_player = :tp,
                    turn_number = :tn,
                    phase = :ph,
                    turn_started_at = :ts,
                    turn_deadline_at = :td,
                    $pingCol = :now,
                    state_version = :sv,
                    state_json = :sjson
                WHERE id = :id
            ");
            $upd->execute([
                ':tp' => (int)$state['turn_player'],
                ':tn' => (int)$state['turn_number'],
                ':ph' => (string)$state['phase'],
                ':ts' => (int)$matchRow['turn_started_at'],
                ':td' => (int)$matchRow['turn_deadline_at'],
                ':now' => time(),
                ':sv' => $newVersion,
                ':sjson' => json_encode($state, JSON_UNESCAPED_UNICODE),
                ':id' => $matchId,
            ]);

            if ($logMsg !== '') {
                self::insertEvent($pdo, $matchId, $actorSlot, $eventType, $logMsg, $highlight);
            }

            $evStmt = $pdo->prepare("SELECT id, actor_slot, event_type, message, payload_json, created_at FROM match_events WHERE match_id = :mid AND id > :eid ORDER BY id ASC LIMIT 100");
            $evStmt->execute([':mid' => $matchId, ':eid' => $sinceEventId]);
            $events = $evStmt->fetchAll(PDO::FETCH_ASSOC);

            $pdo->commit();

            $res = [
                'ok' => true,
                'snapshot' => self::projectStateForViewer($pdo, $matchRow, $state, $actorSlot, $playersMeta),
                'events' => $events,
            ];
            if ($privateView !== null) {
                $res['private_view'] = $privateView;
            }
            return $res;
        } catch (RuntimeException $re) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            return ['ok' => false, 'error' => $re->getMessage()];
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            error_log('[SandboxEngine Action Error] ' . $e->getMessage());
            return ['ok' => false, 'error' => 'Error interno al procesar la jugada.'];
        }
    }
}
