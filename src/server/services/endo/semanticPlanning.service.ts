import type { BuildContextPackInput } from '../../../shared/api/contracts/endo/contextPack.types';
import type { EndoSemanticPlan } from '../../../shared/api/contracts/endo/semanticPlan.types';
import { compileChangeGraphFromPlan } from '../../../shared/lib/endo/changeGraphCompiler';
import {
  buildSemanticPlan,
  buildSemanticPlanScaffold,
  summarizeSemanticPlan,
} from '../../../shared/lib/endo/semanticPlanBuilder';
import { contextIntelligenceService } from './contextIntelligence.service';
import { enrichContextPackForServerFunctionUiPlanning } from '../../../shared/lib/endo/serverFunctionUiPlanner';
import { ChangeGraphCompileForbiddenError } from '../../../shared/lib/endo/changeGraphCompiler';

class SemanticPlanningService {
  buildPlanFromContextInput(input: BuildContextPackInput): {
    contextPack: ReturnType<typeof contextIntelligenceService.buildRunContextPack>;
    plan: EndoSemanticPlan;
    planSummary: ReturnType<typeof summarizeSemanticPlan>;
    changeGraph: ReturnType<typeof compileChangeGraphFromPlan>;
  } {
    const contextPack = enrichContextPackForServerFunctionUiPlanning(
      contextIntelligenceService.buildRunContextPack({
        applicationScope: input.applicationScope,
        pageContext: input.pageContext,
        userPrompt: input.userPrompt,
        correlationId: input.correlationId,
        intentId: input.intentId,
      }),
    );
    const plan = buildSemanticPlan({
      applicationScope: input.applicationScope,
      contextPack,
      userPrompt: input.userPrompt,
      intentId: input.intentId,
    });
    let changeGraph;
    try {
      changeGraph = compileChangeGraphFromPlan(plan);
    } catch (error) {
      if (!(error instanceof ChangeGraphCompileForbiddenError)) {
        throw error;
      }
      changeGraph = undefined;
    }

    return {
      contextPack,
      plan,
      planSummary: summarizeSemanticPlan(plan),
      changeGraph,
    };
  }
}

export const semanticPlanningService = new SemanticPlanningService();
