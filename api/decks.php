<?php
declare(strict_types=1);

require_once dirname(__DIR__) . '/src/bootstrap.php';

use DigiTCG\Core\Response;
use DigiTCG\Core\Security;
use DigiTCG\Services\DeckService;

Security::startSecureSession();
$uid = Security::requireAuth();
Security::unlockSession();

$action = (string)($_GET['action'] ?? 'list');

if ($action === 'list') {
    Response::json([
        'ok' => true,
        'decks' => DeckService::listUserDecks($uid),
    ]);
}

if ($action === 'get') {
    $id = isset($_GET['id']) ? (int)$_GET['id'] : 0;
    $deck = DeckService::getDeck($id, $uid);
    if (!$deck) {
        Response::error('Mazo no encontrado.', 404);
    }
    Response::json([
        'ok' => true,
        'deck' => $deck,
    ]);
}

Security::requirePost();
$body = Security::readJsonBody(262144);
Security::requireCsrf($body);

switch ($action) {
    case 'save':
        $res = DeckService::saveDeck($uid, $body);
        if (!$res['ok']) {
            Response::error($res['error'], 400);
        }
        Response::json($res);

    case 'delete':
        $id = isset($body['id']) ? (int)$body['id'] : 0;
        if (!DeckService::deleteDeck($id, $uid)) {
            Response::error('No se pudo eliminar el mazo.', 404);
        }
        Response::json(['ok' => true]);

    case 'clone':
        $id = isset($body['id']) ? (int)$body['id'] : 0;
        $res = DeckService::cloneDeck($id, $uid);
        if (!$res['ok']) {
            Response::error($res['error'], 400);
        }
        Response::json($res);

    case 'import':
        $name = (string)($body['name'] ?? 'Mazo Importado');
        $text = (string)($body['text'] ?? '');
        $res = DeckService::importDeckText($uid, $name, $text);
        if (!$res['ok']) {
            Response::error($res['error'], 400);
        }
        Response::json($res);

    case 'starter':
        $arch = (string)($body['archetype'] ?? 'red_greymon');
        $res = DeckService::createStarterDeckForUser($uid, $arch);
        if (!$res['ok']) {
            Response::error($res['error'], 400);
        }
        Response::json($res);

    default:
        Response::error('Acción de mazo inválida.', 400);
}
