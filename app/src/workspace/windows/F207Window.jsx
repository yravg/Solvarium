import React from 'react'; // F207 Now <-> Levelled: the Simple mode tab's view as a Full-mode window (Open in Full lands here)
import SimpleCompare from '../../views/simple/SimpleCompare.jsx';
import '../../views/simple/simple.css';

export default function F207Window({ api }) {
  return <div className="sm-f207" data-testid="f207"><SimpleCompare app={api.app} /></div>;
}
