export interface AnchorBox {
  x: number;
  y: number;
  height: number;
}

export interface WindowSize {
  width: number;
  height: number;
}

export interface SafeInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface PopoverPlacement {
  left: number;
  top: number;
  width: number;
  maxHeight: number;
}

const SAFE_MARGIN = 8;
const ANCHOR_GAP = 4;
const NO_INSETS: SafeInsets = { top: 0, right: 0, bottom: 0, left: 0 };

export function placePopover(
  anchor: AnchorBox,
  preferredWidth: number,
  window: WindowSize,
  insets: SafeInsets = NO_INSETS,
): PopoverPlacement {
  const leftmost = insets.left + SAFE_MARGIN;
  const rightEdge = window.width - insets.right - SAFE_MARGIN;
  const width = Math.max(0, Math.min(preferredWidth, rightEdge - leftmost));
  const top = Math.max(insets.top + SAFE_MARGIN, anchor.y + anchor.height + ANCHOR_GAP);
  return {
    left: Math.max(leftmost, Math.min(anchor.x, rightEdge - width)),
    top,
    width,
    maxHeight: Math.max(0, window.height - insets.bottom - SAFE_MARGIN - top),
  };
}
