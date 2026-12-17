/** Studio preview (no status bar or navigation bar around the phone frame): no insets. Apps use useInsets.js. */
const NONE = { top: 0, right: 0, bottom: 0, left: 0 };
export default function useInsets() {
  return NONE;
}
