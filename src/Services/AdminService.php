<?php
declare(strict_types=1);

namespace DigiTCG\Services;

use DigiTCG\Core\Database;
use DigiTCG\Core\Security;
use PDO;
use RuntimeException;

final class AdminService
{
    public static function getDashboardKpis(): array
    {
        $pdo = Database::getConnection();

        $onlineUsers = (int)$pdo->query("
            SELECT COUNT(*) FROM users
            WHERE account_status = 'active'
              AND last_seen_at >= DATE_SUB(NOW(), INTERVAL 120 SECOND)
        ")->fetchColumn();

        $uCounts = $pdo->query("
            SELECT
                COUNT(*) AS total,
                SUM(CASE WHEN role = 'admin' THEN 1 ELSE 0 END) AS admins,
                SUM(CASE WHEN account_status = 'locked' THEN 1 ELSE 0 END) AS locked_cnt,
                SUM(CASE WHEN account_status = 'banned' THEN 1 ELSE 0 END) AS banned_cnt,
                SUM(CASE WHEN abandon_streak >= 5 OR (ranked_banned_until IS NOT NULL AND ranked_banned_until > NOW()) THEN 1 ELSE 0 END) AS ranked_sanctioned,
                COALESCE(SUM(coins), 0) AS sum_coins,
                COALESCE(SUM(dismantle_points), 0) AS sum_shards,
                COALESCE(SUM(free_packs), 0) AS sum_packs
            FROM users
        ")->fetch(PDO::FETCH_ASSOC) ?: [];

        $mActive = ['casual' => 0, 'ranked' => 0, 'private_active' => 0, 'private_waiting' => 0];
        $mStmt = $pdo->query("
            SELECT match_type, status, COUNT(*) AS cnt
            FROM matches
            WHERE status IN ('active', 'waiting')
            GROUP BY match_type, status
        ");
        foreach ($mStmt->fetchAll(PDO::FETCH_ASSOC) as $r) {
            $mt = (string)$r['match_type'];
            $st = (string)$r['status'];
            $c = (int)$r['cnt'];
            if ($st === 'active' && ($mt === 'casual' || $mt === 'ranked')) {
                $mActive[$mt] = $c;
            } elseif ($mt === 'private' && $st === 'active') {
                $mActive['private_active'] = $c;
            } elseif ($mt === 'private' && $st === 'waiting') {
                $mActive['private_waiting'] = $c;
            }
        }

        $queueCnt = (int)$pdo->query("
            SELECT COUNT(*) FROM matchmaking_queue
            WHERE last_ping_at >= DATE_SUB(NOW(), INTERVAL 25 SECOND)
        ")->fetchColumn();

        $mFinished = ['casual' => 0, 'ranked' => 0, 'private' => 0, 'today' => 0];
        $fStmt = $pdo->query("
            SELECT match_type,
                   COUNT(*) AS cnt,
                   SUM(CASE WHEN ended_at >= CURDATE() THEN 1 ELSE 0 END) AS today_cnt
            FROM matches
            WHERE status = 'finished'
            GROUP BY match_type
        ");
        foreach ($fStmt->fetchAll(PDO::FETCH_ASSOC) as $fr) {
            $mt = (string)$fr['match_type'];
            if (isset($mFinished[$mt])) {
                $mFinished[$mt] = (int)$fr['cnt'];
            }
            $mFinished['today'] += (int)($fr['today_cnt'] ?? 0);
        }

        $tx24h = (int)$pdo->query("
            SELECT COUNT(*) FROM shop_transactions
            WHERE created_at >= DATE_SUB(NOW(), INTERVAL 24 HOUR)
        ")->fetchColumn();
        $txTotal = (int)$pdo->query("SELECT COUNT(*) FROM shop_transactions")->fetchColumn();

        $totalOwnedCopies = (int)$pdo->query("SELECT COALESCE(SUM(quantity), 0) FROM user_cards")->fetchColumn();

        $restrictedTotal = (int)($uCounts['locked_cnt'] ?? 0) + (int)($uCounts['banned_cnt'] ?? 0) + (int)($uCounts['ranked_sanctioned'] ?? 0);

        return [
            'ok' => true,
            'kpis' => [
                [
                    'key' => 'online_users',
                    'label' => 'Jugadores Online',
                    'value' => $onlineUsers,
                    'sub' => 'Activos últimos 2 min',
                    'icon' => '🟢',
                    'accent' => 'green',
                ],
                [
                    'key' => 'active_casual',
                    'label' => 'Casual en Curso',
                    'value' => $mActive['casual'],
                    'sub' => $mFinished['casual'] . ' finalizadas históricas',
                    'icon' => '⚔️',
                    'accent' => 'cyan',
                ],
                [
                    'key' => 'active_ranked',
                    'label' => 'Ranked en Curso',
                    'value' => $mActive['ranked'],
                    'sub' => $mFinished['ranked'] . ' finalizadas históricas',
                    'icon' => '🏆',
                    'accent' => 'gold',
                ],
                [
                    'key' => 'active_private',
                    'label' => 'Salas Privadas',
                    'value' => $mActive['private_active'] + $mActive['private_waiting'],
                    'sub' => "{$mActive['private_active']} jugando · {$mActive['private_waiting']} esperando",
                    'icon' => '🔑',
                    'accent' => 'purple',
                ],
                [
                    'key' => 'queue_players',
                    'label' => 'En Cola Matchmaking',
                    'value' => $queueCnt,
                    'sub' => 'Buscando oponente ahora',
                    'icon' => '📡',
                    'accent' => 'blue',
                ],
                [
                    'key' => 'finished_matches',
                    'label' => 'Partidas Finalizadas',
                    'value' => $mFinished['casual'] + $mFinished['ranked'] + $mFinished['private'],
                    'sub' => "{$mFinished['today']} completadas hoy",
                    'icon' => '📜',
                    'accent' => 'cyan',
                ],
                [
                    'key' => 'total_users',
                    'label' => 'Cuentas Registradas',
                    'value' => (int)($uCounts['total'] ?? 0),
                    'sub' => (int)($uCounts['admins'] ?? 0) . ' admin(s) en el sistema',
                    'icon' => '👥',
                    'accent' => 'blue',
                ],
                [
                    'key' => 'restricted_users',
                    'label' => 'Cuentas Sancionadas',
                    'value' => $restrictedTotal,
                    'sub' => ((int)($uCounts['banned_cnt'] ?? 0)) . ' ban · ' . ((int)($uCounts['locked_cnt'] ?? 0)) . ' bloq · ' . ((int)($uCounts['ranked_sanctioned'] ?? 0)) . ' ranked',
                    'icon' => '🚫',
                    'accent' => 'red',
                ],
                [
                    'key' => 'economy_circulation',
                    'label' => 'Monedas en Red',
                    'value' => (int)($uCounts['sum_coins'] ?? 0),
                    'sub' => ((int)($uCounts['sum_shards'] ?? 0)) . ' 💎 · ' . ((int)($uCounts['sum_packs'] ?? 0)) . ' 📦 · ' . $totalOwnedCopies . ' cartas',
                    'icon' => '🪙',
                    'accent' => 'gold',
                ],
                [
                    'key' => 'recent_transactions',
                    'label' => 'Movimientos Tienda (24h)',
                    'value' => $tx24h,
                    'sub' => "{$txTotal} transacciones totales",
                    'icon' => '🏪',
                    'accent' => 'green',
                ],
            ],
        ];
    }

    public static function getKpiDrilldown(string $kpiKey): array
    {
        $pdo = Database::getConnection();
        $now = time();

        switch ($kpiKey) {
            case 'online_users':
                $rows = $pdo->query("
                    SELECT u.id, u.username, u.role, u.account_status, u.elo_rating, u.coins,
                           u.dismantle_points, u.free_packs, u.last_seen_at,
                           (SELECT m.id FROM matches m WHERE (m.player1_id = u.id OR m.player2_id = u.id) AND m.status = 'active' LIMIT 1) AS active_match_id
                    FROM users u
                    WHERE u.account_status = 'active'
                      AND u.last_seen_at >= DATE_SUB(NOW(), INTERVAL 120 SECOND)
                    ORDER BY u.last_seen_at DESC
                    LIMIT 100
                ")->fetchAll(PDO::FETCH_ASSOC);
                foreach ($rows as &$r) {
                    $r['rank_tier'] = AuthService::computeRankTier((int)$r['elo_rating']);
                }
                unset($r);
                return ['ok' => true, 'kpi' => $kpiKey, 'title' => 'Jugadores Conectados Ahora', 'kind' => 'users_online', 'items' => $rows];

            case 'active_casual':
            case 'active_ranked':
            case 'active_private':
                $where = "m.status = 'active' AND m.match_type = 'casual'";
                $title = 'Partidas Casual en Curso';
                if ($kpiKey === 'active_ranked') {
                    $where = "m.status = 'active' AND m.match_type = 'ranked'";
                    $title = 'Partidas Ranked en Curso';
                } elseif ($kpiKey === 'active_private') {
                    $where = "m.status IN ('active', 'waiting') AND m.match_type = 'private'";
                    $title = 'Salas Privadas Activas y en Espera';
                }
                $rows = $pdo->query("
                    SELECT m.id, m.room_code, m.match_type, m.status, m.turn_number, m.phase,
                           m.started_at, m.created_at, m.p1_disconnected_at, m.p2_disconnected_at,
                           m.player1_id, m.player2_id,
                           u1.username AS p1_username, u1.elo_rating AS p1_elo, d1.name AS p1_deck,
                           u2.username AS p2_username, u2.elo_rating AS p2_elo, d2.name AS p2_deck
                    FROM matches m
                    LEFT JOIN users u1 ON u1.id = m.player1_id
                    LEFT JOIN users u2 ON u2.id = m.player2_id
                    LEFT JOIN decks d1 ON d1.id = m.deck1_id
                    LEFT JOIN decks d2 ON d2.id = m.deck2_id
                    WHERE {$where}
                    ORDER BY m.id DESC
                    LIMIT 60
                ")->fetchAll(PDO::FETCH_ASSOC);
                foreach ($rows as &$r) {
                    $refTs = !empty($r['started_at']) ? strtotime((string)$r['started_at']) : strtotime((string)$r['created_at']);
                    $r['elapsed_seconds'] = max(1, $now - (int)$refTs);
                    $r['p1_tier'] = AuthService::computeRankTier((int)($r['p1_elo'] ?? 1000));
                    $r['p2_tier'] = AuthService::computeRankTier((int)($r['p2_elo'] ?? 1000));
                }
                unset($r);
                return ['ok' => true, 'kpi' => $kpiKey, 'title' => $title, 'kind' => 'live_matches', 'items' => $rows];

            case 'queue_players':
                $rows = $pdo->query("
                    SELECT q.user_id, q.queue_type, q.elo_rating, q.joined_at,
                           TIMESTAMPDIFF(SECOND, q.joined_at, NOW()) AS waited_seconds,
                           u.username, d.name AS deck_name
                    FROM matchmaking_queue q
                    INNER JOIN users u ON u.id = q.user_id
                    LEFT JOIN decks d ON d.id = q.deck_id
                    WHERE q.last_ping_at >= DATE_SUB(NOW(), INTERVAL 25 SECOND)
                    ORDER BY q.joined_at ASC
                ")->fetchAll(PDO::FETCH_ASSOC);
                return ['ok' => true, 'kpi' => $kpiKey, 'title' => 'Jugadores en Cola de Emparejamiento', 'kind' => 'queue', 'items' => $rows];

            case 'finished_matches':
                $rows = $pdo->query("
                    SELECT m.id, m.match_type, m.winner_id, m.is_draw, m.end_reason,
                           m.elo_change_p1, m.elo_change_p2, m.duration_seconds, m.ended_at,
                           m.player1_id, m.player2_id,
                           u1.username AS p1_username, u2.username AS p2_username
                    FROM matches m
                    LEFT JOIN users u1 ON u1.id = m.player1_id
                    LEFT JOIN users u2 ON u2.id = m.player2_id
                    WHERE m.status = 'finished'
                    ORDER BY m.ended_at DESC, m.id DESC
                    LIMIT 50
                ")->fetchAll(PDO::FETCH_ASSOC);
                return ['ok' => true, 'kpi' => $kpiKey, 'title' => 'Últimas 50 Partidas Finalizadas', 'kind' => 'finished_matches', 'items' => $rows];

            case 'total_users':
                $rows = $pdo->query("
                    SELECT u.id, u.username, u.role, u.account_status, u.elo_rating,
                           u.coins, u.dismantle_points, u.free_packs, u.created_at,
                           (SELECT COUNT(*) FROM user_cards uc WHERE uc.user_id = u.id AND uc.quantity > 0) AS unique_cards
                    FROM users u
                    ORDER BY u.id DESC
                    LIMIT 50
                ")->fetchAll(PDO::FETCH_ASSOC);
                return ['ok' => true, 'kpi' => $kpiKey, 'title' => 'Últimas Cuentas Registradas', 'kind' => 'users_summary', 'items' => $rows];

            case 'restricted_users':
                $rows = $pdo->query("
                    SELECT u.id, u.username, u.role, u.account_status, u.ban_reason, u.banned_until,
                           u.abandon_count, u.abandon_streak, u.ranked_banned_until
                    FROM users u
                    WHERE u.account_status IN ('locked', 'banned')
                       OR u.abandon_streak >= 5
                       OR (u.ranked_banned_until IS NOT NULL AND u.ranked_banned_until > NOW())
                    ORDER BY FIELD(u.account_status, 'banned', 'locked', 'active'), u.id DESC
                    LIMIT 80
                ")->fetchAll(PDO::FETCH_ASSOC);
                return ['ok' => true, 'kpi' => $kpiKey, 'title' => 'Cuentas Baneadas, Bloqueadas o con Sanción Ranked', 'kind' => 'restricted_users', 'items' => $rows];

            case 'economy_circulation':
                $rows = $pdo->query("
                    SELECT u.id, u.username, u.role, u.coins, u.dismantle_points, u.free_packs,
                           (SELECT COUNT(*) FROM user_cards uc WHERE uc.user_id = u.id AND uc.quantity > 0) AS unique_cards,
                           (SELECT COALESCE(SUM(uc2.quantity), 0) FROM user_cards uc2 WHERE uc2.user_id = u.id) AS total_copies
                    FROM users u
                    ORDER BY u.coins DESC, u.dismantle_points DESC
                    LIMIT 50
                ")->fetchAll(PDO::FETCH_ASSOC);
                return ['ok' => true, 'kpi' => $kpiKey, 'title' => 'Distribución de Monedas, Puntos de Desarme y Colección', 'kind' => 'economy_holders', 'items' => $rows];

            case 'recent_transactions':
                $rows = $pdo->query("
                    SELECT tx.id, tx.user_id, u.username, tx.tx_type, tx.summary,
                           tx.coins_delta, tx.shards_delta, tx.packs_delta, tx.created_at
                    FROM shop_transactions tx
                    LEFT JOIN users u ON u.id = tx.user_id
                    ORDER BY tx.id DESC
                    LIMIT 60
                ")->fetchAll(PDO::FETCH_ASSOC);
                return ['ok' => true, 'kpi' => $kpiKey, 'title' => 'Últimas 60 Transacciones Económicas', 'kind' => 'transactions', 'items' => $rows];

            default:
                return ['ok' => false, 'error' => 'Métrica KPI desconocida.'];
        }
    }

    public static function listUsers(array $filters): array
    {
        $pdo = Database::getConnection();
        $where = ['1=1'];
        $params = [];

        $q = Security::cleanString($filters['q'] ?? '', 80);
        if ($q !== '') {
            if (ctype_digit($q)) {
                $where[] = "(u.id = :qid OR u.username LIKE :qlike)";
                $params[':qid'] = (int)$q;
                $params[':qlike'] = '%' . $q . '%';
            } else {
                $like = '%' . str_replace(['%', '_'], ['\\%', '\\_'], $q) . '%';
                $where[] = "(u.username LIKE :qlike OR u.bio LIKE :qbio)";
                $params[':qlike'] = $like;
                $params[':qbio'] = $like;
            }
        }

        $role = Security::cleanString($filters['role'] ?? '', 16);
        if (in_array($role, ['user', 'admin'], true)) {
            $where[] = "u.role = :role";
            $params[':role'] = $role;
        }

        $status = Security::cleanString($filters['status'] ?? '', 16);
        if (in_array($status, ['active', 'locked', 'banned'], true)) {
            $where[] = "u.account_status = :st";
            $params[':st'] = $status;
        }

        $division = Security::cleanString($filters['division'] ?? '', 20);
        switch ($division) {
            case 'ultra':
                $where[] = "u.elo_rating >= 1400";
                break;
            case 'mega':
                $where[] = "u.elo_rating >= 1250 AND u.elo_rating < 1400";
                break;
            case 'ultimate':
                $where[] = "u.elo_rating >= 1150 AND u.elo_rating < 1250";
                break;
            case 'champion':
                $where[] = "u.elo_rating >= 1050 AND u.elo_rating < 1150";
                break;
            case 'rookie':
                $where[] = "u.elo_rating >= 950 AND u.elo_rating < 1050";
                break;
            case 'intraining':
                $where[] = "u.elo_rating < 950";
                break;
        }

        $sanction = Security::cleanString($filters['ranked_sanction'] ?? '', 16);
        if ($sanction === 'sanctioned') {
            $where[] = "(u.abandon_streak >= 5 OR (u.ranked_banned_until IS NOT NULL AND u.ranked_banned_until > NOW()))";
        }

        $whereSql = implode(' AND ', $where);

        $allowedSort = [
            'id' => 'u.id',
            'username' => 'u.username',
            'elo_rating' => 'u.elo_rating',
            'coins' => 'u.coins',
            'dismantle_points' => 'u.dismantle_points',
            'last_seen_at' => 'u.last_seen_at',
            'created_at' => 'u.created_at',
        ];
        $sortCol = $allowedSort[(string)($filters['sort'] ?? 'id')] ?? 'u.id';
        $sortDir = strtoupper((string)($filters['dir'] ?? 'DESC')) === 'ASC' ? 'ASC' : 'DESC';

        $page = max(1, (int)($filters['page'] ?? 1));
        $perPage = max(10, min(50, (int)($filters['per_page'] ?? 20)));
        $offset = ($page - 1) * $perPage;

        $cntStmt = $pdo->prepare("SELECT COUNT(*) FROM users u WHERE {$whereSql}");
        foreach ($params as $k => $v) {
            $cntStmt->bindValue($k, $v);
        }
        $cntStmt->execute();
        $total = (int)$cntStmt->fetchColumn();

        $stmt = $pdo->prepare("
            SELECT u.id, u.username, u.role, u.account_status, u.ban_reason, u.banned_until,
                   u.avatar_card, u.elo_rating, u.peak_elo,
                   u.coins, u.dismantle_points, u.free_packs,
                   u.casual_wins, u.casual_losses, u.casual_draws,
                   u.ranked_wins, u.ranked_losses, u.ranked_draws,
                   u.abandon_count, u.abandon_streak, u.ranked_banned_until,
                   u.last_seen_at, u.created_at,
                   t.name AS title_name, t.badge_color AS title_color,
                   (SELECT COUNT(*) FROM user_cards uc WHERE uc.user_id = u.id AND uc.quantity > 0) AS unique_cards,
                   (SELECT COUNT(*) FROM decks d WHERE d.user_id = u.id) AS decks_count
            FROM users u
            LEFT JOIN titles t ON t.id = u.selected_title_id
            WHERE {$whereSql}
            ORDER BY {$sortCol} {$sortDir}, u.id DESC
            LIMIT :lim OFFSET :off
        ");
        foreach ($params as $k => $v) {
            $stmt->bindValue($k, $v);
        }
        $stmt->bindValue(':lim', $perPage, PDO::PARAM_INT);
        $stmt->bindValue(':off', $offset, PDO::PARAM_INT);
        $stmt->execute();

        $users = [];
        $now = time();
        foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $r) {
            $lastSeenTs = !empty($r['last_seen_at']) ? strtotime((string)$r['last_seen_at']) : 0;
            $users[] = [
                'id' => (int)$r['id'],
                'username' => $r['username'],
                'role' => $r['role'] ?? 'user',
                'account_status' => $r['account_status'] ?? 'active',
                'ban_reason' => $r['ban_reason'],
                'banned_until' => $r['banned_until'],
                'avatar_card' => $r['avatar_card'],
                'title_name' => $r['title_name'] ?? 'Tamer Iniciado',
                'title_color' => $r['title_color'] ?? '#00d4ff',
                'elo_rating' => (int)$r['elo_rating'],
                'peak_elo' => (int)$r['peak_elo'],
                'rank_tier' => AuthService::computeRankTier((int)$r['elo_rating']),
                'coins' => (int)$r['coins'],
                'dismantle_points' => (int)$r['dismantle_points'],
                'free_packs' => (int)$r['free_packs'],
                'unique_cards' => (int)$r['unique_cards'],
                'decks_count' => (int)$r['decks_count'],
                'total_wins' => (int)$r['casual_wins'] + (int)$r['ranked_wins'],
                'total_losses' => (int)$r['casual_losses'] + (int)$r['ranked_losses'],
                'ranked_status' => AuthService::computeRankedStatus($r),
                'is_online' => ($lastSeenTs > 0 && ($now - $lastSeenTs) <= 120),
                'last_seen_at' => $r['last_seen_at'],
                'created_at' => $r['created_at'],
            ];
        }

        return [
            'ok' => true,
            'users' => $users,
            'pagination' => [
                'page' => $page,
                'per_page' => $perPage,
                'total' => $total,
                'total_pages' => max(1, (int)ceil($total / $perPage)),
            ],
        ];
    }

    public static function createUser(int $adminId, array $data): array
    {
        $username = trim((string)($data['username'] ?? ''));
        $password = (string)($data['password'] ?? '');
        $role = (($data['role'] ?? 'user') === 'admin') ? 'admin' : 'user';
        $elo = max(100, min(5000, (int)($data['elo_rating'] ?? 1000)));
        $coins = max(0, min(99999999, (int)($data['coins'] ?? 0)));
        $shards = max(0, min(99999999, (int)($data['dismantle_points'] ?? 0)));
        $packs = max(0, min(9999, (int)($data['free_packs'] ?? 0)));
        $grantStarter = !isset($data['grant_starter']) || (bool)$data['grant_starter'];

        if (!preg_match('/^[a-zA-Z0-9_\-]{3,24}$/', $username)) {
            return ['ok' => false, 'error' => 'El nombre de usuario debe tener entre 3 y 24 caracteres alfanuméricos, guion o guion bajo.'];
        }
        if (mb_strlen($password, 'UTF-8') < 8 || mb_strlen($password, 'UTF-8') > 128) {
            return ['ok' => false, 'error' => 'La contraseña debe tener entre 8 y 128 caracteres.'];
        }

        $pdo = Database::getConnection();
        $chk = $pdo->prepare("SELECT id FROM users WHERE username = :u LIMIT 1");
        $chk->execute([':u' => $username]);
        if ($chk->fetch()) {
            return ['ok' => false, 'error' => 'Ese nombre de usuario ya existe.'];
        }

        $hash = Security::hashPassword($password);
        $settingsJson = json_encode(AuthService::defaultSettings(), JSON_UNESCAPED_UNICODE);
        $tierIdx = ProgressionService::getTierIndexByElo($elo);

        $ins = $pdo->prepare("
            INSERT INTO users (
                username, password_hash, role, account_status, avatar_card, selected_title_id,
                elo_rating, peak_elo, coins, dismantle_points, free_packs, highest_tier_idx, settings_json
            ) VALUES (
                :u, :h, :role, 'active', 'BT1-010', 1,
                :elo, :pelo, :c, :sh, :pk, :hi, :s
            )
        ");
        $ins->execute([
            ':u' => $username,
            ':h' => $hash,
            ':role' => $role,
            ':elo' => $elo,
            ':pelo' => $elo,
            ':c' => $coins,
            ':sh' => $shards,
            ':pk' => $packs,
            ':hi' => $tierIdx,
            ':s' => $settingsJson,
        ]);

        $newId = (int)$pdo->lastInsertId();
        $pdo->prepare("INSERT IGNORE INTO user_titles (user_id, title_id) VALUES (:uid, 1)")
            ->execute([':uid' => $newId]);

        if ($grantStarter) {
            DeckService::createStarterDeckForUser($newId, 'red_greymon', true);
        }

        if ($coins > 0 || $shards > 0 || $packs > 0) {
            ProgressionService::logEconomyTx($pdo, $newId, 'admin_grant', "Recursos iniciales asignados por Admin #{$adminId}", $coins, $shards, $packs);
        }
        ProgressionService::evaluateAndUnlockAchievementsInTransaction($pdo, $newId);

        return [
            'ok' => true,
            'user_id' => $newId,
            'detail' => self::getUserDetail($newId),
        ];
    }

    public static function getUserDetail(int $targetId): ?array
    {
        $pdo = Database::getConnection();
        $stmt = $pdo->prepare("
            SELECT u.*, t.name AS title_name, t.badge_color AS title_color
            FROM users u
            LEFT JOIN titles t ON t.id = u.selected_title_id
            WHERE u.id = :id
            LIMIT 1
        ");
        $stmt->execute([':id' => $targetId]);
        $u = $stmt->fetch(PDO::FETCH_ASSOC);
        if (!$u) {
            return null;
        }

        // Resumen de colección por rareza visual
        $colStmt = $pdo->prepare("
            SELECT unlocked_rarity, COUNT(*) AS unique_cnt, COALESCE(SUM(quantity), 0) AS copies_cnt
            FROM user_cards
            WHERE user_id = :uid AND quantity > 0
            GROUP BY unlocked_rarity
        ");
        $colStmt->execute([':uid' => $targetId]);
        $byRarity = ['C' => 0, 'U' => 0, 'R' => 0, 'SR' => 0, 'SEC' => 0, 'SP' => 0];
        $uniqueTotal = 0;
        $copiesTotal = 0;
        foreach ($colStmt->fetchAll(PDO::FETCH_ASSOC) as $cr) {
            $rar = (string)$cr['unlocked_rarity'];
            $uCnt = (int)$cr['unique_cnt'];
            $cCnt = (int)$cr['copies_cnt'];
            if (isset($byRarity[$rar])) {
                $byRarity[$rar] = $uCnt;
            }
            $uniqueTotal += $uCnt;
            $copiesTotal += $cCnt;
        }

        // Mazos creados por el usuario con su desglose de cartas
        $decks = DeckService::listUserDecks($targetId);
        foreach ($decks as &$d) {
            $fullDeck = DeckService::getDeck((int)$d['id'], $targetId);
            $d['egg_cards'] = $fullDeck['egg_cards'] ?? [];
            $d['main_cards'] = $fullDeck['main_cards'] ?? [];
        }
        unset($d);

        // Títulos (todos los del catálogo + estado de posesión en user_titles)
        $utStmt = $pdo->prepare("SELECT title_id FROM user_titles WHERE user_id = :uid");
        $utStmt->execute([':uid' => $targetId]);
        $ownedTitles = [];
        foreach ($utStmt->fetchAll(PDO::FETCH_COLUMN) as $tid) {
            $ownedTitles[(int)$tid] = true;
        }
        $titlesOut = [];
        foreach ($pdo->query("SELECT * FROM titles ORDER BY id ASC")->fetchAll(PDO::FETCH_ASSOC) as $t) {
            $tid = (int)$t['id'];
            $titlesOut[] = [
                'id' => $tid,
                'code' => $t['code'],
                'name' => $t['name'],
                'description' => $t['description'],
                'badge_color' => $t['badge_color'],
                'is_default' => ((int)$t['is_default'] === 1),
                'min_elo' => (int)$t['min_elo'],
                'min_wins' => (int)$t['min_wins'],
                'unlocked' => ((int)$t['is_default'] === 1) || isset($ownedTitles[$tid]),
            ];
        }

        // Logros y Medallas
        $uaStmt = $pdo->prepare("SELECT achievement_id, unlocked_at FROM user_achievements WHERE user_id = :uid");
        $uaStmt->execute([':uid' => $targetId]);
        $ownedAch = [];
        foreach ($uaStmt->fetchAll(PDO::FETCH_ASSOC) as $uar) {
            $ownedAch[(int)$uar['achievement_id']] = $uar['unlocked_at'];
        }
        $achOut = [];
        foreach ($pdo->query("SELECT * FROM achievements ORDER BY id ASC")->fetchAll(PDO::FETCH_ASSOC) as $a) {
            $aid = (int)$a['id'];
            $achOut[] = [
                'id' => $aid,
                'code' => $a['code'],
                'name' => $a['name'],
                'description' => $a['description'],
                'category' => $a['category'],
                'medal_tier' => $a['medal_tier'],
                'icon' => $a['icon'],
                'reward_coins' => (int)$a['reward_coins'],
                'reward_shards' => (int)$a['reward_shards'],
                'reward_packs' => (int)$a['reward_packs'],
                'unlocked' => isset($ownedAch[$aid]),
                'unlocked_at' => $ownedAch[$aid] ?? null,
            ];
        }

        // Perfil público para reutilizar historial formateado
        $pub = AuthService::getPublicProfile($targetId, 30);

        // Últimas transacciones de economía del usuario
        $txStmt = $pdo->prepare("
            SELECT id, tx_type, summary, coins_delta, shards_delta, packs_delta, created_at
            FROM shop_transactions
            WHERE user_id = :uid
            ORDER BY id DESC
            LIMIT 40
        ");
        $txStmt->execute([':uid' => $targetId]);

        $favRaw = json_decode((string)($u['favorite_cards_json'] ?? '[]'), true);
        $favCodes = is_array($favRaw) ? array_values(array_filter(array_map('strval', $favRaw))) : [];

        return [
            'id' => (int)$u['id'],
            'username' => $u['username'],
            'role' => $u['role'] ?? 'user',
            'account_status' => $u['account_status'] ?? 'active',
            'ban_reason' => $u['ban_reason'],
            'banned_until' => $u['banned_until'],
            'avatar_card' => $u['avatar_card'],
            'bio' => $u['bio'],
            'selected_title_id' => (int)($u['selected_title_id'] ?? 1),
            'title_name' => $u['title_name'] ?? 'Tamer Iniciado',
            'title_color' => $u['title_color'] ?? '#00d4ff',
            'elo_rating' => (int)$u['elo_rating'],
            'peak_elo' => (int)$u['peak_elo'],
            'highest_tier_idx' => (int)($u['highest_tier_idx'] ?? 1),
            'rank_tier' => AuthService::computeRankTier((int)$u['elo_rating']),
            'ranked_status' => AuthService::computeRankedStatus($u),
            'coins' => (int)$u['coins'],
            'dismantle_points' => (int)$u['dismantle_points'],
            'free_packs' => (int)$u['free_packs'],
            'casual_wins' => (int)$u['casual_wins'],
            'casual_losses' => (int)$u['casual_losses'],
            'casual_draws' => (int)$u['casual_draws'],
            'ranked_wins' => (int)$u['ranked_wins'],
            'ranked_losses' => (int)$u['ranked_losses'],
            'ranked_draws' => (int)$u['ranked_draws'],
            'private_played' => (int)$u['private_played'],
            'abandon_count' => (int)$u['abandon_count'],
            'abandon_streak' => (int)$u['abandon_streak'],
            'favorite_card_codes' => $favCodes,
            'favorite_cards' => AuthService::hydrateFavoriteCards($pdo, $targetId, $u['favorite_cards_json'] ?? null),
            'stats' => AuthService::formatStats($u),
            'collection_stats' => [
                'unique_cards' => $uniqueTotal,
                'total_copies' => $copiesTotal,
                'by_visual_rarity' => $byRarity,
            ],
            'decks' => $decks,
            'titles' => $titlesOut,
            'achievements' => $achOut,
            'history' => $pub['history'] ?? [],
            'transactions' => $txStmt->fetchAll(PDO::FETCH_ASSOC),
            'last_seen_at' => $u['last_seen_at'],
            'created_at' => $u['created_at'],
        ];
    }

    /**
     * Busca cartas en el inventario del usuario o en todo el catálogo para permitir al Admin ver, agregar, quitar o cambiar rareza.
     */
    public static function searchUserCards(int $targetId, array $filters): array
    {
        $pdo = Database::getConnection();
        $mode = (string)($filters['mode'] ?? 'owned'); // owned | all | missing
        $where = ["c.type <> 'Token'"];
        $params = [':uid' => $targetId];

        if ($mode === 'owned') {
            $where[] = "COALESCE(uc.quantity, 0) > 0";
        } elseif ($mode === 'missing') {
            $where[] = "COALESCE(uc.quantity, 0) = 0";
        }

        $q = Security::cleanString($filters['q'] ?? '', 80);
        if ($q !== '') {
            $like = '%' . str_replace(['%', '_'], ['\\%', '\\_'], $q) . '%';
            $where[] = "(c.card_number LIKE :q1 OR c.name LIKE :q2)";
            $params[':q1'] = $like;
            $params[':q2'] = $like;
        }

        $color = Security::cleanString($filters['color'] ?? '', 24);
        if ($color !== '') {
            $where[] = "(c.color = :c1 OR c.color2 = :c2)";
            $params[':c1'] = $color;
            $params[':c2'] = $color;
        }

        $vRarity = strtoupper(Security::cleanString($filters['visual_rarity'] ?? '', 8));
        if (in_array($vRarity, ShopService::RARITY_ORDER, true)) {
            $where[] = "COALESCE(uc.unlocked_rarity, 'C') = :vr";
            $params[':vr'] = $vRarity;
        }

        $setPrefix = strtoupper(Security::cleanString($filters['set_prefix'] ?? '', 16));
        if ($setPrefix !== '') {
            $where[] = "c.set_prefix = :sp";
            $params[':sp'] = $setPrefix;
        }

        $whereSql = implode(' AND ', $where);
        $page = max(1, (int)($filters['page'] ?? 1));
        $perPage = max(12, min(60, (int)($filters['per_page'] ?? 24)));
        $offset = ($page - 1) * $perPage;

        $cntStmt = $pdo->prepare("
            SELECT COUNT(*)
            FROM cards c
            LEFT JOIN user_cards uc ON uc.card_number = c.card_number AND uc.user_id = :uid
            WHERE {$whereSql}
        ");
        foreach ($params as $k => $v) {
            $cntStmt->bindValue($k, $v);
        }
        $cntStmt->execute();
        $total = (int)$cntStmt->fetchColumn();

        $orderSql = ($mode === 'owned')
            ? "uc.quantity DESC, FIELD(uc.unlocked_rarity, 'SP','SEC','SR','R','U','C'), c.card_number ASC"
            : "COALESCE(uc.quantity, 0) DESC, c.card_number ASC";

        $stmt = $pdo->prepare("
            SELECT c.*, COALESCE(uc.quantity, 0) AS owned_qty, COALESCE(uc.unlocked_rarity, 'C') AS unlocked_rarity
            FROM cards c
            LEFT JOIN user_cards uc ON uc.card_number = c.card_number AND uc.user_id = :uid
            WHERE {$whereSql}
            ORDER BY {$orderSql}
            LIMIT :lim OFFSET :off
        ");
        foreach ($params as $k => $v) {
            $stmt->bindValue($k, $v);
        }
        $stmt->bindValue(':lim', $perPage, PDO::PARAM_INT);
        $stmt->bindValue(':off', $offset, PDO::PARAM_INT);
        $stmt->execute();

        $cards = [];
        foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $r) {
            $item = CardService::formatCardForClient($r);
            $item['catalog_rarity'] = $item['rarity'];
            $item['owned_qty'] = (int)$r['owned_qty'];
            $item['unlocked_rarity'] = (string)$r['unlocked_rarity'];
            $item['rarity'] = $item['owned_qty'] > 0 ? $item['unlocked_rarity'] : 'C';
            $cards[] = $item;
        }

        return [
            'ok' => true,
            'cards' => $cards,
            'pagination' => [
                'page' => $page,
                'per_page' => $perPage,
                'total' => $total,
                'total_pages' => max(1, (int)ceil($total / $perPage)),
            ],
        ];
    }

    public static function updateUser(int $adminId, int $targetId, array $data): array
    {
        $pdo = Database::getConnection();
        $pdo->beginTransaction();
        try {
            $uStmt = $pdo->prepare("SELECT * FROM users WHERE id = :id LIMIT 1 FOR UPDATE");
            $uStmt->execute([':id' => $targetId]);
            $u = $uStmt->fetch(PDO::FETCH_ASSOC);
            if (!$u) {
                throw new RuntimeException('Usuario no encontrado.');
            }

            $username = isset($data['username']) ? trim((string)$data['username']) : (string)$u['username'];
            if (!preg_match('/^[a-zA-Z0-9_\-]{3,24}$/', $username)) {
                throw new RuntimeException('El nombre de usuario debe tener entre 3 y 24 caracteres válidos.');
            }
            if ($username !== $u['username']) {
                $chk = $pdo->prepare("SELECT id FROM users WHERE username = :un AND id <> :id LIMIT 1");
                $chk->execute([':un' => $username, ':id' => $targetId]);
                if ($chk->fetch()) {
                    throw new RuntimeException('Ese nombre de usuario ya está ocupado por otra cuenta.');
                }
            }

            $role = isset($data['role']) ? (string)$data['role'] : (string)$u['role'];
            if (!in_array($role, ['user', 'admin'], true)) {
                throw new RuntimeException('Rol inválido.');
            }
            if ($targetId === $adminId && $role !== 'admin') {
                throw new RuntimeException('No puedes quitarte tus propios permisos de Administrador.');
            }

            $newPassword = (string)($data['new_password'] ?? '');
            $passwordHash = (string)$u['password_hash'];
            if ($newPassword !== '') {
                if (mb_strlen($newPassword, 'UTF-8') < 8 || mb_strlen($newPassword, 'UTF-8') > 128) {
                    throw new RuntimeException('La nueva contraseña debe tener entre 8 y 128 caracteres.');
                }
                $passwordHash = Security::hashPassword($newPassword);
            }

            $elo = isset($data['elo_rating']) ? max(100, min(5000, (int)$data['elo_rating'])) : (int)$u['elo_rating'];
            $peakElo = isset($data['peak_elo']) ? max($elo, min(5000, (int)$data['peak_elo'])) : max($elo, (int)$u['peak_elo']);

            $oldCoins = (int)$u['coins'];
            $oldShards = (int)$u['dismantle_points'];
            $oldPacks = (int)$u['free_packs'];

            $coins = isset($data['coins']) ? max(0, min(99999999, (int)$data['coins'])) : $oldCoins;
            $shards = isset($data['dismantle_points']) ? max(0, min(99999999, (int)$data['dismantle_points'])) : $oldShards;
            $packs = isset($data['free_packs']) ? max(0, min(9999, (int)$data['free_packs'])) : $oldPacks;

            $titleId = isset($data['selected_title_id']) ? max(1, (int)$data['selected_title_id']) : (int)$u['selected_title_id'];
            $pdo->prepare("INSERT IGNORE INTO user_titles (user_id, title_id) VALUES (:uid, :tid)")
                ->execute([':uid' => $targetId, ':tid' => $titleId]);

            $avatarCard = isset($data['avatar_card']) ? Security::cleanString($data['avatar_card'], 24) : (string)$u['avatar_card'];
            if ($avatarCard === '') {
                $avatarCard = 'BT1-010';
            }
            $bio = isset($data['bio']) ? Security::cleanString($data['bio'], 200) : (string)$u['bio'];

            $cWins = isset($data['casual_wins']) ? max(0, (int)$data['casual_wins']) : (int)$u['casual_wins'];
            $cLoss = isset($data['casual_losses']) ? max(0, (int)$data['casual_losses']) : (int)$u['casual_losses'];
            $cDraw = isset($data['casual_draws']) ? max(0, (int)$data['casual_draws']) : (int)$u['casual_draws'];
            $rWins = isset($data['ranked_wins']) ? max(0, (int)$data['ranked_wins']) : (int)$u['ranked_wins'];
            $rLoss = isset($data['ranked_losses']) ? max(0, (int)$data['ranked_losses']) : (int)$u['ranked_losses'];
            $rDraw = isset($data['ranked_draws']) ? max(0, (int)$data['ranked_draws']) : (int)$u['ranked_draws'];

            $abandonStreak = (int)$u['abandon_streak'];
            $rankedBannedUntil = $u['ranked_banned_until'];
            if (!empty($data['clear_ranked_penalty'])) {
                $abandonStreak = 0;
                $rankedBannedUntil = null;
            }

            $upd = $pdo->prepare("
                UPDATE users
                SET username = :un,
                    password_hash = :pw,
                    role = :role,
                    elo_rating = :elo,
                    peak_elo = :pelo,
                    coins = :c,
                    dismantle_points = :sh,
                    free_packs = :pk,
                    selected_title_id = :tid,
                    avatar_card = :av,
                    bio = :bio,
                    casual_wins = :cw,
                    casual_losses = :cl,
                    casual_draws = :cd,
                    ranked_wins = :rw,
                    ranked_losses = :rl,
                    ranked_draws = :rd,
                    abandon_streak = :ast,
                    ranked_banned_until = :rbu
                WHERE id = :id
            ");
            $upd->execute([
                ':un' => $username,
                ':pw' => $passwordHash,
                ':role' => $role,
                ':elo' => $elo,
                ':pelo' => $peakElo,
                ':c' => $coins,
                ':sh' => $shards,
                ':pk' => $packs,
                ':tid' => $titleId,
                ':av' => $avatarCard,
                ':bio' => $bio,
                ':cw' => $cWins,
                ':cl' => $cLoss,
                ':cd' => $cDraw,
                ':rw' => $rWins,
                ':rl' => $rLoss,
                ':rd' => $rDraw,
                ':ast' => $abandonStreak,
                ':rbu' => $rankedBannedUntil,
                ':id' => $targetId,
            ]);

            $dCoins = $coins - $oldCoins;
            $dShards = $shards - $oldShards;
            $dPacks = $packs - $oldPacks;
            if ($dCoins !== 0 || $dShards !== 0 || $dPacks !== 0) {
                ProgressionService::logEconomyTx(
                    $pdo,
                    $targetId,
                    'admin_adjust',
                    "Ajuste administrativo por Admin #{$adminId}",
                    $dCoins,
                    $dShards,
                    $dPacks
                );
            }

            $pdo->commit();
            return [
                'ok' => true,
                'detail' => self::getUserDetail($targetId),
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
            error_log('[Admin UpdateUser Error] ' . $e->getMessage());
            return ['ok' => false, 'error' => 'Error al actualizar la cuenta del usuario.'];
        }
    }

    public static function setAccountStatus(
        int $adminId,
        int $targetId,
        string $status,
        string $reason = '',
        ?int $banHours = null
    ): array {
        if (!in_array($status, ['active', 'locked', 'banned'], true)) {
            return ['ok' => false, 'error' => 'Estado de cuenta inválido.'];
        }
        if ($adminId === $targetId && $status !== 'active') {
            return ['ok' => false, 'error' => 'No puedes bloquear ni banear tu propia cuenta de Administrador.'];
        }

        $pdo = Database::getConnection();
        $cleanReason = Security::cleanString($reason, 240);
        $bannedUntil = null;

        if ($status === 'active') {
            $cleanReason = null;
            $bannedUntil = null;
        } elseif ($status === 'banned' && $banHours !== null && $banHours > 0) {
            $bannedUntil = date('Y-m-d H:i:s', time() + ($banHours * 3600));
        }

        $stmt = $pdo->prepare("
            UPDATE users
            SET account_status = :st,
                ban_reason = :rs,
                banned_until = :bu
            WHERE id = :id
        ");
        $stmt->execute([
            ':st' => $status,
            ':rs' => $cleanReason !== '' ? $cleanReason : null,
            ':bu' => $bannedUntil,
            ':id' => $targetId,
        ]);

        if ($status !== 'active') {
            $pdo->prepare("DELETE FROM matchmaking_queue WHERE user_id = :uid")->execute([':uid' => $targetId]);
            $pdo->prepare("
                UPDATE matches
                SET status = 'cancelled', phase = 'finished', end_reason = 'admin_closed', ended_at = NOW()
                WHERE status IN ('waiting', 'active') AND (player1_id = :u1 OR player2_id = :u2)
            ")->execute([':u1' => $targetId, ':u2' => $targetId]);
        }

        return [
            'ok' => true,
            'detail' => self::getUserDetail($targetId),
        ];
    }

    public static function deleteUser(int $adminId, int $targetId): array
    {
        if ($adminId === $targetId) {
            return ['ok' => false, 'error' => 'No puedes eliminar tu propia cuenta de Administrador en sesión.'];
        }
        $pdo = Database::getConnection();
        $pdo->beginTransaction();
        try {
            $chk = $pdo->prepare("SELECT username FROM users WHERE id = :id LIMIT 1 FOR UPDATE");
            $chk->execute([':id' => $targetId]);
            if (!$chk->fetch()) {
                $pdo->rollBack();
                return ['ok' => false, 'error' => 'La cuenta indicada no existe.'];
            }

            // Cerrar cualquier partida activa donde participaba como P2 antes de que ON DELETE SET NULL limpie player2_id
            $pdo->prepare("
                UPDATE matches
                SET status = 'cancelled', phase = 'finished', end_reason = 'admin_deleted_user', ended_at = NOW()
                WHERE status IN ('waiting', 'active') AND (player1_id = :u1 OR player2_id = :u2)
            ")->execute([':u1' => $targetId, ':u2' => $targetId]);

            $pdo->prepare("DELETE FROM users WHERE id = :id")->execute([':id' => $targetId]);
            $pdo->commit();
            return ['ok' => true];
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            error_log('[Admin DeleteUser Error] ' . $e->getMessage());
            return ['ok' => false, 'error' => 'Error al eliminar el usuario.'];
        }
    }

    public static function setUserCard(
        int $adminId,
        int $targetId,
        string $cardNumber,
        int $quantity,
        string $unlockedRarity
    ): array {
        $cn = Security::cleanString($cardNumber, 24);
        $qty = max(0, min(999, $quantity));
        $rar = strtoupper(trim($unlockedRarity));
        if (!in_array($rar, ShopService::RARITY_ORDER, true)) {
            return ['ok' => false, 'error' => 'Rareza visual inválida.'];
        }

        $pdo = Database::getConnection();
        $cStmt = $pdo->prepare("SELECT card_number, name, type FROM cards WHERE card_number = :cn LIMIT 1");
        $cStmt->execute([':cn' => $cn]);
        $card = $cStmt->fetch(PDO::FETCH_ASSOC);
        if (!$card || $card['type'] === 'Token') {
            return ['ok' => false, 'error' => 'Carta inválida o tipo Token no coleccionable.'];
        }

        if ($qty === 0) {
            $pdo->prepare("DELETE FROM user_cards WHERE user_id = :uid AND card_number = :cn")
                ->execute([':uid' => $targetId, ':cn' => $cn]);
        } else {
            $pdo->prepare("
                INSERT INTO user_cards (user_id, card_number, quantity, unlocked_rarity)
                VALUES (:uid, :cn, :qty, :rar)
                ON DUPLICATE KEY UPDATE
                    quantity = VALUES(quantity),
                    unlocked_rarity = VALUES(unlocked_rarity)
            ")->execute([
                ':uid' => $targetId,
                ':cn' => $cn,
                ':qty' => $qty,
                ':rar' => $rar,
            ]);
        }

        return [
            'ok' => true,
            'card_number' => $cn,
            'quantity' => $qty,
            'unlocked_rarity' => $rar,
            'detail' => self::getUserDetail($targetId),
        ];
    }

    public static function toggleUserTitle(int $adminId, int $targetId, int $titleId, bool $grant): array
    {
        $pdo = Database::getConnection();
        $tStmt = $pdo->prepare("SELECT id, is_default FROM titles WHERE id = :id LIMIT 1");
        $tStmt->execute([':id' => $titleId]);
        $title = $tStmt->fetch(PDO::FETCH_ASSOC);
        if (!$title) {
            return ['ok' => false, 'error' => 'Título inexistente.'];
        }
        if (!$grant && (int)$title['is_default'] === 1) {
            return ['ok' => false, 'error' => 'El título inicial por defecto no se puede revocar.'];
        }

        if ($grant) {
            $pdo->prepare("INSERT IGNORE INTO user_titles (user_id, title_id) VALUES (:uid, :tid)")
                ->execute([':uid' => $targetId, ':tid' => $titleId]);
        } else {
            $pdo->prepare("DELETE FROM user_titles WHERE user_id = :uid AND title_id = :tid")
                ->execute([':uid' => $targetId, ':tid' => $titleId]);
            $pdo->prepare("UPDATE users SET selected_title_id = 1 WHERE id = :uid AND selected_title_id = :tid")
                ->execute([':uid' => $targetId, ':tid' => $titleId]);
        }

        return [
            'ok' => true,
            'detail' => self::getUserDetail($targetId),
        ];
    }

    public static function toggleUserAchievement(int $adminId, int $targetId, int $achievementId, bool $grant): array
    {
        $pdo = Database::getConnection();
        $aStmt = $pdo->prepare("SELECT id, name FROM achievements WHERE id = :id LIMIT 1");
        $aStmt->execute([':id' => $achievementId]);
        if (!$aStmt->fetch()) {
            return ['ok' => false, 'error' => 'Logro/Medalla inexistente.'];
        }

        if ($grant) {
            $pdo->prepare("INSERT IGNORE INTO user_achievements (user_id, achievement_id) VALUES (:uid, :aid)")
                ->execute([':uid' => $targetId, ':aid' => $achievementId]);
        } else {
            $pdo->prepare("DELETE FROM user_achievements WHERE user_id = :uid AND achievement_id = :aid")
                ->execute([':uid' => $targetId, ':aid' => $achievementId]);
        }

        return [
            'ok' => true,
            'detail' => self::getUserDetail($targetId),
        ];
    }

    public static function updateUserDeckMeta(int $adminId, int $targetId, int $deckId, string $name, string $description): array
    {
        $pdo = Database::getConnection();
        $cleanName = Security::cleanString($name, 80);
        if ($cleanName === '') {
            return ['ok' => false, 'error' => 'El nombre del mazo no puede estar vacío.'];
        }
        $cleanDesc = Security::cleanString($description, 250);
        $stmt = $pdo->prepare("UPDATE decks SET name = :n, description = :d WHERE id = :id AND user_id = :uid");
        $stmt->execute([':n' => $cleanName, ':d' => $cleanDesc, ':id' => $deckId, ':uid' => $targetId]);
        return [
            'ok' => true,
            'detail' => self::getUserDetail($targetId),
        ];
    }

    public static function deleteUserDeck(int $adminId, int $targetId, int $deckId): array
    {
        if (!DeckService::deleteDeck($deckId, $targetId)) {
            return ['ok' => false, 'error' => 'Mazo no encontrado.'];
        }
        return [
            'ok' => true,
            'detail' => self::getUserDetail($targetId),
        ];
    }

    public static function forceCloseMatch(int $adminId, int $matchId): array
    {
        $pdo = Database::getConnection();
        $stmt = $pdo->prepare("
            UPDATE matches
            SET status = 'cancelled',
                phase = 'finished',
                end_reason = 'admin_closed',
                ended_at = NOW()
            WHERE id = :id AND status IN ('waiting', 'active')
        ");
        $stmt->execute([':id' => $matchId]);
        if ($stmt->rowCount() === 0) {
            return ['ok' => false, 'error' => 'La partida ya no se encuentra activa.'];
        }
        return ['ok' => true];
    }

    public static function getGameSettings(): array
    {
        $pdo = Database::getConnection();
        $rules = SandboxEngine::getAllTurnRules($pdo);
        return [
            'ok' => true,
            'modes' => $rules,
        ];
    }

    public static function updateGameSettings(int $adminId, array $payload): array
    {
        $pdo = Database::getConnection();
        $modesInput = is_array($payload['modes'] ?? null) ? $payload['modes'] : [];

        $allowedModes = ['private', 'casual', 'ranked'];
        $toSave = [];

        foreach ($allowedModes as $m) {
            $cfg = is_array($modesInput[$m] ?? null) ? $modesInput[$m] : [];
            $sec = isset($cfg['turn_seconds']) ? (int)$cfg['turn_seconds'] : 300;
            if ($sec < 30 || $sec > 3600) {
                return [
                    'ok' => false,
                    'error' => "El tiempo límite de turno para '{$m}' debe estar entre 30 y 3600 segundos (30s a 60 min).",
                ];
            }
            $act = (string)($cfg['timeout_action'] ?? 'pass_turn');
            if (!in_array($act, ['pass_turn', 'concede'], true)) {
                return [
                    'ok' => false,
                    'error' => "Acción de fin de tiempo inválida para '{$m}'.",
                ];
            }
            $toSave["turn_seconds_{$m}"] = (string)$sec;
            $toSave["turn_action_{$m}"] = $act;
        }

        $pdo->exec("
            CREATE TABLE IF NOT EXISTS `system_settings` (
                `setting_key` VARCHAR(64) NOT NULL PRIMARY KEY,
                `setting_value` VARCHAR(255) NOT NULL,
                `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        ");

        $pdo->beginTransaction();
        try {
            $up = $pdo->prepare("
                INSERT INTO system_settings (setting_key, setting_value)
                VALUES (:k, :v)
                ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)
            ");
            foreach ($toSave as $k => $v) {
                $up->execute([':k' => $k, ':v' => $v]);
            }
            $pdo->commit();
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            error_log('[Admin SaveGameSettings] ' . $e->getMessage());
            return ['ok' => false, 'error' => 'Error al guardar la configuración de partidas.'];
        }

        SandboxEngine::invalidateRulesCache();

        return [
            'ok' => true,
            'modes' => SandboxEngine::getAllTurnRules($pdo),
        ];
    }
}
