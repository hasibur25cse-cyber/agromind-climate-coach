import type { RiskType } from '@agromind/shared';

/**
 * Crop pest & weather-risk awareness dataset (Round 2, Phase B2 — point 9).
 *
 * For each crop in the app catalog (plus brinjal, chilli and jute, which the
 * market/planning features also reference): the well-established major pests
 * and diseases seen in Bangladesh and the crop age / growth-stage window in
 * which each typically attacks, plus the crop's weather-related risks mapped
 * to the app's four risk types (heat, heavy_rain, drought, cold_wave).
 *
 * This is risk AWARENESS only — scouting windows and what to watch for.
 * It deliberately contains NO pesticide names or doses; control decisions
 * belong with the local agriculture officer after field inspection.
 *
 * Content follows standard Bangladesh crop-protection references (DAE plant
 * protection guidance, BRRI rice knowledge, BARI crop guides) as commonly
 * published for field extension use.
 */

export interface PestRiskEntry {
  name: string;
  nameBn: string;
  /** Crop age / growth-stage window when attack is typical (English). */
  window: string;
  /** Same window in Bangla. */
  windowBn: string;
  note: string;
  noteBn: string;
}

export interface CropWeatherRisk {
  type: RiskType;
  note: string;
  noteBn: string;
}

export interface CropPestProfile {
  /** Catalog crop key (server/src/data/crops.ts) or extra planning key. */
  crop: string;
  pests: PestRiskEntry[];
  weatherRisks: CropWeatherRisk[];
}

export const PEST_RISK_SOURCE = {
  name: 'Compiled crop-protection awareness reference (DAE / BRRI / BARI field guidance)',
  note: 'Awareness only — no pesticide doses. Confirm control measures with the local agriculture officer.',
};

