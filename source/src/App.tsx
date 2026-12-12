import React, {createContext, useContext, useEffect, useRef, useState} from 'react';
import {ButtonLink, Caption, Closing, FileButton, FileCard, Link, NavLink, Route, Routes, TextLink, usePath, useLocalState} from './ui';
import {notice, surahs} from './quran';
import {pages, juzs} from './mushafData';
import {readerVoices} from './reciterCatalog';
import {hadiths} from './hadith';
import {dailyHadiths} from './dailyHadith';
import {storyEpisodes} from './storyEpisodes';
import {podcastShows,sermonTopics} from './podcasts';
import {AdhanArtwork, AdhanOptions, adhanPlaces, adhanSounds, adhanVoices} from './adhan';
import {countryCodes} from './countryCodes';
import {mediaCatalog} from './mediaCatalog';
import {channels as baseChannels, Channel} from './radio';
import {dhikrCategories as adhkar} from './worshipDhikr';
import {PersonalDuas,WorshipLog,ZakatCalculator,MosqueMap,usePersonalDuas,DuaPrefsContext} from './worshipTools';
import {StationDirectory} from './radioDirectory';
import {compassHeading, CompassEvent, kaba, norm, qibla} from './compass';
import banner from './photos/cover.jpg';

const nums = new Intl.NumberFormat('ar-SA');
const format = (n: number) => nums.format(n);
const normalize = (s: string) => s.normalize('NFKD').replace(/[ـ\p{M}]/gu, '').replace(/[ٱأإآ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g, 'ه').replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0) - (c<'۰'?1632:1776))).trim();

type Theme = { mode: string; accent: string; palette?: string; bg?: string; bgImage?: string; dim?: number; glass?: number; wave?: string; auto?: boolean };
const ThemeCtx = createContext<{ theme: Theme; setTheme: (t: Theme) => void; ready: boolean }>({ theme: { mode: 'dark', accent: 'emerald' }, setTheme: () => {}, ready: false });
const EditCtx = createContext(false);

/* ---------------- الراديو ---------------- */

type EngineStatus = 'idle' | 'loading' | 'playing' | 'reconnecting' | 'paused' | 'failed';
type PlaySource = 'live' | 'recording' | 'audio-only';
function useRadioEngine() {
    const audio = useRef<HTMLAudioElement>(null);
    const video = useRef<HTMLVideoElement>(null);
    const player = useRef<HTMLMediaElement | null>(null);
    const [, setLastRadio] = useLocalState('yr-last-radio.v1', '');
    const [playback, setPlayback] = useLocalState<'live'|'audio-only'>('yr-live-mode.v1', 'live');
    const [current, setCurrent] = useState<Channel | null>(null);
    const [source, setSource] = useState<PlaySource>('live');
    const [showVideo, setShowVideo] = useState(false);
    const [status, setStatus] = useState<EngineStatus>('idle');
    const [error, setError] = useState('');
    const [speed, setSpeed] = useState(1);
    const [sleepMin, setSleepMin] = useState<number | null>(null);
    const sleepTimer = useRef<number | null>(null);
    const connectTimer = useRef<number | null>(null);
    const attempt = useRef(0);
    const retry = useRef(0);
    const intended = useRef(false);
    const playbackTarget = useRef<{url:string;live:boolean;alternates:string[]}|null>(null);
    const goodSince=useRef(0);
    const playing = status === 'playing';
    function clearConnect() { if (connectTimer.current !== null) { window.clearTimeout(connectTimer.current); connectTimer.current = null; } }
    useEffect(() => () => { if (sleepTimer.current !== null) window.clearTimeout(sleepTimer.current); clearConnect(); }, []);
    function stop() { intended.current=false;attempt.current++; clearConnect(); player.current?.pause(); setStatus('paused'); }
    function pauseForAdhan() {
        const media=player.current;
        if(!media||media.paused)return null;
        stop(); const token=attempt.current;
        return () => { if(attempt.current===token&&player.current===media&&media.paused){intended.current=true;void media.play().catch(()=>{intended.current=false;});} };
    }
    function stopFully(){stop();const media=player.current;player.current=null;if(media){media.removeAttribute('src');media.load();}if(sleepTimer.current!==null){clearTimeout(sleepTimer.current);sleepTimer.current=null;}setSleepMin(null);setError('');setShowVideo(false);setStatus('idle');}
    function clear() { stopFully(); setCurrent(null); setShowVideo(false); }
    function fail(msg: string) { stop(); setStatus('failed'); setError(msg); }
    function reconnect(media:HTMLMediaElement,{grace=false}:{grace?:boolean}={}){
        const target=playbackTarget.current;
        if(media!==player.current||!intended.current||!target?.live||connectTimer.current!==null)return;
        if(goodSince.current&&Date.now()-goodSince.current>20000)retry.current=0;
        if(retry.current>=3){fail('انقطع البث. جرّب صوت فقط أو شغّل المحطة مرة أخرى.');return;}
        const id=attempt.current;
        setStatus('reconnecting');
        connectTimer.current=window.setTimeout(()=>{
            connectTimer.current=null;
            if(id!==attempt.current||media!==player.current||!intended.current)return;
            retry.current++;goodSince.current=0;
            const candidate=target.alternates[retry.current-1]??target.url;
            media.src=candidate;media.load();
            void media.play().catch(e=>{
                if(id!==attempt.current||!intended.current||e.name==='AbortError')return;
                if(e.name==='NotAllowedError'){fail('اضغط تشغيل لإعادة الاتصال بالبث.');return;}
                clearConnect();reconnect(media);
            });
            if(connectTimer.current===null)connectTimer.current=window.setTimeout(()=>{connectTimer.current=null;reconnect(media);},9500);
        },grace?3400:Math.min(850*2**retry.current,4500));
    }
    function start(ch: Channel, kind: PlaySource) {
        const isVideo = !!ch.hls && kind === 'live';
        const media = isVideo ? video.current : audio.current;
        const url = kind === 'recording' ? ch.recording : kind === 'audio-only' ? ch.audioUrl : ch.url;
        if (!media || !url) return;
        const id = ++attempt.current;
        intended.current=true;retry.current=0;goodSince.current=0;
        const live=kind==='audio-only'||kind==='live'&&ch.isRecording!==true;
        playbackTarget.current={url,live,alternates:kind==='live'?ch.mirrors??[]:kind==='audio-only'?ch.audioMirrors??[]:[]};
        // A native player controls live buffer depth. Only one selected source preloads.
        media.preload='auto';
        for(const other of document.querySelectorAll<HTMLMediaElement>('.yr-app audio,.yr-app video'))if(other!==media&&!other.paused&&other.dataset.alertSound!=='true')other.pause();
        clearConnect();
        if (player.current && player.current !== media) { player.current.pause(); player.current.removeAttribute('src'); player.current.load(); }
        player.current = media;
        if(!ch.route)setLastRadio(ch.name);
        // Reveal the actual media element before play(), within the same tap. React state mirrors this DOM update.
        if (video.current) video.current.hidden = !isVideo;
        if (audio.current) audio.current.hidden = isVideo;
        setCurrent(ch); setSource(kind); setShowVideo(isVideo); setError(''); setStatus('loading');
        if (media.getAttribute('src') !== url || media.error || status === 'failed') { media.pause(); media.src = url; }
        media.muted = false;
        media.playbackRate = (kind === 'recording' || ch.isRecording) ? speed : 1;
        connectTimer.current = window.setTimeout(() => { connectTimer.current=null;if (id===attempt.current&&intended.current){if(live)reconnect(media);else fail('التسجيل لم يبدأ. اضغط تشغيل للمحاولة مرة أخرى.');} }, 12000);
        // Call play in the same real tap, not after an await or a React effect.
        void media.play().catch(e => { if(id!==attempt.current||e.name==='AbortError')return;if(e.name==='NotAllowedError'){fail('المتصفح لم يسمح بالتشغيل. اضغط تشغيل للمحاولة مرة أخرى.');return;}if(live){clearConnect();reconnect(media);}else fail('تعذر تشغيل التسجيل. جرّب مرة أخرى.'); });
    }
    function sleep(min: number) {
        if (sleepTimer.current !== null) window.clearTimeout(sleepTimer.current);
        if (sleepMin === min) { sleepTimer.current=null;setSleepMin(null); return; }
        setSleepMin(min);
        sleepTimer.current = window.setTimeout(stopFully, min * 60000);
    }
    function playerEvents<T extends HTMLMediaElement>() {
        return {
            onPlaying: (e: React.SyntheticEvent<T>) => { if (e.currentTarget === player.current && !e.currentTarget.paused) { intended.current=true;goodSince.current=Date.now(); clearConnect(); setError(''); setStatus('playing'); } },
            onWaiting: (e:React.SyntheticEvent<T>)=>{const m=e.currentTarget;if(m===player.current&&goodSince.current&&!m.paused)reconnect(m,{grace:true});},
            onStalled: (e:React.SyntheticEvent<T>)=>{const m=e.currentTarget;if(m===player.current&&goodSince.current&&!m.paused&&m.readyState<3)reconnect(m,{grace:true});},
            onPause: (e: React.SyntheticEvent<T>) => { if(e.currentTarget===player.current&&e.currentTarget.paused&&!e.currentTarget.error)setStatus(s=>s==='failed'||s==='loading'||s==='reconnecting'||s==='idle'?s:'paused'); },
            onEnded: (e: React.SyntheticEvent<T>) => { if(e.currentTarget===player.current){if(playbackTarget.current?.live&&intended.current)reconnect(e.currentTarget);else setStatus('paused');} },
            onError: (e: React.SyntheticEvent<T>) => {if(e.currentTarget===player.current&&e.currentTarget.error&&intended.current){clearConnect();if(playbackTarget.current?.live)reconnect(e.currentTarget);else fail('تعذر فتح التسجيل داخل الصفحة.');}},
        };
    }
    useEffect(()=>{
        if(!('mediaSession' in navigator))return;
        const session=navigator.mediaSession;
        const tryHandler=(action:MediaSessionAction,fn:MediaSessionActionHandler|null)=>{try{session.setActionHandler(action,fn);}catch{}};
        if(!current||status==='idle'||status==='failed'){
            session.metadata=null;session.playbackState='none';return;
        }
        if(typeof MediaMetadata!=='undefined')session.metadata=new MediaMetadata({title:current.name,artist:'ELGAMAL RADIO'});
        session.playbackState=playing?'playing':'paused';
        tryHandler('play',()=>{const active=player.current;if(!active)return;intended.current=true;void active.play().catch(()=>{intended.current=false;});});
        tryHandler('pause',stop);tryHandler('stop',stopFully);
        return()=>{tryHandler('play',null);tryHandler('pause',null);tryHandler('stop',null);session.metadata=null;session.playbackState='none';};
    },[current,playing,status]);
    const playbackToken=()=>attempt.current;
    return { playbackToken, audio, video, current, source, status, error, showVideo, speed, sleepMin, playing, playback, setPlayback, start, stop, stopFully, clear, pauseForAdhan, sleep, setSpeed, setError, playerEvents };
}
const RadioCtx = createContext<ReturnType<typeof useRadioEngine> | null>(null);
function useEngine() { return useContext(RadioCtx)!; }

function Radio({broadcastsOnly=false}: {broadcastsOnly?:boolean}) {
    const { theme } = useContext(ThemeCtx);
    const engine = useEngine();
    const edit = useContext(EditCtx);
    const playerCard = useRef<HTMLDivElement>(null);
    const [custom, setCustom, customSaved] = useLocalState<Channel[]>('yr-channels.v1', []);
    const [favorites, setFavorites, favoritesSaved] = useLocalState<string[]>('yr-favorite-channels.v1', []);
    const [onlyFavorites, setOnlyFavorites] = useState(() => location.hash.endsWith('?favorites'));
    useEffect(()=>{const update=()=>{setOnlyFavorites(location.hash.endsWith('?favorites'));if(location.hash.endsWith('?search'))requestAnimationFrame(()=>document.getElementById('radio-search')?.focus());};update();addEventListener('hashchange',update);return()=>removeEventListener('hashchange',update);},[]);
    const [query, setQuery] = useState('');
    const [station,setStation]=useState<Channel|null>(null);
    const [family,setFamily]=useState('all');
    const [bundles, setBundles, bundlesSaved] = useLocalState<{ id: string; name: string; ids: string[] }[]>('yr-bundles.v1', []);
    const [activeBundle, setActiveBundle] = useState<string | null>(null);
    const [bundleForm, setBundleForm] = useState(() => location.hash.endsWith('?bundles'));
    const [bundleName, setBundleName] = useState('');
    const [bundlePick, setBundlePick] = useState<string[]>([]);
    const [bundleMsg, setBundleMsg] = useState('');
    const [bundleDel, setBundleDel] = useState<string | null>(null);
    const channels = [...baseChannels, ...custom];
    const bundle = bundles.find(b => b.id === activeBundle) ?? null;
    const familyOf=(c:Channel)=>c.hls?'live':c.id.startsWith('u')?'custom':'reciters';
    const visibleChannels = channels.filter(c => (family==='all'||familyOf(c)===family) && (!broadcastsOnly || c.hls) && (!onlyFavorites || favorites.includes(c.id)) && (!bundle || bundle.ids.includes(c.id)) && normalize(c.name).includes(normalize(query)));
    function saveBundle() {
        const name = bundleName.trim();
        if (!name) { setBundleMsg('اكتب اسم الباقة.'); return; }
        if (bundlePick.length < 2) { setBundleMsg('اختر قناتين على الأقل للباقة.'); return; }
        if (!bundlesSaved.ready) return;
        if (bundles.length >= 10) { setBundleMsg('وصلت للحد الأقصى (١٠ باقات). احذف باقة أولًا.'); return; }
        setBundles([...bundles, { id: 'b' + Date.now(), name, ids: bundlePick }]);
        setBundleName(''); setBundlePick([]); setBundleForm(false); setBundleMsg('');
    }
    function removeBundle(id: string) {
        if (bundleDel !== id) { setBundleDel(id); return; }
        setBundles(bundles.filter(b => b.id !== id));
        if (activeBundle === id) setActiveBundle(null);
        setBundleDel(null);
    }
    function pinFromDirectory(ch: Channel) {
        if (channels.some(x => x.url === ch.url)) return 'القناة موجودة بالفعل في محطاتي.';
        if (custom.length >= 30) return 'وصلت للحد الأقصى لمحطاتك. احذف قناة أولًا.';
        setCustom([...custom, ch]); return 'ثبّتناها في محطاتي ✓';
    }
    const [car, setCar, carSaved] = useLocalState<boolean>('yr-carmode.v1', false);
    const [form, setForm] = useState({ name: '', url: '', detail: '' });
    const [formErr, setFormErr] = useState('');
    const [editingId, setEditingId] = useState<string | null>(null);
    const [pendingDelete, setPendingDelete] = useState<string | null>(null);
    const { current, source, status, error, showVideo, playing, playback, speed, sleepMin } = engine;

    function pick(ch: Channel) {
        if(ch.hls){setStation(ch);requestAnimationFrame(()=>document.getElementById('station-page')?.scrollIntoView({block:'center',behavior:'instant'}));return;}
        if (current?.id === ch.id && source !== 'recording' && (status === 'loading' || playing)) engine.stop();
        else { engine.start(ch, ch.audioUrl && playback === 'audio-only' ? 'audio-only' : 'live'); playerCard.current?.scrollIntoView({block: 'center', behavior: 'instant'}); }
    }
    function toggleFavorite(ch: Channel) {
        if (!favoritesSaved.ready) return;
        setFavorites(favorites.includes(ch.id) ? favorites.filter(id => id !== ch.id) : [...favorites, ch.id]);
    }
    function saveChannel() {
        const name = form.name.trim();
        const url = form.url.trim();
        if (!name) { setFormErr('اكتب اسم القناة.'); return; }
        try { const u = new URL(url); if (u.protocol !== 'https:' || u.username || u.password) throw new Error(); } catch { setFormErr('أدخل رابط بث مباشر بصيغة HTTPS، من غير بيانات دخول.'); return; }
        if (!customSaved.ready) return;
        const entry = { id: editingId ?? 'u' + Date.now(), name, url, detail: form.detail.trim() || 'قناة أضفتها' };
        const next = [...custom.filter(c => c.id !== entry.id), entry];
        if (new TextEncoder().encode(JSON.stringify(next)).length > 15000) { setFormErr('وصلت للحد الأقصى للحفظ. احذف قناة مضافة قبل الإضافة.'); return; }
        setFormErr('');
        if (editingId) {
            setCustom(custom.map(c => c.id === editingId ? { ...c, name, url, detail: form.detail.trim() || 'قناة أضفتها' } : c));
            setEditingId(null);
        } else {
            setCustom([...custom, { id: 'u' + Date.now(), name, url, detail: form.detail.trim() || 'قناة أضفتها' }]);
        }
        setForm({ name: '', url: '', detail: '' });
    }
    function startEdit(ch: Channel) { setEditingId(ch.id); setForm({ name: ch.name, url: ch.url, detail: ch.detail }); setFormErr(''); setPendingDelete(null); }
    function removeChannel(id: string) {
        if (pendingDelete !== id) { setPendingDelete(id); return; }
        if (!customSaved.ready) return;
        setCustom(custom.filter(c => c.id !== id));
        if (current?.id === id) engine.clear();
        if (favoritesSaved.ready && favorites.includes(id)) setFavorites(favorites.filter(x => x !== id));
        if (editingId === id) { setEditingId(null); setForm({ name: '', url: '', detail: '' }); }
        setPendingDelete(null);
    }
    function choose(ch:Channel,src:PlaySource){setStation(null);engine.setPlayback(src==='audio-only'?'audio-only':'live');engine.start(ch,src);}
    return <>
        {station&&<section id="station-page" className="yr-card yr-station-page" aria-label="صفحة القناة"><div className="yr-side-head"><div><h2 className="yr-site-heading">قناة البث المباشر</h2><p className="yr-copy">{station.name}</p></div><FileButton compact variant="ghost" aria-label="إغلاق صفحة القناة" onClick={()=>setStation(null)}>✕</FileButton></div><div className="yr-actions">
            {station.audioUrl&&<FileButton variant="primary" onClick={()=>choose(station,'audio-only')}>صوت فقط</FileButton>}
            {station.audioLabel&&<Caption>هذا بث إذاعي مستقل، وليس صوت الفيديو نفسه.</Caption>}
            <FileButton onClick={()=>choose(station,'live')}>مشاهدة مباشرة · فيديو</FileButton>
            {current?.id===station.id&&(playing||status==='loading'||status==='reconnecting')&&<FileButton onClick={()=>{engine.stop();setStation(null);}}>إيقاف التشغيل</FileButton>}
        </div></section>}
        <p className="yr-copy">إذاعتا القرآن من مصر والسعودية، وقناة السنة النبوية، وتلاوات القرّاء. للمحطات المرئية اختر فيديو أو صوت فقط.</p>
        <div className="yr-actions">
            <FileButton variant="secondary" compact selected={car} onClick={() => { if (carSaved.ready) setCar(!car); }}>وضع السيارة</FileButton>
            <Caption>أزرار أكبر؛ اضبطه قبل القيادة.</Caption>
        </div>
        {edit && <div className="yr-editbar">أضف أو عدّل قنواتك المضافة. التغييرات لا تظهر لزوار الرابط. {customSaved.message}</div>}
        {edit && <div className="yr-form" aria-label="إضافة قناة">
            <p className="yr-label">{editingId ? 'تعديل قناة' : 'أضف قناة جديدة'}</p>
            <input type="text" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="اسم القناة" aria-label="اسم القناة" />
            <input dir="ltr" type="text" inputMode="url" value={form.url} onChange={e => setForm({ ...form, url: e.target.value })} placeholder="https:// رابط البث المباشر" aria-label="رابط البث" />
            <input type="text" value={form.detail} onChange={e => setForm({ ...form, detail: e.target.value })} placeholder="وصف قصير (اختياري)" aria-label="وصف قصير" />
            <div className="yr-actions">
                <FileButton variant="primary" onClick={saveChannel}>{editingId ? 'احفظ التعديل' : 'أضف القناة'}</FileButton>
                {editingId && <FileButton variant="ghost" onClick={() => { setEditingId(null); setForm({ name: '', url: '', detail: '' }); }}>إلغاء</FileButton>}
            </div>
            {formErr && <p role="status" className="yr-muted">{formErr}</p>}
        </div>}
        <div className="yr-card yr-player" ref={playerCard} hidden={!current}>
            {current && <>
                <div className="yr-player-head" role="status">
                    <span className="yr-eq" data-live={playing || undefined} aria-hidden="true"><span /><span /><span /></span>
                    <span className="yr-label">{status === 'reconnecting' ? 'جارٍ إعادة الاتصال…' : status === 'loading' ? 'جارٍ الاتصال…' : playing ? 'يعمل الآن' : status === 'failed' ? 'تعذر التشغيل' : status === 'paused' ? 'متوقف مؤقتًا' : 'متوقف'} · {current.name}{source === 'recording' ? ' · الفاتحة (تسجيل)' : source === 'audio-only' ? ' · صوت فقط' : ''}</span>
                </div>
                {showVideo && <Caption>الفيديو يظهر أعلى الصفحة. لو خرجت لقسم آخر يكمل الصوت في الخلفية.</Caption>}
                {playing && <div className="yr-wave" data-shape={theme.wave ?? 'bars'} aria-hidden="true">{Array.from({length:18},(_,i)=><span key={i} style={{animationDelay:(i%9)*100+'ms'}}/>)}</div>}
                {error && <p role="status" className="yr-copy">{error}</p>}
                {!playing && <Caption>لو الصوت ما بدأش، اضغط ▶ في مشغّل الشريط السفلي. الصوت يكمل لو خرجت من صفحة الراديو.</Caption>}
            </>}
            {current && <>
                <div className="yr-control-deck"><div className="yr-actions" role="group" aria-label="التحكم في التشغيل">
                    <FileButton variant="primary" disabled={playing||status==='loading'||status==='reconnecting'} onClick={()=>engine.start(current,source)}><Icon name="play"/> تشغيل</FileButton>
                    <FileButton disabled={!playing&&status!=='loading'&&status!=='reconnecting'} onClick={engine.stop}><Icon name="pause"/> إيقاف مؤقت</FileButton>
                    <FileButton onClick={engine.stopFully}><Icon name="stop"/> إيقاف كامل</FileButton>
                </div><div className="yr-actions" aria-label="نوع البث">
                    {current.audioUrl && <FileButton variant="secondary" selected={source === 'audio-only'} onClick={() => {engine.setPlayback('audio-only');engine.start(current,'audio-only');}}>صوت فقط</FileButton>}
                    {current.hls && <FileButton variant="secondary" selected={source === 'live'} onClick={() => {engine.setPlayback('live');engine.start(current,'live');}}>فيديو مباشر</FileButton>}
                    {current.recording && source === 'live' && <FileButton variant="secondary" onClick={() => engine.start(current, 'recording')}>شغّل الفاتحة (تسجيل)</FileButton>}
                    {source === 'recording' && <FileButton variant="secondary" onClick={() => engine.start(current, 'live')}>ارجع للبث المباشر</FileButton>}
                </div>
                <div className="yr-actions" role="group" aria-label="مؤقت النوم">
                    <Caption>مؤقت النوم:</Caption>
                    {[15, 30, 45, 60].map(min => <FileButton key={min} variant="secondary" compact selected={sleepMin === min} onClick={() => engine.sleep(min)}>{format(min)} د</FileButton>)}
                </div>
                {sleepMin !== null && <Caption>سيتوقف الصوت بعد {format(sleepMin)} دقيقة. اضغط المدة نفسها للإلغاء.</Caption>}
                </div>
                <details className="yr-details"><summary>البث لا يعمل؟ افتح المصدر مباشرة</summary><div className="yr-actions"><ButtonLink variant="secondary" href={source === 'recording' ? current.recording! : current.site ?? current.url}>افتح المصدر مباشرة</ButtonLink></div></details>
                {source === 'recording' && <label className="yr-story-label">سرعة التسجيل<select value={speed} onChange={e=>{const n=Number(e.target.value);engine.setSpeed(n);if(engine.audio.current)engine.audio.current.playbackRate=n;}}>{[.75,1,1.25,1.5,2].map(n=><option key={n} value={n}>{n}x</option>)}</select></label>}

            </>}
        </div>
        <div className="yr-form yr-radio-search">
            <label>ابحث عن محطة أو قارئ<input id="radio-search" type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="مثال: الحصري" /></label>
            <div className="yr-actions" role="group" aria-label="فلترة قنوات الراديو">
                <FileButton variant="secondary" compact selected={!onlyFavorites} onClick={() => setOnlyFavorites(false)}>كل القنوات ({format(channels.length)})</FileButton>
                <FileButton variant="secondary" compact selected={onlyFavorites} onClick={() => setOnlyFavorites(true)}>المفضلة ({format(favorites.length)})</FileButton>
            </div>
        </div>
        {!broadcastsOnly&&<PlayScheduler/>}
        {family==='dir'&&!broadcastsOnly&&<StationDirectory onPlay={ch=>engine.start(ch,'live')} onPin={pinFromDirectory}/>}
        {!broadcastsOnly&&<div className="yr-actions" role="group" aria-label="أقسام المحطات">{[['all','كل المحطات'],['live','البث المباشر'],['reciters','القراء'],['custom','محطاتي المضافة'],['dir','🌍 الدليل المباشر']].map(([id,label])=><FileButton key={id} compact selected={family===id} onClick={()=>setFamily(id)}>{label}{id!=='dir'&&' ('+format(channels.filter(c=>id==='all'||familyOf(c)===id).length)+')'}</FileButton>)}</div>}
        {visibleChannels.length === 0 && <Caption>{onlyFavorites && !query ? 'اضغط النجمة بجانب أي قناة لإضافتها للمفضلة.' : 'لا توجد قناة تطابق البحث.'}</Caption>}
        <div className="yr-actions" role="group" aria-label="باقات المحطات">
            {bundles.map(b => <FileButton key={b.id} variant="secondary" compact selected={activeBundle === b.id} onClick={() => setActiveBundle(activeBundle === b.id ? null : b.id)}>{b.name} ({format(b.ids.length)})</FileButton>)}
            {bundle && <FileButton variant="ghost" compact onClick={() => removeBundle(bundle.id)}>{bundleDel === bundle.id ? 'تأكيد حذف الباقة' : 'حذف الباقة'}</FileButton>}
            <FileButton variant="secondary" compact selected={bundleForm} onClick={() => setBundleForm(!bundleForm)}>➕ باقة جديدة</FileButton>
        </div>
        {bundleForm && <div className="yr-form" style={{ borderStyle: 'solid' }} aria-label="باقة جديدة">
            <p className="yr-label">باقة جديدة من القنوات</p>
            <input type="text" value={bundleName} maxLength={60} placeholder="اسم الباقة (مثال: قرّاءي المفضلون)" aria-label="اسم الباقة" onChange={e => setBundleName(e.target.value)} />
            <div className="yr-bundle-pick">{channels.map(c => <label key={c.id} className="yr-check"><input type="checkbox" checked={bundlePick.includes(c.id)} onChange={e => setBundlePick(e.target.checked ? [...bundlePick, c.id] : bundlePick.filter(x => x !== c.id))} />{c.name}</label>)}</div>
            <div className="yr-actions"><FileButton variant="primary" onClick={saveBundle}>احفظ الباقة</FileButton></div>
            {bundleMsg && <p role="status" className="yr-muted">{bundleMsg}</p>}
        </div>}
        <div className={car ? 'yr-channels yr-car' : 'yr-channels'} role="group" aria-label="قنوات الراديو">
            {family!=='dir'&&visibleChannels.map(ch => <div key={ch.id}>
                <div className="yr-channel-row">
                    <button type="button" className="yr-channel" data-station={ch.id} data-family={familyOf(ch)} aria-pressed={current?.id === ch.id && playing && source !== 'recording'} onClick={() => pick(ch)}>
                        <span className="yr-channel-name">{ch.name}</span>
                        <span className="yr-channel-detail">{current?.id === ch.id && playing && source !== 'recording' ? (ch.hls?'يعمل الآن · خيارات البث':'يعمل الآن · اضغط للإيقاف') : ch.detail}</span>
                    </button>
                    <button type="button" className="yr-star" aria-pressed={favorites.includes(ch.id)} aria-label={(favorites.includes(ch.id) ? 'أزل من المفضلة: ' : 'أضف إلى المفضلة: ') + ch.name} disabled={!favoritesSaved.ready} onClick={() => toggleFavorite(ch)}>{favorites.includes(ch.id) ? '★' : '☆'}</button>
                </div>
                {edit && ch.id.startsWith('u') && <div className="yr-actions" style={{ marginBlock: 4 }}>
                    <FileButton variant="secondary" compact onClick={() => startEdit(ch)}>تعديل</FileButton>
                    <FileButton variant="ghost" compact onClick={() => removeChannel(ch.id)}>{pendingDelete === ch.id ? 'تأكيد الحذف' : 'حذف'}</FileButton>
                </div>}
            </div>)}
        </div>
        <details className="yr-details"><summary>مصدر البث</summary><p className="yr-copy">قنوات التلاوة من بث <TextLink href="https://mp3quran.net/ar/radios">إذاعات القرآن الكريم على mp3quran.net</TextLink>، والبثان الرسميان من <TextLink href="https://aloula.sba.sa/live/quranradio">الأولى السعودية</TextLink> و<TextLink href="https://misrquran.gov.eg/">إذاعة القرآن الكريم من القاهرة</TextLink>. إذا لم يشتغل البث داخل الصفحة، افتح المصدر مباشرة.</p></details>
    </>;
}

/* ---------------- المصحف مع التفسير ---------------- */

const index = surahs.map(([n, name]) => [n, normalize(name)] as const);
const verseTable = surahs.flatMap(([sura, name, verses]) => verses.map((text,i) => ({sura,name,text,aya:i+1})));
const suraOffsets = surahs.map(([sura])=>verseTable.findIndex(v=>v.sura===sura));
const findPage=(offset:number)=>Math.max(1,pages.findIndex(n=>n>offset)===-1?pages.length:pages.findIndex(n=>n>offset));
const defaultReaderVoice='mishary-alafasy/r1';
function reciterUrl(id:string,n:number){const safe=readerVoices.some(v=>v[0]===id)?id:id==='mahmoud-husary/r2'?id:defaultReaderVoice;return (safe.startsWith('https://')?safe:'https://cdn.mp3quran.net/audio/'+safe+'/')+String(n).padStart(3,'0')+'.mp3';}

