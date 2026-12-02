<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit('Solo ejecutable desde CLI.');
}

require_once dirname(__DIR__) . '/src/Core/Database.php';
require_once dirname(__DIR__) . '/src/Core/Security.php';
require_once dirname(__DIR__) . '/src/Services/CardService.php';

use DigiTCG\Core\Database;
use DigiTCG\Services\CardService;

$config = require dirname(__DIR__) . '/config/config.php';
Database::init($config['db']);
$pdo = Database::getConnection();

$allCardsPath = $config['paths']['all_cards_json'];
if (!is_file($allCardsPath)) {
    fwrite(STDERR, "No se encontró all_cards.json en: $allCardsPath\n");
    exit(1);
}

$masterList = json_decode((string)file_get_contents($allCardsPath), true);
if (!is_array($masterList)) {
    fwrite(STDERR, "all_cards.json inválido.\n");
    exit(1);
}

$masterMap = [];
foreach ($masterList as $entry) {
    $cn = trim((string)($entry['cardnumber'] ?? ''));
    if ($cn !== '') {
        $masterMap[$cn] = trim((string)($entry['name'] ?? $cn));
    }
}
echo "[Sync] Total de cartas únicas en all_cards.json: " . count($masterMap) . "\n";

// Revisar cuáles ya están sincronizadas en DB (permite reanudar si hiciera falta)
$existingSynced = [];
$stmt = $pdo->query("SELECT card_number FROM cards WHERE is_synced = 1");
foreach ($stmt->fetchAll() as $row) {
    $existingSynced[$row['card_number']] = true;
}
echo "[Sync] Ya sincronizadas previamente en DB: " . count($existingSynced) . "\n";

$lastRequestMicro = 0.0;

/**
 * Realiza una consulta GET a digimoncard.io respetando estrictamente 15 req / 10s.
 */
function fetchApi(string $url, float &$lastRequestMicro): array
{
    $minIntervalSec = 0.90; // Máximo ~11 peticiones cada 10s (margen seguro bajo 15/10s)
    $elapsed = microtime(true) - $lastRequestMicro;
    if ($elapsed < $minIntervalSec) {
        usleep((int)(($minIntervalSec - $elapsed) * 1_000_000));
    }

    $attempts = 0;
    while ($attempts < 3) {
        $attempts++;
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_FOLLOWLOCATION => true,
            CURLOPT_ENCODING => '',
            CURLOPT_TIMEOUT => 45,
            CURLOPT_CONNECTTIMEOUT => 15,
            CURLOPT_HEADER => true,
            CURLOPT_USERAGENT => 'DigiTCG-XAMPP-Sync/1.0',
        ]);
        $resp = curl_exec($ch);
        $lastRequestMicro = microtime(true);

        if ($resp === false) {
            $err = curl_error($ch);
            unset($ch);
            echo "  [Warn] Error de red ($err), reintentando en 3s...\n";
            sleep(3);
            continue;
        }

        $httpCode = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $headerSize = (int)curl_getinfo($ch, CURLINFO_HEADER_SIZE);
        unset($ch);

        $headers = substr($resp, 0, $headerSize);
        $body = substr($resp, $headerSize);

        $remaining = 15;
        if (preg_match('/^x-ratelimit-remaining:\s*(\d+)/mi', $headers, $m)) {
            $remaining = (int)$m[1];
        }

        if ($httpCode === 429) {
            echo "  [RateLimit] HTTP 429 recibido, pausando 12s...\n";
            sleep(12);
            continue;
        }

        if ($remaining <= 2) {
            echo "  [RateLimit] Quedan $remaining tokens en ventana, pausando 10.5s preventivamente...\n";
            usleep(10_500_000);
        }

        if ($httpCode === 400 || $httpCode === 404) {
            return [];
        }

        if ($httpCode === 200) {
            $decoded = json_decode($body, true);
            return is_array($decoded) ? $decoded : [];
        }

        echo "  [Warn] HTTP $httpCode inesperado, pausando 2s...\n";
        sleep(2);
    }

    return [];
}

$collected = [];

/**
 * Fusiona datos de una carta asegurando conservar todos sus sets.
 */
