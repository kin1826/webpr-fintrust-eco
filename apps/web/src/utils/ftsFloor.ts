import type { V2FtsFloorSource } from '../types/v2Phase04';

export interface FtsBandInfo {
  label: 'Tốt' | 'Khá' | 'Trung bình' | 'Yếu';
  tone: 'success' | 'info' | 'warning' | 'danger';
  range: string;
}

export function getFtsBand(score: number): FtsBandInfo {
  if (score >= 85) {
    return { label: 'Tốt', tone: 'success', range: '85–100' };
  }
  if (score >= 70) {
    return { label: 'Khá', tone: 'info', range: '70–84' };
  }
  if (score >= 50) {
    return { label: 'Trung bình', tone: 'warning', range: '50–69' };
  }
  return { label: 'Yếu', tone: 'danger', range: '0–49' };
}

export function getFloorSourceLabel(source: V2FtsFloorSource): string {
  return source === 'DEMO_FALLBACK' ? 'Gợi ý mô phỏng' : 'Gợi ý AI';
}

export function formatMinFtsLabel(minFts: number | null | undefined): string {
  if (typeof minFts === 'number' && Number.isFinite(minFts)) {
    return `≥ ${Math.round(minFts)}/100`;
  }
  return 'Không đặt điểm sàn';
}
