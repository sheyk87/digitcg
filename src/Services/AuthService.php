<?php
declare(strict_types=1);

namespace DigiTCG\Services;

use DigiTCG\Core\Database;
use DigiTCG\Core\Security;
use PDO;
use SensitiveParameter;

final class AuthService
{
    public static function defaultSettings(): array
    {
        return [
            'rarity_effects' => true,
            'board_animations' => true,
            'sound_effects' => true,
            'auto_scroll_log' => true,
            'combat_card_hud' => true,
        ];
    }

    public static function parseSettings(?string $json): array
    {
        $defaults = self::defaultSettings();
        if (!$json) {
            return $defaults;
        }
        $decoded = json_decode($json, true);
        if (!is_array($decoded)) {
            return $defaults;
        }
        foreach ($defaults as $k => $v) {
            if (array_key_exists($k, $decoded)) {
                $defaults[$k] = (bool)$decoded[$k];
            }
        }
        return $defaults;
    }

    public static function computeRankTier(int $elo): array
    {
        if ($elo >= 1400) {
            return ['name' => 'Ultra / Soberano', 'code' => 'ultra', 'color' => '#f43f5e'];
        }
        if ($elo >= 1250) {
            return ['name' => 'Mega', 'code' => 'mega', 'color' => '#facc15'];
        }
        if ($elo >= 1150) {
            return ['name' => 'Ultimate', 'code' => 'ultimate', 'color' => '#a855f7'];
        }
        if ($elo >= 1050) {
            return ['name' => 'Champion', 'code' => 'champion', 'color' => '#3b82f6'];
        }
        if ($elo >= 950) {
            return ['name' => 'Rookie', 'code' => 'rookie', 'color' => '#10b981'];
        }
        return ['name' => 'In-Training', 'code' => 'intraining', 'color' => '#94a3b8'];
    }

