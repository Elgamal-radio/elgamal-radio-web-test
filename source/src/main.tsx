import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './style.css';
function Startup() {
    React.useEffect(() => {
        const splash=document.getElementById('yr-launch');
        if(!splash)return;
        const raf=requestAnimationFrame(()=>{
            splash.classList.add('done');splash.setAttribute('aria-hidden','true');
            window.setTimeout(()=>splash.remove(),240);
        });
        return ()=>cancelAnimationFrame(raf);
    }, []);
    return <App/>;
}
const splashStatus=document.getElementById('yr-launch-status');
if(splashStatus)window.setTimeout(()=>{if(splashStatus.isConnected)splashStatus.textContent='التطبيق لم يفتح بعد. جرّب تحديث الصفحة إذا استمر الانتظار.';},12000);
createRoot(document.getElementById('root')!).render(<Startup/>);
