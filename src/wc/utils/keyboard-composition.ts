/** Some IMEs end composition just before the Enter keydown that accepts a candidate. */
export function isCompositionKey(event: KeyboardEvent): boolean {
  return event.isComposing || (event.key === 'Enter' && event.keyCode === 229);
}