const verseVoices = [
    ['Alafasy_128kbps','مشاري العفاسي'], ['Abdul_Basit_Murattal_192kbps','عبد الباسط عبد الصمد'],
    ['Minshawy_Murattal_128kbps','محمد صديق المنشاوي'], ['Husary_128kbps','محمود خليل الحصري'],
] as const;
function verseAudioUrl(voice:string, pos:number){
    const v=verseTable[pos]; const dir=verseVoices.some(([id])=>id===voice)?voice:verseVoices[0][0];
    return `https://everyayah.com/data/${dir}/${String(v.sura).padStart(3,'0')}${String(v.aya).padStart(3,'0')}.mp3`;
}

function MushafPages({onDetail}:{onDetail:(sura:number)=>void}) {
    const [bookmark,setBookmark]=useLocalState<{surah:number;part:number;page?:number}|null>('yr-reader-bookmark.v1',null);
    const [page,setPage]=useState(()=>Number(location.hash.match(/\?page=(\d+)$/)?.[1])||(location.hash.endsWith('?resume')&&bookmark ? bookmark.page ?? findPage((suraOffsets[bookmark.surah-1] ?? 0)+bookmark.part*40) : 1));
    const pn=Math.min(pages.length,Math.max(1,Number.isFinite(page)?Math.floor(page):1));
    const [show,setShow]=useState('');
    const [query,setQuery]=useState('');
    const [voice,setVoice]=useLocalState('yr-reader-voice.v1',defaultReaderVoice);
    const [listenSura,setListenSura]=useState(0);
    const [mode,setMode]=useState<'sura'|'aya'>('sura');
    const [verseVoice,setVerseVoice]=useLocalState<string>('yr-verse-voice.v1','Alafasy_128kbps');
    const [versePos,setVersePos]=useState<number|null>(null);
    const [listenState,setListenState]=useState<'idle'|'loading'|'playing'|'paused'>('idle');
    const [listenError,setListenError]=useState('');
    const recitation=useRef<HTMLAudioElement>(null);
    const playAttempt=useRef(0);
    const radio=useContext(RadioCtx)!;
    const ref=useRef<HTMLElement>(null);
    const [large,setLarge]=useState(false);
    const begin=pages[pn-1], end=pages[pn] ?? verseTable.length;
    const verses=verseTable.slice(begin,end);
    const names=[...new Set(verses.map(v=>v.sura))];
    const firstJuz=juzs.filter(n=>n<=begin).length, lastJuz=juzs.filter(n=>n<end).length;
    const js=firstJuz===lastJuz ? format(firstJuz) : `${format(firstJuz)} / ${format(lastJuz)}`;
    const idx=versePos!==null&&versePos>=begin&&versePos<end?versePos:begin;
    const target=verseTable[idx];
    const listenUrl=mode==='aya'?verseAudioUrl(verseVoice,idx):reciterUrl(voice,listenSura||names[0]);
    function stopListening(){
        playAttempt.current++;const el=recitation.current;if(el){el.pause();el.removeAttribute('src');el.load();}
        setListenState('idle');setListenError('');
    }
    function pauseListening(){playAttempt.current++;recitation.current?.pause();setListenState('paused');}
    function playListening(url=listenUrl){
        const el=recitation.current;if(!el)return;
        if(radio.playing||radio.status==='loading'||radio.status==='reconnecting')radio.stop();
        const token=++playAttempt.current;setListenError('');setListenState('loading');
        if(el.getAttribute('src')!==url||el.error)el.src=url;
        void el.play().catch(()=>{if(token!==playAttempt.current)return;setListenState('idle');setListenError('تعذر تشغيل التلاوة. جرّب مرة أخرى أو اختر قارئًا آخر.');});
    }
    function seekAya(pos:number){
        if(pos<0||pos>=verseTable.length)return;
        const running=listenState==='playing'||listenState==='loading';
        setVersePos(pos);setPage(findPage(pos));
        if(running)playListening(verseAudioUrl(verseVoice,pos));else stopListening();
    }
    function showPanel(p:string){stopListening();setShow(show===p?'':p);}
    function go(p:number){stopListening();setVersePos(null);setPage(p);setShow('');setListenSura(0);requestAnimationFrame(()=>ref.current?.focus());}
    useEffect(()=>{ if(!large)return;const close=(e:KeyboardEvent)=>{if(e.key==='Escape')setLarge(false);};addEventListener('keydown',close);return()=>removeEventListener('keydown',close); },[large]);
    return <section ref={ref} tabIndex={-1} className={'yr-mushaf'+(large?' yr-mushaf-full':'')} aria-label="المصحف بالصفحات">
        <h2 className="yr-site-heading">المصحف الشريف</h2>
        <div className="yr-actions">
            <FileButton onClick={()=>showPanel('index')} selected={show==='index'}>الفهرس</FileButton>
            <FileButton onClick={()=>showPanel('listen')} selected={show==='listen'}>استماع</FileButton>
            <FileButton onClick={()=>showPanel('grid')} selected={show==='grid'}>شبكة الصفحات</FileButton>
            <FileButton onClick={()=>setLarge(!large)} selected={large}>{large?'خروج من ملء الشاشة':'ملء الشاشة'}</FileButton>
        </div>
        {show==='index'&&<div className="yr-index"><label>ابحث عن سورة<input type="search" value={query} onChange={e=>setQuery(e.target.value)} /></label><div className="yr-results">{index.filter(([n,name])=>name.includes(normalize(query)) || String(n)===normalize(query)).map(([n])=><FileButton key={n} onClick={()=>go(findPage(suraOffsets[n-1]))}>{surahs[n-1][1]} · ص {format(findPage(suraOffsets[n-1]))}</FileButton>)}</div></div>}
        {show==='grid'&&<div className="yr-mushaf-grid" aria-label="صفحات المصحف">{pages.map((_,i)=><FileButton key={i} selected={i+1===pn} compact onClick={()=>go(i+1)}>{format(i+1)}</FileButton>)}</div>}
        {show==='listen'&&<div className="yr-form yr-mushaf-listen" role="region" aria-label="استماع المصحف">
            <div className="yr-actions" role="group" aria-label="نوع التلاوة"><FileButton selected={mode==='sura'} onClick={()=>{if(mode!=='sura'){stopListening();setMode('sura');}}}>سورة كاملة</FileButton><FileButton selected={mode==='aya'} onClick={()=>{if(mode!=='aya'){stopListening();setMode('aya');}}}>آية بآية</FileButton></div>
            <label>{mode==='aya'?'قارئ الآيات':'اختر الشيخ'}<select aria-label={mode==='aya'?'قارئ الآيات':'اختر الشيخ'} value={mode==='aya'?verseVoice:voice} onChange={e=>{stopListening();if(mode==='aya')setVerseVoice(e.target.value);else setVoice(e.target.value);}}>{(mode==='aya'?verseVoices:readerVoices).map(([id,n])=><option key={id} value={id}>{n}</option>)}</select></label>
            {mode==='sura'&&names.length>1&&<label>اختر سورة من الصفحة<select value={listenSura || names[0]} onChange={e=>{stopListening();setListenSura(Number(e.target.value));}}>{names.map(n=><option key={n} value={n}>{surahs[n-1][1]}</option>)}</select></label>}
            <div className="yr-ayah-controls" role="group" aria-label="التحكم في التلاوة">
            <FileButton variant="primary" disabled={listenState==='playing'||listenState==='loading'} onClick={()=>playListening()}><Icon name="play"/> تشغيل</FileButton>
            <FileButton disabled={listenState!=='playing'&&listenState!=='loading'} onClick={pauseListening}><Icon name="pause"/> إيقاف مؤقت</FileButton>
            <FileButton disabled={listenState==='idle'} onClick={stopListening}><Icon name="stop"/> إيقاف كامل</FileButton>
            </div>
            {mode==='aya'&&<div className="yr-ayah-controls yr-ayah-nav" role="group" aria-label="التنقل بين الآيات"><FileButton disabled={idx===0} onClick={()=>seekAya(idx-1)}><Icon name="prev"/> الآية السابقة</FileButton><FileButton disabled={idx>=verseTable.length-1} onClick={()=>seekAya(idx+1)}><Icon name="next"/> الآية التالية</FileButton></div>}
            <p aria-live="polite" className="yr-copy">{mode==='aya'?`${target.name} · الآية ${format(target.aya)}`:`${surahs[(listenSura||names[0])-1][1]} · تسجيل السورة كاملة`}{listenState==='loading'?' · تحميل…':listenState==='playing'?' · تعمل الآن':listenState==='paused'?' · توقّف مؤقتًا':''}</p>
            <audio ref={recitation} preload="none" aria-label="مشغّل تلاوة المصحف" hidden onPlaying={e=>{if(!e.currentTarget.paused&&e.currentTarget.getAttribute('src'))setListenState('playing');}} onEnded={()=>setListenState('idle')} onError={e=>{if(e.currentTarget.getAttribute('src')&&e.currentTarget.error){setListenState('idle');setListenError('تعذر تشغيل التلاوة. جرّب مرة أخرى أو اختر قارئًا آخر.');}}}/>
            {listenError&&<p className="yr-copy" role="alert">{listenError}</p>}
            <Caption>{mode==='aya'?'الأسهم تنتقل بين الآيات؛ التسجيلات من EveryAyah.':'للتنقل بين الآيات اختر «آية بآية».'}</Caption>
        </div>}
        <div className="yr-mushaf-frame">
            <div className="yr-mushaf-meta"><span><span className="yr-mushaf-suras">{names.map(n=>surahs[n-1][1]).join(' · ')}</span></span><span>الجزء {js}</span></div>
            <div className="yr-mushaf-script">{verses.map((v,i)=><React.Fragment key={begin+i}>{v.aya===1&&<span className="yr-mushaf-heading">{v.name}</span>}<span className={show==='listen'&&mode==='aya'&&begin+i===idx?'yr-ayah-current':undefined}>{v.text} <span className="yr-mushaf-number" aria-label={'آية '+format(v.aya)}>{format(v.aya)}</span></span>{' '}</React.Fragment>)}</div>
            <div className="yr-mushaf-meta" aria-live="polite">صفحة {format(pn)} من {format(pages.length)}</div>
        </div>
        <div className="yr-actions">
            <FileButton disabled={pn<=1} onClick={()=>go(pn-1)}>الصفحة السابقة</FileButton><FileButton disabled={pn>=pages.length} onClick={()=>go(pn+1)}>الصفحة التالية</FileButton>
            <FileButton onClick={()=>setBookmark({surah:verses[0].sura,part:Math.floor((verses[0].aya-1)/40),page:pn})}>احفظ مكاني</FileButton>
            {bookmark&&<FileButton onClick={()=>go(bookmark.page ?? findPage(suraOffsets[bookmark.surah-1]+bookmark.part*40))}>ارجع لمكاني</FileButton>}
            <FileButton onClick={()=>{stopListening();setShow('');setLarge(false);onDetail(verses[0].sura);}}>التفسير وعرض السورة</FileButton>
        </div>
        <details className="yr-details"><summary>مصدر النص والصفحات</summary><Caption>النص العثماني وحدود صفحات مصحف المدينة من <TextLink href="https://tanzil.net/docs/quran_metadata">مشروع تنزيل</TextLink>. الآيات في كل صفحة كما في مصحف المدينة، وترتيب الأسطر يتغير حسب الشاشة.</Caption><pre dir="ltr" lang="en">{notice}</pre></details>
    </section>;
}
function Quran() {
    const [detail,setDetail]=useState<number|null>(null);
    return <><div hidden={detail!==null}><MushafPages onDetail={setDetail}/></div>{detail!==null&&<><FileButton onClick={()=>setDetail(null)}>ارجع إلى صفحات المصحف</FileButton><QuranSurah initial={detail}/></>}</>;
}
function QuranSurah({initial}:{initial:number}) {
    const [active, setActive] = useState(initial);
    const [query, setQuery] = useState('');
    const [showIndex, setIndex] = useState(false);
    const [bookmark,setBookmark] = useLocalState<{surah:number;part:number}|null>('yr-reader-bookmark.v1',null);
    const finder = useRef<HTMLInputElement>(null);
    const reader = useRef<HTMLHeadingElement>(null);
    const [part, setPart] = useState(0);
    const [read, setRead, saved] = useLocalState<number[]>('ray-khatma.v1', []);
    const [tafsirOn, setTafsirOn] = useState(false);
    const tafsirCache = useRef<Record<number, string[]>>({});
    const [tafsirResult, setTafsir] = useState<{n: number; verses: string[]} | null>(null);
    const [tafsirErr, setTafsirErr] = useState('');
    const [tafsirLoading, setTafsirLoading] = useState(false);
    const [, name, verses] = surahs[active - 1];
    const tafsir = tafsirResult?.n === active ? tafsirResult.verses : null;
    const matching = index.filter(([n, title]) => title.includes(normalize(query)) || String(n) === normalize(query));
    const limit = tafsirOn ? 10 : 40;
    const pager = Math.ceil(verses.length / limit);
    const done = read.includes(active);

    useEffect(() => {
        if (!tafsirOn) return;
        const n = active;
        const cached = tafsirCache.current[n];
        if (cached) { setTafsir({n, verses: cached}); setTafsirErr(''); setTafsirLoading(false); return; }
        let cancelled = false;
        setTafsirLoading(true); setTafsirErr(''); setTafsir(null);
        fetch('https://api.alquran.cloud/v1/surah/' + n + '/ar.muyassar')
            .then(r => { if (!r.ok) throw new Error('http'); return r.json(); })
            .then(j => {
                if (cancelled) return;
                const list = j?.data?.ayahs;
                if (Number(j?.data?.number) !== n || !Array.isArray(list) || list.length !== verses.length || !list.every((a, i) => a?.numberInSurah === i + 1 && typeof a?.text === 'string' && a.text.trim())) throw new Error('data');
                const texts: string[] = list.map(a => a.text);
                tafsirCache.current[n] = texts;
                setTafsir({n, verses: texts});
            })
            .catch(() => { if (!cancelled) setTafsirErr('تعذر تحميل التفسير الآن. تحقق من الاتصال وحاول مجددًا.'); })
            .finally(() => { if (!cancelled) setTafsirLoading(false); });
        return () => { cancelled = true; };
    }, [tafsirOn, active]);

    function open(n: number) { setActive(n); setPart(0); setIndex(false); setQuery(''); requestAnimationFrame(() => reader.current?.focus()); }
    function openIndex() { setIndex(true); requestAnimationFrame(() => finder.current?.focus()); }
    function move(p: number) { setPart(p); requestAnimationFrame(() => reader.current?.focus()); }
    function toggleRead() { if (!saved.ready) return; setRead(done ? read.filter(n => n !== active) : [...read, active]); }
    const slice = verses.slice(part * limit, (part + 1) * limit);
    const [qReciter, setQReciter] = useLocalState('yr-reader-voice.v1', 'mishary-alafasy/r1');
    const qAudio = reciterUrl(qReciter,active);
    return <>
        <p className="yr-copy">القرآن كاملًا بالنص العثماني، مع التفسير الميسر والتلاوة داخل الصفحة.</p>
        <Caption>متابعة الختمة: <bdi>{format(read.length)}</bdi> من <bdi>{format(114)}</bdi> سورة. {saved.message}</Caption>
        {!showIndex ? <div className="yr-actions"><FileButton variant="secondary" onClick={openIndex}>اختيار سورة من الفهرس</FileButton>
            <FileButton variant="secondary" selected={tafsirOn} onClick={() => { setTafsirOn(!tafsirOn); setPart(0); }}>{tafsirOn ? 'إخفاء التفسير' : 'إظهار التفسير الميسر'}</FileButton></div>
        : <div className="yr-index">
            <label htmlFor="yr-search">ابحث باسم السورة أو رقمها</label>
            <input id="yr-search" type="search" ref={finder} value={query} onChange={e => setQuery(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && matching.length === 1) open(matching[0][0]); }} placeholder="مثال: الإخلاص" />
            <div className="yr-results" aria-label="نتائج البحث" tabIndex={0}>
                {matching.map(([n]) => <button key={n} type="button" onClick={() => open(n)} aria-current={n === active ? 'true' : undefined}><bdi>{format(n)}</bdi> {surahs[n - 1][1]}{read.includes(n) ? ' ✓' : ''}</button>)}
                {matching.length === 0 && <p role="status">لا توجد سورة بهذا الاسم أو الرقم.</p>}
            </div>
            <FileButton variant="ghost" onClick={() => { setIndex(false); setQuery(''); requestAnimationFrame(() => reader.current?.focus()); }}>إغلاق الفهرس</FileButton>
        </div>}
        <div className="yr-reader">
            <div className="yr-label">السورة <bdi>{format(active)}</bdi> · <bdi>{format(verses.length)}</bdi> آيات</div>
            <h3 ref={reader} tabIndex={-1}>سورة {name}</h3>
            <div className="yr-actions">
                <FileButton onClick={()=>setBookmark({surah:active,part})}>احفظ مكاني</FileButton>
                {bookmark&&<FileButton onClick={()=>{setActive(bookmark.surah);setPart(bookmark.part);}}>ارجع لمكاني</FileButton>}
                <FileButton variant={done ? 'ghost' : 'secondary'} disabled={!saved.ready} onClick={toggleRead}>{done ? 'أزل علامة القراءة' : 'علّمها كمقروءة'}</FileButton>
            </div>
            <details className="yr-details"><summary>استمع للسورة</summary><label className="yr-story-label">اختر الشيخ<select value={qReciter} onChange={e=>setQReciter(e.target.value)}>{readerVoices.map(([id,n])=><option key={id} value={id}>{n}</option>)}</select></label><audio key={qAudio} dir="ltr" src={qAudio} controls preload="none" aria-label="مشغّل تلاوة السورة" className="yr-direct-audio" /><Caption>اضغط ▶ واستمع داخل الصفحة.</Caption></details>
            {tafsirLoading && <p role="status" className="yr-copy">جاري تحميل التفسير…</p>}
            {tafsirErr && <p role="status" className="yr-copy">{tafsirErr}</p>}
            {tafsirOn && tafsir ? <div>
                {slice.map((v, i) => <div key={i}>
                    <p className="yr-script" style={{ margin: '12px 0 4px' }}>{v} <span className="yr-ayah" aria-label={'آية ' + format(part * limit + i + 1)}>{format(part * limit + i + 1)}</span></p>
                    {tafsir[part * limit + i] && <p className="yr-tafsir"><span className="yr-tafsir-label">التفسير الميسر</span>{tafsir[part * limit + i]}</p>}
                </div>)}
            </div> : <p className="yr-script">
                {slice.map((v, i) => <span key={i}>{v} <span className="yr-ayah" aria-label={'آية ' + format(part * limit + i + 1)}>{format(part * limit + i + 1)}</span> </span>)}
            </p>}
            {pager > 1 && <div className="yr-actions"><FileButton variant="secondary" disabled={part === 0} onClick={() => move(part - 1)}>السابق</FileButton><FileButton variant="secondary" disabled={part + 1 === pager} onClick={() => move(part + 1)}>التالي</FileButton><Caption>الآيات {format(part * limit + 1)} إلى {format(Math.min(verses.length, (part + 1) * limit))} من {format(verses.length)}</Caption></div>}
            <div className="yr-actions"><FileButton variant="ghost" disabled={active === 1} onClick={() => open(active - 1)}>السورة السابقة</FileButton><FileButton variant="ghost" disabled={active === 114} onClick={() => open(active + 1)}>السورة التالية</FileButton></div>
        </div>
        {read.length > 0 && <FileButton variant="ghost" onClick={() => { if (saved.ready) setRead([]); }}>ابدأ ختمة جديدة (مسح العلامات)</FileButton>}
        <details className="yr-details"><summary>مصدر النص والتفسير</summary>
            <p className="yr-copy">النص العثماني من <TextLink href="https://tanzil.net/download">مشروع تنزيل</TextLink>، منقول دون تغيير. التفسير الميسر من مجمع الملك فهد، عبر واجهة <TextLink href="https://alquran.cloud/api">AlQuran Cloud</TextLink>.</p>
            <pre dir="ltr" lang="en">{notice}</pre>
        </details>
    </>;
}

/* ---------------- اليومية: حديث + أذكار + مسبحة + ملاحظات ---------------- */

type CustomHadith = { id: string; title: string; text: string; book: string; url: string };
function Hadith() {
    const edit = useContext(EditCtx);
    const [custom, setCustom, saved] = useLocalState<CustomHadith[]>('yr-hadiths.v1', []);
    const all = [...dailyHadiths, ...custom];
    const {date}=usePrayers(1000);
    const dayIndex=Math.floor(cityCalendarDay(date).getTime()/86400000);
    const dailyIndex=((dayIndex % dailyHadiths.length)+dailyHadiths.length)%dailyHadiths.length;
    const [selected,setSelected]=useState<number|null>(null);
    const [shareStatus,setShareStatus]=useState('');
    const [form, setForm] = useState({ title: '', text: '', book: '' });
    const [editing, setEditing] = useState<string | null>(null);
    const [formErr, setFormErr] = useState('');
    const [pendingDelete, setPendingDelete] = useState<string | null>(null);
    const i = selected!==null&&selected<all.length?selected:dailyIndex;
    const h = all[i];
    const isCustom = 'id' in h;
    function addHadith() {
        const title = form.title.trim(); const text = form.text.trim();
        if (!title || !text || !form.book.trim()) { setFormErr('اكتب عنوان الحديث ونصه ومصدره.'); return; }
        if (!saved.ready) return;
        const item = { id: editing ?? 'h' + Date.now(), title, text, book: form.book.trim(), url: '' };
        const next = editing ? custom.map(x => x.id === editing ? item : x) : [...custom, item];
        if (new TextEncoder().encode(JSON.stringify(next)).length > 15000) { setFormErr('وصلت للحد الأقصى للحفظ. احذف حديثًا مضافًا قبل الإضافة.'); return; }
        setFormErr(''); setEditing(null); setCustom(next);
        setSelected(dailyHadiths.length+next.findIndex(x=>x.id===item.id));
        setForm({ title: '', text: '', book: '' });
    }
    function removeHadith(id: string) {
        if (pendingDelete !== id) { setPendingDelete(id); return; }
        if (!saved.ready) return;
        setCustom(custom.filter(x => x.id !== id));
        setPendingDelete(null); setSelected(null);
    }
    async function shareHadith(){
        const text=h.text+'\n'+h.book+('number' in h?' · حديث '+format(h.number as number):'')+(h.url?'\n'+h.url:'');
        try{if(navigator.share){await navigator.share({title:'حديث اليوم',text});return;}}catch(e){if((e as Error).name==='AbortError')return;}
        try{await navigator.clipboard.writeText(text);setShareStatus('تم نسخ الحديث ومصدره.');}catch{setShareStatus('لم يتم النسخ. يمكنك تحديد النص ونسخه.');}
    }
    return <>
        {edit && <div className="yr-editbar">أضف أحاديثك مع مصدرها. التغييرات لا تظهر لزوار الرابط. {saved.message}</div>}
        {edit && <div className="yr-form" aria-label="إضافة حديث">
            <p className="yr-label">{editing ? 'تعديل حديث مضاف' : 'أضف حديثًا'}</p>
            <input type="text" value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="العنوان" aria-label="عنوان الحديث" />
            <textarea value={form.text} onChange={e => setForm({ ...form, text: e.target.value })} placeholder="نص الحديث" aria-label="نص الحديث" />
            <input type="text" value={form.book} onChange={e => setForm({ ...form, book: e.target.value })} placeholder="الكتاب ورقم الحديث" aria-label="المصدر" />
            <div className="yr-actions"><FileButton variant="primary" disabled={!saved.ready} onClick={addHadith}>{editing ? 'احفظ التعديل' : 'أضف الحديث'}</FileButton>{editing && <FileButton variant="ghost" onClick={() => {setEditing(null); setForm({title:'',text:'',book:''}); setFormErr('');}}>إلغاء</FileButton>}</div>
            {formErr && <p role="status" className="yr-muted">{formErr}</p>}
        </div>}
        <article className="yr-reader" aria-live="polite"><div className="yr-label">{selected === null ? 'اختيار اليوم' : `من المجموعة · ${format(i + 1)} من ${format(all.length)}`}</div><h3>{h.title}</h3>
            <blockquote className="yr-script">«{h.text}»</blockquote>
            {'url' in h && h.url ? <TextLink href={h.url}>{h.book} · حديث {'number' in h ? format(h.number as number) : ''}</TextLink> : <Caption>إضافة شخصية · {h.book}</Caption>}
            {edit && isCustom && <div className="yr-actions"><FileButton variant="secondary" compact onClick={() => {setEditing((h as CustomHadith).id); setForm({title:h.title,text:h.text,book:h.book}); setFormErr('');}}>تعديل الحديث</FileButton><FileButton variant="ghost" compact onClick={() => removeHadith((h as CustomHadith).id)}>{pendingDelete === (h as CustomHadith).id ? 'تأكيد الحذف' : 'حذف هذا الحديث'}</FileButton></div>}
        </article>
        <div className="yr-actions"><FileButton variant="secondary" onClick={() => {setShareStatus('');setSelected((i+1)%all.length);}}>حديث آخر</FileButton><FileButton onClick={shareHadith}>شارك الحديث</FileButton>{selected !== null && <FileButton variant="ghost" onClick={() => {setShareStatus('');setSelected(null);}}>ارجع لحديث اليوم</FileButton>}</div>
        <span role="status">{shareStatus}</span><Caption>٣٦٦ رواية قصيرة من صحيح البخاري. يتغير اختيار اليوم حسب تاريخ المدينة؛ الإضافات الشخصية لا تغيّر ترتيب الأيام.</Caption>
    </>;
}

const tasbihPhrases = ['سبحان الله', 'الحمد لله', 'الله أكبر', 'لا إله إلا الله'];
function Tasbih() {
    const [state, setState, saved] = useLocalState<{ phrase: number; count: number }>('ray-tasbih.v1', { phrase: 0, count: 0 });
    const target = 33;
    function tap() { if (!saved.ready) return; setState({ ...state, count: state.count + 1 }); }
    function pick(p: number) { if (!saved.ready) return; setState({ phrase: p, count: 0 }); }
    return <>
        <div className="yr-actions" role="group" aria-label="اختيار الذكر">{tasbihPhrases.map((p, i) => <FileButton key={p} variant="secondary" compact selected={state.phrase === i} onClick={() => pick(i)}>{p}</FileButton>)}</div>
        <div className="yr-tasbih">
            <button type="button" className="yr-tasbih-button" onClick={tap} aria-label={'سجّل ' + tasbihPhrases[state.phrase]}>
                <span className="yr-tasbih-count"><bdi>{format(state.count)}</bdi></span>
                <span className="yr-tasbih-phrase">{tasbihPhrases[state.phrase]}</span>
            </button>
            <Caption>{state.count >= target ? 'ما شاء الله، أتممت ' + format(target) + '. اختر الذكر التالي.' : 'الهدف ' + format(target) + ' مرة.'} {saved.message}</Caption>
            <FileButton variant="ghost" disabled={state.count === 0} onClick={() => { if (saved.ready) setState({ ...state, count: 0 }); }}>تصفير العدد</FileButton>
        </div>
    </>;
}

const dhikrName={morning:'أذكار الصباح',evening:'أذكار المساء',sleep:'أذكار النوم'} as const;
function Adhkar() {
    const {date}=usePrayers(1000);
    type Group=keyof typeof adhkar;
    type Counts=Record<Group,number[]>;
    const blank:Counts={morning:[],evening:[],sleep:[]};
    const [state,setState,saved]=useLocalState<{date:string;counts:Counts}>('yr-adhkar-full.v1',{date:'',counts:blank});
    const [kind,setKind]=useState<Group>('morning');
    const counts=state.date===date?state.counts:blank;
    function tap(i:number){const n=[...counts[kind]];n[i]=Math.min((n[i]||0)+1,adhkar[kind][i].count);setState({date,counts:{...counts,[kind]:n}});}
    const progress=(g:Group)=>adhkar[g].filter((a,i)=>(counts[g][i]||0)>=a.count).length;
    return <>
      <div className="yr-actions" role="group" aria-label="أقسام الأذكار">{(Object.keys(dhikrName) as Group[]).map(g=><FileButton key={g} selected={g===kind} onClick={()=>setKind(g)}>{dhikrName[g]} · <bdi>{format(progress(g))}/{format(adhkar[g].length)}</bdi></FileButton>)}</div>
      <p className="yr-copy">اضغط بطاقة الذكر بعد كل قراءة. يتجدد العد حسب تاريخ المدينة المختارة. {saved.message}</p>
      <h3>{dhikrName[kind]}</h3>
      {adhkar[kind].map((a,i)=>{const n=counts[kind][i]||0;return <button key={a.title} type="button" className="yr-dhikr" data-done={n>=a.count||undefined} onClick={()=>tap(i)} aria-label={a.title+' · '+format(n)+' من '+format(a.count)}><strong>{a.title}</strong><span className="yr-dhikr-text yr-full-dhikr">{a.text}</span><span className="yr-dhikr-count">{n>=a.count?'تم ✓':<bdi>{format(n)} / {format(a.count)}</bdi>} · اضغط للعدّ</span></button>;})}
      <div className="yr-actions"><FileButton variant="ghost" onClick={()=>setState({date,counts:{...counts,[kind]:[]}})}>صفّر عدّ {dhikrName[kind]}</FileButton></div>
      <Caption>مختارات من حصن المسلم: <TextLink href="https://hisnmuslim.com/i/ar/1">الصباح والمساء</TextLink> · <TextLink href="https://hisnmuslim.com/i/ar/0">النوم</TextLink>. نص الآيات من <TextLink href="https://tanzil.net/download">مشروع تنزيل</TextLink>.</Caption>
    </>;
}

