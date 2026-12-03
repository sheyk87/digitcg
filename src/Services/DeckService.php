<?php
declare(strict_types=1);

namespace DigiTCG\Services;

use DigiTCG\Core\Database;
use DigiTCG\Core\Security;
use PDO;

final class DeckService
{
    public static function listUserDecks(int $userId): array
    {
        $pdo = Database::getConnection();
        $stmt = $pdo->prepare("
            SELECT d.id, d.name, d.description, d.cover_card, d.primary_color,
                   d.main_count, d.egg_count, d.is_valid, d.updated_at,
                   c.has_local_image,
                   (SELECT COUNT(*) FROM deck_cards dc
                    LEFT JOIN user_cards uc ON uc.user_id = d.user_id AND uc.card_number = dc.card_number
                    WHERE dc.deck_id = d.id AND dc.quantity > COALESCE(uc.quantity, 0)) AS missing_entries
            FROM decks d
            LEFT JOIN cards c ON c.card_number = d.cover_card
            WHERE d.user_id = :uid
            ORDER BY d.updated_at DESC, d.id DESC
        ");
        $stmt->execute([':uid' => $userId]);
        $decks = [];
        foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $r) {
            $cn = (string)$r['cover_card'];
            $hasLocal = ((int)($r['has_local_image'] ?? 0)) === 1;
            $missingEntries = (int)($r['missing_entries'] ?? 0);
            $decks[] = [
                'id' => (int)$r['id'],
                'name' => $r['name'],
                'description' => $r['description'],
                'cover_card' => $cn,
                'cover_image_url' => $hasLocal
                    ? 'assets/cards/' . rawurlencode($cn) . '.webp'
                    : 'https://images.digimoncard.io/images/cards/' . rawurlencode($cn) . '.webp',
                'primary_color' => $r['primary_color'],
                'main_count' => (int)$r['main_count'],
                'egg_count' => (int)$r['egg_count'],
                'is_valid' => ((int)$r['is_valid'] === 1) && ($missingEntries === 0),
                'missing_cards' => ($missingEntries > 0),
                'updated_at' => $r['updated_at'],
            ];
        }
        return $decks;
    }

