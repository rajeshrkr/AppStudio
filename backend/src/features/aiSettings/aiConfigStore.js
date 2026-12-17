'use strict';
/**
 * AI configuration storage. All access goes through MobileCode_AIConfig_Get_sp / MobileCode_AIConfig_Save_sp
 * (database/sps/330_MobileCode_AIConfig_sp.sql); used by AI Settings and AI App Designer.
 */
const { executeProcedureSingle, param } = require('../../shared/db/procedureClient');

/** The saved row ({ Enabled, Provider, ModelName, TimeoutMs, EncryptedApiKey, UpdatedAt }) or null. */
async function getAIConfig(ctx = {}) {
  return (await executeProcedureSingle('MobileCode_AIConfig_Get_sp', [], ctx)) || null;
}

/** Saves the configuration; encryptedApiKey null keeps the saved key. Returns the saved row. */
async function saveAIConfig({ enabled, projectManagerAIEnabled, provider, model, timeoutMs, encryptedApiKey }, ctx = {}) {
  return executeProcedureSingle(
    'MobileCode_AIConfig_Save_sp',
    [
      param.bit('Enabled', enabled),
      param.bit('ProjectManagerAIEnabled', projectManagerAIEnabled),
      param.nvarchar('Provider', provider, 40),
      param.nvarchar('ModelName', model, 100),
      param.int('TimeoutMs', timeoutMs),
      param.nvarchar('EncryptedApiKey', encryptedApiKey ?? null),
    ],
    ctx,
  );
}

module.exports = { getAIConfig, saveAIConfig };
