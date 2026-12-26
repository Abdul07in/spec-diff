'use client';

import { useState } from 'react';
import {
  AlertCircle,
  Bug,
  Check,
  Code2,
  Copy,
  FileCode,
  Loader2,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import { Alert, AlertDescription } from '@/src/components/ui/alert';
import { Badge } from '@/src/components/ui/badge';
import { Button } from '@/src/components/ui/button';
import { Input } from '@/src/components/ui/input';
import type { XRayAiAction, XRayNode } from '@/src/types/xray';

interface XRayAiPanelProps {
  selectedNode: XRayNode | null;
  pageUrl: string;
  elementContextJson: string;
  onClose: () => void;
}

interface ParsedSegment {
  type: 'text' | 'code';
  content: string;
  lang?: string;
}

function parseMarkdownBlocks(raw: string): ParsedSegment[] {
  const segments: ParsedSegment[] = [];
  const regex = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(raw)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ type: 'text', content: raw.slice(lastIndex, match.index).trim() });
    }
    segments.push({
      type: 'code',
      lang: match[1] || 'text',
      content: match[2].trimEnd(),
    });
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < raw.length) {
    const rest = raw.slice(lastIndex).trim();
    if (rest) segments.push({ type: 'text', content: rest });
  }

  return segments;
}

const QUICK_ACTIONS: { id: XRayAiAction; label: string; icon: typeof Sparkles }[] = [
  { id: 'explain', label: 'Explain', icon: Sparkles },
  { id: 'debug', label: 'Debug', icon: Bug },
  { id: 'recreate-react', label: 'React', icon: Code2 },
  { id: 'recreate-html', label: 'HTML + CSS', icon: FileCode },
];

export function XRayAiPanel({
  selectedNode,
  pageUrl,
  elementContextJson,
  onClose,
}: XRayAiPanelProps) {
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [activeAction, setActiveAction] = useState<XRayAiAction | null>(null);
  const [responseText, setResponseText] = useState('');
  const [modelName, setModelName] = useState('');
  const [error, setError] = useState('');
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);

  const runAction = async (action: XRayAiAction, customText?: string) => {
    if (!selectedNode) return;
    if (action === 'custom' && !customText?.trim()) return;

    setLoading(true);
    setActiveAction(action);
    setError('');
    try {
      const res = await fetch('/api/xray/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          pageUrl,
          elementContext: elementContextJson,
          prompt: action === 'custom' ? customText?.trim() : undefined,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        text?: string;
        model?: string;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.text) {
        throw new Error(data.error || 'AI inspection request failed.');
      }
      setResponseText(data.text);
      setModelName(data.model || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach AI assistant.');
    } finally {
      setLoading(false);
    }
  };

  const copyCode = async (content: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedIdx(idx);
      window.setTimeout(() => setCopiedIdx(null), 1500);
    } catch {
      // Clipboard blocked in restricted browser contexts
    }
  };

  const segments = responseText ? parseMarkdownBlocks(responseText) : [];

  return (
    <div className="flex flex-col h-full border-t border-border bg-card">
      <div className="flex items-center justify-between px-3 py-2 border-b border-border shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles className="size-3.5 text-primary shrink-0" aria-hidden="true" />
          <span className="text-xs font-semibold text-foreground truncate">
            Element AI Assistant
          </span>
          {modelName && (
            <Badge variant="secondary" className="font-mono text-[10px] px-1.5 py-0 h-4 hidden sm:inline-flex">
              {modelName}
            </Badge>
          )}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          onClick={onClose}
          aria-label="Close AI assistant"
        >
          <X className="size-3.5" />
        </Button>
      </div>

      <div className="flex flex-wrap gap-1.5 px-3 py-2 border-b border-border bg-muted/25 shrink-0">
        {QUICK_ACTIONS.map((item) => {
          const Icon = item.icon;
          const isCurrent = loading && activeAction === item.id;
          return (
            <Button
              key={item.id}
              type="button"
              variant={isCurrent ? 'default' : 'outline'}
              size="xs"
              disabled={!selectedNode || loading}
              onClick={() => void runAction(item.id)}
              className="h-7 px-2 text-[11px]"
            >
              {isCurrent ? (
                <Loader2 className="size-3 animate-spin" />
              ) : (
                <Icon className="size-3" />
              )}
              {item.label}
            </Button>
          );
        })}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-3 py-2.5 space-y-2.5 text-xs">
        {!selectedNode ? (
          <div className="text-muted-foreground py-4 text-center">
            Select an element to explain, debug, or recreate it with AI.
          </div>
        ) : loading ? (
          <div className="flex items-center gap-2 text-primary py-4 justify-center font-medium">
            <Loader2 className="size-4 animate-spin" />
            Analyzing &lt;{selectedNode.tag}&gt; context...
          </div>
        ) : error ? (
          <Alert variant="destructive" className="py-2.5">
            <AlertCircle className="size-4" />
            <AlertDescription className="text-xs leading-relaxed">{error}</AlertDescription>
          </Alert>
        ) : segments.length === 0 ? (
          <div className="text-muted-foreground leading-relaxed">
            Use a quick action above or ask a question about{' '}
            <code className="font-mono text-foreground bg-muted px-1 py-0.5 rounded-xs">
              {selectedNode.selector}
            </code>
            . Full HTML, computed CSS, box model, layout, and hierarchy JSON are included automatically.
          </div>
        ) : (
          segments.map((seg, idx) =>
            seg.type === 'code' ? (
              <div
                key={idx}
                className="rounded-md border border-border bg-muted/40 overflow-hidden"
              >
                <div className="flex items-center justify-between px-2.5 py-1 bg-muted/70 border-b border-border">
                  <span className="font-mono text-[10px] uppercase text-muted-foreground">
                    {seg.lang || 'code'}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={() => void copyCode(seg.content, idx)}
                    className="h-5 px-1.5 text-[10px]"
                  >
                    {copiedIdx === idx ? (
                      <>
                        <Check className="size-3 text-emerald-700 dark:text-emerald-400" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="size-3" />
                        Copy
                      </>
                    )}
                  </Button>
                </div>
                <pre className="p-2.5 overflow-x-auto font-mono text-[11px] leading-relaxed text-foreground whitespace-pre">
                  {seg.content}
                </pre>
              </div>
            ) : (
              <div
                key={idx}
                className="text-foreground leading-relaxed whitespace-pre-wrap"
              >
                {seg.content}
              </div>
            ),
          )
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void runAction('custom', prompt);
        }}
        className="flex items-center gap-1.5 px-3 py-2 border-t border-border shrink-0"
      >
        <Input
          type="text"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Ask AI about this element..."
          aria-label="Ask AI about selected element"
          disabled={!selectedNode || loading}
          className="flex-1 min-w-0 h-8 text-xs"
        />
        <Button
          type="submit"
          size="icon-sm"
          disabled={!selectedNode || loading || !prompt.trim()}
          aria-label="Send prompt to AI"
        >
          <Send className="size-3.5" />
        </Button>
      </form>
    </div>
  );
}
