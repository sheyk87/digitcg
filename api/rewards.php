<?php
declare(strict_types=1);

require_once dirname(__DIR__) . '/src/bootstrap.php';

use DigiTCG\Core\Response;
use DigiTCG\Core\Security;
use DigiTCG\Services\ProgressionService;

Security::startSecureSession();
$uid = Security::requireAuth();
Security::unlockSession();

$action = (string)($_GET['action'] ?? 'overview');

if ($action === 'overview') {
    Response::json(ProgressionService::getUserProgressionOverview($uid));
}

Security::requirePost();
$body = Security::readJsonBody();
Security::requireCsrf($body);

switch ($action) {
    case 'claim_mission':
        $missionId = isset($body['mission_id']) ? (int)$body['mission_id'] : 0;
        if ($missionId <= 0) {
            Response::error('ID de misión inválido.', 400);
        }
        $res = ProgressionService::claimMissionReward($uid, $missionId);
        if (!$res['ok']) {
            Response::error($res['error'], 400);
        }
        Response::json($res);

    default:
        Response::error('Acción de recompensas desconocida.', 400);
}
