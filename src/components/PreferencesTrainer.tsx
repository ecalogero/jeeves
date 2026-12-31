import React, { useState } from 'react';
import { Sliders, Sparkles, Thermometer, Shield, Heart, RotateCcw, Check, Footprints, Droplets, User, X, Plus } from 'lucide-react';
import { UserPreferences, OutfitSuggestion, WardrobeItem, WeatherCondition } from '../types';
import { generateOutfitSuggestions } from '../utils/outfitEngine';

interface PreferencesTrainerProps {
  preferences: UserPreferences;
  onUpdatePreferences: (updated: UserPreferences) => void;
  wardrobe: WardrobeItem[];
  weather: WeatherCondition;
}

const COLOR_OPTIONS = [
  { name: 'Navy', hex: '#1E293B' },
  { name: 'Charcoal', hex: '#334155' },
  { name: 'White', hex: '#FFFFFF' },
  { name: 'Olive', hex: '#3F4E3A' },
  { name: 'Sand Khaki', hex: '#D4B996' },
  { name: 'Black', hex: '#000000' },
  { name: 'Camel Brown', hex: '#A3704C' },
  { name: 'Sky Blue', hex: '#BAE6FD' },
];

const FABRIC_OPTIONS = ['Polyester', 'Synthetic Blends', 'Heavy Acrylic', 'Scratchy Wool', 'Linen', 'Silk'];

const SUGGESTED_SHOPS: Record<string, string[]> = {
  women: ['Reiss', 'ME+EM', 'COS', 'Arket', '& Other Stories', 'Jigsaw', 'Sezane', 'John Lewis', 'Selfridges', 'Whistles'],
  men: ['Reiss', 'COS', 'Charles Tyrwhitt', 'Uniqlo', 'Paul Smith', 'Oliver Spencer', 'John Lewis', 'Selfridges', 'Mr Porter'],
  non_binary: ['COS', 'Arket', 'Uniqlo', '& Other Stories', 'Toteme', 'Weekday', 'John Lewis', 'ASOS'],
};