function mergeCardRecord(array &$collected, array $card): void
{
    $id = trim((string)($card['id'] ?? ''));
    if ($id === '') {
        return;
    }
    $sets = [];
    if (!empty($card['set_name']) && is_array($card['set_name'])) {
        foreach ($card['set_name'] as $s) {
            $s = trim((string)$s);
            if ($s !== '') {
                $sets[$s] = true;
            }
        }
    }

    if (!isset($collected[$id])) {
        $card['_merged_sets'] = $sets;
        $collected[$id] = $card;
    } else {
        foreach ($sets as $s => $_) {
            $collected[$id]['_merged_sets'][$s] = true;
        }
        // Preferir registro de la serie Digimon Card Game si hubiera colisión
        if (($card['series'] ?? '') === 'Digimon Card Game' && ($collected[$id]['series'] ?? '') !== 'Digimon Card Game') {
            $mergedSets = $collected[$id]['_merged_sets'];
            $collected[$id] = $card;
            $collected[$id]['_merged_sets'] = $mergedSets;
        }
    }
}

// Fase 1: Barrido masivo por color y tipo (consume solo ~8-12 consultas en total)
$needSweep = count($existingSynced) < count($masterMap);
if ($needSweep) {
    $colors = ['Red', 'Blue', 'Yellow', 'Green', 'Black', 'Purple', 'White', 'Colorless'];
    foreach ($colors as $color) {
        $url = 'https://digimoncard.io/api-public/search?series=' . rawurlencode('Digimon Card Game') . '&color=' . rawurlencode($color);
        echo "[Fase 1] Descargando lote Color=$color ... ";
        $batch = fetchApi($url, $lastRequestMicro);
        foreach ($batch as $item) {
            if (is_array($item)) {
                mergeCardRecord($collected, $item);
            }
        }
        echo count($batch) . " registros (Acumulado único: " . count($collected) . ")\n";
    }

    // Revisar si faltan cartas de masterMap tras colores; barrer por tipo si ayuda
    $missingAfterColor = 0;
    foreach ($masterMap as $cn => $_) {
        if (!isset($collected[$cn]) && !isset($existingSynced[$cn])) {
            $missingAfterColor++;
        }
    }

    if ($missingAfterColor > 25) {
        $types = ['Digimon', 'Option', 'Tamer', 'Digi-Egg'];
        foreach ($types as $type) {
            $url = 'https://digimoncard.io/api-public/search?series=' . rawurlencode('Digimon Card Game') . '&type=' . rawurlencode($type);
            echo "[Fase 1b] Descargando lote Type=$type ... ";
            $batch = fetchApi($url, $lastRequestMicro);
            foreach ($batch as $item) {
                if (is_array($item)) {
                    mergeCardRecord($collected, $item);
                }
            }
            echo count($batch) . " registros (Acumulado único: " . count($collected) . ")\n";
        }

        // Incluir series clásicas presentes en all_cards.json en 2 únicas consultas masivas
        foreach (['Digimon Digi-Battle Card Game', 'Digimon Collectible Card Game'] as $legacySeries) {
            $url = 'https://digimoncard.io/api-public/search?series=' . rawurlencode($legacySeries);
            echo "[Fase 1c] Descargando lote Series=$legacySeries ... ";
            $batch = fetchApi($url, $lastRequestMicro);
            foreach ($batch as $item) {
                if (is_array($item)) {
                    mergeCardRecord($collected, $item);
                }
            }
            echo count($batch) . " registros (Acumulado único: " . count($collected) . ")\n";
        }
    }
}

// Fase 2: Reconciliación diferencial contra all_cards.json
$deltaMissing = [];
foreach ($masterMap as $cn => $name) {
    if (!isset($collected[$cn]) && !isset($existingSynced[$cn])) {
        $deltaMissing[$cn] = $name;
    }
}

