/**
 * Explains a disabled button. Bootstrap turns off pointer events on disabled buttons, so a title on the
 * button never shows; this wrapper carries the tooltip (and an accessible description) instead.
 * Usage: <WhyDisabled reason={!projectId ? 'Select a project first' : null}><button disabled={...}>…</button></WhyDisabled>
 */
export default function WhyDisabled({ reason, block = false, children }) {
  if (!reason) return children;
  return (
    <span className={`why-disabled ${block ? 'd-block' : 'd-inline-block'}`} title={reason} tabIndex={0} aria-label={reason}>
      {children}
    </span>
  );
}
