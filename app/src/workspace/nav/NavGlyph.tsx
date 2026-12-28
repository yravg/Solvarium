import React from 'react';
import { G } from '../shell/glyphs.jsx';

export interface NavGlyphProps {
  n: string;
  s?: number;
  style?: React.CSSProperties;
  cls?: string;
}

export default function NavGlyph({ n, s = 14, style, cls }: NavGlyphProps) {
  return <G n={n} s={s} style={style} cls={cls} />;
}
