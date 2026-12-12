export type Channel = { id: string; name: string; detail: string; url: string; recording?: string; site?: string; hls?: boolean; audioUrl?: string; audioLabel?: string; route?: string; mirrors?: string[]; audioMirrors?: string[]; isRecording?: boolean };

const quranGo = (slug: string) => 'https://qurango.net/radio/' + slug;

export const channels: Channel[] = [
    { id: 'saudi', name: 'إذاعة القرآن الكريم', detail: 'البث المباشر من السعودية', url: 'https://live.kwikmotion.com/sbrksaquranradiolive/srpksaquranradio/playlist.m3u8', hls: true, audioUrl: 'https://stream.radiojar.com/0tpy1h0kxtzuv', site: 'https://aloula.sba.sa/live/quranradio' },
    { id: 'egypt', name: 'إذاعة القرآن الكريم من القاهرة', detail: 'البث المباشر من مصر', url: 'https://service.webvideocore.net/CL1olYogIrDWvwqiIKK7eCxOS4PStqG9DuEjAr2ZjZQtvS3d4y9r0cvRhvS17SGN/a_7a4vuubc6mo8.m3u8', hls: true, audioUrl: 'https://stream.radiojar.com/8s5u5tpdtwzuv', site: 'https://misrquran.gov.eg/' },
    { id: 'sunnah', name: 'السنة النبوية والحديث الشريف', detail: 'فيديو قناة السنة السعودية · إذاعة السنة صوتًا', url: 'https://cdn-globecast.akamaized.net/live/eds/saudi_sunnah/hls_roku/index.m3u8', hls: true, audioUrl: 'https://radiosunna.radioca.st/stream', audioLabel: 'صوت إذاعة السنة (بث مختلف)', site: 'https://makkahlive.org/radio/sunnah' },
    { id: 'afasy', name: 'مشاري العفاسي', detail: 'تلاوة مستمرة', url: quranGo('mishary_alafasi'), recording: 'https://cdn.mp3quran.net/audio/mishary-alafasy/r1/001.mp3' },
    { id: 'abdelbasit', name: 'عبد الباسط عبد الصمد', detail: 'تلاوة مستمرة', url: quranGo('abdulbasit_abdulsamad'), recording: 'https://cdn.mp3quran.net/audio/abdulbasit-abdulsamad/r3/001.mp3' },
    { id: 'sudais', name: 'عبد الرحمن السديس', detail: 'تلاوة مستمرة', url: quranGo('abdulrahman_alsudaes'), mirrors: ['https://backup.qurango.net/radio/abdulrahman_alsudaes'], recording: 'https://cdn.mp3quran.net/audio/abdulrahman-sudais/r1/001.mp3' },
    { id: 'shuraim', name: 'سعود الشريم', detail: 'تلاوة مستمرة', url: quranGo('saud_alshuraim'), recording: 'https://cdn.mp3quran.net/audio/saud-shuraim/r1/001.mp3' },
    { id: 'maher', name: 'ماهر المعيقلي', detail: 'تلاوة مستمرة', url: quranGo('maher'), recording: 'https://cdn.mp3quran.net/audio/maher-muaiqly/r3/001.mp3' },
    { id: 'minshawi', name: 'محمد صديق المنشاوي', detail: 'تلاوة مستمرة', url: quranGo('mohammed_siddiq_alminshawi'), recording: 'https://cdn.mp3quran.net/audio/muhammad-minshawi/r4/001.mp3' },
    { id: 'hussary', name: 'محمود خليل الحصري', detail: 'تلاوة مستمرة', url: quranGo('mahmoud_khalil_alhussary'), recording: 'https://cdn.mp3quran.net/audio/mahmoud-husary/r2/001.mp3' },
    { id: 'banna', name: 'محمود علي البنا', detail: 'تلاوة مستمرة', url: quranGo('mahmoud_ali__albanna'), recording: 'https://cdn.mp3quran.net/audio/mahmoud-banna/r2/001.mp3' },
    { id: 'ajmy', name: 'أحمد العجمي', detail: 'تلاوة مستمرة', url: quranGo('ahmad_alajmy'), recording: 'https://cdn.mp3quran.net/audio/ahmad-ajmi/r1/001.mp3' },
    { id: 'lohaidan', name: 'محمد اللحيدان', detail: 'تلاوة مستمرة', url: quranGo('mohammed_allohaidan'), recording: 'https://cdn.mp3quran.net/audio/muhammad-luhaidan/r1/001.mp3' },
    { id: 'dosari', name: 'ياسر الدوسري', detail: 'تلاوة مستمرة', url: quranGo('yasser_aldosari'), recording: 'https://cdn.mp3quran.net/audio/yasser-dosari/r1/001.mp3' },
    { id: 'shatri', name: 'أبو بكر الشاطري', detail: 'تلاوة مستمرة', url: quranGo('shaik_abu_bakr_al_shatri'), recording: 'https://cdn.mp3quran.net/audio/abubakr-shatri/r1/001.mp3' },
    { id: 'akhdar', name: 'إبراهيم الأخضر', detail: 'تلاوة مستمرة', url: quranGo('ibrahim_alakdar'), recording: 'https://cdn.mp3quran.net/audio/ibrahim-akhdar/r1/001.mp3' },
    { id: 'idrees', name: 'إدريس أبكر', detail: 'تلاوة مستمرة', url: quranGo('idrees_abkr'), mirrors: ['https://backup.qurango.net/radio/idrees_abkr'], recording: 'https://cdn.mp3quran.net/audio/idrees-abkar/r1/001.mp3' },
    { id: 'hudhaifi', name: 'علي الحذيفي', detail: 'تلاوة مستمرة', url: 'https://backup.qurango.net/radio/ali_alhuthaifi', recording: 'https://cdn.mp3quran.net/audio/ali-hudhaifi/r1/001.mp3' },
    { id: 'qatami', name: 'ناصر القطامي', detail: 'تلاوة مستمرة', url: 'https://backup.qurango.net/radio/nasser_alqatami', recording: 'https://cdn.mp3quran.net/audio/nasser-qatami/r1/001.mp3' },
    { id: 'tablawi', name: 'محمد الطبلاوي', detail: 'تلاوة مستمرة', url: 'https://backup.qurango.net/radio/mohammad_altablaway', recording: 'https://cdn.mp3quran.net/audio/muhammad-tablawi/r2/001.mp3' },
];

