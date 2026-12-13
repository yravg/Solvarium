import React from 'react'; // F208 Now <-> Levelled: the Simple mode tab's view as a Full-mode window (Open in Full lands here)
import SimpleCompare from '../../views/simple/SimpleCompare.jsx';
import '../../views/simple/simple.css';

export default function F208Window({ api, close }) {
  return <div className="sm-f208" data-testid="f208"><SimpleCompare app={api.app} onDone={close} /></div>; // a decided proposal closes its window
}
