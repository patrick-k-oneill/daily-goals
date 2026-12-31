import { useEffect } from 'react';

let openCovers = 0;

export function isPageCovered(): boolean {
  return openCovers > 0;
}

export function usePageCover() {
  useEffect(() => {
    openCovers += 1;
    return () => {
      openCovers -= 1;
    };
  }, []);
}
