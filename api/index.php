<?php
/**
 * Life — API de synchronisation (PHP 8.1+, MySQL/MariaDB ou SQLite).
 *
 * Endpoints (paramètre ?a=) :
 *   ping                     GET   état du serveur (+ création des tables)
 *   register                 POST  {email, password}       -> {token, email}
 *   login                    POST  {email, password}       -> {token, email}
 *   logout                   POST  (auth)
 *   pull                     GET   (auth)                  -> {rev, data, updated}
 *   push                     POST  (auth) {rev, data}      -> {rev} | 409 {conflict, rev, data}
 *   analyze                  POST  (auth) {image: base64 JPEG, hint?} -> {items, note, left}
 *   finance_chat             POST  (auth) {messages: [{role, content}], context} -> {text, left}
 *   formats                  POST  (auth) {name, brand?, code?, serving?, pack?, unit?} -> {formats: [{label, grams}], note, left}
 *   estimate                 POST  (auth) {text}  (ex. « 1 paquet de Palmito LU ») -> {items, note, left}
 *   coach_chat               POST  (auth) {messages: [{role, content}], context} -> {text, left}  (bilan corps / nutrition / sport)
 *   delete_account           POST  (auth) {password}
 *   health_key               POST  (auth) {revoke?: bool}   -> {key} (clé à coller dans le Raccourci iPhone)
 *   health_pull              GET   (auth)                  -> {connected, days, workouts, updated}
 *   health                   GET/POST  clé « X-Health-Key » (ou ?k=) : pas, dépense active et séances envoyés par
 *                                  le Raccourci iPhone ({date, steps, kcal, workouts}) ou Health Auto Export ({data: {metrics, workouts}})
 *
 * Authentification : en-tête « X-Auth-Token ».
 */
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: no-referrer');
header("Content-Security-Policy: default-src 'none'; frame-ancestors 'none'");
header('Strict-Transport-Security: max-age=31536000');
ini_set('display_errors', '0');

const MAX_BODY = 8 * 1024 * 1024;   // 8 Mo de données max par compte
const TOKEN_TTL = 180 * 86400;      // un appareil reste connecté 180 jours sans activité
const HISTORY_KEEP = 30;            // versions précédentes conservées par compte
const LOGIN_MAX_FAILS = 10;         // tentatives ratées max par IP…
const LOGIN_WINDOW = 900;           // …sur 15 minutes

