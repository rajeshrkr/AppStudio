import { Image, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { resolveBackground } from '../services/screenBackground';
import { resourceSource, useResourceVersion } from '../services/resources';

/**
 * Screen background (Increment 77): colour, gradient, built-in decoration shapes and an optional picture, drawn
 * behind the screen content. Uses react-native-svg (already part of every generated app); no extra library.
 */
export default function ScreenBackground({ background }) {
  useResourceVersion(); // Studio: the asset arrives after the screen is drawn
  const bg = resolveBackground(background);
  if (!bg) return null;
  const picture = bg.image ? (bg.image.resourceKey ? resourceSource(bg.image.resourceKey) : { uri: bg.image.uri }) : null;
  const deco = bg.decoration;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, bg.color && !bg.gradient ? { backgroundColor: bg.color } : null]}>
      {bg.gradient ? (
        <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
          <Defs>
            <LinearGradient id="screenGradient" x1={bg.gradient.x1} y1={bg.gradient.y1} x2={bg.gradient.x2} y2={bg.gradient.y2}>
              <Stop offset="0" stopColor={bg.gradient.from} />
              <Stop offset="1" stopColor={bg.gradient.to} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill="url(#screenGradient)" />
        </Svg>
      ) : null}
      {picture ? <Image source={picture} resizeMode={bg.image.mode} style={[StyleSheet.absoluteFill, { opacity: bg.image.opacity }]} /> : null}
      {deco ? (
        <Svg
          width="100%"
          viewBox="0 0 360 240"
          preserveAspectRatio={deco.anchor === 'bottom' ? 'xMidYMax slice' : 'xMidYMin slice'}
          style={[styles.deco, deco.anchor === 'bottom' ? styles.bottom : styles.top]}
        >
          {deco.paths.map((p, i) => (
            <Path key={`p${i}`} d={p.d} fill={p.color} />
          ))}
          {deco.circles.map((c, i) => (
            <Circle key={`c${i}`} cx={c.cx} cy={c.cy} r={c.r} fill={c.color} />
          ))}
        </Svg>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  deco: { position: 'absolute', left: 0, right: 0, aspectRatio: 1.5 },
  top: { top: 0 },
  bottom: { bottom: 0 },
});