function Notes() {
    const [notes, setNotes, saved] = useLocalState<{ id: string; text: string }[]>('yr-notes.v1', []);
    const [draft, setDraft] = useState('');
    const [editingId, setEditingId] = useState<string | null>(null);
    const [pendingDelete, setPendingDelete] = useState<string | null>(null);
    const [err, setErr] = useState('');
    function save() {
        const text = draft.trim();
        if (!text) { setErr('اكتب الملاحظة أولًا.'); return; }
        if (text.length > 500) { setErr('الملاحظة طويلة؛ خلّيها أقل من ٥٠٠ حرف.'); return; }
        if (!saved.ready) return;
        const next = editingId ? notes.map(n => n.id === editingId ? {...n,text} : n) : [...notes,{id:'n'+Date.now(),text}];
        if (new TextEncoder().encode(JSON.stringify(next)).length > 15000) { setErr('وصلت للحد الأقصى للحفظ. احذف ملاحظة قبل الإضافة.'); return; }
        setErr('');
        if (editingId) {
            setNotes(notes.map(n => n.id === editingId ? { ...n, text } : n));
            setEditingId(null);
        } else {
            setNotes([...notes, { id: 'n' + Date.now(), text }]);
        }
        setDraft('');
    }
    function startEdit(id: string) { const n = notes.find(x => x.id === id); if (!n) return; setEditingId(id); setDraft(n.text); setErr(''); setPendingDelete(null); }
    function remove(id: string) {
        if (pendingDelete !== id) { setPendingDelete(id); return; }
        if (!saved.ready) return;
        setNotes(notes.filter(n => n.id !== id));
        if (editingId === id) { setEditingId(null); setDraft(''); }
        setPendingDelete(null);
    }
    return <>
        <p className="yr-copy">اكتب ملاحظاتك اليومية هنا؛ تُحفظ على جهازك فقط. {saved.message}</p>
        <div className="yr-form">
            <textarea value={draft} onChange={e => { setDraft(e.target.value); setErr(''); }} placeholder="اكتب ملاحظة…" aria-label="ملاحظة جديدة" />
            <div className="yr-actions">
                <FileButton variant="primary" onClick={save}>{editingId ? 'احفظ التعديل' : 'أضف الملاحظة'}</FileButton>
                {editingId && <FileButton variant="ghost" onClick={() => { setEditingId(null); setDraft(''); }}>إلغاء</FileButton>}
            </div>
            {err && <p role="status" className="yr-muted">{err}</p>}
        </div>
        {notes.map(n => <div key={n.id} className="yr-note">
            {n.text}
            <div className="yr-note-actions">
                <FileButton variant="secondary" compact onClick={() => startEdit(n.id)}>تعديل</FileButton>
                <FileButton variant="ghost" compact onClick={() => remove(n.id)}>{pendingDelete === n.id ? 'تأكيد الحذف' : 'حذف'}</FileButton>
            </div>
        </div>)}
        {notes.length === 0 && <Caption>لا توجد ملاحظات بعد.</Caption>}
    </>;
}

