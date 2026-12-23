-- Vendita dei mezzi: acquirente, data, prezzo e note
ALTER TABLE "mezzi" ADD COLUMN "vendita_acquirente" TEXT;
ALTER TABLE "mezzi" ADD COLUMN "vendita_partita_iva" TEXT;
ALTER TABLE "mezzi" ADD COLUMN "vendita_data" TIMESTAMP(3);
ALTER TABLE "mezzi" ADD COLUMN "vendita_prezzo" DECIMAL(10,2);
ALTER TABLE "mezzi" ADD COLUMN "vendita_note" TEXT;
