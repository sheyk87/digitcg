<?php
declare(strict_types=1);

require_once dirname(__DIR__) . '/src/bootstrap.php';

use DigiTCG\Core\Response;
use DigiTCG\Core\Security;
use DigiTCG\Services\CardService;

Security::startSecureSession();
$uid = Security::requireAuth();
Security::unlockSession();

$action = (string)($_GET['action'] ?? 'search');

switch ($action) {
    case 'search':
        $res = CardService::search($_GET, $uid);
        Response::json(array_merge(['ok' => true], $res));

    case 'detail':
        $code = (string)($_GET['card_number'] ?? '');
        $card = CardService::getCardDetail($code);
        if (!$card) {
            Response::error('Carta no encontrada.', 404);
        }
        Response::json([
            'ok' => true,
            'card' => $card,
        ]);

    case 'filters':
        Response::json([
            'ok' => true,
            'filters' => CardService::getFilterMetadata(),
        ]);

    case 'tokens':
        Response::json([
            'ok' => true,
            'tokens' => array_values(CardService::getOfficialTokensCatalog()),
        ]);

    default:
        Response::error('Acción de catálogo inválida.', 400);
}