echo "[Fase 2] Cartas faltantes para consulta puntual: " . count($deltaMissing) . "\n";
$idx = 0;
$totalDelta = count($deltaMissing);
foreach ($deltaMissing as $cn => $fallbackName) {
    $idx++;
    $url = 'https://digimoncard.io/api-public/search?card=' . rawurlencode($cn);
    $res = fetchApi($url, $lastRequestMicro);
    $matched = false;
    foreach ($res as $item) {
        if (is_array($item) && strcasecmp((string)($item['id'] ?? ''), $cn) === 0) {
            $item['id'] = $cn;
            mergeCardRecord($collected, $item);
            $matched = true;
        }
    }
    if (!$matched) {
        // Respaldo limpio desde all_cards.json para cartas anunciadas aún sin ficha detallada
        $collected[$cn] = [
            'id' => $cn,
            'name' => $fallbackName,
            'type' => 'Digimon',
            'rarity' => 'P',
            'series' => 'Digimon Card Game',
            '_merged_sets' => [],
        ];
    }
    if ($idx % 10 === 0 || $idx === $totalDelta) {
        echo "  [Delta] Progreso $idx / $totalDelta ($cn)\n";
    }
}

// Asegurar también que cualquier carta en all_cards.json no omitida esté considerada
foreach ($masterMap as $cn => $fallbackName) {
    if (!isset($collected[$cn]) && !isset($existingSynced[$cn])) {
        $collected[$cn] = [
            'id' => $cn,
            'name' => $fallbackName,
            'type' => 'Digimon',
            'rarity' => 'C',
            'series' => 'Digimon Card Game',
            '_merged_sets' => [],
        ];
    }
}

// Detectar imágenes locales si existieran
$localCardsDir = $config['paths']['local_cards_dir'];
$localImages = [];
if (is_dir($localCardsDir)) {
    foreach (glob($localCardsDir . '/*.webp') ?: [] as $file) {
        $localImages[pathinfo($file, PATHINFO_FILENAME)] = true;
    }
}

// Fase 3: Guardado transaccional optimizado en MySQL (cards, sets, card_sets)
echo "[Fase 3] Guardando " . count($collected) . " cartas y normalizando Sets en MySQL...\n";

function extractSetCode(string $setName): string
{
    if (preg_match('/^([A-Z0-9\-]+)\s*:/i', $setName, $m)) {
        return strtoupper(trim($m[1]));
    }
    if (stripos($setName, 'Promo') !== false || stripos($setName, 'Pack') !== false) {
        return 'PROMO';
    }
    return strtoupper(substr( preg_replace('/[^A-Za-z0-9\-]/', '', $setName), 0, 16 )) ?: 'OTHER';
}

function detectMaxCopies(?string $mainEffect, ?string $altEffect): int
{
    $combined = (($mainEffect ?? '') . ' ' . ($altEffect ?? '')) |> strtolower(...);
    if (str_contains($combined, 'up to 50 copies') || str_contains($combined, 'up to 50 cards with this card number')) {
        return 50;
    }
    return 4;
}

$upsertCardSql = "
INSERT INTO cards (
    card_number, name, type, color, color2, level, play_cost, evolution_cost,
    evolution_color, evolution_level, dp, stage, form, attribute, rarity,
    digi_type, digi_type2, digi_type3, digi_type4, digi_type5, digi_types_search,
    main_effect, source_effect, alt_effect, xros_req, link_requirements, link_dp,
    artist, series, set_prefix, max_copies, has_local_image, is_synced, date_added
) VALUES (
    :card_number, :name, :type, :color, :color2, :level, :play_cost, :evolution_cost,
    :evolution_color, :evolution_level, :dp, :stage, :form, :attribute, :rarity,
    :digi_type, :digi_type2, :digi_type3, :digi_type4, :digi_type5, :digi_types_search,
    :main_effect, :source_effect, :alt_effect, :xros_req, :link_requirements, :link_dp,
    :artist, :series, :set_prefix, :max_copies, :has_local_image, 1, :date_added
) ON DUPLICATE KEY UPDATE
    name = VALUES(name),
    type = VALUES(type),
    color = VALUES(color),
    color2 = VALUES(color2),
    level = VALUES(level),
    play_cost = VALUES(play_cost),
    evolution_cost = VALUES(evolution_cost),
    evolution_color = VALUES(evolution_color),
    evolution_level = VALUES(evolution_level),
    dp = VALUES(dp),
    stage = VALUES(stage),
    form = VALUES(form),
    attribute = VALUES(attribute),
    rarity = VALUES(rarity),
    digi_type = VALUES(digi_type),
    digi_type2 = VALUES(digi_type2),
    digi_type3 = VALUES(digi_type3),
    digi_type4 = VALUES(digi_type4),
    digi_type5 = VALUES(digi_type5),
    digi_types_search = VALUES(digi_types_search),
    main_effect = VALUES(main_effect),
    source_effect = VALUES(source_effect),
    alt_effect = VALUES(alt_effect),
    xros_req = VALUES(xros_req),
    link_requirements = VALUES(link_requirements),
    link_dp = VALUES(link_dp),
    artist = VALUES(artist),
    series = VALUES(series),
    set_prefix = VALUES(set_prefix),
    max_copies = VALUES(max_copies),
    has_local_image = VALUES(has_local_image),
    is_synced = 1,
    date_added = VALUES(date_added)
