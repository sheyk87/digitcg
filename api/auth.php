<?php
declare(strict_types=1);

require_once dirname(__DIR__) . '/src/bootstrap.php';

use DigiTCG\Core\Response;
use DigiTCG\Core\Security;
use DigiTCG\Services\AuthService;

Security::startSecureSession();
$action = (string)($_GET['action'] ?? 'session');

if ($action === 'session') {
    $uid = Security::getUserId();
    Security::unlockSession();
    $user = $uid ? AuthService::getSessionUser($uid) : null;
    Response::json([
        'ok' => true,
        'authenticated' => $user !== null,
        'user' => $user,
        'csrf_token' => Security::getCsrfToken(),
    ]);
}

Security::requirePost();
$body = Security::readJsonBody();
Security::requireCsrf($body);

switch ($action) {
    case 'register':
        $res = AuthService::register(
            (string)($body['username'] ?? ''),
            (string)($body['password'] ?? ''),
            (string)($body['password_confirm'] ?? '')
        );
        if (!$res['ok']) {
            Response::error($res['error'], (int)($res['status'] ?? 400));
        }
        Response::json($res);

    case 'login':
        $res = AuthService::login(
            (string)($body['username'] ?? ''),
            (string)($body['password'] ?? '')
        );
        if (!$res['ok']) {
            Response::error($res['error'], (int)($res['status'] ?? 401));
        }
        Response::json($res);

    case 'logout':
        Security::destroySession();
        Security::startSecureSession();
        Response::json([
            'ok' => true,
            'csrf_token' => Security::getCsrfToken(),
        ]);

    case 'update_settings':
        $uid = Security::requireAuth();
        Security::unlockSession();
        $settings = AuthService::updateSettings($uid, is_array($body['settings'] ?? null) ? $body['settings'] : $body);
        Response::json([
            'ok' => true,
            'settings' => $settings,
        ]);

    case 'update_profile':
        $uid = Security::requireAuth();
        Security::unlockSession();
        $res = AuthService::updateProfile($uid, $body);
        if (!$res['ok']) {
            Response::error($res['error'], 400);
        }
        Response::json($res);

    default:
        Response::error('Acción de autenticación desconocida.', 400);
}
