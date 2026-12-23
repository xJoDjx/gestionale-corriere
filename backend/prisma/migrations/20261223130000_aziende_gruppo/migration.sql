-- Aziende del gruppo e azienda intestataria del mezzo
CREATE TABLE IF NOT EXISTS "aziende_gruppo" (
    "id" TEXT NOT NULL,
    "ragione_sociale" TEXT NOT NULL,
    "partita_iva" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),
    CONSTRAINT "aziende_gruppo_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "mezzi" ADD COLUMN IF NOT EXISTS "azienda_id" TEXT;
ALTER TABLE "mezzi" ADD CONSTRAINT "mezzi_azienda_id_fkey" FOREIGN KEY ("azienda_id") REFERENCES "aziende_gruppo"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Le due aziende del gruppo
INSERT INTO "aziende_gruppo" ("id", "ragione_sociale", "partita_iva", "updated_at") VALUES
  ('az_meditransport', 'MEDITRANSPORT SUD S.R.L.', '03227430786', CURRENT_TIMESTAMP),
  ('az_essea',         'ESSEA S.R.L.',             '03876660782', CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;

-- I mezzi a noleggio già presenti sono tutti intestati a MEDITRANSPORT SUD
-- (quelli di proprietà restano da indicare a mano)
UPDATE "mezzi" SET "azienda_id" = 'az_meditransport'
WHERE "tipo_possesso" = 'NOLEGGIO' AND "azienda_id" IS NULL;
