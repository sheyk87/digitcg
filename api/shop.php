<?php
declare(strict_types=1);

require_once dirname(__DIR__) . '/src/bootstrap.php';

use DigiTCG\Core\Response;
use DigiTCG\Core\Security;
use DigiTCG\Services\ShopService;

Security::startSecureSession();
$uid = Security::requireAuth();
Security::unlockSession();

$action = (string)($_GET['action'] ?? 'sets');

if ($action === 'sets') {
    Response::json(ShopService::listShopSets($uid, $_GET));
}

if ($action === 'cards') {
    Response::json(ShopService::searchShopCards($uid, $_GET));
}

Security::requirePost();
$body = Security::readJsonBody();
Security::requireCsrf($body);

switch ($action) {
    case 'open_pack':
        $setId = isset($body['set_id']) ? (int)$body['set_id'] : 0;
        $count = isset($body['pack_count']) ? (int)$body['pack_count'] : 1;
        $useFree = !empty($body['use_free']);
        $res = ShopService::openBoosterPacks($uid, $setId, $count, $useFree);
        if (!$res['ok']) {
            Response::error($res['error'], 400);
        }
        Response::json($res);

    case 'buy_single':
        $cn = (string)($body['card_number'] ?? '');
        $rar = (string)($body['rarity'] ?? 'C');
        $qty = isset($body['quantity']) ? (int)$body['quantity'] : 1;
        $res = ShopService::buySingleCard($uid, $cn, $rar, $qty);
        if (!$res['ok']) {
            Response::error($res['error'], 400);
        }
        Response::json($res);

    case 'process_excess':
        $cn = (string)($body['card_number'] ?? '');
        $amt = isset($body['amount']) ? (int)$body['amount'] : 1;
        $mode = (string)($body['mode'] ?? 'dismantle');
        $res = ShopService::sellOrDismantleCard($uid, $cn, $amt, $mode);
        if (!$res['ok']) {
            Response::error($res['error'], 400);
        }
        Response::json($res);

    case 'bulk_excess':
        $mode = (string)($body['mode'] ?? 'dismantle');
        $res = ShopService::dismantleAllExcessCards($uid, $mode);
        if (!$res['ok']) {
            Response::error($res['error'], 400);
        }
        Response::json($res);

    case 'upgrade_rarity':
        $cn = (string)($body['card_number'] ?? '');
        $target = (string)($body['target_rarity'] ?? '');
        $res = ShopService::upgradeCardRarity($uid, $cn, $target);
        if (!$res['ok']) {
            Response::error($res['error'], 400);
        }
        Response::json($res);

    default:
        Response::error('Acción de tienda desconocida.', 400);
}
