<?php
/**
 * Estimations par IA avec Claude (SDK officiel Anthropic pour PHP) :
 *   - analyzeMeal  : photo d'un repas -> aliments + quantités + macros
 *   - estimateFood : description texte (« 1 paquet de Palmito LU ») -> idem, avec recherche web
 * La clé API reste sur le serveur (config.php) : le téléphone n'y a jamais accès.
 */
declare(strict_types=1);

use Anthropic\Client;
use Anthropic\Core\Exceptions\APIConnectionException;
use Anthropic\Core\Exceptions\APIStatusException;
use Anthropic\Core\Exceptions\AuthenticationException;
use Anthropic\Core\Exceptions\BadRequestException;
use Anthropic\Core\Exceptions\RateLimitException;

const AI_MODEL = 'claude-opus-5-5';
const PHOTO_MAX_BYTES = 1_500_000;   // image déjà réduite côté téléphone (~150-400 Ko en pratique)

const COMMON_RULES = <<<TXT
- Donne des valeurs nutritionnelles cohérentes avec les tables usuelles (Ciqual, USDA) ou l'étiquette du produit.
- En plus des macros, donne pour la même portion : fibres, sucres (totaux), acides gras saturés et sel, en grammes.
- « search » : 2 à 4 mots en français pour retrouver l'aliment générique dans une base (ex. « riz blanc cuit »).
- « confidence » : haute si l'aliment et la quantité sont évidents ou vérifiés, basse si c'est une supposition.
- « note » : une phrase courte en français (ce qui est incertain, d'où viennent les valeurs). Chaîne vide si rien à signaler.
TXT;

const PHOTO_SYSTEM = <<<TXT
Tu es un assistant de nutrition. On te montre la photo d'un repas. Identifie chaque aliment visible et estime
la quantité en grammes, puis l'énergie et les macronutriments de CETTE portion (pas pour 100 g).

Méthode :
- Repère l'échelle avec les objets visibles (une assiette plate fait environ 26 cm, une fourchette environ 19 cm,
  un verre environ 25 cl) et estime le volume de chaque aliment avant d'en déduire le poids.
- Sépare les composants : féculent, protéine, légumes, sauce, matière grasse visible. Si une cuisson à l'huile
  ou au beurre est probable (aspect brillant, friture, poêlée), ajoute une ligne « Huile de cuisson (estimée) »
  avec une quantité raisonnable plutôt que de l'ignorer.
- Pour un produit emballé lisible, utilise les valeurs habituelles de ce produit.
- Si la photo ne montre pas de nourriture, renvoie une liste vide et explique-le dans « note ».
TXT;

const TEXT_SYSTEM = <<<TXT
Tu es un assistant de nutrition. L'utilisateur décrit ce qu'il a mangé, souvent sans connaître le poids
(« 1 paquet de Palmito LU », « un sandwich jambon-beurre », « 2 bols de céréales »).
Pour chaque aliment, donne la quantité en grammes (ou en ml pour une boisson, 1 ml = 1 g) et l'énergie et
les macronutriments de CETTE quantité (pas pour 100 g).

Méthode :
- Si un produit de marque ou un format précis est mentionné (paquet, sachet, barre, pot, canette, portion
  individuelle…), utilise la recherche web pour trouver le poids réel de ce format et les valeurs nutritionnelles
  du produit (site de la marque, Open Food Facts, distributeurs). Fais au plus 3 recherches.
- Attention aux emballages : « un paquet » peut désigner un sachet individuel dans une boîte. Si l'ambiguïté
  existe, choisis l'interprétation la plus probable et précise-la dans « note » (ex. « sachet individuel de 26 g »).
- Pour un plat maison ou générique, estime avec des portions usuelles en France, sans recherche.
- Termine en appelant l'outil report_foods une seule fois avec le résultat final.
TXT;

