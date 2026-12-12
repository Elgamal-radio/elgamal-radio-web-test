import React,{useEffect,useState} from 'react';
import {Caption,FileButton,TextLink,useLocalState} from './ui';
import {Channel} from './radio';
export type DirStation={stationuuid:string;name:string;url_resolved:string;country:string;countrycode:string;tags:string;bitrate:number;codec:string;favicon:string;votes:number};
const countries:[string,string][]=[['','كل الدول'],['EG','مصر'],['SA','السعودية'],['AE','الإمارات'],['KW','الكويت'],['JO','الأردن'],['LB','لبنان'],['QA','قطر'],['DZ','الجزائر'],['MA','المغرب'],['IQ','العراق'],['PS','فلسطين'],['SY','سوريا'],['YE','اليمن'],['SD','السودان'],['LY','ليبيا'],['TN','تونس'],['BH','البحرين'],['OM','عُمان']];
const tags:[string,string][]=[['','كل الأقسام'],['quran','قرآن'],['nasheed','إنشاد وتواشيح'],['islamic','إذاعات إسلامية'],['religion','دينية'],['muslim','مسلم'],['tafsir','تفسير']];
const bannedTags=['music','pop','dance','rock','rap','hiphop','hip hop','jazz','latin','reggae','techno','house','hits','top40','top 40','80s','90s','70s','disco','club','love','romantic','charts','rnb','r&b','soul','funk','metal','country','blues','electro','edm','song','songs','chanson','اغاني','أغاني','طرب','مزيكا'];
const religiousTags=['quran','islam','nasheed','religion','muslim','tafsir','hadith','religious'];
const religiousNames=['قرآن','القرآن','إسلام','الإسلام','توحيد','سنة','حديث','تفسير','أذكار','اذكار','رقية','دعاء','نبوي','ترتيل','مسجد','فتاوى','ديني','دينية','أناشيد','اناشيد','quran','islam','nasheed','tarteel'];
const keepReligious=(x:DirStation)=>{
 const t=x.tags.toLowerCase().split(',').map(v=>v.trim());
 if(bannedTags.some(b=>t.includes(b))||bannedTags.some(b=>x.name.toLowerCase().includes(b)))return false;
 return religiousTags.some(b=>t.includes(b))||religiousNames.some(b=>x.name.toLowerCase().includes(b.toLowerCase()));
};
const hosts=['de1.api.radio-browser.info','fr1.api.radio-browser.info','de2.api.radio-browser.info'];
const fmt=(n:number)=>new Intl.NumberFormat('ar-SA').format(n);
export function StationDirectory({onPlay,onPin}:{onPlay:(ch:Channel)=>void;onPin:(ch:Channel)=>string}){
 const [query,setQuery]=useState('');const [country,setCountry]=useState('EG');const [tag,setTag]=useState('');const [items,setItems]=useState<DirStation[]|null>(null);const [skipped,setSkipped]=useState(0);const [error,setError]=useState('');const [loading,setLoading]=useState(false);const [msg,setMsg]=useState('');const [seq,setSeq]=useState(0);
 useEffect(()=>{
  const a=new AbortController();const t=window.setTimeout(async()=>{
   setLoading(true);setError('');setMsg('');
   const params=new URLSearchParams({order:'votes',reverse:'true',limit:'40',hidebroken:'true'});if(country)params.set('countrycode',country);if(tag)params.set('tag',tag);if(query.trim())params.set('name',query.trim());
   for(const h of hosts){try{const r=await fetch(`https://${h}/json/stations/search?${params}`,{signal:a.signal});if(!r.ok)continue;const j=await r.json() as DirStation[];const clean=j.filter(keepReligious);const ok=clean.filter(x=>x.url_resolved.startsWith('https://'));setItems(ok);setSkipped(clean.length-ok.length);setLoading(false);return;}catch(e){if(a.signal.aborted)return;}}
   if(!a.signal.aborted){setItems([]);setError('تعذر تحميل الدليل الآن. حاول مرة أخرى.');setLoading(false);}
  },350);
  return()=>{clearTimeout(t);a.abort();};
 },[query,country,tag,seq]);
 function play(x:DirStation){onPlay({id:'dir-'+x.stationuuid,name:x.name,url:x.url_resolved,detail:'دليل المحطات'});}
 function pin(x:DirStation){setMsg(onPin({id:'u'+Date.now().toString(36),name:x.name,url:x.url_resolved,detail:'من دليل المحطات'}));}
 return <section className="yr-card" aria-label="دليل المحطات المباشر">
  <h2 className="yr-site-heading">🌍 دليل المحطات المباشر</h2>
  <p className="yr-copy">ابحث في إذاعات القرآن والإذاعات الدينية والإنشاد وشغّلها داخل التطبيق. الدليل للمحتوى الديني فقط ويستبعد قنوات الأغاني.، وثبّت أي قناة في محطاتي. من دليل <TextLink href="https://www.radio-browser.info">radio-browser.info</TextLink> العام.</p>
  <div className="yr-actions" role="group" aria-label="الدول">{countries.map(([c,n])=><FileButton key={c} compact selected={country===c} onClick={()=>setCountry(c)}>{n}</FileButton>)}</div>
  <div className="yr-actions" role="group" aria-label="الأقسام">{tags.map(([t,n])=><FileButton key={t} compact selected={tag===t} onClick={()=>setTag(t)}>{n}</FileButton>)}</div>
  <label className="yr-story-label">ابحث باسم القناة (مثال: القرآن، نداء الإسلام، إذاعة السنة)<input type="search" value={query} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')setSeq(s=>s+1);}} aria-label="ابحث باسم القناة"/></label>
  <div className="yr-actions"><FileButton variant="primary" onClick={()=>setSeq(s=>s+1)}>بحث مباشر</FileButton></div>
  {loading&&<p role="status" className="yr-copy">جارٍ تحميل القنوات…</p>}
  {error&&<p role="status" className="yr-copy">{error} <FileButton compact onClick={()=>setSeq(s=>s+1)}>حاول مرة أخرى</FileButton></p>}
  {msg&&<p role="status" className="yr-copy">{msg}</p>}
  {items&&!loading&&<><p className="yr-copy">{items.length?fmt(items.length)+' قناة تشتغل داخل التطبيق.':'لا توجد قنوات مطابقة.'}{skipped>0?` استُبعد ${fmt(skipped)} لأن بثّها غير مشفّر.`:''}</p>
  <div className="yr-dir-grid">{items.map(x=><article key={x.stationuuid} className="yr-dir-tile">
   {x.favicon?<img className="yr-dir-icon" src={x.favicon} alt="" loading="lazy" onError={e=>{e.currentTarget.style.display='none';}}/>:<span className="yr-dir-icon yr-dir-letter" aria-hidden="true">📻</span>}
   <strong>{x.name}</strong><small>{x.country} · {x.codec}{x.bitrate?' '+fmt(x.bitrate)+'kbps':''}</small>
   <div className="yr-actions"><FileButton compact variant="primary" onClick={()=>play(x)}>تشغيل</FileButton><FileButton compact onClick={()=>pin(x)}>📌 محطاتي</FileButton></div>
  </article>)}</div></>}
 </section>;
}