export const CROP_PEST_PROFILES: CropPestProfile[] = [
  {
    crop: 'rice',
    pests: [
      {
        name: 'Stem borer',
        nameBn: 'মাজরা পোকা',
        window: 'Tillering to panicle initiation (about 20–50 days after transplanting)',
        windowBn: 'কুশি ছাড়া থেকে থোড় আসা পর্যন্ত (রোপণের প্রায় ২০–৫০ দিন)',
        note: 'Look for dead hearts in young crops and white heads near harvest.',
        noteBn: 'কম বয়সী ধানে মরা কুশি (ডেড হার্ট) আর ফসল পাকার সময় সাদা শীষ খেয়াল করুন।',
      },
      {
        name: 'Brown planthopper',
        nameBn: 'বাদামি গাছফড়িং',
        window: 'Tillering to panicle initiation; worst in humid, late-season crops',
        windowBn: 'কুশি ছাড়া থেকে থোড় আসা পর্যন্ত; আর্দ্র ও দেরি মৌসুমের ফসলে বেশি',
        note: 'Clusters at the base of tillers; patches of the field dry out in circles (hopper burn).',
        noteBn: 'কুশির গোড়ায় জড়ো হয়; মাঠের জায়গায় জায়গায় গোল করে শুকিয়ে যায় (হপার বার্ন)।',
      },
      {
        name: 'Leaf folder',
        nameBn: 'পাতা মোড়া পোকা',
        window: 'Tillering stage',
        windowBn: 'কুশি ছাড়ার ধাপে',
        note: 'Leaves fold lengthwise with white scraping marks inside the fold.',
        noteBn: 'পাতা লম্বালম্বি ভাঁজ হয়ে থাকে, ভাঁজের ভেতরে সাদা আঁচড়ের দাগ দেখা যায়।',
      },
      {
        name: 'Blast',
        nameBn: 'ব্লাস্ট রোগ',
        window: 'Seedling/nursery stage and again at panicle emergence (neck blast)',
        windowBn: 'চারা/বীজতলা ধাপে এবং আবার থোড় বের হওয়ার সময় (গলা ব্লাস্ট)',
        note: 'Spindle-shaped spots on leaves; infected panicle necks turn black and break.',
        noteBn: 'পাতায় চোখের মতো লম্বা দাগ; থোড়ের গলা কালো হয়ে ভেঙে যায়।',
      },
      {
        name: 'Bacterial leaf blight',
        nameBn: 'ব্যাকটেরিয়াজনিত পাতা ঝলসা রোগ',
        window: 'Tillering to heading, especially after storms or flooding',
        windowBn: 'কুশি ছাড়া থেকে শীষ বের হওয়া পর্যন্ত, বিশেষ করে ঝড় বা প্লাবনের পরে',
        note: 'Leaf tips and margins turn yellow-white and dry downward after windy, wet weather.',
        noteBn: 'ঝোড়ো ও ভেজা আবহাওয়ার পর পাতার ডগা ও কিনারা হলুদ-সাদা হয়ে নিচের দিকে শুকায়।',
      },
      {
        name: 'Sheath blight',
        nameBn: 'খোলা পচা রোগ',
        window: 'From mid-tillering onward in dense, humid canopies',
        windowBn: 'মাঝামাঝি কুশি ধাপ থেকে, ঘন ও আর্দ্র ফসলে',
        note: 'Oval grey-green patches on the leaf sheath near the water line, spreading upward.',
        noteBn: 'পানির লাইনের কাছে পাতার খোলে ডিম্বাকৃতি ধূসর-সবুজ দাগ, ধীরে ধীরে উপরে ওঠে।',
      },
    ],
    weatherRisks: [
      {
        type: 'heavy_rain',
        note: 'Young crops can be submerged; heavy rain and wind near ripening cause lodging, and wet weather spreads bacterial leaf blight.',
        noteBn: 'কম বয়সী ফসল ডুবে যেতে পারে; পাকার সময় ভারী বৃষ্টি ও বাতাসে ফসল হেলে পড়ে, আর ভেজা আবহাওয়ায় পাতা ঝলসা রোগ ছড়ায়।',
      },
      {
        type: 'drought',
        note: 'Flowering is the most drought-sensitive stage — dry spells then can leave many grains empty.',
        noteBn: 'ফুল ফোটার ধাপ খরায় সবচেয়ে সংবেদনশীল — তখন শুষ্ক থাকলে অনেক ধান চিটা হয়ে যায়।',
      },
      {
        type: 'heat',
        note: 'Temperatures above about 35°C at flowering cause spikelet sterility (empty grains).',
        noteBn: 'ফুল ফোটার সময় তাপমাত্রা প্রায় ৩৫°সে.-এর বেশি হলে ধান চিটা হয়।',
      },
      {
        type: 'cold_wave',
        note: 'Boro seedlings in December–January can suffer cold injury — yellowing and stunted growth in the nursery.',
        noteBn: 'ডিসেম্বর–জানুয়ারিতে বোরো চারা ঠান্ডায় ক্ষতিগ্রস্ত হতে পারে — বীজতলায় হলুদ হয়ে বাড়ে না।',
      },
    ],
  },
  {
    crop: 'wheat',
    pests: [
      {
        name: 'Leaf rust (brown rust)',
        nameBn: 'পাতার মরিচা রোগ',
        window: 'Heading to grain filling (usually February)',
        windowBn: 'শীষ বের হওয়া থেকে দানা ভরা পর্যন্ত (সাধারণত ফেব্রুয়ারি)',
        note: 'Orange-brown powdery pustules on leaves; favoured by cool, humid, foggy weather.',
        noteBn: 'পাতায় কমলা-বাদামি গুঁড়োর মতো ফোস্কা; ঠান্ডা, আর্দ্র ও কুয়াশাচ্ছন্ন আবহাওয়ায় বাড়ে।',
      },
      {
        name: 'Aphid',
        nameBn: 'জাব পোকা',
        window: 'Tillering to heading',
        windowBn: 'কুশি ছাড়া থেকে শীষ বের হওয়া পর্যন্ত',
        note: 'Colonies on leaves and ears suck sap and leave sticky honeydew.',
        noteBn: 'পাতা ও শীষে দল বেঁধে রস চোষে, আঠালো মধুকণা ফেলে।',
      },
      {
        name: 'Bipolaris leaf blight',
        nameBn: 'পাতা ঝলসা রোগ',
        window: 'From heading onward in warm, humid weather',
        windowBn: 'শীষ বের হওয়ার পর থেকে, গরম ও আর্দ্র আবহাওয়ায়',
        note: 'Dark brown oval spots that merge and dry out the flag leaf, shrinking grains.',
        noteBn: 'গাঢ় বাদামি ডিম্বাকৃতি দাগ মিলে গিয়ে পতাকা পাতা শুকিয়ে দেয়, দানা চুপসে যায়।',
      },
    ],
    weatherRisks: [
      {
        type: 'heat',
        note: 'Terminal heat during grain filling (March) is the biggest wheat risk in Bangladesh — grains shrivel and yield falls.',
        noteBn: 'দানা ভরার সময় (মার্চ) শেষের দিকের তাপদাহ গমের সবচেয়ে বড় ঝুঁকি — দানা চুপসে ফলন কমে।',
      },
      {
        type: 'heavy_rain',
        note: 'Waterlogging around crown-root initiation (about 20 days after sowing) damages the crop stand.',
        noteBn: 'বপনের প্রায় ২০ দিনে শিকড় গজানোর সময় জলাবদ্ধতা ফসলের গোছ নষ্ট করে।',
      },
      {
        type: 'drought',
        note: 'Dry soil at crown-root initiation and flowering reduces tiller and grain numbers.',
        noteBn: 'শিকড় গজানো ও ফুল ফোটার সময় মাটি শুষ্ক থাকলে কুশি ও দানার সংখ্যা কমে।',
      },
      {
        type: 'cold_wave',
        note: 'Wheat tolerates cool weather well; only severe frost at flowering is a concern.',
        noteBn: 'গম ঠান্ডা আবহাওয়া ভালোই সহ্য করে; শুধু ফুল ফোটার সময় তীব্র তুষারপাত উদ্বেগের।',
      },
    ],
  },
  {
    crop: 'maize',
    pests: [
      {
        name: 'Fall armyworm',
        nameBn: 'ফল আর্মিওয়ার্ম',
        window: 'Early vegetative stage (about 7–40 days after emergence), in the whorl',
        windowBn: 'শুরুর বাড়ন্ত ধাপে (চারা গজানোর প্রায় ৭–৪০ দিন), পাতার ভাঁজে (হোর্লে)',
        note: 'Ragged holes and sawdust-like droppings in the whorl; check young plants every few days.',
        noteBn: 'ভাঁজে ছেঁড়া গর্ত ও করাতগুঁড়োর মতো মল; ছোট গাছ কয়েক দিন পরপর দেখুন।',
      },
      {
        name: 'Aphid',
        nameBn: 'জাব পোকা',
        window: 'Tasseling to cob formation',
        windowBn: 'মোচা বের হওয়া থেকে ছড়ি গঠন পর্যন্ত',
        note: 'Dense colonies on tassels and upper leaves; sticky leaves and black sooty mould.',
        noteBn: 'মোচা ও উপরের পাতায় ঘন দল; আঠালো পাতা ও কালো ছত্রাকের আস্তরণ।',
      },
      {
        name: 'Turcicum leaf blight',
        nameBn: 'পাতা ঝলসা রোগ',
        window: 'Mid-vegetative stage onward in humid weather',
        windowBn: 'মাঝামাঝি বাড়ন্ত ধাপ থেকে, আর্দ্র আবহাওয়ায়',
        note: 'Long grey-green spindle spots on lower leaves that spread upward and dry the leaf.',
        noteBn: 'নিচের পাতায় লম্বা ধূসর-সবুজ দাগ উপরে ছড়িয়ে পাতা শুকিয়ে দেয়।',
      },
    ],
    weatherRisks: [
      {
        type: 'drought',
        note: 'Flowering (silking) is the most sensitive stage — drought then causes poor cob filling and missing grains.',
        noteBn: 'ফুল ফোটা (রেশম বের হওয়া) সবচেয়ে সংবেদনশীল ধাপ — তখন খরা হলে ছড়ি ভরে না, দানা ফাঁকা থাকে।',
      },
      {
        type: 'heavy_rain',
        note: 'Seedlings are easily damaged by waterlogging in the first few weeks.',
        noteBn: 'প্রথম কয়েক সপ্তাহে জলাবদ্ধতায় চারা সহজে নষ্ট হয়।',
      },
      {
        type: 'heat',
        note: 'High temperature at flowering dries pollen and reduces grain set.',
        noteBn: 'ফুল ফোটার সময় অতিরিক্ত তাপে পরাগ শুকিয়ে দানা ধরা কমে যায়।',
      },
      {
        type: 'cold_wave',
        note: 'Rabi maize germinates slowly in cold spells, giving an uneven stand.',
        noteBn: 'রবি ভুট্টা ঠান্ডায় ধীরে গজায়, ফলে গাছের গোছ অসমান হয়।',
      },
    ],
  },
  {
    crop: 'lentil',
    pests: [
      {
        name: 'Aphid',
        nameBn: 'জাব পোকা',
        window: 'Vegetative stage through flowering',
        windowBn: 'বাড়ন্ত ধাপ থেকে ফুল ফোটা পর্যন্ত',
        note: 'Colonies on shoot tips and young pods; heavy attack dries flowers and young pods.',
        noteBn: 'ডগা ও কচি ফলে দল বাঁধে; বেশি হলে ফুল ও কচি ফল শুকিয়ে যায়।',
      },
      {
        name: 'Pod borer',
        nameBn: 'ফল ছিদ্রকারী পোকা',
        window: 'Flowering to pod filling',
        windowBn: 'ফুল ফোটা থেকে ফল ভরা পর্যন্ত',
        note: 'Caterpillars bore into pods and eat the seeds inside.',
        noteBn: 'শুঁয়োপোকা ফল ছিদ্র করে ভেতরের বীজ খায়।',
      },
      {
        name: 'Stemphylium blight',
        nameBn: 'স্টেমফাইলিয়াম ব্লাইট',
        window: 'From flowering onward, worst in foggy, humid weather',
        windowBn: 'ফুল ফোটা থেকে, কুয়াশাচ্ছন্ন ও আর্দ্র আবহাওয়ায় বেশি',
        note: 'Small brown spots spread fast and can defoliate the whole field within days.',
        noteBn: 'ছোট বাদামি দাগ দ্রুত ছড়িয়ে কয়েক দিনে পুরো ক্ষেতের পাতা ঝরিয়ে দিতে পারে।',
      },
      {
        name: 'Rust',
        nameBn: 'মরিচা রোগ',
        window: 'Pod-filling stage',
        windowBn: 'ফল ভরার ধাপে',
        note: 'Rusty brown pustules on leaves and pods late in the season.',
        noteBn: 'মৌসুমের শেষদিকে পাতা ও ফলে মরিচা-বাদামি ফোস্কা।',
      },
    ],
    weatherRisks: [
      {
        type: 'heavy_rain',
        note: 'Lentil is very sensitive to waterlogging — even short flooding can kill plants.',
        noteBn: 'মসুর জলাবদ্ধতায় খুবই সংবেদনশীল — অল্প সময়ের প্লাবনেও গাছ মরে যেতে পারে।',
      },
      {
        type: 'cold_wave',
        note: 'Foggy cold spells favour Stemphylium blight; frost can damage flowers.',
        noteBn: 'কুয়াশাচ্ছন্ন ঠান্ডায় স্টেমফাইলিয়াম ব্লাইট বাড়ে; তুষারপাতে ফুল নষ্ট হতে পারে।',
      },
      {
        type: 'drought',
        note: 'Drought at flowering and pod filling cuts pod numbers and seed size.',
        noteBn: 'ফুল ফোটা ও ফল ভরার সময় খরা হলে ফলের সংখ্যা ও বীজের আকার কমে।',
      },
      {
        type: 'heat',
        note: 'Late-season heat during pod filling forces early maturity and small seeds.',
        noteBn: 'মৌসুমের শেষে তাপদাহে ফল আগেই পেকে যায়, বীজ ছোট হয়।',
      },
    ],
  },
  {
    crop: 'mungbean',
    pests: [
      {
        name: 'Yellow mosaic virus',
        nameBn: 'হলুদ মোজাইক ভাইরাস',
        window: 'Early vegetative stage onward (spread by whitefly); early infection is the most damaging',
        windowBn: 'শুরুর বাড়ন্ত ধাপ থেকে (সাদা মাছি ছড়ায়); কম বয়সে আক্রমণ সবচেয়ে ক্ষতিকর',
        note: 'Bright yellow patches spread across leaves; infected young plants stay stunted and bear few pods.',
        noteBn: 'পাতায় উজ্জ্বল হলুদ ছোপ ছড়িয়ে পড়ে; কম বয়সে আক্রান্ত গাছ বামন থাকে, ফল ধরে কম।',
      },
      {
        name: 'Thrips',
        nameBn: 'থ্রিপস',
        window: 'Flowering stage',
        windowBn: 'ফুল ফোটার ধাপে',
        note: 'Tiny insects in flowers cause heavy flower drop and poor pod set.',
        noteBn: 'ফুলের ভেতরে ক্ষুদ্র পোকা; ফুল ঝরে যায়, ফল ধরে কম।',
      },
      {
        name: 'Pod borer',
        nameBn: 'ফল ছিদ্রকারী পোকা',
        window: 'Flowering to pod filling',
        windowBn: 'ফুল ফোটা থেকে ফল ভরা পর্যন্ত',
        note: 'Caterpillars feed on flowers, then bore into pods and eat the seeds.',
        noteBn: 'শুঁয়োপোকা ফুল খায়, তারপর ফল ছিদ্র করে বীজ খায়।',
      },
      {
        name: 'Cercospora leaf spot',
        nameBn: 'পাতা দাগ রোগ',
        window: 'Pod-filling stage in humid weather',
        windowBn: 'ফল ভরার ধাপে, আর্দ্র আবহাওয়ায়',
        note: 'Circular brown spots with grey centres on leaves, reducing pod filling.',
        noteBn: 'পাতায় ধূসর কেন্দ্রবিশিষ্ট গোল বাদামি দাগ; ফল ভরা কমে যায়।',
      },
    ],
    weatherRisks: [
      {
        type: 'heavy_rain',
        note: 'Waterlogging and heavy rain at flowering cause flower drop and root damage.',
        noteBn: 'জলাবদ্ধতা ও ফুল ফোটার সময় ভারী বৃষ্টিতে ফুল ঝরে, শিকড় নষ্ট হয়।',
      },
      {
        type: 'drought',
        note: 'Drought at flowering reduces pod set; a dry spell at pod filling shrinks seeds.',
        noteBn: 'ফুল ফোটার সময় খরা হলে ফল ধরে কম; ফল ভরার সময় শুষ্ক থাকলে বীজ ছোট হয়।',
      },
      {
        type: 'heat',
        note: 'High temperature at flowering increases flower shedding.',
        noteBn: 'ফুল ফোটার সময় অতিরিক্ত তাপে ফুল ঝরা বেড়ে যায়।',
      },
      {
        type: 'cold_wave',
        note: 'Mungbean is a warm-season crop; cold spells slow germination and early growth.',
        noteBn: 'মুগ গরম মৌসুমের ফসল; ঠান্ডায় গজানো ও শুরুর বাড় ধীর হয়।',
      },
    ],
  },
  {
    crop: 'potato',
    pests: [
      {
        name: 'Late blight',
        nameBn: 'নাবি ধসা রোগ',
        window: 'About 30–45 days after planting, in cool (10–20°C), humid or foggy weather',
        windowBn: 'রোপণের প্রায় ৩০–৪৫ দিনে, ঠান্ডা (১০–২০°সে.) ও আর্দ্র বা কুয়াশাচ্ছন্ন আবহাওয়ায়',
        note: 'Water-soaked leaf patches turn brown with white mildew underneath; can destroy a field within a week.',
        noteBn: 'পাতায় পানিভেজা দাগ বাদামি হয়, নিচে সাদা ছত্রাক; এক সপ্তাহে পুরো ক্ষেত নষ্ট হতে পারে।',
      },
      {
        name: 'Aphid',
        nameBn: 'জাব পোকা',
        window: 'From about 25 days after planting through the season',
        windowBn: 'রোপণের প্রায় ২৫ দিন থেকে মৌসুমজুড়ে',
        note: 'Sucks sap and, more importantly, spreads virus diseases that weaken the crop.',
        noteBn: 'রস চোষে এবং তার চেয়েও বড় কথা — ভাইরাস রোগ ছড়িয়ে ফসল দুর্বল করে।',
      },
      {
        name: 'Cutworm',
        nameBn: 'কাটুই পোকা',
        window: 'Emergence to about 20 days after planting',
        windowBn: 'চারা গজানো থেকে রোপণের প্রায় ২০ দিন পর্যন্ত',
        note: 'Caterpillars hide in soil by day and cut young stems at ground level at night.',
        noteBn: 'শুঁয়োপোকা দিনে মাটিতে লুকিয়ে রাতে কচি কাণ্ড গোড়া থেকে কেটে দেয়।',
      },
      {
        name: 'Early blight',
        nameBn: 'আগাম ধসা রোগ',
        window: 'About 40 days after planting onward',
        windowBn: 'রোপণের প্রায় ৪০ দিন থেকে',
        note: 'Concentric ring spots on older leaves, gradually drying them.',
        noteBn: 'পুরনো পাতায় বলয় আকৃতির দাগ, ধীরে ধীরে পাতা শুকিয়ে যায়।',
      },
    ],
    weatherRisks: [
      {
        type: 'cold_wave',
        note: 'Foggy cold waves are the classic trigger for late blight — scout daily when nights are cool and leaves stay wet.',
        noteBn: 'কুয়াশাচ্ছন্ন ঠান্ডা প্রবাহ নাবি ধসার প্রধান কারণ — রাত ঠান্ডা ও পাতা ভেজা থাকলে রোজ ক্ষেত দেখুন।',
      },
      {
        type: 'heavy_rain',
        note: 'Waterlogging rots tubers in the soil and spreads blight quickly.',
        noteBn: 'জলাবদ্ধতায় মাটির নিচে আলু পচে যায় এবং ধসা রোগ দ্রুত ছড়ায়।',
      },
      {
        type: 'heat',
        note: 'Warm nights (above about 25°C) suppress tuber formation — the crop makes leaves instead of potatoes.',
        noteBn: 'রাতের তাপ প্রায় ২৫°সে.-এর বেশি হলে আলু ধরা কমে — গাছ শুধু পাতা বাড়ায়।',
      },
      {
        type: 'drought',
        note: 'Drought during tuber bulking gives fewer, smaller tubers and can crack the skin.',
        noteBn: 'আলু বড় হওয়ার সময় খরা হলে আলু কম ও ছোট হয়, খোসা ফাটতে পারে।',
      },
    ],
  },
  {
    crop: 'mustard',
    pests: [
      {
        name: 'Aphid',
        nameBn: 'জাব পোকা',
        window: 'Flowering to pod formation (usually December–January)',
        windowBn: 'ফুল ফোটা থেকে ফল গঠন পর্যন্ত (সাধারণত ডিসেম্বর–জানুয়ারি)',
        note: 'Dense colonies cover flower stalks and young pods; the single biggest mustard pest in Bangladesh.',
        noteBn: 'ফুলের ডগা ও কচি ফলে ঘন দল জমে; বাংলাদেশে সরিষার সবচেয়ে বড় পোকা এটি।',
      },
      {
        name: 'Alternaria blight',
        nameBn: 'অল্টারনারিয়া ব্লাইট',
        window: 'Pod formation onward, in foggy, humid weather',
        windowBn: 'ফল গঠন থেকে, কুয়াশাচ্ছন্ন ও আর্দ্র আবহাওয়ায়',
        note: 'Dark concentric spots on leaves and pods; seeds inside infected pods shrivel.',
        noteBn: 'পাতা ও ফলে গাঢ় বলয় দাগ; আক্রান্ত ফলের বীজ চুপসে যায়।',
      },
      {
        name: 'White rust',
        nameBn: 'সাদা মরিচা রোগ',
        window: 'Vegetative stage to flowering',
        windowBn: 'বাড়ন্ত ধাপ থেকে ফুল ফোটা পর্যন্ত',
        note: 'White blister-like pustules under leaves; flower stalks can swell and deform.',
        noteBn: 'পাতার নিচে সাদা ফোস্কার মতো দাগ; ফুলের ডগা ফুলে বিকৃত হতে পারে।',
      },
      {
        name: 'Sawfly',
        nameBn: 'করাত মাছি',
        window: 'Seedling to early vegetative stage',
        windowBn: 'চারা থেকে শুরুর বাড়ন্ত ধাপে',
        note: 'Dark caterpillar-like larvae skeletonise young leaves.',
        noteBn: 'গাঢ় রঙের শুঁয়োপোকার মতো লার্ভা কচি পাতা খেয়ে জালি করে দেয়।',
      },
    ],
    weatherRisks: [
      {
        type: 'cold_wave',
        note: 'Foggy, cold weather strongly favours aphid build-up and Alternaria blight.',
        noteBn: 'কুয়াশাচ্ছন্ন ঠান্ডা আবহাওয়ায় জাব পোকা ও অল্টারনারিয়া ব্লাইট ব্যাপক বাড়ে।',
      },
      {
        type: 'heavy_rain',
        note: 'Waterlogging at germination and early growth can ruin the stand.',
        noteBn: 'গজানো ও শুরুর বাড়ের সময় জলাবদ্ধতায় গোছ নষ্ট হয়।',
      },
      {
        type: 'drought',
        note: 'Drought at flowering and pod filling reduces pod and seed numbers.',
        noteBn: 'ফুল ফোটা ও ফল ভরার সময় খরা হলে ফল ও বীজের সংখ্যা কমে।',
      },
      {
        type: 'heat',
        note: 'Late-sown mustard filling pods in rising heat gives small, light seeds.',
        noteBn: 'দেরিতে বোনা সরিষা গরমে ফল ভরলে বীজ ছোট ও হালকা হয়।',
      },
    ],
  },
];

