import React from 'react';
import { createRoot } from 'react-dom/client';
import TipLayer from '../src/workspace/quick/TipLayer.jsx';
import '../src/workspace/windows/people-access.css';
const app={wsApi:()=>({prefs:()=>({get:()=>true})})};
const root=createRoot(document.body.appendChild(document.createElement('div')));
root.render(<><TipLayer ready app={app} keymap={{version:()=>1}} platform="mac" build={()=>[]}/>
  <button data-tip="Synthetic amount" title="Amount" id="amount">Amount</button>
  <div className="ws-status" style={{width:'100%',marginTop:120}}>
    <button className="it">Feedback</button>
    <span className="pa-chip"><button className="it btn sm ghost"><span className="pa-chip-name">{'Account'.repeat(10)}</span></button></span>
    <span className="it" id="project">{'Project'.repeat(40)}</span><button className="it">Date</button>
  </div></>);