    public static function register(
        string $username,
        #[SensitiveParameter] string $password,
        #[SensitiveParameter] string $passwordConfirm
    ): array {
        $ip = Security::getClientIp();
        if (!Security::checkRateLimit("register:$ip", 6, 600)) {
            return ['ok' => false, 'error' => 'Demasiados registros recientes. Espera unos minutos.', 'status' => 429];
        }

        $username = trim($username);
        if (!preg_match('/^[a-zA-Z0-9_\-]{3,24}$/', $username)) {
            return [
                'ok' => false,
                'error' => 'El nombre de usuario debe tener entre 3 y 24 caracteres (letras, números, guion o guion bajo).',
                'status' => 400,
            ];
        }

        if (mb_strlen($password, 'UTF-8') < 8 || mb_strlen($password, 'UTF-8') > 128) {
            return ['ok' => false, 'error' => 'La contraseña debe tener entre 8 y 128 caracteres.', 'status' => 400];
        }

        if (!hash_equals($password, $passwordConfirm)) {
            return ['ok' => false, 'error' => 'Las contraseñas no coinciden.', 'status' => 400];
        }

        $pdo = Database::getConnection();
        $chk = $pdo->prepare("SELECT id FROM users WHERE username = :u LIMIT 1");
        $chk->execute([':u' => $username]);
        if ($chk->fetch()) {
            return ['ok' => false, 'error' => 'Ese nombre de Tamer ya está en uso.', 'status' => 409];
        }

        $hash = Security::hashPassword($password);
        $settingsJson = json_encode(self::defaultSettings(), JSON_UNESCAPED_UNICODE);

        $ins = $pdo->prepare("
            INSERT INTO users (
                username, password_hash, role, account_status, avatar_card, selected_title_id,
                elo_rating, peak_elo, coins, dismantle_points, free_packs, highest_tier_idx, settings_json
            )
            VALUES (:u, :h, 'user', 'active', 'BT1-010', 1, 1000, 1000, 0, 0, 0, 1, :s)
        ");
        $ins->execute([
            ':u' => $username,
            ':h' => $hash,
            ':s' => $settingsJson,
        ]);

        $userId = (int)$pdo->lastInsertId();
        $pdo->prepare("INSERT IGNORE INTO user_titles (user_id, title_id) VALUES (:uid, 1)")
            ->execute([':uid' => $userId]);

        Security::setAuthenticatedUser($userId);

        // Crear el mazo de inicio único y acreditar únicamente sus cartas en user_cards (rareza C)
        try {
            DeckService::createStarterDeckForUser($userId, 'red_greymon', true);
            ProgressionService::evaluateAndUnlockAchievementsInTransaction($pdo, $userId);
        } catch (\Throwable $e) {
            error_log('[StarterDeck Init] ' . $e->getMessage());
        }

        return [
            'ok' => true,
            'user' => self::getSessionUser($userId),
            'csrf_token' => Security::getCsrfToken(),
        ];
    }

    public static function login(string $username, #[SensitiveParameter] string $password): array
    {
        $ip = Security::getClientIp();
        $sec = $GLOBALS['DIGITCG_CONFIG']['security'] ?? [];
        $maxAtt = (int)($sec['login_max_attempts'] ?? 8);
        $lockSec = (int)($sec['login_lockout_seconds'] ?? 300);

        $username = trim($username);
        if (!Security::checkRateLimit("login:$ip:" . strtolower($username), $maxAtt, $lockSec)) {
            return ['ok' => false, 'error' => 'Demasiados intentos fallidos. Espera 5 minutos.', 'status' => 429];
        }

        $pdo = Database::getConnection();
        $stmt = $pdo->prepare("
            SELECT id, password_hash, account_status, ban_reason, banned_until
            FROM users
            WHERE username = :u
            LIMIT 1
        ");
        $stmt->execute([':u' => $username]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);

        // Verificación en tiempo constante para evitar enumeración por tiempos
        $dummyHash = '$2y$12$abcdefghijklmnopqrstuv1234567890123456789012345678901';
        $valid = password_verify($password, $row ? (string)$row['password_hash'] : $dummyHash);

        if (!$row || !$valid) {
            return ['ok' => false, 'error' => 'Usuario o contraseña incorrectos.', 'status' => 401];
        }

        $userId = (int)$row['id'];
        $status = (string)($row['account_status'] ?? 'active');

        if ($status === 'banned' && !empty($row['banned_until']) && strtotime((string)$row['banned_until']) <= time()) {
            $pdo->prepare("UPDATE users SET account_status = 'active', ban_reason = NULL, banned_until = NULL WHERE id = :id")
                ->execute([':id' => $userId]);
            $status = 'active';
        }

        if ($status === 'locked') {
            $extra = !empty($row['ban_reason']) ? ' Motivo: ' . $row['ban_reason'] : '';
            return [
                'ok' => false,
                'error' => 'Tu cuenta se encuentra bloqueada temporalmente por un administrador.' . $extra,
                'status' => 403,
            ];
        }

        if ($status === 'banned') {
            $untilTxt = !empty($row['banned_until']) ? (' hasta ' . $row['banned_until']) : ' de forma permanente';
            $reasonTxt = !empty($row['ban_reason']) ? (' Motivo: ' . $row['ban_reason']) : '';
            return [
                'ok' => false,
                'error' => "Tu cuenta ha sido suspendida{$untilTxt}.{$reasonTxt}",
                'status' => 403,
            ];
        }

        $upd = $pdo->prepare("UPDATE users SET last_seen_at = NOW() WHERE id = :id");
        $upd->execute([':id' => $userId]);

        Security::setAuthenticatedUser($userId);

        return [
            'ok' => true,
            'user' => self::getSessionUser($userId),
            'csrf_token' => Security::getCsrfToken(),
        ];
    }

    public static function computeRankedStatus(array $row): array
    {
        $abandonCount = (int)($row['abandon_count'] ?? 0);
        $streak = (int)($row['abandon_streak'] ?? 0);
        $cleanGames = (int)($row['clean_games_streak'] ?? 0);
        $bannedUntilRaw = $row['ranked_banned_until'] ?? null;

        $now = time();
        $bannedUntilTs = $bannedUntilRaw ? (int)strtotime((string)$bannedUntilRaw) : 0;
        $remainingSec = max(0, $bannedUntilTs - $now);
        $gamesUntilDecay = $streak > 0 ? (3 - ($cleanGames % 3)) : 0;

        $canPlay = true;
        $reason = 'Conducta ejemplar — Acceso habilitado a partidas Ranked.';

        if ($streak >= 5) {
            $canPlay = false;
            $neededClean = (($streak - 4) * 3) - ($cleanGames % 3);
            $reason = "Bloqueado de Ranked por historial reiterado de abandonos ({$streak} puntos de sanción activos). Completa {$neededClean} partida(s) Casual(es) sin abandonar para rehabilitar tu cuenta.";
            if ($remainingSec > 0) {
                $mins = (int)ceil($remainingSec / 60);
                $reason .= " (Tiempo mínimo restante: {$mins} min).";
            }
        } elseif ($remainingSec > 0) {
            $canPlay = false;
            $mins = (int)ceil($remainingSec / 60);
            $reason = "Acceso a Ranked suspendido temporalmente por abandonar partidas ({$mins} min restantes · Nivel {$streak}). Completar 3 partidas Casuales limpias reduce 1 nivel de sanción.";
        } elseif ($streak > 0) {
            $reason = "Advertencia de conducta: tienes {$streak} abandono(s) reciente(s). Un nuevo abandono aplicará bloqueo de Ranked (juega {$gamesUntilDecay} Casual(es) limpias más para reducirlo).";
        }

        return [
            'can_play_ranked' => $canPlay,
            'abandon_count' => $abandonCount,
            'abandon_streak' => $streak,
            'clean_games_streak' => $cleanGames,
            'games_until_decay' => $gamesUntilDecay,
            'banned_until' => $remainingSec > 0 ? $bannedUntilRaw : null,
            'remaining_seconds' => $remainingSec,
            'reason' => $reason,
        ];
    }

    public static function hydrateFavoriteCards(PDO $pdo, int $userId, ?string $favJson): array
    {
        if (!$favJson) {
            return [];
        }
        $codes = json_decode($favJson, true);
        if (!is_array($codes) || empty($codes)) {
            return [];
        }
        $cleanCodes = [];
        foreach ($codes as $c) {
            if (is_string($c)) {
                $trimmed = trim($c);
                if ($trimmed !== '' && !in_array($trimmed, $cleanCodes, true)) {
                    $cleanCodes[] = $trimmed;
                }
            }
            if (count($cleanCodes) >= 3) {
                break;
            }
        }
        if (empty($cleanCodes)) {
            return [];
        }

        $ph = implode(',', array_fill(0, count($cleanCodes), '?'));
        $stmt = $pdo->prepare("
            SELECT c.*, uc.quantity AS owned_qty, uc.unlocked_rarity
            FROM user_cards uc
            INNER JOIN cards c ON c.card_number = uc.card_number
            WHERE uc.user_id = ? AND uc.quantity > 0 AND uc.card_number IN ($ph)
        ");
        $stmt->execute(array_merge([$userId], $cleanCodes));

        $byCode = [];
        foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $r) {
            $item = CardService::formatCardForClient($r);
            $item['catalog_rarity'] = $item['rarity'];
            $item['rarity'] = !empty($r['unlocked_rarity']) ? (string)$r['unlocked_rarity'] : 'C';
            $item['owned_qty'] = (int)$r['owned_qty'];
            $byCode[$item['card_number']] = $item;
        }

        $ordered = [];
        foreach ($cleanCodes as $cn) {
            if (isset($byCode[$cn])) {
                $ordered[] = $byCode[$cn];
            }
        }
        return $ordered;
    }

    public static function getSessionUser(int $userId): ?array
    {
        // Reconciliar primero cualquier partida activa cuyo tiempo de reconexión/turno ya haya expirado
        try {
            SandboxEngine::reconcileUserActiveMatches($userId);
        } catch (\Throwable $e) {
            error_log('[Session Reconcile] ' . $e->getMessage());
        }

        $pdo = Database::getConnection();
        $stmt = $pdo->prepare("
            SELECT u.id, u.username, u.role, u.account_status, u.banned_until,
                   u.avatar_card, u.bio, u.selected_title_id,
                   u.elo_rating, u.peak_elo,
                   u.coins, u.dismantle_points, u.free_packs, u.highest_tier_idx,
                   u.favorite_cards_json,
                   u.casual_wins, u.casual_losses, u.casual_draws,
                   u.ranked_wins, u.ranked_losses, u.ranked_draws,
                   u.private_played, u.abandon_count, u.abandon_streak,
                   u.clean_games_streak, u.ranked_banned_until,
                   u.settings_json, u.created_at,
                   t.name AS title_name, t.badge_color AS title_color
            FROM users u
            LEFT JOIN titles t ON t.id = u.selected_title_id
            WHERE u.id = :id
            LIMIT 1
        ");
        $stmt->execute([':id' => $userId]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        if (!$row) {
            return null;
        }

        $accStatus = (string)($row['account_status'] ?? 'active');
        if ($accStatus === 'banned' && !empty($row['banned_until']) && strtotime((string)$row['banned_until']) <= time()) {
            $pdo->prepare("UPDATE users SET account_status = 'active', ban_reason = NULL, banned_until = NULL WHERE id = :id")
                ->execute([':id' => $userId]);
            $accStatus = 'active';
        }
        if ($accStatus !== 'active') {
            return null;
        }

        // Actualizar presencia ligera
        $pdo->prepare("UPDATE users SET last_seen_at = NOW() WHERE id = :id")->execute([':id' => $userId]);

        // Contar misiones completadas pendientes de reclamar
        $dailyKey = ProgressionService::currentPeriodKey('daily');
        $weeklyKey = ProgressionService::currentPeriodKey('weekly');
        $umStmt = $pdo->prepare("
            SELECT COUNT(*)
            FROM missions m
            INNER JOIN user_missions um
              ON um.mission_id = m.id
             AND um.user_id = :uid
             AND um.period_key = IF(m.period_type = 'weekly', :wk, :dk)
            WHERE (um.progress >= m.target_value OR um.completed_at IS NOT NULL)
              AND um.claimed_at IS NULL
        ");
        $umStmt->execute([':uid' => $userId, ':wk' => $weeklyKey, ':dk' => $dailyKey]);
        $unclaimedMissions = (int)$umStmt->fetchColumn();

        // Buscar si tiene partida activa en curso para reconexión o control multi-pestaña
        $activeStmt = $pdo->prepare("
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
        $activeStmt->execute([':u1' => $userId, ':u2' => $userId]);
        $activeMatch = $activeStmt->fetch(PDO::FETCH_ASSOC) ?: null;

        $activeSummary = null;
        if ($activeMatch) {
            $isP1 = ((int)$activeMatch['player1_id'] === $userId);
            $myDiscAt = $isP1 ? (int)$activeMatch['p1_disconnected_at'] : (int)$activeMatch['p2_disconnected_at'];
            $rivalName = $isP1 ? ($activeMatch['p2_username'] ?? 'Esperando rival') : ($activeMatch['p1_username'] ?? 'Rival');
            $recLimit = (int)($GLOBALS['DIGITCG_CONFIG']['game']['reconnect_timeout_seconds'] ?? 120);
            $activeSummary = [
                'id' => (int)$activeMatch['id'],
                'room_code' => $activeMatch['room_code'],
                'match_type' => $activeMatch['match_type'],
                'status' => $activeMatch['status'],
                'turn_number' => (int)$activeMatch['turn_number'],
                'phase' => $activeMatch['phase'],
                'rival_username' => $rivalName,
                'is_disconnected' => ($myDiscAt > 0),
                'reconnect_deadline' => $myDiscAt > 0 ? ($myDiscAt + $recLimit) : 0,
                'reconnect_remaining' => $myDiscAt > 0 ? max(0, ($myDiscAt + $recLimit) - time()) : $recLimit,
            ];
        }

        $role = (string)($row['role'] ?? 'user');

        return [
            'id' => (int)$row['id'],
            'username' => $row['username'],
            'role' => $role,
            'is_admin' => ($role === 'admin'),
            'avatar_card' => $row['avatar_card'],
            'bio' => $row['bio'],
            'selected_title_id' => (int)($row['selected_title_id'] ?? 1),
            'title_name' => $row['title_name'] ?? 'Tamer Iniciado',
            'title_color' => $row['title_color'] ?? '#00d4ff',
            'elo_rating' => (int)$row['elo_rating'],
            'peak_elo' => (int)$row['peak_elo'],
            'coins' => (int)($row['coins'] ?? 0),
            'dismantle_points' => (int)($row['dismantle_points'] ?? 0),
            'free_packs' => (int)($row['free_packs'] ?? 0),
            'highest_tier_idx' => (int)($row['highest_tier_idx'] ?? 1),
            'unclaimed_missions' => $unclaimedMissions,
            'favorite_cards' => self::hydrateFavoriteCards($pdo, $userId, $row['favorite_cards_json'] ?? null),
            'rank_tier' => self::computeRankTier((int)$row['elo_rating']),
            'ranked_status' => self::computeRankedStatus($row),
            'settings' => self::parseSettings($row['settings_json']),
            'stats' => self::formatStats($row),
            'active_match' => $activeSummary,
        ];
    }

    /**
     * Calcula porcentajes de victoria/derrota/empate estrictamente en Casual y Ranked (excluye Privadas).
     */
    public static function formatStats(array $row): array
    {
        $cw = (int)$row['casual_wins'];
        $cl = (int)$row['casual_losses'];
        $cd = (int)$row['casual_draws'];
        $cTotal = $cw + $cl + $cd;

        $rw = (int)$row['ranked_wins'];
        $rl = (int)$row['ranked_losses'];
        $rd = (int)$row['ranked_draws'];
        $rTotal = $rw + $rl + $rd;

        $gw = $cw + $rw;
        $gl = $cl + $rl;
        $gd = $cd + $rd;
        $gTotal = $gw + $gl + $gd;

        $pct = static function (int $part, int $total): float {
            return $total > 0 ? round(($part / $total) * 100, 1) : 0.0;
        };

        return [
            'global' => [
                'played' => $gTotal,
                'wins' => $gw,
                'losses' => $gl,
                'draws' => $gd,
                'win_pct' => $pct($gw, $gTotal),
                'loss_pct' => $pct($gl, $gTotal),
                'draw_pct' => $pct($gd, $gTotal),
            ],
            'ranked' => [
                'played' => $rTotal,
                'wins' => $rw,
                'losses' => $rl,
                'draws' => $rd,
                'win_pct' => $pct($rw, $rTotal),
                'loss_pct' => $pct($rl, $rTotal),
                'draw_pct' => $pct($rd, $rTotal),
            ],
            'casual' => [
                'played' => $cTotal,
                'wins' => $cw,
                'losses' => $cl,
                'draws' => $cd,
                'win_pct' => $pct($cw, $cTotal),
                'loss_pct' => $pct($cl, $cTotal),
                'draw_pct' => $pct($cd, $cTotal),
            ],
            'private_played' => (int)($row['private_played'] ?? 0),
            'abandon_count' => (int)($row['abandon_count'] ?? 0),
        ];
    }

    public static function updateSettings(int $userId, array $input): array
    {
        $pdo = Database::getConnection();
        $stmt = $pdo->prepare("SELECT settings_json FROM users WHERE id = :id");
        $stmt->execute([':id' => $userId]);
        $current = self::parseSettings((string)$stmt->fetchColumn());

        foreach (array_keys($current) as $key) {
            if (array_key_exists($key, $input)) {
                $current[$key] = (bool)$input[$key];
            }
        }

        $upd = $pdo->prepare("UPDATE users SET settings_json = :s WHERE id = :id");
        $upd->execute([
            ':s' => json_encode($current, JSON_UNESCAPED_UNICODE),
            ':id' => $userId,
        ]);

        return $current;
    }

    public static function updateProfile(int $userId, array $input): array
    {
        $pdo = Database::getConnection();
        try {
            ProgressionService::evaluateAndUnlockAchievementsInTransaction($pdo, $userId);
        } catch (\Throwable $e) {
            error_log('[Profile Eval] ' . $e->getMessage());
        }

        $uStmt = $pdo->prepare("
            SELECT peak_elo, casual_wins, ranked_wins, selected_title_id, avatar_card, bio, favorite_cards_json
            FROM users WHERE id = :id
        ");
        $uStmt->execute([':id' => $userId]);
        $u = $uStmt->fetch(PDO::FETCH_ASSOC);
        if (!$u) {
            return ['ok' => false, 'error' => 'Usuario no encontrado.'];
        }

        $titleId = isset($input['selected_title_id']) ? (int)$input['selected_title_id'] : (int)$u['selected_title_id'];
        $tStmt = $pdo->prepare("SELECT id, is_default, min_elo, min_wins FROM titles WHERE id = :tid");
        $tStmt->execute([':tid' => $titleId]);
        $title = $tStmt->fetch(PDO::FETCH_ASSOC);
        if (!$title) {
            return ['ok' => false, 'error' => 'Título inválido.'];
        }

        if (!(int)$title['is_default']) {
            $utStmt = $pdo->prepare("SELECT 1 FROM user_titles WHERE user_id = :uid AND title_id = :tid LIMIT 1");
            $utStmt->execute([':uid' => $userId, ':tid' => $titleId]);
            if (!$utStmt->fetchColumn()) {
                return ['ok' => false, 'error' => 'Aún no has desbloqueado este título.'];
            }
        }

        $avatarCard = isset($input['avatar_card']) ? Security::cleanString($input['avatar_card'], 24) : (string)$u['avatar_card'];
        if ($avatarCard !== '') {
            $cStmt = $pdo->prepare("SELECT card_number FROM cards WHERE card_number = :cn LIMIT 1");
            $cStmt->execute([':cn' => $avatarCard]);
            $foundCard = $cStmt->fetchColumn();
            $avatarCard = $foundCard ? (string)$foundCard : (string)$u['avatar_card'];
        } else {
            $avatarCard = (string)$u['avatar_card'];
        }

        $bio = isset($input['bio']) ? Security::cleanString($input['bio'], 200) : (string)$u['bio'];

        $favJson = $u['favorite_cards_json'] ?? null;
        if (array_key_exists('favorite_cards', $input)) {
            if (!is_array($input['favorite_cards'])) {
                return ['ok' => false, 'error' => 'Formato de cartas favoritas inválido.'];
            }
            $cleanFavs = [];
            foreach ($input['favorite_cards'] as $rawCode) {
                $cn = Security::cleanString((string)$rawCode, 24);
                if ($cn !== '' && !in_array($cn, $cleanFavs, true)) {
                    $cleanFavs[] = $cn;
                }
            }
            if (count($cleanFavs) > 3) {
                return ['ok' => false, 'error' => 'Solo puedes seleccionar hasta 3 cartas favoritas en tu perfil.'];
            }
            if (!empty($cleanFavs)) {
                $ph = implode(',', array_fill(0, count($cleanFavs), '?'));
                $ownStmt = $pdo->prepare("
                    SELECT card_number
                    FROM user_cards
                    WHERE user_id = ? AND quantity >= 1 AND card_number IN ($ph)
                ");
                $ownStmt->execute(array_merge([$userId], $cleanFavs));
                $ownedMap = [];
                foreach ($ownStmt->fetchAll(PDO::FETCH_COLUMN) as $ocn) {
                    $ownedMap[(string)$ocn] = true;
                }
                foreach ($cleanFavs as $cn) {
                    if (!isset($ownedMap[$cn])) {
                        return [
                            'ok' => false,
                            'error' => "Solo puedes elegir como favorita una carta que poseas en tu colección ({$cn}).",
                        ];
                    }
                }
            }
            $favJson = json_encode($cleanFavs, JSON_UNESCAPED_UNICODE);
        }

        $upd = $pdo->prepare("
            UPDATE users
            SET selected_title_id = :tid, avatar_card = :av, bio = :bio, favorite_cards_json = :fav
            WHERE id = :id
        ");
        $upd->execute([
            ':tid' => $titleId,
            ':av' => $avatarCard,
            ':bio' => $bio,
            ':fav' => $favJson,
            ':id' => $userId,
        ]);

        return [
            'ok' => true,
            'user' => self::getSessionUser($userId),
        ];
    }

    public static function getPublicProfile(int $targetUserId, int $historyLimit = 25): ?array
    {
        $pdo = Database::getConnection();
        try {
            ProgressionService::evaluateAndUnlockAchievementsInTransaction($pdo, $targetUserId);
        } catch (\Throwable $e) {
            error_log('[PublicProfile Eval] ' . $e->getMessage());
        }

        $stmt = $pdo->prepare("
            SELECT u.id, u.username, u.role, u.avatar_card, u.bio, u.selected_title_id,
                   u.elo_rating, u.peak_elo, u.highest_tier_idx, u.favorite_cards_json,
                   u.casual_wins, u.casual_losses, u.casual_draws,
                   u.ranked_wins, u.ranked_losses, u.ranked_draws,
                   u.private_played, u.abandon_count, u.abandon_streak,
                   u.clean_games_streak, u.ranked_banned_until,
                   u.last_seen_at, u.created_at,
                   t.name AS title_name, t.badge_color AS title_color
            FROM users u
            LEFT JOIN titles t ON t.id = u.selected_title_id
            WHERE u.id = :id
            LIMIT 1
        ");
        $stmt->execute([':id' => $targetUserId]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        if (!$row) {
            return null;
        }

        $historyLimit = max(5, min(50, $historyLimit));
        $hStmt = $pdo->prepare("
            SELECT m.id, m.match_type, m.winner_id, m.is_draw, m.end_reason,
                   m.elo_change_p1, m.elo_change_p2,
                   m.started_at, m.ended_at, m.duration_seconds,
                   m.player1_id, m.player2_id,
                   u1.username AS p1_username, t1.name AS p1_title, t1.badge_color AS p1_title_color,
                   u2.username AS p2_username, t2.name AS p2_title, t2.badge_color AS p2_title_color
            FROM matches m
            LEFT JOIN users u1 ON u1.id = m.player1_id
            LEFT JOIN titles t1 ON t1.id = u1.selected_title_id
            LEFT JOIN users u2 ON u2.id = m.player2_id
            LEFT JOIN titles t2 ON t2.id = u2.selected_title_id
            WHERE (m.player1_id = :u1 OR m.player2_id = :u2)
              AND m.status = 'finished'
            ORDER BY m.ended_at DESC, m.id DESC
            LIMIT :lim
        ");
        $hStmt->bindValue(':u1', $targetUserId, PDO::PARAM_INT);
        $hStmt->bindValue(':u2', $targetUserId, PDO::PARAM_INT);
        $hStmt->bindValue(':lim', $historyLimit, PDO::PARAM_INT);
        $hStmt->execute();

        $history = [];
        foreach ($hStmt->fetchAll(PDO::FETCH_ASSOC) as $m) {
            $isP1 = ((int)$m['player1_id'] === $targetUserId);
            $rivalId = $isP1 ? (int)($m['player2_id'] ?? 0) : (int)$m['player1_id'];
            $rivalName = $isP1 ? ($m['p2_username'] ?? 'Rival Desconocido') : ($m['p1_username'] ?? 'Rival Desconocido');
            $rivalTitle = $isP1 ? ($m['p2_title'] ?? 'Tamer') : ($m['p1_title'] ?? 'Tamer');
            $rivalColor = $isP1 ? ($m['p2_title_color'] ?? '#00d4ff') : ($m['p1_title_color'] ?? '#00d4ff');

            $reason = (string)($m['end_reason'] ?? '');
            $result = 'loss';
            if ($reason === 'abandoned_by_p1') {
                $result = $isP1 ? 'abandon' : 'no_contest';
            } elseif ($reason === 'abandoned_by_p2') {
                $result = $isP1 ? 'no_contest' : 'abandon';
            } elseif ((int)$m['is_draw'] === 1) {
                $result = 'draw';
            } elseif ((int)$m['winner_id'] === $targetUserId) {
                $result = 'win';
            } elseif (in_array($reason, ['abandon', 'abandon_disconnect'], true)) {
                $result = 'abandon';
            }

            $eloDelta = $isP1 ? (int)$m['elo_change_p1'] : (int)$m['elo_change_p2'];

            $history[] = [
                'match_id' => (int)$m['id'],
                'match_type' => $m['match_type'],
                'result' => $result,
                'end_reason' => $m['end_reason'],
                'rival_id' => $rivalId,
                'rival_username' => $rivalName,
                'rival_title' => $rivalTitle,
                'rival_title_color' => $rivalColor,
                'ended_at' => $m['ended_at'] ?? $m['started_at'],
                'duration_seconds' => (int)$m['duration_seconds'],
                'elo_change' => $eloDelta,
            ];
        }

        // Lista de títulos desbloqueados por mérito o por administración
        $utStmt = $pdo->prepare("SELECT title_id FROM user_titles WHERE user_id = :uid");
        $utStmt->execute([':uid' => $targetUserId]);
        $ownedTitles = [];
        foreach ($utStmt->fetchAll(PDO::FETCH_COLUMN) as $otid) {
            $ownedTitles[(int)$otid] = true;
        }

        $titles = [];
        foreach ($pdo->query("SELECT id, code, name, description, badge_color, is_default, min_elo, min_wins FROM titles ORDER BY id ASC")->fetchAll(PDO::FETCH_ASSOC) as $t) {
            $tid = (int)$t['id'];
            $unlocked = ((int)$t['is_default'] === 1) || isset($ownedTitles[$tid]);
            $titles[] = [
                'id' => $tid,
                'code' => $t['code'],
                'name' => $t['name'],
                'description' => $t['description'],
                'badge_color' => $t['badge_color'],
                'min_elo' => (int)$t['min_elo'],
                'min_wins' => (int)$t['min_wins'],
                'unlocked' => $unlocked,
            ];
        }

        // Logros y Medallas obtenidos por el jugador
        $achStmt = $pdo->prepare("
            SELECT a.id, a.code, a.name, a.description, a.category, a.medal_tier, a.icon, ua.unlocked_at
            FROM achievements a
            LEFT JOIN user_achievements ua ON ua.achievement_id = a.id AND ua.user_id = :uid
            ORDER BY (ua.unlocked_at IS NULL) ASC,
                     FIELD(a.medal_tier, 'sovereign', 'platinum', 'gold', 'silver', 'bronze'),
                     a.id ASC
        ");
        $achStmt->execute([':uid' => $targetUserId]);
        $achievements = [];
        $earnedMedalsCount = 0;
        foreach ($achStmt->fetchAll(PDO::FETCH_ASSOC) as $ar) {
            $isUnl = !empty($ar['unlocked_at']);
            if ($isUnl) {
                $earnedMedalsCount++;
            }
            $achievements[] = [
                'id' => (int)$ar['id'],
                'code' => $ar['code'],
                'name' => $ar['name'],
                'description' => $ar['description'],
                'category' => $ar['category'],
                'medal_tier' => $ar['medal_tier'],
                'icon' => $ar['icon'],
                'unlocked' => $isUnl,
                'unlocked_at' => $ar['unlocked_at'],
            ];
        }

        // Resumen de colección del jugador
        $colStmt = $pdo->prepare("SELECT COUNT(*) AS unique_cnt, COALESCE(SUM(quantity), 0) AS total_cnt FROM user_cards WHERE user_id = :uid AND quantity > 0");
        $colStmt->execute([':uid' => $targetUserId]);
        $colRow = $colStmt->fetch(PDO::FETCH_ASSOC) ?: ['unique_cnt' => 0, 'total_cnt' => 0];

        $lastSeenTs = $row['last_seen_at'] ? strtotime((string)$row['last_seen_at']) : 0;

        return [
            'id' => (int)$row['id'],
            'username' => $row['username'],
            'role' => $row['role'] ?? 'user',
            'avatar_card' => $row['avatar_card'],
            'bio' => $row['bio'],
            'selected_title_id' => (int)($row['selected_title_id'] ?? 1),
            'title_name' => $row['title_name'] ?? 'Tamer Iniciado',
            'title_color' => $row['title_color'] ?? '#00d4ff',
            'elo_rating' => (int)$row['elo_rating'],
            'peak_elo' => (int)$row['peak_elo'],
            'rank_tier' => self::computeRankTier((int)$row['elo_rating']),
            'ranked_status' => self::computeRankedStatus($row),
            'is_online' => ($lastSeenTs > 0 && (time() - $lastSeenTs) <= 120),
            'created_at' => $row['created_at'],
            'stats' => self::formatStats($row),
            'collection_summary' => [
                'unique_cards' => (int)$colRow['unique_cnt'],
                'total_copies' => (int)$colRow['total_cnt'],
                'earned_medals' => $earnedMedalsCount,
                'total_medals' => count($achievements),
            ],
            'favorite_cards' => self::hydrateFavoriteCards($pdo, $targetUserId, $row['favorite_cards_json'] ?? null),
            'achievements' => $achievements,
            'history' => $history,
            'titles' => $titles,
        ];
    }

    public static function getLeaderboard(int $limit = 30): array
    {
        $pdo = Database::getConnection();
        $limit = max(5, min(100, $limit));
        $stmt = $pdo->prepare("
            SELECT u.id, u.username, u.avatar_card, u.elo_rating, u.peak_elo,
                   u.ranked_wins, u.ranked_losses, u.ranked_draws,
                   u.casual_wins, u.casual_losses, u.casual_draws, u.private_played,
                   t.name AS title_name, t.badge_color AS title_color
            FROM users u
            LEFT JOIN titles t ON t.id = u.selected_title_id
            WHERE u.account_status = 'active'
            ORDER BY u.elo_rating DESC, u.ranked_wins DESC, u.id ASC
            LIMIT :lim
        ");
        $stmt->bindValue(':lim', $limit, PDO::PARAM_INT);
        $stmt->execute();

        $rank = 0;
        $list = [];
        foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $r) {
            $rank++;
            $stats = self::formatStats($r);
            $list[] = [
                'rank' => $rank,
                'id' => (int)$r['id'],
                'username' => $r['username'],
                'avatar_card' => $r['avatar_card'],
                'title_name' => $r['title_name'] ?? 'Tamer Iniciado',
                'title_color' => $r['title_color'] ?? '#00d4ff',
                'elo_rating' => (int)$r['elo_rating'],
                'rank_tier' => self::computeRankTier((int)$r['elo_rating']),
                'ranked_stats' => $stats['ranked'],
                'global_stats' => $stats['global'],
            ];
        }
        return $list;
    }
}
