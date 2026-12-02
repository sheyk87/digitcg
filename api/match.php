<?php
declare(strict_types=1);

require_once dirname(__DIR__) . '/src/bootstrap.php';

use DigiTCG\Core\Response;
use DigiTCG\Core\Security;
use DigiTCG\Services\SandboxEngine;

Security::startSecureSession();
$uid = Security::requireAuth();
Security::unlockSession();

$action = (string)($_GET['action'] ?? 'snapshot');

if ($action === 'snapshot') {
    $matchId = isset($_GET['match_id']) ? (int)$_GET['match_id'] : 0;
    if ($matchId <= 0) {
        Response::error('ID de partida inválido.', 400);
    }
    $res = SandboxEngine::getFullSnapshot($matchId, $uid);
    if (!$res['ok']) {
        Response::error($res['error'], (int)($res['status'] ?? 400));
    }
    Response::json($res);
}

if ($action === 'sync') {
    $matchId = isset($_GET['match_id']) ? (int)$_GET['match_id'] : 0;
    $version = isset($_GET['version']) ? (int)$_GET['version'] : 0;
    $sinceEvent = isset($_GET['since_event']) ? (int)$_GET['since_event'] : 0;
    $sinceChat = isset($_GET['since_chat']) ? (int)$_GET['since_chat'] : 0;

    if ($matchId <= 0) {
        Response::error('ID de partida inválido.', 400);
    }
    $res = SandboxEngine::syncDelta($matchId, $uid, $version, $sinceEvent, $sinceChat);
    if (!$res['ok']) {
        Response::error($res['error'], (int)($res['status'] ?? 400));
    }
    Response::json($res);
}

Security::requirePost();
$body = Security::readJsonBody();
Security::requireCsrf($body);

$matchId = isset($body['match_id']) ? (int)$body['match_id'] : 0;
if ($matchId <= 0) {
    Response::error('ID de partida requerido.', 400);
}

switch ($action) {
    case 'act':
        $move = (string)($body['move'] ?? '');
        $params = is_array($body['params'] ?? null) ? $body['params'] : [];
        $sinceEvent = isset($body['since_event']) ? (int)$body['since_event'] : 0;
        $res = SandboxEngine::performAction($matchId, $uid, $move, $params, $sinceEvent);
        if (!$res['ok']) {
            Response::error($res['error'], (int)($res['status'] ?? 400));
        }
        Response::json($res);

    case 'chat':
        $msg = (string)($body['message'] ?? '');
        $res = SandboxEngine::postChat($matchId, $uid, $msg);
        if (!$res['ok']) {
            Response::error($res['error'], (int)($res['status'] ?? 400));
        }
        Response::json($res);

    case 'disconnect':
        $cause = (string)($body['cause'] ?? 'tab_leave');
        $res = SandboxEngine::notifyDisconnect($matchId, $uid, $cause);
        if (!$res['ok']) {
            Response::error($res['error'], (int)($res['status'] ?? 400));
        }
        Response::json($res);

    default:
        Response::error('Acción de partida desconocida.', 400);
}
