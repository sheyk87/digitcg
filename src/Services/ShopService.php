<?php
declare(strict_types=1);

namespace DigiTCG\Services;

use DigiTCG\Core\Database;
use DigiTCG\Core\Security;
use PDO;
use RuntimeException;

final class ShopService
{
    public const PACK_PRICE_COINS = 250;
    public const CARDS_PER_PACK = 12;

    public const RARITY_ORDER = ['C', 'U', 'R', 'SR', 'SEC', 'SP'];
    public const RARITY_RANK = [
        'C' => 0,
        'U' => 1,
        'R' => 2,
        'SR' => 3,
        'SEC' => 4,
        'SP' => 5,
    ];

    // Probabilidad en puntos base (10.000 = 100.00%) de qué rareza de carta del Set sale en cada hueco del sobre
    public const PACK_CARD_TIER_BPS = [
        'C' => 6200,   // 62.00%
        'U' => 2300,   // 23.00%
        'R' => 1100,   // 11.00%
        'SR' => 340,   //  3.40%
        'SEC' => 60,   //  0.60%
    ];

    // Probabilidad en puntos base (10.000 = 100.00%) de que la carta extraída salga ya con acabado Foil superior
    public const PACK_FOIL_FINISH_BPS = [
        'C' => 8650,   // 86.50% (Común sin foil)
        'U' => 900,    //  9.00%
        'R' => 320,    //  3.20%
        'SR' => 100,   //  1.00%
        'SEC' => 25,   //  0.25%
        'SP' => 5,     //  0.05% (1 cada 2.000 cartas)
    ];

    // Precio base de compra directa (1 copia en acabado C) según la rareza de catálogo de la carta
    public const SINGLE_BASE_COINS = [
        'C' => 90,
        'U' => 180,
        'R' => 360,
        'SR' => 850,
        'SEC' => 1800,
    ];

    // Recargo adicional en Monedas al elegir comprar directamente una carta con acabado visual superior
    public const SINGLE_FOIL_SURCHARGE_COINS = [
        'C' => 0,
        'U' => 250,
        'R' => 700,
        'SR' => 1800,
        'SEC' => 4000,
        'SP' => 8500,
    ];

    // Monedas obtenidas al VENDER 1 copia excedente (>4) según rareza de catálogo
    public const SELL_EXCESS_COINS = [
        'C' => 5,
        'U' => 12,
        'R' => 25,
        'SR' => 65,
        'SEC' => 150,
    ];

    // Puntos de Desarme obtenidos al DESARMAR 1 copia excedente (>4) según rareza de catálogo
    public const DISMANTLE_EXCESS_SHARDS = [
        'C' => 6,
        'U' => 15,
        'R' => 35,
        'SR' => 90,
        'SEC' => 220,
    ];

    // Costo en Puntos de Desarme para subir un peldaño de rareza visual (mejora TODAS las copias de esa carta)
    public const UPGRADE_STEP_SHARDS = [
        'U' => 50,     // C -> U
        'R' => 140,    // U -> R
        'SR' => 350,   // R -> SR
        'SEC' => 800,  // SR -> SEC
        'SP' => 1600,  // SEC -> SP
    ];

    public static function normalizeCatalogTier(?string $raw): string
    {
        $r = strtoupper(trim((string)$raw));
        if (str_contains($r, 'SEC')) return 'SEC';
        if ($r === 'SR' || $r === 'UR' || str_contains($r, 'SR')) return 'SR';
        if ($r === 'R' || $r === 'P' || $r === 'SP' || str_contains($r, 'RARE') && !str_contains($r, 'UN')) return 'R';
        if ($r === 'U' || str_contains($r, 'UNCOMMON')) return 'U';
        return 'C';
    }

    public static function maxVisualRarity(string $a, string $b): string
    {
        $ra = self::RARITY_RANK[$a] ?? 0;
        $rb = self::RARITY_RANK[$b] ?? 0;
        return $rb > $ra ? $b : $a;
    }

    public static function calculateSinglePrice(string $catalogTier, string $chosenVisualRarity): int
    {
        $base = self::SINGLE_BASE_COINS[$catalogTier] ?? self::SINGLE_BASE_COINS['C'];
        $surcharge = self::SINGLE_FOIL_SURCHARGE_COINS[$chosenVisualRarity] ?? 0;
        return $base + $surcharge;
    }

    public static function calculateUpgradeCost(string $currentRarity, string $targetRarity): int
    {
        $curRank = self::RARITY_RANK[$currentRarity] ?? 0;
        $tgtRank = self::RARITY_RANK[$targetRarity] ?? 0;
        if ($tgtRank <= $curRank) {
            return 0;
        }
        $sum = 0;
        for ($r = $curRank + 1; $r <= $tgtRank; $r++) {
            $code = self::RARITY_ORDER[$r];
            $sum += self::UPGRADE_STEP_SHARDS[$code] ?? 0;
        }
        return $sum;
    }