const weekNames = ['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'];
function cityCalendarDay(date: string) { const [d,m,y]=date.split('-').map(Number); return new Date(Date.UTC(y,m-1,d,12)); }
function cityDayKey(d: Date) { return `${d.getUTCFullYear()}-${d.getUTCMonth()+1}-${d.getUTCDate()}`; }
function dayKey(d: Date) { return `${d.getFullYear()}-${d.getMonth()+1}-${d.getDate()}`; }
function WeekNotes() {
    const p=usePrayers(1000);
    const day=cityCalendarDay(p.date);
    const [week,setWeek]=useState(0);
    const [dayOverride,setDay]=useState<number|null>(null);
    const m=location.hash.match(/[?]day=([0-6])$/);const active=dayOverride??(m?Number(m[1]):day.getUTCDay());
    const [notes,setNotes,saved]=useLocalState<Record<string,string>>('yr-weeknotes.v1',{});
    const weekDate=(i:number)=>new Date(Date.UTC(day.getUTCFullYear(),day.getUTCMonth(),day.getUTCDate()-day.getUTCDay()+7*week+i,12));
    const key=cityDayKey(weekDate(active));
    const long=new Intl.DateTimeFormat('ar-EG',{day:'numeric',month:'long',timeZone:'UTC',calendar:'gregory'});
    return <section aria-label="ملاحظات الأسبوع" className="yr-card">
        <h2 className="yr-site-heading">ملاحظات الأسبوع</h2>
        <div className="yr-actions"><FileButton onClick={()=>setWeek(week-1)}>الأسبوع السابق</FileButton><FileButton onClick={()=>{setWeek(0);setDay(day.getUTCDay());}}>الأسبوع الحالي</FileButton><FileButton onClick={()=>setWeek(week+1)}>الأسبوع التالي</FileButton></div>
        <div className="yr-week">{weekNames.map((n,i)=><FileButton key={n} compact selected={active===i} onClick={()=>setDay(i)}>{n} {cityDayKey(weekDate(i))===cityDayKey(day)?'•':''}{notes[cityDayKey(weekDate(i))]?' ✓':''}</FileButton>)}</div>
        <label className="yr-story-label">ملاحظات {weekNames[active]} · {long.format(weekDate(active))}<textarea rows={4} maxLength={2500} value={notes[key]||''} onChange={e=>{const next={...notes};if(e.target.value)next[key]=e.target.value;else delete next[key];setNotes(next);}} placeholder="اكتب ملاحظات اليوم هنا…"/></label>
        <Caption>كل تاريخ له ملاحظاته. الحفظ تلقائي. {saved.message}</Caption>
    </section>;
}
function TodayNote({day}:{day:Date}){
    const [notes,setNotes,saved]=useLocalState<Record<string,string>>('yr-weeknotes.v1',{});
    const [openDay,selectDay]=useState(day);
    const [draft,edit]=useState(''),[time,setTime]=useState(''),[status,setStatus]=useState('');
    const alarm=useContext(AlarmCtx)!;
    const dlg=useRef<HTMLDialogElement>(null);
    const k=cityDayKey(openDay), title=weekNames[openDay.getUTCDay()];
    function open(){selectDay(day);edit(notes[cityDayKey(day)]||'');setTime('');setStatus('');dlg.current?.showModal();}
    function save(){const n={...notes};if(draft.trim())n[k]=draft;else delete n[k];setNotes(n);if(time&&draft.trim())alarm.add(time,draft.trim().slice(0,100));setTime('');setStatus(time&&draft.trim()?'تم ضبط تذكير للموعد القادم بتوقيت الجهاز.':draft.trim()?'تم حفظ الملاحظة.':'تم مسح الملاحظة.');}
    return <>
    <FileButton className="yr-today-note" onClick={open}>ملاحظة اليوم{notes[cityDayKey(day)]?' ✓':''}</FileButton>
    <dialog ref={dlg} className="yr-menu yr-note-dialog" aria-label={'ملاحظة '+title}><div className="yr-dialog-inner">
        <div className="yr-side-head"><strong>ملاحظة - {title}</strong><FileButton compact variant="ghost" aria-label="إغلاق الملاحظة" onClick={()=>dlg.current?.close()}>✕</FileButton></div>
        <Caption>{new Intl.DateTimeFormat('ar-EG',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC',calendar:'gregory'}).format(openDay)}</Caption>
        <label className="yr-story-label">ملاحظتك<textarea rows={4} maxLength={2500} value={draft} onChange={e=>edit(e.target.value)} placeholder="اكتب ملاحظات اليوم هنا…"/></label>
        <label className="yr-story-label">وقت تذكير اختياري (بتوقيت الجهاز)<input type="time" value={time} onChange={e=>setTime(e.target.value)}/></label>
        {time&&<Caption>التذكير للموعد القادم، والموقع مفتوح وأمامك. فعّل صوته من صفحة المنبه.</Caption>}
        <FileButton variant="primary" onClick={save}>{time&&draft.trim()?'حفظ + تذكير':'حفظ الملاحظة'}</FileButton>
        <Caption>{saved.message}</Caption>{status&&<p role="status" className="yr-copy">{status}</p>}
        <div className="yr-actions"><Link className="file-button" to="/daily" onClick={()=>dlg.current?.close()}>ملاحظات الأسبوع</Link><FileButton onClick={()=>dlg.current?.close()}>اقفل</FileButton></div>
    </div></dialog></>;
}
function FaithChecklist() {
    const {date}=usePrayers(1000);
    const [v,save]=useLocalState<{date:string;done:string[]}>('yr-awrad.v1',{date:'',done:[]});
    const [legacy]=useLocalState<{day:string;list:boolean[]}>('yr-faith-check.v1',{day:'',list:[]});
    const done=v.date===date?v.done:legacy.day===cityDayKey(cityCalendarDay(date))?[...(legacy.list[0]?['p0']:[]),...(legacy.list[1]?['q']:[])]:[];
    const prayers=['الفجر','الظهر','العصر','المغرب','العشاء'];
    const rawatib=['٢ قبل الفجر','٢ قبل الفجر','٤ قبل الظهر','٤ قبل الظهر','٤ قبل الظهر','٤ قبل الظهر','٢ بعد الظهر','٢ بعد الظهر','٢ بعد المغرب','٢ بعد المغرب','٢ بعد العشاء','٢ بعد العشاء'];
    function toggle(k:string){save({date,done:done.includes(k)?done.filter(x=>x!==k):[...done,k]});}
    const group=(title:string,prefix:string,items:string[])=><details className="yr-details" open={prefix==='p'||undefined}><summary>{title} · <bdi>{format(done.filter(x=>x.startsWith(prefix)).length)}/{format(items.length)}</bdi></summary>{items.map((item,i)=><label className="yr-check" key={i}><input type="checkbox" checked={done.includes(prefix+i)} onChange={()=>toggle(prefix+i)}/>{item}</label>)}</details>;
    return <div className="yr-card"><h2 className="yr-site-heading">أورادي اليومية</h2>{group('الصلوات المفروضة','p',prayers)}{group('السنن الرواتب (ركعات)','r',rawatib)}<label className="yr-check"><input type="checkbox" checked={done.includes('q')} onChange={()=>toggle('q')}/>قرأت ورد القرآن</label><Caption><TextLink href="https://sunnah.com/muslim:728a">فضل اثنتي عشرة ركعة تطوّعًا · صحيح مسلم</TextLink></Caption><Link className="file-button" to="/daily?adhkar">أذكار الصباح والمساء والنوم</Link></div>;
}
function Daily() {
    useEffect(() => {
        const go = () => { const m = location.hash.match(/[?](tasbih|adhkar|faith|hadith)$/); if (m) requestAnimationFrame(() => document.getElementById(m[1])?.scrollIntoView({ block: 'start', behavior: 'instant' })); };
        go(); addEventListener('hashchange', go); return () => removeEventListener('hashchange', go);
    }, []);
    return <>
        <WeekNotes />
        <div id="faith"><FaithChecklist /></div>
        <section id="hadith" aria-label="حديث اليوم"><p className="yr-label" style={{ fontSize: 16 }}>حديث اليوم</p><Hadith /></section>
        <section id="tasbih" aria-label="المسبحة"><p className="yr-label" style={{ fontSize: 16 }}>المسبحة</p><Tasbih /></section>
        <section id="adhkar" aria-label="الأذكار"><p className="yr-label" style={{ fontSize: 16 }}>الأذكار المقروءة</p><Adhkar /></section>
        <section aria-label="ملاحظاتي"><p className="yr-label" style={{ fontSize: 16 }}>ملاحظاتي</p><Notes /></section>
    </>;
}

function Notebook() {
    return <section aria-label="المفكرة">
        <h2 className="yr-site-heading">📝 المفكرة</h2>
        <WeekNotes />
        <section aria-label="ملاحظاتي"><p className="yr-label" style={{ fontSize: 16 }}>ملاحظاتي</p><Notes /></section>
    </section>;
}

/* ---------------- المواقيت والتقويم والقبلة ---------------- */

type Town = { id: string; label: string; region: string; lat: number; lon: number; tz: string; method?: number; cc?: string; admin?: string; alias?: string };
const city = (country: string, tz: string, method: number | undefined, list: [string, number, number][]): Town[] => list.map(([label, lat, lon]) => ({ id: label, label, region: country, lat, lon, tz, ...(method ? { method } : {}) }));
const cities: Town[] = [
    ...city('السعودية', 'Asia/Riyadh', 4, [['جدة',21.4858,39.1925],['مكة المكرمة',21.4225,39.8262],['المدينة المنورة',24.5247,39.5692],['الرياض',24.7136,46.6753],['الدمام',26.4207,50.0888],['الخبر',26.2172,50.1971],['أبها',18.2164,42.5053],['الطائف',21.2703,40.4158],['تبوك',28.3838,36.555],['بريدة',26.326,43.975],['حائل',27.5114,41.7208]]),
    ...city('مصر', 'Africa/Cairo', 5, [['القاهرة',30.0444,31.2357],['الجيزة',30.0131,31.2089],['الإسكندرية',31.2001,29.9187],['المنصورة',31.0409,31.3785],['طنطا',30.7865,31.0004],['الزقازيق',30.5877,31.502],['دمياط',31.4165,31.8133],['بورسعيد',31.2653,32.3019],['السويس',29.9668,32.5498],['الإسماعيلية',30.5965,32.2715],['بني سويف',29.0661,31.0994],['المنيا',28.1099,30.7503],['أسيوط',27.1809,31.1837],['سوهاج',26.5569,31.6948],['قنا',26.1551,32.716],['الأقصر',25.6872,32.6396],['أسوان',24.0889,32.8998]]),
    ...city('الإمارات', 'Asia/Dubai', undefined, [['أبوظبي',24.4539,54.3773],['دبي',25.2048,55.2708],['الشارقة',25.3463,55.4209],['عجمان',25.4052,55.5136],['رأس الخيمة',25.7895,55.9432],['الفجيرة',25.1288,56.3265],['العين',24.2075,55.7447]]),
    ...city('الكويت', 'Asia/Kuwait', undefined, [['مدينة الكويت',29.3759,47.9774],['حولي',29.3339,48.0291],['الفروانية',29.2772,47.973],['الجهراء',29.3375,47.6581],['الأحمدي',29.0769,48.0838]]),
    ...city('قطر', 'Asia/Qatar', undefined, [['الدوحة',25.2854,51.531],['الريان',25.2919,51.4244],['الوكرة',25.1659,51.5976]]),
    ...city('البحرين', 'Asia/Bahrain', undefined, [['المنامة',26.2285,50.586],['المحرق',26.2572,50.6119],['الرفاع',26.13,50.555]]),
    ...city('عُمان', 'Asia/Muscat', undefined, [['مسقط',23.588,58.3829],['صلالة',17.0151,54.0924],['صحار',24.3461,56.7075],['نزوى',22.9333,57.5333]]),
    ...city('الأردن', 'Asia/Amman', undefined, [['عمّان',31.9539,35.9106],['الزرقاء',32.0728,36.088],['إربد',32.5568,35.8469],['العقبة',29.5321,35.0063]]),
    ...city('فلسطين', 'Asia/Gaza', undefined, [['القدس',31.7683,35.2137],['غزة',31.5017,34.4668],['رام الله',31.9038,35.2034],['نابلس',32.2211,35.2544],['الخليل',31.5326,35.0998]]),
    ...city('لبنان', 'Asia/Beirut', undefined, [['بيروت',33.8938,35.5018],['طرابلس',34.4367,35.8497],['صيدا',33.5631,35.3689]]),
    ...city('سوريا', 'Asia/Damascus', undefined, [['دمشق',33.5138,36.2765],['حلب',36.2021,37.1343],['حمص',34.7324,36.7137]]),
    ...city('العراق', 'Asia/Baghdad', undefined, [['بغداد',33.3152,44.3661],['البصرة',30.5085,47.7804],['الموصل',36.335,43.1189],['أربيل',36.1901,44.0092],['النجف',32.0,44.3333]]),
    ...city('اليمن', 'Asia/Aden', undefined, [['صنعاء',15.3694,44.191],['عدن',12.7855,45.0185],['تعز',13.5795,44.0209]]),
    ...city('ليبيا', 'Africa/Tripoli', undefined, [['طرابلس',32.8872,13.1913],['بنغازي',32.1194,20.0869],['مصراتة',32.3754,15.0925]]),
    ...city('تونس', 'Africa/Tunis', undefined, [['تونس',36.8065,10.1815],['صفاقس',34.7406,10.7603],['سوسة',35.8256,10.6084]]),
    ...city('الجزائر', 'Africa/Algiers', undefined, [['الجزائر',36.7538,3.0588],['وهران',35.6987,-0.6349],['قسنطينة',36.365,6.6147]]),
    ...city('المغرب', 'Africa/Casablanca', undefined, [['الرباط',34.0209,-6.8416],['الدار البيضاء',33.5731,-7.5898],['فاس',34.0181,-5.0078],['مراكش',31.6295,-7.9811],['طنجة',35.7595,-5.834]]),
    ...city('السودان', 'Africa/Khartoum', undefined, [['الخرطوم',15.5007,32.5599],['أم درمان',15.6445,32.4777],['بورتسودان',19.6158,37.2164]]),
    ...city('موريتانيا', 'Africa/Nouakchott', undefined, [['نواكشوط',18.0735,-15.9582]]),
    ...city('تركيا', 'Europe/Istanbul', undefined, [['إسطنبول',41.0082,28.9784],['أنقرة',39.9334,32.8597],['إزمير',38.4237,27.1428],['بورصة',40.1885,29.061]]),
];
const historicCountryCodes=['SA','EG','AE','KW','QA','BH','OM','JO','PS','LB','SY','IQ','YE','LY','TN','DZ','MA','SD','MR','TR'];
const historicCountries=[...new Set(cities.map(c=>c.region))];
const displayRegions=typeof Intl.DisplayNames==='function'?new Intl.DisplayNames(['ar'],{type:'region'}):null;
const countryName=(cc:string)=>historicCountries[historicCountryCodes.indexOf(cc)]??displayRegions?.of(cc)??cc;
const countries=['SA','EG',...countryCodes.filter(cc=>cc!=='SA'&&cc!=='EG').sort((a,b)=>countryName(a).localeCompare(countryName(b),'ar'))];
const TownCtx = createContext({custom: [] as Town[], setCustom: (_: Town[]) => {}, ready: false, message: '', id: 'جدة', setId: (_: string) => {}, directoryTown: null as Town|null, setDirectoryTown: (_:Town|null)=>{}, choiceReady: false, choiceMessage: ''});
const townLabel = (c: Town) => c.id.startsWith('geo:') ? `${c.label} (${c.region})` : c.label;
function useTowns() { const state = useContext(TownCtx); const towns = [...cities, ...state.custom]; return {...state, towns, current: towns.find(x => x.id === state.id) ?? (state.directoryTown?.id===state.id?state.directoryTown:null) ?? cities[0]}; }
const townCache:Partial<Record<string,Promise<Town[]>>>={};
function loadTownDirectory(cc:string){
    if(cc!=='EG'&&cc!=='SA')return Promise.resolve([] as Town[]);
    if(!townCache[cc]) townCache[cc]=(async()=>{
        const parts=await Promise.all(Array.from({length:cc==='EG'?3:1},(_,i)=>i+1).map(async i=>{
            const res=await fetch(`./towns-${cc.toLowerCase()}-${i}.txt`);if(!res.ok)throw Error('town directory');return res.text();
        }));
        const bytes=Uint8Array.from(atob(parts.join('').replace(/\s/g,'')),ch=>ch.charCodeAt(0));
        const text=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
        return (JSON.parse(text) as [number,string,string,number,number,string][]).map(([id,label,alias,lat,lon,admin])=>({id:`town:${cc}:${id}`,label,alias,admin,region:countryName(cc),cc,lat,lon,tz:cc==='SA'?'Asia/Riyadh':'Africa/Cairo',method:cc==='SA'?4:5}));
    })().catch(e=>{delete townCache[cc];throw e;});
    return townCache[cc]!;
}
type GeoResult = { id: number; name: string; admin1?: string; country?: string; country_code?: string; latitude: number; longitude: number; timezone: string; feature_code?: string };
function TownPicker() {
    const state = useTowns();
    const [query, setQuery] = useState('');
    const [matches, setMatches] = useState<Town[]>([]);
    const [message, setMessage] = useState('');
    const [busy, setBusy] = useState(false);
    const req = useRef<AbortController | null>(null);
    const [country,setCountry]=useState(()=>state.current.cc??historicCountryCodes[historicCountries.indexOf(state.current.region)]??'SA');
    const [directory,setDirectory]=useState<Town[]>([]);
    const [dirStatus,setDirStatus]=useState('');
    const [dirRetry,setDirRetry]=useState(0);
    const [filter,setFilter]=useState(''); const [dirPage,setDirPage]=useState(0);
    const [manualLabel,setManualLabel]=useState('');const [manualLat,setManualLat]=useState('');const [manualLon,setManualLon]=useState('');
    const [manualBusy,setManualBusy]=useState(false);const [manualError,setManualError]=useState('');
    const manualRequest=useRef(0);const manualAbort=useRef<AbortController|null>(null);
    useEffect(()=>()=>{manualRequest.current++;manualAbort.current?.abort();},[]);
    useEffect(()=>{const cc=state.current.cc??historicCountryCodes[historicCountries.indexOf(state.current.region)];if(cc)setCountry(cc);},[state.id]);
    useEffect(()=>{
        let canceled=false;setDirectory([]);setDirStatus('');
        if(country==='EG'||country==='SA'){
            setDirStatus('جارٍ تحميل دليل المدن…');
            void loadTownDirectory(country).then(rows=>{if(!canceled){setDirectory(rows);setDirStatus('');}}).catch(()=>{if(!canceled)setDirStatus('تعذر تحميل دليل المدن.');});
        }
        return ()=>{canceled=true;};
    },[country,dirRetry]);
    const region=countryName(country);
    const presets=cities.filter(t=>t.region===region);
    const selectedDirectory=directory.filter(t=>t.cc===country&&!presets.some(p=>normalize(p.label)===normalize(t.label)&&Math.abs(p.lat-t.lat)<.05&&Math.abs(p.lon-t.lon)<.05));
    const needle=normalize(filter);
    const list=[...presets,...selectedDirectory].filter(t=>!needle||[t.label,t.alias,t.admin].some(v=>v&&normalize(v).includes(needle)));
    const paged=list.slice(dirPage*100,(dirPage+1)*100);
    const pinned=state.custom.filter(t=>t.cc===country||(!t.cc&&t.region.endsWith(region)));
    const chosen=state.current.cc===country||state.current.region===region?state.current:null;
    function pick(t:Town){if(t.id.startsWith('town:'))state.setDirectoryTown(t);state.setId(t.id);setMessage(`تم اختيار ${t.label} للمواقيت والقبلة.`);}
    function locateManual(){
        if(!navigator.geolocation||!canUse('geolocation')){setManualError('الموقع غير متاح هنا؛ اكتب الإحداثيات يدويًا.');return;}
        const token=++manualRequest.current;setManualBusy(true);setManualError('');
        navigator.geolocation.getCurrentPosition(pos=>{if(token!==manualRequest.current)return;setManualLat(pos.coords.latitude.toFixed(5));setManualLon(pos.coords.longitude.toFixed(5));setManualBusy(false);},()=>{if(token!==manualRequest.current)return;setManualError('تعذر قراءة الموقع. اكتب الإحداثيات أو راجع إذن الموقع.');setManualBusy(false);},{timeout:10000,maximumAge:0,enableHighAccuracy:true});
    }
    async function saveManual(){
        const parse=(text:string)=>Number(normalize(text).replace(/[،٫,]/g,'.').replace(/−/g,'-'));
        const label=manualLabel.trim(),lat=parse(manualLat),lon=parse(manualLon);
        if(!label||!manualLat.trim()||!manualLon.trim()||!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180){setManualError('اكتب اسمًا وخط عرض بين −٩٠ و٩٠ وخط طول بين −١٨٠ و١٨٠.');return;}
        const token=++manualRequest.current;setManualBusy(true);setManualError('');
        const controller=new AbortController();manualAbort.current=controller;const timer=window.setTimeout(()=>controller.abort(),11000);
        try{
            let tz=country==='SA'?'Asia/Riyadh':country==='EG'?'Africa/Cairo':'';
            if(!tz){
                const d=new Date(),day=[String(d.getUTCDate()).padStart(2,'0'),String(d.getUTCMonth()+1).padStart(2,'0'),d.getUTCFullYear()].join('-');
                const res=await fetch(`https://api.aladhan.com/v1/timings/${day}?`+new URLSearchParams({latitude:String(lat),longitude:String(lon)}),{signal:controller.signal});
                if(!res.ok)throw Error('timezone');tz=(await res.json()).data?.meta?.timezone;
            }
            if(!tz)throw Error('timezone');new Intl.DateTimeFormat('ar',{timeZone:tz});
            if(token!==manualRequest.current)return;
            add({id:`manual:${country}:${normalize(label).slice(0,50)}:${lat}:${lon}`,label,region,cc:country,lat,lon,tz,method:country==='SA'?4:country==='EG'?5:undefined});
            setManualLabel('');setManualLat('');setManualLon('');
        }catch{if(token===manualRequest.current)setManualError('تعذر تحديد توقيت المدينة. راجع الإحداثيات وحاول مرة أخرى.');}
        finally{clearTimeout(timer);if(token===manualRequest.current)setManualBusy(false);}
    }
    useEffect(() => () => req.current?.abort(), []);
    async function search() {
        if (query.trim().length < 2) { setMessage('اكتب اسم المدينة أولًا.'); return; }
        req.current?.abort(); const request = new AbortController(); req.current = request;
        const timer = window.setTimeout(() => request.abort(), 9000);
        setBusy(true); setMatches([]); setMessage('');
        try {
            const r = await fetch('https://geocoding-api.open-meteo.com/v1/search?' + new URLSearchParams({ name: query.trim().replace(/،/g, ','), count: '15', language: 'ar', format: 'json', countryCode:country }), { signal: request.signal });
            if (!r.ok) throw new Error();
            const v = await r.json();
            const found = ((v.results ?? []) as GeoResult[]).filter(g => g.feature_code?.startsWith('PPL') && g.name && g.country && Number.isFinite(g.latitude) && Number.isFinite(g.longitude) && g.timezone).flatMap(g => {
                try { new Intl.DateTimeFormat('ar', { timeZone: g.timezone }); } catch { return []; }
                return [{ id: `geo:${g.id}`, label: g.name, region: [...new Set([g.admin1, g.country].filter(n => n && n !== g.name))].join('، ') || g.country!, lat: g.latitude, lon: g.longitude, tz: g.timezone, cc:g.country_code, method: g.country_code === 'SA' ? 4 : g.country_code === 'EG' ? 5 : undefined }];
            });
            if (req.current !== request) return;
            setMatches(found.slice(0, 8));
            if (!found.length) setMessage('لم نجد مدينة بهذا الاسم. جرّب اسمًا آخر أو اكتب المدينة بالإنجليزي.');
        } catch { if (req.current === request) setMessage('تعذر البحث الآن. جرّب مرة أخرى.'); }
        finally { window.clearTimeout(timer); if (req.current === request) setBusy(false); }
    }
    function add(t: Town) {
        if (!state.ready || !state.choiceReady) return;
        const existing = state.custom.find(x => x.id === t.id || (x.cc===t.cc&&normalize(x.label)===normalize(t.label)&&Math.abs(x.lat-t.lat)<.002&&Math.abs(x.lon-t.lon)<.002));
        if (existing) state.setId(existing.id);
        else { if (state.custom.length >= 20) { setMessage('القائمة فيها ٢٠ مدينة مضافة. احذف واحدة لإضافة مدينة أخرى.'); return; } state.setCustom([t,...state.custom]); state.setId(t.id); }
        const picked = existing ?? t;
        setMatches([]); setQuery(''); setMessage(`تم اختيار ${townLabel(picked)} للمواقيت والقبلة.`);
    }
    function remove(t: Town) {
        if (state.id === t.id) state.setId(cities[0].id);
        state.setCustom(state.custom.filter(x => x.id !== t.id));
        setMessage(`أُزيلت ${townLabel(t)} من مدنك.`);
    }
    return <>
        <div className="yr-form" style={{ borderStyle: 'solid' }}>
            <label>الدولة<select aria-label="الدولة" value={country} onChange={e=>{req.current?.abort();req.current=null;manualRequest.current++;manualAbort.current?.abort();setManualBusy(false);setManualError('');setManualLabel('');setManualLat('');setManualLon('');setBusy(false);setCountry(e.target.value);setFilter('');setDirPage(0);setMatches([]);setQuery('');setMessage('');}}>{countries.map(cc=><option key={cc} value={cc}>{countryName(cc)}</option>)}</select></label>
            {(country==='SA'||country==='EG')&&<label>صفِّ المدن<input type="search" value={filter} onChange={e=>{setFilter(e.target.value);setDirPage(0);}} placeholder="اسم المدينة بالعربي أو بالإنجليزي"/></label>}
            {(list.length>0||chosen||pinned.length>0)&&<label>المدينة<select aria-label="المدينة" disabled={!state.choiceReady} value={chosen?.id??''} onChange={e=>{const t=[...pinned,...paged].find(t=>t.id===e.target.value);if(t)pick(t);}}>
                <option value="">اختر المدينة…</option>
                {pinned.length>0&&<optgroup label="مدنك المضافة">{pinned.map(t=><option key={t.id} value={t.id}>{t.label}</option>)}</optgroup>}
                {chosen&&![...pinned,...paged].some(t=>t.id===chosen.id)&&<option value={chosen.id}>{chosen.label}</option>}
                {paged.map(t=><option key={t.id} value={t.id}>{t.label}{t.admin?' · '+t.admin:''}</option>)}
            </select></label>}
            {list.length>100&&<div className="yr-actions"><FileButton compact disabled={!dirPage} onClick={()=>setDirPage(p=>p-1)}>المدن السابقة</FileButton><Caption>{format(dirPage*100+1)}–{format(Math.min((dirPage+1)*100,list.length))} من {format(list.length)}</Caption><FileButton compact disabled={(dirPage+1)*100>=list.length} onClick={()=>setDirPage(p=>p+1)}>المدن التالية</FileButton></div>}
            {dirStatus&&<p className="yr-copy" role="status">{dirStatus}{dirStatus.startsWith('تعذر')&&<> <FileButton compact onClick={()=>setDirRetry(n=>n+1)}>أعد المحاولة</FileButton></>}</p>}
            {needle&&!list.length&&!dirStatus&&<Caption>لا توجد نتيجة في الدليل. استخدم البحث الإضافي بالأسفل لتهجئة أخرى.</Caption>}
            <Caption>{country==='SA'||country==='EG'?<>دليل المدن والقرى من <TextLink href="https://download.geonames.org/export/dump/readme.txt">GeoNames</TextLink> (<TextLink href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</TextLink>). الحساب بأم القرى للسعودية، والهيئة المصرية لمصر.</>:'ابحث عن المدينة أدناه داخل الدولة التي اخترتها.'}</Caption>
        </div>
        {state.custom.length > 0 && <div className="yr-city" role="group" aria-label="مدنك المضافة">{state.custom.map(c => <FileButton key={c.id} variant="secondary" compact selected={state.current.id === c.id} disabled={!state.choiceReady} onClick={() => {state.setId(c.id);setMessage('');}}>{townLabel(c)}</FileButton>)}</div>}
        <details className="yr-details" key={country} open={country!=='SA'&&country!=='EG'?true:undefined}><summary>ابحث عن مدينة أخرى في {region}</summary>
            <div className="yr-form">
                <label>اسم المدينة<input type="search" value={query} maxLength={100} placeholder="مثال: أبها أو الإسكندرية" onChange={e => setQuery(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !busy) void search(); }} /></label>
                <FileButton variant="primary" disabled={busy} onClick={() => void search()}>{busy ? 'جارٍ البحث…' : 'ابحث عن المدينة'}</FileButton>
                {matches.map(t => <FileButton key={t.id} variant="secondary" disabled={!state.ready || !state.choiceReady} onClick={() => add(t)}>{townLabel(t)}</FileButton>)}
                {state.custom.length > 0 && <><p className="yr-label">مدنك المضافة</p><div className="yr-actions">{state.custom.map(t => <FileButton key={t.id} variant="ghost" compact disabled={!state.ready} onClick={() => remove(t)}>حذف {t.label}</FileButton>)}</div></>}
                <Caption>البحث يرسل اسم المدينة إلى <TextLink href="https://open-meteo.com/en/docs/geocoding-api">Open-Meteo</TextLink>. {state.message}</Caption>
            </div>
        </details>
        <details className="yr-details" key={'manual-'+country}><summary>أضف مدينة يدويًا أو بالموقع</summary>
            <div className="yr-form"><label>اسم المدينة الجديدة<input value={manualLabel} maxLength={60} onChange={e=>setManualLabel(e.target.value)} /></label>
            <label>خط عرض المدينة<input dir="ltr" inputMode="decimal" value={manualLat} onChange={e=>{setManualLat(e.target.value);}} /></label>
            <label>خط طول المدينة<input dir="ltr" inputMode="decimal" value={manualLon} onChange={e=>{setManualLon(e.target.value);}} /></label>
            <div className="yr-actions"><FileButton disabled={manualBusy} onClick={locateManual}>املأ الإحداثيات من موقعي</FileButton><FileButton variant="primary" disabled={manualBusy||!state.ready||!state.choiceReady} onClick={()=>void saveManual()}>احفظ المدينة</FileButton></div>
            {manualError&&<p role="alert" className="yr-copy">{manualError}</p>}
            <Caption>تُحفظ في هذا المتصفح وتظهر أول القائمة. تُرسل الإحداثيات إلى خدمة المواقيت عند حساب أوقات الصلاة.</Caption></div></details>
        {message && <p role="status" className="yr-copy">{message}</p>}
    </>;
}
const prayerNames: [string, string][] = [['Fajr', 'الفجر'], ['Sunrise', 'الشروق'], ['Dhuhr', 'الظهر'], ['Asr', 'العصر'], ['Maghrib', 'المغرب'], ['Isha', 'العشاء']];
type Prayer = { name: string; time: string };
type Timings = { date: string; times: Prayer[]; nextDay: Prayer[] };
const localDate = (date: Date, tz: string) => new Intl.DateTimeFormat('en-GB', {timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit'}).format(date).replaceAll('/', '-');
const localTime = (date: Date, tz: string) => new Intl.DateTimeFormat('en-GB', {timeZone:tz,hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(date);
const secs = (time: string) => { const [h,m,s] = time.split(':').map(Number); return h*3600+m*60+(s||0); };
function usePrayers(tick: number) {
    const { current: c, choiceMessage } = useTowns();
    const city = townLabel(c);
    const [result, setResult] = useState<{ key:string; data:Timings } | null>(null);
    const [err, setErr] = useState('');
    const [retry, setRetry] = useState(0);
    const [now, setNow] = useState(() => new Date());
    const tz = c.tz;
    const date = localDate(now, tz);
    const key = `${c.id} ${date}`;
    useEffect(() => { const update = () => setNow(new Date()); const timer = window.setInterval(update, tick); document.addEventListener('visibilitychange',update); return () => { clearInterval(timer); document.removeEventListener('visibilitychange',update); }; }, [tick]);
    useEffect(() => {
        const a = new AbortController();
        setErr('');
        const [d,m,y] = date.split('-').map(Number);
        const tomorrowDay = new Date(Date.UTC(y,m-1,d+1,12));
        const tomorrow = localDate(tomorrowDay,'UTC');
        const fetchDay = async (day: string) => {
            const params = new URLSearchParams({ latitude: String(c.lat), longitude: String(c.lon), timezonestring: tz });
            if (c.method) params.set('method', String(c.method));
            const r = await fetch(`https://api.aladhan.com/v1/timings/${day}?${params}`, { signal:a.signal });
            if (!r.ok) throw new Error();
            const {data} = await r.json();
            if (data?.date?.gregorian?.date !== day || data?.meta?.timezone !== tz) throw new Error();
            const h = data?.date?.hijri;
            const times = prayerNames.map(([k,name]) => ({ name, time: String(data?.timings?.[k] ?? '').split(' ')[0] }));
            if (!times.every(t => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t.time)) || !h?.month?.ar) throw new Error();
            return { date: `${h.weekday.ar} ${format(Number(h.day))} ${h.month.ar} ${String(h.year).replace(/\d/g,d=>'٠١٢٣٤٥٦٧٨٩'[Number(d)])}هـ`, times };
        };
        void (async () => {
            try {
                const today = await fetchDay(date);
                if (a.signal.aborted) return;
                setResult({key, data: {...today, nextDay:[]}});
                try { const nextDay = (await fetchDay(tomorrow)).times; if (!a.signal.aborted) setResult({key, data: {...today, nextDay}}); } catch { /* today's schedule remains valid */ }
            } catch { if (!a.signal.aborted) setErr(key); }
        })();
        return () => a.abort();
    }, [c.id, c.lat, c.lon, c.method, date, retry, tz]);
    const data = result?.key === key ? result.data : null;
    const time = localTime(now, tz);
    const future = data?.times.find(t => t.name !== 'الشروق' && secs(t.time) > secs(time));
    const next = future ?? data?.nextDay[0];
    const wait = next ? Math.max(0,secs(next.time)-secs(time)+(future ? 0 : 86400)) : 0;
    return {city,choiceMessage,data,tz, date,time,next, nextTomorrow:!!next&&!future, wait, error:err===key, retry:() => setRetry(r=>r+1)};
}
function PrayerRows({p}: {p: ReturnType<typeof usePrayers>}) {
    return p.data && <div className="yr-times">{p.data.times.map(t => <div key={t.name} className="yr-time" data-next={!p.nextTomorrow && p.next?.name === t.name || undefined}><span>{t.name}</span><bdi>{t.time}</bdi></div>)}</div>;
}
function PrayerStatus({p}: {p: ReturnType<typeof usePrayers>}) {
    if (!p.error) return <p className="yr-copy" role="status">جارٍ تحميل المواقيت…</p>;
    return <><p className="yr-copy" role="status">تعذر تحميل مواقيت {p.city} الآن.</p><FileButton variant="secondary" onClick={p.retry}>حاول مرة أخرى</FileButton></>;
}
type PrayerPrefs={enabled:boolean; play:boolean; pause:boolean; voice:string; lead:number; resume:number};
const prayerDefaults:PrayerPrefs={enabled:false,play:true,pause:false,voice:'makkah',lead:0,resume:0};
const PrayerCtx=createContext<{prefs:PrayerPrefs;save:(p:PrayerPrefs)=>void;test:(v:string)=>void;status:string;soundReady:boolean;previewing:boolean;stopPreview:()=>void}|null>(null);
function usePrayerAlert(engine: ReturnType<typeof useRadioEngine>) {
    const p=usePrayers(1000);
    const [prefs,save]=useLocalState('yr-prayer-alerts.v1',prayerDefaults);
    const clip=useRef<HTMLAudioElement|null>(null);
    const [status,setStatus]=useState('');
    const [soundReady,setSoundReady]=useState(false);
    const [previewing,setPreviewing]=useState(false);
    const previewToken=useRef(0);
    const [message,setMessage]=useState('');
    const [waiting,setWaiting]=useState(false);
    const armed=useRef(false), timer=useRef<number>(), finish=useRef<(()=>void)|null>(null), resume=useRef<(()=>void)|null>(null);
    const fired=useRef(new Set<string>());
    function abort(back:boolean){previewToken.current++;setPreviewing(false);clearTimeout(timer.current);finish.current=null;if(clip.current){clip.current.onended=null;clip.current.onerror=null;clip.current.pause();}setWaiting(false);if(back)resume.current?.();resume.current=null;}
    function test(v:string){
        abort(true);const id=previewToken.current;const a=clip.current??(clip.current=new Audio());
        a.onended=()=>{if(previewToken.current===id)setPreviewing(false);};a.onerror=null;
        a.src=adhanSounds[v]??adhanSounds.makkah;setStatus('جارٍ تحميل الأذان…');setPreviewing(true);
        void a.play().then(()=>{if(previewToken.current!==id)return;armed.current=true;setSoundReady(true);setStatus('تم تفعيل صوت الأذان لهذه الجلسة.');}).catch(()=>{if(previewToken.current!==id)return;setPreviewing(false);setStatus('تعذر تشغيل العينة. جرّب تسجيلًا آخر.');});
    }
    useEffect(()=>()=>{clearTimeout(timer.current);clip.current?.pause();},[]);
    useEffect(()=>{
        function check(){
        if(!prefs.enabled||document.hidden||!p.data)return;
        const now=new Date();if(localDate(now,p.tz)!==p.date)return;
        const min=Math.floor(secs(localTime(now,p.tz))/60);
        for(const prayer of p.data.times){
            if(prayer.name==='الشروق')continue;
            const due=secs(prayer.time)/60;
            const kind=due===min?'now':prefs.lead>0&&due-prefs.lead===min?'before':'';
            if(!kind)continue;
            const key=[p.date,p.city,prayer.time,kind].join('|'); if(fired.current.has(key)) continue;
            if(fired.current.size>40)fired.current.clear();fired.current.add(key);
            setMessage(kind==='now'?'حان وقت صلاة '+prayer.name:'باقي '+format(prefs.lead)+' دقائق على صلاة '+prayer.name);
            if(kind!=='now')continue;
            if(prefs.play&&!armed.current)setMessage('حان وقت صلاة '+prayer.name+' · فعّل الصوت من إعدادات الأذان.');
            abort(true);
            if(prefs.pause&&(armed.current||!prefs.play))resume.current=engine.pauseForAdhan();
            const end=()=>{if(finish.current!==end)return;finish.current=null;clearTimeout(timer.current);setWaiting(false); if(prefs.resume<0){resume.current=null;return;} if(resume.current)timer.current=window.setTimeout(()=>{const cb=resume.current;resume.current=null;cb?.();},prefs.resume*60000);};
            finish.current=end;
            if(prefs.play&&armed.current){
                const media=clip.current??(clip.current=new Audio());const src=adhanSounds[prefs.voice]??adhanSounds.makkah;
                if(media.src!==src)media.src=src;else try{media.currentTime=0;}catch{}
                const failed=()=>{if(finish.current!==end)return;setStatus('تعذر تشغيل الأذان؛ يظهر التنبيه على الشاشة.');setMessage('حان وقت صلاة '+prayer.name+' · تعذر تشغيل الصوت.');end();};
                media.onended=end;media.onerror=failed;
                timer.current=window.setTimeout(()=>{media.pause();end();},300000);setWaiting(true);
                void media.play().catch(failed);
            }else end();
        }
        }
        check();
        document.addEventListener('visibilitychange',check);
        return ()=>document.removeEventListener('visibilitychange',check);
    },[p.time,p.data,p.city,p.date,prefs]);
    return {prefs,save:(v:PrayerPrefs)=>{abort(true);save(v);},test,status,soundReady,previewing,stopPreview:()=>{abort(true);setStatus(armed.current?'صوت الأذان مفعّل لهذه الجلسة.':'');},message,waiting,close:()=>{abort(true);setMessage('');}};
}
function AdhanSettings(){
    const a=useContext(PrayerCtx)!;const panel=useRef<HTMLDialogElement>(null);const [draft,edit]=useState(a.prefs);
    return <><FileButton onClick={()=>{edit(a.prefs);panel.current?.showModal();}}>إعدادات المواقيت والأذان</FileButton><dialog ref={panel} className="yr-menu yr-station-panel" aria-label="إعدادات المواقيت والأذان"><h2 className="yr-site-heading">إعدادات المواقيت والأذان</h2>
    <div className="yr-form">
    <label className="yr-check"><input type="checkbox" checked={draft.enabled} onChange={e=>edit({...draft,enabled:e.target.checked})}/>فعّل تنبيهات الصلاة</label>
    <label className="yr-check"><input type="checkbox" checked={draft.pause} onChange={e=>edit({...draft,pause:e.target.checked})}/>أوقف الراديو وقت الأذان</label>
    <label className="yr-check"><input type="checkbox" checked={draft.play} onChange={e=>edit({...draft,play:e.target.checked})}/>شغّل صوت الأذان</label>
    <label>صوت الأذان<select value={draft.voice} onChange={e=>edit({...draft,voice:e.target.value})}><AdhanOptions/></select></label>
    {(() => {const voice=adhanVoices.find(v=>v.id===draft.voice);return voice&&<Caption><TextLink href={voice.source}>مصدر التسجيل</TextLink></Caption>;})()}
    <FileButton selected={a.soundReady} onClick={()=>a.test(draft.voice)}>{a.soundReady?'جرّب صوت الأذان مرة أخرى':'جرّب وفعّل الصوت لهذه الجلسة'}</FileButton>{a.previewing&&<FileButton onClick={a.stopPreview}>أوقف تجربة الأذان</FileButton>}<span role="status">{a.status}</span>
    <label>التذكير قبل الصلاة<select value={draft.lead} onChange={e=>edit({...draft,lead:Number(e.target.value)})}><option value="0">بدون</option><option value="5">٥ دقائق</option><option value="10">١٠ دقائق</option><option value="15">١٥ دقيقة</option></select></label>
    <label>استئناف الراديو<select value={draft.resume} onChange={e=>edit({...draft,resume:Number(e.target.value)})}><option value="0">بعد انتهاء الأذان</option><option value="5">بعد ٥ دقائق إضافية</option><option value="-1">استئناف يدوي</option></select></label>
    <Caption>الأذان يتبع توقيت المدينة المختارة. اضغط زر تفعيل الصوت بعد فتح الموقع واتركه ظاهرًا حتى موعد الصلاة. على آيفون يمكنك إضافته للشاشة الرئيسية من قائمة المشاركة في Safari؛ حتى بعد التثبيت، لا تعتمد على تشغيل الأذان مع قفل الشاشة أو عند الخروج من التطبيق. على أندرويد أيضًا، اترك التطبيق ظاهرًا للأذان. قد تستمر التلاوة التي بدأتها مع قفل الشاشة حسب المتصفح والجهاز وإعدادات البطارية.</Caption>
    <div className="yr-actions"><FileButton variant="primary" onClick={()=>{a.save(draft);panel.current?.close();}}>تم وحفظ</FileButton><FileButton onClick={()=>panel.current?.close()}>إلغاء</FileButton></div>
    </div></dialog></>;
}

const quranicDuas: { cat: string; text: string; note: string }[] = [
    { cat: 'دعاء من القرآن', text: 'رَبَّنَا آتِنَا فِي الدُّنْيَا حَسَنَةً وَفِي الْآخِرَةِ حَسَنَةً وَقِنَا عَذَابَ النَّارِ', note: 'البقرة · ٢٠١' },
    { cat: 'دعاء من القرآن', text: 'رَبَّنَا لَا تُزِغْ قُلُوبَنَا بَعْدَ إِذْ هَدَيْتَنَا وَهَبْ لَنَا مِنْ لَدُنْكَ رَحْمَةً ۚ إِنَّكَ أَنْتَ الْوَهَّابُ', note: 'آل عمران · ٨' },
    { cat: 'دعاء من القرآن', text: 'رَبِّ اشْرَحْ لِي صَدْرِي ۝ وَيَسِّرْ لِي أَمْرِي', note: 'طه · ٢٥-٢٦' },
    { cat: 'دعاء يونس عليه السلام', text: 'لَا إِلَٰهَ إِلَّا أَنْتَ سُبْحَانَكَ إِنِّي كُنْتُ مِنَ الظَّالِمِينَ', note: 'الأنبياء · ٨٧' },
    { cat: 'دعاء من القرآن', text: 'رَبَّنَا اغْفِرْ لَنَا ذُنُوبَنَا وَإِسْرَافَنَا فِي أَمْرِنَا وَثَبِّتْ أَقْدَامَنَا وَانْصُرْنَا عَلَى الْقَوْمِ الْكَافِرِينَ', note: 'آل عمران · ١٤٧' },
    { cat: 'دعاء من القرآن', text: 'رَبِّ اغْفِرْ وَارْحَمْ وَأَنْتَ خَيْرُ الرَّاحِمِينَ', note: 'المؤمنون · ١١٨' },
    { cat: 'دعاء من القرآن', text: 'حَسْبُنَا اللَّهُ وَنِعْمَ الْوَكِيلُ', note: 'آل عمران · ١٧٣' },
    { cat: 'دعاء من القرآن', text: 'رَبَّنَا هَبْ لَنَا مِنْ أَزْوَاجِنَا وَذُرِّيَّاتِنَا قُرَّةَ أَعْيُنٍ وَاجْعَلْنَا لِلْمُتَّقِينَ إِمَامًا', note: 'الفرقان · ٧٤' },
];
function DuaCard() {
    const [idx, setIdx] = useState(() => Math.floor(Date.now() / 86400000) % quranicDuas.length);
    const [shown, setShown] = useState(false);
    const closeTimer=useRef<number|undefined>(undefined);
    const openTimer=useRef<number|undefined>(undefined);
    function cancelDuaTimers(){window.clearTimeout(closeTimer.current);window.clearTimeout(openTimer.current);}
    function restore(){cancelDuaTimers();setDone(false);setCopied(false);setShown(true);}
    function dismiss(){cancelDuaTimers();setShown(false);}
    const [done, setDone] = useState(false);
    const [copied, setCopied] = useState(false);
    const [read, setRead] = useLocalState<{ day: string; count: number }>('yr-dua-read.v1', { day: '', count: 0 });
    const dua = quranicDuas[idx % quranicDuas.length];
    useEffect(() => {
        openTimer.current=window.setTimeout(()=>{setShown(true);closeTimer.current=window.setTimeout(()=>setShown(false),10000);},900);
        addEventListener('yr-open-dua',restore);
        return ()=>{cancelDuaTimers();removeEventListener('yr-open-dua',restore);};
    },[]);
    if (!shown) return <button type="button" className="yr-dua-handle" aria-label="افتح بطاقة الدعاء" title="افتح بطاقة الدعاء" onClick={restore}><Icon name="duaarrow"/></button>;
    function markRead() {
        const t = dayKey(new Date());
        setRead({ day: t, count: (read.day === t ? read.count : 0) + 1 });
        setDone(true);cancelDuaTimers();closeTimer.current=window.setTimeout(()=>setShown(false),900);
    }
    return <div className="yr-dua-card" role="dialog" aria-label="دعاء من القرآن">
        <div className="yr-dua-top"><span className="yr-dua-cat">💚 {dua.cat}</span><small>{dua.note}</small></div>
        <p className="yr-dua-text">{dua.text}</p>
        <div className="yr-dua-actions">
            <FileButton variant="primary" disabled={done} onClick={markRead}>{done ? 'تقبّل الله ✓' : '✓ قرأتها (ثواب)'}</FileButton>
            <FileButton variant="secondary" compact onClick={() => { cancelDuaTimers();setDone(false); setCopied(false); setIdx(i => (i + 1) % quranicDuas.length); }}>↻ التالي</FileButton>
            <FileButton variant="secondary" compact onClick={() => { void navigator.clipboard?.writeText('«' + dua.text + '» (' + dua.note + ')').then(() => setCopied(true)).catch(() => {}); }}>{copied ? '✓ نُسخت' : '📋'}</FileButton>
            <FileButton variant="ghost" compact aria-label="إغلاق" onClick={dismiss}>✕</FileButton>
        </div>
        {read.count > 0 && read.day === dayKey(new Date()) && <Caption>قرأت أذكار اليوم {format(read.count)} {read.count > 2 ? 'مرات' : 'مرة'}.</Caption>}
    </div>;
}

function Home() {
    const p = usePrayers(1000);
    const [bookmark] = useLocalState<{surah:number;part:number}|null>('yr-reader-bookmark.v1',null);
    const [custom] = useLocalState<Channel[]>('yr-channels.v1', []);
    const [lastRadio] = useLocalState<string>('yr-last-radio.v1','');
    const savedName = bookmark ? surahs[bookmark.surah-1]?.[1] : '';
    const dd = Number(p.date.split('-')[0]);
    const localDay = cityCalendarDay(p.date);
    const dow = localDay.getUTCDay();
    const gregorian = new Intl.DateTimeFormat('ar-EG',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC',calendar:'gregory'}).format(localDay);
    const board = [
        ['/quran?resume','📖','المصحف الشريف', savedName ? 'أكمل من سورة ' + savedName : 'اقرأ أو استمع واختر الشيخ', '٦٠٤ صفحة'],
        ['/radio','📻','الراديو والقراء',lastRadio || 'اختر إذاعة أو قارئًا',format(baseChannels.length+custom.length)+' قناة'],
        ['/fm','📺','البث المباشر','القاهرة والسعودية والسنة النبوية', 'فيديو وصوت'],
        ['/library','🕌','العبادة والمكتبة','الأذكار والسنة والقصص', 'المكتبة'],
    ];
    const time12=(t:string)=>{const [h,m]=t.split(':').map(Number);return `${h%12||12}:${String(m).padStart(2,'0')} ${h>=12?'م':'ص'}`;};
    return <div className="yr-ref-home">
        <DuaCard />
        <section className="yr-ref-hero" aria-label="مواقيت الصلاة">
            <h1 className="yr-brand-name" lang="en" dir="ltr">ELGAMAL RADIO</h1>
            <div className="yr-ref-date">{p.data?.date && <><span>{p.data.date}</span> | </>}<span>{gregorian}</span></div>
            <div className="yr-ref-week" aria-label="أيام الأسبوع">{weekNames.map((n,i)=>{const d=new Date(localDay);d.setUTCDate(dd-dow+i);return <a key={n} href={'#/daily?day='+i} aria-current={i===dow?'date':undefined}><span>{n}</span><bdi>{d.getUTCDate()}</bdi></a>})}</div>
            {p.next ? <><div className="yr-ref-next">الصلاة القادمة: <b>{p.next.name}</b> <bdi>({p.next.time})</bdi></div><div className="yr-ref-count" dir="ltr">{[Math.floor(p.wait/3600), Math.floor(p.wait/60)%60, p.wait%60].map(v=>String(v).padStart(2,'0')).join(':')}</div></> : <PrayerStatus p={p}/>}
            {p.data && <div className="yr-ref-prayers">{p.data.times.filter(t=>t.name!=='الشروق').map(t=><Link to="/times" key={t.name} className={p.next?.name===t.name?'yr-ref-prayer-next':''}><span>{t.name}</span><bdi>{time12(t.time)}</bdi></Link>)}</div>}
        </section>
        <Link className="yr-ramadan-banner" to="/ramadan">🌙 قسم رمضان · الصيام والإفطار والتراويح والورد اليومي</Link>
        <div className="yr-ref-grid">{board.map(([route,icon,name,detail,badge])=><Link key={route} to={route} className="yr-ref-tile"><small>{badge}</small><span aria-hidden="true">{icon}</span><strong>{name}</strong><p>{detail}</p></Link>)}</div>
        <TodayNote day={localDay}/>
        <nav className="yr-quick-pills" aria-label="اختصارات الأقسام">{([['/daily?hadith','notes','حديث اليوم'],['/tawashih','headphones','الإنشاد والتواشيح'],['/daily?tasbih','notes','السبحة'],['/daily?adhkar','mosque','الأذكار'],['/daily?faith','star','يومي الإيماني'],['/qibla','compass','القبلة'],['/fasting','moon','الصيام'],['/duas','notes','أدعيتي'],['/zakat','star','الزكاة'],['/mosques','mosque','المساجد'],['/podcasts','headphones','البودكاست'],['/kids','home','الأطفال'],['/seniors','book','كبار السن'],['/stories','book','القصص'],['/audio-library','headphones','المكتبة الصوتية'],['/times','pin','المواقيت'],['/reciters','headphones','القراء'],['/notebook','notes','المفكرة'],['/alarm','sun','المنبّه']] as const).map(([route,icon,name])=><Link key={route} to={route} className="yr-quick-pill"><Icon name={icon}/>{name}</Link>)}</nav>
    </div>;
}


/* ---------------- استوديو الثيمات ---------------- */
const palettes: { g: string; items: [string, string, string, string][] }[] = [
    { g: 'روحانية وزجاجية', items: [
        ['elgamal','ثيم الجمل','تركواز وذهب · الافتراضي','linear-gradient(135deg,#0d3d3d 55%,#f5c518)'],
        ['haram','هيبة الحرم','كسوة وذهب','linear-gradient(135deg,#14120e 55%,#f5c518)'],
        ['nabawi','زجاجي نبوي','أخضر هادئ','linear-gradient(135deg,#0d3d30 55%,#34d399)'],
        ['ramadan','ليالي رمضان','فانوس دافئ','linear-gradient(135deg,#2b2010 55%,#fbbf24)']]},
    { g: 'مصرية أصيلة', items: [
        ['cairo','قاهرة الليل','ليالي فاطمية','linear-gradient(135deg,#2f2416 55%,#e8a33d)'],
        ['nile','أصالة النيل','غروب الصعيد','linear-gradient(135deg,#2a1808 55%,#f97316)'],
        ['azhar','الجامع الأزهر','رخام عاجي','linear-gradient(135deg,#2b2924 55%,#e7d9ae)']]},
    { g: 'عربية وخليجية وشامية', items: [
        ['sahara','تراث الصحراء','رمال وذهب','linear-gradient(135deg,#2c1f0e 55%,#eab308)'],
        ['gulf','لؤلؤ الخليج','ماء وفيروز','linear-gradient(135deg,#092b38 55%,#22d3ee)'],
        ['sham','ياسمين الشام','ورد دمشقي','linear-gradient(135deg,#331624 55%,#f472b6)']]},
    { g: 'إسلامية عالمية', items: [
        ['andalus','زليج الأندلس','فسيفساء زرقاء','linear-gradient(135deg,#10233a 55%,#60a5fa)'],
        ['othmani','إزنيق العثماني','أزرق هادئ','linear-gradient(135deg,#0e2836 55%,#38bdf8)'],
        ['mogul','رخام المغول','أخضر مصقول','linear-gradient(135deg,#17291f 55%,#a7f3d0)']]},
    { g: 'الطبيعة والقراءة', items: [
        ['fajr','نسيم الفجر','سماوي فجري','linear-gradient(135deg,#13304c 55%,#7dd3fc)'],
        ['waraq','ورق المصحف','مريح للقراءة','linear-gradient(135deg,#f3ecd9 55%,#8a6d3b)'],
        ['oled','أسود OLED','توفير البطارية','linear-gradient(135deg,#000 55%,#10b981)'],
        ['noor','ضياء النهار','نهاري ناصع','linear-gradient(135deg,#eef3f9 55%,#0284c7)']]},
];
const bgChoices: [string, string, string][] = [
    ['theme','افتراضي الثيم','var(--yr-bg)'],
    ['night','ليلة الحرمين','linear-gradient(160deg,#02131a,#0a3d44)'],
    ['sky','سماء الفجر','linear-gradient(160deg,#0b1b2e,#3a5a80)'],
    ['gold','غروب ذهبي','linear-gradient(160deg,#241203,#7a4a12)'],
    ['green','زمرد ليلي','linear-gradient(160deg,#03140d,#0e4a35)'],
];
const lightPalettes = ['waraq','noor'];
function FontScaleControl(){
    const [scale,setScale0,saved]=useLocalState<string>('yr-fontscale.v1','normal');
    const setScale=(v:string)=>{setScale0(v);dispatchEvent(new Event('yr-fontscale-changed'));};
    return <section className="yr-card" aria-label="حجم الخط"><h2 className="yr-site-heading">حجم الخط</h2><div className="yr-actions">{([['normal','عادي'],['big','كبير'],['huge','كبير جدًا']] as const).map(([k,n])=><FileButton key={k} selected={scale===k} onClick={()=>setScale(k)}>{n}</FileButton>)}</div><Caption>{saved.message} قسم كبار السن فيه تكبير مخصص للمصحف.</Caption></section>;
}
function ThemeStudio() {
    const { theme, setTheme, ready } = useContext(ThemeCtx);
    const [msg, setMsg] = useState('');
    const palette = theme.palette ?? 'elgamal';
    const dim = theme.dim ?? 0;
    const glass = theme.glass ?? 0;
    const wave = theme.wave ?? 'bars';
    function pick(id: string) {
        if (!ready) return;
        setTheme({ ...theme, palette: id, mode: lightPalettes.includes(id) ? 'light' : 'dark' });
    }
    function customBg(e: React.ChangeEvent<HTMLInputElement>) {
        const f = e.target.files?.[0]; if (!f || !ready) return;
        const img = new Image();
        const url = URL.createObjectURL(f);
        img.onload = () => {
            const scale = Math.min(1, 1080 / img.width);
            const c = document.createElement('canvas');
            c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
            c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
            URL.revokeObjectURL(url);
            const data = c.toDataURL('image/jpeg', .72);
            if (data.length > 900000) { setMsg('الصورة كبيرة حتى بعد التصغير. جرّب صورة أبسط.'); return; }
            setMsg(''); setTheme({ ...theme, bg: 'custom', bgImage: data });
        };
        img.onerror = () => { URL.revokeObjectURL(url); setMsg('تعذر قراءة الصورة.'); };
        img.src = url;
    }
    const bars = Array.from({ length: 24 }, (_, i) => i);
    return <section aria-label="استوديو الثيمات">
        <FontScaleControl/>
        <h2 className="yr-site-heading">🎨 استوديو الثيمات</h2>
        <p className="yr-copy">اختار ثيمًا جاهزًا، وبدّل الخلفية والتعتيم والزجاج وشكل الموجة. كل اختيار يُحفظ على جهازك.</p>
        <div className="yr-studio-preview" aria-label="معاينة حية">
            <div className="yr-ref-date">معاينة حية للثيم المختار</div>
            <div className="yr-wave" data-shape={wave} aria-hidden="true">{bars.map(i => <span key={i} style={{ animationDelay: (i % 12) * 90 + 'ms' }} />)}</div>
            <Caption>شكل الموجة زخرفي للمعاينة ويظهر مع التشغيل في الراديو.</Caption>
        </div>
        <label className="yr-story-label" style={{marginBlockStart:10}}><input type="checkbox" checked={!!theme.auto} onChange={e => { if (ready) setTheme({ ...theme, auto: e.target.checked }); }} /> تبديل تلقائي للثيم حسب وقت اليوم (نهار/ليل)</label>
        {palettes.map(g => <div key={g.g} className="yr-studio-group">
            <p className="yr-label">{g.g}</p>
            <div className="yr-studio-grid">{g.items.map(([id, name, sub, grad]) => <button key={id} type="button" className="yr-studio-item" data-on={palette === id || undefined} onClick={() => pick(id)}><span><strong>{name}</strong><small>{sub}</small></span><span className="yr-studio-chip" style={{ background: grad }} aria-hidden="true" /></button>)}</div>
        </div>)}
        <p className="yr-label" style={{marginBlockStart:16}}>الخلفية</p>
        <div className="yr-studio-bgs" role="group" aria-label="اختيار الخلفية">
            {bgChoices.map(([id, name, bg]) => <button key={id} type="button" className="yr-studio-bg" data-on={(theme.bg ?? 'theme') === id || undefined} style={{ background: bg }} onClick={() => { if (ready) setTheme({ ...theme, bg: id, bgImage: id === 'custom' ? theme.bgImage : undefined }); }}>{name}</button>)}
            <label className="yr-studio-bg" style={{ background: 'linear-gradient(135deg,#134e4a,#f5c518)' }}>📷 من جهازك<input type="file" accept="image/*" hidden onChange={customBg} /></label>
        </div>
        {msg && <p role="status" className="yr-copy">{msg}</p>}
        <p className="yr-label" style={{marginBlockStart:16}}>درجة التعتيم · {format(Math.round(dim * 100))}٪</p>
        <input className="yr-slider" dir="ltr" type="range" min={0} max={0.7} step={0.05} value={dim} onChange={e => { if (ready) setTheme({ ...theme, dim: Number(e.target.value) }); }} aria-label="درجة التعتيم" />
        <p className="yr-label">قوة الزجاج الضبابي · {format(glass)} بكسل</p>
        <input className="yr-slider" dir="ltr" type="range" min={0} max={20} step={1} value={glass} onChange={e => { if (ready) setTheme({ ...theme, glass: Number(e.target.value) }); }} aria-label="قوة الزجاج" />
        <p className="yr-label">شكل موجة الصوت</p>
        <div className="yr-actions">{([['bars','الأعمدة'],['slim','النحيفة'],['round','المستديرة'],['dots','النقاط']] as const).map(([id, n]) => <FileButton key={id} variant="secondary" compact selected={wave === id} onClick={() => { if (ready) setTheme({ ...theme, wave: id }); }}>{n}</FileButton>)}</div>
    </section>;
}

function SectionLinks({title,items}:{title:string;items:[string,string][]}){return <div className="yr-card"><h2 className="yr-site-heading">{title}</h2><div className="yr-actions">{items.map(([r,n])=><Link key={r} className="file-button" to={r}>{n}</Link>)}</div></div>;}
function LibraryHome(){return <SectionLinks title="المكتبة" items={[["/podcasts","البودكاست والدروس"],["/audio-library","المكتبة الصوتية"],["/books","الكتب والأدعية"],["/stories","قصص الأنبياء"],["/tawashih","التواشيح"],["/lessons","الخطب والدروس"],["/more","البودكاست والمزيد"]]}/>;}
function WorshipHome(){return <SectionLinks title="العبادة" items={[["/daily?faith","أورادي اليومية"],["/daily?adhkar","أذكار الصباح والمساء والنوم"],["/fasting","الصيام والقضاء"],["/duas","أدعيتي"],["/zakat","حاسبة الزكاة"],["/mosques","المساجد القريبة"],["/times","المواقيت والأذان"],["/qibla","اتجاه القبلة"],["/ramadan","رمضان"],["/notebook","المفكرة"],["/alarm","المنبّه"]]}/>;}
function NearbyMosques(){const {current}=useTowns();return <MosqueMap key={current.id} city={current.label} lat={current.lat} lon={current.lon}/>;}


function Ramadan() {
    const p = usePrayers(1000);
    const t = dayKey(new Date());
    const [v, save] = useLocalState<{ day: string; list: boolean[] }>('yr-ramadan-check.v1', { day: t, list: [] });
    const selected = v.day === t ? v.list : [];
    const wird = ['قرأت ورد اليوم من القرآن', 'صليت التراويح', 'قمت شيئًا من الليل', 'صدقة اليوم', 'أذكار الصباح والمساء'];
    const fajr = p.data?.times.find(x => x.name === 'الفجر')?.time;
    const maghrib = p.data?.times.find(x => x.name === 'المغرب')?.time;
    const nowSec = secs(p.time);
    let target: { label: string; wait: number } | null = null;
    if (fajr && maghrib) {
        if (nowSec < secs(fajr)) target = { label: 'باقي على الإمساك', wait: secs(fajr) - nowSec };
        else if (nowSec < secs(maghrib)) target = { label: 'باقي على الإفطار', wait: secs(maghrib) - nowSec };
    }
    return <section aria-label="قسم رمضان">
        <h2 className="yr-site-heading">🌙 قسم رمضان</h2>
        <div className="yr-card">
            <p className="yr-label">الصيام والإفطار · {p.city}</p>
            {p.data ? <>
                <div className="yr-ref-prayers"><Link to="/times"><span>الإمساك · الفجر</span><bdi>{fajr}</bdi></Link><Link to="/times"><span>الإفطار · المغرب</span><bdi>{maghrib}</bdi></Link></div>
                {target && <><p className="yr-copy" style={{textAlign:'center',marginBlockStart:10}}>{target.label}</p><div className="yr-ref-count" dir="ltr" style={{fontSize:'clamp(28px,8vw,44px)',marginBlock:0}}>{[Math.floor(target.wait/3600), Math.floor(target.wait/60)%60, target.wait%60].map(x=>String(x).padStart(2,'0')).join(':')}</div></>}
            </> : <PrayerStatus p={p} />}
            <Caption>المواقيت حسب مدينتك المختارة في المواقيت.</Caption>
        </div>
        <div className="yr-card">
            <p className="yr-label">التراويح والتهجد</p>
            <p className="yr-copy">التراويح صلاة ليلة رمضان بعد العشاء، والتهجد قيام الليل. تقدر تسمع القرآن من الراديو أثناء القيام، أو تقرأ وردك من المصحف.</p>
            <div className="yr-actions"><Link className="file-button" to="/radio">📻 راديو القرآن المباشر</Link><Link className="file-button" to="/quran">📖 اقرأ وردك</Link></div>
        </div>
        <div className="yr-card">
            <p className="yr-label">الورد اليومي</p>
            {wird.map((item, i) => <label className="yr-check" key={item}><input type="checkbox" checked={!!selected[i]} onChange={e => { const n = wird.map((_, j) => i === j ? e.target.checked : !!selected[j]); save({ day: t, list: n }); }} />{item}</label>)}
            <Caption>تتجدد كل يوم وتُحفظ على جهازك.</Caption>
        </div>
        <div className="yr-card">
            <p className="yr-label">أذكار رمضان</p>
            <p className="yr-script">«ذَهَبَ الظَّمَأُ وَابْتَلَّتِ الْعُرُوقُ وَثَبَتَ الْأَجْرُ إِنْ شَاءَ اللَّهُ»</p>
            <Caption>دعاء الإفطار · رواه أبو داود</Caption>
            <div className="yr-actions"><Link className="file-button" to="/daily">🤲 أذكار الصباح والمساء</Link></div>
        </div>
    </section>;
}



function HijriCalendar() {
    const [grid, setGrid] = useState<{ days: { h: number; g: number; weekday: number; today: boolean }[]; offset: number; label: string } | null>(null);
    const [err, setErr] = useState('');
    useEffect(() => {
        const d = new Date();
        let cancelled = false;
        fetch('https://api.aladhan.com/v1/gToHCalendar/' + (d.getMonth() + 1) + '/' + d.getFullYear())
            .then(r => { if (!r.ok) throw new Error('http'); return r.json(); })
            .then(j => {
                if (cancelled) return;
                const arr = j?.data;
                if (!Array.isArray(arr) || !arr.length) throw new Error('data');
                const wk = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
                const days = arr.map((x: { gregorian: { day: string; weekday: { en: string } }; hijri: { day: string } }) => ({
                    h: Number(x.hijri.day), g: Number(x.gregorian.day), weekday: wk.indexOf(x.gregorian.weekday.en), today: Number(x.gregorian.day) === d.getDate(),
                }));
                const todayRow = arr.find((x: { gregorian: { day: string } }) => Number(x.gregorian.day) === d.getDate());
                setGrid({ days, offset: days[0].weekday, label: todayRow ? todayRow.hijri.month.ar + ' ' + todayRow.hijri.year + 'هـ' : '' });
            })
            .catch(() => { if (!cancelled) setErr('تعذر تحميل التقويم الهجري الآن.'); });
        return () => { cancelled = true; };
    }, []);
    if (err) return <p role="status" className="yr-copy">{err}</p>;
    if (!grid) return <p role="status" className="yr-copy">جاري تحميل التقويم الهجري…</p>;
    const week = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
    return <div className="yr-card">
        <p className="yr-label">التقويم الهجري والميلادي</p>
        <div className="yr-hijri" role="grid" aria-label="التقويم الهجري والميلادي">
            {week.map(w => <div key={w} className="yr-hijri-head">{w}</div>)}
            {Array.from({ length: grid.offset }, (_, i) => <div key={'e' + i} className="yr-hijri-empty" />)}
            {grid.days.map(dy => <div key={dy.g} className="yr-hijri-day" data-today={dy.today || undefined}><bdi>{format(dy.h)}</bdi><small><bdi>{format(dy.g)}</bdi>م</small></div>)}
        </div>
        <Caption>التقويم يعرض الشهر الميلادي الحالي. الرقم الكبير هجري والصغير ميلادي. قد يختلف دخول الشهر يومًا بحسب الرؤية الرسمية.</Caption>
    </div>;
}

function AdhanCollection(){
    const a=useContext(PrayerCtx)!;
    const active=adhanVoices.find(v=>v.id===a.prefs.voice);
    const [pick,setPick]=useState('');
    const place=adhanPlaces.find(p=>p[0]===(pick||active?.place))??adhanPlaces[0];
    const tracks=adhanVoices.filter(v=>v.place===place[0]);
    const [sample,select]=useState('');
    const voice=tracks.find(v=>v.id===sample)??tracks.find(v=>v.id===active?.id)??tracks[0];
    return <section className="yr-card yr-adhan-collection" aria-label="تسجيلات الأذان">
      <h2 className="yr-site-heading">تسجيلات الأذان</h2>
      <p className="yr-copy">اختيار صوت الأذان لا يغيّر مدينة المواقيت. التسجيل المختار: {active?.name??adhanVoices[0].name}.</p>
      <div className="yr-adhan-places" role="group" aria-label="أماكن الأذان">{adhanPlaces.map(([id,name,landmark])=><button className="yr-adhan-place" type="button" key={id} aria-pressed={place[0]===id} onClick={()=>{if(a.previewing)a.stopPreview();setPick(id);select('');}}><AdhanArtwork id={id}/><strong>{name}</strong><small>{landmark}</small></button>)}</div>
      <div className="yr-form yr-adhan-choice"><label>التسجيل<select aria-label="اختر تسجيل الأذان" value={voice.id} onChange={e=>{if(a.previewing)a.stopPreview();select(e.target.value);}}>{tracks.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}</select></label></div>
      {place[0]==='damascus'&&<Caption>الرسم للجامع الأموي. مصدر الصوت يذكر سوريا فقط، ولا يؤكد تسجيله في دمشق.</Caption>}
      <div className="yr-actions">
        <FileButton onClick={()=>a.previewing?a.stopPreview():a.test(voice.id)}>{a.previewing?'أوقف الاستماع':'استمع للأذان'}</FileButton>
        <FileButton variant="primary" selected={a.prefs.voice===voice.id} onClick={()=>a.save({...a.prefs,voice:voice.id})}>{a.prefs.voice===voice.id?'الصوت المختار':'استخدمه وقت الصلاة'}</FileButton>
      </div>
      {a.status&&<p className="yr-copy" role="status">{a.status}</p>}
      <Caption><TextLink href={voice.source}>مصدر التسجيل</TextLink> · الرسوم توضيحية.</Caption>
    </section>;
}

function Times() {
    const p = usePrayers(1000);
    return <>
        <p className="yr-label" style={{ fontSize: 16 }}>مواقيت الصلاة</p>
        <TownPicker />
        <AdhanSettings/>
        {p.data ? <div className="yr-card">
            <div className="yr-label">{p.data.date} · بتوقيت {p.city}</div>
            {p.next && <p className="yr-next">{p.nextTomorrow ? 'غدًا: ' : 'الصلاة القادمة: '}{p.next.name} بعد <bdi>{format(Math.floor(p.wait / 3600))}</bdi> ساعة و<bdi>{format(Math.floor(p.wait / 60) % 60)}</bdi> دقيقة</p>}
            <PrayerRows p={p} />
            <Caption>{p.choiceMessage}</Caption>
        </div> : <PrayerStatus p={p} />}
        <Caption>المصدر: <TextLink href="https://aladhan.com/prayer-times-api">AlAdhan</TextLink>. الحساب بأم القرى للسعودية، والهيئة المصرية للمساحة لمصر. في البلدان الأخرى يختار AlAdhan طريقة الحساب. راجع مسجدك للمواقيت المحلية.</Caption>
        <AdhanCollection/>
        <HijriCalendar />
        <Qibla />
    </>;
}

const fallback = 'https://qiblafinder.withgoogle.com/intl/en/finder/ar';
function canUse(feature: string) { try { const d = document as Document & { permissionsPolicy?: { allowsFeature: (f: string) => boolean }; featurePolicy?: { allowsFeature: (f: string) => boolean; features?: () => string[] } }; const p = d.permissionsPolicy ?? d.featurePolicy; if (p && 'features' in p && p.features && !p.features().includes(feature)) return true; return !p || p.allowsFeature(feature); } catch { return true; } }
function Qibla() {
    const { current: city } = useTowns();
    const [override, setFix] = useState<{ lat: number; lon: number; accuracy?: number; city?: string }>();
    const fix = override ?? { city: townLabel(city), lat: city.lat, lon: city.lon };
    const [gps, setGps] = useState(''); const [busy, setBusy] = useState(false);
    const [coords, setCoords] = useState(['', '']); const [coordsErr, setCoordsErr] = useState('');
    const [heading, setHeading] = useState<number | null>(null);
    const [motion, setMotion] = useState(''); const [listening, setListening] = useState(false);
    const [asking, setAsking] = useState(false);
    const token = useRef(0);
    useEffect(() => { token.current++; setBusy(false); setGps(''); setFix(undefined); }, [city.id]);
    const bearing = qibla(fix.lat, fix.lon);
    const uncertainty = fix?.accuracy ?? 0;
    const nearby = fix && Math.hypot((fix.lat - kaba[0]) * 111000, (fix.lon - kaba[1]) * 104000) <= Math.max(300, uncertainty * 4);
    const active = bearing !== null && !nearby;
    const gpsAllowed = typeof navigator !== 'undefined' && !!navigator.geolocation && canUse('geolocation');
    const motionAllowed = typeof window !== 'undefined' && ('DeviceOrientationEvent' in window) && canUse('accelerometer') && canUse('gyroscope');
    useEffect(() => {
        if (!listening) return;
        let shown = false;
        function handle(raw: Event) {
            const e = raw as CompassEvent;
            if ((window.screen.orientation?.type?.startsWith('landscape') || Math.abs((window as Window & { orientation?: number }).orientation ?? 0) === 90) || (typeof e.beta === 'number' && Math.abs(e.beta) > 40) || (typeof e.gamma === 'number' && Math.abs(e.gamma) > 40)) return;
            const h = compassHeading(e);
            if (h === null) return;
            setHeading(h); if (!shown) { shown = true; setMotion(''); }
        }
        window.addEventListener('deviceorientation', handle);
        window.addEventListener('deviceorientationabsolute', handle);
        return () => { window.removeEventListener('deviceorientation', handle); window.removeEventListener('deviceorientationabsolute', handle); };
    }, [listening]);
    function locate() { const current = ++token.current; setFix(undefined); setBusy(true); setGps('جارٍ تحديد موقعك…');
        navigator.geolocation.getCurrentPosition(p => { if (current !== token.current) return; setBusy(false); setGps(''); setFix({ lat: p.coords.latitude, lon: p.coords.longitude, accuracy: p.coords.accuracy }); }, e => { if (current !== token.current) return; setBusy(false); setGps(e.code === 1 ? 'الموقع غير مسموح به. اختر مدينة أو افتح محدد القبلة في المتصفح.' : 'لم نتمكن من تحديد موقعك. جرّب مجددًا أو اختر مدينة.'); }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 });
    }
    async function start() {
        if (listening) { setListening(false); setHeading(null); setMotion(''); return; }
        setAsking(true); setMotion('');
        const api = window.DeviceOrientationEvent as typeof DeviceOrientationEvent & { requestPermission?: () => Promise<string> };
        try { if (api.requestPermission && await api.requestPermission() !== 'granted') { setMotion('لم تسمح بإذن الحركة. استخدم الدرجات بدل السهم.'); return; }
            setMotion('بانتظار قراءة البوصلة…'); setListening(true);
        } catch { setMotion('لم يُتح إذن الحركة في هذا المتصفح. استخدم الدرجات أو محدد القبلة.'); } finally { setAsking(false); }
    }
    function applyCoords() {
        const cleaned = coords.map(c => normalize(c).replace(/[٫,]/g, '.').replace(/−/g, '-'));
        const [lat, lon] = cleaned.map(Number);
        if (cleaned.some(c => !/^[-+]?\d+(\.\d+)?$/.test(c)) || Math.abs(lat) >= 90 || Math.abs(lon) > 180) { setCoordsErr('أدخل خط عرض بين سالب ٩٠ وموجب ٩٠، وخط طول من سالب ١٨٠ إلى موجب ١٨٠.'); return; }
        token.current++; setBusy(false); setGps(''); setCoordsErr(''); setFix({ lat, lon });
    }
    const live = active && heading !== null;
    const angle = active ? norm(bearing! - (heading ?? 0)) : 0;
    return <div className="yr-qibla-wrap">
        <p className="yr-label" style={{ fontSize: 16 }}>اتجاه القبلة</p>
        <div className="yr-reader yr-qibla">
            <div className="yr-dial" dir="ltr" aria-hidden="true">
                <span className="yr-north">{live ? '↑' : 'ش'}</span>{!live && <><span className="yr-east">ق</span><span className="yr-south">ج</span><span className="yr-west">غ</span></>}
                {active ? <svg viewBox="0 0 100 100" width="100" height="100" style={{ transform: `rotate(${angle}deg)` }}><path d="M50 4 L71 62 L50 51 L29 62 Z" fill="#10b981" /><path d="M50 96 L71 62 L50 51 L29 62 Z" fill="#94a3b8" /><circle cx="50" cy="51" r="4" fill="#fff" /></svg> : <span className="yr-dot" />}
            </div>
            <div className="yr-label">{fix?.city ? 'تقريبًا من وسط ' + fix.city : fix ? (fix.accuracy !== undefined ? 'من موقعك الحالي' : 'من الإحداثيات التي أدخلتها') : 'بانتظار الموقع أو المدينة'}</div>
            <p className="yr-copy">المدينة المختارة: {city.label} · {city.region}</p>
            {active ? <p className="yr-bearing"><bdi>{format(norm(Math.round(bearing!)))}°</bdi> من الشمال الحقيقي</p> : <p className="yr-bearing">{nearby ? 'أنت قريب جدًا من الكعبة؛ الزاوية غير مفيدة هنا.' : 'بانتظار الاختيار'}</p>}
            {active && <Caption>{live ? 'السهم يتحرك مع الهاتف. اتجاهه تقريبي ويتأثر بحساس البوصلة والمعادن القريبة.' : 'السهم رسم ثابت يمثّل الزاوية، وليس اتجاه الهاتف.'}</Caption>}
            {active && motionAllowed && <FileButton variant="secondary" disabled={asking} onClick={() => void start()}>{listening ? 'أوقف تحريك السهم' : 'فعّل تحريك السهم'}</FileButton>}
            {active && !motionAllowed && <Caption>حساس الحركة غير متاح هنا؛ تظل الزاوية قابلة للاستخدام ببوصلة مضبوطة على الشمال الحقيقي.</Caption>}
            {motion && <p role="status" className="yr-copy">{motion}</p>}
        </div>
        <p className="yr-copy">الزاوية محسوبة من وسط المدينة التي اخترتها للمواقيت. تقدر تدخل إحداثيات مختلفة للقبلة فقط، من غير حفظها أو إرسالها.</p>
        {gpsAllowed ? <div className="yr-actions"><FileButton variant="primary" disabled={busy} onClick={locate}>استخدم موقعي</FileButton></div> : <details className="yr-details"><summary>الموقع والبوصلة غير متاحَين داخل هذه الصفحة</summary><p className="yr-copy">لتحديد القبلة بموقع هاتفك الدقيق يمكن فتح محدّد القبلة من Google في صفحة خارجية، أو اختر مدينة من القائمة واحسب الزاوية هنا.</p><div className="yr-actions"><ButtonLink variant="secondary" href={fallback}>افتح محدّد القبلة من Google</ButtonLink></div></details>}
        {gps && <p role="status" className="yr-copy">{gps}</p>}
        {override && <FileButton variant="secondary" compact onClick={() => setFix(undefined)}>ارجع إلى {townLabel(city)}</FileButton>}
        <details className="yr-details"><summary>أدخل الإحداثيات يدويًا</summary><div className="yr-index">
            {['خط العرض', 'خط الطول'].map((label, i) => <label key={label}>{label}<input dir="ltr" type="text" inputMode="decimal" value={coords[i]} onChange={e => { setCoords(c => c.map((v, j) => i === j ? e.target.value : v)); setCoordsErr(''); }} onKeyDown={e => { if (e.key === 'Enter') applyCoords(); }} placeholder={i === 0 ? '21.4858' : '39.1925'} /></label>)}
            <FileButton variant="secondary" onClick={applyCoords}>احسب الزاوية</FileButton>{coordsErr && <p role="status" className="yr-copy">{coordsErr}</p>}</div></details>
    </div>;
}

/* ---------------- المزيد: الثيمات والتلاوات المسجلة ---------------- */

const egyptianVoices = new Set(['عبد الباسط عبد الصمد','محمد صديق المنشاوي','محمود خليل الحصري','محمد الطبلاوي','محمود علي البنا','مصطفى إسماعيل','محمد جبريل','محمد رفعت','طه الفشني','الشحات محمد أنور','محمود الشحات أنور','عبد الفتاح الشعشاعي','أحمد نعينع','أحمد محمد عامر','راغب مصطفى غلوش','كامل يوسف البهتيمي','أبو العينين شعيشع','حمدي الزامل','عبد العزيز حصان','محمود عبد الحكم'].map(normalize));
const portraits:Record<string,[string,string]>={
 'abdulbasit-abdulsamad':['https://upload.wikimedia.org/wikipedia/commons/6/6a/Abdul_Basit_Abd_us-Samad.jpg','https://commons.wikimedia.org/wiki/File:Abdul_Basit_Abd_us-Samad.jpg'],
 'mahmoud-husary':['https://upload.wikimedia.org/wikipedia/commons/7/70/Hussary.jpg','https://commons.wikimedia.org/wiki/File:Hussary.jpg'],
 'mishary-alafasy':['https://upload.wikimedia.org/wikipedia/commons/2/24/%D0%9C%D0%B8%D1%88%D0%B0%D1%80%D0%B8_%D0%A0%D0%B0%D1%88%D0%B8%D0%B4.jpg','https://commons.wikimedia.org/wiki/File:%D0%9C%D0%B8%D1%88%D0%B0%D1%80%D0%B8_%D0%A0%D0%B0%D1%88%D0%B8%D0%B4.jpg'],
};
function Tile({name,icon,action,choose,favorite,toggle,photo,children}:{name:string;icon:string;action:string;choose:()=>void;favorite:boolean;toggle:()=>void;photo?:string;children?:React.ReactNode}){
    return <article className="yr-media-tile"><button className="yr-tile-star" type="button" aria-label={'المفضلة: '+name} aria-pressed={favorite} onClick={toggle}><Icon name="star"/></button><span className="yr-tile-medal" aria-hidden="true"><Icon name={icon}/>{photo&&<img src={photo} alt="" loading="lazy" referrerPolicy="no-referrer" onError={e=>e.currentTarget.hidden=true}/>}</span><strong>{name}</strong>{children}<FileButton compact onClick={choose}>{action}</FileButton></article>;
}
function Recitations(){
    const engine=useEngine();
    const [query,setQuery]=useState(''),[sort,setSort]=useState('popular'),[page,setPage]=useState(0),[pick,setPick]=useState<[string,string]|null>(null);
    const [surahQuery,setSurahQuery]=useState('');
    const [fav,setFav]=useLocalState<string[]>('yr-fav-readers.v1',[]);
    const dialog=useRef<HTMLDialogElement>(null);
    const key=normalize(query).replace(/\s/g,'');
    const found=readerVoices.filter(([id,name])=>normalize(name).replace(/\s/g,'').includes(key)&&(sort!=='egypt'||egyptianVoices.has(normalize(name)))&&(sort!=='fav'||fav.includes(id)));
    if(sort==='alpha'||sort==='egypt')found.sort(([,a],[,b])=>a.localeCompare(b,'ar'));
    const visible=found.slice(24*page,24*(page+1));
    function select(item:[string,string]){setPick(item);setSurahQuery('');dialog.current?.showModal();}
    function play(n:number){if(!pick)return;const [id,name]=pick;engine.start({id:`recite:${id}:${n}`,name:`${name} · ${surahs[n-1][1]}`,detail:'تلاوة مسجّلة',url:reciterUrl(id,n),route:'/reciters',isRecording:true},'live');dialog.current?.close();}
    return <section aria-label="القراء"><h2 className="yr-site-heading">القراء</h2><p className="yr-copy">اختار القارئ، وافتح «السور» للاستماع. {format(readerVoices.length)} قارئًا، وكل واحد له تسجيل للسور كاملة.</p>
    <div className="yr-form yr-reader-filter"><label>ابحث باسم القارئ<input type="search" value={query} placeholder="مثال: المنشاوي أو عبد الباسط" onChange={e=>{setQuery(e.target.value);setPage(0);}}/></label><div className="yr-actions" role="group" aria-label="ترتيب القراء وتصفيتهم">{[['popular','الأشهر'],['alpha','أبجدي'],['egypt','المصريون'],['fav','المفضلة']].map(([id,n])=><FileButton compact key={id} selected={sort===id} onClick={()=>{setSort(id);setPage(0);}}>{n}</FileButton>)}</div></div>
    {sort==='egypt'&&<Caption>مختارات من القراء المصريين الموثّقين في هذا الدليل.</Caption>}
    <p className="yr-copy" role="status">{visible.length?`${format(page*24+1)}–${format(page*24+visible.length)} من ${format(found.length)}`:'لا يوجد قارئ مطابق.'}</p>
    <div className="yr-media-grid">{visible.map(([id,name])=><Tile key={id} name={name} photo={portraits[id.split('/')[0]]?.[0]} icon="headphones" action="السور" choose={()=>select([id,name])} favorite={fav.includes(id)} toggle={()=>setFav(fav.includes(id)?fav.filter(x=>x!==id):[...fav,id])}/>)}</div>
    {found.length>24&&<div className="yr-actions"><FileButton disabled={!page} onClick={()=>setPage(p=>p-1)}>السابق</FileButton><FileButton disabled={(page+1)*24>=found.length} onClick={()=>setPage(p=>p+1)}>التالي</FileButton></div>}
    <dialog ref={dialog} className="yr-menu yr-sura-dialog" aria-label="سور القارئ"><div className="yr-city-panel"><div className="yr-side-head"><strong>{pick?.[1]}</strong><FileButton compact aria-label="أغلق السور" onClick={()=>dialog.current?.close()}>✕</FileButton></div><label className="yr-story-label">ابحث عن سورة<input type="search" value={surahQuery} onChange={e=>setSurahQuery(e.target.value)}/></label><div className="yr-sura-list">{surahs.filter(([n,name])=>normalize(name).includes(normalize(surahQuery))||String(n)===normalize(surahQuery)).map(([n,name])=><FileButton key={n} onClick={()=>play(n)}><Icon name="play"/> {format(n)} · {name}</FileButton>)}</div></div></dialog>
    {engine.current?.route==='/reciters'&&engine.error&&<p role="status" className="yr-copy">{engine.error}</p>}
    <details className="yr-details"><summary>مصدر التلاوات والصور</summary><Caption>التلاوات من <TextLink href="https://www.mp3quran.net/eng/api">MP3 Quran</TextLink>. الصور المتاحة من ويكيميديا كومنز: <TextLink href={portraits['abdulbasit-abdulsamad'][1]}>عبد الباسط</TextLink>، <TextLink href={portraits['mahmoud-husary'][1]}>الحصري</TextLink>، <TextLink href={portraits['mishary-alafasy'][1]}>العفاسي</TextLink>. رمز السماعة بديل عند عدم توفر صورة موثقة.</Caption></details></section>;
}
const mediaSections=[['translation','ترجمات المعاني','globe'],['study','التفسير والسيرة والحديث','book'],['dhikr','الأذكار والرقية','mosque'],['mix','تلاوات متنوعة','headphones']] as const;
type Picker={title:string;urlFor:(n:number)=>Promise<string|null>};
const onDemandBooks:{group:'translation'|'study';name:string;make:()=>Picker}[]=[
 {group:'translation',name:'ترجمة المعاني بالإنجليزية · عبد الله بصفر (عند الطلب)',make:()=>({title:'ترجمة المعاني بالإنجليزية · بصفر',urlFor:async n=>'https://cdn.mp3quran.net/translation/en-abdullah-basfar/'+String(n).padStart(3,'0')+'.mp3'})},
 {group:'translation',name:'ترجمة المعاني بالأردية · عبد الباسط (عند الطلب)',make:()=>({title:'ترجمة المعاني بالأردية · عبد الباسط',urlFor:async n=>'https://cdn.mp3quran.net/translation/ur-abdulbasit-abdulsamad/'+String(n).padStart(3,'0')+'.mp3'})},
 {group:'study',name:'الخلاصة من تفسير الطبري (عند الطلب)',make:()=>{let items:Promise<{surah:number;position:number;url:string}[]|null>|null=null;
   const load=()=>items??=fetch('https://api.mp3quran.net/v4/tafsirs/1/items').then(r=>r.ok?r.json():null).then(j=>j?.data??null).catch(()=>null);
   return {title:'الخلاصة من تفسير الطبري',urlFor:async n=>{const j=await load();return j?.find(x=>x.surah===n&&x.position===1)?.url??null;}};}},
];
function Seniors(){
    const engine=useEngine();
    const [sura,setSura]=useState(1);
    const [zoom,setZoom]=useLocalState<number>('yr-seniors-zoom.v1',1.6);
    const verses=surahs[sura-1][2];
    function play(){engine.start({id:'seniors:'+sura,name:'المصحف · سورة '+surahs[sura-1][1],detail:'قسم كبار السن',url:reciterUrl('mahmoud-husary/r2',sura),route:'/seniors',isRecording:true},'live');}
    return <section aria-label="قسم كبار السن" className="yr-seniors">
        <h2 className="yr-site-heading">قسم كبار السن</h2>
        <p className="yr-copy">نص كبير وواضح وأزرار بسيطة. كبّر الخط أو صغّره كما يناسبك.</p>
        <div className="yr-actions" role="group" aria-label="حجم الخط"><FileButton onClick={()=>setZoom(Math.min(3,+(zoom+.2).toFixed(1)))} aria-label="تكبير الخط">أ+ تكبير</FileButton><bdi className="yr-zoom-value">{Math.round(zoom*100)}٪</bdi><FileButton onClick={()=>setZoom(Math.max(1,+(zoom-.2).toFixed(1)))} aria-label="تصغير الخط">أ− تصغير</FileButton></div>
        <label className="yr-story-label">اختر السورة<select value={sura} onChange={e=>setSura(Number(e.target.value))}>{surahs.map(([n,nm])=><option key={n} value={n}>{format(n)} · {nm}</option>)}</select></label>
        <FileButton variant="primary" onClick={play}>🔊 استمع للسورة بصوت الحصري</FileButton>
        <div className="yr-mushaf-script yr-senior-script" style={{fontSize:20*zoom/16+'rem'}}>{verses.map((v,i)=><span key={i}>{v} <span className="yr-mushaf-number" aria-label={'آية '+format(i+1)}>{format(i+1)}</span> </span>)}</div>
        <Caption>التلاوة من تسجيل الشيخ محمود خليل الحصري.</Caption>
    </section>;
}
function KidsMushaf(){
    const engine=useEngine();
    const order=[...surahs].reverse();
    const [sura,setSura]=useState(114);
    const [repeat,setRepeat]=useState(3);
    const [aya,setAya]=useState(0);
    const [run,setRun]=useState(0);
    const [msg,setMsg]=useState('');
    const audio=useRef<HTMLAudioElement|null>(null);
    const token=useRef(0);
    const verses=surahs[sura-1][2];
    function stopAll(){token.current++;audio.current?.pause();setAya(0);setRun(0);}
    async function playFrom(startAya:number){
        const id=++token.current;setMsg('');audio.current?.pause();
        for(const other of document.querySelectorAll<HTMLMediaElement>('.yr-app audio,.yr-app video'))if(other!==audio.current&&!other.paused)other.pause();
        for(let a=startAya;a<=verses.length;a++){
            if(id!==token.current)return;
            const pos=verseTable.findIndex(v=>v.sura===sura&&v.aya===a);if(pos<0)continue;
            const url=`https://everyayah.com/data/Minshawy_Teacher_128kbps/${String(sura).padStart(3,'0')}${String(a).padStart(3,'0')}.mp3`;
            for(let r=0;r<repeat;r++){
                if(id!==token.current)return;
                setAya(a);setRun(r+1);
                const el=audio.current??(audio.current=new Audio());el.src=url;
                const done=await new Promise<boolean>(res=>{el.onended=()=>res(true);el.onerror=()=>res(false);void el.play().catch(()=>res(false));});
                if(id!==token.current)return;
                if(!done){setMsg('تعذر تشغيل الآية الآن. حاول مرة أخرى.');setAya(0);setRun(0);return;}
            }
        }
        if(id===token.current){setAya(0);setRun(0);setMsg('ما شاء الله، أتممت السورة ✓');}
    }
    useEffect(()=>()=>{token.current++;audio.current?.pause();},[]);
    return <section aria-label="مصحف الأطفال" className="yr-kids">
        <h2 className="yr-site-heading">📖 مصحف الأطفال</h2>
        <p className="yr-copy">استمع للتلاوة بطريقة المعلم (الشيخ المنشاوي) وكرر كل آية حتى تحفظها. نبدأ بقصار السور.</p>
        <label className="yr-story-label">اختر السورة<select value={sura} onChange={e=>{stopAll();setSura(Number(e.target.value));}}>{order.map(([n,nm])=><option key={n} value={n}>{format(n)} · {nm} · {format(surahs[n-1][2].length)} آيات</option>)}</select></label>
        <div className="yr-actions" role="group" aria-label="عدد تكرار كل آية">{[1,3,5,10].map(n=><FileButton key={n} selected={repeat===n} onClick={()=>setRepeat(n)}>كرر {format(n)}×</FileButton>)}</div>
        <div className="yr-actions"><FileButton variant="primary" onClick={()=>playFrom(1)}>▶ ابدأ من أول السورة</FileButton>{aya>0&&<FileButton onClick={stopAll}>⏹ إيقاف</FileButton>}</div>
        {aya>0&&<p role="status" className="yr-copy">الآية {format(aya)} · التكرار {format(run)} من {format(repeat)}</p>}{msg&&<p role="status" className="yr-copy">{msg}</p>}
        <div className="yr-mushaf-script yr-kids-script">{verses.map((v,i)=><button type="button" key={i} className="yr-kids-aya" data-current={aya===i+1||undefined} onClick={()=>playFrom(i+1)}>{v} <span className="yr-mushaf-number">{format(i+1)}</span></button>)}</div>
        <Caption>اضغط أي آية للبدء منها. التلاوة بصوت الشيخ محمد صديق المنشاوي بطريقة المعلم من everyayah.com.</Caption>
    </section>;
}
function Kids(){return <div className="yr-card"><h2 className="yr-site-heading">⭐ قسم الأطفال</h2><div className="yr-ref-grid">
    <Link className="yr-ref-tile" to="/kids-mushaf"><span aria-hidden="true">📖</span><strong>مصحف الأطفال</strong><p>تلاوة بطريقة المعلم وتكرار الآيات للتحفيظ</p></Link>
    <Link className="yr-ref-tile" to="/stories"><span aria-hidden="true">🌙</span><strong>قصص الأنبياء</strong><p>قصص صوتية هادئة داخل التطبيق</p></Link>
    <Link className="yr-ref-tile" to="/daily?tasbih"><span aria-hidden="true">📿</span><strong>السبحة</strong><p>عدّاد التسبيح الكبير</p></Link>
    <Link className="yr-ref-tile" to="/tawashih"><span aria-hidden="true">🎵</span><strong>إنشاد وتواشيح</strong><p>تواشيح دينية من غير أغاني</p></Link>
</div></div>;}
type PlaySchedule={id:string;channel:Channel;startAt:number;stopAt:number;label:string};
function usePlayScheduler(engine:ReturnType<typeof useRadioEngine>){
    const [stored,save]=useLocalState<PlaySchedule[]>('yr-play-schedule.v1',[]);
    const schedules=Array.isArray(stored)?stored:[];
    const fired=useRef(new Set<string>());
    const owner=useRef<{id:string;stopAt:number;token:number}|null>(null);
    const current=useRef({schedules,engine,save});current.current={schedules,engine,save};
    useEffect(()=>{
        function tick(){
            const {schedules,engine,save}=current.current;
            const now=Date.now(), userPlayback=engine.playbackToken();
            if(owner.current&&(now>=owner.current.stopAt||!schedules.some(x=>x.id===owner.current?.id))){
                if(owner.current.token===userPlayback)engine.stopFully();
                owner.current=null;
            }
            const keep=schedules.filter(x=>x.stopAt>now);
            if(keep.length!==schedules.length)save(keep);
            if(document.hidden)return;
            const due=keep.filter(x=>x.startAt<=now&&now-x.startAt<60000&&!fired.current.has(x.id)).sort((a,b)=>b.startAt-a.startAt);
            for(const x of due)fired.current.add(x.id);
            const next=due[0];if(!next)return;
            const before=engine.playbackToken();
            engine.start(next.channel,next.channel.audioUrl?'audio-only':'live');
            const token=engine.playbackToken();if(token!==before)owner.current={id:next.id,stopAt:next.stopAt,token};
        }
        const t=window.setInterval(tick,1000);document.addEventListener('visibilitychange',tick);return()=>{clearInterval(t);document.removeEventListener('visibilitychange',tick);};
    },[]);
    return {schedules,save};
}
const ScheduleCtx=createContext<ReturnType<typeof usePlayScheduler>|null>(null);
function PlayScheduler(){
    const [custom]=useLocalState<Channel[]>('yr-channels.v1',[]);
    const {schedules,save:setSchedules}=useContext(ScheduleCtx)!;
    const [status,setStatus]=useState('');
    const [chId,setChId]=useState('');const [startTime,setStartTime]=useState('');const [stopMins,setStopMins]=useState('30');
    const all=[...baseChannels,...custom];
    const fmtT=(t:number)=>new Intl.DateTimeFormat('ar',{weekday:'long',hour:'numeric',minute:'numeric'}).format(new Date(t));
    function add(){
        const ch=all.find(x=>x.id===chId);const mins=Number(stopMins);
        if(!ch){setStatus('اختر الإذاعة أو القارئ.');return;}
        if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(startTime)){setStatus('حدد وقت بدء التشغيل.');return;}
        if(!Number.isFinite(mins)||mins<1||mins>720){setStatus('حدد مدة الإيقاف بين دقيقة و١٢ ساعة.');return;}
        const [h,m]=startTime.split(':').map(Number);const d=new Date();d.setHours(h,m,0,0);if(d.getTime()<=Date.now())d.setDate(d.getDate()+1);
        setSchedules([...schedules,{id:Date.now().toString(36),channel:ch,startAt:d.getTime(),stopAt:d.getTime()+mins*60000,label:ch.name}]);
        setStatus('تم ضبط المؤقت. يعمل والموقع مفتوح أمامك.');
    }
    return <section className="yr-card" aria-label="مؤقت التشغيل"><h2 className="yr-site-heading">⏱ مؤقت التشغيل</h2>
        <p className="yr-copy">حدد القناة ووقت البدء ومدة التشغيل، فيشتغل تلقائيًا ويقفل في وقته. عند الموعد تستبدل القناة أي بث جارٍ. اترك الموقع ظاهرًا، وقد يمنع المتصفح التشغيل التلقائي قبل أن تشغّل صوتًا بنفسك في هذه الجلسة. المواعيد بتوقيت جهازك.</p>
        <div className="yr-form">
        <label>القناة<select value={chId} onChange={e=>setChId(e.target.value)} aria-label="اختر القناة"><option value="">اختر…</option>{all.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <label>يبدأ الساعة<input type="time" value={startTime} onChange={e=>setStartTime(e.target.value)} aria-label="وقت البدء"/></label>
        <label>يتوقف بعد (دقيقة)<input type="number" min={1} max={720} value={stopMins} onChange={e=>setStopMins(e.target.value)} aria-label="مدة التشغيل بالدقائق"/></label>
        <div className="yr-actions"><FileButton variant="primary" onClick={add}>اضبط المؤقت</FileButton></div></div>
        {status&&<p role="status" className="yr-copy">{status}</p>}
        {schedules.map(sc=><div className="yr-note" key={sc.id}>{sc.label} · يبدأ {fmtT(sc.startAt)} · يتوقف {fmtT(sc.stopAt)} <FileButton compact onClick={()=>setSchedules(schedules.filter(x=>x.id!==sc.id))}>حذف</FileButton></div>)}
    </section>;
}
function AudioLibrary(){
    const engine=useEngine();const [group,setGroup]=useState<typeof mediaSections[number][0]>('translation');const [favoriteOnly,setFavoriteOnly]=useState(false);
    const [fav,setFav]=useLocalState<number[]>('yr-fav-library.v1',[]);const rows=mediaCatalog.filter(([g,,,id])=>g===group&&(!favoriteOnly||fav.includes(id)));const glyph=mediaSections.find(([id])=>id===group)?.[2]??'radio';
    const engine2=engine;const [picker,setPicker]=useState<Picker|null>(null);const [pickStatus,setPickStatus]=useState('');const surahDlg=useRef<HTMLDialogElement>(null);const [pickerQuery,setPickerQuery]=useState('');
    function openPicker(make:()=>Picker){setPicker(make());setPickerQuery('');surahDlg.current?.showModal();}
    async function playSurah(n:number){if(!picker)return;setPickStatus('جارٍ تجهيز الحلقة…');const url=await picker.urlFor(n);if(!url){setPickStatus('تعذر تحميل حلقة هذه السورة الآن.');return;}surahDlg.current?.close();setPickStatus('');engine2.start({id:'od:'+picker.title+':'+n,name:picker.title+' · سورة '+surahs[n-1][1],detail:'عند الطلب',url,route:'/audio-library',isRecording:true},'live');}
    return <section aria-label="المكتبة الصوتية"><h2 className="yr-site-heading">المكتبة الصوتية</h2><div className="yr-actions" role="group" aria-label="أقسام المكتبة الصوتية">{mediaSections.map(([id,n])=><FileButton key={id} selected={id===group} onClick={()=>setGroup(id)}>{n}</FileButton>)}<FileButton selected={favoriteOnly} onClick={()=>setFavoriteOnly(!favoriteOnly)}>المفضلة فقط</FileButton></div>
    <Caption>{format(rows.length)} قناة بث مباشر. تُشغّل القناة داخل التطبيق.</Caption>
    <div className="yr-media-grid">{rows.map(([,name,url,id])=><Tile key={id} name={name} icon={glyph} action={engine.current?.id===`audio:${id}`&&engine.playing?'يعمل الآن':'تشغيل'} choose={()=>engine.start({id:`audio:${id}`,name,detail:'المكتبة الصوتية',url,route:'/audio-library'},'live')} favorite={fav.includes(id)} toggle={()=>setFav(fav.includes(id)?fav.filter(x=>x!==id):[...fav,id])}/>)}</div>
    <dialog ref={surahDlg} className="yr-menu yr-note-dialog" aria-label={picker?'اختر سورة · '+picker.title:'اختر سورة'}><div className="yr-dialog-inner">{!!picker&&<><div className="yr-side-head"><strong>{picker.title}</strong><FileButton compact variant="ghost" aria-label="إغلاق" onClick={()=>surahDlg.current?.close()}>✕</FileButton></div><input type="search" value={pickerQuery} onChange={e=>setPickerQuery(e.target.value)} placeholder="ابحث باسم السورة أو رقمها" aria-label="ابحث في السور" className="yr-search"/><div className="yr-sura-list">{surahs.map(([n,nm])=>(!pickerQuery||normalize(nm).includes(normalize(pickerQuery))||String(n)===pickerQuery.trim())?<FileButton key={n} compact onClick={()=>playSurah(n)}><bdi>{format(n)}</bdi> {nm}</FileButton>:null)}</div>{pickStatus&&<p role="status">{pickStatus}</p>}</>}</div></dialog>
    {onDemandBooks.filter(b=>b.group===group).map(b=><div key={b.name} className="yr-dir-tile"><strong>{b.name}</strong><div className="yr-actions"><FileButton compact variant="primary" onClick={()=>openPicker(b.make)}>اختر السورة أو الحلقة</FileButton></div></div>)}
    {group==='study'&&<div className="yr-actions"><Link className="file-button" to="/stories">قصص الأنبياء · اختر الحلقة والراوي</Link></div>}
    {engine.current?.route==='/audio-library'&&engine.error&&<p role="status" className="yr-copy">{engine.error}</p>}
    <Caption>البث من <TextLink href="https://www.mp3quran.net/ar/radios">دليل إذاعات MP3 Quran</TextLink>. الترجمات لمعاني القرآن، وليست بديلًا عن النص العربي.</Caption></section>;
}

const videoLessons:{show:string;artist:string;items:[string,string][];playlist?:string}[]=[
 {show:'فاهم · تذوق العبادات',artist:'د. أحمد العربي',playlist:'PLSFJcWy6euuDj6XSqBM-MmKhCyrXK_ywv',items:[]},
 {show:'دروس أمجد سمير',artist:'أمجد سمير',items:[['-uTVAQc_Exg','منزلة التفكر · الدرس الثاني'],['X35X4a2E1-M','منزلة التفكر · الدرس الأول'],['8I319dwApPU','وتحسبونه هينا · حادثة الإفك ٢'],['2SRqTCd3UkY','بل هو خير لكم · حادثة الإفك ١'],['H6eSb1eQcTc','منزلة المحاسبة · الدرس الثاني'],['tle7HHrKkPg','منزلة المحاسبة · الدرس الأول'],['rsyja8usgKc','غض البصر · الدرس الثاني'],['PmpfSBNnKAo','غض البصر · الدرس الأول']]},
 {show:'دروس سمير مصطفى',artist:'الشيخ سمير مصطفى',items:[['mU49h5d4Zto','فقه القلوب · هل قلبك سليم؟'],['v7EBfZAAfyk','قصة بني إسرائيل'],['eGDJlFCjbko','الإخلاص'],['Ceb7rErZqZg','قصة التيه ٤٠ عامًا'],['Zbc42ouNMdQ','عن الزواج'],['nhktlBvnuWs','على أعتاب فتح مصر']]},
];
function VideoLessons(){
    const engine=useEngine();const [active,setActive]=useState<string|null>(null);const [vid,setVid]=useState<[string,string]|null>(null);
    useEffect(()=>{if(engine.status==='loading'||engine.status==='playing'){setActive(null);setVid(null);}},[engine.status]);
    const src=vid?'https://www.youtube-nocookie.com/embed/'+vid[0]+'?rel=0':active?'https://www.youtube-nocookie.com/embed/videoseries?list='+active+'&rel=0':'';
    return <div className="yr-card"><h3>دروس مرئية</h3><p className="yr-copy">دروس مصوّرة من قنواتها الرسمية على YouTube تُعرض داخل الصفحة.</p>
    {videoLessons.map(v=><div className="yr-inshad-row" key={v.show}><span><strong>{v.show}</strong><br/><small>{v.artist}</small></span><div className="yr-actions">{v.playlist&&<FileButton compact selected={active===v.playlist&&!vid} onClick={()=>{if(active===v.playlist){setActive(null);setVid(null);return;}engine.stopFully();setActive(v.playlist!);setVid(null);}}>{active===v.playlist&&!vid?'اقفل المشغّل':'سلسلة كاملة'}</FileButton>}{v.items.length>0&&<FileButton compact onClick={()=>{if(vid&&v.items.some(x=>x[0]===vid[0])){setVid(null);return;}engine.stopFully();setActive(null);setVid(v.items[0]);}}>{vid&&v.items.some(x=>x[0]===vid[0])?'اقفل المشغّل':'افتح الدروس'}</FileButton>}</div></div>)}
    {vid&&<div className="yr-actions">{videoLessons.filter(v=>v.items.some(x=>x[0]===vid[0])).flatMap(v=>v.items).map(([id,t])=><FileButton key={id} compact selected={vid[0]===id} onClick={()=>{engine.stopFully();setVid([id,t]);}}>{t}</FileButton>)}</div>}
    {(vid||active)&&<div className="yr-inshad-shell"><iframe className="yr-inshad-frame" title={vid?vid[1]:'سلسلة فاهم'} src={src} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowFullScreen sandbox="allow-scripts allow-same-origin allow-presentation"/><Caption>{vid?(videoLessons.find(v=>v.items.some(x=>x[0]===vid[0]))?.artist??'الدرس')+' · YouTube':'فاهم بودكاست · القناة الرسمية'} · <TextLink href={vid?'https://www.youtube.com/watch?v='+vid[0]:'https://www.youtube.com/playlist?list='+active}>افتح المصدر إذا تعذّر العرض</TextLink></Caption></div>}
    </div>;
}
const duaTopics=[
    {title:'أدعية يوم عرفة',note:'أدعية من القرآن يمكن الدعاء بها يوم عرفة وفي سائر الأيام، بلا عدد مخصوص.',entries:[['الدعاء بخير الدنيا والآخرة',surahs[1][2][200],'البقرة ٢٠١','https://quran.com/2/201'],['دعاء بالهداية والثبات',surahs[2][2][7],'آل عمران ٨','https://quran.com/3/8']]},
    {title:'دعاء ليلة القدر',note:'الدعاء الذي علّمه النبي ﷺ لعائشة رضي الله عنها.',entries:[['دعاء العفو','اللَّهُمَّ إِنَّكَ عَفُوٌّ تُحِبُّ الْعَفْوَ فَاعْفُ عَنِّي','سنن ابن ماجه ٣٨٥٠','https://sunnah.com/ibnmajah:3850']]},
    {title:'أدعية المسلم اليومية',note:'مختارات بألفاظها ومصادرها.',entries:[['عند النوم','بِاسْمِكَ اللَّهُمَّ أَمُوتُ وَأَحْيَا','صحيح البخاري ٦٣٢٤','https://sunnah.com/bukhari:6324'],['عند الاستيقاظ','الْحَمْدُ لِلَّهِ الَّذِي أَحْيَانَا بَعْدَ مَا أَمَاتَنَا وَإِلَيْهِ النُّشُورُ','صحيح البخاري ٦٣٢٤','https://sunnah.com/bukhari:6324'],['المغفرة والرحمة والهداية والرزق','اللَّهُمَّ اغْفِرْ لِي وَارْحَمْنِي وَاهْدِنِي وَارْزُقْنِي','صحيح مسلم ٢٦٩٧','https://sunnah.com/muslim:2697a']]},
];
function DuaLibrary(){
    const [selected,pick]=useState(0);const group=duaTopics[selected];
    return <><section className="yr-card" aria-label="أدعية مأثورة"><h2 className="yr-site-heading">أدعية مأثورة</h2><div className="yr-actions" role="group" aria-label="أقسام الدعاء">{duaTopics.map((t,i)=><FileButton key={t.title} selected={selected===i} onClick={()=>pick(i)}>{t.title}</FileButton>)}</div><p className="yr-copy">{group.note}</p>{group.entries.map(([title,text,source,url])=><article className="yr-note" key={title}><strong>{title}</strong><p className="yr-script">{text}</p><TextLink href={url}>{source}</TextLink></article>)}{selected===0&&<Caption>نص القرآن من <TextLink href="https://tanzil.net/download">مشروع تنزيل</TextLink>.</Caption>}</section><PersonalDuas/></>;
}
const sermonRefs={الصلاة:[4,103], 'فضل الصيام':[2,183], الزكاة:[2,43], الصدقة:[2,261], 'فضل السنن':null} as const;
function Sermons(){
    const engine=useEngine();
    const [topic,pick]=useState<keyof typeof sermonTopics>('الصلاة');
    const ref=sermonRefs[topic];const [surah,ayah]=ref??[1,1];
    return <section className="yr-card" aria-label="خطب ودروس حسب الموضوع"><h3>خطب ودروس حسب الموضوع</h3>
      <div className="yr-actions" role="group" aria-label="مواضيع الخطب">{(Object.keys(sermonTopics) as (keyof typeof sermonTopics)[]).map(k=><FileButton key={k} selected={k===topic} onClick={()=>pick(k)}>{k}</FileButton>)}</div>
      {ref?<details className="yr-details"><summary>آية في {topic} · {surahs[surah-1][1]} {format(ayah)}</summary><p className="yr-script">{surahs[surah-1][2][ayah-1]}</p><Caption>النص العثماني من <TextLink href="https://tanzil.net/download">مشروع تنزيل</TextLink>.</Caption></details>:<Caption><TextLink href="https://sunnah.com/muslim:728a">فضل صلاة اثنتي عشرة ركعة تطوعًا · صحيح مسلم ٧٢٨</TextLink></Caption>}
      {sermonTopics[topic].map(([title,ref,url])=><article key={ref} className="yr-note"><strong>{title}</strong><div className="yr-actions"><FileButton compact variant="primary" onClick={()=>engine.start({id:ref,name:title,detail:'خطب ودروس · '+topic,url,route:'/podcasts',isRecording:true},'live')}>{engine.current?.id===ref&&engine.playing?'يعمل الآن':'تشغيل'}</FileButton><TextLink href={ref}>المصدر · إسلام ويب</TextLink></div></article>)}
    </section>;
}
function PodcastsPage(){
    const engine=useEngine();
    const [showId,setShow]=useState(podcastShows[0].id);
    const show=podcastShows.find(x=>x.id===showId)??podcastShows[0];
    const selected=engine.current?.id.startsWith('pod:'+show.id+':')===true;
    const selectedEpisode=selected?show.episodes[Number(engine.current?.id.split(':').at(-1))]:undefined;
    function play(ep:{title:string;url:string},i:number){engine.start({id:'pod:'+show.id+':'+i,name:show.name+' · '+ep.title,detail:show.kind,url:ep.url,route:'/podcasts',isRecording:true},'live');}
    return <section aria-label="البودكاست والدروس"><h2 className="yr-site-heading">🎙 البودكاست والدروس</h2>
      <p className="yr-copy">اختر البرنامج ثم الحلقة، ويشتغل الصوت داخل التطبيق بمشغّل التسجيلات الكامل. برامج دينية فقط.</p>
      <div className="yr-actions" role="group" aria-label="البرامج">{podcastShows.map(x=><FileButton key={x.id} selected={x.id===show.id} onClick={()=>setShow(x.id)}>{x.name}</FileButton>)}</div>
      <div className="yr-podcast-list">{show.episodes.map((ep,i)=><div className="yr-note yr-pod-ep" key={ep.url}><span>{ep.title}</span><FileButton compact variant="primary" onClick={()=>play(ep,i)}>{engine.current?.id==='pod:'+show.id+':'+i&&engine.playing?'يعمل الآن':'تشغيل'}</FileButton></div>)}</div>
      {selected&&engine.status==='loading'&&<p className="yr-copy" role="status">جارٍ تحميل التسجيل…</p>}
      {selected&&engine.status==='failed'&&<p className="yr-note" role="status">{engine.error}{selectedEpisode&&'sourcePage' in selectedEpisode&&typeof selectedEpisode.sourcePage==='string'&&<> <TextLink href={selectedEpisode.sourcePage}>افتح هذه الحلقة على إسلام ويب</TextLink></>}</p>}
      <Sermons/>
      <VideoLessons/>
      <details className="yr-details"><summary>مصدر البرنامج</summary><Caption><TextLink href={show.source}>{show.source.includes('islamweb')?'إسلام ويب - صوتيات الشيخ':show.source.includes('anchor')?'بودكاست تلاوات نادرة':show.source.includes('spreaker')?'بودكاست قصص القرآن':'بودكاست السيرة النبوية - طارق السويدان'}</TextLink>. التسجيلات تُشغّل من مصدرها الرسمي ولا تُنسَخ.</Caption></details>
    </section>;
}
function Stories() {
    const narrators=[...new Set(storyEpisodes.map(r=>r[0]))];
    const [narrator,setNarrator]=useState(narrators[0]);const [picked,setPicked]=useState(0);
    const [status,setStatus]=useState('');const audio=useRef<HTMLAudioElement>(null);
    const episodes=storyEpisodes.filter(r=>r[0]===narrator), current=episodes[picked]??episodes[0];
    return <section aria-label="قصص الأنبياء"><h2 className="yr-site-heading">قصص الأنبياء</h2><p className="yr-copy">اختر الشيخ والحلقة. القصص المتاحة تختلف حسب الراوي، والاستماع داخل الصفحة.</p>
    <div className="yr-form"><label>الشيخ<select value={narrator} onChange={e=>{audio.current?.pause();setNarrator(e.target.value);setPicked(0);setStatus('');}}>{narrators.map(n=><option key={n}>{n}</option>)}</select></label>
    <label>القصة أو الحلقة<select value={picked} onChange={e=>{audio.current?.pause();setPicked(Number(e.target.value));setStatus('');}}>{episodes.map((r,i)=><option key={r[2]} value={i}>{r[1]}</option>)}</select></label>
    <audio key={current[2]} ref={audio} dir="ltr" src={current[2]} controls preload="none" className="yr-direct-audio" aria-label="مشغّل القصص" onPlaying={()=>setStatus('تعمل الحلقة الآن.')} onError={()=>setStatus('تعذر تشغيل هذه الحلقة الآن. جرّب حلقة أخرى.')}/>
    <FileButton variant="primary" onClick={()=>{setStatus('جارٍ تحميل الحلقة…');void audio.current?.play().catch(()=>setStatus('تعذر التشغيل. جرّب مرة أخرى أو اختر حلقة أخرى.'));}}>شغّل القصة</FileButton>
    {status&&<p role="status">{status}</p>}</div><Caption>المصدر: {narrator===narrators[0]?'البودكاست المنشور باسم الدكتور طارق السويدان':'المنصة العلمية الرسمية للشيخ عثمان الخميس'}.</Caption></section>;
}

function Podcasts() {
    const [load, setLoad] = useState(false);
    const stream = 'https://api.hosting.thmanyah.com/episodeAudioFile/7013/file.mp3';
    return <div className="yr-card">
        <p className="yr-label">بودكاست مختار</p>
        <p className="yr-copy">كيف نجعل القرآن أسلوب حياة؟ · فنجان من ثمانية</p>
        <div className="yr-actions">
            {!load && <FileButton variant="primary" onClick={() => setLoad(true)}>أظهر مشغّل الحلقة</FileButton>}
        </div>
        <details className="yr-details"><summary>رابط الحلقة الخارجي</summary><div className="yr-actions"><ButtonLink variant="secondary" href="https://blog.thmanyah.com/post/1ms2dqy1ar_1jhggnmybp">صفحة الحلقة على ثمانية</ButtonLink></div></details>
        {load && <><audio dir="ltr" src={stream} controls preload="none" aria-label="مشغّل حلقة فنجان" style={{width:'100%',marginBlockStart:8}}/><Caption>اضغط تشغيل في المشغّل واستمع داخل الصفحة.</Caption></>}
    </div>;
}

function More() {
    const { theme, setTheme, ready } = useContext(ThemeCtx);
    return <>
        <p className="yr-label" style={{ fontSize: 16 }}>المظهر</p>
        <div className="yr-card">
            <p className="yr-copy">اختار شكل التطبيق، ويُحفظ اختيارك على جهازك.</p>
            <div className="yr-actions" role="group" aria-label="الوضع الليلي والنهاري">
                <FileButton variant="secondary" compact selected={theme.mode === 'dark'} onClick={() => { if (ready) setTheme({ ...theme, mode: 'dark' }); }}>ليلي</FileButton>
                <FileButton variant="secondary" compact selected={theme.mode === 'light'} onClick={() => { if (ready) setTheme({ ...theme, mode: 'light' }); }}>نهاري</FileButton>
            </div>
            <Link className="file-button" to="/themes">🎨 افتح استوديو الثيمات</Link>
            <p className="yr-label">لون التمييز</p>
            <div className="yr-swatches" role="group" aria-label="لون التمييز">
                {(['emerald', 'gold', 'blue'] as const).map(a => <button key={a} type="button" className={'yr-swatch yr-swatch-' + a} data-on={theme.accent === a || undefined} onClick={() => { if (ready) setTheme({ ...theme, accent: a }); }} aria-label={a === 'emerald' ? 'أخضر زمردي' : a === 'gold' ? 'ذهبي' : 'أزرق'} />)}
            </div>
        </div>
        <Recitations />
        <Podcasts />
        <details className="yr-details"><summary>المصادر</summary>
            <p className="yr-copy">البث الإذاعي والتلاوات: <TextLink href="https://mp3quran.net">mp3quran.net</TextLink> · النص العثماني: <TextLink href="https://tanzil.net">Tanzil</TextLink> · التفسير الميسر: <TextLink href="https://alquran.cloud">AlQuran Cloud</TextLink> · المواقيت والتقويم: <TextLink href="https://aladhan.com">AlAdhan</TextLink> · الاستماع بالسورة: <TextLink href="https://quran.com/ar">Quran.com</TextLink> · الأذكار: <TextLink href="https://sunnah.com/hisn">حصن المسلم</TextLink></p>
        </details>
    </>;
}

/* ---------------- التطبيق ---------------- */

type AlarmEntry = { id: number; at: number; label: string; tone?: string };
function useAlarm() {
    const [alarms,setAlarms] = useLocalState<AlarmEntry[]>('yr-alarms.v1',[]);
    const [armed,setArmed] = useState(false);
    const clip = useRef<HTMLAudioElement|null>(null);
    const [tone,setTone] = useLocalState('yr-alarm-tone.v1','beep');
    const [ring,setRing] = useState<AlarmEntry|null>(null);
    const audio = useRef<AudioContext|null>(null);
    const [status,setStatus] = useState('');
    function beep(a: AudioContext) {
        const osc = a.createOscillator(), gain = a.createGain(); osc.frequency.value=710; osc.connect(gain); gain.connect(a.destination); const t=a.currentTime;
        gain.gain.setValueAtTime(.001,t); gain.gain.linearRampToValueAtTime(.19,t+.07); gain.gain.exponentialRampToValueAtTime(.001,t+.65);
        osc.start(t); osc.stop(t+.7); osc.onended=()=>{osc.disconnect();gain.disconnect();};
    }
    function enable() {
        try { const Audio=window.AudioContext ?? (window as Window & {webkitAudioContext?: typeof AudioContext}).webkitAudioContext; if(!Audio)throw Error();
            const a=audio.current ?? (audio.current=new Audio()); void a.resume().then(()=>{setArmed(a.state==='running');setStatus('صوت المنبه جاهز لهذه الجلسة.');}).catch(()=>setStatus('تعذر تفعيل الصوت؛ سيظهر التنبيه على الشاشة.')); if (adhanSounds[tone]) { const el=clip.current??(clip.current=new Audio()); el.src=adhanSounds[tone]; el.loop=false; void el.play().catch(()=>setStatus('تعذر تشغيل الأذان التجريبي؛ جرّب النغمة.')); } else beep(a);
        } catch {setStatus('تعذر تفعيل الصوت؛ سيظهر التنبيه على الشاشة.');}
    }
    function add(time: string,label: string) {
        if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {setStatus('اختار وقت المنبه.');return;}
        const [h,m]=time.split(':').map(Number); const d=new Date(); d.setHours(h,m,0,0); if(d.getTime()<=Date.now())d.setDate(d.getDate()+1);
        setAlarms([...alarms,{id:Date.now(),at:d.getTime(),label:label.trim()||'المنبه',tone}]); setStatus('تم حفظ المنبه.');
    }
    function dismiss(snooze: boolean) {
        if (!ring) return;
        clip.current?.pause();
        setAlarms(alarms.filter(a=>a.id!==ring.id).concat(snooze?[{...ring,at:Date.now()+300000}]:[]));setRing(null);
    }
    useEffect(()=>{
        function tick(){if(document.hidden||ring)return;const current=alarms.find(a=>a.at<=Date.now());if(current)setRing(current);}
        const t=window.setInterval(tick,1000);tick();document.addEventListener('visibilitychange',tick);return()=>{clearInterval(t);document.removeEventListener('visibilitychange',tick);};
    },[alarms,ring]);
    useEffect(()=>{if(!ring||!armed)return;let t: number|undefined; let done=false;
        const useBeep=()=>{if(done)return;const chime=()=>{const a=audio.current;if(a?.state==='running'&&!document.hidden)beep(a);};chime();t=window.setInterval(chime,1600);};
        const src=ring.tone && adhanSounds[ring.tone];
        if(src){const el=clip.current??(clip.current=new Audio());el.src=src;el.loop=true;void el.play().catch(useBeep);}else useBeep();
        return()=>{done=true;clearInterval(t);clip.current?.pause();};
    },[ring,armed]);
    return {alarms,armed,status,ring,enable,add,dismiss,tone,setTone,remove:(id:number)=>setAlarms(alarms.filter(a=>a.id!==id))};
}
const AlarmCtx = createContext<ReturnType<typeof useAlarm>|null>(null);
function AlarmPage() {
    const a = useContext(AlarmCtx)!; const [time,setTime]=useState('');const [label,setLabel]=useState('');
    const date=new Intl.DateTimeFormat('ar',{weekday:'long',hour:'numeric',minute:'numeric'});
    return <div className="yr-card"><h2 className="yr-site-heading">المنبه</h2>{a.ring && <div className="yr-alarm-ring" role="alert"><strong>⏰ {a.ring.label}</strong><div className="yr-actions"><FileButton variant="primary" onClick={()=>a.dismiss(false)}>إيقاف المنبه</FileButton><FileButton onClick={()=>a.dismiss(true)}>غفوة ٥ دقائق</FileButton></div></div>}<p className="yr-copy">المنبه يعمل لما تسيب الموقع مفتوح وقدامك. لو قفلت Safari أو قفلت الشاشة استخدم منبه الآيفون بدلًا منه.</p><div className="yr-form"><label>الوقت بتوقيت جهازك<input aria-label="وقت المنبه" type="time" value={time} onChange={e=>setTime(e.target.value)}/></label><label>اسم المنبه<input aria-label="اسم المنبه" maxLength={100} value={label} onChange={e=>setLabel(e.target.value)} placeholder="مثلاً: صلاة الفجر"/></label><label>صوت المنبه<select value={a.tone} onChange={e=>a.setTone(e.target.value)}><option value="beep">نغمة المنبه</option><AdhanOptions/></select></label><div className="yr-actions"><FileButton variant="primary" onClick={()=>a.add(time,label)}>احفظ المنبه</FileButton><FileButton selected={a.armed} onClick={a.enable}>اختبر وفعّل صوت المنبه</FileButton></div></div>{a.status&&<p role="status">{a.status}</p>}{a.alarms.map(x=><div className="yr-note" key={x.id}>{date.format(new Date(x.at))} · {x.label} <FileButton compact onClick={()=>a.remove(x.id)}>حذف</FileButton></div>)}</div>;
}
const lessons = [
    {name:'فضل الصلاة وكفر تاركها',src:'https://d1.islamhouse.com/data/ar/ih_sounds/single_02/ar_Fadl_Salat_Kofr_Tarkeha.mp3', link:'https://l.islamhouse.com/ar/audios/2827450/'},
    {name:'وبالوالدين إحسانًا',src:'https://d1.islamhouse.com/data/ar/ih_sounds/single_3/ar_Be_Waledayn_E7sana.mp3',link:'https://islamhouse.com/ar/audios/480988/'},
];
function Books() {
    const [book, setBook] = useState<'bukhari'|'muslim'|'hisn'>('bukhari');
    const items = hadiths.filter(h => book !== 'hisn' && h.book.includes(book === 'bukhari' ? 'البخاري' : 'مسلم'));
    const src = book === 'bukhari' ? 'https://sunnah.com/bukhari' : book === 'muslim' ? 'https://sunnah.com/muslim' : 'https://sunnah.com/hisn';
    return <>
        <div className="yr-actions">{([['bukhari','صحيح البخاري'],['muslim','صحيح مسلم'],['hisn','حصن المسلم']] as const).map(([k,n]) => <FileButton key={k} variant="secondary" selected={book===k} onClick={() => setBook(k)}>{n}</FileButton>)}</div>
        {book === 'hisn' ? <div className="yr-card"><p className="yr-label">أذكار الصباح</p>{adhkar.morning.map((a,i) => <p key={'m'+i} className="yr-script">{a.text} <Caption>تُقال {format(a.count)} {a.count>2?'مرات':'مرة'}</Caption></p>)}<p className="yr-label">أذكار المساء</p>{adhkar.evening.map((a,i) => <p key={'e'+i} className="yr-script">{a.text} <Caption>تُقال {format(a.count)} {a.count>2?'مرات':'مرة'}</Caption></p>)}</div>
        : items.map(h => <article className="yr-card" key={h.url}><strong>{h.title}</strong><blockquote className="yr-script">«{h.text}»</blockquote><Caption>{h.book} · حديث {format(h.number)}</Caption></article>)}
        <div className="yr-card"><strong>ذكر السجود</strong><p>سُبْحَانَ رَبِّيَ الْأَعْلَى</p></div>
        <details className="yr-details"><summary>قراءة الكتاب كاملًا خارج الصفحة</summary><p className="yr-copy">هذه مختارات تُقرأ داخل الصفحة. الكتاب كاملًا على <TextLink href={src}>sunnah.com</TextLink>.</p></details>
    </>;
}

const inshadPicks=[
    {name:'نصر الدين طوبار',title:'ابتهالات الشيخ نصر الدين طوبار',src:'https://embed.music.apple.com/eg/album/1812446695'},
    {name:'سيد النقشبندي',title:'ابتهالات الشيخ النقشبندي',src:'https://embed.music.apple.com/uy/album/ibtihalat/468967519'},
    {name:'محمد عمران',title:'من أروع الابتهالات',src:'https://embed.music.apple.com/us/album/1794960280'},
    {name:'طه الفشني',title:'حب الحسين',src:'https://embed.music.apple.com/al/album/hobbol-hosain/339670481?i=339671014'},
];
function Inshad(){
    const e=useEngine();const [active,setActive]=useState<typeof inshadPicks[number]|null>(null);
    useEffect(()=>{if(e.status==='loading'||e.status==='playing')setActive(null);},[e.status]);
    useEffect(()=>{if(active)document.querySelector('.yr-inshad-frame')?.scrollIntoView({block:'nearest'});},[active]);
    return <div className="yr-card"><p className="yr-copy">اسمع عيّنات داخل الصفحة من مشغّل Apple Music. المعاينة قصيرة من غير تسجيل دخول، والتشغيل الكامل يتوقف على الاشتراك وتوفّر التسجيل في بلدك. فتح المشغّل يوقف الراديو الجاري.</p>
      {inshadPicks.map(x=><div className="yr-inshad-row" key={x.src}><span><strong>{x.name}</strong><br/><small>{x.title}</small></span><FileButton compact selected={active===x} onClick={()=>{if(active===x){setActive(null);return;}e.stopFully();setActive(x);}}>{active===x?'اقفل المشغّل':'افتح المعاينة'}</FileButton></div>)}
      {active&&<div className="yr-inshad-shell"><iframe className="yr-inshad-frame" title={'معاينة '+active.name} src={active.src} allow="autoplay *; encrypted-media *; fullscreen *; clipboard-write" sandbox="allow-forms allow-popups allow-same-origin allow-scripts allow-storage-access-by-user-activation"/><Caption>المشغّل والمعاينة من Apple Music</Caption></div>}
      <details className="yr-details"><summary>أرشيف إذاعة القرآن الكريم المصرية</summary><div className="yr-actions"><ButtonLink href="https://misrquran.gov.eg/audio-details/17632b62-3c1c-43be-802f-1a0d0c9b74f2">نصر الدين طوبار: يا من له في يثرب روضات</ButtonLink><ButtonLink href="https://misrquran.gov.eg/audio-details/df27fd8f-e0d1-4532-834b-088827821ed7">يا إلهي لبيك</ButtonLink></div></details>
    </div>;
}
function Library({section}: {section:'books'|'tawashih'|'lessons'}) {
    const title = {books:'الكتب والأدعية',tawashih:'التواشيح والابتهالات',lessons:'الخطب والدروس'}[section];
    return <section><h2 className="yr-site-heading">{title}</h2>
        {section==='books' && <Books/>}
        {section==='tawashih' && <Inshad/>}
        {section==='lessons' && <>{lessons.map(l=><div className="yr-card" key={l.src}><strong>{l.name}</strong><audio dir="ltr" className="yr-direct-audio" controls preload="none" src={l.src}/></div>)}<details className="yr-details"><summary>مصدر الخطب</summary>{lessons.map(l=><Caption key={l.link}><TextLink href={l.link}>{l.name}</TextLink> · دار الإسلام</Caption>)}</details></>}
        </section>;
}
const bottomTabs=[['/','home','الرئيسية'],['/quran','book','المصحف'],['/radio','radio','الراديو'],['/reciters','headphones','القراء'],['/worship','mosque','العبادة'],['/library','library','المكتبة']] as const;
const menuTabs = [['/quran','📖','المصحف'],['/radio','📻','الراديو والقراء'],['/times','🕌','المواقيت والأذان'],['/daily','📿','اليومية والأذكار'],['/worship','🕋','العبادة'],['/podcasts','🎙','البودكاست والدروس'],['/library','🎧','المكتبة الصوتية'],['/kids-mushaf','📖','مصحف الأطفال'],['/seniors','🔍','قسم كبار السن'],['/ramadan','🌙','رمضان'],['/qibla','🧭','القبلة'],['/stories','📚','قصص الأنبياء'],['/tawashih','🎤','التواشيح'],['/fasting','🌙','الصيام والقضاء'],['/duas','🤲','أدعيتي'],['/zakat','💰','الزكاة'],['/mosques','🕌','المساجد'],['/notebook','📝','المفكرة'],['/alarm','⏰','المنبه'],['/fm','📺','البث المرئي'],['/themes','🎨','الثيمات وحجم الخط']];
function CleanCard({onMsg}: {onMsg: (m: string) => void}) {
    const [confirm, setConfirm] = useState('');
    const groups: [string, string, string[]][] = [
        ['الملاحظات والمفكرة', 'notes', ['elgamal-radio.v1.yr-notes.v1','elgamal-radio.v1.yr-weeknotes.v1','elgamal-radio.v1.yr-dua-read.v1']],
        ['المفضلة والمحطات المضافة', 'channels', ['elgamal-radio.v1.yr-favorite-channels.v1','elgamal-radio.v1.yr-channels.v1','elgamal-radio.v1.yr-bundles.v1','elgamal-radio.v1.yr-last-radio.v1']],
        ['الثيم والمظهر', 'theme', ['elgamal-radio.v1.yr-theme.v1']],
        ['تقدم الختمة والإشارة', 'quran', ['elgamal-radio.v1.ray-khatma.v1','elgamal-radio.v1.yr-reader-bookmark.v1']],
    ];
    let total = 0;
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i)!; if (k.startsWith('elgamal-radio.v1.')) total += (localStorage.getItem(k) ?? '').length * 2; }
    function clearKeys(id: string, keys: string[]) {
        if (confirm !== id) { setConfirm(id); return; }
        keys.forEach(k => localStorage.removeItem(k));
        setConfirm(''); onMsg('تم المسح. تُعاد تحميل الصفحة…'); setTimeout(() => location.reload(), 800);
    }
    function clearAll() {
        if (confirm !== 'all') { setConfirm('all'); return; }
        const keys: string[] = [];
        for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i)!; if (k.startsWith('elgamal-radio.v1.')) keys.push(k); }
        keys.forEach(k => localStorage.removeItem(k));
        setConfirm(''); onMsg('مسحت كل بياناتك على هذا الجهاز. تُعاد التحميل…'); setTimeout(() => location.reload(), 800);
    }
    return <div className="yr-side-card" style={{justifyItems:'stretch'}}>
        <Caption>البيانات المحفوظة على هذا الجهاز: {format(Math.round(total / 1024))} ك.ب تقريبًا. المسح لا يرجع.</Caption>
        {groups.map(([name, id, keys]) => <FileButton key={id} variant="secondary" compact onClick={() => clearKeys(id, keys)}>{confirm === id ? 'تأكيد مسح ' + name : 'مسح ' + name}</FileButton>)}
        <FileButton variant="ghost" compact onClick={clearAll}>{confirm === 'all' ? 'تأكيد مسح كل شيء' : 'مسح كل بياناتي على هذا الجهاز'}</FileButton>
    </div>;
}

