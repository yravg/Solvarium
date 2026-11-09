// G36 site canvas: a synthetic yard drawing, labelled SAMPLE in the pane. Not a real site. It passes checkUpload (no script, no external reference).
export const SAMPLE_NAME = 'sample-yard.svg';
export const SAMPLE_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 700">'
  + '<rect width="1000" height="700" fill="#F3F1EA"/>'
  + '<path d="M0 610 H1000" stroke="#B9B4A4" stroke-width="46"/><path d="M0 610 H1000" stroke="#F3F1EA" stroke-width="2" stroke-dasharray="26 18"/>'
  + '<rect x="40" y="40" width="920" height="520" fill="none" stroke="#8C8878" stroke-width="3" stroke-dasharray="10 6"/>'
  + '<rect x="90" y="90" width="260" height="170" fill="#DDD8C6"/><rect x="420" y="90" width="260" height="170" fill="#DDD8C6"/>'
  + '<rect x="740" y="90" width="170" height="260" fill="#CFCABA"/><rect x="90" y="330" width="590" height="90" fill="#E7E3D4"/>'
  + '<circle cx="800" cy="470" r="46" fill="#CFCABA"/></svg>';
export const sampleBytes = () => new TextEncoder().encode(SAMPLE_SVG);
