<?php
declare(strict_types=1);

require_once dirname(__DIR__) . '/src/bootstrap.php';

use DigiTCG\Core\Response;
use DigiTCG\Core\Security;
use DigiTCG\Services\AdminService;

Security::startSecureSession();
$adminId = Security::requireAdmin();
Security::unlockSession();

$action = (string)($_GET['action'] ?? 'kpis');

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    switch ($action) {
        case 'kpis':
            Response::json(AdminService::getDashboardKpis());

        case 'kpi_drilldown':
            $key = (string)($_GET['kpi'] ?? '');
            $res = AdminService::getKpiDrilldown($key);
            if (!$res['ok']) {
                Response::error($res['error'], 400);
            }
            Response::json($res);

        case 'users':
            Response::json(AdminService::listUsers($_GET));

        case 'user_detail':
            $uid = isset($_GET['user_id']) ? (int)$_GET['user_id'] : 0;
            $detail = AdminService::getUserDetail($uid);
            if (!$detail) {
                Response::error('Usuario no encontrado.', 404);
            }
            Response::json(['ok' => true, 'detail' => $detail]);

        case 'user_cards':
            $uid = isset($_GET['user_id']) ? (int)$_GET['user_id'] : 0;
            if ($uid <= 0) {
                Response::error('ID de usuario inválido.', 400);
            }
            Response::json(AdminService::searchUserCards($uid, $_GET));

        case 'game_settings':
            Response::json(AdminService::getGameSettings());

        default:
            Response::error('Acción administrativa GET desconocida.', 400);
    }
}

Security::requirePost();
$body = Security::readJsonBody(262144);
Security::requireCsrf($body);

switch ($action) {
    case 'create_user':
        $res = AdminService::createUser($adminId, $body);
        if (!$res['ok']) {
            Response::error($res['error'], 400);
        }
        Response::json($res);

    case 'update_user':
        $targetId = isset($body['user_id']) ? (int)$body['user_id'] : 0;
        $res = AdminService::updateUser($adminId, $targetId, $body);
        if (!$res['ok']) {
            Response::error($res['error'], 400);
        }
        Response::json($res);

    case 'set_status':
        $targetId = isset($body['user_id']) ? (int)$body['user_id'] : 0;
        $status = (string)($body['status'] ?? 'active');
        $reason = (string)($body['reason'] ?? '');
        $banHours = isset($body['ban_hours']) && $body['ban_hours'] !== '' ? (int)$body['ban_hours'] : null;
        $res = AdminService::setAccountStatus($adminId, $targetId, $status, $reason, $banHours);
        if (!$res['ok']) {
            Response::error($res['error'], 400);
        }
        Response::json($res);

    case 'delete_user':
        $targetId = isset($body['user_id']) ? (int)$body['user_id'] : 0;
        $res = AdminService::deleteUser($adminId, $targetId);
        if (!$res['ok']) {
            Response::error($res['error'], 400);
        }
        Response::json($res);

    case 'set_user_card':
        $targetId = isset($body['user_id']) ? (int)$body['user_id'] : 0;
        $cn = (string)($body['card_number'] ?? '');
        $qty = isset($body['quantity']) ? (int)$body['quantity'] : 0;
        $rar = (string)($body['unlocked_rarity'] ?? 'C');
        $res = AdminService::setUserCard($adminId, $targetId, $cn, $qty, $rar);
        if (!$res['ok']) {
            Response::error($res['error'], 400);
        }
        Response::json($res);

    case 'toggle_title':
        $targetId = isset($body['user_id']) ? (int)$body['user_id'] : 0;
        $titleId = isset($body['title_id']) ? (int)$body['title_id'] : 0;
        $grant = !empty($body['grant']);
        $res = AdminService::toggleUserTitle($adminId, $targetId, $titleId, $grant);
        if (!$res['ok']) {
            Response::error($res['error'], 400);
        }
        Response::json($res);

    case 'toggle_achievement':
        $targetId = isset($body['user_id']) ? (int)$body['user_id'] : 0;
        $achId = isset($body['achievement_id']) ? (int)$body['achievement_id'] : 0;
        $grant = !empty($body['grant']);
        $res = AdminService::toggleUserAchievement($adminId, $targetId, $achId, $grant);
        if (!$res['ok']) {
            Response::error($res['error'], 400);
        }
        Response::json($res);

    case 'update_deck_meta':
        $targetId = isset($body['user_id']) ? (int)$body['user_id'] : 0;
        $deckId = isset($body['deck_id']) ? (int)$body['deck_id'] : 0;
        $res = AdminService::updateUserDeckMeta($adminId, $targetId, $deckId, (string)($body['name'] ?? ''), (string)($body['description'] ?? ''));
        if (!$res['ok']) {
            Response::error($res['error'], 400);
        }
        Response::json($res);

    case 'delete_deck':
        $targetId = isset($body['user_id']) ? (int)$body['user_id'] : 0;
        $deckId = isset($body['deck_id']) ? (int)$body['deck_id'] : 0;
        $res = AdminService::deleteUserDeck($adminId, $targetId, $deckId);
        if (!$res['ok']) {
            Response::error($res['error'], 400);
        }
        Response::json($res);

    case 'force_close_match':
        $matchId = isset($body['match_id']) ? (int)$body['match_id'] : 0;
        $res = AdminService::forceCloseMatch($adminId, $matchId);
        if (!$res['ok']) {
            Response::error($res['error'], 400);
        }
        Response::json($res);

    case 'save_game_settings':
        $res = AdminService::updateGameSettings($adminId, $body);
        if (!$res['ok']) {
            Response::error($res['error'], 400);
        }
        Response::json($res);

    default:
        Response::error('Acción administrativa POST desconocida.', 400);
}
