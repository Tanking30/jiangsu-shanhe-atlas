import type { Feature, Polygon, MultiPolygon, LineString } from 'geojson';
export type Coordinates = [number, number];
export type Region = Feature<Polygon | MultiPolygon, { code: string; name: string; cityCode: string; cityName: string; level: 'province' | 'city' | 'district'; center: Coordinates }>;
export type Place = { id: string; name: string; cityCode: string; cityName: string; districtCode: string; districtName: string; coordinates: Coordinates; category: string; era: string; summary: string; knowledge: string; question: string; color: string; model: string; image: string | null; imageCredit: string; sources: {title: string; url: string}[]; approximate?: boolean; coordinatesSource?: string; boundaryNote?: string };
export type RouteResult = { distance: number; duration: number; geometry: LineString; snapDistances: number[]; endpoints: Coordinates[]; source: string; fetchedAt: string };
export type Mode = 'car' | 'foot' | 'bike';
