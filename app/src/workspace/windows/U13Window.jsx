// U13 as a window: the project tree (shell/SpiderTree.jsx) with the header tabs it launches.
import React from 'react';
import SpiderTree from '../shell/SpiderTree.jsx';

export default function U13Window({ api }) {
  return <div style={{ height: '100%', width: '100%' }} className="u13-tree"><SpiderTree app={api.app} tabs={api.app._wsTabMap ? api.app._wsTabMap() : {}} /></div>;
}
