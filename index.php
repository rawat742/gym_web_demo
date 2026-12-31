<?php
declare(strict_types=1);
ini_set('display_errors', '0');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store, private');
header('Referrer-Policy: no-referrer');
header('X-Frame-Options: DENY');
header("Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
$root = realpath(__DIR__);
$private = realpath(dirname(__DIR__) . '/palwal-fitness-private');
if (!$root || !$private || $root === $private || str_starts_with($private . DIRECTORY_SEPARATOR, $root . DIRECTORY_SEPARATOR) || !is_file($private . '/settings.php')) {
    http_response_code(503);
    header('Content-Type: text/plain; charset=utf-8');
    exit('Gym portal setup required. Administrator: put the private folder beside the document root and configure settings.php. See README.');
}
require $private . '/app.php';
