CREATE TABLE "Plan" ("id" TEXT PRIMARY KEY, "tenantId" TEXT NOT NULL REFERENCES "Tenant"("id") ON UPDATE CASCADE, "name" TEXT NOT NULL,
  "priceCents" INTEGER NOT NULL CHECK ("priceCents" >= 0), "durationMonths" INTEGER NOT NULL CHECK ("durationMonths" > 0), "active" BOOLEAN NOT NULL DEFAULT true);
CREATE UNIQUE INDEX "Plan_tenantId_id_key" ON "Plan"("tenantId","id");
CREATE TABLE "Customer" ("id" TEXT PRIMARY KEY, "tenantId" TEXT NOT NULL REFERENCES "Tenant"("id") ON UPDATE CASCADE, "name" TEXT NOT NULL,
  "phone" TEXT NOT NULL, "origin" TEXT, "stage" TEXT NOT NULL DEFAULT 'NOVO', "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE UNIQUE INDEX "Customer_tenantId_id_key" ON "Customer"("tenantId","id");
CREATE UNIQUE INDEX "Customer_tenantId_phone_key" ON "Customer"("tenantId","phone");
CREATE TABLE "Membership" ("id" TEXT PRIMARY KEY, "tenantId" TEXT NOT NULL, "customerId" TEXT NOT NULL, "planId" TEXT NOT NULL,
  "priceCents" INTEGER NOT NULL, "startDate" TIMESTAMP(3) NOT NULL, "endDate" TIMESTAMP(3) NOT NULL, "status" TEXT NOT NULL DEFAULT 'ATIVA',
  "canceledAt" TIMESTAMP(3), "cancelReason" TEXT, "createdById" TEXT NOT NULL,
  FOREIGN KEY ("tenantId","customerId") REFERENCES "Customer"("tenantId","id") ON UPDATE CASCADE,
  FOREIGN KEY ("tenantId","planId") REFERENCES "Plan"("tenantId","id") ON UPDATE CASCADE);
CREATE INDEX "Membership_tenantId_customerId_idx" ON "Membership"("tenantId","customerId");
CREATE UNIQUE INDEX "Membership_uma_ativa" ON "Membership"("customerId") WHERE "status" = 'ATIVA';
GRANT SELECT, INSERT, UPDATE ON "Plan" TO gym_app; ALTER TABLE "Plan" ENABLE ROW LEVEL SECURITY;
CREATE POLICY Plan_tenant ON "Plan" TO gym_app USING ("tenantId" = current_setting('app.tenant_id', true));
GRANT SELECT, INSERT, UPDATE ON "Customer" TO gym_app; ALTER TABLE "Customer" ENABLE ROW LEVEL SECURITY;
CREATE POLICY Customer_tenant ON "Customer" TO gym_app USING ("tenantId" = current_setting('app.tenant_id', true));
GRANT SELECT, INSERT, UPDATE ON "Membership" TO gym_app; ALTER TABLE "Membership" ENABLE ROW LEVEL SECURITY;
CREATE POLICY Membership_tenant ON "Membership" TO gym_app USING ("tenantId" = current_setting('app.tenant_id', true));