const FORMATS_SYSTEM = <<<TXT
Tu es un assistant de nutrition. On te donne un produit alimentaire (nom, marque, code-barres, et ce que
l'étiquette indique). Trouve les différents formats sous lesquels on le mange et le poids de chacun, en grammes
(ou en ml pour une boisson) : l'unité (biscuit, barre, carré, tranche…), la portion individuelle emballée
(sachet, mini-paquet, pot…) et le paquet ou la boîte entière.

Méthode :
- Utilise la recherche web (site de la marque, Open Food Facts, distributeurs) pour vérifier, au plus 3 recherches.
- « label » : un nom court au singulier, en français, sans le poids (« biscuit », « sachet », « paquet entier »).
- Ne liste que des formats réels de ce produit (2 à 4 en général). Si la portion indiquée sur l'étiquette
  correspond à l'un d'eux, inclus-le avec ce poids.
- « note » : une phrase courte (par ex. « 1 sachet = 4 biscuits ; la boîte contient 3 sachets »). Chaîne vide si rien.
- Termine en appelant l'outil report_formats une seule fois.
TXT;

function formatsSchema(): array
{
    return [
        'type' => 'object',
        'properties' => [
            'formats' => [
                'type' => 'array',
                'items' => [
                    'type' => 'object',
                    'properties' => ['label' => ['type' => 'string'], 'grams' => ['type' => 'number']],
                    'required' => ['label', 'grams'],
                    'additionalProperties' => false,
                ],
            ],
            'note' => ['type' => 'string'],
        ],
        'required' => ['formats', 'note'],
        'additionalProperties' => false,
    ];
}

function itemsSchema(): array
{
    $num = ['type' => 'number'];
    return [
        'type' => 'object',
        'properties' => [
            'items' => [
                'type' => 'array',
                'items' => [
                    'type' => 'object',
                    'properties' => [
                        'name' => ['type' => 'string', 'description' => 'Nom en français, ex. « Palmito LU (sachet) »'],
                        'search' => ['type' => 'string'],
                        'grams' => $num,
                        'kcal' => $num,
                        'protein' => $num,
                        'carbs' => $num,
                        'fat' => $num,
                        'fiber' => $num,
                        'sugars' => $num,
                        'sat_fat' => $num,
                        'salt' => $num,
                        'confidence' => ['type' => 'string', 'enum' => ['haute', 'moyenne', 'basse']],
                    ],
                    'required' => ['name', 'search', 'grams', 'kcal', 'protein', 'carbs', 'fat', 'fiber', 'sugars', 'sat_fat', 'salt', 'confidence'],
                    'additionalProperties' => false,
                ],
            ],
            'note' => ['type' => 'string'],
        ],
        'required' => ['items', 'note'],
        'additionalProperties' => false,
    ];
}

// ---------- Briques communes ----------
function aiClient(array $cfg): Client
{
    if (PHP_VERSION_ID < 80200) out(500, ['error' => 'php_too_old', 'php' => PHP_VERSION]);
    $key = (string)($cfg['anthropic_api_key'] ?? '');
    if ($key === '') out(503, ['error' => 'photo_not_configured']);
    $autoload = __DIR__ . '/vendor/autoload.php';
    if (!is_file($autoload)) out(503, ['error' => 'sdk_missing']);
    require_once $autoload;
    return new Client(apiKey: $key);
}

// Quota journalier (protège la facture même si un compte était compromis).
// « photo » = analyses nutrition (photo, texte, formats) ; « finance » = questions à l'assistant budget.
function takeQuota(int $uid, array $cfg, string $kind = 'photo'): array
{
    [$table, $limit] = $kind === 'finance'
        ? ['life_usage_fin', (int)($cfg['finance_daily_limit'] ?? 40)]
        : ['life_usage', (int)($cfg['photo_daily_limit'] ?? 30)];
    $day = gmdate('Y-m-d');
    db()->exec(isSqlite()
        ? "CREATE TABLE IF NOT EXISTS $table (user_id INTEGER NOT NULL, day TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (user_id, day))"
        : "CREATE TABLE IF NOT EXISTS $table (user_id INT UNSIGNED NOT NULL, day CHAR(10) NOT NULL, n INT UNSIGNED NOT NULL, PRIMARY KEY (user_id, day)) ENGINE=InnoDB");
    $st = db()->prepare("SELECT n FROM $table WHERE user_id = ? AND day = ?");
    $st->execute([$uid, $day]);
    $used = (int)($st->fetch()['n'] ?? 0);
    if ($used >= $limit) out(429, ['error' => 'photo_quota', 'limit' => $limit]);
    if ($used === 0) db()->prepare("INSERT INTO $table (user_id, day, n) VALUES (?, ?, 1)")->execute([$uid, $day]);
    else db()->prepare("UPDATE $table SET n = n + 1 WHERE user_id = ? AND day = ?")->execute([$uid, $day]);
    return [$limit, $used];
}

// Appel à Claude avec traduction des erreurs en codes simples pour l'app
function callClaude(callable $fn)
{
    try {
        return $fn();
    } catch (AuthenticationException $e) {
        error_log('[life-ai] auth: ' . $e->getMessage());
        out(502, ['error' => 'photo_bad_key']);
    } catch (RateLimitException $e) {
        out(503, ['error' => 'photo_busy']);
    } catch (BadRequestException $e) {
        error_log('[life-ai] 400: ' . $e->getMessage());
        out(502, ['error' => 'photo_failed']);
    } catch (APIStatusException $e) {
        error_log('[life-ai] api: ' . $e->getMessage());
        out(502, ['error' => 'photo_failed']);
    } catch (APIConnectionException $e) {
        error_log('[life-ai] network: ' . $e->getMessage());
        out(504, ['error' => 'photo_timeout']);
    }
}

// Bornes raisonnables, au plus 15 aliments
function sendItems(array $json, int $limit, int $used): void
{
    if (!isset($json['items']) || !is_array($json['items'])) out(502, ['error' => 'photo_failed']);
    $clean = static fn($v, $max) => max(0, min($max, round((float)$v, 1)));
    $items = [];
    foreach (array_slice($json['items'], 0, 15) as $it) {
        if (!is_array($it) || empty($it['name'])) continue;
        $items[] = [
            'name' => mb_substr((string)$it['name'], 0, 80),
            'search' => mb_substr((string)($it['search'] ?? ''), 0, 60),
            'grams' => $clean($it['grams'] ?? 0, 3000),
            'kcal' => $clean($it['kcal'] ?? 0, 5000),
            'p' => $clean($it['protein'] ?? 0, 500),
            'c' => $clean($it['carbs'] ?? 0, 800),
            'f' => $clean($it['fat'] ?? 0, 400),
            'fib' => isset($it['fiber']) ? $clean($it['fiber'], 200) : null,
            'sug' => isset($it['sugars']) ? $clean($it['sugars'], 800) : null,
            'sat' => isset($it['sat_fat']) ? $clean($it['sat_fat'], 300) : null,
            'salt' => isset($it['salt']) ? $clean($it['salt'], 60) : null,
            'confidence' => in_array($it['confidence'] ?? '', ['haute', 'moyenne', 'basse'], true) ? $it['confidence'] : 'moyenne',
        ];
    }
    out(200, ['items' => $items, 'note' => mb_substr((string)($json['note'] ?? ''), 0, 300), 'left' => max(0, $limit - $used - 1)]);
}

// Recherche web + résultat renvoyé par un outil au schéma strict (compatible avec la recherche web,
// contrairement au format de sortie JSON qui n'accepte pas les citations des résultats web).
function webToolCall(Client $client, string $system, string $user, string $tool, string $toolDesc, array $schema): array
{
    $msg = callClaude(fn() => $client->beta->messages->create(
        model: AI_MODEL,
        maxTokens: 16000,
        system: $system,
        messages: [['role' => 'user', 'content' => $user]],
        tools: [
            ['type' => 'web_search_20260209', 'name' => 'web_search', 'maxUses' => 3,
                'userLocation' => ['type' => 'approximate', 'country' => 'FR']],
            ['name' => $tool, 'strict' => true, 'description' => $toolDesc, 'inputSchema' => $schema],
        ],
        outputConfig: ['effort' => 'medium'],
        fallbacks: 'default',
        betas: ['server-side-fallback-2026-07-01'],
        requestOptions: ['timeout' => 120, 'maxRetries' => 1],
    ));
    if ($msg->stopReason === 'refusal') out(422, ['error' => 'photo_refused']);
    foreach ($msg->content as $block) {
        if ($block->type === 'tool_use' && $block->name === $tool && is_array($block->input)) return $block->input;
    }
    // pas d'appel à l'outil (ou recherche interrompue) : on n'invente rien
    error_log("[life-ai] $tool not called, stop=" . (string)$msg->stopReason);
    out(502, ['error' => 'photo_failed']);
    return [];
}

// ---------- Photo ----------
function analyzeMeal(int $uid, array $in, array $cfg): void
{
    $client = aiClient($cfg);

    $b64 = preg_replace('#^data:image/[a-z]+;base64,#', '', (string)($in['image'] ?? ''));
    $raw = base64_decode($b64, true);
    if ($raw === false || strlen($raw) < 1000) out(400, ['error' => 'bad_image']);
    if (strlen($raw) > PHOTO_MAX_BYTES) out(413, ['error' => 'image_too_large']);
    $mime = class_exists('finfo') ? (new finfo(FILEINFO_MIME_TYPE))->buffer($raw)
        : (str_starts_with($raw, "\xFF\xD8\xFF") ? 'image/jpeg' : (str_starts_with($raw, "\x89PNG") ? 'image/png' : ''));
    if (!in_array($mime, ['image/jpeg', 'image/png', 'image/webp'], true)) out(400, ['error' => 'bad_image']);
    $hint = trim(mb_substr((string)($in['hint'] ?? ''), 0, 200));

    [$limit, $used] = takeQuota($uid, $cfg);

    $text = 'Analyse ce repas.' . ($hint !== '' ? " Précision de l'utilisateur : « $hint »." : '');
    $msg = callClaude(fn() => $client->beta->messages->create(
        model: AI_MODEL,
        maxTokens: 16000,
        system: PHOTO_SYSTEM . "\n" . COMMON_RULES,
        messages: [[
            'role' => 'user',
            'content' => [
                ['type' => 'image', 'source' => ['type' => 'base64', 'mediaType' => $mime, 'data' => base64_encode($raw)]],
                ['type' => 'text', 'text' => $text],
            ],
        ]],
        outputConfig: ['effort' => 'medium', 'format' => ['type' => 'json_schema', 'schema' => itemsSchema()]],
        // si le modèle refuse pour une raison de politique, le serveur relance sur un modèle de secours
        fallbacks: 'default',
        betas: ['server-side-fallback-2026-07-01'],
        requestOptions: ['timeout' => 90, 'maxRetries' => 1],
    ));

    if ($msg->stopReason === 'refusal') out(422, ['error' => 'photo_refused']);
    if ($msg->stopReason === 'max_tokens') out(502, ['error' => 'photo_failed']);
    $json = null;
    foreach ($msg->content as $block) {
        if ($block->type === 'text') { $json = json_decode($block->text, true); break; }
    }
    if (!is_array($json)) out(502, ['error' => 'photo_failed']);
    sendItems($json, $limit, $used);
}

// ---------- Description texte (+ recherche web) ----------
function estimateFood(int $uid, array $in, array $cfg): void
{
    $client = aiClient($cfg);
    $desc = trim(preg_replace('/\s+/', ' ', mb_substr((string)($in['text'] ?? ''), 0, 200)));
    if (mb_strlen($desc) < 3) out(400, ['error' => 'bad_text']);

    [$limit, $used] = takeQuota($uid, $cfg);

    $input = webToolCall($client, TEXT_SYSTEM . "\n" . COMMON_RULES, "Ce que j'ai mangé : « $desc »", 'report_foods',
        'Renvoie la liste finale des aliments mangés, avec la quantité estimée et les valeurs pour cette quantité. À appeler une seule fois, à la fin.',
        itemsSchema());
    sendItems($input, $limit, $used);
}

// ---------- Formats d'un produit (biscuit, sachet, paquet…) ----------
function productFormats(int $uid, array $in, array $cfg): void
{
    $client = aiClient($cfg);
    $f = static fn($k, $n = 120) => trim(preg_replace('/[\r\n]+/', ' ', mb_substr((string)($in[$k] ?? ''), 0, $n)));
    $name = $f('name');
    if (mb_strlen($name) < 2) out(400, ['error' => 'bad_text']);
    $lines = ["Produit : $name"];
    if ($f('brand') !== '') $lines[] = 'Marque : ' . $f('brand');
    if (preg_match('/^\d{6,14}$/', $f('code', 20))) $lines[] = 'Code-barres : ' . $f('code', 20);
    if ((float)($in['serving'] ?? 0) > 0) $lines[] = 'Portion indiquée sur l\'étiquette : ' . round((float)$in['serving'], 1) . ' ' . ($f('unit', 3) === 'ml' ? 'ml' : 'g');
    if ((float)($in['pack'] ?? 0) > 0) $lines[] = 'Contenance d\'un paquet : ' . round((float)$in['pack']) . ' ' . ($f('unit', 3) === 'ml' ? 'ml' : 'g');

    [$limit, $used] = takeQuota($uid, $cfg);
    $input = webToolCall($client, FORMATS_SYSTEM, implode("\n", $lines), 'report_formats',
        'Renvoie les formats du produit (nom au singulier + poids en grammes). À appeler une seule fois, à la fin.',
        formatsSchema());

    $formats = [];
    foreach (array_slice((array)($input['formats'] ?? []), 0, 6) as $x) {
        $g = round((float)($x['grams'] ?? 0), 1);
        $label = mb_strtolower(trim(mb_substr((string)($x['label'] ?? ''), 0, 25)));
        if ($label !== '' && $g > 0 && $g <= 5000) $formats[] = ['label' => $label, 'grams' => $g];
    }
    out(200, ['formats' => $formats, 'note' => mb_substr((string)($input['note'] ?? ''), 0, 300), 'left' => max(0, $limit - $used - 1)]);
}

// ---------- Assistant budget ----------
const FIN_SYSTEM = <<<TXT
Tu es l'assistant budget personnel de l'utilisateur, dans son application. Tu réponds en français, de façon
concrète et brève (quelques phrases ou une courte liste), avec les montants en euros.

Règles :
- Tu t'appuies uniquement sur le résumé de ses opérations fourni ci-dessous. Si une information n'y est pas
  (solde du compte, autre compte, autre période), dis-le simplement au lieu de l'inventer.
- Ton rôle : analyser ses dépenses, repérer les écarts (par rapport au mois précédent, à sa moyenne, à ses budgets),
  les abonnements, les dépenses qui se répètent, et proposer des pistes d'économies et des budgets réalistes.
- Tu ne donnes pas de conseil en investissement, placement, crédit, crypto ou bourse : si on te le demande,
  explique que ce n'est pas ton rôle et suggère un conseiller financier.
- Tu ne peux faire aucune opération sur son compte (virement, paiement, résiliation) : tu peux seulement expliquer
  ce qu'il pourrait faire lui-même.
- Reste bienveillant et factuel, sans jugement. Tu peux utiliser **gras** et des listes à tirets.
TXT;

function financeChat(int $uid, array $in, array $cfg): void
{
    $client = aiClient($cfg);
    $context = mb_substr((string)($in['context'] ?? ''), 0, 30000);
    $msgs = [];
    foreach (array_slice((array)($in['messages'] ?? []), -12) as $m) {
        $role = ($m['role'] ?? '') === 'assistant' ? 'assistant' : 'user';
        $text = trim(mb_substr((string)($m['content'] ?? ''), 0, 2000));
        if ($text === '') continue;
        if ($msgs && end($msgs)['role'] === $role) { $msgs[count($msgs) - 1]['content'] .= "\n\n" . $text; continue; }
        $msgs[] = ['role' => $role, 'content' => $text];
    }
    while ($msgs && $msgs[0]['role'] !== 'user') array_shift($msgs);
    if (!$msgs || end($msgs)['role'] !== 'user' || $context === '') out(400, ['error' => 'bad_text']);

    [$limit, $used] = takeQuota($uid, $cfg, 'finance');
    $msg = callClaude(fn() => $client->beta->messages->create(
        model: AI_MODEL,
        maxTokens: 16000,
        system: FIN_SYSTEM . "\n\nRésumé de ses opérations (anonymisé) :\n" . $context,
        messages: $msgs,
        outputConfig: ['effort' => 'medium'],
        fallbacks: 'default',
        betas: ['server-side-fallback-2026-07-01'],
        requestOptions: ['timeout' => 90, 'maxRetries' => 1],
    ));
    if ($msg->stopReason === 'refusal') out(422, ['error' => 'photo_refused']);
    $text = '';
    foreach ($msg->content as $block) if ($block->type === 'text') $text .= $block->text;
    if (trim($text) === '') out(502, ['error' => 'photo_failed']);
    out(200, ['text' => mb_substr($text, 0, 8000), 'left' => max(0, $limit - $used - 1)]);
}