function out(int $code, array $data): void
{
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

set_exception_handler(function (Throwable $e) {
    error_log('[life-api] ' . $e->getMessage());
    out(500, ['error' => 'server_error']);
});

$cfgFile = __DIR__ . '/config.php';
if (!is_file($cfgFile)) out(500, ['error' => 'config_missing']);
try {
    $cfg = require $cfgFile;
} catch (ParseError $e) {
    // virgule ou apostrophe manquante dans config.php : on indique la ligne, jamais le contenu
    out(500, ['error' => 'config_syntax', 'line' => $e->getLine()]);
}
if (!is_array($cfg)) out(500, ['error' => 'config_syntax']);

function db(): PDO
{
    static $pdo = null;
    global $cfg;
    if ($pdo) return $pdo;
    $dsn = $cfg['dsn'] ?? sprintf('mysql:host=%s;dbname=%s;charset=utf8mb4', $cfg['db_host'] ?? 'localhost', $cfg['db_name']);
    $pdo = new PDO($dsn, $cfg['db_user'] ?? null, $cfg['db_pass'] ?? null, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);
    return $pdo;
}

function isSqlite(): bool { return db()->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite'; }

function install(): void
{
    if (isSqlite()) {
        $sql = [
            'CREATE TABLE IF NOT EXISTS life_users (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL UNIQUE, pass_hash TEXT NOT NULL, created_at INTEGER NOT NULL)',
            'CREATE TABLE IF NOT EXISTS life_tokens (token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL, created_at INTEGER NOT NULL, last_used INTEGER NOT NULL)',
            'CREATE TABLE IF NOT EXISTS life_data (user_id INTEGER PRIMARY KEY, rev INTEGER NOT NULL, body TEXT NOT NULL, updated_at INTEGER NOT NULL)',
            'CREATE TABLE IF NOT EXISTS life_history (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, rev INTEGER NOT NULL, body TEXT NOT NULL, saved_at INTEGER NOT NULL)',
            'CREATE TABLE IF NOT EXISTS life_attempts (ip TEXT NOT NULL, at INTEGER NOT NULL)',
            'CREATE TABLE IF NOT EXISTS life_health (user_id INTEGER PRIMARY KEY, key_hash TEXT NOT NULL UNIQUE, body TEXT NOT NULL, updated_at INTEGER NOT NULL)',
        ];
    } else {
        $t = 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4';
        $sql = [
            "CREATE TABLE IF NOT EXISTS life_users (id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, email VARCHAR(190) NOT NULL UNIQUE, pass_hash VARCHAR(255) NOT NULL, created_at INT UNSIGNED NOT NULL) $t",
            "CREATE TABLE IF NOT EXISTS life_tokens (token_hash CHAR(64) PRIMARY KEY, user_id INT UNSIGNED NOT NULL, created_at INT UNSIGNED NOT NULL, last_used INT UNSIGNED NOT NULL, INDEX (user_id)) $t",
            "CREATE TABLE IF NOT EXISTS life_data (user_id INT UNSIGNED PRIMARY KEY, rev INT UNSIGNED NOT NULL, body MEDIUMTEXT NOT NULL, updated_at INT UNSIGNED NOT NULL) $t",
            "CREATE TABLE IF NOT EXISTS life_history (id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, user_id INT UNSIGNED NOT NULL, rev INT UNSIGNED NOT NULL, body MEDIUMTEXT NOT NULL, saved_at INT UNSIGNED NOT NULL, INDEX (user_id, id)) $t",
            "CREATE TABLE IF NOT EXISTS life_attempts (ip VARCHAR(64) NOT NULL, at INT UNSIGNED NOT NULL, INDEX (ip, at)) $t",
            "CREATE TABLE IF NOT EXISTS life_health (user_id INT UNSIGNED PRIMARY KEY, key_hash CHAR(64) NOT NULL UNIQUE, body MEDIUMTEXT NOT NULL, updated_at INT UNSIGNED NOT NULL) $t",
        ];
    }
    foreach ($sql as $q) db()->exec($q);
}

function input(): array
{
    $raw = file_get_contents('php://input', false, null, 0, MAX_BODY + 1024);
    if ($raw === false || strlen($raw) > MAX_BODY) out(413, ['error' => 'too_large']);
    $j = json_decode($raw ?: '{}', true);
    return is_array($j) ? $j : [];
}

function requirePost(): void
{
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') out(405, ['error' => 'method_not_allowed']);
}

function clientIp(): string { return substr((string)($_SERVER['REMOTE_ADDR'] ?? '?'), 0, 64); }

function newToken(int $userId): string
{
    $token = bin2hex(random_bytes(32));
    $now = time();
    db()->prepare('INSERT INTO life_tokens (token_hash, user_id, created_at, last_used) VALUES (?, ?, ?, ?)')
        ->execute([hash('sha256', $token), $userId, $now, $now]);
    db()->prepare('DELETE FROM life_tokens WHERE last_used < ?')->execute([$now - TOKEN_TTL]);
    return $token;
}

function authUser(): int
{
    $token = (string)($_SERVER['HTTP_X_AUTH_TOKEN'] ?? '');
    if (!preg_match('/^[a-f0-9]{64}$/', $token)) out(401, ['error' => 'unauthorized']);
    $st = db()->prepare('SELECT user_id, last_used FROM life_tokens WHERE token_hash = ?');
    $st->execute([hash('sha256', $token)]);
    $row = $st->fetch();
    if (!$row || $row['last_used'] < time() - TOKEN_TTL) out(401, ['error' => 'unauthorized']);
    if ($row['last_used'] < time() - 3600) {
        db()->prepare('UPDATE life_tokens SET last_used = ? WHERE token_hash = ?')->execute([time(), hash('sha256', $token)]);
    }
    return (int)$row['user_id'];
}

function credentials(): array
{
    $in = input();
    $email = strtolower(trim((string)($in['email'] ?? '')));
    $pass = (string)($in['password'] ?? '');
    if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 190) out(400, ['error' => 'bad_email']);
    if (strlen($pass) < 8 || strlen($pass) > 200) out(400, ['error' => 'bad_password']);
    return [$email, $pass];
}

function currentData(int $uid): ?array
{
    $st = db()->prepare('SELECT rev, body, updated_at FROM life_data WHERE user_id = ?');
    $st->execute([$uid]);
    return $st->fetch() ?: null;
}

require __DIR__ . '/health.php';

$a = $_GET['a'] ?? '';

switch ($a) {
    case 'ping':
        try {
            install();
        } catch (PDOException $e) {
            // code MySQL seulement (1045 = identifiant/mot de passe refusé, 1049 = base inconnue, 2002 = serveur injoignable)
            $code = (int)($e->errorInfo[1] ?? 0) ?: (preg_match('/\[(\d{4})\]/', $e->getMessage(), $m) ? (int)$m[1] : 0);
            out(500, ['error' => 'db_connect', 'code' => $code]);
        }
        out(200, ['ok' => true, 'app' => 'life', 'register' => (bool)($cfg['allow_register'] ?? false)]);

    case 'register':
        requirePost();
        if (empty($cfg['allow_register'])) out(403, ['error' => 'register_closed']);
        install();
        // max 5 créations de compte par IP et par 15 min
        $ip = clientIp();
        db()->prepare('DELETE FROM life_attempts WHERE at < ?')->execute([time() - LOGIN_WINDOW]);
        $st = db()->prepare('SELECT COUNT(*) AS n FROM life_attempts WHERE ip = ?');
        $st->execute(['reg:' . $ip]);
        if ((int)$st->fetch()['n'] >= 5) out(429, ['error' => 'too_many_attempts']);
        db()->prepare('INSERT INTO life_attempts (ip, at) VALUES (?, ?)')->execute(['reg:' . $ip, time()]);
        [$email, $pass] = credentials();
        $st = db()->prepare('SELECT id FROM life_users WHERE email = ?');
        $st->execute([$email]);
        if ($st->fetch()) out(409, ['error' => 'email_taken']);
        db()->prepare('INSERT INTO life_users (email, pass_hash, created_at) VALUES (?, ?, ?)')
            ->execute([$email, password_hash($pass, PASSWORD_DEFAULT), time()]);
        $uid = (int)db()->lastInsertId();
        out(200, ['token' => newToken($uid), 'email' => $email]);

    case 'login':
        requirePost();
        $ip = clientIp();
        $now = time();
        db()->prepare('DELETE FROM life_attempts WHERE at < ?')->execute([$now - LOGIN_WINDOW]);
        $st = db()->prepare('SELECT COUNT(*) AS n FROM life_attempts WHERE ip = ?');
        $st->execute([$ip]);
        if ((int)$st->fetch()['n'] >= LOGIN_MAX_FAILS) out(429, ['error' => 'too_many_attempts']);
        [$email, $pass] = credentials();
        $st = db()->prepare('SELECT id, pass_hash FROM life_users WHERE email = ?');
        $st->execute([$email]);
        $u = $st->fetch();
        // même temps de réponse que l'email existe ou non (impossible de deviner les comptes)
        $hash = $u['pass_hash'] ?? '$2y$10$fi8zDRNdHIbZyGR2Zg24quL9L9v3CIQnu.GoeaSAkA/cJuebutNma';
        $ok = password_verify($pass, $hash) && $u;
        if (!$ok) {
            db()->prepare('INSERT INTO life_attempts (ip, at) VALUES (?, ?)')->execute([$ip, $now]);
            usleep(400000);
            out(401, ['error' => 'bad_credentials']);
        }
        if (password_needs_rehash($u['pass_hash'], PASSWORD_DEFAULT)) {
            db()->prepare('UPDATE life_users SET pass_hash = ? WHERE id = ?')->execute([password_hash($pass, PASSWORD_DEFAULT), $u['id']]);
        }
        db()->prepare('DELETE FROM life_attempts WHERE ip = ?')->execute([$ip]);
        out(200, ['token' => newToken((int)$u['id']), 'email' => $email]);

    case 'logout':
        requirePost();
        authUser();
        db()->prepare('DELETE FROM life_tokens WHERE token_hash = ?')->execute([hash('sha256', (string)$_SERVER['HTTP_X_AUTH_TOKEN'])]);
        out(200, ['ok' => true]);

    case 'pull':
        $uid = authUser();
        $row = currentData($uid);
        out(200, $row
            ? ['rev' => (int)$row['rev'], 'data' => json_decode($row['body'], true), 'updated' => (int)$row['updated_at']]
            : ['rev' => 0, 'data' => null, 'updated' => 0]);

    case 'push':
        requirePost();
        $uid = authUser();
        $in = input();
        if (!isset($in['data']) || !is_array($in['data'])) out(400, ['error' => 'bad_data']);
        $base = (int)($in['rev'] ?? 0);
        $body = json_encode($in['data'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if (strlen($body) > MAX_BODY) out(413, ['error' => 'too_large']);
        $now = time();
        $pdo = db();
        $pdo->beginTransaction();
        $row = currentData($uid);
        $cur = $row ? (int)$row['rev'] : 0;
        if ($cur !== $base) {
            $pdo->rollBack();
            out(409, ['conflict' => true, 'rev' => $cur, 'data' => $row ? json_decode($row['body'], true) : null]);
        }
        if ($row) {
            // garde la version précédente (filet de sécurité)
            $pdo->prepare('INSERT INTO life_history (user_id, rev, body, saved_at) VALUES (?, ?, ?, ?)')->execute([$uid, $cur, $row['body'], $now]);
            $upd = $pdo->prepare('UPDATE life_data SET rev = ?, body = ?, updated_at = ? WHERE user_id = ? AND rev = ?');
            $upd->execute([$cur + 1, $body, $now, $uid, $cur]);
            if ($upd->rowCount() !== 1) { $pdo->rollBack(); out(409, ['conflict' => true, 'rev' => $cur, 'data' => null]); }
            $st = $pdo->prepare('SELECT id FROM life_history WHERE user_id = ? ORDER BY id DESC LIMIT 1 OFFSET ' . HISTORY_KEEP);
            $st->execute([$uid]);
            if ($old = $st->fetch()) $pdo->prepare('DELETE FROM life_history WHERE user_id = ? AND id <= ?')->execute([$uid, $old['id']]);
        } else {
            $pdo->prepare('INSERT INTO life_data (user_id, rev, body, updated_at) VALUES (?, 1, ?, ?)')->execute([$uid, $body, $now]);
        }
        $pdo->commit();
        out(200, ['rev' => $cur + 1, 'updated' => $now]);

    case 'analyze':
        requirePost();
        $uid = authUser();
        require __DIR__ . '/analyze.php';
        analyzeMeal($uid, input(), $cfg);

    case 'estimate':
        requirePost();
        $uid = authUser();
        require __DIR__ . '/analyze.php';
        estimateFood($uid, input(), $cfg);

    case 'finance_chat':
        requirePost();
        $uid = authUser();
        require __DIR__ . '/analyze.php';
        financeChat($uid, input(), $cfg);

    case 'coach_chat':
        requirePost();
        $uid = authUser();
        require __DIR__ . '/analyze.php';
        coachChat($uid, input(), $cfg);

    case 'formats':
        requirePost();
        $uid = authUser();
        require __DIR__ . '/analyze.php';
        productFormats($uid, input(), $cfg);

    case 'delete_account':
        requirePost();
        $uid = authUser();
        $in = input();
        $st = db()->prepare('SELECT pass_hash FROM life_users WHERE id = ?');
        $st->execute([$uid]);
        $u = $st->fetch();
        if (!$u || !password_verify((string)($in['password'] ?? ''), $u['pass_hash'])) out(401, ['error' => 'bad_credentials']);
        foreach (['life_tokens', 'life_data', 'life_history', 'life_health'] as $t) db()->prepare("DELETE FROM $t WHERE user_id = ?")->execute([$uid]);
        db()->prepare('DELETE FROM life_users WHERE id = ?')->execute([$uid]);
        out(200, ['ok' => true]);

    case 'health_key':
        requirePost();
        $uid = authUser();
        install();
        if (!empty(input()['revoke'])) {
            db()->prepare('DELETE FROM life_health WHERE user_id = ?')->execute([$uid]);
            out(200, ['ok' => true]);
        }
        $key = bin2hex(random_bytes(24));
        $st = db()->prepare('SELECT body FROM life_health WHERE user_id = ?');
        $st->execute([$uid]);
        $body = $st->fetch()['body'] ?? '{"days":{},"workouts":[]}';
        db()->prepare('DELETE FROM life_health WHERE user_id = ?')->execute([$uid]);
        db()->prepare('INSERT INTO life_health (user_id, key_hash, body, updated_at) VALUES (?, ?, ?, ?)')
            ->execute([$uid, hash('sha256', $key), $body, 0]);
        out(200, ['key' => $key]);

    case 'health_pull':
        $uid = authUser();
        install();
        $st = db()->prepare('SELECT body, updated_at FROM life_health WHERE user_id = ?');
        $st->execute([$uid]);
        $row = $st->fetch();
        if (!$row) out(200, ['connected' => false]);
        $b = json_decode($row['body'], true) ?: [];
        out(200, ['connected' => true, 'days' => (object)($b['days'] ?? []), 'workouts' => $b['workouts'] ?? [], 'updated' => (int)$row['updated_at']]);

    case 'health':
        healthPush($cfg);   // GET ou POST : le Raccourci peut tout mettre dans l'adresse

    default:
        out(404, ['error' => 'unknown_action']);
}
