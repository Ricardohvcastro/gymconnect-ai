CREATE TABLE "PrivacyRequest" ("id" TEXT PRIMARY KEY, "tenantId" TEXT NOT NULL, "customerId" TEXT NOT NULL, "type" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'ABERTA',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "closedAt" TIMESTAMP(3),
  FOREIGN KEY ("tenantId","customerId") REFERENCES "Customer"("tenantId","id") ON DELETE CASCADE);
CREATE TABLE "Consent" ("id" TEXT PRIMARY KEY, "tenantId" TEXT NOT NULL, "customerId" TEXT NOT NULL, "purpose" TEXT NOT NULL, "granted" BOOLEAN NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("tenantId","customerId") REFERENCES "Customer"("tenantId","id") ON DELETE CASCADE);
CREATE TABLE "Retention" ("tenantId" TEXT PRIMARY KEY REFERENCES "Tenant"("id") ON DELETE CASCADE, "months" INTEGER NOT NULL CHECK ("months" > 0));
GRANT DELETE ON "Message", "Conversation" TO gym_app;
GRANT SELECT, INSERT, UPDATE ON "PrivacyRequest" TO gym_app; ALTER TABLE "PrivacyRequest" ENABLE ROW LEVEL SECURITY; CREATE POLICY PrivacyRequest_tenant ON "PrivacyRequest" TO gym_app USING ("tenantId" = current_setting('app.tenant_id', true));
GRANT SELECT, INSERT, UPDATE ON "Consent" TO gym_app; ALTER TABLE "Consent" ENABLE ROW LEVEL SECURITY; CREATE POLICY Consent_tenant ON "Consent" TO gym_app USING ("tenantId" = current_setting('app.tenant_id', true));
GRANT SELECT, INSERT, UPDATE ON "Retention" TO gym_app; ALTER TABLE "Retention" ENABLE ROW LEVEL SECURITY; CREATE POLICY Retention_tenant ON "Retention" TO gym_app USING ("tenantId" = current_setting('app.tenant_id', true));
