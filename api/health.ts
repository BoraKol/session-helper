import { pingDatabase } from '../server/db.js';
import { isDatabaseConfigured, isGeminiConfigured } from '../server/env.js';
import { getSharedGeminiRouter } from '../server/gemini-service.js';
import { jsonResponse, logServerError } from '../server/http.js';

export async function GET(): Promise<Response> {
  const aiEnabled = isGeminiConfigured();
  const routerSnapshot = getSharedGeminiRouter().getSnapshot();
  const aiInfo = {
    enabled: aiEnabled,
    minModel: routerSnapshot.minFloorModel,
    loadLevel: routerSnapshot.loadLevel,
    pool: routerSnapshot.activePool,
  };

  if (!isDatabaseConfigured()) {
    return jsonResponse({
      ok: true,
      storage: 'local-only',
      ready: false,
      ai: aiInfo,
      message:
        'DATABASE_URL tanımlı değil; uygulama yerel tarayıcı depolamasında çalışır.',
    });
  }

  try {
    const ping = await pingDatabase();
    return jsonResponse({
      ok: true,
      storage: 'neon-postgres',
      ready: ping.ready,
      latencyMs: ping.latencyMs,
      ai: aiInfo,
    });
  } catch (err) {
    logServerError('health', err);
    return jsonResponse(
      {
        ok: false,
        storage: 'neon-postgres',
        ready: false,
        ai: aiInfo,
        error: 'Neon PostgreSQL bağlantısı doğrulanamadı.',
      },
      503
    );
  }
}
