<?php
declare(strict_types=1);

require_once dirname(__DIR__) . '/src/bootstrap.php';

use DigiTCG\Core\Database;
use DigiTCG\Core\Response;
use DigiTCG\Core\Security;
use DigiTCG\Services\AuthService;

Security::startSecureSession();
$viewerId = Security::requireAuth();
Security::unlockSession();

$action = (string)($_GET['action'] ?? 'view');

switch ($action) {
    case 'view':
        $targetId = isset($_GET['user_id']) ? (int)$_GET['user_id'] : 0;
        if ($targetId <= 0 && !empty($_GET['username'])) {
            $uname = Security::cleanString($_GET['username'], 32);
            $stmt = Database::getConnection()->prepare("SELECT id FROM users WHERE username = :u LIMIT 1");
            $stmt->execute([':u' => $uname]);
            $targetId = (int)$stmt->fetchColumn();
        }
        if ($targetId <= 0) {
            $targetId = $viewerId;
        }
        $profile = AuthService::getPublicProfile($targetId, 30);
        if (!$profile) {
            Response::error('Perfil de jugador no encontrado.', 404);
        }
        $profile['is_self'] = ($targetId === $viewerId);
        Response::json([
            'ok' => true,
            'profile' => $profile,
        ]);

    case 'leaderboard':
        $limit = isset($_GET['limit']) ? (int)$_GET['limit'] : 30;
        Response::json([
            'ok' => true,
            'leaderboard' => AuthService::getLeaderboard($limit),
        ]);

    default:
        Response::error('Acción de perfil inválida.', 400);
}
