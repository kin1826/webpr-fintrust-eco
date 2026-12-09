import type { V2FhsFloorSource } from '../types/v2Phase04';

export interface FhsBandInfo {
  label: 'Tốt' | 'Khá' | 'Trung bình' | 'Xấu';
  tone: 'success' | 'info' | 'warning' | 'danger';
  range: string;
}

export function getFhsBand(score: number): FhsBandInfo {
  if (score >= 85) {
    return { label: 'Tốt', tone: 'success', range: '85–100' };
  }
  if (score >= 70) {
    return { label: 'Khá', tone: 'info', range: '70–84' };
  }
  if (score >= 50) {
    return { label: 'Trung bình', tone: 'warning', range: '50–69' };
  }
  return { label: 'Xấu', tone: 'danger', range: '0–49' };
}

export function getFloorSourceLabel(source: V2FhsFloorSource): string {
  return source === 'DEMO_FALLBACK' ? 'Gợi ý mô phỏng' : 'Gợi ý AI';
}

export function formatMinFhsLabel(minFhs: number | null | undefined): string {
  if (typeof minFhs === 'number' && Number.isFinite(minFhs)) {
    return `≥ ${Math.round(minFhs)}/100`;
  }
  return 'Không đặt điểm sàn';
}
