<?php
declare(strict_types=1);

namespace DigiTCG\Services;

use DigiTCG\Core\Database;
use DigiTCG\Core\Security;
use PDO;

final class CardService
{
    public static function getOfficialTokensCatalog(): array
    {
        $defs = [
            1 => [
                'file' => '01-Token.png',
                'name' => 'Token Card',
                'color' => 'White',
                'level' => null,
                'play_cost' => 0,
                'dp' => 3000,
                'stage' => 'Token',
                'attribute' => 'Unknown',
                'digi_type' => 'Token',
                'aliases' => 'Ficha Generica Token',
                'effect' => "■ Las cartas Token no pueden ponerse en el Main Deck ni en el Digi-Egg Deck.\n■ No se pueden apilar cartas con Tokens (no digievolucionan ni tienen fuentes debajo).\n■ Los Tokens no pueden recibir Link.\n■ Cuando un Token sale del campo, se elimina del juego.",
            ],
            2 => [
                'file' => '02-Diaboromon.png',
                'name' => 'Diaboromon (Token)',
                'color' => 'White',
                'level' => 6,
                'play_cost' => 14,
                'dp' => 3000,
                'stage' => 'Mega',
                'attribute' => 'Unknown',
                'digi_type' => 'Unidentified',
                'aliases' => 'Diaboromon Token 02',
                'effect' => "■ Esta carta se usa como un Token [Diaboromon] (White · Lv.6 · Coste 14 · 3000 DP · Mega / Unknown / Unidentified).\n■ Se elimina del juego al salir del campo.",
            ],
            3 => [
                'file' => '03-Amon_of_Crimson_Flame.png',
                'name' => 'Amon of Crimson Flame',
                'color' => 'Red',
                'level' => null,
                'play_cost' => null,
                'dp' => 6000,
                'stage' => 'Token',
                'attribute' => null,
                'digi_type' => 'Token',
                'aliases' => 'Amon Token Llama Carmesi 03',
                'effect' => "＜Rush＞ (Este Digimon puede atacar en el mismo turno en que entra en juego.)\n■ Esta carta se usa como un Token [Amon of Crimson Flame].",
            ],
            4 => [
                'file' => '04-Umon_of_Blue_Thunder.png',
                'name' => 'Umon of Blue Thunder',
                'color' => 'Yellow',
                'level' => null,
                'play_cost' => null,
                'dp' => 6000,
                'stage' => 'Token',
                'attribute' => null,
                'digi_type' => 'Token',
                'aliases' => 'Umon Token Trueno Azul 04',
                'effect' => "＜Blocker＞ (Este Digimon puede bloquear ataques rivales en el paso de Bloqueo.)\n■ Esta carta se usa como un Token [Umon of Blue Thunder].",
            ],
            5 => [
                'file' => '05-Gyuukimon.png',
                'name' => 'Gyuukimon (Token)',
                'color' => 'Purple',
                'level' => 5,
                'play_cost' => 7,
                'dp' => 3000,
                'stage' => 'Ultimate',
                'attribute' => 'Virus',
                'digi_type' => 'Dark Animal',
                'aliases' => 'Gyuukimon Token 05',
                'effect' => "■ Esta carta se usa como un Token [Gyuukimon] (Purple · Lv.5 · Coste 7 · 3000 DP · Ultimate / Virus / Dark Animal).",
            ],
            6 => [
                'file' => '06-Fujitsumon.png',
                'name' => 'Fujitsumon',
                'color' => 'Purple',
                'level' => null,
                'play_cost' => null,
                'dp' => 3000,
                'stage' => 'Token',
                'attribute' => null,
                'digi_type' => 'Token',
                'aliases' => 'Fujitsumon Token 06',
                'effect' => "[All Turns] Este Digimon no puede activarse (unsuspend).\n[On Deletion] Envía al Trash 1 carta de tu mano.\n■ Esta carta se usa como un Token [Fujitsumon].",
            ],
            7 => [
                'file' => '07-KoHagurumon.png',
                'name' => 'KoHagurumon',
                'color' => 'Black',
                'level' => null,
                'play_cost' => null,
                'dp' => 1000,
                'stage' => 'Token',
                'attribute' => null,
                'digi_type' => 'Token',
                'aliases' => 'KoHagurumon Hagurumon Token 07',
                'effect' => "＜Blocker＞ (Este Digimon puede bloquear en el paso de Bloqueo.)\n＜Decoy (Black)＞ (Cuando un efecto rival eliminaría otro de tus Digimon Negros, eliminando este Digimon evitas esa eliminación.)\n[Your Turn] Este Digimon no puede atacar.\n■ Esta carta se usa como un Token [KoHagurumon].",
            ],
            8 => [
                'file' => '08-Familiar.png',
                'name' => 'Familiar',
                'color' => 'Yellow',
                'level' => null,
                'play_cost' => null,
                'dp' => 3000,
                'stage' => 'Token',
                'attribute' => null,
                'digi_type' => 'Token',
                'aliases' => 'Familiar Cendrillmon Token 08',
                'effect' => "[On Deletion] 1 Digimon de tu rival recibe -3000 DP por el turno.\n■ Esta carta se usa como un Token [Familiar].",
            ],
            9 => [
                'file' => '09-Volee_&_Zerdrucken.png',
                'name' => 'Volée & Zerdrücken',
                'color' => 'Purple',
                'level' => 4,
                'play_cost' => null,
                'dp' => 5000,
                'stage' => 'Token',
                'attribute' => null,
                'digi_type' => 'Token',
                'aliases' => 'Volee & Zerdrucken Volee Zerdrucken Token 09',
                'effect' => "＜Blocker＞ (Este Digimon puede bloquear en el paso de Bloqueo.)\n＜Retaliation＞ (Cuando solo este Digimon es eliminado en batalla, elimina al Digimon contra el que batalló.)\n■ Esta carta se usa como un Token [Volée & Zerdrücken].",
            ],
            10 => [
                'file' => '10-Pipe_Fox.png',
                'name' => 'Pipe Fox',
                'color' => 'Yellow',
                'level' => null,
                'play_cost' => null,
                'dp' => 6000,
                'stage' => 'Token',
                'attribute' => null,
                'digi_type' => 'Token',
                'aliases' => 'Pipe Fox Kudamon Sakuyamon Token 10',
                'effect' => "＜Blocker＞ (Este Digimon puede bloquear en el paso de Bloqueo.)\n■ Esta carta se usa como un Token [Pipe Fox].",
            ],
            11 => [
                'file' => '11-WarGrowlmon.png',
                'name' => 'WarGrowlmon (Token)',
                'color' => 'Red',
                'level' => null,
                'play_cost' => null,
                'dp' => 6000,
                'stage' => 'Token',
                'attribute' => null,
                'digi_type' => 'Token',
                'aliases' => 'WarGrowlmon MegaloGrowmon Token 11',
                'effect' => "■ Esta carta se usa como un Token [WarGrowlmon] (Red · 6000 DP).",
            ],
            12 => [
                'file' => '12-Taomon.png',
                'name' => 'Taomon (Token)',
                'color' => 'Yellow',
                'level' => null,
                'play_cost' => null,
                'dp' => 6000,
                'stage' => 'Token',
                'attribute' => null,
                'digi_type' => 'Token',
                'aliases' => 'Taomon Token 12',
                'effect' => "■ Esta carta se usa como un Token [Taomon] (Yellow · 6000 DP).",
            ],
            13 => [
                'file' => '13-Rapidmon.png',
                'name' => 'Rapidmon (Token)',
                'color' => 'Green',
                'level' => null,
                'play_cost' => null,
                'dp' => 6000,
                'stage' => 'Token',
                'attribute' => null,
                'digi_type' => 'Token',
                'aliases' => 'Rapidmon Token 13',
                'effect' => "■ Esta carta se usa como un Token [Rapidmon] (Green · 6000 DP).",
            ],
            14 => [
                'file' => '14-Uka_no_Mitama.png',
                'name' => 'Uka no Mitama',
                'color' => 'Yellow',
                'level' => null,
                'play_cost' => null,
                'dp' => 9000,
                'stage' => 'Token',
                'attribute' => null,
                'digi_type' => 'Token',
                'aliases' => 'Uka no Mitama Sakuyamon Token 14',
                'effect' => "＜Rush＞ (Este Digimon puede atacar en el mismo turno en que entra en juego.)\n■ Esta carta se usa como un Token [Uka no Mitama].",
            ],
            15 => [
                'file' => '15-Atho_Rene_&_Por.png',
                'name' => 'Atho, René & Por',
                'color' => 'White',
                'level' => null,
                'play_cost' => null,
                'dp' => 6000,
                'stage' => 'Token',
                'attribute' => null,
                'digi_type' => 'Token',
                'aliases' => 'Atho Rene & Por Jesmon Token 15',
                'effect' => "＜Reboot＞ (También se activa en la Unsuspend Phase del rival.)\n＜Blocker＞ (Puede bloquear en el paso de Bloqueo.)\n＜Decoy (Red/Black)＞ (Cuando un efecto rival eliminaría otro de tus Digimon Rojos o Negros, eliminando este Digimon evitas esa eliminación.)\n■ Esta carta se usa como un Token [Atho, René & Por].",
            ],
            16 => [
                'file' => '16-Petrification.png',
                'name' => 'Petrification',
                'color' => 'White',
                'level' => null,
                'play_cost' => null,
                'dp' => 3000,
                'stage' => 'Token',
                'attribute' => null,
                'digi_type' => 'Token',
                'aliases' => 'Petrification Petrificacion Token 16',
                'effect' => "[Your Turn] Este Digimon no puede suspenderse.\n[On Deletion] Envía al Trash la carta superior de tu Seguridad.\n■ Esta carta se usa como un Token [Petrification].",
            ],
            17 => [
                'file' => '17-Hinukamuy.png',
                'name' => 'Hinukamuy',
                'color' => 'White',
                'level' => null,
                'play_cost' => null,
                'dp' => 6000,
                'stage' => 'Token',
                'attribute' => null,
                'digi_type' => 'Token',
                'aliases' => 'Hinukamuy Gankoomon Token 17',
                'effect' => "＜Alliance＞ (Al atacar, suspendiendo 1 de tus otros Digimon, gana ＜Security A. +1＞ y el DP del Digimon suspendido por el ataque.)\n＜Reboot＞ (También se activa en la Unsuspend Phase del rival.)\n＜Blocker＞ (Puede bloquear en el paso de Bloqueo.)\n■ Esta carta se usa como un Token [Hinukamuy].",
            ],
            18 => [
                'file' => '18-Kotenken.png',
                'name' => 'Kotenken',
                'color' => 'Black',
                'level' => null,
                'play_cost' => null,
                'dp' => 9000,
                'stage' => 'Token',
                'attribute' => null,
                'digi_type' => 'Token',
                'aliases' => 'Kotenken Token 18',
                'effect' => "＜Blocker＞ (Este Digimon puede bloquear en el paso de Bloqueo.)\n■ Esta carta se usa como un Token [Kotenken].",
            ],
            19 => [
                'file' => '19-Paishu.png',
                'name' => 'Paishu',
                'color' => 'Yellow',
                'level' => null,
                'play_cost' => null,
                'dp' => 6000,
                'stage' => 'Token',
                'attribute' => null,
                'digi_type' => 'Token',
                'aliases' => 'Paishu Guard Token 19',
                'effect' => "＜Blocker＞ (Este Digimon puede bloquear en el paso de Bloqueo.)\n＜Guard＞ (Cuando cualquiera de tus otros Digimon saldría del Battle Area por efectos rivales, eliminando este Digimon evitas que salgan.)\n■ Esta carta se usa como un Token [Paishu].",
            ],
        ];

        // Detectar dinámicamente cualquier otro token adicional colocado en assets/cards/tokens/
        $tokensDir = $GLOBALS['DIGITCG_CONFIG']['paths']['tokens_dir'] ?? (dirname(__DIR__, 2) . '/assets/cards/tokens');
        if (is_dir($tokensDir)) {
            $knownFiles = [];
            foreach ($defs as $d) {
                $knownFiles[strtolower($d['file'])] = true;
            }
            foreach (scandir($tokensDir) ?: [] as $f) {
                if ($f === '.' || $f === '..' || !preg_match('/^(\d+)-(.+)\.(png|webp|jpg)$/i', $f, $m)) {
                    continue;
                }
                if (isset($knownFiles[strtolower($f)])) {
                    continue;
                }
                $num = (int)$m[1];
                $cleanName = str_replace('_', ' ', $m[2]);
                $defs[$num] = [
                    'file' => $f,
                    'name' => $cleanName,
                    'color' => 'White',
                    'level' => null,
                    'play_cost' => null,
                    'dp' => 3000,
                    'stage' => 'Token',
                    'attribute' => null,
                    'digi_type' => 'Token',
                    'aliases' => $cleanName . ' Token ' . $num,
                    'effect' => "■ Carta oficial de Token [{$cleanName}]. Se elimina del juego al salir del campo.",
                ];
            }
        }

        ksort($defs);
        $out = [];
        foreach ($defs as $num => $d) {
            $code = sprintf('TOKEN-%02d', $num);
            $relImg = 'assets/cards/tokens/' . rawurlencode($d['file']);
            $out[$code] = [
                'card_number' => $code,
                'token_number' => $num,
                'file' => $d['file'],
                'name' => $d['name'],
                'type' => 'Token',
                'color' => $d['color'],
                'color2' => null,
                'level' => $d['level'],
                'play_cost' => $d['play_cost'],
                'evolution_cost' => null,
                'dp' => $d['dp'],
                'stage' => $d['stage'],
                'attribute' => $d['attribute'],
                'rarity' => 'P',
                'digi_type' => $d['digi_type'],
                'digi_types' => array_values(array_filter([$d['digi_type'], 'Token'])),
                'aliases' => $d['aliases'],
                'main_effect' => $d['effect'],
                'source_effect' => null,
                'set_prefix' => 'TOKEN',
                'max_copies' => 0,
                'is_token' => true,
                'custom_image_path' => 'assets/cards/tokens/' . $d['file'],
                'image_url' => $relImg,
            ];
        }
        return $out;
    }

