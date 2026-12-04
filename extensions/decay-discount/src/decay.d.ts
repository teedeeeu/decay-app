// Types for decay.js, so the TypeScript app server can import the shared logic.
export type Tier = { value?: number; percentage?: number; startsAt?: string; afterHours?: number };
export type DecayConfig = {
  version: number;
  mode: "fixed" | "relative";
  valueType: "percentage" | "amount";
  tiers: Tier[];
  codePrefix?: string;
  endsAfterHours?: number;
  appliesTo: "all" | "collections" | "products";
  productIds?: string[];
  collectionIds?: string[];
  minimum?: { type: "none" | "subtotal" | "quantity"; value: number };
};
export type Problem = { code: string; field?: string; [k: string]: unknown };

export const CONFIG_VERSION: number;
export const MAX_FIXED_TIERS: number;
export const MAX_RELATIVE_TIERS: number;
export const FAR_FUTURE: string;
export const BLOCK_HOURS: number;
export const SAFETY_HOURS: number;
export const ALPHABET: string;
export const HOUR_DIGITS: number;
export const RANDOM_DIGITS: number;
export const PREFIX_PATTERN: RegExp;

export function daysFromCivil(y: number, m: number, d: number): number;
export function localHourIndex(dateStr: string, hour: number): number | null;
export function encodeBase32(n: number, digits: number): string | null;
export function decodeBase32(str: string): number | null;
export function makeCode(prefix: string, hourIndex: number, randomBytes: ArrayLike<number>): string;
export function parseCode(code: unknown, prefix: string): number | null;
export function validateConfig(cfg: unknown): Problem[];
export function configWarnings(cfg: unknown): Problem[];
export function tierValue(t: Tier): number;
export function sortedTiers(cfg: DecayConfig): Tier[];
export function buildInputVariables(cfg: DecayConfig): Record<string, unknown>;
export function pickFixedTier(cfg: DecayConfig, reached: boolean[]): Tier | null;
export function pickRelativeTier(cfg: DecayConfig, nowHour: number | null, issueHour: number | null): Tier | null;
export function currentBlockHour(localTime: Record<string, unknown>): number;
export function round2(n: number): number;
export function run(input: unknown): { operations: unknown[] };

export declare function blockErrors(cfg: any): { code: string; field: string }[];
export declare function roundUpToBlock(hours: number | string): number;