    public static function getDeck(int $deckId, int $userId): ?array
    {
        $pdo = Database::getConnection();
        $stmt = $pdo->prepare("SELECT * FROM decks WHERE id = :id AND user_id = :uid LIMIT 1");
        $stmt->execute([':id' => $deckId, ':uid' => $userId]);
        $deck = $stmt->fetch(PDO::FETCH_ASSOC);
        if (!$deck) {
            return null;
        }

        $cStmt = $pdo->prepare("
            SELECT dc.card_number, dc.deck_zone, dc.quantity, c.*,
                   COALESCE(uc.quantity, 0) AS owned_qty,
                   COALESCE(uc.unlocked_rarity, 'C') AS unlocked_rarity
            FROM deck_cards dc
            INNER JOIN cards c ON c.card_number = dc.card_number
            LEFT JOIN user_cards uc ON uc.user_id = :uid AND uc.card_number = dc.card_number
            WHERE dc.deck_id = :did
            ORDER BY dc.deck_zone ASC, ISNULL(c.level) ASC, c.level ASC, ISNULL(c.play_cost) ASC, c.play_cost ASC, c.card_number ASC
        ");
        $cStmt->execute([':uid' => $userId, ':did' => $deckId]);

        $main = [];
        $egg = [];
        $missingEntries = 0;
        foreach ($cStmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $item = CardService::formatCardForClient($row);
            $catTier = ShopService::normalizeCatalogTier($item['rarity']);
            $ownedQty = (int)($row['owned_qty'] ?? 0);
            $qty = (int)$row['quantity'];
            if ($qty > $ownedQty) {
                $missingEntries++;
            }
            $item['catalog_rarity'] = $item['rarity'];
            $item['catalog_tier'] = $catTier;
            $item['owned_qty'] = $ownedQty;
            $item['rarity'] = $ownedQty > 0 ? ((string)$row['unlocked_rarity'] ?: 'C') : 'C';
            $item['buy_base_price'] = ShopService::calculateSinglePrice($catTier, 'C');
            $item['quantity'] = $qty;
            $item['deck_zone'] = $row['deck_zone'];
            if ($row['deck_zone'] === 'egg') {
                $egg[] = $item;
            } else {
                $main[] = $item;
            }
        }

        return [
            'id' => (int)$deck['id'],
            'name' => $deck['name'],
            'description' => $deck['description'],
            'cover_card' => $deck['cover_card'],
            'primary_color' => $deck['primary_color'],
            'main_count' => (int)$deck['main_count'],
            'egg_count' => (int)$deck['egg_count'],
            'is_valid' => ((int)$deck['is_valid'] === 1) && ($missingEntries === 0),
            'missing_cards' => ($missingEntries > 0),
            'main_cards' => $main,
            'egg_cards' => $egg,
        ];
    }

    /**
     * Guarda un mazo validando copias máximas, tipos (Main vs Digi-Egg) y legalidad oficial (50 + 0..5).
     */
    public static function saveDeck(int $userId, array $payload, bool $bypassOwnership = false): array
    {
        $pdo = Database::getConnection();

        $deckId = isset($payload['id']) ? (int)$payload['id'] : 0;
        $name = Security::cleanString($payload['name'] ?? 'Nuevo Mazo', 80);
        if ($name === '') {
            $name = 'Nuevo Mazo';
        }
        $description = Security::cleanString($payload['description'] ?? '', 250);
        $requestedCover = Security::cleanString($payload['cover_card'] ?? '', 24);

        if ($deckId > 0) {
            $own = $pdo->prepare("SELECT id FROM decks WHERE id = :id AND user_id = :uid");
            $own->execute([':id' => $deckId, ':uid' => $userId]);
            if (!$own->fetch()) {
                return ['ok' => false, 'error' => 'Mazo no encontrado o sin permisos.'];
            }
        } else {
            $cntStmt = $pdo->prepare("SELECT COUNT(*) FROM decks WHERE user_id = :uid");
            $cntStmt->execute([':uid' => $userId]);
            if ((int)$cntStmt->fetchColumn() >= 40) {
                return ['ok' => false, 'error' => 'Has alcanzado el límite máximo de 40 mazos por cuenta.'];
            }
        }

        // Unificar entradas por card_number
        $rawEntries = is_array($payload['cards'] ?? null) ? $payload['cards'] : [];
        $qtyByCard = [];
        foreach ($rawEntries as $entry) {
            if (!is_array($entry)) {
                continue;
            }
            $cn = Security::cleanString($entry['card_number'] ?? '', 24);
            $qty = isset($entry['quantity']) ? (int)$entry['quantity'] : 0;
            if ($cn !== '' && $qty > 0) {
                $qtyByCard[$cn] = ($qtyByCard[$cn] ?? 0) + $qty;
            }
        }

        $cardCatalog = [];
        $ownedByCard = [];
        if (!empty($qtyByCard)) {
            $codes = array_keys($qtyByCard);
            $placeholders = implode(',', array_fill(0, count($codes), '?'));
            $stmt = $pdo->prepare("SELECT card_number, name, type, color, level, dp, max_copies FROM cards WHERE card_number IN ($placeholders)");
            $stmt->execute($codes);
            foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $r) {
                $cardCatalog[$r['card_number']] = $r;
            }

            if (!$bypassOwnership) {
                $ownStmt = $pdo->prepare("SELECT card_number, quantity FROM user_cards WHERE user_id = ? AND card_number IN ($placeholders)");
                $ownStmt->execute(array_merge([$userId], $codes));
                foreach ($ownStmt->fetchAll(PDO::FETCH_ASSOC) as $or) {
                    $ownedByCard[$or['card_number']] = (int)$or['quantity'];
                }
            }
        }

        $mainCount = 0;
        $eggCount = 0;
        $colorScore = [];
        $validatedRows = [];
        $warnings = [];
        $bestCover = 'BT1-010';
        $bestCoverScore = -1;

        foreach ($qtyByCard as $cn => $qty) {
            if (!isset($cardCatalog[$cn])) {
                $warnings[] = "Carta desconocida ignorada: $cn";
                continue;
            }
            $meta = $cardCatalog[$cn];
            if (($meta['type'] ?? '') === 'Token' || (int)($meta['max_copies'] ?? 4) === 0) {
                return [
                    'ok' => false,
                    'error' => "Las cartas Token ($cn) no pueden incluirse en el mazo; se invocan durante la partida.",
                ];
            }
            $maxCopies = (int)($meta['max_copies'] ?? 4);
            if ($qty > $maxCopies) {
                return [
                    'ok' => false,
                    'error' => "La carta $cn permite un máximo de $maxCopies copias.",
                ];
            }
            if (!$bypassOwnership) {
                $ownedQty = $ownedByCard[$cn] ?? 0;
                if ($qty > $ownedQty) {
                    $cName = $meta['name'] ?? $cn;
                    return [
                        'ok' => false,
                        'error' => "No posees suficientes copias de {$cName} ({$cn}): tienes {$ownedQty} en tu colección e intentas incluir {$qty}. Adquiérelas en la Tienda.",
                    ];
                }
            }

            $zone = ($meta['type'] === 'Digi-Egg') ? 'egg' : 'main';
            if ($zone === 'egg') {
                $eggCount += $qty;
            } else {
                $mainCount += $qty;
            }

            if (!empty($meta['color'])) {
                $c = (string)$meta['color'];
                $colorScore[$c] = ($colorScore[$c] ?? 0) + $qty;
            }

            $score = ((int)($meta['level'] ?? 0)) * 100000 + ((int)($meta['dp'] ?? 0));
            if ($score > $bestCoverScore) {
                $bestCoverScore = $score;
                $bestCover = $cn;
            }

            $validatedRows[] = [
                'card_number' => $cn,
                'deck_zone' => $zone,
                'quantity' => $qty,
            ];
        }

        if ($eggCount > 5) {
            return ['ok' => false, 'error' => 'El Digi-Egg Deck no puede superar las 5 cartas (tienes ' . $eggCount . ').'];
        }
        if ($mainCount > 50) {
            return ['ok' => false, 'error' => 'El Main Deck no puede superar las 50 cartas (tienes ' . $mainCount . ').'];
        }

        arsort($colorScore);
        $primaryColor = !empty($colorScore) ? (string)array_key_first($colorScore) : 'Red';
        $coverCard = ($requestedCover !== '' && isset($cardCatalog[$requestedCover])) ? $requestedCover : $bestCover;
        $isValid = ($mainCount === 50 && $eggCount >= 0 && $eggCount <= 5) ? 1 : 0;

        $pdo->beginTransaction();
        try {
            if ($deckId > 0) {
                $upd = $pdo->prepare("
                    UPDATE decks
                    SET name = :name, description = :desc, cover_card = :cover,
                        primary_color = :color, main_count = :mc, egg_count = :ec, is_valid = :valid
                    WHERE id = :id AND user_id = :uid
                ");
                $upd->execute([
                    ':name' => $name,
                    ':desc' => $description,
                    ':cover' => $coverCard,
                    ':color' => $primaryColor,
                    ':mc' => $mainCount,
                    ':ec' => $eggCount,
                    ':valid' => $isValid,
                    ':id' => $deckId,
                    ':uid' => $userId,
                ]);
                $pdo->prepare("DELETE FROM deck_cards WHERE deck_id = :did")->execute([':did' => $deckId]);
            } else {
                $ins = $pdo->prepare("
                    INSERT INTO decks (user_id, name, description, cover_card, primary_color, main_count, egg_count, is_valid)
                    VALUES (:uid, :name, :desc, :cover, :color, :mc, :ec, :valid)
                ");
                $ins->execute([
                    ':uid' => $userId,
                    ':name' => $name,
                    ':desc' => $description,
                    ':cover' => $coverCard,
                    ':color' => $primaryColor,
                    ':mc' => $mainCount,
                    ':ec' => $eggCount,
                    ':valid' => $isValid,
                ]);
                $deckId = (int)$pdo->lastInsertId();
            }

            if (!empty($validatedRows)) {
                $insCard = $pdo->prepare("
                    INSERT INTO deck_cards (deck_id, card_number, deck_zone, quantity)
                    VALUES (:did, :cn, :zone, :qty)
                ");
                foreach ($validatedRows as $r) {
                    $insCard->execute([
                        ':did' => $deckId,
                        ':cn' => $r['card_number'],
                        ':zone' => $r['deck_zone'],
                        ':qty' => $r['quantity'],
                    ]);
                }
            }

            $pdo->commit();
        } catch (\Throwable $e) {
            $pdo->rollBack();
            error_log('[Deck Save Error] ' . $e->getMessage());
            return ['ok' => false, 'error' => 'Error al guardar el mazo.'];
        }

        return [
            'ok' => true,
            'deck' => self::getDeck($deckId, $userId),
            'warnings' => $warnings,
        ];
    }

    public static function deleteDeck(int $deckId, int $userId): bool
    {
        $pdo = Database::getConnection();
        $stmt = $pdo->prepare("DELETE FROM decks WHERE id = :id AND user_id = :uid");
        $stmt->execute([':id' => $deckId, ':uid' => $userId]);
        return $stmt->rowCount() > 0;
    }

    public static function cloneDeck(int $deckId, int $userId): array
    {
        $source = self::getDeck($deckId, $userId);
        if (!$source) {
            return ['ok' => false, 'error' => 'Mazo original no encontrado.'];
        }
        $cards = [];
        foreach (array_merge($source['egg_cards'], $source['main_cards']) as $c) {
            $cards[] = ['card_number' => $c['card_number'], 'quantity' => $c['quantity']];
        }
        return self::saveDeck($userId, [
            'name' => mb_substr($source['name'] . ' (Copia)', 0, 80),
            'description' => $source['description'],
            'cover_card' => $source['cover_card'],
            'cards' => $cards,
        ]);
    }

    public static function importDeckText(int $userId, string $name, string $rawText): array
    {
        $rawText = trim($rawText);
        if ($rawText === '') {
            return ['ok' => false, 'error' => 'El texto de importación está vacío.'];
        }

        $counts = [];
        // Soportar también arreglo JSON tipo ["BT1-001", "BT1-010", ...]
        if (str_starts_with($rawText, '[')) {
            $arr = json_decode($rawText, true);
            if (is_array($arr)) {
                foreach ($arr as $item) {
                    if (is_string($item) && preg_match('/^([A-Z0-9]+-\d+)$/i', trim($item), $m)) {
                        $code = strtoupper($m[1]);
                        $counts[$code] = ($counts[$code] ?? 0) + 1;
                    }
                }
            }
        }

        if (empty($counts)) {
            $lines = preg_split('/\r\n|\r|\n/', $rawText) ?: [];
            foreach ($lines as $line) {
                $line = trim($line);
                if ($line === '' || str_starts_with($line, '//') || str_starts_with($line, '#')) {
                    continue;
                }
                // Formato común: "4 BT1-010 Agumon" o "4x BT1-010" o "BT1-010 x4"
                if (preg_match('/^(\d+)\s*[xX]?\s+([A-Za-z0-9]+-\d+)\b/', $line, $m)) {
                    $qty = (int)$m[1];
                    $code = strtoupper($m[2]);
                    $counts[$code] = ($counts[$code] ?? 0) + $qty;
                } elseif (preg_match('/\b([A-Za-z0-9]+-\d+)\b.*?[xX]?(\d+)$/', $line, $m)) {
                    $code = strtoupper($m[1]);
                    $qty = (int)$m[2];
                    $counts[$code] = ($counts[$code] ?? 0) + $qty;
                } elseif (preg_match('/\b([A-Za-z0-9]+-\d+)\b/', $line, $m)) {
                    $code = strtoupper($m[1]);
                    $counts[$code] = ($counts[$code] ?? 0) + 1;
                }
            }
        }

        if (empty($counts)) {
            return ['ok' => false, 'error' => 'No se detectaron códigos de cartas válidos (ejemplo: 4 BT1-010).'];
        }

        // Recortar preventivamente al máximo permitido y a las copias que el jugador posee en su colección
        $pdo = Database::getConnection();
        $codes = array_keys($counts);
        $placeholders = implode(',', array_fill(0, count($codes), '?'));
        $stmt = $pdo->prepare("SELECT card_number, max_copies FROM cards WHERE card_number IN ($placeholders)");
        $stmt->execute($codes);
        $validCodes = [];
        foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $r) {
            $validCodes[$r['card_number']] = (int)$r['max_copies'];
        }

        $ownStmt = $pdo->prepare("SELECT card_number, quantity FROM user_cards WHERE user_id = ? AND card_number IN ($placeholders)");
        $ownStmt->execute(array_merge([$userId], $codes));
        $ownedMap = [];
        foreach ($ownStmt->fetchAll(PDO::FETCH_ASSOC) as $or) {
            $ownedMap[$or['card_number']] = (int)$or['quantity'];
        }

        $cardsPayload = [];
        $skippedMissing = 0;
        foreach ($counts as $code => $qty) {
            if (isset($validCodes[$code])) {
                $owned = $ownedMap[$code] ?? 0;
                $allowed = min($qty, $validCodes[$code], $owned);
                if ($allowed > 0) {
                    $cardsPayload[] = [
                        'card_number' => $code,
                        'quantity' => $allowed,
                    ];
                } else {
                    $skippedMissing++;
                }
            }
        }

        if (empty($cardsPayload)) {
            return [
                'ok' => false,
                'error' => $skippedMissing > 0
                    ? 'No posees ninguna de las cartas de esa lista en tu colección. Adquiérelas primero en la Tienda.'
                    : 'Ninguno de los códigos indicados existe en la base de datos.',
            ];
        }

        $res = self::saveDeck($userId, [
            'name' => $name !== '' ? $name : 'Mazo Importado',
            'cards' => $cardsPayload,
        ]);
        if ($res['ok'] && $skippedMissing > 0) {
            $res['warnings'][] = "Se omitieron {$skippedMissing} carta(s) que aún no posees en tu colección.";
        }
        return $res;
    }

    /**
     * Genera un mazo preconstruido equilibrado de 50 Main + 5 Digi-Eggs usando cartas reales de la BD.
     */
    public static function createStarterDeckForUser(int $userId, string $archetype = 'red_greymon', bool $grantCardsToInventory = true): array
    {
        $pdo = Database::getConnection();
        $presets = [
            'red_greymon' => ['color' => 'Red', 'name' => 'Starter: Furia Carmesí', 'desc' => 'Mazo ofensivo Rojo equilibrado de curva estándar (50 Main + 5 Digi-Eggs).'],
            'blue_garurumon' => ['color' => 'Blue', 'name' => 'Starter: Tormenta Glacial', 'desc' => 'Mazo táctico Azul con presión constante y control de fuentes (50 Main + 5 Digi-Eggs).'],
            'black_blocker' => ['color' => 'Black', 'name' => 'Starter: Muralla Cibernética', 'desc' => 'Mazo defensivo Negro con Blockers y resistencia metálica (50 Main + 5 Digi-Eggs).'],
            'purple_shadow' => ['color' => 'Purple', 'name' => 'Starter: Legión Abisal', 'desc' => 'Mazo Morado agresivo centrado en sinergias con el Trash (50 Main + 5 Digi-Eggs).'],
        ];
        $cfg = $presets[$archetype] ?? $presets['red_greymon'];
        $color = $cfg['color'];

        $cards = [];

        // 1. 5 Digi-Eggs (4 de 1 + 1 de otro)
        $eggStmt = $pdo->prepare("SELECT card_number FROM cards WHERE series = 'Digimon Card Game' AND type = 'Digi-Egg' AND color = :c ORDER BY card_number ASC LIMIT 2");
        $eggStmt->execute([':c' => $color]);
        $eggs = $eggStmt->fetchAll(PDO::FETCH_COLUMN);
        if (isset($eggs[0])) {
            $cards[] = ['card_number' => $eggs[0], 'quantity' => 4];
        }
        if (isset($eggs[1])) {
            $cards[] = ['card_number' => $eggs[1], 'quantity' => 1];
        }

        // 2. Curva equilibrada de Digimon + Tamers + Options para sumar exactamente 50 cartas Main
        $slots = [
            ['type' => 'Digimon', 'level' => 3, 'limit' => 4, 'qty_each' => [4, 4, 4, 2]], // 14 Lv.3
            ['type' => 'Digimon', 'level' => 4, 'limit' => 3, 'qty_each' => [4, 4, 4]],    // 12 Lv.4
            ['type' => 'Digimon', 'level' => 5, 'limit' => 2, 'qty_each' => [4, 4]],       // 8 Lv.5
            ['type' => 'Digimon', 'level' => 6, 'limit' => 2, 'qty_each' => [3, 3]],       // 6 Lv.6
            ['type' => 'Tamer',   'level' => null, 'limit' => 1, 'qty_each' => [4]],       // 4 Tamers
            ['type' => 'Option',  'level' => null, 'limit' => 2, 'qty_each' => [3, 3]],    // 6 Options = 50 total!
        ];

        $usedCodes = [];
        $mainTotal = 0;

        foreach ($slots as $slot) {
            if ($slot['level'] !== null) {
                $q = $pdo->prepare("
                    SELECT card_number FROM cards
                    WHERE series = 'Digimon Card Game' AND type = :t AND color = :c AND level = :lv
                    ORDER BY card_number ASC
                    LIMIT :lim
                ");
                $q->bindValue(':t', $slot['type']);
                $q->bindValue(':c', $color);
                $q->bindValue(':lv', $slot['level'], PDO::PARAM_INT);
                $q->bindValue(':lim', $slot['limit'], PDO::PARAM_INT);
                $q->execute();
            } else {
                $q = $pdo->prepare("
                    SELECT card_number FROM cards
                    WHERE series = 'Digimon Card Game' AND type = :t AND color = :c
                    ORDER BY card_number ASC
                    LIMIT :lim
                ");
                $q->bindValue(':t', $slot['type']);
                $q->bindValue(':c', $color);
                $q->bindValue(':lim', $slot['limit'], PDO::PARAM_INT);
                $q->execute();
            }

            $rows = $q->fetchAll(PDO::FETCH_COLUMN);
            foreach ($rows as $idx => $cn) {
                $qty = $slot['qty_each'][$idx] ?? 2;
                $cards[] = ['card_number' => $cn, 'quantity' => $qty];
                $usedCodes[$cn] = true;
                $mainTotal += $qty;
            }
        }

        // Si faltara alguna carta para llegar exactamente a 50 (por ej. si la sincronización está en curso), rellenar
        if ($mainTotal < 50) {
            $fillStmt = $pdo->prepare("SELECT card_number FROM cards WHERE series = 'Digimon Card Game' AND type NOT IN ('Digi-Egg', 'Token') AND color = :c LIMIT 30");
            $fillStmt->execute([':c' => $color]);
            foreach ($fillStmt->fetchAll(PDO::FETCH_COLUMN) as $cn) {
                if ($mainTotal >= 50) {
                    break;
                }
                if (isset($usedCodes[$cn])) {
                    continue;
                }
                $add = min(4, 50 - $mainTotal);
                $cards[] = ['card_number' => $cn, 'quantity' => $add];
                $usedCodes[$cn] = true;
                $mainTotal += $add;
            }
        }

        if ($grantCardsToInventory && !empty($cards)) {
            $invStmt = $pdo->prepare("
                INSERT INTO user_cards (user_id, card_number, quantity, unlocked_rarity)
                VALUES (:uid, :cn, :qty, 'C')
                ON DUPLICATE KEY UPDATE
                    quantity = GREATEST(quantity, VALUES(quantity))
            ");
            foreach ($cards as $c) {
                $invStmt->execute([
                    ':uid' => $userId,
                    ':cn' => $c['card_number'],
                    ':qty' => (int)$c['quantity'],
                ]);
            }
        }

        return self::saveDeck($userId, [
            'name' => $cfg['name'],
            'description' => $cfg['desc'],
            'cards' => $cards,
        ], !$grantCardsToInventory);
    }
}
