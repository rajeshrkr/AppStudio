# Multi-Device Preview — UAT Notes

## Location
Studio > Project > Preview. The preview uses saved screen definitions and the existing preview runtime.

## Controls
- Device presets: Android Small (360×640), Android Standard (393×852), Android Large (412×915), iPhone (390×844), iPhone Large (430×932), Android Tablet (800×1280), iPad (820×1180), and Custom.
- Orientation: portrait / landscape; dimensions swap without changing screen design.
- Zoom: Fit, 50%, 75%, 100%. Fit is calculated against a 620×740 pixel viewing area.
- Custom dimensions: 240–1600 logical pixels each, clamped for rendering.
- The displayed dimension is a logical viewport size, not hardware pixel resolution.

## UAT checks
1. Open saved screen and switch all presets.
2. Rotate to landscape and back; confirm layout/scrolling and action controls.
3. Test 50%, 75%, 100%, and Fit; ensure clicks and navigation work.
4. Enter custom width and height; verify dimensions displayed.
5. Test image resources, backgrounds, long labels, keyboard/input and scrolling.
6. Compare preview against real Android APK and iOS app on representative hardware.
7. Verify environment selection and workflow trace are unaffected.

## Limitations
- Browser simulation only; does not reproduce native safe-area insets, keyboard, OS fonts, permissions, or real device hardware.
- Not a screenshot-comparison or automatic overflow detector.
- No iOS build pipeline changes.
- Frontend build, SQL integration and device tests are not executed in this package.
