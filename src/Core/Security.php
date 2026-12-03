<?php
declare(strict_types=1);

namespace DigiTCG\Core;

use NoDiscard;
use PDO;
use Random\Engine\Secure as SecureRandomEngine;
use Random\Randomizer;
use SensitiveParameter;

final class Security
{
    private static bool $sessionStarted = false;
    private static ?int $cachedUserId = null;
    private static string $cachedCsrf = '';
    private static ?Randomizer $randomizer = null;

    public static function randomizer(): Randomizer
    {
        return self::$randomizer ??= new Randomizer(new SecureRandomEngine());
    }

    public static function startSecureSession(): void
    {
        if (self::$sessionStarted || session_status() === PHP_SESSION_ACTIVE) {
            self::$sessionStarted = true;
            self::$cachedUserId = isset($_SESSION['user_id']) ? (int)$_SESSION['user_id'] : null;
            if (empty($_SESSION['csrf_token'])) {
                $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
            }
            self::$cachedCsrf = (string)$_SESSION['csrf_token'];
            return;
        }

        $secConfig = $GLOBALS['DIGITCG_CONFIG']['security'] ?? [];
        $isHttps = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
            || ((int)($_SERVER['SERVER_PORT'] ?? 80) === 443);

        ini_set('session.use_strict_mode', '1');
        ini_set('session.use_only_cookies', '1');
        ini_set('session.cookie_httponly', '1');

        session_name($secConfig['session_name'] ?? 'DIGITCG_SESSID');
        session_set_cookie_params([
            'lifetime' => (int)($secConfig['session_lifetime'] ?? 604800),
            'path' => '/',
            'domain' => '',
            'secure' => $isHttps,
            'httponly' => true,
            'samesite' => 'Lax',
        ]);

        session_start();
        self::$sessionStarted = true;

        if (empty($_SESSION['csrf_token'])) {
            $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
        }

        self::$cachedUserId = isset($_SESSION['user_id']) ? (int)$_SESSION['user_id'] : null;
        self::$cachedCsrf = (string)$_SESSION['csrf_token'];
    }

    /**
     * Libera el bloqueo del archivo de sesión de PHP inmediatamente para peticiones concurrentes rápidas.
     */
    public static function unlockSession(): void
    {
        if (session_status() === PHP_SESSION_ACTIVE) {
            self::$cachedUserId = isset($_SESSION['user_id']) ? (int)$_SESSION['user_id'] : null;
            self::$cachedCsrf = (string)($_SESSION['csrf_token'] ?? '');
            session_write_close();
        }
    }

    public static function getUserId(): ?int
    {
        if (!self::$sessionStarted) {
            self::startSecureSession();
        }
        return self::$cachedUserId;
    }

    public static function requireAuth(): int
    {
        $uid = self::getUserId();
        if ($uid === null || $uid <= 0) {
            Response::error('Sesión no iniciada o expirada.', 401);
        }

        $pdo = Database::getConnection();
        $stmt = $pdo->prepare("SELECT id, account_status, ban_reason, banned_until FROM users WHERE id = :id LIMIT 1");
        $stmt->execute([':id' => $uid]);
        $acc = $stmt->fetch(PDO::FETCH_ASSOC);
        if (!$acc) {
            Response::error('Cuenta no encontrada o eliminada.', 401, ['code' => 'ACCOUNT_DELETED']);
        }

        $status = (string)($acc['account_status'] ?? 'active');
        if ($status === 'banned' && !empty($acc['banned_until']) && strtotime((string)$acc['banned_until']) <= time()) {
            $pdo->prepare("UPDATE users SET account_status = 'active', ban_reason = NULL, banned_until = NULL WHERE id = :id")
                ->execute([':id' => $uid]);
            $status = 'active';
        }

        if ($status === 'banned') {
            $untilTxt = !empty($acc['banned_until']) ? ' (hasta ' . $acc['banned_until'] . ')' : ' (permanente)';
            $reasonTxt = !empty($acc['ban_reason']) ? ' Motivo: ' . $acc['ban_reason'] : '';
            Response::error("Tu cuenta ha sido baneada{$untilTxt}.{$reasonTxt}", 403, ['code' => 'ACCOUNT_BANNED']);
        }
        if ($status === 'locked') {
            $reasonTxt = !empty($acc['ban_reason']) ? ' Motivo: ' . $acc['ban_reason'] : '';
            Response::error("Tu cuenta se encuentra bloqueada administrativamente.{$reasonTxt}", 403, ['code' => 'ACCOUNT_LOCKED']);
        }

        return $uid;
    }

    public static function requireAdmin(): int
    {
        $uid = self::requireAuth();
        $pdo = Database::getConnection();
        $stmt = $pdo->prepare("SELECT role FROM users WHERE id = :id LIMIT 1");
        $stmt->execute([':id' => $uid]);
        $role = (string)$stmt->fetchColumn();
        if ($role !== 'admin') {
            Response::error('Acceso denegado: se requieren privilegios de Administrador.', 403, ['code' => 'FORBIDDEN_ADMIN']);
        }
        return $uid;
    }

