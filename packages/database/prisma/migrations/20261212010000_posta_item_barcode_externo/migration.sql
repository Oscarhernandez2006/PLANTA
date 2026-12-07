ALTER TABLE "posta_receipt_item" ADD COLUMN "barcode_externo" TEXT;

CREATE INDEX "posta_receipt_item_plant_id_barcode_externo_idx" ON "posta_receipt_item"("plant_id", "barcode_externo");