function PreferredShopsInput({
  shops,
  gender,
  onChange,
}: {
  shops: string[];
  gender?: string;
  onChange: (shops: string[]) => void;
}) {
  const [inputValue, setInputValue] = useState('');
  const suggestions = SUGGESTED_SHOPS[gender ?? 'women'] ?? SUGGESTED_SHOPS.women;

  const addShop = (name: string) => {
    const trimmed = name.trim();
    if (trimmed && !shops.includes(trimmed)) {
      onChange([...shops, trimmed]);
    }
    setInputValue('');
  };

  const removeShop = (name: string) => onChange(shops.filter(s => s !== name));

  return (
    <div className="space-y-3">
      <p className="text-xs font-semibold text-slate-700 uppercase tracking-wide">Preferred Shopping Websites</p>
      <p className="text-xs text-slate-500">Jeeves will always search these retailers first when finding recommendations.</p>

      {/* Added shops */}
      {shops.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {shops.map(shop => (
            <span
              key={shop}
              className="inline-flex items-center gap-1.5 bg-indigo-50 border border-indigo-300 text-indigo-900 text-xs font-semibold px-3 py-1.5 rounded-xl"
            >
              {shop}
              <button onClick={() => removeShop(shop)} className="text-indigo-400 hover:text-indigo-700 transition-colors">
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Text input */}
      <div className="flex gap-2">
        <input
          type="text"
          value={inputValue}
          onChange={e => setInputValue(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addShop(inputValue); } }}
          placeholder="Type a shop name and press Enter..."
          className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-400/40 focus:border-indigo-400"
        />
        <button
          onClick={() => addShop(inputValue)}
          disabled={!inputValue.trim()}
          className="px-3 py-2 bg-indigo-500 hover:bg-indigo-600 disabled:opacity-40 text-white rounded-xl transition-all"
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>

      {/* Quick-add suggestions */}
      <div className="flex flex-wrap gap-1.5">
        {suggestions.filter(s => !shops.includes(s)).map(s => (
          <button
            key={s}
            onClick={() => addShop(s)}
            className="text-xs bg-white border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50 text-slate-600 hover:text-indigo-800 px-2.5 py-1 rounded-lg transition-all"
          >
            + {s}
          </button>
        ))}
      </div>
    </div>
  );
}

export const PreferencesTrainer: React.FC<PreferencesTrainerProps> = ({
  preferences,
  onUpdatePreferences,
  wardrobe,
  weather,
}) => {
  const handleToggleColor = (color: string) => {
    const c = color.toLowerCase();
    const current = preferences.favoriteColors;
    if (current.includes(c)) {
      onUpdatePreferences({
        ...preferences,
        favoriteColors: current.filter(x => x !== c),
      });
    } else {
      onUpdatePreferences({
        ...preferences,
        favoriteColors: [...current, c],
      });
    }
  };

  const handleToggleFabric = (fabric: string) => {
    const f = fabric.toLowerCase();
    const current = preferences.dislikedMaterials;
    if (current.includes(f)) {
      onUpdatePreferences({
        ...preferences,
        dislikedMaterials: current.filter(x => x !== f),
      });
    } else {
      onUpdatePreferences({
        ...preferences,
        dislikedMaterials: [...current, f],
      });
    }
  };

  const handleReset = () => {
    onUpdatePreferences({
      warmthLean: 'balanced',
      formalityLean: 0,
      commuteComfortPriority: false,
      rainToleranceThreshold: 30,
      favoriteColors: ['navy', 'charcoal'],
      dislikedMaterials: ['polyester'],
      feedbackCount: 0,
      gender: 'women',
      ageGroup: undefined,
      dressSize: undefined,
      shoeSize: undefined,
      budgetPerItem: '60_to_120',
      skinTone: undefined,
      hairColor: undefined,
      preferredShops: [],
      weights: {
        weatherWeight: 1.0,
        formalityWeight: 1.0,
        comfortWeight: 1.0,
        favoriteWeight: 1.0,
      },
    });
  };

  // Generate live preview outfit using current trained preferences
  const previewOutfits = generateOutfitSuggestions(wardrobe, weather, 'business_casual', preferences);
  const topPreview = previewOutfits[0];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h1 className="font-serif text-2xl md:text-3xl font-bold text-slate-900 tracking-tight flex items-center gap-2.5">
            <Sliders className="w-6 h-6 text-amber-600" />
            <span>Train Your Personal Stylist</span>
          </h1>
          <p className="text-xs text-slate-600 mt-1">
            Calibrate your personal temperature comfort, commute walking preferences, and style palette.
          </p>
        </div>

        <div className="flex items-center space-x-3">
          <div className="bg-amber-100 text-amber-900 px-3 py-1.5 rounded-xl text-xs font-mono font-bold flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-amber-600" />
            <span>{preferences.feedbackCount} Training Iterations</span>
          </div>
          <button
            onClick={handleReset}
            className="text-xs text-slate-500 hover:text-slate-800 bg-white border border-slate-200 px-3 py-1.5 rounded-xl flex items-center space-x-1"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Reset Defaults</span>
          </button>
        </div>
      </div>

      {/* Style Profile */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-6">
        <div className="flex items-center space-x-2.5 text-slate-900">
          <User className="w-5 h-5 text-indigo-600" />
          <div>
            <h3 className="font-serif font-bold text-base">Style Profile</h3>
            <p className="text-xs text-slate-500">Personal details for accurate AI outfit suggestions, shopping recommendations, and size guidance.</p>
          </div>
        </div>

        {/* Gender */}
        <div className="space-y-2">
          <p className="text-xs font-semibold text-slate-700 uppercase tracking-wide">Style</p>
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'women', label: 'Women' },
              { id: 'men', label: 'Men' },
              { id: 'non_binary', label: 'Non-binary' },
            ].map(opt => (
              <button
                key={opt.id}
                onClick={() => onUpdatePreferences({ ...preferences, gender: opt.id as any })}
                className={`px-4 py-2 rounded-xl border text-sm font-semibold transition-all ${
                  (preferences.gender ?? 'women') === opt.id
                    ? 'bg-indigo-500/10 border-indigo-500 text-indigo-900 ring-2 ring-indigo-400/20'
                    : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Age Group */}
        <div className="space-y-2">
          <p className="text-xs font-semibold text-slate-700 uppercase tracking-wide">Age Group</p>
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'child', label: 'Child / Teen' },
              { id: '20s_30s', label: '20s – 30s' },
              { id: '40s_50s', label: '40s – 50s' },
              { id: '60s_plus', label: '60s+' },
            ].map(opt => (
              <button
                key={opt.id}
                onClick={() => onUpdatePreferences({ ...preferences, ageGroup: opt.id as any })}
                className={`px-4 py-2 rounded-xl border text-sm font-semibold transition-all ${
                  preferences.ageGroup === opt.id
                    ? 'bg-indigo-500/10 border-indigo-500 text-indigo-900 ring-2 ring-indigo-400/20'
                    : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Sizes */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Clothing size */}
          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-700 uppercase tracking-wide">
              {(preferences.gender ?? 'women') === 'men' ? 'Clothing Size (UK)' : 'Dress Size (UK)'}
            </p>
            <div className="flex flex-wrap gap-2">
              {(preferences.gender === 'men'
                ? ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL']
                : ['4', '6', '8', '10', '12', '14', '16', '18', '20', '22']
              ).map(size => (
                <button
                  key={size}
                  onClick={() => onUpdatePreferences({ ...preferences, dressSize: size })}
                  className={`w-10 h-10 rounded-xl border text-xs font-bold transition-all ${
                    preferences.dressSize === size
                      ? 'bg-indigo-500/10 border-indigo-500 text-indigo-900 ring-2 ring-indigo-400/20'
                      : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {size}
                </button>
              ))}
            </div>
          </div>

          {/* Shoe size */}
          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-700 uppercase tracking-wide">Shoe Size (UK)</p>
            <div className="flex flex-wrap gap-2">
              {(preferences.gender === 'men'
                ? ['6', '7', '8', '9', '10', '11', '12', '13']
                : ['3', '3.5', '4', '4.5', '5', '5.5', '6', '6.5', '7', '7.5', '8']
              ).map(size => (
                <button
                  key={size}
                  onClick={() => onUpdatePreferences({ ...preferences, shoeSize: size })}
                  className={`min-w-[2.5rem] px-2 h-10 rounded-xl border text-xs font-bold transition-all ${
                    preferences.shoeSize === size
                      ? 'bg-indigo-500/10 border-indigo-500 text-indigo-900 ring-2 ring-indigo-400/20'
                      : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {size}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Budget per item */}
        <div className="space-y-2">
          <p className="text-xs font-semibold text-slate-700 uppercase tracking-wide">Budget Per Item</p>
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'under_30', label: 'Under £30' },
              { id: '30_to_60', label: '£30 – £60' },
              { id: '60_to_120', label: '£60 – £120' },
              { id: 'over_120', label: '£120+' },
            ].map(opt => (
              <button
                key={opt.id}
                onClick={() => onUpdatePreferences({ ...preferences, budgetPerItem: opt.id as any })}
                className={`px-4 py-2 rounded-xl border text-sm font-semibold transition-all ${
                  (preferences.budgetPerItem ?? '60_to_120') === opt.id
                    ? 'bg-amber-500/10 border-amber-500 text-amber-900 ring-2 ring-amber-400/20'
                    : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Skin tone & Hair colour */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-700 uppercase tracking-wide">Skin Tone</p>
            <div className="flex flex-wrap gap-2">
              {[
                { id: 'fair', label: 'Fair', bg: '#FDDBB4' },
                { id: 'light', label: 'Light', bg: '#F5C8A0' },
                { id: 'medium', label: 'Medium', bg: '#D4956A' },
                { id: 'olive', label: 'Olive', bg: '#B87A4E' },
                { id: 'tan', label: 'Tan', bg: '#9A6240' },
                { id: 'dark', label: 'Dark', bg: '#6B3F28' },
                { id: 'deep', label: 'Deep', bg: '#3D2010' },
              ].map(opt => (
                <button
                  key={opt.id}
                  onClick={() => onUpdatePreferences({ ...preferences, skinTone: opt.id })}
                  title={opt.label}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-all ${
                    preferences.skinTone === opt.id
                      ? 'border-slate-700 bg-slate-100 ring-2 ring-slate-400/30 text-slate-900'
                      : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <span className="w-4 h-4 rounded-full border border-slate-300 flex-shrink-0" style={{ backgroundColor: opt.bg }} />
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-700 uppercase tracking-wide">Hair Colour</p>
            <div className="flex flex-wrap gap-2">
              {[
                { id: 'blonde', label: 'Blonde', bg: '#E8C97E' },
                { id: 'brunette', label: 'Brunette', bg: '#6B4226' },
                { id: 'black', label: 'Black', bg: '#1A1A1A' },
                { id: 'red', label: 'Red / Auburn', bg: '#A0392A' },
                { id: 'grey', label: 'Grey / Silver', bg: '#9BA3AF' },
                { id: 'white', label: 'White', bg: '#E5E7EB' },
                { id: 'highlighted', label: 'Highlighted', bg: '#D4B483' },
              ].map(opt => (
                <button
                  key={opt.id}
                  onClick={() => onUpdatePreferences({ ...preferences, hairColor: opt.id })}
                  title={opt.label}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-all ${
                    preferences.hairColor === opt.id
                      ? 'border-slate-700 bg-slate-100 ring-2 ring-slate-400/30 text-slate-900'
                      : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <span className="w-4 h-4 rounded-full border border-slate-300 flex-shrink-0" style={{ backgroundColor: opt.bg }} />
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Preferred Shopping Websites */}
        <PreferredShopsInput
          shops={preferences.preferredShops ?? []}
          gender={preferences.gender}
          onChange={shops => onUpdatePreferences({ ...preferences, preferredShops: shops })}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Left 2 Cols: Controls */}
        <div className="lg:col-span-2 space-y-6">
          {/* Warmth Tendency */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex items-center space-x-2.5 text-slate-900">
              <Thermometer className="w-5 h-5 text-amber-600" />
              <div>
                <h3 className="font-serif font-bold text-base">Thermal Comfort Tendency</h3>
                <p className="text-xs text-slate-500">Do you typically feel warmer or colder than ambient forecast?</p>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              {[
                { id: 'runs_hot', label: 'Runs Warm', desc: 'Lighter layers & breathable knits' },
                { id: 'balanced', label: 'Balanced', desc: 'Standard thermal calibration' },
                { id: 'runs_cold', label: 'Runs Cold', desc: 'Extra thermal protection & overcoats' },
              ].map(opt => (
                <button
                  key={opt.id}
                  onClick={() => onUpdatePreferences({ ...preferences, warmthLean: opt.id as any })}
                  className={`p-3.5 rounded-xl border text-left transition-all ${
                    preferences.warmthLean === opt.id
                      ? 'bg-amber-500/10 border-amber-600 text-slate-900 ring-2 ring-amber-500/20'
                      : 'bg-slate-50/70 border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <p className="font-bold text-xs">{opt.label}</p>
                  <p className="text-[11px] text-slate-500 mt-1 leading-snug">{opt.desc}</p>
                </button>
              ))}
            </div>
          </div>

          {/* Formality Bias */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex items-center space-x-2.5 text-slate-900">
              <Shield className="w-5 h-5 text-blue-600" />
              <div>
                <h3 className="font-serif font-bold text-base">Formality Bias</h3>
                <p className="text-xs text-slate-500">How you prefer to dress relative to meeting expectations.</p>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              {[
                { val: -1, label: 'Relaxed & Modern', desc: 'One notch more casual than dress code' },
                { val: 0, label: 'Exact Calibration', desc: 'Exact match to meeting dress code' },
                { val: 1, label: 'Sharp & Overdressed', desc: 'One notch more formal and elevated' },
              ].map(opt => (
                <button
                  key={opt.val}
                  onClick={() => onUpdatePreferences({ ...preferences, formalityLean: opt.val as any })}
                  className={`p-3.5 rounded-xl border text-left transition-all ${
                    preferences.formalityLean === opt.val
                      ? 'bg-amber-500/10 border-amber-600 text-slate-900 ring-2 ring-amber-500/20'
                      : 'bg-slate-50/70 border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <p className="font-bold text-xs">{opt.label}</p>
                  <p className="text-[11px] text-slate-500 mt-1 leading-snug">{opt.desc}</p>
                </button>
              ))}
            </div>
          </div>

          {/* Commute Walking Comfort & Rain Sensitivity */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Commute Footwear Preference */}
            <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-3">
              <div className="flex items-center space-x-2.5 text-slate-900">
                <Footprints className="w-5 h-5 text-purple-600" />
                <h3 className="font-serif font-bold text-base">Transit Footwear Comfort</h3>
              </div>
              <p className="text-xs text-slate-500">
                Prioritize clean commuter sneakers, loafers, or flat boots over stiff dress shoes when navigating London stations.
              </p>

              <button
                onClick={() => onUpdatePreferences({ ...preferences, commuteComfortPriority: !preferences.commuteComfortPriority })}
                className={`w-full mt-2 py-3 px-4 rounded-xl border font-bold text-xs flex items-center justify-between transition-all ${
                  preferences.commuteComfortPriority
                    ? 'bg-purple-50 border-purple-300 text-purple-900 shadow-sm'
                    : 'bg-slate-50 border-slate-200 text-slate-600'
                }`}
              >
                <span>{preferences.commuteComfortPriority ? 'Prioritizing Commuter Comfort' : 'Standard Dress Shoes'}</span>
                {preferences.commuteComfortPriority && <Check className="w-4 h-4 text-purple-600" />}
              </button>
            </div>

            {/* Rain Sensitivity Threshold */}
            <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-3">
              <div className="flex items-center space-x-2.5 text-slate-900">
                <Droplets className="w-5 h-5 text-blue-600" />
                <h3 className="font-serif font-bold text-base">Rain Sensitivity: {preferences.rainToleranceThreshold}%</h3>
              </div>
              <p className="text-xs text-slate-500">
                Precipitation probability trigger before mandating waterproof outerwear and umbrellas.
              </p>

              <input
                type="range"
                min="10"
                max="80"
                step="5"
                value={preferences.rainToleranceThreshold}
                onChange={e => onUpdatePreferences({ ...preferences, rainToleranceThreshold: parseInt(e.target.value) })}
                className="w-full accent-blue-600 cursor-pointer mt-2"
              />
              <div className="flex justify-between text-[10px] text-slate-400 font-mono">
                <span>10% (Ultra cautious)</span>
                <span>80% (Risk taker)</span>
              </div>
            </div>
          </div>

          {/* Color & Material Preferences */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex items-center space-x-2.5 text-slate-900">
              <Heart className="w-5 h-5 text-rose-500" />
              <div>
                <h3 className="font-serif font-bold text-base">Favorite Color Palette</h3>
                <p className="text-xs text-slate-500">Stylist prioritizes these color tones in outfit combinations.</p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {COLOR_OPTIONS.map(c => {
                const isSelected = preferences.favoriteColors.includes(c.name.toLowerCase());
                return (
                  <button
                    key={c.name}
                    onClick={() => handleToggleColor(c.name)}
                    className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center space-x-2 transition-all ${
                      isSelected
                        ? 'bg-amber-50 border-amber-400 text-amber-950 shadow-sm'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span
                      className="w-3 h-3 rounded-full border border-slate-300"
                      style={{ backgroundColor: c.hex }}
                    />
                    <span>{c.name}</span>
                    {isSelected && <Check className="w-3 h-3 text-amber-600" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right Col: Live Feedback Simulation Preview */}
        <div className="space-y-4">
          <div className="bg-gradient-to-br from-slate-900 via-slate-800 to-slate-950 text-white rounded-3xl p-6 shadow-lg border border-slate-800">
            <div className="flex items-center justify-between pb-3 border-b border-white/10 text-xs">
              <span className="font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" /> Live Stylist Preview
              </span>
              <span className="text-[10px] text-slate-400 font-mono">Real-time Recalculation</span>
            </div>

            <div className="mt-4 space-y-3">
              <p className="text-xs text-slate-300">
                Notice how your trained parameters immediately recalibrate today&apos;s primary outfit suggestion:
              </p>

              {topPreview && (
                <div className="bg-white/10 rounded-2xl p-4 border border-white/10 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="font-serif font-bold text-sm text-white">{topPreview.title}</h4>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-500 text-slate-900 font-bold">
                      {topPreview.score}% Fit
                    </span>
                  </div>

                  <p className="text-[11px] text-slate-300 italic leading-snug">
                    &ldquo;{topPreview.reasoning}&rdquo;
                  </p>

                  <div className="border-t border-white/10 pt-3 space-y-1.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400 block">
                      Ensemble Pieces
                    </span>
                    {topPreview.items.map((item, idx) => (
                      <div key={idx} className="flex items-center justify-between text-xs text-slate-200">
                        <span className="truncate max-w-[170px]">&bull; {item.name}</span>
                        <span className="text-[10px] text-slate-400">{item.color}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Trained Model Weights */}
              <div className="pt-3 border-t border-white/10 text-[11px] space-y-1 text-slate-400">
                <span className="font-bold text-slate-300 uppercase tracking-wider text-[10px] block">
                  Model Weight Configuration
                </span>
                <div className="flex justify-between">
                  <span>Weather Adaptation:</span>
                  <span className="font-mono text-amber-300">{preferences.weights.weatherWeight.toFixed(2)}x</span>
                </div>
                <div className="flex justify-between">
                  <span>Formality Calibration:</span>
                  <span className="font-mono text-amber-300">{preferences.weights.formalityWeight.toFixed(2)}x</span>
                </div>
                <div className="flex justify-between">
                  <span>Commute Footwear Comfort:</span>
                  <span className="font-mono text-amber-300">{preferences.weights.comfortWeight.toFixed(2)}x</span>
                </div>
                <div className="flex justify-between">
                  <span>Color &amp; Favorite Bias:</span>
                  <span className="font-mono text-amber-300">{preferences.weights.favoriteWeight.toFixed(2)}x</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
