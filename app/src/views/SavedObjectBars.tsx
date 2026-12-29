import React from 'react';
import sx from '../util/sx.ts';

export const savedRowRule = {borderTop:'1px solid #ccc',borderBottom:'none'};
export const savedChartRule = '1px solid transparent';

type Row = {
  name?: string;
  kind?: string;
  savedRoot?: boolean;
  isChild?: boolean;
  compareStyle?: string;
  savedSpan?: {left:number; width:number};
  segs: {x:number; w:number; color:string}[];
};

export function SavedObjectBars({row, lead=0}: {row:Row; lead?:number}) {
  const end = row.segs.reduce((right, s) => Math.max(right, s.x+s.w), -Infinity);
  return <div data-saved-object="" style={{position:'absolute',left:lead,top:0,bottom:0,right:0}}>
    {row.compareStyle && <div data-testid="saved-comparison-bar" style={{...sx(row.compareStyle),...(row.isChild?{height:7,borderRight:'1px solid #d8d8d8',borderBottom:'1px solid #d8d8d8'}:{})}}/>}
    {row.savedSpan && <span data-testid="saved-resource-span" style={{position:'absolute',...row.savedSpan,top:8,height:3,background:'#0000ff',borderBottom:'1px solid #000'}}/>}
    {row.segs.map((s,i)=><div key={i} data-testid="rx-seg" style={{
      position:'absolute',left:s.x,width:s.w,height:9,top:6,boxSizing:'border-box',background:s.color,
      borderLeft:row.isChild && s.w>2?'1px solid #c0c0c0':undefined,borderTop:'1px solid #c0c0c0',borderBottom:'1px solid #000',borderRight:'1px solid #000'
    }}/>)}
    {row.name && Number.isFinite(end) && <span data-testid="saved-object-label" style={{
      position:'absolute',left:end+6,top:3,font:'12px Arial,sans-serif',fontWeight:row.savedRoot || row.kind==='root'?700:400,
      color:'#000',whiteSpace:'nowrap'
    }}>{row.name}</span>}
  </div>;
}
