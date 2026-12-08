import { Component, lazy, Suspense, type ReactNode, type RefObject } from 'react';

const FinancialHealthScene = lazy(() => import('./FinancialHealthScene'));

function CardFallback() {
  return (
    <div className="ft-home-card-fallback" aria-hidden="true">
      <div className="ft-home-card-fallback-analytics"><i /><i /><i /><i /></div>
      <div className="ft-home-card-fallback-main">
        <div className="ft-home-card-fallback-brand"><b>F</b> FinTrust</div>
        <div>Financial Health Score</div>
        <div className="ft-home-card-fallback-score"><strong>87</strong> / 100</div>
      </div>
    </div>
  );
}

class CardRenderBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? <CardFallback /> : this.props.children;
  }
}

export function FinancialHealthVisual({ heroRef }: { heroRef: RefObject<HTMLElement | null> }) {
  return (
    <div
      className="ft-home-card-stage"
      role="img"
      aria-label="Thẻ sức khỏe tài chính FinTrust. Điểm 87 trên 100 là số minh họa."
    >
      <div className="ft-home-card-shadow" aria-hidden="true" />
      <CardRenderBoundary>
        <Suspense fallback={<CardFallback />}>
          <FinancialHealthScene heroRef={heroRef} fallback={<CardFallback />} />
        </Suspense>
      </CardRenderBoundary>
    </div>
  );
}
