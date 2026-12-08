import type { Plugin } from 'vite';

export interface DevDemoAccountsPluginOptions {
  accountsFile?: string;
  inlineJson?: string;
  webDir?: string;
}

export interface ParsedDevDemoCredential {
  email: string;
  password: string;
}

export interface DevDemoAccessInput {
  serverHost?: string | boolean;
  listeningAddress?: string;
  listeningPort?: number;
  remoteAddress?: string;
  headers?: Record<string, string | string[] | undefined>;
}

export interface DevDemoAccessResult {
  allowed: boolean;
  reason: string | null;
}

export function isLoopbackConfigHost(host?: string | boolean): boolean;
export function isLoopbackAddress(address?: string): boolean;
export function evaluateDevDemoAccess(
  input: DevDemoAccessInput,
): DevDemoAccessResult;
export function isBlockedCredentialFileRequest(
  rawUrl: string,
  configuredAccountsPaths?: string[],
): boolean;

export function parseDemoAccountsMarkdown(
  markdown: string,
): Record<string, ParsedDevDemoCredential>;
export function parseDemoAccountsJson(
  rawJson: string,
): Record<string, ParsedDevDemoCredential>;
export function parseDemoAccountsContent(
  raw: string,
  filePath?: string,
): Record<string, ParsedDevDemoCredential>;
export function getCandidateAccountPaths(
  options?: Pick<DevDemoAccountsPluginOptions, 'accountsFile' | 'webDir'>,
): string[];
export function resolveLocalDevDemoAccounts(
  options?: DevDemoAccountsPluginOptions,
): {
  configured: boolean;
  source: string;
  accounts: Record<string, ParsedDevDemoCredential>;
};

export function devDemoAccountsPlugin(
  options?: DevDemoAccountsPluginOptions,
): Plugin;
