// The Map tab's settings in one place.

/**
 * Where the map pictures come from. OpenStreetMap's own server is fine for a student project and demos, but its rules
 * (https://operations.osmfoundation.org/policies/tiles/) rule out heavy use. A real release would use a tile service we pay
 * for or host: change the address here and nothing else.
 */
export const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

/** The OpenStreetMap rules ask every app to say who it is. Android sends this with each picture request. */
export const TILE_USER_AGENT = 'VERDE-university-project/1.0 (MSc project, Anglia Ruskin University)';

export const MIN_ZOOM = 14;
export const MAX_ZOOM = 18;
export const START_ZOOM = 15;

/** Where the map opens before you tell it where you are: the middle of Cambridge. */
export const START_CENTRE = { lat: 52.2053, lon: 0.1218 };

/** Extra map drawn beyond the screen edge so dragging never shows blank space. */
export const OVERSCAN = 256;
