-- Schede automezzo: punti dei danni sul disegno, data/ora di inserimento, pulizia, pneumatici, lucchetti
-- AlterTable
ALTER TABLE "schede_mezzi" ADD COLUMN     "n_lucchetti" INTEGER,
ADD COLUMN     "pneumatici" TEXT,
ADD COLUMN     "pulizia" TEXT;

-- AlterTable
ALTER TABLE "schede_mezzi_danni" ADD COLUMN     "inserito_il" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "vista" TEXT,
ADD COLUMN     "x" DOUBLE PRECISION,
ADD COLUMN     "y" DOUBLE PRECISION;

