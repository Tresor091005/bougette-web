-- 018 : un budget ne perd jamais son passé (2026-12-01, avec l'utilisateur). deleted_on : le jour où il a été supprimé
-- (avant, la ligne disparaissait avec tout son historique) ; NULL = pas supprimé. Une ligne supprimée ne compte plus
-- nulle part ; seul l'historique la lit (ses périodes finies avant ce jour). Elle est hors de l'empreinte d'état : un
-- ancien journal, où la ligne partait, garde exactement la même. cut : les bornes exactes d'un budget « chaque mois »
-- coupé en cours de période (Remplacer l'actuel, changer de rythme) — 'start' (sa première période commence à start_on),
-- 'end' (sa dernière finit à end_on), 'both' ; NULL = ses dates se relisent en mois de l'app (début du mois réglé).
-- Colonnes facultatives : NULL, elles sont absentes de l'empreinte d'état.
ALTER TABLE budgets ADD COLUMN cut TEXT CHECK (cut IS NULL OR cut IN ('start', 'end', 'both'));
ALTER TABLE budgets ADD COLUMN deleted_on TEXT;
