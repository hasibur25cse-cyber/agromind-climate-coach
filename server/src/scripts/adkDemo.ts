/**
 * Google ADK demo (Track 3, 2026-12-12).
 *
 * Run:  npm run demo:adk --workspace=server
 *       npm run demo:adk --workspace=server -- "What is the rice price and yield?"
 *
 * With GEMINI_API_KEY (or the existing LLM_API_KEY) set, this runs the real
 * ADK LlmAgent + InMemoryRunner against Gemini with the AgroMind
 * market/yield/weather FunctionTools. Without a key it prints the honest
 * structured fallback and exits 0 — it never fabricates an agent answer.
 * Agent construction + tool execution are exercised either way.
 */
import { createAdkAdvisor, runAdkAdvisor, adkApiKey } from '../agents/adkAdvisor.js';
import { marketCropData } from '../agents/agentData.js';

async function main(): Promise<void> {
  const question = process.argv.slice(2).join(' ').trim() || 'What is the current rice price?';

  const { agent, tools } = await createAdkAdvisor();
  console.log(`ADK agent constructed: ${agent.name} (model: ${String(agent.model)})`);
  console.log(`Tools: ${tools.map((tool) => tool.name).join(', ')}`);

  const detailTool = tools.find((tool) => tool.name === 'market_crop_detail');
  if (detailTool) {
    const executed = (await (detailTool as unknown as { execute: (input: unknown) => Promise<unknown> }).execute({ cropKey: 'rice' })) as ReturnType<
      typeof marketCropData
    >;
    console.log(
      'Tool execute market_crop_detail(rice):',
      executed.found
        ? `found, latestPrice=${JSON.stringify(executed.latestPrice)}`
        : 'not found',
    );
  }

  console.log(adkApiKey() ? 'GEMINI_API_KEY/LLM_API_KEY present — running live ADK agent…' : 'No GEMINI_API_KEY/LLM_API_KEY — expecting honest fallback.');
  const result = await runAdkAdvisor({ question, language: 'en', userId: 'adk-demo' });
  console.log(`mode: ${result.mode}`);
  console.log(result.answer);
}

main().catch((error) => {
  console.error('ADK demo failed:', error);
  process.exit(1);
});
