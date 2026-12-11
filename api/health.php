<?php
/**
 * Life — réception des données Apple Santé.
 *
 * Deux expéditeurs possibles, authentifiés par la clé « X-Health-Key » générée dans Profil :
 *  - le Raccourci iPhone :  index.php?a=health&k=CLÉ&steps=8532&kcal=412 (GET ou POST, date = aujourd'hui par défaut ;
 *                            &date=hier / avant-hier / -3 / 2026-12-02 pour un autre jour)
 *                            ou en JSON {"date": "2026-12-02", "steps": 8532, "kcal": 412, "workouts": [...]}
 *    (les nombres peuvent arriver en texte « 8 532 » / « 412,5 » ou en liste de valeurs à additionner)
 *  - l'app Health Auto Export (automatisation « REST API », format JSON v2) : {"data": {"metrics": [...], "workouts": [...]}}
 *
 * Une séance : {id?, type|name, start, end?, minutes|duration (s), km|distance, kcal|activeEnergyBurned}.
 * On garde 120 jours de pas / dépense et 60 jours de séances.
 */
declare(strict_types=1);

const HEALTH_DAYS = 120;
const HEALTH_WORKOUT_DAYS = 60;

/** « 8 532 », « 412,5 kcal », 412.5, [100, 200] -> nombre (une liste est additionnée) */
function hNum($v): ?float
{
    if (is_array($v)) {
        if (isset($v['qty'])) return hNum($v['qty']);
        $sum = null;
        foreach ($v as $x) { $n = hNum($x); if ($n !== null) $sum = ($sum ?? 0) + $n; }
        return $sum;
    }
    if (is_int($v) || is_float($v)) return is_finite((float)$v) ? (float)$v : null;
    if (!is_string($v)) return null;
    $s = str_replace(["\u{00A0}", "\u{202F}", ' ', "'"], '', $v);
    if (!preg_match('/-?\d+(?:[.,]\d+)?/', $s, $m)) return null;
    return (float)str_replace(',', '.', $m[0]);
}

/** Énergie en kcal (Health Auto Export peut envoyer des kJ) */
function hKcal($v): ?float
{
    $n = hNum($v);
    if ($n === null) return null;
    $unit = is_array($v) ? strtolower((string)($v['units'] ?? '')) : (is_string($v) ? strtolower($v) : '');
    return str_contains($unit, 'kj') ? $n / 4.184 : $n;
}

/** Distance en km */
function hKm($v): ?float
{
    $n = hNum($v);
    if ($n === null) return null;
    $unit = is_array($v) ? strtolower((string)($v['units'] ?? '')) : (is_string($v) ? strtolower($v) : '');
    if (preg_match('/\bmi\b|mile/', $unit)) return $n * 1.609344;
    if (preg_match('/^\s*m\s*$|\bm\b|mètre|metre/', $unit) && !str_contains($unit, 'km')) return $n / 1000;
    return $n;
}

/** Date/heure -> timestamp (ISO 8601, « 2026-12-02 07:30:00 +0100 », timestamp) */
function hTime($v): ?int
{
    if (is_int($v) || is_float($v)) return $v > 1e11 ? (int)($v / 1000) : (int)$v;
    if (!is_string($v) || $v === '') return null;
    $t = strtotime($v);
    return $t === false ? null : $t;
}

function hDay($v): ?string
{
    // jours relatifs, pratiques dans Raccourcis : « hier », « avant-hier », « -1 », « -2 »…
    if (is_string($v) || is_int($v)) {
        $s = strtolower(trim((string)$v));
        $rel = ['aujourdhui' => 0, "aujourd'hui" => 0, 'today' => 0, 'hier' => 1, 'yesterday' => 1, 'avant-hier' => 2, 'avanthier' => 2];
        if (isset($rel[$s])) return date('Y-m-d', strtotime('-' . $rel[$s] . ' day'));
        if (preg_match('/^-(\d{1,2})$/', $s, $m)) return date('Y-m-d', strtotime('-' . (int)$m[1] . ' day'));
    }
    if (is_string($v) && preg_match('/^(\d{4}-\d{2}-\d{2})/', $v, $m)) return $m[1];
    $t = hTime($v);
    return $t === null ? null : date('Y-m-d', $t);
}