    public static function getEconomyConfigForClient(): array
    {
        return [
            'pack_price_coins' => self::PACK_PRICE_COINS,
            'cards_per_pack' => self::CARDS_PER_PACK,
            'rarity_order' => self::RARITY_ORDER,
            'pack_card_rates_pct' => [
                'C' => 62.0,
                'U' => 23.0,
                'R' => 11.0,
                'SR' => 3.4,
                'SEC' => 0.6,
            ],
            'pack_foil_rates_pct' => [
                'C' => 86.50,
                'U' => 9.00,
                'R' => 3.20,
                'SR' => 1.00,
                'SEC' => 0.25,
                'SP' => 0.05,
            ],
            'single_base_coins' => self::SINGLE_BASE_COINS,
            'single_foil_surcharge_coins' => self::SINGLE_FOIL_SURCHARGE_COINS,
            'sell_excess_coins' => self::SELL_EXCESS_COINS,
            'dismantle_excess_shards' => self::DISMANTLE_EXCESS_SHARDS,
            'upgrade_step_shards' => self::UPGRADE_STEP_SHARDS,
        ];
    }

    private static function rollWeightedKey(array $weightsBps): string
    {
        $total = array_sum($weightsBps);
        $roll = Security::randomizer()->getInt(1, max(1, $total));
        $acc = 0;
        foreach ($weightsBps as $key => $w) {
            $acc += $w;
            if ($roll <= $acc) {
                return (string)$key;
            }
        }
        return (string)array_key_first($weightsBps);
    }

