import React from 'react';

// Studio browser preview only. Expo-generated applications continue to use react-native-svg.
// React Native style arrays (e.g. [StyleSheet.absoluteFill, {...}]) become one DOM style object.
const flat = (style) => (Array.isArray(style) ? Object.assign({}, ...style.flat(Infinity).filter(Boolean).map(flat)) : style || undefined);
const make = (tag) => React.forwardRef(function SvgWebElement({ onPress, style, ...props }, ref) {
  return React.createElement(tag, { ...props, style: flat(style), ref, onClick: onPress || props.onClick });
});
const Svg = make('svg');
export const Path = make('path');
export const Circle = make('circle');
export const G = make('g');
export const Line = make('line');
export const Polyline = make('polyline');
export const Rect = make('rect');
export const Text = make('text');
export const Defs = make('defs');
export const LinearGradient = make('linearGradient');
export const Stop = make('stop');
export default Svg;
