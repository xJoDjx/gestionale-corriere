-- Schede automezzo (consegna / riconsegna) con danni e franchigie
-- CreateTable
CREATE TABLE "schede_mezzi" (
    "id" TEXT NOT NULL,
    "mezzo_id" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "data" DATE NOT NULL,
    "padroncino_id" TEXT,
    "autista" TEXT,
    "km" INTEGER,
    "carburante" INTEGER,
    "dotazioni" JSONB,
    "note" TEXT,
    "compilata_da" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "schede_mezzi_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "schede_mezzi_danni" (
    "id" TEXT NOT NULL,
    "scheda_id" TEXT NOT NULL,
    "zona" TEXT NOT NULL,
    "descrizione" TEXT NOT NULL,
    "preesistente" BOOLEAN NOT NULL DEFAULT false,
    "franchigia" DECIMAL(10,2),
    "ordine" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "schede_mezzi_danni_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "schede_mezzi_mezzo_id_idx" ON "schede_mezzi"("mezzo_id");

-- CreateIndex
CREATE INDEX "schede_mezzi_padroncino_id_idx" ON "schede_mezzi"("padroncino_id");

-- CreateIndex
CREATE INDEX "schede_mezzi_danni_scheda_id_idx" ON "schede_mezzi_danni"("scheda_id");

-- AddForeignKey
ALTER TABLE "schede_mezzi" ADD CONSTRAINT "schede_mezzi_mezzo_id_fkey" FOREIGN KEY ("mezzo_id") REFERENCES "mezzi"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "schede_mezzi" ADD CONSTRAINT "schede_mezzi_padroncino_id_fkey" FOREIGN KEY ("padroncino_id") REFERENCES "padroncini"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "schede_mezzi_danni" ADD CONSTRAINT "schede_mezzi_danni_scheda_id_fkey" FOREIGN KEY ("scheda_id") REFERENCES "schede_mezzi"("id") ON DELETE CASCADE ON UPDATE CASCADE;

