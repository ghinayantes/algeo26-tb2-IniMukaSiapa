// layar sentuh tanpa hover (HP/tablet): tidak ada drag-and-drop, keyboard, atau Ctrl+V
export const isTouchDevice =
  typeof window !== 'undefined' && window.matchMedia?.('(hover: none) and (pointer: coarse)').matches