function hWorkout(array $w): ?array
{
    $type = trim((string)($w['type'] ?? $w['name'] ?? $w['workoutActivityType'] ?? ''));
    $start = hTime($w['start'] ?? $w['startDate'] ?? null);
    if ($type === '' || $start === null) return null;
    $end = hTime($w['end'] ?? $w['endDate'] ?? null);
    $min = hNum($w['minutes'] ?? null);
    if ($min === null && isset($w['duration'])) {
        $d = $w['duration'];
        $min = is_string($d) && preg_match('/^(\d+):(\d+)(?::(\d+))?$/', trim($d), $m)   // « 0:32:10 » ou « 32:10 »
            ? (isset($m[3]) ? $m[1] * 60 + $m[2] + $m[3] / 60 : $m[1] + $m[2] / 60)
            : (hNum($d) ?? 0) / 60;                                                    // secondes
    }
    if ($min === null && $end) $min = ($end - $start) / 60;
    if (!$end && $min) $end = $start + (int)round($min * 60);
    $km = hKm($w['km'] ?? $w['distance'] ?? $w['totalDistance'] ?? null);
    $kcal = hKcal($w['kcal'] ?? $w['activeEnergyBurned'] ?? $w['activeEnergy'] ?? $w['totalEnergy'] ?? null);
    $id = (string)($w['id'] ?? '');
    if (!preg_match('/^[\w.:\-]{4,80}$/', $id)) $id = substr(hash('sha256', $type . '|' . $start), 0, 16);
    return [
        'id' => 'hk-' . preg_replace('/[^\w\-]/', '', $id),
        'type' => mb_substr($type, 0, 60),
        'start' => $start * 1000,
        'end' => ($end ?: $start) * 1000,
        'min' => round(max(0, (float)$min), 1),
        'km' => $km !== null ? round($km, 2) : null,
        'kcal' => $kcal !== null ? (int)round($kcal) : null,
    ];
}

