/**
 * Photo credits for real documentary photos added in plan-2 design track
 * (pests / risks / seasons) plus the existing landing photos.
 * Licences verified 2026-12-11 against Wikimedia Commons file metadata
 * (Commons API extmetadata); thrips photo caption on its source page.
 * yellow-mosaic.jpg was NOT cleared and is deliberately not shipped.
 */
export interface PhotoCredit {
  path: string;
  subject: string;
  author: string;
  licence: string;
  source: string;
}

export const PHOTO_CREDITS: PhotoCredit[] = [
  { path: '/images/landing/hero-paddy-field.jpg', subject: 'Paddy field', author: 'Samdani.srabon', licence: 'CC BY-SA 4.0', source: 'Wikimedia Commons' },
  { path: '/images/landing/about-seedlings.jpg', subject: 'Seedlings', author: 'Frameofashik', licence: 'CC BY-SA 4.0', source: 'Wikimedia Commons' },
  { path: '/images/pests/rice-stem-borer.jpg', subject: 'মাজরা পোকা', author: 'Md.Farhan Nabil', licence: 'CC BY-SA 4.0', source: 'Wikimedia Commons File:Rice_yellow_stem_borer.jpg' },
  { path: '/images/pests/brown-planthopper.jpg', subject: 'বাদামি গাছফড়িং', author: 'portioid (iNaturalist)', licence: 'CC BY 4.0', source: 'Wikimedia Commons File:Nilaparvata_lugens_439634058.jpg' },
  { path: '/images/pests/rice-leaf-folder.jpg', subject: 'পাতা মোড়া পোকা', author: 'Badal Chandra Sarker', licence: 'CC BY-SA 4.0', source: 'Wikimedia Commons File:Rice_leaf_folder.jpg' },
  { path: '/images/pests/rice-blast.jpg', subject: 'ব্লাস্ট রোগ', author: 'Donald Groth, LSU AgCenter, Bugwood.org', licence: 'Public domain', source: 'Wikimedia Commons File:Rice_blast_symptoms.jpg' },
  { path: '/images/pests/bacterial-leaf-blight.jpg', subject: 'ব্যাকটেরিয়াজনিত পাতা ঝলসা', author: 'Donald Groth, LSU AgCenter, Bugwood.org', licence: 'CC BY 3.0 US', source: 'Wikimedia Commons File:Bacterial_blight_of_rice.jpeg' },
  { path: '/images/pests/sheath-blight.jpg', subject: 'খোলা পচা রোগ', author: 'Peggy Greb, USDA ARS', licence: 'Public domain', source: 'Wikimedia Commons File:RiceSheathArk.jpg' },
  { path: '/images/pests/aphid.jpg', subject: 'জাব পোকা', author: 'U.S. Department of Agriculture', licence: 'Public domain', source: 'Wikimedia Commons File:Raspberry_aphids.jpg' },
  { path: '/images/pests/potato-late-blight.jpg', subject: 'নাবি ধসা রোগ', author: 'Howard F. Schwartz, Colorado State University', licence: 'CC BY 3.0 US', source: 'Wikimedia Commons File:Late_blight_on_potato_leaf_2.jpg' },
  { path: '/images/pests/fruit-borer.jpg', subject: 'ফল ছিদ্রকারী পোকা', author: 'Flex at en.wikipedia', licence: 'CC BY-SA 3.0', source: 'Wikimedia Commons File:Tomato_fruitworm.jpg' },
  { path: '/images/pests/thrips.jpg', subject: 'থ্রিপস', author: 'Scot Nelson', licence: 'Public domain', source: 'thedailygarden.us onion-thrips page' },
  { path: '/images/pests/diamondback-moth.jpg', subject: 'ডায়মন্ডব্যাক মথ', author: 'Michael Knapp (iNaturalist)', licence: 'CC BY 4.0', source: 'Wikimedia Commons File:Plutella_xylostella_103688644.jpg' },
  { path: '/images/risks/heat.jpg', subject: 'তাপপ্রবাহ', author: 'G. Hameed', licence: 'CC BY-SA 4.0', source: 'Wikimedia Commons File:I_badh_rajshahi.jpg' },
  { path: '/images/risks/heavy-rain.jpg', subject: 'ভারী বৃষ্টি', author: 'Robert Steam', licence: 'CC BY 3.0', source: 'Wikimedia Commons File:Rainy_Weather_On_My_Village_(224889743).jpeg' },
  { path: '/images/risks/drought.jpg', subject: 'খরা', author: 'Tomas Castelazo', licence: 'CC BY 3.0', source: 'Wikimedia Commons File:Drought.jpg' },
  { path: '/images/risks/cold-wave.jpg', subject: 'শৈত্যপ্রবাহ', author: 'Abdul Momin', licence: 'CC BY-SA 4.0', source: 'Wikimedia Commons File:A_foggy_winter_morning.jpg' },
  { path: '/images/seasons/kharif1.jpg', subject: 'খরিফ-১', author: 'Opu2023', licence: 'CC BY-SA 4.0', source: 'Wikimedia Commons File:Mathiura,Kholagram2023.jpg' },
  { path: '/images/seasons/kharif2.jpg', subject: 'খরিফ-২', author: 'Balaram Mahalder', licence: 'CC BY-SA 3.0', source: 'Wikimedia Commons File:Agriculture_of_Bangladesh_11.jpg' },
  { path: '/images/seasons/rabi.jpg', subject: 'রবি', author: 'Hopeoflight', licence: 'CC BY-SA 3.0', source: 'Wikimedia Commons File:Mustard_plant_bangladesh.jpg' },
];
