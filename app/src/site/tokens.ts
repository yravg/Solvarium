// Site-canvas data colours. Hex lives only in this token layer (and tokens.css).
export interface SiteCanvasHexPalette {
  done: string;
  progress: string;
  idle: string;
  unlinked: string;
  fgOnDark: string;
  fgOnLight: string;
  palette: string[];
}

export const SC_HEX: SiteCanvasHexPalette = {
  done: '#2F6B4F',
  progress: '#E0A02D',
  idle: '#A3A3A3',
  unlinked: '#D4D4D4',
  fgOnDark: '#FFFFFF',
  fgOnLight: '#1A1A1A',
  palette: ['#3E7CB1', '#2F6B4F', '#C88A2D', '#7D5BA6', '#B5473F', '#2E8B8B', '#8A6D3B', '#5B5BA6', '#6F8F3A', '#A0507A'],
};
