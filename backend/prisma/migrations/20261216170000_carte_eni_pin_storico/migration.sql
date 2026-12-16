-- Carte ENI: PIN e storico assegnazioni (utilizzatore / padroncino / targa)
ALTER TABLE "carte_eni" ADD COLUMN IF NOT EXISTS "pin" TEXT;

CREATE TABLE IF NOT EXISTS "assegnazioni_carte_eni" (
    "id" TEXT NOT NULL,
    "carta_id" TEXT NOT NULL,
    "utilizzatore" TEXT,
    "padroncino_id" TEXT,
    "targa" TEXT,
    "data_inizio" TIMESTAMP(3) NOT NULL,
    "data_fine" TIMESTAMP(3),
    "note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),
    CONSTRAINT "assegnazioni_carte_eni_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "assegnazioni_carte_eni_carta_id_data_inizio_data_fine_idx" ON "assegnazioni_carte_eni"("carta_id", "data_inizio", "data_fine");
CREATE INDEX IF NOT EXISTS "assegnazioni_carte_eni_padroncino_id_idx" ON "assegnazioni_carte_eni"("padroncino_id");
ALTER TABLE "assegnazioni_carte_eni" ADD CONSTRAINT "assegnazioni_carte_eni_carta_id_fkey" FOREIGN KEY ("carta_id") REFERENCES "carte_eni"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "assegnazioni_carte_eni" ADD CONSTRAINT "assegnazioni_carte_eni_padroncino_id_fkey" FOREIGN KEY ("padroncino_id") REFERENCES "padroncini"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Storico iniziale: la situazione attuale di ogni carta diventa la prima assegnazione "in corso",
-- con inizio alla prima transazione della carta (o alla creazione della carta se non ne ha).
INSERT INTO "assegnazioni_carte_eni" ("id", "carta_id", "utilizzatore", "padroncino_id", "targa", "data_inizio", "updated_at")
SELECT 'ini_' || c."id", c."id", c."utilizzatore", c."padroncino_id", c."targa_abituale",
       date_trunc('day', COALESCE((SELECT MIN(t."data") FROM "transazioni_carte_eni" t WHERE t."carta_id" = c."id" AND t."deleted_at" IS NULL), c."created_at")),
       CURRENT_TIMESTAMP
FROM "carte_eni" c
WHERE c."deleted_at" IS NULL
  AND (c."utilizzatore" IS NOT NULL OR c."padroncino_id" IS NOT NULL OR c."targa_abituale" IS NOT NULL)
  AND NOT EXISTS (SELECT 1 FROM "assegnazioni_carte_eni" a WHERE a."carta_id" = c."id");
