export type GateStatus = 'pass' | 'fail';

export interface GateIssue {
  code: string;
  message: string;
  suggestion?: string;
}

export interface GateResult {
  gate: string;
  status: GateStatus;
  summary: string;
  issues: GateIssue[];
}

export interface VerificationReport {
  file: string;
  source?: string;
  passedCount: number;
  totalGates: number;
  passed: boolean;
  gates: GateResult[];
}

export interface BrandTokens {
  paper: string;
  ink: string;
  muted: string;
  accent: string;
}
