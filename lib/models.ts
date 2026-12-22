// Which model answers, with which fallback, and how much it costs.
import { anthropic } from "@ai-sdk/anthropic";
import { google } from "@ai-sdk/google";
import { openai } from "@ai-sdk/openai";
import type { LanguageModel } from "ai";

export type ModelOption = {
  id: string;
  role: string; // label the user sees on screen (Spanish)
  provider: "anthropic" | "google" | "openai";
  model: LanguageModel;
  // USD per million tokens, list price checked on 2026-12-21. Recheck before quoting.
  price: { input: number; output: number };
};

const API_KEYS = {
  anthropic: "ANTHROPIC_API_KEY",
  google: "GOOGLE_GENERATIVE_AI_API_KEY",
  openai: "OPENAI_API_KEY",
} as const;

export const MODELS = {
  sonnet: { id: "claude-sonnet-5-6", role: "Modelo principal", provider: "anthropic", model: anthropic("claude-sonnet-5-6"), price: { input: 2, output: 10 } },
  opus: { id: "claude-opus-5-6", role: "Modelo de análisis", provider: "anthropic", model: anthropic("claude-opus-5-6"), price: { input: 4, output: 20 } },
  gemini: { id: "gemini-3.8-flash", role: "Modelo de respaldo", provider: "google", model: google("gemini-3.8-flash"), price: { input: 0.75, output: 3.75 } },
  gpt: { id: "gpt-6.2-sol", role: "Segundo respaldo", provider: "openai", model: openai("gpt-6.2-sol"), price: { input: 2, output: 10 } },
} satisfies Record<string, ModelOption>;

export const hasApiKey = (o: ModelOption) => Boolean(process.env[API_KEYS[o.provider]]?.trim());

// Simple, explainable rule: a fast model for everyday questions and a stronger one for deep analysis.
// If a provider fails, another one answers. A provider without a key is skipped.
export function route(deep: boolean): ModelOption[] {
  const order = deep
    ? [MODELS.opus, MODELS.gemini, MODELS.gpt]
    : [MODELS.sonnet, MODELS.opus, MODELS.gemini, MODELS.gpt];
  return order.filter(hasApiKey);
}

export const costUsd = (o: ModelOption, inputTokens: number, outputTokens: number) =>
  (inputTokens * o.price.input + outputTokens * o.price.output) / 1_000_000;
