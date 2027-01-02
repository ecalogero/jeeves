import { Meeting } from '../types';
import { inferFormalityFromTitle } from './calendarService';
import { auth } from './firebaseAuth';

export async function fetchIcsCalendarEvents(icsUrl: string): Promise<Meeting[]> {
  const headers: Record<string, string> = {};
  const user = auth.currentUser;
  if (user) {
    const token = await user.getIdToken();
    headers['Authorization'] = `Bearer ${token}`;
  }
  const res = await fetch(`/api/ical-proxy?url=${encodeURIComponent(icsUrl)}`, { headers });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`iCal fetch failed (${res.status}): ${text}`);
  }
  return res.json();
}
