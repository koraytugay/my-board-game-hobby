export interface BggItem {
    id: string; objecttype: string; subtype: string; name: string; year: string; image: string; thumbnail: string;
    status: Record<string, string | undefined>;
    minPlayers?: string; maxPlayers?: string; playingTime?: string; myRating?: string; average?: string; rank?: string;
    numplays: string; comment: string; wishlistComment: string; condition: string;
}
export interface BggPlay { id: string; date: string; quantity?: string; length?: string; gameId: string; name: string }
export function parseItems(xml: string): BggItem[];
export function parsePlays(xml: string): BggPlay[];
export interface BggThing { id: string; designers: string[]; best: { min: string; max: string }[]; recommended: { min: string; max: string }[] }
export interface AskingPrice { price: number; currency: string; listed: string }
export function parseMarketplace(xml: string): Record<string, AskingPrice[]>;
export function parseThings(xml: string): BggThing[];
