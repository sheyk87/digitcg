<?php
declare(strict_types=1);

// Verificación estricta de motor PHP 8.5+ (diseñado y optimizado para PHP 8.5.13)
if (PHP_VERSION_ID < 80500) {
    if (PHP_SAPI === 'cli') {
        fwrite(STDERR, 'DigiTCG Online requiere PHP 8.5.13 (o rama 8.5+). Versión detectada: ' . PHP_VERSION . PHP_EOL);
    } else {
        http_response_code(500);
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode([
            'ok' => false,
            'error' => 'El servidor requiere PHP 8.5.13 (actual: ' . PHP_VERSION . ').',
        ], JSON_UNESCAPED_UNICODE);
    }
    exit(1);
}

// Ocultar errores internos al cliente pero registrarlos en el log de PHP
ini_set('display_errors', '0');
ini_set('log_errors', '1');
error_reporting(E_ALL);

$GLOBALS['DIGITCG_CONFIG'] = require dirname(__DIR__) . '/config/config.php';

spl_autoload_register(static function (string $class): void {
    $prefix = 'DigiTCG\\';
    if (strncmp($prefix, $class, strlen($prefix)) !== 0) {
        return;
    }
    $relative = substr($class, strlen($prefix));
    $file = __DIR__ . '/' . str_replace('\\', '/', $relative) . '.php';
    if (is_file($file)) {
        require_once $file;
    }
});

\DigiTCG\Core\Database::init($GLOBALS['DIGITCG_CONFIG']['db']);
