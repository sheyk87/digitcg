<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit('Solo ejecutable desde CLI.');
}

require_once dirname(__DIR__) . '/src/bootstrap.php';

use DigiTCG\Core\Database;

$username = trim((string)($argv[1] ?? ''));
if ($username === '') {
    fwrite(STDERR, "Uso: php bin/make_admin.php <nombre_de_usuario>\n");
    exit(1);
}

$pdo = Database::getConnection();
$stmt = $pdo->prepare("SELECT id, username, role FROM users WHERE username = :u LIMIT 1");
$stmt->execute([':u' => $username]);
$user = $stmt->fetch(PDO::FETCH_ASSOC);

if (!$user) {
    fwrite(STDERR, "Error: No existe ningún usuario llamado '{$username}'.\n");
    exit(1);
}

$pdo->prepare("UPDATE users SET role = 'admin', account_status = 'active' WHERE id = :id")
    ->execute([':id' => (int)$user['id']]);

echo "[OK] El usuario '{$user['username']}' (ID {$user['id']}) ahora tiene rol ADMINISTRADOR.\n";
