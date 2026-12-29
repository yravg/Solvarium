import SimpleWorkbench from '../SimpleWorkbench.tsx';

export interface SimpleRealProps {
  app: any;
  v: any;
  pv: any;
}

export default function SimpleReal({ app, v, pv }: SimpleRealProps) {
  return <SimpleWorkbench app={app} v={v} pv={pv} />;
}