function healthPush(array $cfg): void
{
    date_default_timezone_set($cfg['timezone'] ?? 'Europe/Paris');
    // clé en en-tête (Health Auto Export) ou dans l'adresse (?k=…, plus simple à régler dans Raccourcis)
    $key = (string)($_SERVER['HTTP_X_HEALTH_KEY'] ?? $_GET['k'] ?? '');
    if (!preg_match('/^[a-f0-9]{48}$/', $key)) out(401, ['error' => 'bad_key']);
    $st = db()->prepare('SELECT user_id, body FROM life_health WHERE key_hash = ?');
    $st->execute([hash('sha256', $key)]);
    $row = $st->fetch();
    if (!$row) out(401, ['error' => 'bad_key']);

    $raw = file_get_contents('php://input', false, null, 0, 4 * 1024 * 1024 + 1);
    if ($raw === false || strlen($raw) > 4 * 1024 * 1024) out(413, ['error' => 'too_large']);
    $in = trim($raw) === '' ? [] : json_decode($raw, true);
    if (!is_array($in)) out(400, ['error' => 'bad_json']);
    // valeurs passées dans l'adresse : ?a=health&k=…&steps=8532&kcal=412[&date=2026-12-02]
    foreach (['steps', 'kcal', 'date'] as $f) if (!isset($in[$f]) && isset($_GET[$f]) && $_GET[$f] !== '') $in[$f] = (string)$_GET[$f];
    if (!isset($in['data']) && !isset($in['steps']) && !isset($in['kcal']) && empty($in['workouts'])) out(400, ['error' => 'no_data']);

    $body = json_decode($row['body'], true) ?: [];
    $days = $body['days'] ?? [];
    $workouts = [];
    foreach ($body['workouts'] ?? [] as $w) $workouts[$w['id']] = $w;
    $got = ['days' => 0, 'workouts' => 0];
    $now = time();

    $setDay = function (string $d, ?float $steps, ?float $kcal) use (&$days, &$got, $now) {
        if ($steps === null && $kcal === null) return;
        $cur = $days[$d] ?? [];
        if ($steps !== null) $cur['steps'] = (int)round(max(0, $steps));
        if ($kcal !== null) $cur['kcal'] = (int)round(max(0, $kcal));
        $cur['at'] = $now;
        $days[$d] = $cur;
        $got['days']++;
    };

    $list = [];
    $detail = [];
    if (isset($in['data']) && is_array($in['data'])) {
        // Health Auto Export : une valeur par jour (ou par heure : on additionne par jour)
        $per = [];
        foreach ($in['data']['metrics'] ?? [] as $m) {
            $name = strtolower((string)($m['name'] ?? ''));
            $field = $name === 'step_count' ? 'steps' : ($name === 'active_energy' ? 'kcal' : null);
            if (!$field) continue;
            $kj = str_contains(strtolower((string)($m['units'] ?? '')), 'kj');
            foreach ($m['data'] ?? [] as $p) {
                $d = hDay($p['date'] ?? null);
                $q = hNum($p['qty'] ?? null);
                if (!$d || $q === null) continue;
                $per[$d][$field] = ($per[$d][$field] ?? 0) + ($kj ? $q / 4.184 : $q);
            }
        }
        foreach ($per as $d => $v) $setDay($d, $v['steps'] ?? null, $v['kcal'] ?? null);
        $list = $in['data']['workouts'] ?? [];
    } else {
        // Raccourci iPhone
        $d = hDay($in['date'] ?? null) ?? date('Y-m-d');
        $setDay($d, hNum($in['steps'] ?? null), hKcal($in['kcal'] ?? null));
        $list = $in['workouts'] ?? [];
        $vals = $days[$d] ?? [];
        $fmt = fn($n) => number_format((float)$n, 0, ',', "\u{202F}");
        $detail = [];
        if ($d !== date('Y-m-d')) $detail[] = 'pour le ' . date('d/m', strtotime($d));
        if (isset($in['steps'], $vals['steps'])) $detail[] = $fmt($vals['steps']) . ' pas';
        if (isset($in['kcal'], $vals['kcal'])) $detail[] = $fmt($vals['kcal']) . ' kcal';
    }
    if (is_array($list)) foreach ($list as $w) {
        if (!is_array($w) || !($x = hWorkout($w))) continue;
        $workouts[$x['id']] = $x;
        $got['workouts']++;
    }

    // ménage : fenêtres de conservation
    $minDay = date('Y-m-d', $now - HEALTH_DAYS * 86400);
    $days = array_filter($days, fn($k) => $k >= $minDay && preg_match('/^\d{4}-\d{2}-\d{2}$/', (string)$k), ARRAY_FILTER_USE_KEY);
    ksort($days);
    $minW = ($now - HEALTH_WORKOUT_DAYS * 86400) * 1000;
    $workouts = array_values(array_filter($workouts, fn($w) => $w['start'] >= $minW));
    usort($workouts, fn($a, $b) => $a['start'] <=> $b['start']);

    $json = json_encode(['days' => (object)$days, 'workouts' => $workouts], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    db()->prepare('UPDATE life_health SET body = ?, updated_at = ? WHERE user_id = ?')->execute([$json, $now, $row['user_id']]);
    $msg = !empty($detail)
        ? 'Life a reçu : ' . implode(' · ', $detail) . ($got['workouts'] ? " · {$got['workouts']} séance(s)" : '')
        : "Life : {$got['days']} jour(s) et {$got['workouts']} séance(s) reçus";
    out(200, ['ok' => true, 'received' => $got, 'message' => $msg]);
}
