<?php
declare(strict_types=1);

require_once dirname(__DIR__) . '/src/bootstrap.php';

use DigiTCG\Core\Response;
use DigiTCG\Core\Security;
use DigiTCG\Services\MatchmakingService;

Security::startSecureSession();
$action = (string)($_GET['action'] ?? 'status');

if ($action === 'public_overview') {
    Security::unlockSession();
    $ip = Security::getClientIp();
    if (!Security::checkRateLimit("pub_lobby:$ip", 60, 60)) {
        Response::error('Demasiadas consultas seguidas. Espera unos segundos.', 429);
    }
    Response::json(MatchmakingService::getLobbyDashboard(null));
}

$uid = Security::requireAuth();
Security::unlockSession();

if ($action === 'status') {
    $res = MatchmakingService::pollStatus($uid);
    Response::json($res);
}

if ($action === 'dashboard') {
    Response::json(MatchmakingService::getLobbyDashboard($uid));
}

Security::requirePost();
$body = Security::readJsonBody();
Security::requireCsrf($body);

switch ($action) {
    case 'join_queue':
        $deckId = isset($body['deck_id']) ? (int)$body['deck_id'] : 0;
        $qType = (string)($body['queue_type'] ?? 'casual');
        $res = MatchmakingService::joinQueue($uid, $deckId, $qType);
        if (!$res['ok']) {
            $status = (int)($res['status'] ?? 400);
            unset($res['ok'], $res['status']);
            $msg = (string)($res['error'] ?? 'No se pudo entrar en cola.');
            unset($res['error']);
            Response::error($msg, $status, $res);
        }
        Response::json($res);

    case 'leave_queue':
        Response::json(MatchmakingService::leaveQueue($uid));

    case 'create_private':
        $deckId = isset($body['deck_id']) ? (int)$body['deck_id'] : 0;
        $res = MatchmakingService::createPrivateRoom($uid, $deckId);
        if (!$res['ok']) {
            $status = (int)($res['status'] ?? 400);
            unset($res['ok'], $res['status']);
            $msg = (string)($res['error'] ?? 'No se pudo crear la sala.');
            unset($res['error']);
            Response::error($msg, $status, $res);
        }
        Response::json($res);

    case 'join_private':
        $deckId = isset($body['deck_id']) ? (int)$body['deck_id'] : 0;
        $code = (string)($body['room_code'] ?? '');
        $res = MatchmakingService::joinPrivateRoom($uid, $deckId, $code);
        if (!$res['ok']) {
            $status = (int)($res['status'] ?? 400);
            unset($res['ok'], $res['status']);
            $msg = (string)($res['error'] ?? 'No se pudo unir a la sala.');
            unset($res['error']);
            Response::error($msg, $status, $res);
        }
        Response::json($res);

    default:
        Response::error('Acción de sala inválida.', 400);
}
