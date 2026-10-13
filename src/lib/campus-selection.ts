/** Published campuses lead every shared campus selector; explicit choices are preserved. */
export function prioritizePublishedCampuses<T extends { published: boolean }>(campuses: T[]): T[] {
  return [...campuses].sort((a, b) => Number(b.published) - Number(a.published));
}