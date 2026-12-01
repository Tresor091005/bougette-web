-- 017 : le rythme d'un budget et l'histoire de ses montants (2026-12-01, avec l'utilisateur). period : 'month' (chaque
-- mois : ses périodes sont les mois de l'app, selon le début du mois réglé, relus à chaque fois), 'week' (chaque semaine,
-- 7 jours à partir de son début) ou 'custom' (personnalisé : son début et sa fin, une seule fois) ; NULL = un budget
-- d'avant, dont le rythme se lit de ses dates (src/domain/budgets.js). amounts : les montants d'avant, en JSON canonique
-- {"AAAA-MM-JJ": montant} — le montant en vigueur avant cette date (le début de la période où il a changé) ; NULL =
-- jamais changé. Colonnes facultatives : NULL, elles sont absentes de l'empreinte d'état, les anciens journaux ne
-- changent pas.
ALTER TABLE budgets ADD COLUMN period TEXT CHECK (period IS NULL OR period IN ('month', 'week', 'custom'));
ALTER TABLE budgets ADD COLUMN amounts TEXT;
