import { buildModeInstructions, buildStagePrompt } from './systemPrompt.js';
import { invokeProvider } from './providers.js';
import { buildDemoResponse, detectLanguageFromPrompt } from './demoGenerator.js';
import { recordUsage } from './store.js';

const ROLE_BY_INDEX = ['generator', 'reviewer', 'optimizer'];
const ROLE_LABEL_BY_ROLE = {
  generator: 'Primary Code Generator',
  reviewer: 'Code Reviewer',
  optimizer: 'Code Optimizer & Explainer',
};

function estimateCostUsd(providerConfig, inputTokens, outputTokens) {
  const inCost = ((inputTokens || 0) / 1000) * (providerConfig.costPer1kInput || 0);
  const outCost = ((outputTokens || 0) / 1000) * (providerConfig.costPer1kOutput || 0);
  return Number((inCost + outCost).toFixed(6));
}

function isSimplePrompt(mode, userPrompt, maxChars) {
  const len = (userPrompt || '').trim().length;
  if (mode === 'explain' && len <= maxChars) return true;
  if (mode === 'generate' && len <= maxChars) {
    const complexKeywords =
      /(api|backend|full[- ]?stack|auth|database|sql schema|docker|microservice|deploy|game|ml|machine learning|react|next\.js|android|ios|flutter)/i;
    if (!complexKeywords.test(userPrompt)) return true;
  }
  return false;
}

async function runWithRetry(providerId, params, maxRetries) {
  let lastError;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      return await invokeProvider(providerId, params);
    } catch (err) {
      lastError = err;
      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
      }
    }
  }
  throw lastError;
}

function normalizeStructuredResult(raw, mode, fallbackLanguage) {
  const safe = raw && typeof raw === 'object' ? raw : {};
  const programmingLanguage = safe.programmingLanguage || fallbackLanguage || 'Python';

  if (mode === 'generate') {
    return {
      programmingLanguage,
      understanding: safe.understanding || '',
      code: safe.code || '',
      explanation: safe.explanation || '',
      dependencies: safe.dependencies || 'None (standard library)',
      howToRun: safe.howToRun || '',
    };
  }

  if (mode === 'fix') {
    return {
      programmingLanguage,
      errorAnalysis: safe.errorAnalysis || '',
      identifiedProblems: safe.identifiedProblems || '',
      code: safe.code || '',
      changesMade: safe.changesMade || '',
      howToRun: safe.howToRun || '',
    };
  }

  return {
    programmingLanguage,
    codeOverview: safe.codeOverview || '',
    lineByLine: safe.lineByLine || '',
    workingLogic: safe.workingLogic || '',
    example: safe.example || '',
    expectedOutput: safe.expectedOutput || '',
    code: safe.code || '',
  };
}

