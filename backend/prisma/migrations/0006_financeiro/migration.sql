CREATE UNIQUE INDEX "Membership_tenantId_id_key" ON "Membership"("tenantId","id");
CREATE TABLE "Transaction" ("id" TEXT PRIMARY KEY, "tenantId" TEXT NOT NULL REFERENCES "Tenant"("id") ON DELETE CASCADE,
  "type" TEXT NOT NULL CHECK ("type" IN ('RECEITA','DESPESA','REEMBOLSO')), "category" TEXT NOT NULL, "description" TEXT NOT NULL,
  "amountCents" INTEGER NOT NULL CHECK ("amountCents" >= 0), "competence" TIMESTAMP(3) NOT NULL, "paidAt" TIMESTAMP(3),
  "status" TEXT NOT NULL DEFAULT 'PENDENTE' CHECK ("status" IN ('PENDENTE','PAGO','CANCELADO')), "membershipId" TEXT,
  FOREIGN KEY ("tenantId","membershipId") REFERENCES "Membership"("tenantId","id") ON DELETE CASCADE);
CREATE INDEX "Transaction_tenantId_competence_idx" ON "Transaction"("tenantId","competence");
GRANT SELECT, INSERT, UPDATE ON "Transaction" TO gym_app;
ALTER TABLE "Transaction" ENABLE ROW LEVEL SECURITY;
CREATE POLICY transaction_tenant ON "Transaction" TO gym_app USING ("tenantId" = current_setting('app.tenant_id', true));
