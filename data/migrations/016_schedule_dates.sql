-- 016 : une autre date pour une seule fois (« Modifier cette fois », 2026-11-30, avec l'utilisateur). dates : sur la
-- première règle d'une échéance (comme amounts, 013), les fois déplacées, en JSON canonique {"AAAA-MM-JJ (date de la
-- règle)": "AAAA-MM-JJ (date choisie)"} ; NULL = aucune, comme avant. Une colonne NULL est absente de l'empreinte : les
-- anciens journaux ne changent pas.
ALTER TABLE schedules ADD COLUMN dates TEXT;
