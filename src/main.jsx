import React, { useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import './portfolio.css';
import portfolioMarkup from './portfolio.html?raw';
import portfolioScripts from './portfolio-scripts.js?raw';

function App() {
  useEffect(() => {
    const script = document.createElement('script');
    script.textContent = portfolioScripts;
    document.body.appendChild(script);
    return () => script.remove();
  }, []);

  return <div dangerouslySetInnerHTML={{ __html: portfolioMarkup }} />;
}

createRoot(document.getElementById('root')).render(<App />);
