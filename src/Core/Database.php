<?php
declare(strict_types=1);

namespace DigiTCG\Core;

use PDO;
use Pdo\Mysql;
use PDOException;
use RuntimeException;

final class Database
{
    private static ?Mysql $pdo = null;
    private static array $config = [];

    public static function init(array $dbConfig): void
    {
        self::$config = $dbConfig;
    }

    public static function getConnection(): Mysql
    {
        if (self::$pdo instanceof Mysql) {
            return self::$pdo;
        }

        if (empty(self::$config)) {
            $fullConfig = require dirname(__DIR__, 2) . '/config/config.php';
            self::$config = $fullConfig['db'];
        }

        $dsn = sprintf(
            'mysql:host=%s;port=%d;dbname=%s;charset=%s',
            self::$config['host'],
            (int)self::$config['port'],
            self::$config['dbname'],
            self::$config['charset'] ?? 'utf8mb4'
        );

        try {
            self::$pdo = new Mysql($dsn, self::$config['user'], self::$config['pass'], [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_EMULATE_PREPARES => false,
                PDO::ATTR_STRINGIFY_FETCHES => false,
                Mysql::ATTR_INIT_COMMAND => "SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci, time_zone = '" . date('P') . "'",
            ]);
        } catch (PDOException $e) {
            error_log('[DigiTCG DB Error] ' . $e->getMessage());
            throw new RuntimeException('Error de conexión con la base de datos.');
        }

        return self::$pdo;
    }
}
