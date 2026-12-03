<?php
declare(strict_types=1);

namespace DigiTCG\Services;

use DigiTCG\Core\Database;
use DigiTCG\Core\Security;
use PDO;

final class MatchmakingService
{
    private static function verifyPlayableDeck(int $userId, int $deckId): ?array
    {
        $pdo = Database::getConnection();
        $stmt = $pdo->prepare("SELECT id, name, is_valid, main_count, egg_count FROM decks WHERE id = :id AND user_id = :uid LIMIT 1");
        $stmt->execute([':id' => $deckId, ':uid' => $userId]);
        $deck = $stmt->fetch(PDO::FETCH_ASSOC);
        if (!$deck) {
            return null;
        }
        if ((int)$deck['is_valid'] !== 1 || (int)$deck['main_count'] !== 50 || (int)$deck['egg_count'] > 5) {
            return null;
        }
        $missStmt = $pdo->prepare("
            SELECT COUNT(*)
            FROM deck_cards dc
            LEFT JOIN user_cards uc ON uc.user_id = :uid AND uc.card_number = dc.card_number
            WHERE dc.deck_id = :did AND dc.quantity > COALESCE(uc.quantity, 0)
        ");
        $missStmt->execute([':uid' => $userId, ':did' => $deckId]);
        if ((int)$missStmt->fetchColumn() > 0) {
            return null;
        }
        return $deck;
    }

    private static function getActiveMatchForUser(int $userId): ?array
    {
        try {
            SandboxEngine::reconcileUserActiveMatches($userId);
        } catch (\Throwable $e) {
            error_log('[MM Reconcile] ' . $e->getMessage());
        }

        $pdo = Database::getConnection();
        $stmt = $pdo->prepare("
            SELECT m.id, m.room_code, m.match_type, m.status, m.turn_number, m.phase,
                   m.player1_id, m.player2_id, m.p1_disconnected_at, m.p2_disconnected_at,
                   u1.username AS p1_username, u2.username AS p2_username
            FROM matches m
            LEFT JOIN users u1 ON u1.id = m.player1_id
            LEFT JOIN users u2 ON u2.id = m.player2_id
            WHERE (m.player1_id = :u1 OR m.player2_id = :u2)
              AND m.status IN ('waiting', 'active')
            ORDER BY m.id DESC
            LIMIT 1
        ");
        $stmt->execute([':u1' => $userId, ':u2' => $userId]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        return $row ?: null;
    }

    private static function formatActiveSummary(array $row, int $userId): array
    {
        $isP1 = ((int)$row['player1_id'] === $userId);
        $myDiscAt = $isP1 ? (int)($row['p1_disconnected_at'] ?? 0) : (int)($row['p2_disconnected_at'] ?? 0);
        $rivalName = $isP1 ? ($row['p2_username'] ?? 'Rival') : ($row['p1_username'] ?? 'Rival');
        $recLimit = (int)($GLOBALS['DIGITCG_CONFIG']['game']['reconnect_timeout_seconds'] ?? 120);

        return [
            'id' => (int)$row['id'],
            'room_code' => $row['room_code'],
            'match_type' => $row['match_type'],
            'status' => $row['status'],
            'turn_number' => (int)($row['turn_number'] ?? 1),
            'phase' => $row['phase'] ?? 'main',
            'rival_username' => $rivalName,
            'is_disconnected' => ($myDiscAt > 0),
            'reconnect_remaining' => $myDiscAt > 0 ? max(0, ($myDiscAt + $recLimit) - time()) : $recLimit,
        ];
    }

    private static function buildActiveMatchConflict(array $activeRow, int $userId): array
    {
        return [
            'ok' => false,
            'status' => 409,
            'code' => 'ACTIVE_MATCH_EXISTS',
            'error' => 'Ya tienes una partida en curso. No puedes iniciar una nueva partida hasta finalizar la actual (puedes volver a ella, rendirte o abandonarla).',
            'active_match' => self::formatActiveSummary($activeRow, $userId),
        ];
    }

    public static function joinQueue(int $userId, int $deckId, string $queueType): array
    {
        if (!in_array($queueType, ['casual', 'ranked'], true)) {
            return ['ok' => false, 'error' => 'Tipo de cola inválido.'];
        }

        $active = self::getActiveMatchForUser($userId);
        if ($active && $active['status'] === 'active') {
            return self::buildActiveMatchConflict($active, $userId);
        }
        if ($active && $active['status'] === 'waiting') {
            self::cancelWaitingPrivateRoom($userId);
        }

        $pdo = Database::getConnection();
        $uStmt = $pdo->prepare("
            SELECT elo_rating, abandon_count, abandon_streak, clean_games_streak, ranked_banned_until
            FROM users
            WHERE id = :id
            LIMIT 1
        ");
        $uStmt->execute([':id' => $userId]);
        $uRow = $uStmt->fetch(PDO::FETCH_ASSOC);
        if (!$uRow) {
            return ['ok' => false, 'error' => 'Usuario no encontrado.', 'status' => 404];
        }

        if ($queueType === 'ranked') {
            $rankedStatus = AuthService::computeRankedStatus($uRow);
            if (!$rankedStatus['can_play_ranked']) {
                return [
                    'ok' => false,
                    'status' => 403,
                    'code' => 'RANKED_LOCKED',
                    'error' => $rankedStatus['reason'],
                    'ranked_status' => $rankedStatus,
                ];
            }
        }

        $deck = self::verifyPlayableDeck($userId, $deckId);
        if (!$deck) {
            return ['ok' => false, 'error' => 'Debes seleccionar un mazo válido (exactamente 50 cartas Main y hasta 5 Digi-Eggs).'];
        }

        $elo = (int)$uRow['elo_rating'];

        // Limpiar entradas caducadas (>25s sin ping)
        $pdo->exec("DELETE FROM matchmaking_queue WHERE last_ping_at < (NOW() - INTERVAL 25 SECOND)");

        $upsert = $pdo->prepare("
            INSERT INTO matchmaking_queue (user_id, deck_id, queue_type, elo_rating, joined_at, last_ping_at)
            VALUES (:uid, :did, :qt, :elo, NOW(), NOW())
            ON DUPLICATE KEY UPDATE
                deck_id = VALUES(deck_id),
                queue_type = VALUES(queue_type),
                elo_rating = VALUES(elo_rating),
                last_ping_at = NOW()
        ");
        $upsert->execute([
            ':uid' => $userId,
            ':did' => $deckId,
            ':qt' => $queueType,
            ':elo' => $elo,
        ]);

        return self::attemptMatchmaking($userId);
    }

    public static function leaveQueue(int $userId): array
    {
        $pdo = Database::getConnection();
        $pdo->prepare("DELETE FROM matchmaking_queue WHERE user_id = :uid")->execute([':uid' => $userId]);
        self::cancelWaitingPrivateRoom($userId);
        return ['ok' => true];
    }

    public static function cancelWaitingPrivateRoom(int $userId): void
    {
        $pdo = Database::getConnection();
        $pdo->prepare("
            UPDATE matches
            SET status = 'cancelled', ended_at = NOW()
            WHERE player1_id = :uid AND status = 'waiting'
        ")->execute([':uid' => $userId]);
    }

    public static function pollStatus(int $userId): array
    {
        $pdo = Database::getConnection();
        $pdo->prepare("UPDATE users SET last_seen_at = NOW() WHERE id = :id")->execute([':id' => $userId]);

        $active = self::getActiveMatchForUser($userId);
        if ($active) {
            if ($active['status'] === 'active') {
                $pdo->prepare("DELETE FROM matchmaking_queue WHERE user_id = :uid")->execute([':uid' => $userId]);
                return [
                    'ok' => true,
                    'in_queue' => false,
                    'matched' => true,
                    'match_id' => (int)$active['id'],
                    'match_type' => $active['match_type'],
                    'active_match' => self::formatActiveSummary($active, $userId),
                ];
            }
            if ($active['status'] === 'waiting') {
                return [
                    'ok' => true,
                    'in_queue' => false,
                    'waiting_private' => true,
                    'room_code' => $active['room_code'],
                    'match_id' => (int)$active['id'],
                ];
            }
        }

        $qStmt = $pdo->prepare("SELECT queue_type, joined_at FROM matchmaking_queue WHERE user_id = :uid");
        $qStmt->execute([':uid' => $userId]);
        $inQueue = $qStmt->fetch(PDO::FETCH_ASSOC);
        if (!$inQueue) {
            return ['ok' => true, 'in_queue' => false, 'matched' => false];
        }

        $pdo->prepare("UPDATE matchmaking_queue SET last_ping_at = NOW() WHERE user_id = :uid")->execute([':uid' => $userId]);

        return self::attemptMatchmaking($userId);
    }

    private static function attemptMatchmaking(int $userId): array
    {
        $pdo = Database::getConnection();
        $pdo->beginTransaction();
        try {
            $meStmt = $pdo->prepare("
                SELECT user_id, deck_id, queue_type, elo_rating, TIMESTAMPDIFF(SECOND, joined_at, NOW()) AS waited_sec
                FROM matchmaking_queue
                WHERE user_id = :uid
                FOR UPDATE
            ");
            $meStmt->execute([':uid' => $userId]);
            $me = $meStmt->fetch(PDO::FETCH_ASSOC);

            if (!$me) {
                $pdo->commit();
                $active = self::getActiveMatchForUser($userId);
                if ($active && $active['status'] === 'active') {
                    return ['ok' => true, 'matched' => true, 'match_id' => (int)$active['id']];
                }
                return ['ok' => true, 'in_queue' => false, 'matched' => false];
            }

            $qType = (string)$me['queue_type'];
            $myElo = (int)$me['elo_rating'];
            $waited = max(0, (int)$me['waited_sec']);

            if ($qType === 'ranked') {
                // Ventana progresiva de Elo: inicia en ±150 y se abre +80 cada 10s; tras 40s empareja libremente
                $maxDiff = ($waited >= 40) ? 99999 : (150 + (int)floor($waited / 10) * 80);
                $oppStmt = $pdo->prepare("
                    SELECT user_id, deck_id, elo_rating
                    FROM matchmaking_queue
                    WHERE queue_type = 'ranked'
                      AND user_id <> :uid
                      AND last_ping_at >= (NOW() - INTERVAL 25 SECOND)
                      AND ABS(elo_rating - :elo) <= :max_diff
                    ORDER BY ABS(elo_rating - :elo2) ASC, joined_at ASC
                    LIMIT 1
                    FOR UPDATE
                ");
                $oppStmt->execute([
                    ':uid' => $userId,
                    ':elo' => $myElo,
                    ':max_diff' => $maxDiff,
                    ':elo2' => $myElo,
                ]);
            } else {
                $oppStmt = $pdo->prepare("
                    SELECT user_id, deck_id, elo_rating
                    FROM matchmaking_queue
                    WHERE queue_type = 'casual'
                      AND user_id <> :uid
                      AND last_ping_at >= (NOW() - INTERVAL 25 SECOND)
                    ORDER BY joined_at ASC
                    LIMIT 1
                    FOR UPDATE
                ");
                $oppStmt->execute([':uid' => $userId]);
            }

            $opp = $oppStmt->fetch(PDO::FETCH_ASSOC);
            if (!$opp) {
                $cntStmt = $pdo->prepare("SELECT COUNT(*) FROM matchmaking_queue WHERE queue_type = :qt AND last_ping_at >= (NOW() - INTERVAL 25 SECOND)");
                $cntStmt->execute([':qt' => $qType]);
                $queueCount = (int)$cntStmt->fetchColumn();
                $pdo->commit();
                return [
                    'ok' => true,
                    'in_queue' => true,
                    'matched' => false,
                    'queue_type' => $qType,
                    'waited_seconds' => $waited,
                    'players_in_queue' => $queueCount,
                ];
            }

            $oppId = (int)$opp['user_id'];
            $oppDeckId = (int)$opp['deck_id'];

            // Garantizar que ninguno de los dos esté ya en una partida activa concurrente
            $busyStmt = $pdo->prepare("
                SELECT id FROM matches
                WHERE status = 'active'
                  AND (player1_id IN (:a1, :a2) OR player2_id IN (:b1, :b2))
                LIMIT 1
                FOR UPDATE
            ");
            $busyStmt->execute([':a1' => $userId, ':a2' => $oppId, ':b1' => $userId, ':b2' => $oppId]);
            if ($busyStmt->fetch()) {
                $pdo->prepare("DELETE FROM matchmaking_queue WHERE user_id IN (:u1, :u2)")
                    ->execute([':u1' => $userId, ':u2' => $oppId]);
                $pdo->commit();
                $myAct = self::getActiveMatchForUser($userId);
                if ($myAct && $myAct['status'] === 'active') {
                    return self::buildActiveMatchConflict($myAct, $userId);
                }
                return ['ok' => true, 'in_queue' => false, 'matched' => false];
            }

            $delStmt = $pdo->prepare("DELETE FROM matchmaking_queue WHERE user_id IN (:u1, :u2)");
            $delStmt->execute([':u1' => $userId, ':u2' => $oppId]);

            $matchId = SandboxEngine::createActiveMatchInTransaction(
                $pdo,
                $qType,
                $oppId,
                $oppDeckId,
                $userId,
                (int)$me['deck_id']
            );

            $pdo->commit();
            return [
                'ok' => true,
                'in_queue' => false,
                'matched' => true,
                'match_id' => $matchId,
                'match_type' => $qType,
            ];
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            error_log('[Matchmaking Error] ' . $e->getMessage());
            return ['ok' => false, 'error' => 'Error al procesar el emparejamiento.'];
        }
    }

    public static function createPrivateRoom(int $userId, int $deckId): array
    {
        $active = self::getActiveMatchForUser($userId);
        if ($active && $active['status'] === 'active') {
            return self::buildActiveMatchConflict($active, $userId);
        }

        $deck = self::verifyPlayableDeck($userId, $deckId);
        if (!$deck) {
            return ['ok' => false, 'error' => 'Selecciona un mazo legal de 50 cartas Main y hasta 5 Digi-Eggs.'];
        }

        self::leaveQueue($userId);

        $pdo = Database::getConnection();
        $alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        $code = '';
        for ($attempt = 0; $attempt < 10; $attempt++) {
            $candidate = Security::randomizer()->getBytesFromString($alphabet, 6);
            $chk = $pdo->prepare("SELECT id FROM matches WHERE room_code = :rc LIMIT 1");
            $chk->execute([':rc' => $candidate]);
            if (!$chk->fetch()) {
                $code = $candidate;
                break;
            }
        }

        if ($code === '') {
            return ['ok' => false, 'error' => 'No se pudo generar código de sala. Reintenta.'];
        }

        $now = time();
        $ins = $pdo->prepare("
            INSERT INTO matches (room_code, match_type, status, player1_id, deck1_id, p1_last_ping)
            VALUES (:rc, 'private', 'waiting', :p1, :d1, :now)
        ");
        $ins->execute([
            ':rc' => $code,
            ':p1' => $userId,
            ':d1' => $deckId,
            ':now' => $now,
        ]);

        return [
            'ok' => true,
            'waiting_private' => true,
            'room_code' => $code,
            'match_id' => (int)$pdo->lastInsertId(),
        ];
    }

    public static function joinPrivateRoom(int $userId, int $deckId, string $roomCode): array
    {
        $active = self::getActiveMatchForUser($userId);
        if ($active && $active['status'] === 'active') {
            return self::buildActiveMatchConflict($active, $userId);
        }

        $roomCode = Security::cleanString($roomCode, 12) |> trim(...) |> strtoupper(...);
        if (!preg_match('/^[A-Z0-9]{4,10}$/', $roomCode)) {
            return ['ok' => false, 'error' => 'Código de sala inválido.'];
        }

        $deck = self::verifyPlayableDeck($userId, $deckId);
        if (!$deck) {
            return ['ok' => false, 'error' => 'Debes seleccionar un mazo válido de 50 cartas Main y hasta 5 Digi-Eggs.'];
        }

        // Cancelar cualquier sala propia en espera antes de unirse a la de otro jugador
        self::cancelWaitingPrivateRoom($userId);

        $pdo = Database::getConnection();
        $pdo->beginTransaction();
        try {
            $busyStmt = $pdo->prepare("
                SELECT id FROM matches
                WHERE status = 'active' AND (player1_id = :u1 OR player2_id = :u2)
                LIMIT 1
                FOR UPDATE
            ");
            $busyStmt->execute([':u1' => $userId, ':u2' => $userId]);
            if ($busyStmt->fetch()) {
                $pdo->rollBack();
                $cur = self::getActiveMatchForUser($userId);
                if ($cur && $cur['status'] === 'active') {
                    return self::buildActiveMatchConflict($cur, $userId);
                }
                return ['ok' => false, 'error' => 'Ya estás jugando otra partida activa.', 'status' => 409];
            }

            $stmt = $pdo->prepare("
                SELECT * FROM matches
                WHERE room_code = :rc AND status = 'waiting' AND match_type = 'private'
                LIMIT 1
                FOR UPDATE
            ");
            $stmt->execute([':rc' => $roomCode]);
            $room = $stmt->fetch(PDO::FETCH_ASSOC);

            if (!$room) {
                $pdo->rollBack();
                return ['ok' => false, 'error' => 'No existe ninguna sala privada esperando con ese código.'];
            }

            if ((int)$room['player1_id'] === $userId) {
                $pdo->rollBack();
                return ['ok' => false, 'error' => 'No puedes unirte a tu propia sala con la misma cuenta. Abre otra sesión o invita a un rival.'];
            }

            $pdo->prepare("DELETE FROM matchmaking_queue WHERE user_id = :uid")->execute([':uid' => $userId]);

            $matchId = (int)$room['id'];
            SandboxEngine::activateWaitingRoomInTransaction(
                $pdo,
                $matchId,
                (int)$room['player1_id'],
                (int)$room['deck1_id'],
                $userId,
                $deckId
            );

            $pdo->commit();
            return [
                'ok' => true,
                'matched' => true,
                'match_id' => $matchId,
                'match_type' => 'private',
            ];
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            error_log('[JoinPrivate Error] ' . $e->getMessage());
            return ['ok' => false, 'error' => 'No se pudo unir a la sala privada.'];
        }
    }

    public static function getLobbyDashboard(?int $viewerUserId = null): array
    {
        $pdo = Database::getConnection();
        if ($viewerUserId !== null && $viewerUserId > 0) {
            $pdo->prepare("UPDATE users SET last_seen_at = NOW() WHERE id = :id")->execute([':id' => $viewerUserId]);
        }

        // Reconciliar partidas activas públicas que pudieran haber vencido por inactividad
        $actCheck = $pdo->query("
            SELECT player1_id FROM matches
            WHERE status = 'active' AND match_type IN ('casual', 'ranked')
            LIMIT 25
        ")->fetchAll(PDO::FETCH_COLUMN);
        foreach (array_unique(array_map('intval', $actCheck)) as $p1Uid) {
            if ($p1Uid > 0) {
                try {
                    SandboxEngine::reconcileUserActiveMatches($p1Uid);
                } catch (\Throwable $e) {
                    error_log('[Dashboard Reconcile] ' . $e->getMessage());
                }
            }
        }

        $rawOnline = (int)$pdo->query("
            SELECT COUNT(*) FROM users
            WHERE account_status = 'active'
              AND last_seen_at >= DATE_SUB(NOW(), INTERVAL 120 SECOND)
        ")->fetchColumn();
        $onlineCount = ($viewerUserId !== null && $viewerUserId > 0) ? max(1, $rawOnline) : $rawOnline;

        // Totales históricos de partidas finalizadas en Casual y Ranked
        $finishedCounts = ['casual' => 0, 'ranked' => 0, 'total' => 0];
        $fcStmt = $pdo->query("
            SELECT match_type, COUNT(*) AS cnt
            FROM matches
            WHERE status = 'finished'
              AND match_type IN ('casual', 'ranked')
            GROUP BY match_type
        ");
        foreach ($fcStmt->fetchAll(PDO::FETCH_ASSOC) as $fRow) {
            $mt = (string)$fRow['match_type'];
            if (isset($finishedCounts[$mt])) {
                $finishedCounts[$mt] = (int)$fRow['cnt'];
            }
        }
        $finishedCounts['total'] = $finishedCounts['casual'] + $finishedCounts['ranked'];

        // Partidas Casual y Ranked en curso
        $liveStmt = $pdo->query("
            SELECT m.id, m.match_type, m.turn_number, m.phase, m.started_at,
                   m.elo_before_p1, m.elo_before_p2,
                   m.player1_id, m.player2_id,
                   u1.username AS p1_username, u1.elo_rating AS p1_elo,
                   u2.username AS p2_username, u2.elo_rating AS p2_elo
            FROM matches m
            LEFT JOIN users u1 ON u1.id = m.player1_id
            LEFT JOIN users u2 ON u2.id = m.player2_id
            WHERE m.status = 'active'
              AND m.match_type IN ('casual', 'ranked')
            ORDER BY m.id DESC
            LIMIT 30
        ");

        $now = time();
        $casualActive = 0;
        $rankedActive = 0;
        $activeMatches = [];

        foreach ($liveStmt->fetchAll(PDO::FETCH_ASSOC) as $m) {
            $mType = (string)$m['match_type'];
            if ($mType === 'ranked') {
                $rankedActive++;
            } else {
                $casualActive++;
            }

            $p1Mmr = (int)($m['elo_before_p1'] ?? $m['p1_elo'] ?? 1000);
            $p2Mmr = (int)($m['elo_before_p2'] ?? $m['p2_elo'] ?? 1000);
            $startTs = !empty($m['started_at']) ? (int)strtotime((string)$m['started_at']) : $now;

            $activeMatches[] = [
                'match_id' => (int)$m['id'],
                'match_type' => $mType,
                'turn_number' => max(1, (int)$m['turn_number']),
                'elapsed_seconds' => max(1, $now - $startTs),
                'p1' => [
                    'id' => (int)$m['player1_id'],
                    'username' => $m['p1_username'] ?? 'Jugador 1',
                    'mmr' => $p1Mmr,
                    'rank_tier' => AuthService::computeRankTier($p1Mmr),
                ],
                'p2' => [
                    'id' => (int)($m['player2_id'] ?? 0),
                    'username' => $m['p2_username'] ?? 'Jugador 2',
                    'mmr' => $p2Mmr,
                    'rank_tier' => AuthService::computeRankTier($p2Mmr),
                ],
            ];
        }

        // Últimas 10 partidas finalizadas de Casual y Ranked
        $recStmt = $pdo->query("
            SELECT m.id, m.match_type, m.winner_id, m.is_draw, m.end_reason,
                   m.elo_before_p1, m.elo_before_p2, m.elo_change_p1, m.elo_change_p2,
                   m.duration_seconds, m.ended_at,
                   m.player1_id, m.player2_id,
                   u1.username AS p1_username, u1.elo_rating AS p1_elo,
                   u2.username AS p2_username, u2.elo_rating AS p2_elo
            FROM matches m
            LEFT JOIN users u1 ON u1.id = m.player1_id
            LEFT JOIN users u2 ON u2.id = m.player2_id
            WHERE m.status = 'finished'
              AND m.match_type IN ('casual', 'ranked')
            ORDER BY m.ended_at DESC, m.id DESC
            LIMIT 10
        ");

        $recentMatches = [];
        foreach ($recStmt->fetchAll(PDO::FETCH_ASSOC) as $r) {
            $p1Id = (int)$r['player1_id'];
            $p2Id = (int)($r['player2_id'] ?? 0);
            $reason = (string)($r['end_reason'] ?? '');
            $isDraw = ((int)$r['is_draw'] === 1);
            $winId = $r['winner_id'] !== null ? (int)$r['winner_id'] : null;

            $p1Status = 'loss';
            $p2Status = 'loss';
            if ($reason === 'abandoned_by_p1') {
                $p1Status = 'abandon';
                $p2Status = 'no_penalty';
            } elseif ($reason === 'abandoned_by_p2') {
                $p1Status = 'no_penalty';
                $p2Status = 'abandon';
            } elseif ($isDraw) {
                $p1Status = 'draw';
                $p2Status = 'draw';
            } elseif ($winId === $p1Id) {
                $p1Status = 'win';
                $p2Status = in_array($reason, ['abandon', 'abandon_disconnect'], true) ? 'abandon' : 'loss';
            } else {
                $p1Status = in_array($reason, ['abandon', 'abandon_disconnect'], true) ? 'abandon' : 'loss';
                $p2Status = 'win';
            }

            $p1Delta = (int)$r['elo_change_p1'];
            $p2Delta = (int)$r['elo_change_p2'];
            $p1After = $r['elo_before_p1'] !== null
                ? max(100, (int)$r['elo_before_p1'] + $p1Delta)
                : (int)($r['p1_elo'] ?? 1000);
            $p2After = $r['elo_before_p2'] !== null
                ? max(100, (int)$r['elo_before_p2'] + $p2Delta)
                : (int)($r['p2_elo'] ?? 1000);

            $recentMatches[] = [
                'match_id' => (int)$r['id'],
                'match_type' => (string)$r['match_type'],
                'duration_seconds' => (int)$r['duration_seconds'],
                'ended_at' => $r['ended_at'],
                'p1' => [
                    'id' => $p1Id,
                    'username' => $r['p1_username'] ?? 'Jugador 1',
                    'status' => $p1Status,
                    'mmr' => $p1After,
                    'mmr_delta' => $p1Delta,
                    'rank_tier' => AuthService::computeRankTier($p1After),
                ],
                'p2' => [
                    'id' => $p2Id,
                    'username' => $r['p2_username'] ?? 'Jugador 2',
                    'status' => $p2Status,
                    'mmr' => $p2After,
                    'mmr_delta' => $p2Delta,
                    'rank_tier' => AuthService::computeRankTier($p2After),
                ],
            ];
        }

        return [
            'ok' => true,
            'online_players' => $onlineCount,
            'active_counts' => [
                'casual' => $casualActive,
                'ranked' => $rankedActive,
                'total' => $casualActive + $rankedActive,
            ],
            'finished_counts' => $finishedCounts,
            'active_matches' => $activeMatches,
            'recent_matches' => $recentMatches,
        ];
    }
}
