import React, {useEffect, useState} from 'react';

type Box = React.PropsWithChildren;
type Section = Box & {lang?: string; dir?: 'rtl' | 'ltr' | 'auto'};
export function FileCard({children, ...props}: Section) { return <main className="yr-site-frame" {...props}>{children}</main>; }
export function Caption({children}: Box) { return <p className="yr-site-caption">{children}</p>; }
export function Closing({children}: Box) { return <footer className="yr-site-closing">{children}</footer>; }
type Variant = 'primary' | 'secondary' | 'ghost';
type Button = Box & React.ButtonHTMLAttributes<HTMLButtonElement> & {compact?: boolean; variant?: Variant; selected?: boolean};
export function FileButton({children, compact, variant = 'secondary', selected, ...props}: Button) {
    return <button type="button" className={`file-button${compact ? ' is-compact' : ''}`} aria-pressed={selected} data-variant={variant} data-selected={selected || undefined} {...props}>{children}</button>;
}
type OutLink = Box & {href: string};
export function ButtonLink({children, href, variant = 'secondary'}: OutLink & {variant?: Variant}) { return <a className="file-button" data-variant={variant} href={href} target="_blank" rel="noopener noreferrer">{children}<span aria-hidden="true">↗</span></a>; }
export function TextLink({children, href}: OutLink) {return <a className="yr-site-text-link" href={href} target="_blank" rel="noopener noreferrer">{children}</a>;}
const getPath = () => window.location.hash.slice(1).split('?')[0] || '/';
export function usePath() {
    const [path, setPath] = useState(getPath);
    useEffect(() => { const sync = () => setPath(getPath()); addEventListener('hashchange',sync);addEventListener('popstate',sync);return ()=>{removeEventListener('hashchange',sync);removeEventListener('popstate',sync);}; }, []);
    return path;
}
type InLink = Box & {to: string; end?: boolean; className?: string};
export function Link({children,to,end: _end,...props}: InLink) { return <a href={'#'+to} {...props}>{children}</a>; }
export function NavLink({to,...props}: InLink) {
    const path=usePath();
    return <a href={'#'+to} aria-current={path===to?'page':undefined} className={props.className} onClick={e=>{
        if(e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
        e.preventDefault();
        if(location.hash==='#'+to)return;
        const next=new URL(location.href);next.hash=to;
        try{history.pushState(null,'',next);window.dispatchEvent(new Event('hashchange'));}catch{location.hash=to;}
    }}>{props.children}</a>;
}
type RouteProps = {path: string; element: React.ReactNode};
export function Route({element}: RouteProps) { return element; }
export function Routes({children}: Box) {
    const path = usePath();
    const routes = React.Children.toArray(children).filter(React.isValidElement) as React.ReactElement<RouteProps>[];
    useEffect(() => { window.scrollTo(0,0); }, [path]);
    return routes.find(r => r.props.path === path) ?? routes.find(r => r.props.path === '/');
}
// Edits here are browser-local. This is not a server-side owner or login check.
export function useLocalState<T>(id: string, initial: T): [T,(next: T)=>void,{ready:boolean;message:string}] {
    const key = 'elgamal-radio.v1.' + id;
    const [available, setAvailable] = useState(true);
    useEffect(() => { try { const probe = 'elgamal-radio.storage-test'; localStorage.setItem(probe,'1'); localStorage.removeItem(probe); } catch { setAvailable(false); } }, []);
    const [current, setCurrent] = useState<T>(() => { try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : initial; } catch { return initial; } });
    function setValue(next: T) { setCurrent(next); try { localStorage.setItem(key, JSON.stringify(next)); } catch { setAvailable(false); } }
    return [current,setValue,{ready:true,message:available?'على هذا المتصفح فقط.':'الحفظ غير متاح. تستمر التغييرات إلى أن تغلق الصفحة.'}];
}
