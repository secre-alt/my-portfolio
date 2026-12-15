import React, { useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import './portfolio.css';
import './profile.css';
import rawMarkup from './portfolio.html?raw';
import portfolioScripts from './portfolio-scripts.js?raw';
import terminalScripts from './terminal.js?raw';
import playerScripts from './player.js?raw';

const portfolioMarkup = rawMarkup.replaceAll('__BASE__', import.meta.env.BASE_URL);

function App() {
  useEffect(() => {
    const script = document.createElement('script');
    script.textContent = portfolioScripts + '\n;\n' + terminalScripts + '\n;\n' + playerScripts;
    document.body.appendChild(script);
    return () => script.remove();
  }, []);

  return <div dangerouslySetInnerHTML={{ __html: portfolioMarkup }} />;
}

createRoot(document.getElementById('root')).render(<App />);