";

$upsertSetSql = "
INSERT INTO sets (name, code) VALUES (:name, :code)
ON DUPLICATE KEY UPDATE code = VALUES(code)
";

$linkCardSetSql = "
INSERT IGNORE INTO card_sets (card_number, set_id) VALUES (:card_number, :set_id)
";

$stmtCard = $pdo->prepare($upsertCardSql);
$stmtSet = $pdo->prepare($upsertSetSql);
$stmtLink = $pdo->prepare($linkCardSetSql);

// Primero recolectar todos los nombres de sets únicos
$allSetNames = [];
foreach ($collected as $c) {
    foreach (array_keys($c['_merged_sets'] ?? []) as $sName) {
        $allSetNames[$sName] = extractSetCode($sName);
    }
}

$pdo->beginTransaction();
foreach ($allSetNames as $sName => $sCode) {
    $stmtSet->execute([
        ':name' => mb_substr($sName, 0, 160),
        ':code' => mb_substr($sCode, 0, 24),
    ]);
}
$pdo->commit();

$setMap = [];
foreach ($pdo->query("SELECT id, name FROM sets")->fetchAll() as $row) {
    $setMap[$row['name']] = (int)$row['id'];
}

$chunks = array_chunk($collected, 500, true);
$savedCount = 0;
foreach ($chunks as $chunk) {
    $pdo->beginTransaction();
    foreach ($chunk as $id => $c) {
        $cn = mb_substr(trim((string)$id), 0, 24);
        $prefix = strtoupper(explode('-', $cn)[0] ?? '');

        $dt1 = !empty($c['digi_type']) ? trim((string)$c['digi_type']) : null;
        $dt2 = !empty($c['digi_type2']) ? trim((string)$c['digi_type2']) : null;
        $dt3 = !empty($c['digi_type3']) ? trim((string)$c['digi_type3']) : null;
        $dt4 = !empty($c['digi_type4']) ? trim((string)$c['digi_type4']) : null;
        $dt5 = !empty($c['digi_type5']) ? trim((string)$c['digi_type5']) : null;
        $dtSearch = implode(' / ', array_filter([$dt1, $dt2, $dt3, $dt4, $dt5]));

        $mainEff = isset($c['main_effect']) && $c['main_effect'] !== '' ? (string)$c['main_effect'] : null;
        $srcEff = isset($c['source_effect']) && $c['source_effect'] !== '' ? (string)$c['source_effect'] : null;
        $altEff = isset($c['alt_effect']) && $c['alt_effect'] !== '' ? (string)$c['alt_effect'] : null;
        $xrosReq = isset($c['xros_req']) && $c['xros_req'] !== '' ? (string)$c['xros_req'] : null;
        $linkReq = isset($c['link_requirements']) && $c['link_requirements'] !== '' ? (string)$c['link_requirements'] : null;

        $rarity = strtoupper(trim((string)($c['rarity'] ?? 'C')));
        if ($rarity === '') {
            $rarity = 'C';
        }

        $stmtCard->execute([
            ':card_number' => $cn,
            ':name' => mb_substr(trim((string)($c['name'] ?? $cn)), 0, 160),
            ':type' => mb_substr(trim((string)($c['type'] ?? 'Digimon')), 0, 24) ?: 'Digimon',
            ':color' => !empty($c['color']) ? mb_substr(trim((string)$c['color']), 0, 24) : null,
            ':color2' => !empty($c['color2']) ? mb_substr(trim((string)$c['color2']), 0, 24) : null,
            ':level' => isset($c['level']) && $c['level'] !== null && $c['level'] !== '' ? max(0, (int)$c['level']) : null,
            ':play_cost' => isset($c['play_cost']) && $c['play_cost'] !== null && $c['play_cost'] !== '' ? max(0, (int)$c['play_cost']) : null,
            ':evolution_cost' => isset($c['evolution_cost']) && $c['evolution_cost'] !== null && $c['evolution_cost'] !== '' ? max(0, (int)$c['evolution_cost']) : null,
            ':evolution_color' => !empty($c['evolution_color']) ? mb_substr(trim((string)$c['evolution_color']), 0, 24) : null,
            ':evolution_level' => isset($c['evolution_level']) && $c['evolution_level'] !== null && $c['evolution_level'] !== '' ? max(0, (int)$c['evolution_level']) : null,
            ':dp' => isset($c['dp']) && $c['dp'] !== null && $c['dp'] !== '' ? max(0, (int)$c['dp']) : null,
            ':stage' => !empty($c['stage']) ? mb_substr(trim((string)$c['stage']), 0, 40) : null,
            ':form' => !empty($c['form']) ? mb_substr(trim((string)$c['form']), 0, 40) : null,
            ':attribute' => !empty($c['attribute']) ? mb_substr(trim((string)$c['attribute']), 0, 40) : null,
            ':rarity' => mb_substr($rarity, 0, 16),
            ':digi_type' => $dt1 ? mb_substr($dt1, 0, 60) : null,
            ':digi_type2' => $dt2 ? mb_substr($dt2, 0, 60) : null,
            ':digi_type3' => $dt3 ? mb_substr($dt3, 0, 60) : null,
            ':digi_type4' => $dt4 ? mb_substr($dt4, 0, 60) : null,
            ':digi_type5' => $dt5 ? mb_substr($dt5, 0, 60) : null,
            ':digi_types_search' => mb_substr($dtSearch, 0, 320),
            ':main_effect' => $mainEff,
            ':source_effect' => $srcEff,
            ':alt_effect' => $altEff,
            ':xros_req' => $xrosReq,
            ':link_requirements' => $linkReq,
            ':link_dp' => isset($c['link_dp']) && $c['link_dp'] !== null && $c['link_dp'] !== '' ? (int)$c['link_dp'] : null,
            ':artist' => !empty($c['artist']) ? mb_substr(trim((string)$c['artist']), 0, 100) : null,
            ':series' => mb_substr(trim((string)($c['series'] ?? 'Digimon Card Game')), 0, 60),
            ':set_prefix' => mb_substr($prefix, 0, 16),
            ':max_copies' => detectMaxCopies($mainEff, $altEff),
            ':has_local_image' => isset($localImages[$cn]) ? 1 : 0,
            ':date_added' => !empty($c['date_added']) ? mb_substr(trim((string)$c['date_added']), 0, 32) : null,
        ]);

        foreach (array_keys($c['_merged_sets'] ?? []) as $sName) {
            $shortName = mb_substr($sName, 0, 160);
            if (isset($setMap[$shortName])) {
                $stmtLink->execute([
                    ':card_number' => $cn,
                    ':set_id' => $setMap[$shortName],
                ]);
            }
        }
        $savedCount++;
    }
    $pdo->commit();
    echo "  [MySQL] Guardadas $savedCount / " . count($collected) . " cartas...\n";
}

// Sincronizar también los 19 Tokens Oficiales en la biblioteca
CardService::syncOfficialTokens($pdo);

// Actualizar conteo de cartas por set
$pdo->exec("
    UPDATE sets s
    SET s.card_count = (
        SELECT COUNT(*) FROM card_sets cs WHERE cs.set_id = s.id
    )
");

$totalInDb = (int)$pdo->query("SELECT COUNT(*) FROM cards")->fetchColumn();
$totalSetsInDb = (int)$pdo->query("SELECT COUNT(*) FROM sets WHERE card_count > 0")->fetchColumn();
$total50Copies = (int)$pdo->query("SELECT COUNT(*) FROM cards WHERE max_copies = 50")->fetchColumn();

echo "\n[ÉXITO] Sincronización completada.\n";
echo "  -> Total cartas en MySQL: $totalInDb\n";
echo "  -> Total sets activos en MySQL: $totalSetsInDb\n";
echo "  -> Cartas especiales de hasta 50 copias detectadas: $total50Copies\n";
