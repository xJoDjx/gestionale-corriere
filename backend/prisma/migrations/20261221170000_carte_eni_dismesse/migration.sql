-- Carte ENI dismesse: restano con lo storico ma escono dalla lista delle attive
ALTER TABLE "carte_eni" ADD COLUMN IF NOT EXISTS "dismessa_il" TIMESTAMP(3);
ALTER TABLE "carte_eni" ADD COLUMN IF NOT EXISTS "motivo_dismissione" TEXT;