function SideMenu({close}: {close: () => void}) {
    const [favorites] = useLocalState<string[]>('yr-favorite-channels.v1', []);
    const [custom] = useLocalState<Channel[]>('yr-channels.v1', []);
    const [lastRadio] = useLocalState<string>('yr-last-radio.v1', '');
    const [readSurahs] = useLocalState<number[]>('ray-khatma.v1', []);
    const [notes] = useLocalState<{ id: string; text: string }[]>('yr-notes.v1', []);
    const [weekNotes] = useLocalState<Record<string,string>>('yr-weeknotes.v1', {});
    const [car, setCar] = useLocalState<boolean>('yr-carmode.v1', false);
    const [desk, setDesk] = useLocalState<boolean>('yr-deskmode.v1', false);
    const [cleanOpen, setCleanOpen] = useState(false);
    const [qrOpen, setQrOpen] = useState(false);
    const [qrErr, setQrErr] = useState(false);
    const [statsOpen, setStatsOpen] = useState(false);
    const [msg, setMsg] = useState('');
    const appUrl = location.origin + location.pathname;
    const weekCount = Object.values(weekNotes).filter(v => v && v.trim()).length;
    function exportSettings() {
        const data: Record<string, string> = {};
        for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i)!; if (k.startsWith('elgamal-radio.v1.')) data[k] = localStorage.getItem(k)!; }
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }));
        a.download = 'elgamal-radio-settings.json'; a.click(); URL.revokeObjectURL(a.href);
        setMsg('تم تنزيل ملف الإعدادات.');
    }
    function importSettings(e: React.ChangeEvent<HTMLInputElement>) {
        const f = e.target.files?.[0]; if (!f) return;
        const r = new FileReader();
        r.onload = () => {
            try {
                const data = JSON.parse(String(r.result));
                if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error();
                const entries = Object.entries(data).filter(([k, v]) => k.startsWith('elgamal-radio.v1.') && typeof v === 'string');
                if (!entries.length) throw new Error();
                for (const [k, v] of entries) localStorage.setItem(k, String(v));
                setMsg('تم الاستيراد. تُعاد تحميل الصفحة…'); setTimeout(() => location.reload(), 900);
            } catch { setMsg('الملف غير صالح. اختر ملف الإعدادات الذي نزّلته من هنا.'); }
        };
        r.readAsText(f);
    }
    const item = (to: string, icon: string, name: string, count?: number | string) => <a key={name} className="yr-side-item" href={'#' + to} onClick={close}><span>{icon} {name}</span>{count !== undefined && <bdi>{count}</bdi>}</a>;
    return <div className="yr-side">
        <div className="yr-side-head"><strong>🐪 الجمل راديو</strong><FileButton compact variant="ghost" onClick={close}>✕</FileButton></div>
        <p className="yr-side-group">أقسام القنوات</p>
        {item('/', '🏠', 'الرئيسية')}
        {item('/radio', '📻', 'الراديو والبث المباشر', format(baseChannels.length + custom.length))}
        {item('/quran', '📖', 'القرآن والتلاوة', '١١٤ سورة')}
        {item('/search', '🔍', 'البحث في القرآن والحديث')}
        {item('/times', '🕌', 'المواقيت والأذان')}
        {item('/kids-mushaf', '📖', 'مصحف الأطفال')}
        {item('/seniors', '🔍', 'قسم كبار السن')}
        {item('/library', '🎧', 'الإسلاميات والقصص', format(storyEpisodes.length))}
        {item('/ramadan', '🌙', 'قسم رمضان')}
        {item('/more', '🎧', 'المنوعات والبودكاست')}
        <p className="yr-side-group">⭐ مفضلتي وقوائمي</p>
        {item('/radio?favorites', '⭐', 'المفضلة', format(favorites.length))}
        {item('/radio', '🕑', 'الأخيرة', lastRadio || '٠')}
        {item('/radio', '📌', 'محطاتي المضافة', format(custom.length))}
        <p className="yr-side-group">🛠 أدوات وأوضاع ذكية</p>
        <div className="yr-side-tiles">
            <a className="yr-side-tile" style={{background:'rgba(56,189,248,.12)'}} href="#/qibla" onClick={close}>🧭 القبلة</a>
            <a className="yr-side-tile" style={{background:'rgba(245,197,24,.12)'}} href="#/daily?adhkar" onClick={close}>🤲 الأذكار</a>
            <a className="yr-side-tile" style={{background:'rgba(244,114,182,.12)'}} href="#/alarm" onClick={close}>⏰ المنبه</a>
            <a className="yr-side-tile" style={{background:'rgba(167,139,250,.12)'}} href="#/notebook" onClick={close}>📝 المفكرة</a>
            <a className="yr-side-tile" style={{background:'rgba(52,211,153,.12)'}} href="#/daily?tasbih" onClick={close}>🧮 المسبحة</a>
            <a className="yr-side-tile" style={{background:'rgba(96,165,250,.12)'}} href="#/times" onClick={close}>📅 التقويم</a>
            <a className="yr-side-tile" style={{background:'rgba(251,191,36,.12)'}} href="#/daily?faith" onClick={close}>🌙 يومي الإيماني</a>
            <a className="yr-side-tile" style={{background:'rgba(94,234,212,.12)'}} href="#/radio?search" onClick={close}>🔍 بحث القنوات</a>
            <button type="button" className="yr-side-tile" style={{background:'rgba(56,189,248,.12)'}} onClick={() => { setQrOpen(!qrOpen); setQrErr(false); }}>📱 كود QR</button>
            <button type="button" className="yr-side-tile" style={{background:'rgba(251,191,36,.12)'}} onClick={() => { close(); dispatchEvent(new CustomEvent('yr-open-dua')); }}>بطاقة الدعاء</button>
            <button type="button" className="yr-side-tile" style={{background:'rgba(167,139,250,.12)'}} onClick={() => { setCar(!car); setMsg(car ? 'أُوقف وضع السيارة.' : 'وضع السيارة يعمل: أزرار أكبر في صفحة الراديو.'); }}>🚗 السيارة {car ? '· يعمل' : ''}</button>
            <button type="button" className="yr-side-tile" style={{background:'rgba(148,163,184,.14)'}} onClick={() => { setDesk(!desk); dispatchEvent(new CustomEvent('yr-desk-toggled')); setMsg(desk ? 'أُوقف وضع المكتب.' : 'وضع المكتب يعمل: عرض أوسع يناسب الشاشات الكبيرة.'); }}>🖥 المكتب {desk ? '· يعمل' : ''}</button>
            <a className="yr-side-tile" style={{background:'rgba(52,211,153,.12)'}} href="#/radio?bundles" onClick={close}>➕ باقات محطات</a>
            <button type="button" className="yr-side-tile" style={{background:'rgba(248,113,113,.12)'}} onClick={() => setCleanOpen(!cleanOpen)}>🧹 فحص وتنظيف</button>
        </div>
        {cleanOpen && <CleanCard onMsg={setMsg} />}
        <button type="button" className="yr-side-item" onClick={() => { setQrOpen(!qrOpen); setQrErr(false); }}><span>📱 كود QR لمشاركة التطبيق</span></button>
        {qrOpen && <div className="yr-side-card">{qrErr ? <Caption>تعذر تحميل صورة الرمز. الرابط: {appUrl}</Caption> : <><img src={'https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=' + encodeURIComponent(appUrl)} alt="رمز QR لرابط التطبيق" width={180} height={180} onError={() => setQrErr(true)} /><Caption>امسحه بهاتف آخر لفتح التطبيق. صورة الرمز من خدمة api.qrserver.com.</Caption></>}</div>}
        <button type="button" className="yr-side-item" onClick={() => setStatsOpen(!statsOpen)}><span>📊 إحصائياتي</span></button>
        {statsOpen && <div className="yr-side-card"><Caption>المفضلة: {format(favorites.length)} · محطات مضافة: {format(custom.length)} · ملاحظات: {format(notes.length + weekCount)} · الختمة: {format(readSurahs.length)} من ١١٤ سورة. تُحفظ كلها على جهازك فقط.</Caption></div>}
        <p className="yr-side-group">⚙ الإعدادات</p>
        <button type="button" className="yr-side-item" onClick={()=>{close();dispatchEvent(new Event('yr-island-settings'));}}><span>⚙ إعدادات الجزيرة</span></button>
        {item('/themes', '🎨', 'استوديو الثيمات')}
        <button type="button" className="yr-side-item" onClick={() => setMsg('لتثبيت التطبيق على آيفون: من Safari اضغط زر المشاركة ثم «إضافة إلى الشاشة الرئيسية». على أندرويد: قائمة المتصفح ثم «تثبيت التطبيق».')}><span>📲 تثبيت التطبيق على الشاشة الرئيسية</span></button>
        {item('/radio', '➕', 'إضافة قناة جديدة')}
        <button type="button" className="yr-side-item" onClick={exportSettings}><span>⬇ تصدير إعداداتي</span></button>
        <label className="yr-side-item"><span>⬆ استيراد إعداداتي</span><input type="file" accept="application/json,.json" hidden onChange={importSettings} /></label>
        {msg && <p role="status" className="yr-copy" style={{paddingInline:8}}>{msg}</p>}
    </div>;
}

