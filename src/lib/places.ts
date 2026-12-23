/** Toronto and the towns around it, as people type them on BGG. */
const TORONTO_AREA = [
    'toronto', 'gta', 'north york', 'scarborough', 'etobicoke', 'east york',
    'mississauga', 'brampton', 'caledon', 'bolton', 'oakville', 'burlington', 'milton', 'georgetown', 'halton hills',
    'vaughan', 'woodbridge', 'maple', 'concord', 'thornhill', 'markham', 'unionville', 'richmond hill', 'stouffville',
    'aurora', 'newmarket', 'king city', 'pickering', 'ajax', 'whitby', 'oshawa',
];
// Maple Ridge is in British Columbia.
const IN_AREA = new RegExp(`\\b(${TORONTO_AREA.join('|')})\\b(?! ridge)`, 'i');
const OTHER_PROVINCE = /\b(british col[ou]mbia|bc|alberta|ab|saskatchewan|sk|manitoba|mb|quebec|québec|qc|new brunswick|nb|nova scotia|ns|prince edward island|pei|newfoundland|nl|yukon|nunavut)\b/i;

/** Whether a "City, Province" is in or around Toronto. The province may be missing: then the city decides. */
export const nearToronto = (place: string): boolean => IN_AREA.test(place) && !OTHER_PROVINCE.test(place);
