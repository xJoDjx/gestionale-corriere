-- Foto collegate ai punti dei danni
-- AlterTable
ALTER TABLE "schede_mezzi_danni" ADD COLUMN     "foto_ids" TEXT[] DEFAULT ARRAY[]::TEXT[];

