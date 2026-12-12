import React from 'react';

const archive='https://prayertime.live/adhan';
const aladhan='https://aladhan.com/download-adhans';
const recording=(id:string,place:string,name:string,file:string,source=archive)=>({id,place,name,url:file.startsWith('https:')?file:`https://prayertime.live/audio/adhan/${file}.mp3`,source});
export const adhanVoices=[
 recording('makkah','makkah','علي بن أحمد ملا','093-ali-ibn-ahmad-mala-1','https://audio.islamweb.net/audio/info/1'),
 recording('makkah-assem','makkah','عاصم بخاري','101-assem-bukhrare'),
 recording('madinah','madinah','المسجد النبوي · التسجيل الأول','031-adhan-al-haram-al-madani-1'),
 recording('madinah-2','madinah','المسجد النبوي · التسجيل الثاني','032-adhan-al-haram-al-madani-2'),
 recording('egypt','egypt','محمد رفعت','186-muhammad-refaat'),
 recording('egypt-cairo','egypt','محمود الطوخي · مسجد الرفاعي','149-mahmud-al-tawakh-2','https://audio.islamweb.net/audio/info/285050'),
 recording('aqsa','aqsa','ناجي قزاز','191-najee-qazaz','https://audio.islamweb.net/audio/info/7'),
 recording('aqsa-nur','aqsa','نور الدين حمزة المغربي','201-nurdin-hamza-al-maghriby'),
 recording('syria','damascus','أذان من سوريا · المؤذن غير مذكور','058-adhan-syria'),
 recording('nafees','other','أحمد النفيس','https://cdn.aladhan.com/audio/adhans/a1.mp3',aladhan),
 recording('ozcan','other','مصطفى أوزجان','https://cdn.aladhan.com/audio/adhans/a2.mp3',aladhan),
 recording('alafasy','other','مشاري راشد العفاسي','https://cdn.aladhan.com/audio/adhans/a4.mp3',aladhan),
];
export const adhanSounds=Object.fromEntries(adhanVoices.map(v=>[v.id,v.url]));
export const adhanPlaces=[['makkah','مكة المكرمة','المسجد الحرام'],['madinah','المدينة المنورة','المسجد النبوي'],['egypt','مصر','مسجد محمد علي · القاهرة'],['aqsa','الأقصى','الجامع القبلي · القدس'],['damascus','دمشق','الجامع الأموي']] as const;
export function AdhanOptions(){return <>{[...adhanPlaces.map(p=>[p[0],p[1]]),['other','أصوات أخرى']].map(([id,label])=><optgroup key={id} label={label}>{adhanVoices.filter(v=>v.place===id).map(v=><option key={v.id} value={v.id}>{v.name}</option>)}</optgroup>)}</>;}
export function AdhanArtwork({id}:{id:string}){
 const tower=(x:number,y:number=20)=><path d={`M${x-5} 98V${y+12}h-2v-4h3V${y+4}l4-7 4 7v4h3v4h-2v${86-y}z`} fill="#bac9ad"/>;
 const dome=(x:number,y:number,wide:number,color:string)=><><path d={`M${x-wide} 95V${y+22}Q${x-wide-1} ${y+9} ${x} ${y}Q${x+wide+1} ${y+9} ${x+wide} ${y+22}V95Z`} fill={color}/><path d={`M${x} ${y+2}v-10m0 0a3 3 0 1 0 3-1`} fill="none" stroke="#eed78b" strokeWidth="1.4"/></>;
 const arches=<g fill="#183b3a">{[54,70,86,102,118,134,150].map(x=><path key={x} d={`M${x} 92V81q4-9 8 0v11z`}/>)}</g>;
 return <svg className="yr-adhan-art" aria-hidden="true" viewBox="0 0 220 110" preserveAspectRatio="xMidYMid slice"><rect width="220" height="110" fill={id==='egypt'?'#294745':id==='aqsa'?'#263e40':id==='damascus'?'#274640':'#143c3d'}/><circle cx="171" cy="28" r="16" fill="#c3a35f" opacity=".26"/><path d="M0 76L36 54l34 12 32-16 34 20 34-13 50 18v35H0" fill="#46645b" opacity=".55"/><path d="M0 96h220v14H0z" fill="#102f31"/>
 {id==='makkah'?<>{tower(30,29)}{tower(188,22)}<path d="M37 75h143v21H37z" fill="#aaad91"/>{arches}<path d="M78 59l39-9 27 13v30l-27 10-39-13z" fill="#111e24"/><path d="M78 59l39-9 27 13-28 10z" fill="#34423d"/><path d="M78 71l39 12 27-10v5l-27 10-39-12z" fill="#d8b851"/><path d="M117 84v19" stroke="#45423a"/></>:id==='madinah'?<>{[34,63,162,191].map((x,i)=><React.Fragment key={x}>{tower(x,20+i%2*8)}</React.Fragment>)}{dome(136,40,21,'#497e4f')}<path d="M40 72h139v25H40z" fill="#d0c9a1"/>{arches}</>:id==='egypt'?<>{tower(49,20)}{tower(168,18)}{dome(110,28,27,'#9cb3a6')}{dome(80,53,19,'#b0bb9e')}{dome(142,53,19,'#b0bb9e')}<path d="M49 73h120v24H49z" fill="#c6c297"/>{arches}</>:id==='aqsa'?<>{dome(110,34,24,'#72898a')}<path d="M43 68h134v29H43zM87 63l23-13 23 13v12H87z" fill="#c4b792"/>{arches}<path d="M45 74h129" stroke="#9b8d6d" strokeWidth="2"/></>:<>{tower(52,25)}{tower(173,33)}{dome(110,39,19,'#829d83')}<path d="M46 69h130v29H46zM80 67l30-15 30 15v11H80z" fill="#c2bc90"/>{arches}<path d="M78 70h64" stroke="#e0c66c" strokeWidth="3"/></>}
 </svg>;
}
