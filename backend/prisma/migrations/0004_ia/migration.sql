CREATE TABLE "AiConfig" ("tenantId" TEXT PRIMARY KEY REFERENCES "Tenant"("id") ON DELETE CASCADE, "agentName" TEXT NOT NULL DEFAULT 'Assistente',
  "tone" TEXT NOT NULL DEFAULT 'cordial e objetivo', "info" TEXT NOT NULL DEFAULT '');
CREATE TABLE "Conversation" ("id" TEXT PRIMARY KEY, "tenantId" TEXT NOT NULL, "customerId" TEXT NOT NULL, "mode" TEXT NOT NULL DEFAULT 'IA',
  FOREIGN KEY ("tenantId","customerId") REFERENCES "Customer"("tenantId","id") ON DELETE CASCADE);
CREATE UNIQUE INDEX "Conversation_tenantId_customerId_key" ON "Conversation"("tenantId","customerId");
CREATE UNIQUE INDEX "Conversation_tenantId_id_key" ON "Conversation"("tenantId","id");
CREATE TABLE "Message" ("id" TEXT PRIMARY KEY, "tenantId" TEXT NOT NULL, "conversationId" TEXT NOT NULL, "author" TEXT NOT NULL, "text" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("tenantId","conversationId") REFERENCES "Conversation"("tenantId","id") ON DELETE CASCADE);
CREATE INDEX "Message_tenantId_conversationId_createdAt_idx" ON "Message"("tenantId","conversationId","createdAt");
GRANT SELECT, INSERT, UPDATE ON "AiConfig" TO gym_app; ALTER TABLE "AiConfig" ENABLE ROW LEVEL SECURITY; CREATE POLICY AiConfig_tenant ON "AiConfig" TO gym_app USING ("tenantId" = current_setting('app.tenant_id', true));
GRANT SELECT, INSERT, UPDATE ON "Conversation" TO gym_app; ALTER TABLE "Conversation" ENABLE ROW LEVEL SECURITY; CREATE POLICY Conversation_tenant ON "Conversation" TO gym_app USING ("tenantId" = current_setting('app.tenant_id', true));
GRANT SELECT, INSERT, UPDATE ON "Message" TO gym_app; ALTER TABLE "Message" ENABLE ROW LEVEL SECURITY; CREATE POLICY Message_tenant ON "Message" TO gym_app USING ("tenantId" = current_setting('app.tenant_id', true));
