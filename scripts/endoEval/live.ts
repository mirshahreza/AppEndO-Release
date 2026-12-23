/** The app's own runtime in this process, for a live run with the configured models. */
export const startLiveRuntime = async (model?: string) => {
  const { initializeFullServerRuntime } = await import('../../src/server/bootstrapFullRuntime');
  const { SETTINGS_PATH } = await import('../../src/server/config/settingsFile');
  const { findAuthUserByUsername } = await import('../../src/server/domain/users/userRepository');
  const { aiManager } = await import('../../src/core/ai/AiManager');
  const { closeControlPlanePool } = await import('../../src/server/db/controlPlane');
  const { closeControlPlaneSequelize } = await import('../../src/server/db/controlPlaneSequelize');
  await initializeFullServerRuntime(SETTINGS_PATH);
  const modelId = model ?? aiManager.getSettings()?.defaultModelId;
  if (!modelId) throw new Error('No model: pass --model or set a default model in AI settings.');
  const admin = await findAuthUserByUsername('admin');
  if (!admin) throw new Error('User "admin" not found.');
  return {
    aiManager,
    modelId,
    adminId: admin.id,
    close: async () => {
      await closeControlPlaneSequelize().catch(() => undefined);
      await closeControlPlanePool().catch(() => undefined);
    },
  };
};
