<?php
// Shareable event page: exploredearborn.com/e/<id>
// Shows a preview with link-preview tags (iMessage, WhatsApp) and opens the app.
declare(strict_types=1);

$cfg = require __DIR__ . '/config.php';
$id = (string)($_GET['id'] ?? '');
if (!preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i', $id)) {
    http_response_code(404);
    readfile(__DIR__ . '/404.html');
    exit;
}

$event = null;
if ($cfg['supabaseUrl'] && $cfg['supabaseAnonKey']) {
    $url = rtrim($cfg['supabaseUrl'], '/') . '/rest/v1/events?select=title,title_ar,description,text_flags,starts_at,ends_at,all_day,location_text,image_url,status&id=eq.' . $id;
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 4,
        CURLOPT_HTTPHEADER => ['apikey: ' . $cfg['supabaseAnonKey'], 'Authorization: Bearer ' . $cfg['supabaseAnonKey']],
    ]);
    $res = curl_exec($ch);
    curl_close($ch);
    $rows = $res ? json_decode($res, true) : null;
    $event = is_array($rows) && isset($rows[0]) ? $rows[0] : null;
}

$h = fn($s) => htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8');
// Event text keeps the import's formatting (ingest/src/lib/clean-text.ts): blank line between paragraphs,
// "- " bullets (lines right under a bullet belong to it), **bold**. Escaped first, then formatted.
$rich = function ($text) use ($h) {
  $inline = fn($s) => preg_replace('/\*\*(.+?)\*\*/u', '<strong>$1</strong>', nl2br($h($s), false));
  $out = '';
  $list = [];
  $flush = function () use (&$list, &$out, $inline) {
    if ($list) $out .= '<ul>' . implode('', array_map(fn($i) => '<li>' . $inline($i) . '</li>', $list)) . '</ul>';
    $list = [];
  };
  foreach (preg_split('/\n{2,}/', trim((string)$text)) as $chunk) {
    $lines = array_values(array_filter(array_map('trim', explode("\n", $chunk)), 'strlen'));
    if (!$lines) continue;
    if (preg_match('/^[-•]\s/u', $lines[0])) {
      foreach ($lines as $l) {
        if (preg_match('/^[-•]\s+(.*)$/u', $l, $m)) $list[] = $m[1];
        elseif ($list) $list[count($list) - 1] .= "\n" . $l;
      }
    } else {
      $flush();
      $out .= '<p>' . $inline(implode("\n", $lines)) . '</p>';
    }
  }
  $flush();
  return $out;
};
$tz = new DateTimeZone('America/Detroit');
$when = '';
if ($event) {
    $start = (new DateTime($event['starts_at']))->setTimezone($tz);
    $when = $start->format('l, F j');
    if (!$event['all_day']) {
        $when .= ' · ' . $start->format('g:i A');
    }
}
$title = $event['title'] ?? 'An event in Dearborn';
$desc = $event ? trim($when . ($event['location_text'] ? ' · ' . $event['location_text'] : '')) : 'See it in the Explore Dearborn app.';
$image = $event['image_url'] ?? ($cfg['url'] . '/og-image-1200x630.png');
$appLink = $cfg['appScheme'] . '://e/' . $id;
$self = $cfg['url'] . '/e/' . $id;
?><!doctype html>
<html lang="en" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title><?= $h($title) ?> | <?= $h($cfg['name']) ?></title>
<meta name="description" content="<?= $h($desc) ?>">
<meta name="robots" content="noindex">
<meta property="og:type" content="website">
<meta property="og:site_name" content="<?= $h($cfg['name']) ?>">
<meta property="og:title" content="<?= $h($title) ?>">
<meta property="og:description" content="<?= $h($desc) ?>">
<meta property="og:image" content="<?= $h($image) ?>">
<meta property="og:url" content="<?= $h($self) ?>">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#0e4a5c">
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Outfit:wght@400;500;600&family=IBM+Plex+Sans+Arabic:wght@400;500;600&display=swap">
<link rel="stylesheet" href="/assets/tokens.css?v=<?= $h($cfg['buildId']) ?>">
<link rel="stylesheet" href="/assets/styles.css?v=<?= $h($cfg['buildId']) ?>">
</head>
<body>
<header class="site-header"><div class="wrap"><a class="logo" href="/"><img src="/assets/brand/explore-dearborn-horizontal.svg" alt="<?= $h($cfg['name']) ?>" width="250" height="40"></a></div></header>
<main class="event">
  <div class="art"><?php if (!empty($event['image_url'])): ?><img src="<?= $h($event['image_url']) ?>" alt=""><?php else: ?><img class="mark" src="/assets/brand/explore-dearborn-mark.svg" alt=""><?php endif; ?></div>
  <h1><?= $h($title) ?></h1>
  <?php if ($event): ?>
    <div class="when"><?= $h($when) ?></div>
    <?php if (!empty($event['location_text'])): ?><div class="where"><?= $h($event['location_text']) ?></div><?php endif; ?>
    <?php if (!empty($event['title_ar'])): ?><p dir="rtl" lang="ar"><?= $h($event['title_ar']) ?></p><?php endif; ?>
  <?php endif; ?>
  <div class="actions">
    <a class="btn" href="<?= $h($appLink) ?>">Open in <?= $h($cfg['name']) ?></a>
    <?php if ($cfg['appStoreUrl']): ?>
      <a class="btn ghost" href="<?= $h($cfg['appStoreUrl']) ?>">Get the app</a>
    <?php else: ?>
      <span class="btn ghost" aria-disabled="true">Coming soon to iPhone</span>
    <?php endif; ?>
  </div>
  <?php // Held back while the import's typo check has open questions. ?>
  <?php if (!empty($event['description']) && empty($event['text_flags'])): ?><div class="event-text"><?= $rich($event['description']) ?></div><?php endif; ?>
</main>
<?php if (isset($_GET['open'])): ?><script>if (/iPhone|iPad|iPod/.test(navigator.userAgent)) location.href = <?= json_encode($appLink) ?>;</script><?php endif; ?>
<footer class="site-footer"><div class="wrap"><span>Explore Dearborn is independent and not affiliated with the City of Dearborn.</span></div></footer>
</body>
</html>
