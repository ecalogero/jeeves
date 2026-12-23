import type { Meeting, WardrobeItem, OutfitSuggestion, CommutePlan, UserPreferences, WeatherCondition } from '../../types';

export const mockWeather: WeatherCondition = {
  temperatureC: 14,
  feelsLikeC: 12,
  condition: 'cloudy',
  precipitationProbability: 20,
  windSpeedKmh: 15,
  summary: 'Partly cloudy',
  icon: 'cloud',
};

export const mockPreferences: UserPreferences = {
  warmthLean: 'balanced',
  formalityLean: 0,
  commuteComfortPriority: false,
  rainToleranceThreshold: 30,
  favoriteColors: ['navy', 'charcoal'],
  dislikedMaterials: ['polyester'],
  feedbackCount: 0,
  weights: {
    weatherWeight: 1.0,
    formalityWeight: 1.0,
    comfortWeight: 1.0,
    favoriteWeight: 1.0,
  },
};

export const mockMeeting: Meeting = {
  id: 'meeting-1',
  title: 'Board Presentation',
  location: 'Canary Wharf, London',
  startTime: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
  endTime: new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString(),
  formality: 'business_formal',
};

export const mockMeetings: Meeting[] = [
  mockMeeting,
  {
    id: 'meeting-2',
    title: 'Team Lunch',
    location: 'Shoreditch, London',
    startTime: new Date(Date.now() + 5 * 60 * 60 * 1000).toISOString(),
    endTime: new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString(),
    formality: 'smart_casual',
  },
];

export const mockWardrobeItem: WardrobeItem = {
  id: 'item-1',
  name: 'Navy Wool Blazer',
  category: 'tops',
  subcategory: 'Blazer',
  formality: 'business_formal',
  warmth: 3,
  weatherTags: ['all_weather'],
  color: 'Navy',
  colorHex: '#1E293B',
  material: 'Wool',
  imageUrl: '',
  isFavorite: false,
};

export const mockWardrobe: WardrobeItem[] = [
  mockWardrobeItem,
  {
    id: 'item-2',
    name: 'White Oxford Shirt',
    category: 'tops',
    subcategory: 'Shirt',
    formality: 'business_formal',
    warmth: 2,
    weatherTags: ['all_weather'],
    color: 'White',
    colorHex: '#FFFFFF',
    material: 'Cotton',
    imageUrl: '',
    isFavorite: true,
  },
  {
    id: 'item-3',
    name: 'Charcoal Trousers',
    category: 'bottoms',
    subcategory: 'Trousers',
    formality: 'business_formal',
    warmth: 2,
    weatherTags: ['all_weather'],
    color: 'Charcoal',
    colorHex: '#374151',
    material: 'Wool blend',
    imageUrl: '',
    isFavorite: false,
  },
];

export const mockOutfit: OutfitSuggestion = {
  id: 'outfit-polished',
  title: 'The Polished Executive',
  subtitle: 'Authoritative & refined',
  score: 92,
  reasoning: 'Formal suit appropriate for a board presentation.',
  items: [mockWardrobeItem],
};

export const mockOutfits: OutfitSuggestion[] = [mockOutfit];

export const mockCommute: CommutePlan = {
  origin: 'Kensington High St, London',
  destination: 'Canary Wharf, London',
  durationMinutes: 32,
  distanceKm: 11.2,
  departureTime: new Date(Date.now() + 90 * 60 * 1000),
  arrivalTime: new Date(Date.now() + 122 * 60 * 1000),
  minutesUntilDeparture: 90,
  isAlertActive: false,
  steps: [],
  tflStatusAlerts: [],
  suggestedPaddingMinutes: 0,
  selectedMode: 'TRANSIT',
  estimatedFare: {
    amount: 2.8,
    formatted: '£2.80',
    rateLabel: 'Off-Peak',
    breakdown: 'Zones 1–2 contactless',
    isPeak: false,
  },
  modeComparisons: [],
};