export const adhkar: { morning: { text: string; count: number }[]; evening: { text: string; count: number }[] } = {
    morning: [
        { text: 'آية الكرسي: «اللَّهُ لَا إِلَٰهَ إِلَّا هُوَ الْحَيُّ الْقَيُّومُ…»', count: 1 },
        { text: '«قُلْ هُوَ اللَّهُ أَحَدٌ» والمعوذتان', count: 3 },
        { text: '«أَصْبَحْنَا وَأَصْبَحَ الْمُلْكُ لِلَّهِ، وَالْحَمْدُ لِلَّهِ»', count: 1 },
        { text: 'سيد الاستغفار: «اللَّهُمَّ أَنْتَ رَبِّي لَا إِلَٰهَ إِلَّا أَنْتَ…»', count: 1 },
        { text: '«سُبْحَانَ اللَّهِ وَبِحَمْدِهِ»', count: 100 },
    ],
    evening: [
        { text: 'آية الكرسي: «اللَّهُ لَا إِلَٰهَ إِلَّا هُوَ الْحَيُّ الْقَيُّومُ…»', count: 1 },
        { text: '«قُلْ هُوَ اللَّهُ أَحَدٌ» والمعوذتان', count: 3 },
        { text: '«أَمْسَيْنَا وَأَمْسَى الْمُلْكُ لِلَّهِ، وَالْحَمْدُ لِلَّهِ»', count: 1 },
        { text: '«أَعُوذُ بِكَلِمَاتِ اللَّهِ التَّامَّاتِ مِنْ شَرِّ مَا خَلَقَ»', count: 3 },
        { text: '«سُبْحَانَ اللَّهِ وَبِحَمْدِهِ»', count: 100 },
    ],
};
