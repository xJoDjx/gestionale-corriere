-- Aliquota IVA della vendita (il prezzo di vendita è l'imponibile)
ALTER TABLE "mezzi" ADD COLUMN "vendita_iva_perc" DECIMAL(5,2);
