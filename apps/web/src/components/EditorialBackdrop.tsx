import type { PointerEvent } from 'react';

export function trackEditorialPointer(event: PointerEvent<HTMLElement>) {
  if (event.pointerType !== 'mouse') return;

  const { style } = event.currentTarget;
  style.setProperty('--ed-grid-x', `${event.clientX}px`);
  style.setProperty('--ed-grid-y', `${event.clientY}px`);
}

export function resetEditorialPointer(event: PointerEvent<HTMLElement>) {
  event.currentTarget.style.removeProperty('--ed-grid-x');
  event.currentTarget.style.removeProperty('--ed-grid-y');
}

export function EditorialBackdrop() {
  return (
    <div className="ft-ed-backdrop" aria-hidden="true">
      <div className="ft-ed-backdrop-dots">
        <span />
        <span />
        <span />
      </div>
    </div>
  );
}
