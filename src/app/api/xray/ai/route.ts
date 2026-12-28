import { NextRequest } from 'next/server';
import { DEFAULT_XRAY_AI_MODEL, getGeminiClient } from '@/server/geminiClient';
import {
  apiError,
  apiSuccess,
  safeErrorMessage,
  zodErrorResponse,
} from '@/src/server/api/response';
import { guardApiRequest } from '@/src/server/security/requestGuard';
import {
  MAX_AI_JSON_BYTES,
  parseJsonBodyWithLimit,
  xrayAiSchema,
} from '@/src/server/validation/apiSchemas';
import type { XRayAiAction } from '@/src/types/xray';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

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
  const denied = guardApiRequest(req);
  if (denied) return denied;

  const rawBody = await parseJsonBodyWithLimit(req, MAX_AI_JSON_BYTES);
  if (!rawBody.ok) return rawBody.response;

  const parsedInput = xrayAiSchema.safeParse(rawBody.data);
  if (!parsedInput.success) return zodErrorResponse(parsedInput.error);

  const { action, elementContext, prompt: customPrompt, pageUrl } = parsedInput.data;

  if (action === 'custom' && !customPrompt) {
    return apiError('Enter a question or instruction for the AI assistant.', {
      status: 400,
      code: 'VALIDATION_ERROR',
    });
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
      return apiError('The AI service returned an empty response. Please try again.', {
        status: 502,
        code: 'UPSTREAM_ERROR',
      });
    }

    return apiSuccess({
      text,
      model: DEFAULT_XRAY_AI_MODEL,
    });
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : '';
    if (rawMsg.includes('GEMINI_API_KEY')) {
      return apiError('AI inspection is not configured on this server.', {
        status: 503,
        code: 'AUTH_REQUIRED',
      });
    }
    return apiError(
      safeErrorMessage(err, 'Unable to complete AI inspection request.'),
      {
        status: 502,
        code: 'UPSTREAM_ERROR',
      },
    );
  }
}