    public static function listShopSets(int $userId, array $filters = []): array
    {
        $pdo = Database::getConnection();
        $cardQ = Security::cleanString($filters['card_q'] ?? '', 80);
        $color = Security::cleanString($filters['color'] ?? '', 24);

        $extraWhere = '';
        $params = [];
        if ($cardQ !== '') {
            $like = '%' . str_replace(['%', '_'], ['\\%', '\\_'], $cardQ) . '%';
            $extraWhere .= " AND EXISTS (
                SELECT 1 FROM card_sets cs_f
                INNER JOIN cards c_f ON c_f.card_number = cs_f.card_number
                WHERE cs_f.set_id = s.id AND c_f.type <> 'Token'
                  AND (c_f.name LIKE :cq1 OR c_f.card_number LIKE :cq2 OR c_f.digi_types_search LIKE :cq3)
            )";
            $params[':cq1'] = $like;
            $params[':cq2'] = $like;
            $params[':cq3'] = $like;
        }
        if ($color !== '') {
            $extraWhere .= " AND EXISTS (
                SELECT 1 FROM card_sets cs_c
                INNER JOIN cards c_c ON c_c.card_number = cs_c.card_number
                WHERE cs_c.set_id = s.id AND c_c.type <> 'Token'
                  AND (c_c.color = :col1 OR c_c.color2 = :col2)
            )";
            $params[':col1'] = $color;
            $params[':col2'] = $color;
        }

        $totalsStmt = $pdo->prepare("
            SELECT s.id, s.code, s.name, COUNT(DISTINCT cs.card_number) AS total_unique
            FROM sets s
            INNER JOIN card_sets cs ON cs.set_id = s.id
            INNER JOIN cards c ON c.card_number = cs.card_number AND c.type <> 'Token'
            WHERE s.code <> 'TOKEN' {$extraWhere}
            GROUP BY s.id, s.code, s.name
            HAVING total_unique > 0
            ORDER BY s.name ASC
        ");
        $totalsStmt->execute($params);
        $sets = $totalsStmt->fetchAll(PDO::FETCH_ASSOC);

        $ownedStmt = $pdo->prepare("
            SELECT cs.set_id, COUNT(DISTINCT uc.card_number) AS owned_unique
            FROM card_sets cs
            INNER JOIN cards c ON c.card_number = cs.card_number AND c.type <> 'Token'
            INNER JOIN user_cards uc ON uc.card_number = cs.card_number AND uc.user_id = :uid AND uc.quantity > 0
            GROUP BY cs.set_id
        ");
        $ownedStmt->execute([':uid' => $userId]);
        $ownedBySet = [];
        foreach ($ownedStmt->fetchAll(PDO::FETCH_ASSOC) as $r) {
            $ownedBySet[(int)$r['set_id']] = (int)$r['owned_unique'];
        }

        // Resumen global de colección única y repetidas desarmables (>=5)
        $globalTotal = (int)$pdo->query("SELECT COUNT(*) FROM cards WHERE type <> 'Token'")->fetchColumn();
        $gOwnStmt = $pdo->prepare("
            SELECT COUNT(*) AS unique_owned,
                   COALESCE(SUM(IF(quantity > 4, quantity - 4, 0)), 0) AS excess_copies
            FROM user_cards
            WHERE user_id = :uid AND quantity > 0
        ");
        $gOwnStmt->execute([':uid' => $userId]);
        $gOwn = $gOwnStmt->fetch(PDO::FETCH_ASSOC) ?: ['unique_owned' => 0, 'excess_copies' => 0];

        $outSets = [];
        foreach ($sets as $s) {
            $sid = (int)$s['id'];
            $tot = (int)$s['total_unique'];
            $own = min($tot, $ownedBySet[$sid] ?? 0);
            $outSets[] = [
                'id' => $sid,
                'code' => $s['code'],
                'name' => $s['name'],
                'owned_unique' => $own,
                'total_unique' => $tot,
                'completion_pct' => $tot > 0 ? round(($own / $tot) * 100, 1) : 0.0,
                'pack_price' => self::PACK_PRICE_COINS,
            ];
        }

        return [
            'ok' => true,
            'economy' => self::getEconomyConfigForClient(),
            'collection_summary' => [
                'owned_unique' => (int)$gOwn['unique_owned'],
                'total_unique' => $globalTotal,
                'excess_copies' => (int)$gOwn['excess_copies'],
            ],
            'sets' => $outSets,
        ];
    }

    public static function searchShopCards(int $userId, array $filters): array
    {
        $pdo = Database::getConnection();

        $where = ["c.type <> 'Token'"];
        $params = [':uid_join' => $userId];
        $joinSet = '';

        $q = Security::cleanString($filters['q'] ?? '', 100);
        if ($q !== '') {
            $like = '%' . str_replace(['%', '_'], ['\\%', '\\_'], $q) . '%';
            $where[] = "(c.card_number LIKE :q_code OR c.name LIKE :q_name OR c.digi_types_search LIKE :q_dt OR c.main_effect LIKE :q_me OR c.source_effect LIKE :q_se)";
            $params[':q_code'] = $like;
            $params[':q_name'] = $like;
            $params[':q_dt'] = $like;
            $params[':q_me'] = $like;
            $params[':q_se'] = $like;
        }

        $code = Security::cleanString($filters['code'] ?? '', 24);
        if ($code !== '') {
            $where[] = "c.card_number LIKE :code";
            $params[':code'] = '%' . str_replace(['%', '_'], ['\\%', '\\_'], $code) . '%';
        }

        $setId = isset($filters['set_id']) && $filters['set_id'] !== '' ? (int)$filters['set_id'] : 0;
        if ($setId > 0) {
            $joinSet = "INNER JOIN card_sets cs ON cs.card_number = c.card_number AND cs.set_id = :set_id";
            $params[':set_id'] = $setId;
        }

        $setPrefix = Security::cleanString($filters['set_prefix'] ?? '', 16);
        if ($setPrefix !== '') {
            $where[] = "c.set_prefix = :set_prefix";
            $params[':set_prefix'] = strtoupper($setPrefix);
        }

        $color = Security::cleanString($filters['color'] ?? '', 24);
        if ($color !== '') {
            $where[] = "(c.color = :c1 OR c.color2 = :c2)";
            $params[':c1'] = $color;
            $params[':c2'] = $color;
        }

        $type = Security::cleanString($filters['type'] ?? '', 24);
        if ($type !== '') {
            $where[] = "c.type = :type";
            $params[':type'] = $type;
        }

        if (isset($filters['level']) && $filters['level'] !== '') {
            $where[] = "c.level = :level";
            $params[':level'] = (int)$filters['level'];
        }

        $stage = Security::cleanString($filters['stage'] ?? '', 40);
        if ($stage !== '') {
            $where[] = "(c.stage = :st1 OR c.form = :st2)";
            $params[':st1'] = $stage;
            $params[':st2'] = $stage;
        }

        $attribute = Security::cleanString($filters['attribute'] ?? '', 40);
        if ($attribute !== '') {
            $where[] = "c.attribute = :attr";
            $params[':attr'] = $attribute;
        }

        $digiType = Security::cleanString($filters['digi_type'] ?? '', 60);
        if ($digiType !== '') {
            $where[] = "c.digi_types_search LIKE :dt";
            $params[':dt'] = '%' . str_replace(['%', '_'], ['\\%', '\\_'], $digiType) . '%';
        }

        $catRarity = strtoupper(Security::cleanString($filters['rarity'] ?? '', 16));
        if ($catRarity !== '') {
            if ($catRarity === 'C') {
                $where[] = "(c.rarity IN ('C', 'COMMON', 'UNKNOWN') OR c.rarity IS NULL)";
            } elseif ($catRarity === 'SR') {
                $where[] = "c.rarity IN ('SR', 'UR')";
            } else {
                $where[] = "c.rarity = :cat_rar";
                $params[':cat_rar'] = $catRarity;
            }
        }

        $unlockedRarity = strtoupper(Security::cleanString($filters['unlocked_rarity'] ?? '', 8));
        if (in_array($unlockedRarity, self::RARITY_ORDER, true)) {
            $where[] = "uc.unlocked_rarity = :ul_rar AND uc.quantity > 0";
            $params[':ul_rar'] = $unlockedRarity;
        }

        if (isset($filters['cost_min']) && $filters['cost_min'] !== '') {
            $where[] = "c.play_cost >= :cmin";
            $params[':cmin'] = (int)$filters['cost_min'];
        }
        if (isset($filters['cost_max']) && $filters['cost_max'] !== '') {
            $where[] = "c.play_cost <= :cmax";
            $params[':cmax'] = (int)$filters['cost_max'];
        }
        if (isset($filters['dp_min']) && $filters['dp_min'] !== '') {
            $where[] = "c.dp >= :dpmin";
            $params[':dpmin'] = (int)$filters['dp_min'];
        }
        if (isset($filters['dp_max']) && $filters['dp_max'] !== '') {
            $where[] = "c.dp <= :dpmax";
            $params[':dpmax'] = (int)$filters['dp_max'];
        }

        $ownership = Security::cleanString($filters['ownership'] ?? 'all', 16);
        if ($ownership === 'owned') {
            $where[] = "COALESCE(uc.quantity, 0) > 0";
        } elseif ($ownership === 'missing') {
            $where[] = "COALESCE(uc.quantity, 0) = 0";
        } elseif ($ownership === 'excess') {
            $where[] = "COALESCE(uc.quantity, 0) >= 5";
        }

        $whereSql = implode(' AND ', $where);

        $sortKey = (string)($filters['sort'] ?? 'card_number');
        $sortDir = strtoupper((string)($filters['dir'] ?? 'ASC')) === 'DESC' ? 'DESC' : 'ASC';
        if ($sortKey === 'owned') {
            $orderSql = "COALESCE(uc.quantity, 0) $sortDir, c.card_number ASC";
        } elseif (in_array($sortKey, ['play_cost', 'level', 'dp'], true)) {
            $col = 'c.' . $sortKey;
            $orderSql = "($col IS NULL) ASC, $col $sortDir, c.card_number ASC";
        } elseif ($sortKey === 'name') {
            $orderSql = "c.name $sortDir, c.card_number ASC";
        } else {
            $orderSql = "c.card_number $sortDir";
        }

        $page = max(1, (int)($filters['page'] ?? 1));
        $perPage = max(12, min(60, (int)($filters['per_page'] ?? 30)));
        $offset = ($page - 1) * $perPage;

        $countSql = "
            SELECT COUNT(*)
            FROM cards c
            $joinSet
            LEFT JOIN user_cards uc ON uc.card_number = c.card_number AND uc.user_id = :uid_join
            WHERE $whereSql
        ";
        $cntStmt = $pdo->prepare($countSql);
        foreach ($params as $k => $v) {
            $cntStmt->bindValue($k, $v);
        }
        $cntStmt->execute();
        $total = (int)$cntStmt->fetchColumn();

        $sql = "
            SELECT c.*, COALESCE(uc.quantity, 0) AS owned_qty, COALESCE(uc.unlocked_rarity, 'C') AS user_rarity
            FROM cards c
            $joinSet
            LEFT JOIN user_cards uc ON uc.card_number = c.card_number AND uc.user_id = :uid_join
            WHERE $whereSql
            ORDER BY $orderSql
            LIMIT :lim OFFSET :off
        ";
        $stmt = $pdo->prepare($sql);
        foreach ($params as $k => $v) {
            $stmt->bindValue($k, $v);
        }
        $stmt->bindValue(':lim', $perPage, PDO::PARAM_INT);
        $stmt->bindValue(':off', $offset, PDO::PARAM_INT);
        $stmt->execute();

        $cards = [];
        foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $formatted = CardService::formatCardForClient($row);
            $catTier = self::normalizeCatalogTier($row['rarity'] ?? 'C');
            $ownedQty = (int)$row['owned_qty'];
            $userRar = (string)$row['user_rarity'];

            $formatted['catalog_tier'] = $catTier;
            // En Tienda/Colección, la rareza visual mostrada es la que posee/desbloqueó el jugador (por defecto C sin foil)
            $formatted['rarity'] = $ownedQty > 0 ? $userRar : 'C';
            $formatted['owned_qty'] = $ownedQty;
            $formatted['unlocked_rarity'] = $userRar;
            $formatted['excess_qty'] = max(0, $ownedQty - 4);
            $formatted['base_buy_price'] = self::SINGLE_BASE_COINS[$catTier] ?? 90;
            $formatted['sell_unit_coins'] = self::SELL_EXCESS_COINS[$catTier] ?? 5;
            $formatted['dismantle_unit_shards'] = self::DISMANTLE_EXCESS_SHARDS[$catTier] ?? 6;
            $cards[] = $formatted;
        }

        // Si el usuario filtró un Set específico, calcular también cuántas únicas tiene de ese Set (ej. 50/120)
        $setProgress = null;
        if ($setId > 0) {
            $spStmt = $pdo->prepare("
                SELECT s.id, s.name, s.code,
                       COUNT(DISTINCT cs.card_number) AS total_unique,
                       COUNT(DISTINCT CASE WHEN uc.quantity > 0 THEN uc.card_number ELSE NULL END) AS owned_unique
                FROM sets s
                INNER JOIN card_sets cs ON cs.set_id = s.id
                INNER JOIN cards c ON c.card_number = cs.card_number AND c.type <> 'Token'
                LEFT JOIN user_cards uc ON uc.card_number = cs.card_number AND uc.user_id = :uid
                WHERE s.id = :sid
                GROUP BY s.id, s.name, s.code
            ");
            $spStmt->execute([':uid' => $userId, ':sid' => $setId]);
            $spRow = $spStmt->fetch(PDO::FETCH_ASSOC);
            if ($spRow) {
                $tot = (int)$spRow['total_unique'];
                $own = (int)$spRow['owned_unique'];
                $setProgress = [
                    'id' => (int)$spRow['id'],
                    'name' => $spRow['name'],
                    'code' => $spRow['code'],
                    'owned_unique' => $own,
                    'total_unique' => $tot,
                    'completion_pct' => $tot > 0 ? round(($own / $tot) * 100, 1) : 0.0,
                ];
            }
        }

        return [
            'ok' => true,
            'economy' => self::getEconomyConfigForClient(),
            'set_progress' => $setProgress,
            'cards' => $cards,
            'pagination' => [
                'page' => $page,
                'per_page' => $perPage,
                'total' => $total,
                'total_pages' => max(1, (int)ceil($total / $perPage)),
            ],
        ];
    }

    public static function openBoosterPacks(int $userId, int $setId, int $packCount = 1, bool $useFreePacks = false): array
    {
        $packCount = max(1, min(5, $packCount));
        $pdo = Database::getConnection();

        $sStmt = $pdo->prepare("SELECT id, name, code FROM sets WHERE id = :id AND code <> 'TOKEN' LIMIT 1");
        $sStmt->execute([':id' => $setId]);
        $setRow = $sStmt->fetch(PDO::FETCH_ASSOC);
        if (!$setRow) {
            return ['ok' => false, 'error' => 'Set o expansión inválida.'];
        }

        // Cargar pool de cartas del set agrupado por rareza de catálogo
        $poolStmt = $pdo->prepare("
            SELECT c.*
            FROM cards c
            INNER JOIN card_sets cs ON cs.card_number = c.card_number
            WHERE cs.set_id = :sid AND c.type <> 'Token'
        ");
        $poolStmt->execute([':sid' => $setId]);
        $allSetCards = $poolStmt->fetchAll(PDO::FETCH_ASSOC);
        if (empty($allSetCards)) {
            return ['ok' => false, 'error' => 'Este set no contiene cartas disponibles para sobres.'];
        }

        $byTier = ['C' => [], 'U' => [], 'R' => [], 'SR' => [], 'SEC' => []];
        foreach ($allSetCards as $cardRow) {
            $t = self::normalizeCatalogTier($cardRow['rarity'] ?? 'C');
            $byTier[$t][] = $cardRow;
        }

        // Ajustar pesos dinámicamente por si algún set especial no tuviera cartas SEC o C
        $activeTierWeights = [];
        foreach (self::PACK_CARD_TIER_BPS as $tierKey => $w) {
            if (!empty($byTier[$tierKey])) {
                $activeTierWeights[$tierKey] = $w;
            }
        }
        if (empty($activeTierWeights)) {
            return ['ok' => false, 'error' => 'No se pudo inicializar el pool del sobre.'];
        }

        $pdo->beginTransaction();
        try {
            $uStmt = $pdo->prepare("SELECT coins, dismantle_points, free_packs FROM users WHERE id = :id FOR UPDATE");
            $uStmt->execute([':id' => $userId]);
            $u = $uStmt->fetch(PDO::FETCH_ASSOC);
            if (!$u) {
                throw new RuntimeException('Usuario no encontrado.');
            }

            $coinsSpent = 0;
            $freeSpent = 0;

            if ($useFreePacks) {
                if ((int)$u['free_packs'] < $packCount) {
                    throw new RuntimeException('No tienes suficientes Sobres Gratis disponibles.');
                }
                $freeSpent = $packCount;
                $pdo->prepare("UPDATE users SET free_packs = free_packs - :fp WHERE id = :id")
                    ->execute([':fp' => $freeSpent, ':id' => $userId]);
            } else {
                $coinsSpent = $packCount * self::PACK_PRICE_COINS;
                if ((int)$u['coins'] < $coinsSpent) {
                    throw new RuntimeException("Monedas insuficientes. Necesitas {$coinsSpent} Monedas (tienes {$u['coins']}).");
                }
                $pdo->prepare("UPDATE users SET coins = coins - :c WHERE id = :id")
                    ->execute([':c' => $coinsSpent, ':id' => $userId]);
            }

            $totalPulls = $packCount * self::CARDS_PER_PACK;
            $pulledRaw = [];
            $pulledCodes = [];

            for ($i = 0; $i < $totalPulls; $i++) {
                $rolledCardTier = self::rollWeightedKey($activeTierWeights);
                $bucket = $byTier[$rolledCardTier];
                $pickedRow = $bucket[Security::randomizer()->getInt(0, count($bucket) - 1)];
                $rolledFoil = self::rollWeightedKey(self::PACK_FOIL_FINISH_BPS);

                $pulledRaw[] = [
                    'row' => $pickedRow,
                    'catalog_tier' => $rolledCardTier,
                    'rolled_foil' => $rolledFoil,
                ];
                $pulledCodes[$pickedRow['card_number']] = true;
            }

            // Leer estado actual de esas cartas en el inventario del usuario
            $codesList = array_keys($pulledCodes);
            $ph = implode(',', array_fill(0, count($codesList), '?'));
            $ownStmt = $pdo->prepare("SELECT card_number, quantity, unlocked_rarity FROM user_cards WHERE user_id = ? AND card_number IN ($ph) FOR UPDATE");
            $ownStmt->execute(array_merge([$userId], $codesList));
            $invMap = [];
            foreach ($ownStmt->fetchAll(PDO::FETCH_ASSOC) as $ir) {
                $invMap[$ir['card_number']] = [
                    'qty' => (int)$ir['quantity'],
                    'rarity' => (string)$ir['unlocked_rarity'],
                ];
            }

            $upsertCard = $pdo->prepare("
                INSERT INTO user_cards (user_id, card_number, quantity, unlocked_rarity)
                VALUES (:uid, :cn, :qty, :rar)
                ON DUPLICATE KEY UPDATE
                    quantity = :qty2,
                    unlocked_rarity = :rar2
            ");

            $pulledOut = [];
            foreach ($pulledRaw as $item) {
                $r = $item['row'];
                $cn = (string)$r['card_number'];
                $rolledFoil = $item['rolled_foil'];

                $prevQty = $invMap[$cn]['qty'] ?? 0;
                $prevRar = $invMap[$cn]['rarity'] ?? 'C';
                $nextQty = $prevQty + 1;
                $nextRar = self::maxVisualRarity($prevRar, $rolledFoil);

                $invMap[$cn] = ['qty' => $nextQty, 'rarity' => $nextRar];

                $upsertCard->execute([
                    ':uid' => $userId,
                    ':cn' => $cn,
                    ':qty' => $nextQty,
                    ':rar' => $nextRar,
                    ':qty2' => $nextQty,
                    ':rar2' => $nextRar,
                ]);

                $formatted = CardService::formatCardForClient($r);
                $formatted['catalog_tier'] = $item['catalog_tier'];
                // Mostrar en la apertura el acabado que salió en este sobre (o el desbloqueado)
                $formatted['rarity'] = $rolledFoil;
                $formatted['rolled_foil'] = $rolledFoil;
                $formatted['unlocked_rarity'] = $nextRar;
                $formatted['is_new'] = ($prevQty === 0);
                $formatted['rarity_upgraded'] = ($prevQty > 0 && (self::RARITY_RANK[$nextRar] ?? 0) > (self::RARITY_RANK[$prevRar] ?? 0));
                $formatted['owned_after'] = $nextQty;
                $pulledOut[] = $formatted;
            }

            $txType = $useFreePacks ? 'redeem_free_pack' : 'buy_pack';
            ProgressionService::logEconomyTx(
                $pdo,
                $userId,
                $txType,
                "Apertura de {$packCount} sobre(s) de {$setRow['name']}",
                -$coinsSpent,
                0,
                -$freeSpent
            );
            ProgressionService::recordMissionProgressInTransaction($pdo, $userId, 'packs_opened', $packCount);
            $newAchievements = ProgressionService::evaluateAndUnlockAchievementsInTransaction($pdo, $userId);

            $pdo->commit();

            return [
                'ok' => true,
                'set' => $setRow,
                'pack_count' => $packCount,
                'pulled_cards' => $pulledOut,
                'new_achievements' => $newAchievements,
                'user' => AuthService::getSessionUser($userId),
            ];
        } catch (RuntimeException $re) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            return ['ok' => false, 'error' => $re->getMessage()];
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            error_log('[OpenBooster Error] ' . $e->getMessage());
            return ['ok' => false, 'error' => 'Error al abrir el sobre.'];
        }
    }

    public static function buySingleCard(int $userId, string $cardNumber, string $chosenRarity = 'C', int $quantity = 1): array
    {
        $cn = Security::cleanString($cardNumber, 24);
        $chosenRarity = strtoupper(Security::cleanString($chosenRarity, 8));
        if (!in_array($chosenRarity, self::RARITY_ORDER, true)) {
            $chosenRarity = 'C';
        }
        $quantity = max(1, min(10, $quantity));

        $pdo = Database::getConnection();
        $cStmt = $pdo->prepare("SELECT * FROM cards WHERE card_number = :cn AND type <> 'Token' LIMIT 1");
        $cStmt->execute([':cn' => $cn]);
        $cardRow = $cStmt->fetch(PDO::FETCH_ASSOC);
        if (!$cardRow) {
            return ['ok' => false, 'error' => 'Carta no disponible para compra.'];
        }

        $catTier = self::normalizeCatalogTier($cardRow['rarity'] ?? 'C');
        $unitPrice = self::calculateSinglePrice($catTier, $chosenRarity);
        $totalCost = $unitPrice * $quantity;

        $pdo->beginTransaction();
        try {
            $uStmt = $pdo->prepare("SELECT coins FROM users WHERE id = :id FOR UPDATE");
            $uStmt->execute([':id' => $userId]);
            $coins = (int)$uStmt->fetchColumn();
            if ($coins < $totalCost) {
                throw new RuntimeException("Monedas insuficientes. Necesitas {$totalCost} Monedas (tienes {$coins}).");
            }

            $ucStmt = $pdo->prepare("SELECT quantity, unlocked_rarity FROM user_cards WHERE user_id = :uid AND card_number = :cn FOR UPDATE");
            $ucStmt->execute([':uid' => $userId, ':cn' => $cn]);
            $uc = $ucStmt->fetch(PDO::FETCH_ASSOC);

            $prevQty = $uc ? (int)$uc['quantity'] : 0;
            $prevRar = $uc ? (string)$uc['unlocked_rarity'] : 'C';
            $nextQty = $prevQty + $quantity;
            $nextRar = self::maxVisualRarity($prevRar, $chosenRarity);

            $pdo->prepare("UPDATE users SET coins = coins - :cost WHERE id = :id")
                ->execute([':cost' => $totalCost, ':id' => $userId]);

            $pdo->prepare("
                INSERT INTO user_cards (user_id, card_number, quantity, unlocked_rarity)
                VALUES (:uid, :cn, :q, :rar)
                ON DUPLICATE KEY UPDATE quantity = :q2, unlocked_rarity = :rar2
            ")->execute([
                ':uid' => $userId,
                ':cn' => $cn,
                ':q' => $nextQty,
                ':rar' => $nextRar,
                ':q2' => $nextQty,
                ':rar2' => $nextRar,
            ]);

            ProgressionService::logEconomyTx(
                $pdo,
                $userId,
                'buy_single',
                "Compra directa: {$quantity}x {$cn} ({$cardRow['name']}) en rareza {$chosenRarity}",
                -$totalCost,
                0,
                0
            );
            $newAch = ProgressionService::evaluateAndUnlockAchievementsInTransaction($pdo, $userId);
            $pdo->commit();

            return [
                'ok' => true,
                'card_number' => $cn,
                'owned_qty' => $nextQty,
                'unlocked_rarity' => $nextRar,
                'spent_coins' => $totalCost,
                'new_achievements' => $newAch,
                'user' => AuthService::getSessionUser($userId),
            ];
        } catch (RuntimeException $re) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            return ['ok' => false, 'error' => $re->getMessage()];
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            error_log('[BuySingle Error] ' . $e->getMessage());
            return ['ok' => false, 'error' => 'Error al comprar la carta.'];
        }
    }

    public static function sellOrDismantleCard(int $userId, string $cardNumber, int $amount, string $mode = 'dismantle'): array
    {
        $cn = Security::cleanString($cardNumber, 24);
        $amount = max(1, $amount);
        $isSell = ($mode === 'sell');

        $pdo = Database::getConnection();
        $pdo->beginTransaction();
        try {
            $ucStmt = $pdo->prepare("
                SELECT uc.quantity, uc.unlocked_rarity, c.name, c.rarity AS catalog_rarity
                FROM user_cards uc
                INNER JOIN cards c ON c.card_number = uc.card_number
                WHERE uc.user_id = :uid AND uc.card_number = :cn
                LIMIT 1
                FOR UPDATE
            ");
            $ucStmt->execute([':uid' => $userId, ':cn' => $cn]);
            $row = $ucStmt->fetch(PDO::FETCH_ASSOC);

            if (!$row || (int)$row['quantity'] < 5) {
                throw new RuntimeException('No puedes vender ni desarmar cartas con 4 o menos copias. Necesitas al menos 5 copias iguales.');
            }

            $ownedQty = (int)$row['quantity'];
            $maxExcess = $ownedQty - 4;
            $actualAmt = min($amount, $maxExcess);
            $newQty = $ownedQty - $actualAmt;

            $catTier = self::normalizeCatalogTier($row['catalog_rarity'] ?? 'C');

            $pdo->prepare("UPDATE user_cards SET quantity = :nq WHERE user_id = :uid AND card_number = :cn")
                ->execute([':nq' => $newQty, ':uid' => $userId, ':cn' => $cn]);

            $gainedCoins = 0;
            $gainedShards = 0;

            if ($isSell) {
                $gainedCoins = $actualAmt * (self::SELL_EXCESS_COINS[$catTier] ?? 5);
                $pdo->prepare("UPDATE users SET coins = coins + :c WHERE id = :id")
                    ->execute([':c' => $gainedCoins, ':id' => $userId]);
                ProgressionService::logEconomyTx($pdo, $userId, 'sell_excess', "Venta de {$actualAmt}x {$cn} excedente(s)", $gainedCoins, 0, 0);
            } else {
                $gainedShards = $actualAmt * (self::DISMANTLE_EXCESS_SHARDS[$catTier] ?? 6);
                $pdo->prepare("UPDATE users SET dismantle_points = dismantle_points + :sh WHERE id = :id")
                    ->execute([':sh' => $gainedShards, ':id' => $userId]);
                ProgressionService::logEconomyTx($pdo, $userId, 'dismantle', "Desarme de {$actualAmt}x {$cn} excedente(s)", 0, $gainedShards, 0);
            }

            $pdo->commit();

            return [
                'ok' => true,
                'card_number' => $cn,
                'processed_qty' => $actualAmt,
                'owned_qty' => $newQty,
                'gained_coins' => $gainedCoins,
                'gained_shards' => $gainedShards,
                'user' => AuthService::getSessionUser($userId),
            ];
        } catch (RuntimeException $re) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            return ['ok' => false, 'error' => $re->getMessage()];
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            error_log('[SellDismantle Error] ' . $e->getMessage());
            return ['ok' => false, 'error' => 'Error al procesar cartas repetidas.'];
        }
    }

    public static function dismantleAllExcessCards(int $userId, string $mode = 'dismantle'): array
    {
        $isSell = ($mode === 'sell');
        $pdo = Database::getConnection();
        $pdo->beginTransaction();
        try {
            $stmt = $pdo->prepare("
                SELECT uc.card_number, uc.quantity, c.rarity AS catalog_rarity
                FROM user_cards uc
                INNER JOIN cards c ON c.card_number = uc.card_number
                WHERE uc.user_id = :uid AND uc.quantity >= 5
                FOR UPDATE
            ");
            $stmt->execute([':uid' => $userId]);
            $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
            if (empty($rows)) {
                throw new RuntimeException('No tienes cartas repetidas con 5 o más copias para procesar.');
            }

            $totalCopies = 0;
            $totalCoins = 0;
            $totalShards = 0;

            $updUc = $pdo->prepare("UPDATE user_cards SET quantity = 4 WHERE user_id = :uid AND card_number = :cn");
            foreach ($rows as $r) {
                $excess = (int)$r['quantity'] - 4;
                if ($excess <= 0) continue;
                $catTier = self::normalizeCatalogTier($r['catalog_rarity'] ?? 'C');
                $totalCopies += $excess;
                if ($isSell) {
                    $totalCoins += $excess * (self::SELL_EXCESS_COINS[$catTier] ?? 5);
                } else {
                    $totalShards += $excess * (self::DISMANTLE_EXCESS_SHARDS[$catTier] ?? 6);
                }
                $updUc->execute([':uid' => $userId, ':cn' => $r['card_number']]);
            }

            if ($isSell) {
                $pdo->prepare("UPDATE users SET coins = coins + :c WHERE id = :id")
                    ->execute([':c' => $totalCoins, ':id' => $userId]);
                ProgressionService::logEconomyTx($pdo, $userId, 'bulk_sell', "Venta masiva de {$totalCopies} copias excedentes", $totalCoins, 0, 0);
            } else {
                $pdo->prepare("UPDATE users SET dismantle_points = dismantle_points + :sh WHERE id = :id")
                    ->execute([':sh' => $totalShards, ':id' => $userId]);
                ProgressionService::logEconomyTx($pdo, $userId, 'bulk_dismantle', "Desarme masivo de {$totalCopies} copias excedentes", 0, $totalShards, 0);
            }

            $pdo->commit();
            return [
                'ok' => true,
                'processed_copies' => $totalCopies,
                'gained_coins' => $totalCoins,
                'gained_shards' => $totalShards,
                'user' => AuthService::getSessionUser($userId),
            ];
        } catch (RuntimeException $re) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            return ['ok' => false, 'error' => $re->getMessage()];
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            error_log('[BulkDismantle Error] ' . $e->getMessage());
            return ['ok' => false, 'error' => 'Error en el desarme masivo.'];
        }
    }

    public static function upgradeCardRarity(int $userId, string $cardNumber, string $targetRarity): array
    {
        $cn = Security::cleanString($cardNumber, 24);
        $targetRarity = strtoupper(Security::cleanString($targetRarity, 8));
        if (!in_array($targetRarity, self::RARITY_ORDER, true)) {
            return ['ok' => false, 'error' => 'Rareza objetivo inválida.'];
        }

        $pdo = Database::getConnection();
        $pdo->beginTransaction();
        try {
            $ucStmt = $pdo->prepare("
                SELECT uc.quantity, uc.unlocked_rarity, c.name
                FROM user_cards uc
                INNER JOIN cards c ON c.card_number = uc.card_number
                WHERE uc.user_id = :uid AND uc.card_number = :cn
                LIMIT 1
                FOR UPDATE
            ");
            $ucStmt->execute([':uid' => $userId, ':cn' => $cn]);
            $uc = $ucStmt->fetch(PDO::FETCH_ASSOC);
            if (!$uc || (int)$uc['quantity'] <= 0) {
                throw new RuntimeException('Debes poseer al menos 1 copia de esta carta para mejorar su rareza.');
            }

            $curRarity = (string)$uc['unlocked_rarity'];
            $costShards = self::calculateUpgradeCost($curRarity, $targetRarity);
            if ($costShards <= 0) {
                throw new RuntimeException("Esta carta ya posee rareza {$curRarity} o superior.");
            }

            $uStmt = $pdo->prepare("SELECT dismantle_points FROM users WHERE id = :id FOR UPDATE");
            $uStmt->execute([':id' => $userId]);
            $myShards = (int)$uStmt->fetchColumn();
            if ($myShards < $costShards) {
                throw new RuntimeException("Puntos de Desarme insuficientes. Necesitas {$costShards} pts (tienes {$myShards} pts).");
            }

            $pdo->prepare("UPDATE users SET dismantle_points = dismantle_points - :sh WHERE id = :id")
                ->execute([':sh' => $costShards, ':id' => $userId]);

            $pdo->prepare("UPDATE user_cards SET unlocked_rarity = :rar WHERE user_id = :uid AND card_number = :cn")
                ->execute([':rar' => $targetRarity, ':uid' => $userId, ':cn' => $cn]);

            ProgressionService::logEconomyTx(
                $pdo,
                $userId,
                'upgrade_rarity',
                "Mejora global de {$cn} ({$uc['name']}): {$curRarity} → {$targetRarity}",
                0,
                -$costShards,
                0
            );
            $newAch = ProgressionService::evaluateAndUnlockAchievementsInTransaction($pdo, $userId);

            $pdo->commit();
            return [
                'ok' => true,
                'card_number' => $cn,
                'previous_rarity' => $curRarity,
                'unlocked_rarity' => $targetRarity,
                'spent_shards' => $costShards,
                'new_achievements' => $newAch,
                'user' => AuthService::getSessionUser($userId),
            ];
        } catch (RuntimeException $re) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            return ['ok' => false, 'error' => $re->getMessage()];
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            error_log('[UpgradeRarity Error] ' . $e->getMessage());
            return ['ok' => false, 'error' => 'Error al mejorar la rareza de la carta.'];
        }
    }
}
