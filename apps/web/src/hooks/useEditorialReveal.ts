import { useEffect, useRef, useState } from 'react';

/**
 * Hiệu ứng xuất hiện khi cuộn đồng bộ từ phiên bản cuối của Trang chủ (`/`):
 * - Phần tử đã nằm trong khung nhìn lúc mở trang giữ ổn định ngay (`instant`), không chớp hay giật xuống.
 * - Phần tử nằm ngoài khung nhìn nâng nhẹ (~540ms) đúng một lần khi cuộn tới.
 * - Sẵn sàng ngay khi điều hướng bằng bàn phím (`focusin`) hoặc bật `prefers-reduced-motion: reduce`.
 */
export function useEditorialReveal(contentReady: unknown = true) {
  const ref = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<'visible' | 'revealed'>('visible');

  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;

    function reveal(item: Element, animated: boolean) {
      item.setAttribute(
        'data-scroll-entered',
        animated ? 'animated' : 'instant',
      );
      item.removeAttribute('data-scroll-pending');
      observer.unobserve(item);
      setState('revealed');
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (
            entry.isIntersecting &&
            entry.target.hasAttribute('data-scroll-pending')
          ) {
            reveal(entry.target, true);
          }
        }
      },
      { rootMargin: '0px 0px -64px 0px' },
    );

    const items = [
      ...node.querySelectorAll('.ft-ed-scroll-item:not([data-scroll-entered])'),
    ];
    const viewportBottom = window.innerHeight;

    const offscreenItems = items.filter((item) => {
      if (item.getBoundingClientRect().top >= viewportBottom) return true;
      item.setAttribute('data-scroll-entered', 'instant');
      return false;
    });

    for (const item of offscreenItems) {
      item.setAttribute('data-scroll-pending', '');
      observer.observe(item);
    }

    function revealFocusedItem(event: FocusEvent) {
      const item =
        event.target instanceof Element
          ? event.target.closest('[data-scroll-pending]')
          : null;
      if (item && node?.contains(item)) {
        reveal(item, false);
      }
    }

    node.addEventListener('focusin', revealFocusedItem);
    return () => {
      observer.disconnect();
      node.removeEventListener('focusin', revealFocusedItem);
      offscreenItems.forEach((item) =>
        item.removeAttribute('data-scroll-pending'),
      );
    };
  }, [contentReady]);

  return { ref, state };
}
