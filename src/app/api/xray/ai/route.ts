import { NextRequest, NextResponse } from 'next/server';
import { DEFAULT_XRAY_AI_MODEL, getGeminiClient } from '@/server/geminiClient';
import type { XRayAiAction } from '@/src/types/xray';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const VALID_ACTIONS = new Set<XRayAiAction>([
  'explain',
  'debug',
  'recreate-react',
  'recreate-html',
  'custom',
]);

function buildPrompt(action: XRayAiAction, elementContext: string, customPrompt: string): string {
  const cappedContext =
    elementContext.length > 26_000
      ? `${elementContext.slice(0, 26_000)}\n/* context truncated */`
      : elementContext;

  switch (action) {
    case 'explain':
      return `Explain this inspected DOM element clearly for a frontend engineer. Cover its purpose, layout mechanics (Flexbox/Grid/positioning), key visual styles, accessibility observations, and any pseudo-elements or CSS variables involved.\n\nElement Context (JSON):\n\`\`\`json\n${cappedContext}\n\`\`\``;
    case 'debug':
      return `Audit this inspected DOM element for layout, CSS, responsiveness, contrast, box-model, and accessibility bugs. List concrete issues ranked by severity and provide exact CSS/HTML fixes.\n\nElement Context (JSON):\n\`\`\`json\n${cappedContext}\n\`\`\``;
    case 'recreate-react':
      return `Recreate this inspected DOM element as a clean, production-ready React + TypeScript + Tailwind CSS component. Preserve semantics, spacing, typography, layout structure, and accessibility attributes. Output the component inside a single \`\`\`tsx code block with a brief usage note.\n\nElement Context (JSON):\n\`\`\`json\n${cappedContext}\n\`\`\``;
    case 'recreate-html':
      return `Recreate this inspected DOM element as clean, semantic standalone HTML + CSS (including any ::before/::after pseudo-elements and CSS variables). Output the result inside a \`\`\`html code block.\n\nElement Context (JSON):\n\`\`\`json\n${cappedContext}\n\`\`\``;
    case 'custom':
    default:
      return `${customPrompt}\n\nElement Context (JSON):\n\`\`\`json\n${cappedContext}\n\`\`\``;
  }
}

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as {
    action?: unknown;
    elementContext?: unknown;
    prompt?: unknown;
    pageUrl?: unknown;
  };

  const action: XRayAiAction =
    typeof body.action === 'string' && VALID_ACTIONS.has(body.action as XRayAiAction)
      ? (body.action as XRayAiAction)
      : 'explain';

  const elementContext =
    typeof body.elementContext === 'string' ? body.elementContext.trim() : '';
  const customPrompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
  const pageUrl = typeof body.pageUrl === 'string' ? body.pageUrl.trim() : '';

  if (!elementContext) {
    return NextResponse.json(
      { ok: false, error: 'Select an element before sending context to AI.' },
      { status: 400 },
    );
  }

  if (action === 'custom' && !customPrompt) {
    return NextResponse.json(
      { ok: false, error: 'Enter a question or instruction for the AI assistant.' },
      { status: 400 },
    );
  }

  try {
    const ai = getGeminiClient();
    const input = buildPrompt(action, elementContext, customPrompt);
    const systemInstruction =
      'You are a senior frontend and browser DevTools engineer. Analyze inspected DOM elements concisely, accurately, and practically using markdown and fenced code blocks where helpful. Never invent styles or attributes that are not supported by the provided element context.';

    const interaction = await ai.interactions.create({
      model: DEFAULT_XRAY_AI_MODEL,
      input: pageUrl ? `Inspected URL: ${pageUrl}\n\n${input}` : input,
      system_instruction: systemInstruction,
      store: false,
    });

    const text = interaction.output_text?.trim() || '';
    if (!text) {
      throw new Error('The AI service returned an empty response. Please try again.');
    }

    return NextResponse.json({
      ok: true,
      text,
      model: DEFAULT_XRAY_AI_MODEL,
    });
  } catch (err) {
    const rawMsg =
      err instanceof Error ? err.message : 'Unable to complete AI inspection request.';
    const status = rawMsg.includes('GEMINI_API_KEY') ? 503 : 502;
    return NextResponse.json({ ok: false, error: rawMsg }, { status });
  }
}