const topPaths: Record<string,string> = {
 menu:'M4 6h16M4 12h16M4 18h16', pin:'M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0ZM12 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z',
 install:'M12 3v12m-4-4 4 4 4-4M5 17v4h14v-4', sun:'M12 3v2m0 14v2M3 12h2m14 0h2M5.6 5.6l1.4 1.4m10 10 1.4 1.4m0-12.8L17 7M7 17l-1.4 1.4M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
 moon:'M20 15A9 9 0 0 1 9 4 9 9 0 1 0 20 15Z', compass:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-5-4-2 6-6 2 2-6 6-2Z',
 globe:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM3 12h18M12 3c5 5 5 13 0 18-5-5-5-13 0-18Z', home:'m3 10 9-7 9 7v10h-6v-6H9v6H3Z', book:'M12 6v14m0-14c-3-2-6-2-9-1v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1Z', radio:'M4 10h16v10H4Zm3 0 11-6M8 15h.1m3 0h.1m3-1h3m-3 3h3',
 headphones:'M4 13v-2a8 8 0 1 1 16 0v2m-16 0h4v6H4zm12 0h4v6h-4z', mosque:'M3 20h18M6 20v-7h12v7M6 13c0-3 3-5 6-7 3 2 6 4 6 7m-6 3v4m6-7h3V6m-2 2h4M12 3v3', library:'M4 4h4v16H4zm4 0h4v16H8zm4 2 4-1 4 14-4 1Z',
 duaarrow:'m9 5 7 7-7 7', prev:'M19 6v12M15 5l-10 7 10 7V5Z', next:'M5 6v12m4-13 10 7-10 7V5Z', stop:'M6 6h12v12H6Z', play:'m9 5 11 7-11 7V5Z', pause:'M9 5v14m6-14v14', search:'M15 15l5 5M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z',
 star:'m12 3 2.8 5.8 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.7l6.2-.9Z', notes:'M7 4h12v16H7V4ZM4 8h5M4 12h5m-5 4h5m2-7h5m-5 4h5', mic:'M12 3a3 3 0 0 0-3 3v6a3 3 0 1 0 6 0V6a3 3 0 0 0-3-3Zm-6 9a6 6 0 0 0 12 0m-6 6v3m-3 0h6', palette:'M12 3a9 9 0 1 0 0 18h2a2 2 0 0 0 1-4 1.5 1.5 0 0 1 1.5-2H19a2 2 0 0 0 2-2 9 9 0 0 0-9-10ZM6 12h.1M9 7h.1m5 0h.1m3 4h.1'
};
function Icon({name}:{name:string}){return <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={topPaths[name]}/></svg>;}
function IconAction({icon,label,href,onClick,caption}:{icon:string;label:string;href?:string;onClick?:()=>void;caption?:string}){
 const inside=<><Icon name={icon}/>{caption&&<span className="yr-icon-caption">{caption}</span>}<span className="yr-tip" aria-hidden="true">{label}</span></>;
 return href?<a className="yr-top-icon" href={href} aria-label={label}>{inside}</a>:<button type="button" className="yr-top-icon" onClick={onClick} aria-label={label}>{inside}</button>;
}
const quranKey=(value:string)=>normalize(value).replace(/[ؤئ]/g,'ء').replace(/[^\p{L}\p{N}\s]/gu,' ').replace(/\s+/g,' ').trim();
const looseArabic=(value:string)=>value.replace(/[اء]/g,'');
const searchVerses=verseTable.map((v,i)=>{const key=quranKey(v.text);return {v,i,key,loose:looseArabic(key)};});
function findAyat(key:string){
    const phrase=key.replace(/^(?:ابحث(?: لي)? عن|دور(?: لي)? عل[يى]|ايه|الايه)\s+/,'');
    const words=phrase.split(' ').filter(Boolean);if(!words.length)return [];
    const loose=looseArabic(phrase);
    const ids=phrase.match(/^(?:سوره )?(.+?)(?: ايه)? (\d{1,3})$/);
    if(ids){const n=index.find(([id,nm])=>nm===ids[1]||String(id)===ids[1])?.[0];const pos=n?searchVerses[suraOffsets[n-1]+Number(ids[2])-1]:undefined;if(pos&&pos.v.sura===n&&Number(ids[2])===pos.v.aya)return [pos];}
    const core=words.filter(w=>w.length>=2);
    const ranked=searchVerses.flatMap(row=>{
        const score=row.key===phrase?4:row.key.includes(phrase)?3:loose.trim().length>=3&&row.loose.includes(loose)?2:core.length>1&&core.every(w=>row.key.includes(w)||(looseArabic(w).length>=3&&row.loose.includes(looseArabic(w))))?1:0;
        return score?[{row,score}]:[];
    });
    ranked.sort((a,b)=>b.score-a.score||a.row.key.length-b.row.key.length||a.row.i-b.row.i);
    return ranked.slice(0,30).map(x=>x.row);
}
type VoiceSearch = {lang:string;continuous:boolean;interimResults:boolean;onresult:((e:{results:{transcript:string}[][]})=>void)|null;onerror:((e:{error:string})=>void)|null;onend:(()=>void)|null;start:()=>void;abort:()=>void};
function SearchPage(){
 const [query,setQuery]=useState('');const [mode,setMode]=useState('all');const [voiceState,setVoiceState]=useState('');const [listening,setListening]=useState(false); const recog=useRef<VoiceSearch|null>(null);
 const Win=window as Window & {SpeechRecognition?:new()=>VoiceSearch;webkitSpeechRecognition?:new()=>VoiceSearch};const Speech=Win.SpeechRecognition??Win.webkitSpeechRecognition;
 const searchField=useRef<HTMLInputElement>(null);
 const ios=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
 const useKeyboard=ios||!Speech;
 const tip=ios?'اضغط ميكروفون لوحة مفاتيح الآيفون وقل كلمات من الآية بالعربي. لو مش ظاهر: الإعدادات ← عام ← لوحة المفاتيح ← تمكين الإملاء.':'استخدم ميكروفون لوحة المفاتيح لو متاح، أو اكتب جزءًا من الآية.';
 const key=quranKey(query);const words=key.split(' ');const canSearch=key.length>=2;
 const ayat=React.useMemo(()=>canSearch&&mode!=='hadith'?findAyat(key):[],[key,mode,canSearch]);
 const [custom]=useLocalState<CustomHadith[]>('yr-hadiths.v1',[]);
 const hs=canSearch&&mode!=='quran'?[...hadiths,...custom].filter(h=>words.every(w=>normalize(h.text+' '+h.title+' '+h.book).includes(w))).slice(0,30):[];
 useEffect(()=>()=>{if(recog.current){recog.current.onend=null;recog.current.onerror=null;recog.current.onresult=null;recog.current.abort();}},[]);
 function mic(){
  if(listening){recog.current?.abort();setListening(false);return;}
  if(useKeyboard||!Speech){setMode('quran');searchField.current?.focus();setVoiceState(tip);return;}
  setMode('quran');
  try{const a=new Speech();a.lang='ar';a.continuous=false;a.interimResults=false;recog.current=a;
   a.onresult=e=>{const text=e.results[0]?.[0]?.transcript?.trim();if(text){setQuery(text);setVoiceState('');}};
   a.onerror=e=>{setVoiceState(e.error==='not-allowed'||e.error==='service-not-allowed'?'لم يُسمح بميكروفون الموقع. '+tip:'لم يتم التعرف على الكلام. '+tip);setListening(false);};
   a.onend=()=>setListening(false);a.start();setVoiceState('');setListening(true);
  }catch{setListening(false);setVoiceState('تعذر تشغيل ميكروفون الموقع. '+tip);}
 }
 return <section className="yr-search-page" aria-label="البحث في القرآن والحديث"><h2 className="yr-site-heading">البحث في القرآن والحديث</h2><div className="yr-form">
   <label>آية أو حديث<input ref={searchField} type="search" lang="ar" maxLength={250} placeholder="مثال: وبالوالدين إحسانا" value={query} onChange={e=>setQuery(e.target.value)}/></label>
   <div className="yr-actions"><FileButton onClick={mic}><Icon name="mic"/> {listening?'أوقف الاستماع':'بحث بالصوت'}</FileButton><Link className="file-button" to="/radio?search">بحث المحطات والقراء</Link></div>
   <Caption>{useKeyboard?'تقدر تكتب جزءًا من الآية أو تمليه من ميكروفون لوحة المفاتيح.':'البحث المكتوب داخل الموقع. عند ضغط الميكروفون قد يستخدم المتصفح خدمة صوتية خارجية ويطلب الإذن.'}</Caption>
   {(voiceState||listening)&&<p role="status" className="yr-copy">{voiceState||'جارٍ الاستماع…'}</p>}
   <div className="yr-actions">{[['all','الكل'],['quran','الآيات'],['hadith','الأحاديث']].map(([id,label])=><FileButton compact selected={mode===id} key={id} onClick={()=>setMode(id)}>{label}</FileButton>)}</div>
 </div>{mode!=='quran'&&<Caption>الأحاديث من المختارات الموجودة في التطبيق وملاحظات الحديث المضافة، وليست بحثًا في كل كتب الحديث.</Caption>}
 {canSearch&&!ayat.length&&!hs.length&&<p role="status">لا توجد نتائج. جرّب كلمات أقصر.</p>}
 {ayat.length>0&&<><h3>الآيات</h3>{ayat.map(({v,i})=><article className="yr-card" key={i}><p className="yr-script">{v.text}</p><Link className="file-button" to={'/quran?page='+findPage(i)}>{v.name} · آية {format(v.aya)} · افتح الصفحة</Link></article>)}</>}
 {hs.length>0&&<><h3>الأحاديث</h3>{hs.map((h,i)=><article className="yr-card" key={i}><p>{h.title}</p><blockquote className="yr-script">{h.text}</blockquote><Caption>{h.book}{'number' in h?' · '+format(Number(h.number)):''}</Caption></article>)}</>}
 </section>;
}

