CREATE TABLE "WhatsappIntegration" ("tenantId" TEXT PRIMARY KEY REFERENCES "Tenant"("id") ON DELETE CASCADE, "phoneNumberId" TEXT NOT NULL);
CREATE UNIQUE INDEX "WhatsappIntegration_phoneNumberId_key" ON "WhatsappIntegration"("phoneNumberId");
ALTER TABLE "Message" ADD COLUMN "externalId" TEXT, ADD COLUMN "delivery" TEXT;
CREATE UNIQUE INDEX "Message_tenantId_externalId_key" ON "Message"("tenantId","externalId");
