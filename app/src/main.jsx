import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import Landing from './landing/Landing.jsx';
import './styles.css';
import { registerFonts } from './i18n/fonts.js';
import { installColResize } from './util/colResize.js';

registerFonts();
installColResize();

// T-15-01: /welcome (or ?landing) is the public landing page; everything else is the app.
const landing = /\/welcome\/?$/.test(location.pathname) || new URLSearchParams(location.search).has('landing');
createRoot(document.getElementById('root')).render(landing ? <Landing /> : <App />);
