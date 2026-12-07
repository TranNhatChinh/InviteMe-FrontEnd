export function canLeaveReception(discardMessage: string) {
  if (document.querySelector('[data-reception-saving="true"]')) return false;
  return !document.querySelector('[data-reception-dirty="true"]') || window.confirm(discardMessage);
}