    public static function syncOfficialTokens(PDO $pdo): void
    {
        $tokens = self::getOfficialTokensCatalog();
        if (empty($tokens)) {
            return;
        }

        $pdo->prepare("
            INSERT INTO sets (name, code, card_count)
            VALUES ('Tokens Oficiales', 'TOKEN', :cnt)
            ON DUPLICATE KEY UPDATE code = 'TOKEN', card_count = VALUES(card_count)
        ")->execute([':cnt' => count($tokens)]);

        $setStmt = $pdo->prepare("SELECT id FROM sets WHERE name = 'Tokens Oficiales' LIMIT 1");
        $setStmt->execute();
        $setId = (int)$setStmt->fetchColumn();

        $upsert = $pdo->prepare("
            INSERT INTO cards (
                card_number, name, type, color, level, play_cost, dp, stage, attribute,
                rarity, digi_type, digi_types_search, main_effect, series, set_prefix,
                max_copies, has_local_image, custom_image_path, is_synced
            ) VALUES (
                :cn, :name, 'Token', :color, :lv, :pc, :dp, :stage, :attr,
                'P', :dt, :dts, :eff, 'Digimon Card Game', 'TOKEN',
                0, 1, :img, 1
            ) ON DUPLICATE KEY UPDATE
                name = VALUES(name),
                type = 'Token',
                color = VALUES(color),
                level = VALUES(level),
                play_cost = VALUES(play_cost),
                dp = VALUES(dp),
                stage = VALUES(stage),
                attribute = VALUES(attribute),
                digi_type = VALUES(digi_type),
                digi_types_search = VALUES(digi_types_search),
                main_effect = VALUES(main_effect),
                set_prefix = 'TOKEN',
                max_copies = 0,
                has_local_image = 1,
                custom_image_path = VALUES(custom_image_path),
                is_synced = 1
        ");

        $link = $pdo->prepare("INSERT IGNORE INTO card_sets (card_number, set_id) VALUES (:cn, :sid)");

        foreach ($tokens as $code => $t) {
            $upsert->execute([
                ':cn' => $code,
                ':name' => $t['name'],
                ':color' => $t['color'],
                ':lv' => $t['level'],
                ':pc' => $t['play_cost'],
                ':dp' => $t['dp'],
                ':stage' => $t['stage'],
                ':attr' => $t['attribute'],
                ':dt' => $t['digi_type'],
                ':dts' => trim($t['digi_type'] . ' / ' . $t['aliases']),
                ':eff' => $t['main_effect'],
                ':img' => $t['custom_image_path'],
            ]);
            if ($setId > 0) {
                $link->execute([':cn' => $code, ':sid' => $setId]);
            }
        }
    }

    private static bool $tokensVerified = false;

    private static function ensureTokensReady(PDO $pdo): void
    {
        if (self::$tokensVerified) {
            return;
        }
        self::$tokensVerified = true;
        try {
            $cnt = (int)$pdo->query("SELECT COUNT(*) FROM cards WHERE set_prefix = 'TOKEN'")->fetchColumn();
            if ($cnt < 19) {
                self::syncOfficialTokens($pdo);
            }
        } catch (\Throwable $e) {
            error_log('[Token AutoSync] ' . $e->getMessage());
        }
    }

    public static function formatCardForClient(array $row): array
    {
        $cn = (string)$row['card_number'];
        $hasLocal = ((int)($row['has_local_image'] ?? 0)) === 1;
        $customImg = trim((string)($row['custom_image_path'] ?? ''));
        if ($customImg !== '') {
            $parts = explode('/', str_replace('\\', '/', $customImg));
            $encodedParts = array_map('rawurlencode', $parts);
            $imageUrl = implode('/', $encodedParts);
        } elseif ($hasLocal) {
            $imageUrl = 'assets/cards/' . rawurlencode($cn) . '.webp';
        } else {
            $imageUrl = 'https://images.digimoncard.io/images/cards/' . rawurlencode($cn) . '.webp';
        }

        return [
            'card_number' => $cn,
            'name' => $row['name'],
            'type' => $row['type'],
            'color' => $row['color'],
            'color2' => $row['color2'],
            'level' => $row['level'] !== null ? (int)$row['level'] : null,
            'play_cost' => $row['play_cost'] !== null ? (int)$row['play_cost'] : null,
            'evolution_cost' => $row['evolution_cost'] !== null ? (int)$row['evolution_cost'] : null,
            'evolution_color' => $row['evolution_color'],
            'evolution_level' => $row['evolution_level'] !== null ? (int)$row['evolution_level'] : null,
            'dp' => $row['dp'] !== null ? (int)$row['dp'] : null,
            'stage' => $row['stage'],
            'form' => $row['form'],
            'attribute' => $row['attribute'],
            'rarity' => $row['rarity'] ?: 'C',
            'digi_types' => array_values(array_filter([
                $row['digi_type'] ?? null,
                $row['digi_type2'] ?? null,
                $row['digi_type3'] ?? null,
                $row['digi_type4'] ?? null,
                $row['digi_type5'] ?? null,
            ])),
            'main_effect' => $row['main_effect'],
            'source_effect' => $row['source_effect'],
            'alt_effect' => $row['alt_effect'],
            'xros_req' => $row['xros_req'],
            'link_requirements' => $row['link_requirements'],
            'link_dp' => $row['link_dp'] !== null ? (int)$row['link_dp'] : null,
            'artist' => $row['artist'],
            'set_prefix' => $row['set_prefix'],
            'max_copies' => (int)($row['max_copies'] ?? 4),
            'is_token' => ($row['type'] === 'Token' || ($row['set_prefix'] ?? '') === 'TOKEN'),
            'has_local_image' => $hasLocal || $customImg !== '',
            'image_url' => $imageUrl,
        ];
    }

    public static function search(array $filters, int $viewerUserId = 0): array
    {
        $pdo = Database::getConnection();
        self::ensureTokensReady($pdo);

        $includeOwnership = !empty($filters['include_ownership']) && $viewerUserId > 0;
        $where = ['1=1'];
        $params = [];
        $joinSet = '';
        $joinOwn = '';

        if (!empty($filters['exclude_tokens'])) {
            $where[] = "c.type <> 'Token'";
        }

        if ($includeOwnership && !empty($filters['ownership'])) {
            $ownMode = (string)$filters['ownership'];
            $joinOwn = "LEFT JOIN user_cards uco ON uco.card_number = c.card_number AND uco.user_id = :own_uid";
            $params[':own_uid'] = $viewerUserId;
            if ($ownMode === 'owned') {
                $where[] = "COALESCE(uco.quantity, 0) > 0";
            } elseif ($ownMode === 'missing') {
                $where[] = "COALESCE(uco.quantity, 0) = 0";
            }
        }

        $q = Security::cleanString($filters['q'] ?? '', 100);
        if ($q !== '') {
            $like = '%' . str_replace(['%', '_'], ['\\%', '\\_'], $q) . '%';
            $where[] = "(c.card_number LIKE :q_code OR c.name LIKE :q_name OR c.digi_types_search LIKE :q_dt OR c.main_effect LIKE :q_me OR c.source_effect LIKE :q_se OR c.alt_effect LIKE :q_ae)";
            $params[':q_code'] = $like;
            $params[':q_name'] = $like;
            $params[':q_dt'] = $like;
            $params[':q_me'] = $like;
            $params[':q_se'] = $like;
            $params[':q_ae'] = $like;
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
            $where[] = "(c.color = :color1 OR c.color2 = :color2)";
            $params[':color1'] = $color;
            $params[':color2'] = $color;
        }

        $evoColor = Security::cleanString($filters['evolution_color'] ?? '', 24);
        if ($evoColor !== '') {
            $where[] = "c.evolution_color = :evo_color";
            $params[':evo_color'] = $evoColor;
        }

        $series = Security::cleanString($filters['series'] ?? '', 60);
        if ($series !== '') {
            $where[] = "c.series = :series";
            $params[':series'] = $series;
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
            $where[] = "(c.stage = :stage1 OR c.form = :stage2)";
            $params[':stage1'] = $stage;
            $params[':stage2'] = $stage;
        }

        $attribute = Security::cleanString($filters['attribute'] ?? '', 40);
        if ($attribute !== '') {
            $where[] = "c.attribute = :attribute";
            $params[':attribute'] = $attribute;
        }

        $digiType = Security::cleanString($filters['digi_type'] ?? '', 60);
        if ($digiType !== '') {
            $where[] = "c.digi_types_search LIKE :digi_type";
            $params[':digi_type'] = '%' . str_replace(['%', '_'], ['\\%', '\\_'], $digiType) . '%';
        }

        $rarity = Security::cleanString($filters['rarity'] ?? '', 16);
        if ($rarity !== '') {
            $where[] = "c.rarity = :rarity";
            $params[':rarity'] = strtoupper($rarity);
        }

        if (isset($filters['cost_min']) && $filters['cost_min'] !== '') {
            $where[] = "c.play_cost >= :cost_min";
            $params[':cost_min'] = (int)$filters['cost_min'];
        }
        if (isset($filters['cost_max']) && $filters['cost_max'] !== '') {
            $where[] = "c.play_cost <= :cost_max";
            $params[':cost_max'] = (int)$filters['cost_max'];
        }

        if (isset($filters['evocost_min']) && $filters['evocost_min'] !== '') {
            $where[] = "c.evolution_cost >= :evocost_min";
            $params[':evocost_min'] = (int)$filters['evocost_min'];
        }
        if (isset($filters['evocost_max']) && $filters['evocost_max'] !== '') {
            $where[] = "c.evolution_cost <= :evocost_max";
            $params[':evocost_max'] = (int)$filters['evocost_max'];
        }

        if (isset($filters['dp_min']) && $filters['dp_min'] !== '') {
            $where[] = "c.dp >= :dp_min";
            $params[':dp_min'] = (int)$filters['dp_min'];
        }
        if (isset($filters['dp_max']) && $filters['dp_max'] !== '') {
            $where[] = "c.dp <= :dp_max";
            $params[':dp_max'] = (int)$filters['dp_max'];
        }

        // Filtro rápido para el editor de decks (zona main vs egg)
        $deckZoneFilter = Security::cleanString($filters['deck_zone'] ?? '', 10);
        if ($deckZoneFilter === 'egg') {
            $where[] = "c.type = 'Digi-Egg'";
        } elseif ($deckZoneFilter === 'main') {
            $where[] = "c.type NOT IN ('Digi-Egg', 'Token')";
        }

        $whereSql = implode(' AND ', $where);

        $allowedSort = [
            'card_number' => 'c.card_number',
            'name' => 'c.name',
            'play_cost' => 'ISNULL(c.play_cost), c.play_cost',
            'level' => 'ISNULL(c.level), c.level',
            'dp' => 'ISNULL(c.dp), c.dp',
            'rarity' => 'c.rarity',
        ];
        $sortKey = (string)($filters['sort'] ?? 'card_number');
        $sortExpr = $allowedSort[$sortKey] ?? 'c.card_number';
        $sortDir = strtoupper((string)($filters['dir'] ?? 'ASC')) === 'DESC' ? 'DESC' : 'ASC';
        if ($sortKey === 'play_cost' || $sortKey === 'level' || $sortKey === 'dp') {
            $col = 'c.' . $sortKey;
            $orderSql = "($col IS NULL) ASC, $col $sortDir, c.card_number ASC";
        } else {
            $orderSql = "$sortExpr $sortDir, c.card_number ASC";
        }

        $page = max(1, (int)($filters['page'] ?? 1));
        $perPage = max(12, min(60, (int)($filters['per_page'] ?? 36)));
        $offset = ($page - 1) * $perPage;

        $countStmt = $pdo->prepare("SELECT COUNT(*) FROM cards c $joinSet $joinOwn WHERE $whereSql");
        foreach ($params as $k => $v) {
            $countStmt->bindValue($k, $v);
        }
        $countStmt->execute();
        $total = (int)$countStmt->fetchColumn();

        $sql = "
            SELECT c.*
            FROM cards c
            $joinSet
            $joinOwn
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

        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
        $ownMap = [];
        if ($includeOwnership && !empty($rows)) {
            $pageCodes = array_column($rows, 'card_number');
            $ph = implode(',', array_fill(0, count($pageCodes), '?'));
            $oStmt = $pdo->prepare("
                SELECT card_number, quantity, unlocked_rarity
                FROM user_cards
                WHERE user_id = ? AND card_number IN ($ph)
            ");
            $oStmt->execute(array_merge([$viewerUserId], $pageCodes));
            foreach ($oStmt->fetchAll(PDO::FETCH_ASSOC) as $or) {
                $ownMap[(string)$or['card_number']] = [
                    'quantity' => (int)$or['quantity'],
                    'unlocked_rarity' => (string)$or['unlocked_rarity'],
                ];
            }
        }

        $cards = [];
        foreach ($rows as $row) {
            $formatted = self::formatCardForClient($row);
            if ($includeOwnership) {
                $cn = $formatted['card_number'];
                $catTier = ShopService::normalizeCatalogTier($formatted['rarity']);
                $ownInfo = $ownMap[$cn] ?? null;
                $ownedQty = $ownInfo ? $ownInfo['quantity'] : 0;
                $formatted['catalog_rarity'] = $formatted['rarity'];
                $formatted['catalog_tier'] = $catTier;
                $formatted['owned_qty'] = $ownedQty;
                $formatted['rarity'] = ($ownedQty > 0 && $ownInfo) ? ($ownInfo['unlocked_rarity'] ?: 'C') : 'C';
                $formatted['buy_base_price'] = ShopService::calculateSinglePrice($catTier, 'C');
            }
            $cards[] = $formatted;
        }

        return [
            'cards' => $cards,
            'pagination' => [
                'page' => $page,
                'per_page' => $perPage,
                'total' => $total,
                'total_pages' => max(1, (int)ceil($total / $perPage)),
            ],
        ];
    }

    public static function getCardDetail(string $cardNumber): ?array
    {
        $pdo = Database::getConnection();
        $cn = Security::cleanString($cardNumber, 24);
        $stmt = $pdo->prepare("SELECT * FROM cards WHERE card_number = :cn LIMIT 1");
        $stmt->execute([':cn' => $cn]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        if (!$row) {
            return null;
        }

        $card = self::formatCardForClient($row);

        $sStmt = $pdo->prepare("
            SELECT s.id, s.name, s.code
            FROM sets s
            INNER JOIN card_sets cs ON cs.set_id = s.id
            WHERE cs.card_number = :cn
            ORDER BY s.name ASC
        ");
        $sStmt->execute([':cn' => $cn]);
        $card['sets'] = $sStmt->fetchAll(PDO::FETCH_ASSOC);

        return $card;
    }

    public static function getCardsMap(array $cardNumbers): array
    {
        if (empty($cardNumbers)) {
            return [];
        }
        $unique = array_values(array_unique(array_filter(array_map('strval', $cardNumbers))));
        if (empty($unique)) {
            return [];
        }
        $pdo = Database::getConnection();
        $placeholders = implode(',', array_fill(0, count($unique), '?'));
        $stmt = $pdo->prepare("SELECT * FROM cards WHERE card_number IN ($placeholders)");
        $stmt->execute($unique);
        $map = [];
        foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $map[$row['card_number']] = self::formatCardForClient($row);
        }
        return $map;
    }

    public static function getFilterMetadata(): array
    {
        $pdo = Database::getConnection();
        self::ensureTokensReady($pdo);

        $sets = $pdo->query("
            SELECT id, name, code, card_count
            FROM sets
            WHERE card_count > 0
            ORDER BY name ASC
        ")->fetchAll(PDO::FETCH_ASSOC);

        $prefixes = $pdo->query("
            SELECT set_prefix, COUNT(*) AS cnt
            FROM cards
            WHERE set_prefix <> ''
            GROUP BY set_prefix
            ORDER BY set_prefix ASC
        ")->fetchAll(PDO::FETCH_ASSOC);

        $colors = $pdo->query("
            SELECT DISTINCT color FROM cards WHERE color IS NOT NULL AND color <> '' ORDER BY color ASC
        ")->fetchAll(PDO::FETCH_COLUMN);

        $types = $pdo->query("
            SELECT DISTINCT type FROM cards WHERE type IS NOT NULL AND type <> '' ORDER BY type ASC
        ")->fetchAll(PDO::FETCH_COLUMN);

        $rarities = $pdo->query("
            SELECT DISTINCT rarity FROM cards WHERE rarity IS NOT NULL AND rarity <> '' ORDER BY FIELD(rarity, 'C','U','R','SR','SEC','P'), rarity ASC
        ")->fetchAll(PDO::FETCH_COLUMN);

        $stages = $pdo->query("
            SELECT DISTINCT stage FROM cards WHERE stage IS NOT NULL AND stage <> '' ORDER BY stage ASC
        ")->fetchAll(PDO::FETCH_COLUMN);

        $attributes = $pdo->query("
            SELECT DISTINCT attribute FROM cards WHERE attribute IS NOT NULL AND attribute <> '' ORDER BY attribute ASC
        ")->fetchAll(PDO::FETCH_COLUMN);

        $levels = $pdo->query("
            SELECT DISTINCT level FROM cards WHERE level IS NOT NULL ORDER BY level ASC
        ")->fetchAll(PDO::FETCH_COLUMN);

        $totalCards = (int)$pdo->query("SELECT COUNT(*) FROM cards")->fetchColumn();

        return [
            'total_cards' => $totalCards,
            'sets' => $sets,
            'prefixes' => $prefixes,
            'colors' => $colors,
            'types' => $types,
            'rarities' => $rarities,
            'stages' => $stages,
            'attributes' => $attributes,
            'levels' => array_map('intval', $levels),
        ];
    }
}
