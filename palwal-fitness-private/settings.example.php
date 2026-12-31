<?php
// Copy as settings.php, outside public_html. No sample password or default login.
return [
    'origin' => 'https://careerraftar.com',
    'db_host' => 'localhost',
    'db_name' => '',
    'db_user' => '',
    'db_password' => '',
    // Create unique random 64 hex characters locally; visit /setup once, then blank this value.
    'setup_key' => '',
    // Separate random 64 hex characters for rate-limiter HMAC; never reuse setup key.
    'rate_key' => '',
];