export async function runOrchestration({
  config,
  mode,
  userPrompt,
  errorMessage,
  language,
  responseLanguage,
  forceFullPipeline = false,
}) {
  const startedAt = Date.now();
  const fallbackLanguage = detectLanguageFromPrompt(userPrompt, language);
  const systemPrompt = buildModeInstructions(mode, language, responseLanguage);

  // Build ordered active providers that have both enabled=true and an API key
  const orderedIds = Array.isArray(config.executionOrder)
    ? config.executionOrder
    : ['openai', 'gemini', 'claude'];

  // Ensure primaryProvider goes first if configured and enabled
  const prioritized = [
    config.primaryProvider,
    ...orderedIds.filter((id) => id !== config.primaryProvider),
  ];

  const available = prioritized.filter((id) => {
    const p = config.providers[id];
    return p && p.enabled && Boolean(p.apiKey);
  });

  const steps = [];
  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  let totalCostUsd = 0;

  // Demo mode fallback if no provider has an API key configured
  if (available.length === 0) {
    const demoResult = buildDemoResponse({
      mode,
      userPrompt,
      errorMessage,
      language,
      responseLanguage,
    });
    const latencyMs = Date.now() - startedAt;
    const demoStep = {
      stage: 1,
      provider: 'demo',
      providerName: 'Demo Mode (No API Keys Configured)',
      model: 'local-demo-template',
      role: 'generator',
      roleLabel: 'Fallback Template',
      status: 'success',
      latencyMs,
      inputTokens: 0,
      outputTokens: 0,
      costUsd: 0,
      note: 'Add OpenAI, Gemini, or Claude API key in Admin Panel to run live 3-LLM orchestration.',
    };
    steps.push(demoStep);

    recordUsage({
      mode,
      programmingLanguage: demoResult.programmingLanguage,
      promptPreview: userPrompt.slice(0, 80),
      demoMode: true,
      costOptimized: false,
      totalTokens: 0,
      totalCostUsd: 0,
      latencyMs,
      steps,
    });

    return {
      mode,
      originalPrompt: userPrompt,
      errorMessage: errorMessage || '',
      requestedLanguage: language || 'Auto',
      responseLanguage: responseLanguage || 'Auto',
      demoMode: true,
      costOptimized: false,
      disclaimer:
        'Demo Mode is active because no live LLM API keys are configured. Generated code has NOT been automatically executed or tested.',
      totalLatencyMs: latencyMs,
      totalTokens: 0,
      totalCostUsd: 0,
      steps,
      result: demoResult,
    };
  }

  // Cost optimization: skip secondary stages for simple prompts when enabled
  const simple = !forceFullPipeline && config.costOptimization && isSimplePrompt(mode, userPrompt, config.simplePromptMaxChars);
  const pipelineIds = simple ? [available[0]] : available;
  const skippedIds = simple ? available.slice(1) : [];

  let currentOutput = null;

  for (let i = 0; i < pipelineIds.length; i += 1) {
    const providerId = pipelineIds[i];
    const providerCfg = config.providers[providerId];
    const role = ROLE_BY_INDEX[Math.min(i, 2)];
    const stageStart = Date.now();

    const stagePrompt = buildStagePrompt({
      role: currentOutput ? role : 'generator',
      mode,
      userPrompt,
      errorMessage,
      previousOutput: currentOutput,
      language,
      responseLanguage,
    });

    try {
      const response = await runWithRetry(
        providerId,
        {
          apiKey: providerCfg.apiKey,
          model: providerCfg.model,
          systemPrompt,
          userPrompt: stagePrompt,
          timeoutMs: config.requestTimeoutMs || 25000,
        },
        config.maxRetries ?? 1
      );

      const costUsd = estimateCostUsd(providerCfg, response.inputTokens, response.outputTokens);
      totalInputTokens += response.inputTokens;
      totalOutputTokens += response.outputTokens;
      totalCostUsd += costUsd;
      currentOutput = normalizeStructuredResult(response.parsed, mode, fallbackLanguage);

      steps.push({
        stage: i + 1,
        provider: providerId,
        providerName: providerCfg.name,
        model: providerCfg.model,
        role: currentOutput && i > 0 ? role : 'generator',
        roleLabel: ROLE_LABEL_BY_ROLE[i > 0 ? role : 'generator'],
        status: 'success',
        latencyMs: Date.now() - stageStart,
        inputTokens: response.inputTokens,
        outputTokens: response.outputTokens,
        costUsd,
      });
    } catch (err) {
      steps.push({
        stage: i + 1,
        provider: providerId,
        providerName: providerCfg.name,
        model: providerCfg.model,
        role,
        roleLabel: ROLE_LABEL_BY_ROLE[role],
        status: 'failed',
        latencyMs: Date.now() - stageStart,
        inputTokens: 0,
        outputTokens: 0,
        costUsd: 0,
        error: err.message,
      });

      // If Stage 1 failed, try configured fallback provider immediately
      if (!currentOutput && config.fallbackProvider && config.fallbackProvider !== providerId) {
        const fbCfg = config.providers[config.fallbackProvider];
        if (fbCfg && fbCfg.enabled && fbCfg.apiKey && !pipelineIds.includes(config.fallbackProvider)) {
          const fbStart = Date.now();
          try {
            const fbResp = await runWithRetry(
              config.fallbackProvider,
              {
                apiKey: fbCfg.apiKey,
                model: fbCfg.model,
                systemPrompt,
                userPrompt: buildStagePrompt({
                  role: 'generator',
                  mode,
                  userPrompt,
                  errorMessage,
                  language,
                  responseLanguage,
                }),
                timeoutMs: config.requestTimeoutMs || 25000,
              },
              0
            );
            const fbCost = estimateCostUsd(fbCfg, fbResp.inputTokens, fbResp.outputTokens);
            totalInputTokens += fbResp.inputTokens;
            totalOutputTokens += fbResp.outputTokens;
            totalCostUsd += fbCost;
            currentOutput = normalizeStructuredResult(fbResp.parsed, mode, fallbackLanguage);
            steps.push({
              stage: i + 1,
              provider: config.fallbackProvider,
              providerName: `${fbCfg.name} (Fallback)`,
              model: fbCfg.model,
              role: 'generator',
              roleLabel: 'Fallback Provider',
              status: 'success',
              latencyMs: Date.now() - fbStart,
              inputTokens: fbResp.inputTokens,
              outputTokens: fbResp.outputTokens,
              costUsd: fbCost,
            });
          } catch (fbErr) {
            steps.push({
              stage: i + 1,
              provider: config.fallbackProvider,
              providerName: `${fbCfg.name} (Fallback)`,
              model: fbCfg.model,
              role: 'generator',
              roleLabel: 'Fallback Provider',
              status: 'failed',
              latencyMs: Date.now() - fbStart,
              inputTokens: 0,
              outputTokens: 0,
              costUsd: 0,
              error: fbErr.message,
            });
          }
        }
      }
    }
  }

  for (const skippedId of skippedIds) {
    const p = config.providers[skippedId];
    steps.push({
      stage: steps.length + 1,
      provider: skippedId,
      providerName: p.name,
      model: p.model,
      role: 'skipped',
      roleLabel: 'Skipped (Cost Optimization)',
      status: 'skipped',
      latencyMs: 0,
      inputTokens: 0,
      outputTokens: 0,
      costUsd: 0,
      note: `Skipped for simple prompt (≤ ${config.simplePromptMaxChars} chars).`,
    });
  }

  if (!currentOutput) {
    const errors = steps
      .filter((s) => s.status === 'failed')
      .map((s) => `${s.providerName}: ${s.error}`)
      .join(' | ');
    throw new Error(`All configured LLM providers failed. ${errors}`);
  }

  const totalLatencyMs = Date.now() - startedAt;
  const totalTokens = totalInputTokens + totalOutputTokens;
  const roundedCost = Number(totalCostUsd.toFixed(6));

  recordUsage({
    mode,
    programmingLanguage: currentOutput.programmingLanguage,
    promptPreview: userPrompt.slice(0, 80),
    demoMode: false,
    costOptimized: simple,
    totalTokens,
    totalCostUsd: roundedCost,
    latencyMs: totalLatencyMs,
    steps,
  });

  return {
    mode,
    originalPrompt: userPrompt,
    errorMessage: errorMessage || '',
    requestedLanguage: language || 'Auto',
    responseLanguage: responseLanguage || 'Auto',
    demoMode: false,
    costOptimized: simple,
    disclaimer:
      'Code is generated, reviewed, and explained by AI models and has NOT been automatically executed or tested.',
    totalLatencyMs,
    totalTokens,
    totalCostUsd: roundedCost,
    steps,
    result: currentOutput,
  };
}
