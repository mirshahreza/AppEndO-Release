import type {
  BuilderContext,
  BuilderPhase,
  BuilderRegistryEntry,
  BuilderResult,
  BuilderValidationResult,
  ResolveBuilderInput,
} from '../../../shared/api/contracts/endo/builderProtocol.types';
import type { EndoSemanticPlan } from '../../../shared/api/contracts/endo/semanticPlan.types';
import { DEFAULT_BUILDER_REGISTRY } from '../../../shared/api/contracts/endo/builderProtocol.types';
import { validateBuilderContextWithPlan } from '../../../shared/lib/endo/builderInputSufficiency';
import {
  createBuilderContextScaffold,
  resolveBuilderForOperation,
  validateBuilderContext,
} from '../../../shared/lib/endo/builderProtocolScaffold';
import {
  resolveWorkspaceMutationPath,
  runExecuteScaffold,
  runPreviewScaffold,
} from '../../../shared/lib/endo/builderExecuteScaffold';
import { resolveBuilderPrimitivePaths } from '../../../shared/lib/endo/builderPrimitivePaths';
import {
  runReconcileScaffold,
  runRollbackScaffold,
} from '../../../shared/lib/endo/builderReconcileScaffold';
import { runOrchestratedBuilderPhases } from '../../../shared/lib/endo/builderOrchestrationRunner';
import type { BuilderArtifactMutation } from '../../../shared/api/contracts/endo/builderProtocol.types';

class BuilderProtocolService {
  constructor(private registry: BuilderRegistryEntry[] = DEFAULT_BUILDER_REGISTRY) {}

  resolveBuilder(input: ResolveBuilderInput): BuilderRegistryEntry | null {
    return resolveBuilderForOperation(input, this.registry);
  }

  createContext(input: Parameters<typeof createBuilderContextScaffold>[0]): BuilderContext {
    return createBuilderContextScaffold(input);
  }

  /** AE-8.2/8.3 — validate, preview, execute, reconcile, and rollback scaffold phases. */
  runPhase(
    context: BuilderContext,
    phase: BuilderPhase,
    mutationPaths: string[] = [],
    executedMutations: BuilderArtifactMutation[] = [],
    rollbackData?: Record<string, unknown>,
    plan?: EndoSemanticPlan,
  ): BuilderResult {
    const paths = mutationPaths.length > 0
      ? mutationPaths
      : resolveBuilderPrimitivePaths(context.changeNode);

    if (phase === 'validate') {
      return validateBuilderContextWithPlan(
        context,
        paths,
        plan,
        validateBuilderContext,
      );
    }

    if (phase === 'preview') {
      const validation = this.runPhase(context, 'validate', paths, [], undefined, plan);
      if (validation.phase === 'validate' && !validation.ok) {
        return validation;
      }
      return runPreviewScaffold(context, paths);
    }

    if (phase === 'execute') {
      const validation = this.runPhase(context, 'validate', paths, [], undefined, plan);
      if (validation.phase === 'validate' && !validation.ok) {
        return validation;
      }
      return runExecuteScaffold(context, paths);
    }

    if (phase === 'reconcile') {
      const mutations = executedMutations.length > 0
        ? executedMutations
        : runExecuteScaffold(context, paths).mutations;
      return runReconcileScaffold(context, mutations);
    }

    if (phase === 'rollback') {
      return runRollbackScaffold(context, context.changeNode, rollbackData);
    }

    return {
      ok: false,
      phase: 'validate',
      errors: [`Phase ${phase} not implemented`],
      warnings: [],
    } satisfies BuilderValidationResult;
  }

  listRegistry(): BuilderRegistryEntry[] {
    return [...this.registry];
  }

  /** AE-8.2 — orchestrated validate → preview → execute → reconcile for one ChangeNode. */
  runOrchestratedPhases(context: BuilderContext, plan?: EndoSemanticPlan, mutationPaths: string[] = []) {
    const paths = mutationPaths.length > 0
      ? mutationPaths
      : resolveBuilderPrimitivePaths(context.changeNode);

    return runOrchestratedBuilderPhases((phase, executedMutations, rollbackData) => (
      this.runPhase(context, phase, paths, executedMutations, rollbackData, plan)
    ));
  }
}

export const builderProtocolService = new BuilderProtocolService();
