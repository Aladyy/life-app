<?php
// Copie ce fichier en « config.php » (même dossier) et remplis tes accès MySQL.
// config.php ne doit jamais être publié sur GitHub (il est dans .gitignore).
return [
    'db_host' => 'localhost',
    'db_name' => 'NOM_DE_TA_BASE',
    'db_user' => 'UTILISATEUR_DE_TA_BASE',
    'db_pass' => 'MOT_DE_PASSE_DE_TA_BASE',

    // true le temps de créer ton compte, puis remets false :
    // personne d'autre ne pourra alors créer de compte sur ton serveur.
    'allow_register' => true,

    // Analyse photo des repas (optionnel) : clé API Anthropic + nombre max d'analyses par jour et par compte
    'anthropic_api_key' => '',
    'photo_daily_limit' => 30,
    // Assistant budget : nombre max de questions par jour et par compte
    'finance_daily_limit' => 40,
    // bilans du coach (Progrès → Bilan IA) par utilisateur et par jour
    'coach_daily_limit' => 20,
];
