import type { Lang } from './i18n'

/** Data-use policy text. If its meaning changes, update CONSENT_VERSION too. */
export const policy: Record<Lang, [string, string][]> = {
  ar: [
    ['من يجمع البيانات؟', 'مشروع بحث أكاديمي (ماستر في الذكاء الاصطناعي وعلم البيانات) يبني مجموعة بيانات لتاشلحيت سوس.'],
    ['ماذا نجمع؟', 'التسجيل الصوتي والنص والترجمة والأسئلة والأجوبة التي ترسلها، والمنطقة أو اللهجة إذا ذكرتها، واختيارات موافقتك وتاريخها. نعطيك معرّفا مجهولا مثل P0042. لا نطلب الاسم ولا البريد ولا الهاتف. صوتك بحد ذاته قد يعرّف بك من يعرفك.'],
    ['ماذا يُحفظ على جهازك؟', 'رقم عشوائي يربط مساهماتك ببعضها، ورموز السحب الخاصة بك، واللغة التي اخترتها. لا نستعمل أدوات تتبع أو إعلانات. إذا شغّلت الفيديو في الصفحة الرئيسية، يتصل جهازك بيوتيوب وتسري عليه سياسته. لمنع الإساءة نحتفظ لمدة يوم تقريبا ببصمة مشفرة لعنوان الشبكة، لا بالعنوان نفسه. وقد تحتفظ شركات الاستضافة بسجلات تقنية خاصة بها.'],
    ['لماذا؟', 'للبحث في تقنيات اللغة: التعرف على الكلام، والإجابة عن الأسئلة، والترجمة. قد تُستعمل مساهمتك لتدريب نماذج.'],
    ['من يطلع عليها؟', 'مشرف المشروع ومن يعينه للمراجعة. الملفات الصوتية محفوظة في تخزين خاص غير متاح للعموم. تُستضاف البيانات لدى Supabase والموقع لدى Vercel.'],
    ['هل تُنشر؟', 'لا، إلا إذا وافقت على النشر بشكل منفصل. توليد الصوت الاصطناعي يحتاج أيضا إلى موافقة منفصلة. رفض أي منهما لا يمنعك من المساهمة.'],
    ['كيف أسحب مساهمتي؟', 'استعمل رقم السجل ورمز السحب في صفحة «سحب مساهمة». يُحذف النص فورا، ويخرج الصوت من مجموعة البيانات ثم يحذف المشرف ملفه. يبقى رقم السجل فقط. ما نُشر أو دُرّب عليه نموذج قبل السحب قد لا يمكن استرجاعه.'],
    ['القاصرون', 'من هو دون 18 سنة يحتاج إلى موافقة أحد والديه أو ولي أمره.'],
    ['أشخاص آخرون', 'لا تذكر أسماء كاملة أو أرقام هواتف أو تفاصيل خاصة بغيرك، ولا ترسل تسجيلا لشخص آخر دون موافقته.'],
  ],
  fr: [
    ['Qui recueille les données ?', 'Un projet de recherche universitaire (master en intelligence artificielle et science des données) qui construit un jeu de données pour le tachelhit du Souss.'],
    ['Que recueillons-nous ?', 'Les enregistrements, textes, traductions, questions et réponses que vous envoyez, la région ou le parler si vous l’indiquez, vos choix de consentement et leur date. Vous recevez un identifiant anonyme, par exemple P0042. Nous ne demandons ni nom, ni e-mail, ni téléphone. Votre voix peut toutefois être reconnue par vos proches.'],
    ['Que garde votre appareil ?', 'Un numéro aléatoire qui relie vos contributions, vos codes de retrait et la langue choisie. Aucun outil de suivi ni publicité. Si vous lancez la vidéo de la page d’accueil, votre appareil se connecte à YouTube, qui applique ses propres règles. Contre les abus, une empreinte chiffrée de l’adresse réseau est gardée environ un jour, et non l’adresse elle-même. Les hébergeurs peuvent tenir leurs propres journaux techniques.'],
    ['Pourquoi ?', 'Pour la recherche en technologies de la langue : reconnaissance de la parole, réponse aux questions, traduction. Votre contribution peut servir à entraîner des modèles.'],
    ['Qui y a accès ?', 'Le responsable du projet et les relecteurs qu’il désigne. Les fichiers audio sont dans un stockage privé. Les données sont hébergées chez Supabase et le site chez Vercel.'],
    ['Sont-elles publiées ?', 'Non, sauf si vous l’acceptez séparément. La synthèse vocale demande aussi un accord séparé. Refuser l’un ou l’autre ne vous empêche pas de contribuer.'],
    ['Comment retirer ma contribution ?', 'Utilisez le numéro et le code de retrait sur la page « Retirer une contribution ». Le texte est supprimé aussitôt, l’audio quitte le jeu de données puis l’équipe efface le fichier. Seul le numéro est conservé. Ce qui a déjà été publié ou utilisé pour entraîner un modèle ne pourra peut-être pas être récupéré.'],
    ['Mineurs', 'Les moins de 18 ans ont besoin de l’accord d’un parent ou tuteur.'],
    ['Autres personnes', 'Ne donnez pas de noms complets, de numéros ou de détails privés sur d’autres personnes, et n’envoyez pas l’enregistrement de quelqu’un sans son accord.'],
  ],
  en: [
    ['Who collects the data?', 'An academic research project (a master’s in artificial intelligence and data science) that is building a dataset for Souss Tachelhit.'],
    ['What do we collect?', 'The recordings, texts, translations, questions and answers you send, your region or dialect if you give it, and your consent choices with their date. You get an anonymous identifier such as P0042. We do not ask for a name, email or phone number. People who know you may still recognise your voice.'],
    ['What stays on your device?', 'A random number that links your contributions, your withdrawal codes and your chosen language. There are no tracking or advertising tools. If you play the video on the home page, your device connects to YouTube, whose own policy applies. To prevent abuse, a scrambled fingerprint of your network address is kept for about a day, not the address itself. The hosting companies may keep their own technical logs.'],
    ['Why?', 'For research in language technology: speech recognition, question answering and translation. Your contribution may be used to train models.'],
    ['Who can see it?', 'The project owner and reviewers they appoint. Audio files are kept in private storage. The data is hosted by Supabase and the website by Vercel.'],
    ['Is it published?', 'No, unless you separately agree. Voice synthesis also needs separate consent. Declining either does not stop you from contributing.'],
    ['How do I withdraw?', 'Use the record number and withdrawal code on the Withdraw page. The text is deleted at once; the audio leaves the dataset and the project team then erases the file. Only the record number is kept. Anything already published or used to train a model may not be recoverable.'],
    ['Minors', 'Anyone under 18 needs the agreement of a parent or guardian.'],
    ['Other people', 'Do not give full names, phone numbers or private details about others, and do not send someone’s recording without their consent.'],
  ],
}