function LayoutTop() {
    const {current} = useTowns();const {theme,setTheme,ready}=useContext(ThemeCtx); const panel=useRef<HTMLDialogElement>(null); const cityPanel=useRef<HTMLDialogElement>(null); const installPanel=useRef<HTMLDialogElement>(null);
    const engine = useEngine();
    function quickPlay() {
        if (engine.current) { if (engine.playing || engine.status === 'loading') engine.stop(); else engine.start(engine.current, engine.source); }
        else location.hash = '#/radio';
    }
    return <><div className="yr-topbar yr-ref-top" aria-label="أدوات التطبيق">
      <IconAction icon="menu" label="القائمة" onClick={()=>panel.current?.showModal()}/>
      <IconAction icon="pin" label="اختيار المدينة" caption={current.label} onClick={()=>cityPanel.current?.showModal()}/>
      <IconAction icon="search" label="بحث" href="#/search"/>
      <IconAction icon={engine.playing?'pause':'play'} label="تشغيل سريع" onClick={quickPlay}/>
      <IconAction icon="compass" label="القبلة" href="#/qibla"/>
      <IconAction icon={theme.mode==='dark'?'sun':'moon'} label="نهاري وليلي" onClick={()=>{if(ready)setTheme({...theme,mode:theme.mode==='dark'?'light':'dark',auto:false});}}/>
      <IconAction icon="palette" label="الثيمات" href="#/themes"/>
      <IconAction icon="install" label="تثبيت التطبيق" onClick={()=>installPanel.current?.showModal()}/>
      <IconAction icon="star" label="المفضلة" href="#/radio?favorites"/>
      <IconAction icon="notes" label="ملاحظاتي" href="#/notebook"/>
    </div><dialog ref={installPanel} className="yr-menu yr-city-dialog" aria-label="تثبيت التطبيق"><div className="yr-city-panel"><div className="yr-side-head"><strong>تثبيت التطبيق</strong><FileButton compact variant="ghost" onClick={()=>installPanel.current?.close()}>✕</FileButton></div><p className="yr-copy">على آيفون: من Safari اضغط زر المشاركة (مربع بسهم) ثم «إضافة إلى الشاشة الرئيسية». على أندرويد: من قائمة المتصفح اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».</p></div></dialog><dialog ref={panel} className="yr-menu yr-side-dialog" aria-label="القائمة"><SideMenu close={()=>panel.current?.close()}/><div className="yr-actions" style={{padding:8}}><FileButton onClick={()=>{if(ready)setTheme({...theme,mode:theme.mode==='dark'?'light':'dark'});}}>{theme.mode==='dark'?'☀ نهاري':'☾ ليلي'}</FileButton><FileButton onClick={()=>panel.current?.close()}>اقفل القائمة</FileButton></div></dialog><dialog ref={cityPanel} className="yr-menu yr-city-dialog" aria-label="اختيار الدولة والمدينة"><div className="yr-city-panel"><div className="yr-side-head"><strong>اختر الدولة والمدينة</strong><FileButton compact variant="ghost" onClick={()=>cityPanel.current?.close()}>✕</FileButton></div><TownPicker/><div className="yr-actions"><Link className="file-button" to="/times" onClick={()=>cityPanel.current?.close()}>افتح المواقيت والقبلة</Link></div></div></dialog></>;
}
function PrayerRuntime({engine,children}:React.PropsWithChildren<{engine:ReturnType<typeof useRadioEngine>}>) {
    const a=usePrayerAlert(engine);
    const noticePlace=adhanVoices.find(v=>v.id===a.prefs.voice)?.place;
    return <PrayerCtx.Provider value={a}>{children}{a.message&&<div className="yr-adhan-notification" role="status">{a.waiting&&noticePlace&&noticePlace!=='other'&&<AdhanArtwork id={noticePlace}/>}<span>{a.message}</span><FileButton compact onClick={a.close}>{a.waiting?'إيقاف الأذان':'إخفاء'}</FileButton></div>}</PrayerCtx.Provider>;
}
type IslandPrefs={side:'left'|'center'|'right';edge:'top'|'bottom';meter:boolean;controls:boolean;name:boolean;dua:boolean};
const baseIsland:IslandPrefs={side:'center',edge:'bottom',meter:true,controls:true,name:true,dua:true};
const clock=(v:number)=>{v=Math.max(0,Math.floor(v||0));return Math.floor(v/60)+':'+String(v%60).padStart(2,'0');};
function OnDemandBar({engine}:{engine:ReturnType<typeof useRadioEngine>}){
    const [favorites,setFavorites]=useLocalState<string[]>('yr-favorite-channels.v1',[]);
    const [pos,setPos]=useState(0),[dur,setDur]=useState(0),[vol,setVol]=useState(1);
    const speeds=[.75,1,1.25,1.5,2];
    useEffect(()=>{
        const el=engine.audio.current;if(!el)return;
        const u=()=>{setPos(el.currentTime||0);setDur(Number.isFinite(el.duration)?el.duration:0);setVol(el.volume);};
        u();el.addEventListener('timeupdate',u);el.addEventListener('durationchange',u);el.addEventListener('volumechange',u);
        const t=window.setInterval(u,1000);
        return()=>{el.removeEventListener('timeupdate',u);el.removeEventListener('durationchange',u);el.removeEventListener('volumechange',u);window.clearInterval(t);};
    },[engine.current?.id,engine.source]);
    const el=engine.audio.current;
    function skip(d:number){if(el)el.currentTime=Math.min(Math.max(0,el.currentTime+d),dur||Infinity);}
    const ch=engine.current;
    const fav=ch?favorites.includes(ch.id):false;
    function toggleFav(){if(!ch)return;setFavorites(fav?favorites.filter(x=>x!==ch.id):[...favorites,ch.id]);}
    return <section className="yr-od-player" aria-label="مشغّل التسجيل">
        <div className="yr-od-wave" data-live={engine.playing||undefined} aria-hidden="true">{Array.from({length:24},(_,i)=><span key={i}/>)}</div>
        <div className="yr-od-seek"><bdi>{clock(pos)}</bdi><input dir="ltr" type="range" min={0} max={Math.max(1,dur)} step={.5} value={Math.min(pos,Math.max(1,dur))} onChange={e=>{if(el)el.currentTime=Number(e.target.value);}} aria-label="شريط التقديم"/><bdi>{dur?clock(dur):'--:--'}</bdi></div>
        <div className="yr-od-controls">
            <FileButton compact variant="ghost" onClick={()=>skip(15)} aria-label="تقديم ١٥ ثانية">⏩ ١٥</FileButton>
            <FileButton compact variant="ghost" onClick={()=>skip(-15)} aria-label="ترجيع ١٥ ثانية">١٥ ⏪</FileButton>
            <FileButton compact onClick={()=>{const i=speeds.indexOf(engine.speed);const n=speeds[(i+1)%speeds.length];engine.setSpeed(n);if(el)el.playbackRate=n;}} aria-label="سرعة التشغيل">{engine.speed}x</FileButton>
            <FileButton compact selected={fav} onClick={toggleFav} aria-label="المفضلة">{fav?'★':'☆'}</FileButton>
        </div>
        <div className="yr-od-volume"><span aria-hidden="true">🔊</span><input dir="ltr" type="range" min={0} max={1} step={.05} value={vol} onChange={e=>{if(el)el.volume=Number(e.target.value);}} aria-label="مستوى الصوت"/></div>
    </section>;
}
function Island({engine,path}:{engine:ReturnType<typeof useRadioEngine>;path:string}){
    const [saved,save,storage]=useLocalState<IslandPrefs>('yr-island.v1',baseIsland);
    const prefs={...baseIsland,...saved};
    const [expandedPath,setExpandedPath]=useState<string|null>(null);
    const collapsed=expandedPath!==path;
    const collapse=(hide:boolean)=>setExpandedPath(hide?null:path);
    const [duas]=useContext(DuaPrefsContext)!;
    const pinned=prefs.dua&&duas.items.find(x=>x.id===duas.pin);
    const [pinnedShown,showPinned]=useState(false);
    const dlg=useRef<HTMLDialogElement>(null);
    const active=engine.playing||engine.status==='reconnecting';
    const set=(patch:Partial<IslandPrefs>)=>save({...prefs,...patch});
    useEffect(()=>{const open=()=>dlg.current?.showModal();addEventListener('yr-island-settings',open);return()=>removeEventListener('yr-island-settings',open);},[]);
    useEffect(()=>{setExpandedPath(null);},[path,engine.current?.id,active]);
    return <>
      <div className="yr-mediabar" data-side={prefs.side} data-edge={prefs.edge} role="region" aria-label="المشغّل المستمر" hidden={!active||collapsed}>
      {engine.current&&<>
        <div className="yr-mediabar-head">
          {prefs.meter&&<span className="yr-eq" data-live={engine.playing||undefined} aria-hidden="true"><span/><span/><span/></span>}
          <Link className="yr-mediabar-name" to={engine.current.route??(engine.showVideo?'/fm':'/radio')}>{prefs.name?engine.current.name:'المشغّل'}{prefs.name&&engine.source==='recording'?' · تسجيل':prefs.name&&engine.source==='audio-only'?' · صوت فقط':''}{engine.status==='reconnecting'?' · جارٍ إعادة الاتصال…':''}</Link>
          <FileButton compact variant="ghost" aria-label="إعدادات الجزيرة" onClick={()=>dlg.current?.showModal()}>⚙</FileButton>
          <FileButton compact variant="ghost" aria-label="طي الجزيرة" onClick={()=>collapse(true)}>−</FileButton>
          <FileButton compact variant="ghost" onClick={engine.stopFully} aria-label="إيقاف البث بالكامل"><Icon name="stop"/></FileButton>
        </div>
        {pinned&&<Link className="yr-island-dua" to="/duas">{pinned.text}</Link>}
        {prefs.name&&engine.showVideo&&path!=='/radio'&&path!=='/fm'&&<Caption>اضغط اسم البث للعودة للمشاهدة.</Caption>}
      </>}
      {engine.current&&!engine.showVideo&&(engine.source==='recording'||engine.current.isRecording)&&<OnDemandBar engine={engine}/>}
      <audio dir="ltr" ref={engine.audio} controls={prefs.controls} preload="none" aria-label="مشغّل الصوت" hidden={engine.showVideo||!prefs.controls||engine.source==='recording'||engine.current?.isRecording} className="yr-mediabar-audio" {...engine.playerEvents<HTMLAudioElement>()}/>
      </div>
      {active&&<button type="button" className="yr-island-recall" data-side={prefs.side} data-edge={prefs.edge} aria-label={collapsed?'إظهار الجزيرة':'إخفاء الجزيرة'} aria-expanded={!collapsed} title={collapsed?(engine.current?.name??'إظهار الجزيرة'):'إخفاء الجزيرة'} onClick={()=>collapse(!collapsed)}><bdi dir="ltr">{collapsed?(prefs.side==='left'?'›':prefs.side==='right'?'‹':prefs.edge==='top'?'⌄':'⌃'):'×'}</bdi></button>}
      {!active&&pinned&&<aside className="yr-dua-idle" data-side={prefs.side} data-edge={prefs.edge}><FileButton compact onClick={()=>showPinned(!pinnedShown)} aria-expanded={pinnedShown}>دعائي ▾</FileButton>{pinnedShown&&<Link to="/duas">{pinned.text}</Link>}</aside>}
      <dialog className="yr-menu yr-island-dialog" aria-label="إعدادات الجزيرة" ref={dlg}><div className="yr-dialog-inner">
        <div className="yr-side-head"><strong>⚙ إعدادات الجزيرة</strong><FileButton compact variant="ghost" aria-label="إغلاق الإعدادات" onClick={()=>dlg.current?.close()}>✕</FileButton></div>
        <fieldset className="yr-island-options"><legend>المكان أفقيًا</legend>{([['right','يمين'],['center','وسط'],['left','شمال']] as const).map(([k,n])=><FileButton key={k} selected={prefs.side===k} aria-pressed={prefs.side===k} onClick={()=>set({side:k})}>{n}</FileButton>)}</fieldset>
        <fieldset className="yr-island-options"><legend>المكان عموديًا</legend>{([['top','فوق'],['bottom','تحت']] as const).map(([k,n])=><FileButton key={k} selected={prefs.edge===k} aria-pressed={prefs.edge===k} onClick={()=>set({edge:k})}>{n}</FileButton>)}</fieldset>
        <fieldset className="yr-island-options yr-island-display"><legend>يظهر في الجزيرة</legend>{([['name','اسم القارئ أو المحطة'],['meter','مؤشر التشغيل'],['controls','أزرار التحكم بالصوت'],['dua','دعائي المثبّت']] as const).map(([k,n])=><label className="yr-check" key={k}><input type="checkbox" checked={prefs[k]} onChange={e=>set({[k]:e.target.checked})}/>{n}</label>)}</fieldset>
        <Caption>{storage.message} طي الجزيرة لا يوقف الصوت.</Caption>
        <div className="yr-actions"><FileButton onClick={()=>save(baseIsland)}>استعد الافتراضي</FileButton><FileButton variant="primary" onClick={()=>dlg.current?.close()}>تم</FileButton></div>
      </div></dialog>
    </>;
}
export function App() {
    const duas=usePersonalDuas();
    const [theme, setTheme, themeSaved] = useLocalState<Theme>('yr-theme.v1', { mode: 'dark', accent: 'emerald' });
    const [fontScale0] = useLocalState<string>('yr-fontscale.v1','normal');
    const [fontScale,setFontScale]=useState(fontScale0);
    useEffect(()=>{const f=()=>{try{setFontScale(JSON.parse(localStorage.getItem('elgamal-radio.v1.yr-fontscale.v1')||'"normal"'));}catch{setFontScale('normal');}};addEventListener('yr-fontscale-changed',f);return()=>removeEventListener('yr-fontscale-changed',f);},[]);
    const [desk, setDesk] = useLocalState<boolean>('yr-deskmode.v1', false);
    const [edit, setEdit] = useState(false);
    useEffect(() => { const f = () => { try { setDesk(!!JSON.parse(localStorage.getItem('elgamal-radio.v1.yr-deskmode.v1') || 'false')); } catch { /* keep */ } }; addEventListener('yr-desk-toggled', f); return () => removeEventListener('yr-desk-toggled', f); }, []);
    const alarm = useAlarm();
    const engine = useRadioEngine();
    const playbackSchedule=usePlayScheduler(engine);
    const path = usePath();
    const onHome = path==='/';
    useEffect(() => {
        if (!theme.auto || !themeSaved.ready) return;
        const apply = () => { const h = new Date().getHours(); const want = h >= 6 && h < 18 ? 'light' : 'dark'; if (theme.mode !== want) setTheme({ ...theme, mode: want }); };
        apply(); const t = window.setInterval(apply, 60000); return () => clearInterval(t);
    }, [theme.auto, theme.mode, themeSaved.ready]);
    const [customTowns, setCustomTowns, townsSaved] = useLocalState<Town[]>('yr-cities.v1', []);
    const [directoryTown, setDirectoryTown]=useLocalState<Town|null>('yr-directory-town.v1',null);
    const [townId, setTownId, townSaved] = useLocalState<string>('ray-city.v1', 'جدة');
    return <FileCard lang="ar" dir="rtl">
        <ThemeCtx.Provider value={{ theme, setTheme, ready: themeSaved.ready }}>
        <DuaPrefsContext.Provider value={duas}>
        <EditCtx.Provider value={edit}>
        <TownCtx.Provider value={{custom: customTowns, setCustom: setCustomTowns, ready: townsSaved.ready, message: townsSaved.message, id: townId, setId: setTownId, directoryTown, setDirectoryTown, choiceReady: townSaved.ready, choiceMessage: townSaved.message}}>
        <AlarmCtx.Provider value={alarm}>
        <RadioCtx.Provider value={engine}>
        <ScheduleCtx.Provider value={playbackSchedule}>
        <PrayerRuntime engine={engine}>
        <div onPlayCapture={e=>{
            const m=e.target;if(!(m instanceof HTMLMediaElement)||m===engine.audio.current||m===engine.video.current||m.dataset.alertSound==='true')return;
            if(engine.playing||engine.status==='loading'||engine.status==='reconnecting')engine.stop();
            for(const other of e.currentTarget.querySelectorAll<HTMLMediaElement>('audio,video'))if(other!==m&&!other.paused&&other.dataset.alertSound!=='true')other.pause();
        }} className={desk ? 'yr-app yr-desk' : 'yr-app'} data-theme={theme.mode} data-accent={theme.accent} data-palette={theme.palette ?? 'elgamal'} data-fontscale={fontScale==='normal'?undefined:fontScale} data-glass={(theme.glass ?? 0) > 0 ? 'on' : undefined} style={{
            ...(theme.bg === 'custom' && theme.bgImage ? { backgroundImage: `url(${theme.bgImage})`, backgroundSize: 'cover', backgroundPosition: 'center' } :
               theme.bg && theme.bg !== 'theme' ? { backgroundImage: (bgChoices.find(b => b[0] === theme.bg) ?? bgChoices[0])[2] } : {}),
            ['--yr-dim' as string]: theme.dim ?? 0, ['--yr-glass' as string]: (theme.glass ?? 0) + 'px'}}>
            
            <LayoutTop />
            <video dir="ltr" ref={engine.video} controls playsInline preload="none" aria-label="مشغّل البث المباشر" hidden={!engine.showVideo || (path!=='/radio'&&path!=='/fm')} className="yr-live-video" {...engine.playerEvents<HTMLVideoElement>()} />
            {!onHome && path!=='/qibla' && <div className="yr-brand">
                <img className="yr-cover" src={banner} alt="رسم توضيحي لمصحف وهلال" />
                <div>
                    <h1 className="yr-brand-name">الجمل راديو</h1>
                    <div className="yr-brand-sub">راديو قرآن حي، مصحف وتفسير، أذكار، مواقيت وقبلة. من المتصفح مباشرة، بلا تنزيل.</div>
                </div>
            </div>}
            {!onHome && path!=='/qibla' && <div className="yr-toolbar">
                <FileButton variant="secondary" compact onClick={() => { if (themeSaved.ready) setTheme({ ...theme, mode: theme.mode === 'dark' ? 'light' : 'dark' }); }}>{theme.mode === 'dark' ? '☀️ نهاري' : '🌙 ليلي'}</FileButton>
                <FileButton variant="secondary" compact selected={edit} onClick={() => setEdit(!edit)}>{edit ? 'إنهاء تعديلات الجهاز' : 'تعديلات جهازي'}</FileButton>
            </div>}
            {edit && <p className="yr-copy">لإضافة قناة افتح الراديو. للحديث والملاحظات افتح اليومية. الحفظ على هذا المتصفح فقط، ولا يغيّر نسخة الزوار.</p>}
            <Island engine={engine} path={path}/>
            <nav className="file-nav yr-nav yr-bottom-nav yr-ref-nav" aria-label="أقسام الجمل راديو">{bottomTabs.map(([to,icon,n])=><NavLink end={to==='/'} to={to} key={to}><Icon name={icon}/><span>{n}</span></NavLink>)}</nav>
            {alarm.ring&&<div className="yr-alarm-ring" role="alert"><strong>⏰ {alarm.ring.label}</strong><FileButton onClick={()=>alarm.dismiss(false)}>إيقاف المنبه</FileButton><FileButton onClick={()=>alarm.dismiss(true)}>غفوة ٥ دقائق</FileButton></div>}
            <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/radio" element={<Radio />} />
                <Route path="/quran" element={<Quran />} />
                <Route path="/search" element={<SearchPage/>} />
                <Route path="/daily" element={<Daily />} />
                <Route path="/notebook" element={<Notebook/>} />
                <Route path="/times" element={<Times />} />
                <Route path="/qibla" element={<Qibla/>} />
                <Route path="/stories" element={<Stories />} />
                <Route path="/fm" element={<Radio key="fm" broadcastsOnly/>} />
                <Route path="/library" element={<LibraryHome/>} />
                <Route path="/worship" element={<WorshipHome/>} />
                <Route path="/duas" element={<DuaLibrary/>}/>
                <Route path="/zakat" element={<ZakatCalculator/>}/>
                <Route path="/fasting" element={<WorshipLog/>}/>
                <Route path="/mosques" element={<NearbyMosques/>}/>
                <Route path="/reciters" element={<Recitations/>} />
                <Route path="/audio-library" element={<AudioLibrary/>} />
                <Route path="/podcasts" element={<PodcastsPage/>} />
                <Route path="/seniors" element={<Seniors/>} />
                <Route path="/kids" element={<Kids/>} />
                <Route path="/kids-mushaf" element={<KidsMushaf/>} />
                <Route path="/ramadan" element={<Ramadan/>} />
                <Route path="/themes" element={<ThemeStudio/>} />
                <Route path="/books" element={<Library section="books"/>} />
                <Route path="/tawashih" element={<Library section="tawashih"/>} />
                <Route path="/lessons" element={<Library section="lessons"/>} />
                <Route path="/alarm" element={<AlarmPage />} />
                <Route path="/more" element={<More />} />
            </Routes>

            <Closing>راديو ومصحف وتفسير وأذكار ومواقيت وتقويم وقبلة · نسخة للمتصفح، بلا تنزيل.</Closing>
        </div>
        </PrayerRuntime>
        </ScheduleCtx.Provider>
        </RadioCtx.Provider>
        </AlarmCtx.Provider>
        </TownCtx.Provider>
        </EditCtx.Provider>
        </DuaPrefsContext.Provider>
        </ThemeCtx.Provider>
    </FileCard>;
                     }
