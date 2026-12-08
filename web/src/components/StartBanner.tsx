// The Start-here banner is gone (v6 Step 11); Learn still marks it seen so a returning visitor is treated the same.
const KEY = 'ebb-start-seen';

/** Remember that this visitor has seen (or dismissed) the Start-here banner. Safe when storage is unavailable. */
export function markStartSeen() {
  try {
    localStorage.setItem(KEY, '1');
  } catch {
    /* storage unavailable */
  }
}