    public static function setAuthenticatedUser(int $userId): void
    {
        if (session_status() !== PHP_SESSION_ACTIVE) {
            self::startSecureSession();
        }
        session_regenerate_id(true);
        $_SESSION['user_id'] = $userId;
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
        self::$cachedUserId = $userId;
        self::$cachedCsrf = $_SESSION['csrf_token'];
    }

    public static function destroySession(): void
    {
        if (session_status() !== PHP_SESSION_ACTIVE) {
            self::startSecureSession();
        }
        $_SESSION = [];
        if (ini_get('session.use_cookies')) {
            $params = session_get_cookie_params();
            setcookie(
                session_name(),
                '',
                time() - 42000,
                $params['path'],
                $params['domain'],
                (bool)$params['secure'],
                (bool)$params['httponly']
            );
        }
        session_destroy();
        self::$cachedUserId = null;
        self::$cachedCsrf = '';
    }

    public static function getCsrfToken(): string
    {
        if (!self::$sessionStarted) {
            self::startSecureSession();
        }
        return self::$cachedCsrf;
    }

    public static function requireCsrf(?array $jsonBody = null): void
    {
        $expected = self::getCsrfToken();
        $provided = (string)($_SERVER['HTTP_X_CSRF_TOKEN'] ?? ($jsonBody['csrf_token'] ?? $_POST['csrf_token'] ?? ''));
        if ($expected === '' || $provided === '' || !hash_equals($expected, $provided)) {
            Response::error('Token de seguridad CSRF inválido. Recarga la página.', 403);
        }
    }

    public static function requirePost(): void
    {
        if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
            Response::error('Método HTTP no permitido.', 405);
        }
    }

    public static function readJsonBody(int $maxBytes = 131072): array
    {
        $raw = file_get_contents('php://input', false, null, 0, $maxBytes + 1);
        if ($raw === false || $raw === '') {
            return [];
        }
        if (strlen($raw) > $maxBytes) {
            Response::error('Carga de datos demasiado grande.', 413);
        }
        $decoded = json_decode($raw, true);
        if (!is_array($decoded)) {
            Response::error('Formato JSON inválido.', 400);
        }
        return $decoded;
    }

    #[NoDiscard('El hash generado debe almacenarse o compararse.')]
    public static function hashPassword(#[SensitiveParameter] string $password): string
    {
        return password_hash($password, PASSWORD_ARGON2ID);
    }

    public static function getClientIp(): string
    {
        return substr((string)($_SERVER['REMOTE_ADDR'] ?? '127.0.0.1'), 0, 45);
    }

    #[NoDiscard('El resultado del rate-limit debe verificarse para proteger el endpoint.')]
    public static function checkRateLimit(string $bucket, int $maxAttempts, int $windowSeconds): bool
    {
        $pdo = Database::getConnection();
        $now = time();
        $key = hash('sha256', $bucket);

        // Limpieza ligera probabilística (1 de cada 50 llamadas)
        if (self::randomizer()->getInt(1, 50) === 1) {
            $stmtClean = $pdo->prepare("DELETE FROM rate_limits WHERE expires_at < :now");
            $stmtClean->execute([':now' => $now]);
        }

        $stmt = $pdo->prepare("SELECT attempts, expires_at FROM rate_limits WHERE rate_key = :k");
        $stmt->execute([':k' => $key]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);

        if (!$row || (int)$row['expires_at'] <= $now) {
            $upsert = $pdo->prepare("
                INSERT INTO rate_limits (rate_key, attempts, window_Started_at, expires_at)
                VALUES (:k, 1, :now, :exp)
                ON DUPLICATE KEY UPDATE attempts = 1, window_Started_at = :now2, expires_at = :exp2
            ");
            $exp = $now + $windowSeconds;
            $upsert->execute([':k' => $key, ':now' => $now, ':exp' => $exp, ':now2' => $now, ':exp2' => $exp]);
            return true;
        }

        if ((int)$row['attempts'] >= $maxAttempts) {
            return false;
        }

        $upd = $pdo->prepare("UPDATE rate_limits SET attempts = attempts + 1 WHERE rate_key = :k");
        $upd->execute([':k' => $key]);
        return true;
    }

    public static function cleanString(mixed $val, int $maxLen = 255): string
    {
        if (!is_string($val) && !is_numeric($val)) {
            return '';
        }
        $str = trim((string)$val);
        if (!mb_check_encoding($str, 'UTF-8')) {
            return '';
        }
        // Eliminar caracteres de control salvo saltos de línea básicos
        $str = (string)preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/u', '', $str);
        return mb_substr($str, 0, $maxLen, 'UTF-8');
    }
}