export const CROP_PEST_PROFILES_MORE: CropPestProfile[] = [
  {
    crop: 'groundnut',
    pests: [
      {
        name: 'Leaf miner',
        nameBn: 'পাতা সুড়ঙ্গ পোকা',
        window: 'Vegetative stage (about 20–50 days after sowing)',
        windowBn: 'বাড়ন্ত ধাপে (বপনের প্রায় ২০–৫০ দিন)',
        note: 'Tiny mines and folded leaflets; heavy attack dries whole leaflets brown.',
        noteBn: 'পাতায় ক্ষুদ্র সুড়ঙ্গ ও ভাঁজ; বেশি হলে পুরো পত্রক বাদামি হয়ে শুকায়।',
      },
      {
        name: 'Hairy caterpillar',
        nameBn: 'বিছা পোকা',
        window: 'Vegetative stage',
        windowBn: 'বাড়ন্ত ধাপে',
        note: 'Hairy caterpillars feed in groups and can strip leaves quickly.',
        noteBn: 'লোমশ শুঁয়োপোকা দল বেঁধে খায়, দ্রুত পাতা শেষ করে দিতে পারে।',
      },
      {
        name: 'Tikka leaf spot',
        nameBn: 'টিক্কা পাতা দাগ রোগ',
        window: 'From about 40 days after sowing onward, in humid weather',
        windowBn: 'বপনের প্রায় ৪০ দিন থেকে, আর্দ্র আবহাওয়ায়',
        note: 'Circular dark spots with yellow halos on leaves cause early leaf fall.',
        noteBn: 'পাতায় হলুদ বলয়সহ গোল গাঢ় দাগ; আগেভাগে পাতা ঝরে যায়।',
      },
      {
        name: 'White grub',
        nameBn: 'সাদা কুড়মি পোকা',
        window: 'Pod formation stage (lives in the soil, worse in sandy fields)',
        windowBn: 'ফল গঠনের ধাপে (মাটিতে থাকে, বালু মাটিতে বেশি)',
        note: 'Grubs feed on roots and young pods; plants wilt in patches despite moist soil.',
        noteBn: 'কীট শিকড় ও কচি ফল খায়; মাটি ভেজা থাকলেও জায়গায় জায়গায় গাছ ঢলে পড়ে।',
      },
    ],
    weatherRisks: [
      {
        type: 'drought',
        note: 'Pegging and pod filling are the critical stages — drought then leaves pods empty or half-filled.',
        noteBn: 'ফলের গোঁজ মাটিতে ঢোকা ও ফল ভরা সংকটময় ধাপ — তখন খরা হলে ফল ফাঁকা বা আধভরা থাকে।',
      },
      {
        type: 'heavy_rain',
        note: 'Waterlogging damages roots; slow drying after harvest raises aflatoxin risk in stored nuts.',
        noteBn: 'জলাবদ্ধতায় শিকড় নষ্ট হয়; তোলার পর ধীরে শুকালে সংরক্ষিত বাদামে আফলাটক্সিনের ঝুঁকি বাড়ে।',
      },
      {
        type: 'heat',
        note: 'High temperature at pod filling reduces seed weight.',
        noteBn: 'ফল ভরার সময় অতিরিক্ত তাপে বীজের ওজন কমে।',
      },
      {
        type: 'cold_wave',
        note: 'Groundnut is warm-season; cold spells slow germination of late sowings.',
        noteBn: 'চিনাবাদাম গরম মৌসুমের ফসল; ঠান্ডায় দেরি বপনের গজানো ধীর হয়।',
      },
    ],
  },
  {
    crop: 'soybean',
    pests: [
      {
        name: 'Stem fly',
        nameBn: 'কাণ্ড মাছি',
        window: 'Seedling stage (first 2–3 weeks)',
        windowBn: 'চারা ধাপে (প্রথম ২–৩ সপ্তাহ)',
        note: 'Maggots tunnel inside the stem; seedlings wilt and die.',
        noteBn: 'কীট কাণ্ডের ভেতরে সুড়ঙ্গ করে; চারা ঢলে পড়ে মারা যায়।',
      },
      {
        name: 'Girdle beetle',
        nameBn: 'গার্ডল বিটল',
        window: 'About 20–40 days after sowing',
        windowBn: 'বপনের প্রায় ২০–৪০ দিনে',
        note: 'Beetles ring the stem at two points; the part above the rings dries and breaks off.',
        noteBn: 'পোকা কাণ্ডে দুই জায়গায় বলয় কাটে; উপরের অংশ শুকিয়ে ভেঙে পড়ে।',
      },
      {
        name: 'Hairy caterpillar',
        nameBn: 'বিছা পোকা',
        window: 'Vegetative stage',
        windowBn: 'বাড়ন্ত ধাপে',
        note: 'Group-feeding hairy larvae can defoliate patches of the field fast.',
        noteBn: 'দলবদ্ধ লোমশ লার্ভা ক্ষেতের অংশজুড়ে দ্রুত পাতা খেয়ে ফেলে।',
      },
      {
        name: 'Yellow mosaic virus',
        nameBn: 'হলুদ মোজাইক ভাইরাস',
        window: 'Early growth onward (spread by whitefly)',
        windowBn: 'শুরুর বাড় থেকে (সাদা মাছি ছড়ায়)',
        note: 'Yellow mottling across leaves; early-infected plants give very few pods.',
        noteBn: 'পাতায় হলুদ ছোপ; কম বয়সে আক্রান্ত গাছে ফল প্রায় ধরেই না।',
      },
    ],
    weatherRisks: [
      {
        type: 'heavy_rain',
        note: 'Soybean is very sensitive to waterlogging at germination and early growth — even 1–2 days can kill seedlings.',
        noteBn: 'গজানো ও শুরুর বাড়ে সয়াবিন জলাবদ্ধতায় খুব সংবেদনশীল — ১–২ দিনেও চারা মরতে পারে।',
      },
      {
        type: 'drought',
        note: 'Drought at flowering and pod filling causes flower drop and small seeds.',
        noteBn: 'ফুল ফোটা ও ফল ভরার সময় খরা হলে ফুল ঝরে, বীজ ছোট হয়।',
      },
      {
        type: 'heat',
        note: 'Heat at flowering increases flower and young-pod shedding.',
        noteBn: 'ফুল ফোটার সময় তাপে ফুল ও কচি ফল ঝরা বাড়ে।',
      },
      {
        type: 'cold_wave',
        note: 'Cold spells slow nodulation and early growth of rabi sowings.',
        noteBn: 'ঠান্ডায় রবি বপনের গাঁট (নডিউল) গঠন ও শুরুর বাড় ধীর হয়।',
      },
    ],
  },
  {
    crop: 'sunflower',
    pests: [
      {
        name: 'Head borer',
        nameBn: 'মাথা ছিদ্রকারী পোকা',
        window: 'Flowering and head (capitulum) formation',
        windowBn: 'ফুল ফোটা ও মাথা (থালি) গঠনের সময়',
        note: 'Caterpillars bore into the flower head and eat developing seeds.',
        noteBn: 'শুঁয়োপোকা ফুলের থালিতে ছিদ্র করে গজানো বীজ খায়।',
      },
      {
        name: 'Leaf caterpillar',
        nameBn: 'পাতা খেকো শুঁয়োপোকা',
        window: 'Vegetative stage',
        windowBn: 'বাড়ন্ত ধাপে',
        note: 'Caterpillars feed gregariously, webbing and skeletonising leaves.',
        noteBn: 'শুঁয়োপোকা দল বেঁধে পাতা খেয়ে জালি করে দেয়।',
      },
      {
        name: 'Alternaria leaf spot',
        nameBn: 'অল্টারনারিয়া পাতা দাগ',
        window: 'From flowering onward in humid weather',
        windowBn: 'ফুল ফোটা থেকে, আর্দ্র আবহাওয়ায়',
        note: 'Dark spots with concentric rings spread over leaves and can reach the head.',
        noteBn: 'বলয় আকৃতির গাঢ় দাগ পাতায় ছড়িয়ে থালি পর্যন্ত পৌঁছাতে পারে।',
      },
      {
        name: 'Downy mildew',
        nameBn: 'ডাউনি মিলডিউ',
        window: 'Seedling stage in cool, wet soil',
        windowBn: 'চারা ধাপে, ঠান্ডা ও ভেজা মাটিতে',
        note: 'Seedlings stay stunted with white downy growth under the leaves.',
        noteBn: 'চারা বামন থাকে, পাতার নিচে সাদা তুলোর মতো ছত্রাক।',
      },
    ],
    weatherRisks: [
      {
        type: 'drought',
        note: 'Flowering and seed filling need steady moisture — drought then gives many empty seeds in the head.',
        noteBn: 'ফুল ফোটা ও বীজ ভরায় নিয়মিত আর্দ্রতা চাই — তখন খরা হলে থালিতে ফাঁকা বীজ বেশি হয়।',
      },
      {
        type: 'heavy_rain',
        note: 'Rain at maturity rots heads and makes seeds sprout or discolour in the head.',
        noteBn: 'পাকার সময় বৃষ্টিতে থালি পচে, বীজ থালিতেই গজাতে বা কালচে হতে পারে।',
      },
      {
        type: 'heat',
        note: 'Heat at flowering reduces pollination and seed set.',
        noteBn: 'ফুল ফোটার সময় তাপে পরাগায়ণ ও বীজ ধরা কমে।',
      },
      {
        type: 'cold_wave',
        note: 'Sunflower tolerates cool weather; severe frost at seedling stage can damage stands.',
        noteBn: 'সূর্যমুখী ঠান্ডা সহ্য করে; চারা ধাপে তীব্র তুষারপাতে গোছ ক্ষতিগ্রস্ত হতে পারে।',
      },
    ],
  },
  {
    crop: 'tomato',
    pests: [
      {
        name: 'Late blight',
        nameBn: 'নাবি ধসা রোগ',
        window: 'Any stage; worst at fruiting in cool, humid winter weather',
        windowBn: 'যেকোনো ধাপে; শীতের ঠান্ডা ও আর্দ্র আবহাওয়ায় ফল ধরার সময় সবচেয়ে বেশি',
        note: 'Dark water-soaked patches on leaves and fruits spread very fast in wet weather.',
        noteBn: 'পাতা ও ফলে গাঢ় পানিভেজা দাগ; ভেজা আবহাওয়ায় খুব দ্রুত ছড়ায়।',
      },
      {
        name: 'Leaf curl virus',
        nameBn: 'পাতা কুঁকড়া ভাইরাস',
        window: 'Early stage onward (spread by whitefly); early infection ruins the plant',
        windowBn: 'শুরুর ধাপ থেকে (সাদা মাছি ছড়ায়); কম বয়সে আক্রমণে গাছ নষ্ট হয়',
        note: 'Leaves curl upward, plants stay stunted and bear little fruit.',
        noteBn: 'পাতা উপরের দিকে কুঁকড়ে যায়, গাছ বামন থাকে, ফল ধরে কম।',
      },
      {
        name: 'Fruit borer',
        nameBn: 'ফল ছিদ্রকারী পোকা',
        window: 'Fruiting stage',
        windowBn: 'ফল ধরার ধাপে',
        note: 'Caterpillars bore into green and ripening fruits, which then rot.',
        noteBn: 'শুঁয়োপোকা কাঁচা ও পাকা ফলে ছিদ্র করে, ফল পচে যায়।',
      },
      {
        name: 'Bacterial wilt',
        nameBn: 'ব্যাকটেরিয়াজনিত ঢলে পড়া রোগ',
        window: 'Flowering to fruiting in warm, wet soil',
        windowBn: 'ফুল ফোটা থেকে ফল ধরা পর্যন্ত, গরম ও ভেজা মাটিতে',
        note: 'Plants wilt suddenly in patches despite wet soil; no recovery after wilting.',
        noteBn: 'মাটি ভেজা থাকলেও জায়গায় জায়গায় গাছ হঠাৎ ঢলে পড়ে; ঢলে পড়লে আর সারে না।',
      },
    ],
    weatherRisks: [
      {
        type: 'heavy_rain',
        note: 'Wet weather spreads late blight and bacterial wilt and cracks ripening fruit.',
        noteBn: 'ভেজা আবহাওয়ায় নাবি ধসা ও ঢলে পড়া রোগ ছড়ায়, পাকা ফল ফেটে যায়।',
      },
      {
        type: 'heat',
        note: 'Above about 35°C flowers drop and fruit set largely fails.',
        noteBn: 'প্রায় ৩৫°সে.-এর বেশি তাপে ফুল ঝরে যায়, ফল প্রায় ধরেই না।',
      },
      {
        type: 'drought',
        note: 'Irregular water causes blossom-end rot and fruit cracking when watering resumes.',
        noteBn: 'অনিয়মিত পানিতে ফলের তলায় পচন (ব্লসম-এন্ড রট) হয়, পরে পানি দিলে ফল ফাটে।',
      },
      {
        type: 'cold_wave',
        note: 'Cold spells slow growth and can damage flowers of winter crops in the north.',
        noteBn: 'ঠান্ডা প্রবাহে বাড় ধীর হয়; উত্তরের শীতের ফসলে ফুল ক্ষতিগ্রস্ত হতে পারে।',
      },
    ],
  },
  {
    crop: 'onion',
    pests: [
      {
        name: 'Thrips',
        nameBn: 'থ্রিপস',
        window: 'Bulb initiation to bulb development (about 30–60 days after transplanting)',
        windowBn: 'কন্দ গঠন থেকে কন্দ বড় হওয়া পর্যন্ত (রোপণের প্রায় ৩০–৬০ দিন)',
        note: 'Silvery-white scratches along leaves; leaf tips dry and bulb size suffers.',
        noteBn: 'পাতায় রূপালি-সাদা আঁচড়; পাতার ডগা শুকিয়ে কন্দ ছোট থাকে।',
      },
      {
        name: 'Purple blotch',
        nameBn: 'বেগুনি দাগ রোগ',
        window: 'From about 40 days after transplanting, in warm, humid or foggy weather',
        windowBn: 'রোপণের প্রায় ৪০ দিন থেকে, গরম ও আর্দ্র বা কুয়াশাচ্ছন্ন আবহাওয়ায়',
        note: 'Purple-brown oval spots with yellow margins weaken leaves and reduce bulb size.',
        noteBn: 'হলুদ কিনারাসহ বেগুনি-বাদামি ডিম্বাকৃতি দাগে পাতা দুর্বল হয়, কন্দ ছোট হয়।',
      },
      {
        name: 'Basal rot',
        nameBn: 'গোড়া পচা রোগ',
        window: 'Bulb development and later in storage',
        windowBn: 'কন্দ বড় হওয়ার সময় এবং পরে সংরক্ষণে',
        note: 'Base of the bulb softens and rots; affected plants yellow and collapse.',
        noteBn: 'কন্দের গোড়া নরম হয়ে পচে; আক্রান্ত গাছ হলুদ হয়ে ঢলে পড়ে।',
      },
    ],
    weatherRisks: [
      {
        type: 'heavy_rain',
        note: 'Rain and waterlogging at bulb development cause bulb rot and spread purple blotch.',
        noteBn: 'কন্দ বড় হওয়ার সময় বৃষ্টি ও জলাবদ্ধতায় কন্দ পচে, বেগুনি দাগ ছড়ায়।',
      },
      {
        type: 'cold_wave',
        note: 'Foggy cold weather favours purple blotch; prolonged cold can trigger bolting in some fields.',
        noteBn: 'কুয়াশাচ্ছন্ন ঠান্ডায় বেগুনি দাগ বাড়ে; দীর্ঘ ঠান্ডায় কিছু ক্ষেতে ফুলের ডাঁটা (বোল্টিং) আসতে পারে।',
      },
      {
        type: 'drought',
        note: 'Onion roots are shallow — drought during bulb enlargement keeps bulbs small.',
        noteBn: 'পেঁয়াজের শিকড় অগভীর — কন্দ বড় হওয়ার সময় খরা হলে কন্দ ছোট থাকে।',
      },
      {
        type: 'heat',
        note: 'Heat at harvest time can sunscald exposed bulbs; cure bulbs in shade.',
        noteBn: 'তোলার সময় তাপে খোলা কন্দ রোদে পুড়তে পারে; ছায়ায় শুকান (কিউরিং)।',
      },
    ],
  },
  {
    crop: 'cabbage',
    pests: [
      {
        name: 'Diamondback moth',
        nameBn: 'ডায়মন্ডব্যাক মথ',
        window: 'From transplanting onward; worst during head formation',
        windowBn: 'রোপণের পর থেকে; মাথা গঠনের সময় সবচেয়ে বেশি',
        note: 'Small green caterpillars make window-like holes, leaving the leaf skin intact on one side.',
        noteBn: 'ছোট সবুজ শুঁয়োপোকা জানালার মতো গর্ত করে, একপাশে পাতার পর্দা থেকে যায়।',
      },
      {
        name: 'Aphid',
        nameBn: 'জাব পোকা',
        window: 'Head formation stage',
        windowBn: 'মাথা গঠনের ধাপে',
        note: 'Grey-green colonies inside the forming head contaminate the produce.',
        noteBn: 'গঠনরত মাথার ভেতরে ধূসর-সবুজ দল বসে ফসল নোংরা করে।',
      },
      {
        name: 'Cutworm',
        nameBn: 'কাটুই পোকা',
        window: 'Seedling stage (first two weeks after transplanting)',
        windowBn: 'চারা ধাপে (রোপণের প্রথম দুই সপ্তাহ)',
        note: 'Seedlings are cut at ground level overnight; caterpillars hide in the soil by day.',
        noteBn: 'রাতারাতি চারা গোড়া থেকে কাটা পড়ে; শুঁয়োপোকা দিনে মাটিতে লুকিয়ে থাকে।',
      },
      {
        name: 'Black rot',
        nameBn: 'কালো পচা রোগ',
        window: 'From about 30 days after transplanting, in warm, wet weather',
        windowBn: 'রোপণের প্রায় ৩০ দিন থেকে, গরম ও ভেজা আবহাওয়ায়',
        note: 'Yellow V-shaped patches from leaf edges with black veins; heads rot in storage.',
        noteBn: 'পাতার কিনারা থেকে হলুদ V-আকৃতির দাগ, শিরা কালো; সংরক্ষণে মাথা পচে।',
      },
    ],
    weatherRisks: [
      {
        type: 'heavy_rain',
        note: 'Wet weather spreads black rot and soft rot and can burst mature heads.',
        noteBn: 'ভেজা আবহাওয়ায় কালো পচা ও নরম পচা ছড়ায়, পূর্ণ মাথা ফেটে যেতে পারে।',
      },
      {
        type: 'heat',
        note: 'Cabbage is a cool-season crop — heat gives loose, poor-quality heads.',
        noteBn: 'বাঁধাকপি ঠান্ডা মৌসুমের ফসল — তাপে মাথা ঢিলা ও নিম্নমানের হয়।',
      },
      {
        type: 'drought',
        note: 'Drought during head formation gives small heads that may split when watered again.',
        noteBn: 'মাথা গঠনের সময় খরা হলে মাথা ছোট হয়, পরে পানি দিলে ফাটতে পারে।',
      },
      {
        type: 'cold_wave',
        note: 'Generally cold-tolerant; only prolonged severe cold slows head filling.',
        noteBn: 'সাধারণত ঠান্ডা সহ্য করে; শুধু দীর্ঘ তীব্র ঠান্ডায় মাথা ভরা ধীর হয়।',
      },
    ],
  },
  {
    crop: 'betel',
    pests: [
      {
        name: 'Foot rot (Phytophthora)',
        nameBn: 'গোড়া পচা রোগ',
        window: 'Rainy season, when the boroj (vine shed) floor stays waterlogged',
        windowBn: 'বর্ষা মৌসুমে, বরজের মেঝেতে পানি জমে থাকলে',
        note: 'Vines rot at the base and whole sections of the boroj can collapse in wet spells.',
        noteBn: 'লতার গোড়া পচে যায়; ভেজা সময়ে বরজের অংশজুড়ে লতা নষ্ট হতে পারে।',
      },
      {
        name: 'Leaf spot',
        nameBn: 'পাতা দাগ রোগ',
        window: 'Rainy and humid months',
        windowBn: 'বর্ষা ও আর্দ্র মাসগুলোতে',
        note: 'Dark spots on leaves make them unmarketable, since the leaf itself is the product.',
        noteBn: 'পাতায় গাঢ় দাগ পড়লে তা বিক্রির অনুপযোগী হয়, কারণ পাতাই পণ্য।',
      },
      {
        name: 'Scale insect and mealybug',
        nameBn: 'খোলস পোকা ও মিলিবাগ',
        window: 'Year-round inside the boroj; worse in dry months',
        windowBn: 'বরজের ভেতরে সারা বছর; শুষ্ক মাসে বেশি',
        note: 'Small shield-like insects cluster on stems and leaf undersides, weakening vines.',
        noteBn: 'ঢালের মতো ছোট পোকা কাণ্ড ও পাতার নিচে জড়ো হয়ে লতা দুর্বল করে।',
      },
    ],
    weatherRisks: [
      {
        type: 'heavy_rain',
        note: 'The biggest betel-leaf risk — waterlogging drives foot rot and leaf diseases inside the boroj.',
        noteBn: 'পানের সবচেয়ে বড় ঝুঁকি — জলাবদ্ধতায় বরজের ভেতরে গোড়া পচা ও পাতার রোগ বাড়ে।',
      },
      {
        type: 'heat',
        note: 'Strong heat scorches leaves unless the boroj shade and humidity are maintained.',
        noteBn: 'বরজের ছায়া ও আর্দ্রতা ঠিক না থাকলে প্রচণ্ড তাপে পাতা ঝলসে যায়।',
      },
      {
        type: 'drought',
        note: 'Vines wilt quickly without regular watering; leaf quality falls.',
        noteBn: 'নিয়মিত পানি না পেলে লতা দ্রুত ঢলে পড়ে; পাতার মান কমে।',
      },
      {
        type: 'cold_wave',
        note: 'Severe cold damages tender leaves, especially in northern boroj.',
        noteBn: 'তীব্র ঠান্ডায় কচি পাতা ক্ষতিগ্রস্ত হয়, বিশেষ করে উত্তরের বরজে।',
      },
    ],
  },
  {
    crop: 'brinjal',
    pests: [
      {
        name: 'Shoot and fruit borer',
        nameBn: 'ডগা ও ফল ছিদ্রকারী পোকা',
        window: 'Shoot stage from about 30 days after transplanting; fruiting stage throughout',
        windowBn: 'রোপণের প্রায় ৩০ দিন থেকে ডগায়; ফল ধরার ধাপজুড়ে',
        note: 'Drooping shoot tips first, then bored fruits — the most damaging brinjal pest.',
        noteBn: 'প্রথমে ডগা ঢলে পড়ে, তারপর ফলে ছিদ্র — বেগুনের সবচেয়ে ক্ষতিকর পোকা।',
      },
      {
        name: 'Jassid',
        nameBn: 'জ্যাসিড',
        window: 'Vegetative stage onward, in dry weather',
        windowBn: 'বাড়ন্ত ধাপ থেকে, শুষ্ক আবহাওয়ায়',
        note: 'Leaf edges curl and turn yellow-brown (hopper burn) as sap is sucked from undersides.',
        noteBn: 'পাতার নিচ থেকে রস চোষায় কিনারা কুঁকড়ে হলুদ-বাদামি হয় (হপার বার্ন)।',
      },
      {
        name: 'Bacterial wilt',
        nameBn: 'ব্যাকটেরিয়াজনিত ঢলে পড়া রোগ',
        window: 'Flowering to fruiting in warm, wet soil',
        windowBn: 'ফুল ফোটা থেকে ফল ধরা পর্যন্ত, গরম ও ভেজা মাটিতে',
        note: 'Plants wilt suddenly in patches; stems show brown streaks inside when cut.',
        noteBn: 'জায়গায় জায়গায় গাছ হঠাৎ ঢলে পড়ে; কাণ্ড কাটলে ভেতরে বাদামি দাগ দেখা যায়।',
      },
    ],
    weatherRisks: [
      {
        type: 'heavy_rain',
        note: 'Wet spells spread bacterial wilt and fruit rot and wash off pollination.',
        noteBn: 'ভেজা সময়ে ঢলে পড়া রোগ ও ফল পচা ছড়ায়, পরাগায়ণ ধুয়ে যায়।',
      },
      {
        type: 'drought',
        note: 'Drought causes flower drop and favours mite build-up.',
        noteBn: 'খরায় ফুল ঝরে এবং মাকড়ের আক্রমণ বাড়ে।',
      },
      {
        type: 'heat',
        note: 'Very high temperature reduces fruit set and makes fruits bitter in some varieties.',
        noteBn: 'অতিরিক্ত তাপে ফল ধরা কমে, কিছু জাতে ফল তেতো হতে পারে।',
      },
      {
        type: 'cold_wave',
        note: 'Brinjal is warm-season; cold spells stop growth and flower drop increases.',
        noteBn: 'বেগুন গরম মৌসুমের ফসল; ঠান্ডায় বাড় থেমে যায়, ফুল ঝরা বাড়ে।',
      },
    ],
  },
  {
    crop: 'chilli',
    pests: [
      {
        name: 'Thrips',
        nameBn: 'থ্রিপস',
        window: 'Seedling stage onward, worst in dry weather',
        windowBn: 'চারা ধাপ থেকে, শুষ্ক আবহাওয়ায় বেশি',
        note: 'Leaves curl upward and crinkle (part of the leaf-curl complex); flowers drop.',
        noteBn: 'পাতা উপরের দিকে কুঁকড়ে কুঁচকে যায় (পাতা কুঁকড়া জটের অংশ); ফুল ঝরে।',
      },
      {
        name: 'Mites',
        nameBn: 'মাকড়',
        window: 'Flowering to fruiting, in hot, dry weather',
        windowBn: 'ফুল ফোটা থেকে ফল ধরা পর্যন্ত, গরম ও শুষ্ক আবহাওয়ায়',
        note: 'Leaves curl downward and turn bronze; growth is stunted (murda complex).',
        noteBn: 'পাতা নিচের দিকে কুঁকড়ে তামাটে হয়; বাড় থেমে যায় (মুরদা জট)।',
      },
      {
        name: 'Anthracnose (fruit rot)',
        nameBn: 'অ্যানথ্রাকনোজ (ফল পচা রোগ)',
        window: 'Fruit ripening stage, in rainy or humid weather',
        windowBn: 'ফল পাকার ধাপে, বৃষ্টি বা আর্দ্র আবহাওয়ায়',
        note: 'Sunken dark spots with concentric rings on ripening fruits.',
        noteBn: 'পাকা ফলে বলয় আকৃতির ডুবে যাওয়া গাঢ় দাগ।',
      },
      {
        name: 'Fruit borer',
        nameBn: 'ফল ছিদ্রকারী পোকা',
        window: 'Fruiting stage',
        windowBn: 'ফল ধরার ধাপে',
        note: 'Caterpillars bore into fruits and feed inside, causing fruit drop and rot.',
        noteBn: 'শুঁয়োপোকা ফলে ছিদ্র করে ভেতরে খায়; ফল ঝরে ও পচে।',
      },
    ],
    weatherRisks: [
      {
        type: 'heavy_rain',
        note: 'Rainy spells spread anthracnose and root rot and cause heavy flower drop.',
        noteBn: 'বৃষ্টির সময়ে অ্যানথ্রাকনোজ ও শিকড় পচা ছড়ায়, ফুল প্রচুর ঝরে।',
      },
      {
        type: 'drought',
        note: 'Drought favours thrips and mites and causes flower shedding.',
        noteBn: 'খরায় থ্রিপস ও মাকড় বাড়ে, ফুল ঝরে যায়।',
      },
      {
        type: 'heat',
        note: 'High temperature at flowering causes flower drop and poor fruit set.',
        noteBn: 'ফুল ফোটার সময় অতিরিক্ত তাপে ফুল ঝরে, ফল ধরে কম।',
      },
      {
        type: 'cold_wave',
        note: 'Cold spells slow growth; chilli prefers warm weather throughout.',
        noteBn: 'ঠান্ডায় বাড় ধীর হয়; মরিচ সারাক্ষণই গরম আবহাওয়া পছন্দ করে।',
      },
    ],
  },
  {
    crop: 'jute',
    pests: [
      {
        name: 'Hairy caterpillar',
        nameBn: 'বিছা পোকা',
        window: 'Vegetative stage (about 30–60 days after sowing)',
        windowBn: 'বাড়ন্ত ধাপে (বপনের প্রায় ৩০–৬০ দিন)',
        note: 'Hairy caterpillars feed in groups and can skeletonise whole patches.',
        noteBn: 'লোমশ শুঁয়োপোকা দল বেঁধে খেয়ে অংশজুড়ে পাতা জালি করে দেয়।',
      },
      {
        name: 'Semilooper',
        nameBn: 'সেমিলুপার',
        window: 'Mid-season vegetative stage',
        windowBn: 'মাঝ মৌসুমের বাড়ন্ত ধাপে',
        note: 'Looping green caterpillars eat leaf edges, worst in the upper canopy.',
        noteBn: 'কুঁজো হয়ে চলা সবুজ শুঁয়োপোকা পাতার কিনারা খায়, উপরের দিকে বেশি।',
      },
      {
        name: 'Yellow mite',
        nameBn: 'হলুদ মাকড়',
        window: 'Dry spells during vegetative growth',
        windowBn: 'বাড়ন্ত ধাপে শুষ্ক সময়ে',
        note: 'Top leaves narrow, curl and turn yellowish, stunting fibre growth.',
        noteBn: 'ডগার পাতা সরু হয়ে কুঁকড়ে হলদে হয়, আঁশের বাড় থেমে যায়।',
      },
      {
        name: 'Stem rot',
        nameBn: 'কাণ্ড পচা রোগ',
        window: 'Mid-season onward in waterlogged patches',
        windowBn: 'মাঝ মৌসুম থেকে, জলাবদ্ধ অংশে',
        note: 'Dark lesions at the stem base with white mould; plants lodge and fibre quality falls.',
        noteBn: 'কাণ্ডের গোড়ায় গাঢ় দাগ ও সাদা ছত্রাক; গাছ হেলে পড়ে, আঁশের মান কমে।',
      },
    ],
    weatherRisks: [
      {
        type: 'drought',
        note: 'Early growth needs steady moisture — drought then gives short, thin plants and poor fibre.',
        noteBn: 'শুরুর বাড়ে নিয়মিত আর্দ্রতা চাই — তখন খরা হলে গাছ খাটো ও চিকন হয়, আঁশ খারাপ হয়।',
      },
      {
        type: 'heavy_rain',
        note: 'Jute tolerates shallow flooding later, but waterlogging in low patches drives stem rot.',
        noteBn: 'পাট পরে অগভীর প্লাবন সহ্য করে, তবে নিচু অংশে জলাবদ্ধতায় কাণ্ড পচা বাড়ে।',
      },
      {
        type: 'heat',
        note: 'Heat is a minor risk once established; combined with drought it shortens plants.',
        noteBn: 'গোছ দাঁড়িয়ে গেলে তাপ বড় ঝুঁকি নয়; খরার সঙ্গে মিললে গাছ খাটো হয়।',
      },
      {
        type: 'cold_wave',
        note: 'Not a practical risk — jute is grown in the warm kharif season.',
        noteBn: 'বাস্তবে ঝুঁকি নেই — পাট গরম খরিফ মৌসুমের ফসল।',
      },
    ],
  },
];

const PROFILE_BY_CROP = new Map<string, CropPestProfile>(
  [...CROP_PEST_PROFILES, ...CROP_PEST_PROFILES_MORE].map((profile) => [profile.crop, profile]),
);

export function getCropPestProfile(cropKey: string): CropPestProfile | undefined {
  return PROFILE_BY_CROP.get(cropKey.trim().toLowerCase());
}

export function listPestProfileCrops(): string[] {
  return [...PROFILE_BY_CROP.keys()];
}
