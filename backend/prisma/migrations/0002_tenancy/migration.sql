ALTER TABLE "User" ALTER COLUMN "tenantId" DROP NOT NULL,
  ADD COLUMN "permissions" TEXT[] DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "active" BOOLEAN NOT NULL DEFAULT true,
  ADD CONSTRAINT "User_role_check" CHECK ("role" IN ('SUPER_ADMIN','ADMIN','COLABORADOR') AND (("role" = 'SUPER_ADMIN') = ("tenantId" IS NULL)));
CREATE TABLE "AuditLog" ("id" TEXT PRIMARY KEY, "tenantId" TEXT NOT NULL, "actorId" TEXT NOT NULL, "action" TEXT NOT NULL,
  "targetId" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX "AuditLog_tenantId_createdAt_idx" ON "AuditLog"("tenantId","createdAt");

-- papel restrito usado nas rotas da academia: sujeito ao RLS
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'gym_app') THEN CREATE ROLE gym_app NOLOGIN; END IF;
END $$;
GRANT gym_app TO CURRENT_USER;
GRANT USAGE ON SCHEMA public TO gym_app;
GRANT SELECT ON "Tenant" TO gym_app;
GRANT SELECT, INSERT, UPDATE ON "User" TO gym_app;
GRANT SELECT, INSERT ON "AuditLog" TO gym_app;
ALTER TABLE "Tenant" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "User" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AuditLog" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_self ON "Tenant" TO gym_app USING ("id" = current_setting('app.tenant_id', true));
CREATE POLICY user_tenant ON "User" TO gym_app USING ("tenantId" = current_setting('app.tenant_id', true));
CREATE POLICY audit_tenant ON "AuditLog" TO gym_app USING ("tenantId" = current_setting('app.tenant_id', true));
