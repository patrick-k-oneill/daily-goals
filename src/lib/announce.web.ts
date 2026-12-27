let region: HTMLElement | null = null;

function statusRegion(): HTMLElement {
  if (region) return region;
  region = document.createElement('div');
  region.setAttribute('role', 'status');
  region.setAttribute('aria-live', 'polite');
  Object.assign(region.style, {
    position: 'absolute',
    width: '1px',
    height: '1px',
    margin: '-1px',
    padding: '0',
    border: '0',
    overflow: 'hidden',
    clip: 'rect(0 0 0 0)',
    whiteSpace: 'nowrap',
  });
  document.body.appendChild(region);
  return region;
}

export function announce(message: string) {
  const status = statusRegion();
  status.textContent = '';
  requestAnimationFrame(() => {
    status.textContent = message;
  });
}
