import { BackendClient } from '@/infrastructure/api/backend-client';
import { WebCryptoService } from '@/infrastructure/crypto/web-crypto-service';
import { logger } from '@/infrastructure/logging/logger';
import { HybridAuthRepository } from '@/infrastructure/storage/hybrid-auth-repository';
import { HybridWorkspaceRepository } from '@/infrastructure/storage/hybrid-workspace-repository';
import { LocalAuthRepository } from '@/infrastructure/storage/local-auth-repository';
import { LocalWorkspaceRepository } from '@/infrastructure/storage/local-workspace-repository';
import { HybridComputeEngine } from './hybrid-compute-engine';
import { WorkspaceUseCases } from './use-cases/workspace-use-cases';
import { WorkerComputeEngine } from './workers/worker-client';

/**
 * Composition Root (Dependency Inversion Principle).
 * Single place where concrete Infrastructure adapters are bound to Domain ports.
 */
const cryptoService = new WebCryptoService(logger);
const backendStatus = new BackendClient(logger);
const localAuthRepository = new LocalAuthRepository(cryptoService, logger);
const localWorkspaceRepository = new LocalWorkspaceRepository(
  cryptoService,
  logger
);
const authRepository = new HybridAuthRepository(
  backendStatus,
  localAuthRepository,
  logger
);
const workspaceRepository = new HybridWorkspaceRepository(
  backendStatus,
  localWorkspaceRepository,
  logger
);
const workerEngine = new WorkerComputeEngine(logger);
const computeEngine = new HybridComputeEngine(
  workerEngine,
  backendStatus,
  logger
);
const workspaceUseCases = new WorkspaceUseCases({
  repo: workspaceRepository,
  compute: computeEngine,
  crypto: cryptoService,
  logger,
});

export const appContainer = {
  logger,
  cryptoService,
  backendStatus,
  authRepository,
  workspaceRepository,
  computeEngine,
  workspaceUseCases,
} as const;
